// 住人: その世界線出身のキャラが広場のまわりを歩いている。話しかけるとプロフィールや一言、
// 「このキャラで遊ぶ」ができる
import * as THREE from '../vendor/three.module.min.js';
import { G } from './game.js';
import { hashStr, rand, seeded } from './util.js';
import { Avatar } from './avatar.js';

const _v = new THREE.Vector3(), _q = new THREE.Quaternion();

function dirAround(center, ang, rng) {
  const t1 = new THREE.Vector3().crossVectors(center, Math.abs(center.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize();
  const t2 = new THREE.Vector3().crossVectors(center, t1);
  const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * ang;
  return center.clone().multiplyScalar(Math.cos(r)).addScaledVector(t1, Math.sin(r) * Math.cos(a)).addScaledVector(t2, Math.sin(r) * Math.sin(a)).normalize();
}

export class NPCs {
  constructor() {
    this.list = [];
    this.key = '';
  }

  clear() {
    for (const n of this.list) {
      G.scene.remove(n.av.group);
      n.av.dispose();
    }
    this.list = [];
    this.key = '';
  }

  // 今いる星と、橋でつながった星の住人を出す
  rebuild(p) {
    if (!p || p.special) {
      this.clear();
      return;
    }
    const ids = [p.id, ...p.links];
    const key = ids.join(',');
    if (key === this.key) return;
    this.clear();
    this.key = key;
    for (const id of ids) {
      const q = G.uni.planets.get(id);
      const res = q.w.residents.map((cid) => G.model.charById.get(cid)).filter(Boolean);
      const sorted = res.sort((a, b) => hashStr('npc' + a.id) - hashStr('npc' + b.id));
      const n = Math.min(sorted.length, id === p.id ? 8 : 4);
      const rng = seeded(hashStr('npcpos:' + id));
      for (let i = 0; i < n; i++) {
        const c = sorted[i];
        const av = new Avatar(c, { name: c.name, sub: '', nameColor: '#ffe9b0', labelScale: 1.1 });
        const dir = dirAround(q.town, 8.5 / q.R, rng);
        const npc = { c, p: q, dir, home: dir.clone(), to: null, t: rand(1, 4), av, moving: false };
        av.place(q.pos.clone().addScaledVector(dir, q.R), dir);
        G.scene.add(av.group);
        this.list.push(npc);
      }
    }
  }

  update(dt) {
    const pl = G.player;
    for (const n of this.list) {
      const here = n.p === pl.planet;
      if (here) {
        n.t -= dt;
        if (n.t <= 0) {
          n.t = rand(2, 6);
          n.to = Math.random() < 0.55 ? dirAround(n.home, 4.5 / n.p.R, Math.random) : null;
        }
        n.moving = false;
        if (n.to && n.dir.angleTo(n.to) * n.p.R > 0.2) {
          const ax = _v.crossVectors(n.dir, n.to).normalize();
          _q.setFromAxisAngle(ax, Math.min((1.6 * dt) / n.p.R, n.dir.angleTo(n.to)));
          const prev = n.dir.clone();
          n.dir.applyQuaternion(_q).normalize();
          n.moving = true;
          n.sign = Math.sign(n.dir.clone().sub(prev).dot(G.rig.right)) || n.sign;
        }
        // 近くのプレイヤーの方を向く
        const near = pl.pos.distanceTo(n.av.group.position) < 4;
        if (near) n.moving = false;
      }
      n.av.place(n.p.pos.clone().addScaledVector(n.dir, n.p.R), n.dir);
      n.av.animate(dt, n.moving, false, n.moving ? n.sign : 0, 0);
      const d = n.av.group.position.distanceTo(pl.pos);
      if (n.av.label) n.av.label.visible = d < 16 && G.save.data.settings.names;
    }
  }

  nearest(maxD = 3.4) {
    const pl = G.player;
    let best = null, bd = maxD;
    for (const n of this.list) {
      if (n.p !== pl.planet) continue;
      const d = n.av.group.position.distanceTo(pl.pos);
      if (d < bd) { bd = d; best = n; }
    }
    return best;
  }

  // 話すときのセリフ
  lines(c) {
    const w = G.model.worlds.get(c.hani);
    const hobby = w?.theme.hobbies?.length ? w.theme.hobbies[hashStr(c.id) % w.theme.hobbies.length] : '';
    const out = [
      `こんにちは！ ${c.name}だよ。ここ「${w?.name || '?'}」に住んでるんだ。`,
      c.seiryoku ? `「${c.seiryoku}」に所属してるの。よろしくね！` : `どこにも所属してない、自由なキャラなんだ。`,
      c.birthday ? `誕生日は${c.birthday}。覚えててくれるとうれしいな。` : null,
      hobby ? `最近は${hobby}にハマってるよ。` : null,
      c.zoku ? `${c.zoku}の仲間がたくさんいるんだ。` : null,
      `魔物が増えてきたから気をつけて。地面を走る攻撃はジャンプでかわせるよ！`,
      `隣の世界線へは、光る輪の上で二段ジャンプだよ。`,
    ].filter(Boolean);
    return out;
  }
}
