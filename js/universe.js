// 宇宙の配置
// - 世界線 = 球体の星。汎異記号の1文字目が同じ世界線 (世界群) は近くに集まり、二段ジャンプで渡れる距離に並ぶ
// - 世界群どうしは遠いので、各世界群の「玄関星」にあるスーパージャンプ台で渡る
// - 世界団どうしは、世界線の果て (憶界など) のスーパージャンプ台で渡る
import * as THREE from '../vendor/three.module.min.js';
import { seeded, hashStr, clamp } from './util.js';
import { DAN_ROUTES, EDGE_WORLDS } from './data.js';

export const HOP_GAP = 8; // 橋でつながる世界線どうしの地表の間隔
export const FAR_GAP = 13.5; // つながっていない世界線どうしの最低間隔 (うっかり渡れない距離)
const CLUSTER_MARGIN = 170;

export const planetRadius = (w) => clamp(11 + Math.sqrt(w.residents.length) * 2.2, 11, 30);

function randDir(rng, flat = 0.5) {
  for (;;) {
    const v = new THREE.Vector3(rng() * 2 - 1, (rng() * 2 - 1) * flat, rng() * 2 - 1);
    const l = v.length();
    if (l > 0.15 && l <= 1) return v.normalize();
  }
}

function link(a, b) {
  if (a === b || a.links.includes(b.id)) return;
  a.links.push(b.id);
  b.links.push(a.id);
}

function layoutCluster(list, rng) {
  const sorted = [...list].sort((a, b) => a.w.num - b.w.num || a.id.localeCompare(b.id));
  const placed = [];
  const tryPlace = (p, par, attempts) => {
    for (let k = 0; k < attempts; k++) {
      const dir = randDir(rng, k < attempts / 2 ? 0.45 : 1);
      const pos = par.local.clone().addScaledVector(dir, par.R + p.R + HOP_GAP);
      if (placed.every((q) => q === par || q.local.distanceTo(pos) >= q.R + p.R + FAR_GAP)) {
        p.local = pos;
        link(par, p);
        placed.push(p);
        return true;
      }
    }
    return false;
  };
  sorted.forEach((p, i) => {
    if (i === 0) {
      p.local = new THREE.Vector3();
      placed.push(p);
      return;
    }
    const cands = [...placed].sort((a, b) => Math.abs(a.w.num - p.w.num) - Math.abs(b.w.num - p.w.num) || a.links.length - b.links.length);
    for (const par of cands) if (par.links.length < 4 && tryPlace(p, par, 40)) return;
    for (const par of cands) if (tryPlace(p, par, 120)) return;
    // ここまで来ることはほぼ無いが、念のため遠くに置く
    p.local = new THREE.Vector3(placed.length * 80, 0, 0);
    link(placed[placed.length - 1], p);
    placed.push(p);
  });
  // 偶然近くなった星どうしも橋にする
  for (let i = 0; i < placed.length; i++) {
    for (let j = i + 1; j < placed.length; j++) {
      const a = placed[i], b = placed[j];
      if (a.local.distanceTo(b.local) - a.R - b.R <= HOP_GAP + 0.5) link(a, b);
    }
  }
  return sorted;
}

// 星の上で、他の施設と重ならない向きを探す
function freeDir(planet, want, features, minAng = 0.55) {
  const up = want.clone().normalize();
  const ok = (d) => features.every((f) => d.angleTo(f) >= minAng);
  if (ok(up)) return up;
  const tmp = new THREE.Vector3(), axis = new THREE.Vector3();
  let best = null, bestScore = -Infinity;
  for (let ring = 1; ring <= 8; ring++) {
    const tilt = ring * 0.22;
    for (let s = 0; s < 16; s++) {
      axis.set(Math.cos((s / 16) * Math.PI * 2), 0, Math.sin((s / 16) * Math.PI * 2));
      axis.addScaledVector(up, -axis.dot(up));
      if (axis.lengthSq() < 1e-4) axis.set(1, 0, 0).cross(up);
      axis.normalize();
      tmp.copy(up).applyAxisAngle(axis, tilt);
      const m = Math.min(...features.map((f) => tmp.angleTo(f)), Math.PI);
      if (m >= minAng) return tmp.clone();
      const score = m - tilt * 0.1;
      if (score > bestScore) { bestScore = score; best = tmp.clone(); }
    }
  }
  return best || up;
}

export function buildUniverse(model) {
  const planets = new Map();
  const dans = new Map();
  for (const dan of model.dans) {
    const rng = seeded(hashStr('dan:' + dan.id));
    const groups = new Map();
    for (const id of dan.worlds) {
      const w = model.worlds.get(id);
      const p = {
        id, w, dan: dan.id, letter: w.letter, R: planetRadius(w), links: [], bridges: [], pads: [],
        local: null, pos: new THREE.Vector3(), town: null, hub: false, cluster: null,
      };
      planets.set(id, p);
      if (!groups.has(w.letter)) groups.set(w.letter, []);
      groups.get(w.letter).push(p);
    }
    // 世界群ごとの配置
    const clusters = new Map();
    const order = [...groups.keys()].sort((a, b) => {
      const la = /[A-Z]/.test(a) ? 0 : 1, lb = /[A-Z]/.test(b) ? 0 : 1;
      return la - lb || a.localeCompare(b);
    });
    for (const letter of order) {
      const list = layoutCluster(groups.get(letter), seeded(hashStr(`cl:${dan.id}:${letter}`)));
      const radius = Math.max(...list.map((p) => p.local.length() + p.R));
      const cl = { letter, dan: dan.id, planets: list, hub: list[0], center: new THREE.Vector3(), radius, links: [] };
      list[0].hub = true;
      for (const p of list) p.cluster = cl;
      const recs = list.map((p) => p.w.rec);
      cl.recMin = Math.min(...recs);
      cl.recMax = Math.max(...recs);
      clusters.set(letter, cl);
    }
    // 世界群を宇宙に並べる (重ならないように渦巻き状に)
    const placed = [];
    order.forEach((letter, i) => {
      const cl = clusters.get(letter);
      if (i === 0) {
        placed.push(cl);
        return;
      }
      const ang0 = i * 2.39996;
      for (let r = 120; r < 20000; r += 25) {
        let done = false;
        for (let k = 0; k < 6; k++) {
          const a = ang0 + k * 1.05;
          const pos = new THREE.Vector3(Math.cos(a) * r, rng.range(-70, 70), Math.sin(a) * r);
          if (placed.every((q) => q.center.distanceTo(pos) >= q.radius + cl.radius + CLUSTER_MARGIN)) {
            cl.center.copy(pos);
            done = true;
            break;
          }
        }
        if (done) break;
      }
      placed.push(cl);
    });
    for (const cl of clusters.values()) for (const p of cl.planets) p.pos.copy(cl.center).add(p.local);

    // 世界群どうしのつながり: 最寄り2つ + 最小全域木
    const cls = [...clusters.values()];
    const cd = (a, b) => a.center.distanceTo(b.center) - a.radius - b.radius;
    const clink = (a, b) => {
      if (a === b || a.links.includes(b.letter)) return;
      a.links.push(b.letter);
      b.links.push(a.letter);
    };
    for (const a of cls) cls.filter((b) => b !== a).sort((p, q) => cd(a, p) - cd(a, q)).slice(0, 2).forEach((b) => clink(a, b));
    if (cls.length > 1) {
      const inTree = new Set([cls[0]]);
      while (inTree.size < cls.length) {
        let best = null;
        for (const a of inTree) for (const b of cls) {
          if (inTree.has(b)) continue;
          const d = cd(a, b);
          if (!best || d < best[2]) best = [a, b, d];
        }
        clink(best[0], best[1]);
        inTree.add(best[1]);
      }
    }
    dans.set(dan.id, { id: dan.id, clusters, order, planets: [...clusters.values()].flatMap((c) => c.planets) });
  }

  // 橋 (二段ジャンプで渡る場所)
  for (const p of planets.values()) {
    for (const id of p.links) {
      const o = planets.get(id);
      p.bridges.push({ to: id, dir: o.pos.clone().sub(p.pos).normalize() });
    }
  }
  const features = (p) => [...p.bridges.map((b) => b.dir), ...p.pads.map((x) => x.dir)];

  // スーパージャンプ台 (世界群)
  for (const dan of dans.values()) {
    for (const cl of dan.clusters.values()) {
      for (const letter of cl.links) {
        const other = dan.clusters.get(letter);
        const hub = cl.hub, to = other.hub;
        const want = to.pos.clone().sub(hub.pos);
        hub.pads.push({ to: to.id, kind: 'cluster', toLetter: letter, dir: freeDir(hub, want, features(hub)) });
      }
    }
  }
  // スーパージャンプ台 (世界団)
  const edgeOf = (danId) => dans.get(danId)?.planets.find((p) => p.w.name === EDGE_WORLDS[danId]) || dans.get(danId)?.planets[0];
  for (const [a, b] of DAN_ROUTES) {
    const pa = edgeOf(a), pb = edgeOf(b);
    if (!pa || !pb) continue;
    const up = new THREE.Vector3(0, 1, 0);
    pa.pads.push({ to: pb.id, kind: 'dan', toDan: b, dir: freeDir(pa, up, features(pa)) });
    pb.pads.push({ to: pa.id, kind: 'dan', toDan: a, dir: freeDir(pb, up.clone().negate(), features(pb)) });
  }
  // 広場 (クエストボード・出現地点): 施設から一番離れた向き
  for (const p of planets.values()) {
    const rng = seeded(hashStr('town:' + p.id));
    const fs = features(p);
    let best = null, bestScore = -1;
    for (let i = 0; i < 64; i++) {
      const d = randDir(rng, 1);
      const s = fs.length ? Math.min(...fs.map((f) => d.angleTo(f))) : 1 + d.y;
      if (s > bestScore) { bestScore = s; best = d; }
    }
    p.town = best;
  }
  return { planets, dans, start: planets.get('A0') || [...planets.values()][0] };
}

// 地表の点
export const surfacePoint = (p, dir, h = 0) => p.pos.clone().addScaledVector(dir, p.R + h);
