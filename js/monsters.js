// 魔物: 種類・見た目・動き・攻撃 (ジャンプでかわせる地面の攻撃が多い)
// オンラインでは、その星にいるプレイヤーのうち id が一番小さい人が「星の主」になって魔物を動かし、
// 他の人には位置と HP を配る。攻撃が当たったかどうかは各自が自分のキャラについて判定する。
import * as THREE from '../vendor/three.module.min.js';
import { G } from './game.js';
import { seeded, hashStr, clamp, rand, pick, typeColor, effectiveness } from './util.js';
import { textSprite, disposeSprite, hpBarSprite } from './sprites.js';
import { monsterExp, monsterGold } from './save.js';

const UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion();

// 世界線の雰囲気 → 出てくる魔物のタイプ
const POOL = {
  leaf: ['草', '虫', '飛'], dust: ['地', '岩', '古', '埃'], snow: ['氷'], spark: ['電', '鋼', '超'], ember: ['炎', '悪'],
  wisp: ['霊', '闇'], petal: ['花', '飛', '妖'], paper: ['超', '賢'], star: ['超', '光', '月'], bubble: ['水'], ash: ['闇', '岩'],
  rain: ['水', '電'], heart: ['花', '妖'], note: ['無', '飛'],
};
const GENERIC = ['無', '水', '炎', '草', '電', '飛', '地', '岩', '虫', '毒', '闇', '霊', '闘'];
const PREFIX = {
  無: 'ノーマ', 炎: 'ヒノ', 水: 'ミズ', 電: 'ビリ', 草: 'クサ', 氷: 'コオリ', 闘: 'ケンカ', 毒: 'ドク', 地: 'ツチ', 飛: 'ハネ', 超: 'サイ', 虫: 'ムシ',
  岩: 'イワ', 霊: 'ユウ', 竜: 'リュウ', 悪: 'ワル', 鋼: 'ハガネ', 妖: 'ヨウ', 食: 'ショク', 古: 'イニシエ', 闇: 'ヤミ', 虚: 'ウツロ', 埃: 'ホコリ',
  賢: 'カシコ', 虹: 'ニジ', 花: 'ハナ', 反: 'ハン', 光: 'ヒカリ', 月: 'ツキ',
};
// 種類: 見た目・動き・攻撃
export const SPECIES = {
  puni: { name: 'ぷに', hp: 1, spd: 3.2, atk: 'slam', range: 2.6, cd: 2.8, size: 1 },
  toge: { name: 'トゲ', hp: 1.1, spd: 3, atk: 'roll', range: 9, cd: 4, size: 1 },
  hane: { name: 'バット', hp: 0.8, spd: 4, atk: 'shot', range: 12, cd: 2.6, size: 0.9, fly: 1.6 },
  gole: { name: 'ゴーレム', hp: 1.7, spd: 2.2, atk: 'wave', range: 7, cd: 4.6, size: 1.5 },
  hito: { name: 'ダマ', hp: 0.9, spd: 3.4, atk: 'orbs', range: 8, cd: 4, size: 0.9, fly: 0.9 },
  kino: { name: 'キノコ', hp: 1.2, spd: 2.6, atk: 'spore', range: 3.5, cd: 3.6, size: 1 },
};
const SPECIES_KEYS = Object.keys(SPECIES);
const BOSS_NAMES = ['大魔物', '星喰い', '界獣', '汎異の王'];

export function planetSpecies(p) {
  const rng = seeded(hashStr('sp:' + p.id));
  const pool = POOL[p.w.theme.particle];
  const out = [];
  const n = 2 + (p.w.num % 2);
  for (let i = 0; i < n; i++) {
    const list = pool && rng() < 0.7 ? pool : GENERIC;
    const type = rng.pick(list);
    const shape = SPECIES_KEYS[(hashStr(p.id + i) + i) % SPECIES_KEYS.length];
    out.push({ type, shape, name: (PREFIX[type] || '') + SPECIES[shape].name });
  }
  return out;
}
export function eliteName(p) {
  const sp = planetSpecies(p)[0];
  return `ヌシ・${p.w.name.replace(/界$/, '')}${SPECIES[sp.shape].name}`;
}

// ---------- 見た目 ----------
const geoCache = {};
const G0 = (k, f) => (geoCache[k] ||= f());
const toon = (color, emissive = 0) => new THREE.MeshToonMaterial({ color, emissive: emissive ? color : '#000000', emissiveIntensity: emissive });

function eyes(group, y, z, s = 1, gap = 0.28) {
  const white = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const black = new THREE.MeshBasicMaterial({ color: '#111111' });
  for (const x of [-gap, gap]) {
    const e = new THREE.Mesh(G0('eye', () => new THREE.SphereGeometry(0.16, 8, 6)), white);
    e.position.set(x * s, y, z);
    e.scale.setScalar(s);
    const p = new THREE.Mesh(G0('pupil', () => new THREE.SphereGeometry(0.08, 6, 4)), black);
    p.position.set(x * s, y, z + 0.12 * s);
    p.scale.setScalar(s);
    group.add(e, p);
  }
}

function buildMesh(shape, type, boss, elite) {
  const col = new THREE.Color(typeColor(type));
  const dark = col.clone().multiplyScalar(0.6);
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  const em = boss ? 0.25 : 0.05;
  if (shape === 'puni') {
    const m = new THREE.Mesh(G0('puni', () => new THREE.SphereGeometry(0.8, 16, 12)), toon(col, em));
    m.scale.set(1, 0.8, 1);
    m.position.y = 0.62;
    body.add(m);
    eyes(body, 0.8, 0.62);
  } else if (shape === 'toge') {
    const m = new THREE.Mesh(G0('toge', () => new THREE.IcosahedronGeometry(0.7, 0)), toon(col, em));
    m.position.y = 0.75;
    body.add(m);
    const sp = toon(dark);
    for (let i = 0; i < 10; i++) {
      const c = new THREE.Mesh(G0('spike', () => new THREE.ConeGeometry(0.18, 0.55, 5)), sp);
      const d = new THREE.Vector3(Math.sin(i * 2.4) * Math.cos(i), Math.cos(i * 1.7), Math.sin(i) * Math.cos(i * 2.4)).normalize();
      c.position.copy(d).multiplyScalar(0.75).add(new THREE.Vector3(0, 0.75, 0));
      c.quaternion.setFromUnitVectors(UP, d);
      body.add(c);
    }
    eyes(body, 0.95, 0.62);
  } else if (shape === 'hane') {
    const m = new THREE.Mesh(G0('hane', () => new THREE.SphereGeometry(0.5, 12, 10)), toon(col, em));
    body.add(m);
    for (const s of [-1, 1]) {
      const w = new THREE.Mesh(G0('wing', () => new THREE.ConeGeometry(0.45, 1.3, 3).rotateZ(Math.PI / 2)), toon(dark));
      w.position.set(s * 0.85, 0.1, 0);
      w.scale.x = s;
      w.userData.wing = s;
      body.add(w);
    }
    eyes(body, 0.12, 0.42, 0.9);
  } else if (shape === 'gole') {
    const m = toon(col, em);
    const torso = new THREE.Mesh(G0('gt', () => new THREE.BoxGeometry(1.4, 1.2, 1)), m);
    torso.position.y = 1.2;
    const head = new THREE.Mesh(G0('gh', () => new THREE.BoxGeometry(0.8, 0.6, 0.7)), toon(dark));
    head.position.y = 2.05;
    const l1 = new THREE.Mesh(G0('gl', () => new THREE.BoxGeometry(0.45, 0.7, 0.5)), toon(dark));
    l1.position.set(-0.4, 0.35, 0);
    const l2 = l1.clone();
    l2.position.x = 0.4;
    const a1 = new THREE.Mesh(G0('ga', () => new THREE.BoxGeometry(0.4, 1, 0.45)), m);
    a1.position.set(-0.95, 1.1, 0);
    const a2 = a1.clone();
    a2.position.x = 0.95;
    body.add(torso, head, l1, l2, a1, a2);
    eyes(body, 2.08, 0.36, 0.8);
  } else if (shape === 'hito') {
    const m = new THREE.Mesh(G0('hito', () => new THREE.SphereGeometry(0.55, 14, 10)), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85 }));
    const tail = new THREE.Mesh(G0('tail', () => new THREE.ConeGeometry(0.4, 1, 10).rotateX(Math.PI)), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.5 }));
    tail.position.y = -0.6;
    body.add(m, tail);
    eyes(body, 0.08, 0.45, 0.9);
  } else {
    const stem = new THREE.Mesh(G0('ks', () => new THREE.CylinderGeometry(0.35, 0.45, 0.8, 10).translate(0, 0.4, 0)), toon('#f4ead8'));
    const cap = new THREE.Mesh(G0('kc', () => new THREE.SphereGeometry(0.85, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2)), toon(col, em));
    cap.position.y = 0.75;
    body.add(stem, cap);
    eyes(body, 0.5, 0.36, 0.8);
  }
  if (boss || elite) {
    const crown = new THREE.Mesh(G0('crown', () => new THREE.CylinderGeometry(0.45, 0.38, 0.35, 6, 1, true)), new THREE.MeshBasicMaterial({ color: boss ? '#ffd23a' : '#c8e0ff', side: THREE.DoubleSide }));
    crown.position.y = shape === 'gole' ? 2.55 : shape === 'hane' || shape === 'hito' ? 0.75 : 1.55;
    body.add(crown);
  }
  return g;
}

// ---------- 魔物マネージャ ----------
export class MonsterManager {
  constructor() {
    this.planets = new Map(); // planetId → { mons: Map, auth, gen }
    this.meshes = new Map(); // monster id → { group, hp bar, label }
    this.projectiles = [];
    this.pending = [];
    this.waves = [];
    this.lastSnap = 0;
  }

  state(pid) {
    if (!this.planets.has(pid)) this.planets.set(pid, { mons: new Map(), gen: 0, spawned: false, lastSeen: 0 });
    return this.planets.get(pid);
  }

  // その星の「主」(魔物を動かす人) か
  isAuth(pid) {
    return G.net ? G.net.authorityOf(pid) === G.uid : true;
  }

  spawnInitial(p) {
    const st = this.state(p.id);
    if (st.spawned) return;
    st.spawned = true;
    if (p.special) return; // 塔は塔の係が出す
    const sps = planetSpecies(p);
    const n = Math.round(clamp(3 + p.R / 3.2, 5, 12));
    for (let i = 0; i < n; i++) this.spawn(p, { slot: i, sp: sps[i % sps.length] });
    this.spawn(p, { slot: 'elite', sp: sps[0], elite: true });
  }

  spawn(p, { slot, sp, lv, elite = false, boss = false, bossKey = null, dir = null, hpMul = 1, name = null }) {
    const st = this.state(p.id);
    st.gen++;
    const rec = p.w?.rec ?? lv ?? 1;
    const L = lv ?? clamp(rec + (elite ? 3 : Math.floor(rand(-1, 2.5))), 1, 110);
    const spec = SPECIES[sp.shape];
    const town = p.town;
    let d = dir;
    if (!d) {
      for (let k = 0; k < 12; k++) {
        d = new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize();
        if (d.angleTo(town) * p.R > 11 && p.bridges.every((b) => d.angleTo(b.dir) * p.R > 5)) break;
      }
    }
    const baseHp = (30 + L * 9) * spec.hp * (elite ? 4.5 : 1) * (boss ? 1 : 1) * hpMul;
    const id = `${p.id}|${slot}|${st.gen}`;
    const m = {
      id, pid: p.id, slot, sp: sp.shape, type: sp.type, name: name || (elite ? eliteName(p) : sp.name), lv: L,
      maxHp: Math.round(baseHp), hp: Math.round(baseHp), dir: d.clone(), home: d.clone(), face: new THREE.Vector3(),
      state: 'idle', t: rand(0, 2), atkCd: rand(1, 2.5), target: null, elite, boss, bossKey, size: spec.size * (elite ? 1.5 : 1) * (boss ? 3.2 : 1),
      dmgBy: {}, hitFlash: 0, dead: false, h: spec.fly || 0, aggro: boss || elite ? 16 : 9,
    };
    _v.set(1, 0, 0).addScaledVector(d, -d.x);
    if (_v.lengthSq() < 0.01) _v.set(0, 0, 1);
    m.face.copy(_v.normalize());
    st.mons.set(id, m);
    return m;
  }

  // 星ごとの魔物一覧
  list(pid) {
    return [...(this.planets.get(pid)?.mons.values() || [])].filter((m) => !m.dead);
  }

  worldPos(m, out = new THREE.Vector3()) {
    const p = G.uni.planets.get(m.pid) || G.tower?.planet;
    return out.copy(p.pos).addScaledVector(m.dir, p.R + m.h);
  }

  // 戦う相手として、プレイヤーのいる星の魔物を探す
  nearest(pos, maxD = 30, pred = null) {
    const p = G.player.planet;
    let best = null, bd = maxD;
    for (const m of this.list(p.id)) {
      if (pred && !pred(m)) continue;
      const d = this.worldPos(m, _v).distanceTo(pos);
      if (d < bd) { bd = d; best = m; }
    }
    return best;
  }

  // ダメージを与える。主でなければ主に知らせて、見た目だけ先に減らす
  damage(m, amount, info = {}) {
    if (!m || m.dead) return;
    amount = Math.max(1, Math.round(amount));
    m.hitFlash = 0.15;
    m.dmgBy[G.uid] = (m.dmgBy[G.uid] || 0) + amount;
    if (m.state === 'idle' || m.state === 'wander') {
      m.state = 'chase';
      m.target = G.uid;
    }
    if (this.isAuth(m.pid)) this.applyHit(m, amount, G.uid);
    else {
      m.hp = Math.max(1, m.hp - amount);
      G.net.send({ t: 'hit', pid: m.pid, mid: m.id, d: amount, by: G.uid });
    }
  }

  applyHit(m, amount, by) {
    if (m.dead) return;
    m.hp -= amount;
    m.dmgBy[by] = (m.dmgBy[by] || 0) + (by === G.uid ? 0 : amount);
    if (!m.target || m.state === 'idle' || m.state === 'wander') {
      m.target = by;
      m.state = 'chase';
    }
    if (m.hp <= 0) this.kill(m);
  }

  kill(m) {
    if (m.dead) return;
    m.dead = true;
    m.hp = 0;
    const by = Object.keys(m.dmgBy);
    G.net?.send({ t: 'mk', pid: m.pid, mid: m.id, by, lv: m.lv, boss: m.boss, elite: m.elite, bk: m.bossKey, type: m.type });
    this.onKilled(m, by);
    // 復活
    const st = this.state(m.pid);
    st.mons.delete(m.id);
    if (!m.boss && !m.tower && !m.noRespawn) {
      const p = G.uni.planets.get(m.pid);
      const spList = planetSpecies(p);
      const sp = spList.find((s) => s.shape === m.sp && s.type === m.type) || spList[0];
      this.pending.push({ at: G.time + (m.elite ? 150 : rand(9, 15)), fn: () => this.isAuth(p.id) && this.spawn(p, { slot: m.slot, sp, elite: m.elite }) });
    }
  }

  // 倒された魔物 (自分が主でも、他の人から知らされても)
  onKilled(m, by) {
    const mesh = this.meshes.get(m.id);
    if (mesh) {
      const pos = this.worldPos(m);
      G.fx.burst(pos.addScaledVector(G.player.up, 0.8), typeColor(m.type), m.boss ? 80 : 22, m.boss ? 14 : 7, 0.8);
    }
    const mine = by.includes(G.uid);
    const party = G.net?.partyShares(m.pid, by);
    if (mine || party) G.combat.reward(m, mine ? 1 : 0.5);
  }

  // ---------- 毎フレーム ----------
  update(dt) {
    // 予定 (復活など)
    if (this.pending.length) {
      const due = this.pending.filter((x) => G.time >= x.at);
      this.pending = this.pending.filter((x) => G.time < x.at);
      for (const x of due) x.fn();
    }
    const p = G.player.planet;
    if (!p) return;
    const st = this.state(p.id);
    const auth = this.isAuth(p.id);
    if (auth && !st.spawned) this.spawnInitial(p);
    G.events?.maybeSpawnBoss(p, auth);
    for (const m of st.mons.values()) {
      if (m.dead) continue;
      if (auth) this.think(m, p, dt);
      else this.follow(m, dt);
      m.hitFlash = Math.max(0, m.hitFlash - dt);
    }
    this.updateProjectiles(dt);
    this.syncMeshes(p, dt);
    // 主なら配る
    if (auth && G.net?.peerCount() && G.time - this.lastSnap > 0.2) {
      this.lastSnap = G.time;
      G.net.send({ t: 'ms', pid: p.id, l: [...st.mons.values()].filter((m) => !m.dead).map((m) => this.pack(m)) });
    }
  }

  pack(m) {
    const r = (x) => Math.round(x * 1000) / 1000;
    return [m.id, r(m.dir.x), r(m.dir.y), r(m.dir.z), Math.round(m.hp), m.maxHp, m.lv, m.sp, m.type, m.elite ? 1 : 0, m.boss ? 1 : 0, m.name, m.state === 'tele' ? 1 : 0, m.bossKey || ''];
  }

  // 主から届いた様子
  applySnapshot(pid, list) {
    if (this.isAuth(pid)) return;
    const st = this.state(pid);
    st.spawned = true;
    const seen = new Set();
    for (const a of list) {
      const [id, x, y, z, hp, maxHp, lv, sp, type, elite, boss, name, tele, bk] = a;
      seen.add(id);
      let m = st.mons.get(id);
      if (!m) {
        const spec = SPECIES[sp] || SPECIES.puni;
        m = {
          id, pid, sp, type, name, lv, maxHp, hp, dir: new THREE.Vector3(x, y, z).normalize(), home: new THREE.Vector3(x, y, z).normalize(), face: new THREE.Vector3(1, 0, 0),
          state: 'chase', elite: !!elite, boss: !!boss, bossKey: bk || null, size: spec.size * (elite ? 1.5 : 1) * (boss ? 3.2 : 1), dmgBy: {}, hitFlash: 0, dead: false, h: spec.fly || 0, t: 0, atkCd: 2,
        };
        st.mons.set(id, m);
      }
      m.netDir = new THREE.Vector3(x, y, z).normalize();
      // 自分が先に減らした分は、主の値が届いたら合わせる
      m.hp = hp;
      m.maxHp = maxHp;
      m.tele = !!tele;
    }
    for (const [id, m] of st.mons) if (!seen.has(id)) st.mons.delete(id);
  }

  follow(m, dt) {
    if (!m.netDir) return;
    const prev = m.dir.clone();
    m.dir.lerp(m.netDir, 1 - Math.exp(-8 * dt)).normalize();
    _v.copy(m.dir).sub(prev);
    _v.addScaledVector(m.dir, -_v.dot(m.dir));
    if (_v.lengthSq() > 1e-8) m.face.copy(_v.normalize());
  }

  // 主として魔物を動かす
  think(m, p, dt) {
    const spec = SPECIES[m.sp];
    m.t -= dt;
    m.atkCd -= dt;
    const players = G.net ? G.net.playersOn(p.id) : [{ uid: G.uid, pos: G.player.pos, dead: G.player.dead }];
    // 狙う相手
    let tgt = players.find((x) => x.uid === m.target && !x.dead);
    if (!tgt || m.state === 'idle' || m.state === 'wander') {
      let best = null, bd = m.aggro;
      for (const pl of players) {
        if (pl.dead) continue;
        const d = this.worldPos(m, _v).distanceTo(pl.pos);
        if (d < bd) { bd = d; best = pl; }
      }
      if (best) {
        tgt = best;
        m.target = best.uid;
        if (m.state === 'idle' || m.state === 'wander') m.state = 'chase';
      }
    }
    const speed = spec.spd * (m.boss ? 0.8 : 1) * (m.elite ? 1.1 : 1);
    if (m.state === 'tele') {
      m.teleT -= dt;
      if (m.teleT <= 0) {
        this.fire(m, p);
        m.state = 'recover';
        m.t = m.boss ? 0.6 : 0.9;
      }
      return;
    }
    if (m.state === 'recover') {
      if (m.t <= 0) m.state = tgt ? 'chase' : 'wander';
      return;
    }
    if (m.state === 'roll') {
      m.rollT -= dt;
      this.moveToward(m, p, m.rollDir, 13 * dt, true);
      // 体当たり判定 (自分のみ)
      if (!G.player.dead && G.player.planet === p) {
        const d = this.worldPos(m, _v).distanceTo(G.player.pos);
        if (d < 1.4 * m.size && G.player.heightAbove() < 1.0) G.combat.hurtPlayer(m, 1.1, 'roll');
      }
      if (m.rollT <= 0) {
        m.state = 'recover';
        m.t = 0.8;
      }
      return;
    }
    if (tgt && (m.state === 'chase')) {
      const mp = this.worldPos(m, _v2);
      const dist = mp.distanceTo(tgt.pos);
      const tdir = tgt.pos.clone().sub(p.pos).normalize();
      // 離れすぎたら帰る
      if (m.dir.angleTo(m.home) * p.R > 30 && !m.boss) {
        m.state = 'return';
        m.target = null;
        return;
      }
      if (dist > m.aggro * 2.2) {
        m.state = 'wander';
        m.target = null;
        return;
      }
      const range = (m.boss ? 1.6 : 1) * spec.range * (m.elite ? 1.15 : 1);
      if (dist <= range && m.atkCd <= 0) {
        this.telegraph(m, p, tgt, tdir);
        return;
      }
      if (dist > Math.min(range * 0.8, 2.2 * m.size)) this.moveToward(m, p, tdir, speed * dt);
      else this.turnToward(m, tdir);
      return;
    }
    if (m.state === 'return') {
      this.moveToward(m, p, m.home, speed * 1.4 * dt);
      m.hp = Math.min(m.maxHp, m.hp + m.maxHp * 0.25 * dt);
      if (m.dir.angleTo(m.home) * p.R < 1.5) {
        m.state = 'wander';
        m.dmgBy = {};
      }
      return;
    }
    // うろうろ
    if (m.t <= 0) {
      m.t = rand(2, 5);
      m.wanderTo = m.home.clone().add(new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(6 / p.R)).normalize();
      m.state = Math.random() < 0.6 ? 'wander' : 'idle';
    }
    if (m.state === 'wander' && m.wanderTo) this.moveToward(m, p, m.wanderTo, speed * 0.4 * dt);
  }

  turnToward(m, tdir) {
    _v.copy(tdir).sub(m.dir);
    _v.addScaledVector(m.dir, -_v.dot(m.dir));
    if (_v.lengthSq() > 1e-8) m.face.copy(_v.normalize());
  }

  moveToward(m, p, tdir, dist, straight = false) {
    // 大円に沿って dist だけ進む
    let ax;
    if (straight) {
      ax = _v.crossVectors(m.dir, tdir).normalize();
      if (ax.lengthSq() < 1e-6) return;
    } else {
      ax = _v.crossVectors(m.dir, tdir);
      if (ax.lengthSq() < 1e-10) return;
      ax.normalize();
    }
    const ang = Math.min(dist / p.R, straight ? 1 : m.dir.angleTo(tdir));
    _q.setFromAxisAngle(ax, ang);
    m.dir.applyQuaternion(_q).normalize();
    m.face.crossVectors(ax, m.dir).normalize();
  }

  // ---------- 攻撃 ----------
  telegraph(m, p, tgt, tdir) {
    const spec = SPECIES[m.sp];
    m.state = 'tele';
    m.atkCd = spec.cd * (m.boss ? 0.6 : 1) * rand(0.9, 1.2);
    let kind = spec.atk;
    if (m.boss) kind = pick(['wave', 'wave', 'meteor', 'slam', 'shot', 'summon']);
    if (m.elite && Math.random() < 0.35) kind = 'wave';
    m.teleT = kind === 'wave' ? 0.9 : kind === 'meteor' ? 1.3 : kind === 'roll' ? 0.75 : kind === 'shot' ? 0.5 : 0.85;
    if (m.boss) m.teleT *= 0.9;
    m.kind = kind;
    this.turnToward(m, tdir);
    const ev = { t: 'ma', pid: p.id, mid: m.id, k: kind, d: m.dir.toArray().map((x) => +x.toFixed(3)), f: m.face.toArray().map((x) => +x.toFixed(3)), tt: m.teleT, tg: tgt.uid, td: tdir.toArray().map((x) => +x.toFixed(3)), sz: m.size, lv: m.lv, b: m.boss ? 1 : 0 };
    if (kind === 'meteor') {
      ev.spots = [tdir.toArray()];
      for (let i = 0; i < 4; i++) ev.spots.push(tdir.clone().add(new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(7 / p.R)).normalize().toArray());
      ev.spots = ev.spots.map((a) => a.map((x) => +x.toFixed(3)));
    }
    m.ev = ev;
    this.showAttack(ev);
    G.net?.send(ev);
  }

  fire(m, p) {
    const ev = { ...m.ev, t: 'mf' };
    this.resolveAttack(ev);
    G.net?.send(ev);
    if (m.ev.k === 'roll') {
      m.state = 'roll';
      m.rollT = 0.7;
      m.rollDir = new THREE.Vector3().fromArray(m.ev.td);
    }
    if (m.ev.k === 'summon' && this.isAuth(p.id)) {
      const sps = planetSpecies(p);
      for (let i = 0; i < 3; i++) {
        const d = m.dir.clone().add(new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(5 / p.R)).normalize();
        const a = this.spawn(p, { slot: 'add' + Math.random().toString(36).slice(2, 6), sp: pick(sps), lv: Math.max(1, m.lv - 5), dir: d });
        a.state = 'chase';
        a.target = m.target;
        a.noRespawn = true;
      }
    }
  }

  // 予告 (全員が見る)
  showAttack(ev) {
    const p = G.uni.planets.get(ev.pid) || (G.tower?.planet?.id === ev.pid ? G.tower.planet : null);
    if (!p || G.player.planet !== p) return;
    const dir = new THREE.Vector3().fromArray(ev.d);
    const sz = ev.sz || 1;
    const red = '#ff4a5a';
    if (ev.k === 'slam' || ev.k === 'spore') G.fx.decal(p, dir, { r: (ev.k === 'spore' ? 3.6 : 3) * Math.max(1, sz * 0.8), color: ev.k === 'spore' ? '#b05aff' : red, dur: ev.tt, fill: true });
    else if (ev.k === 'wave') G.fx.decal(p, dir, { r: 2.2 * Math.max(1, sz * 0.7), color: '#ffb02a', dur: ev.tt, fill: true });
    else if (ev.k === 'roll') {
      const td = new THREE.Vector3().fromArray(ev.td);
      const steps = 6;
      for (let i = 1; i <= steps; i++) {
        const d = dir.clone().lerp(td, i / steps * Math.min(1, 9 / (dir.angleTo(td) * p.R + 0.01))).normalize();
        G.fx.decal(p, d, { r: 1.1 * sz, color: red, dur: ev.tt, fill: true });
      }
    } else if (ev.k === 'meteor') for (const s of ev.spots) G.fx.decal(p, new THREE.Vector3().fromArray(s), { r: 3, color: red, dur: ev.tt, fill: true });
    else if (ev.k === 'orbs') G.fx.decal(p, dir, { r: 7, inner: 5.5, color: '#9a7aff', dur: ev.tt, fill: true });
    const mesh = this.meshes.get(ev.mid);
    if (mesh) mesh.tele = ev.tt;
  }

  // 発動 (全員が自分のキャラについて当たり判定)
  resolveAttack(ev) {
    const p = G.uni.planets.get(ev.pid) || (G.tower?.planet?.id === ev.pid ? G.tower.planet : null);
    if (!p || G.player.planet !== p) return;
    const dir = new THREE.Vector3().fromArray(ev.d);
    const pl = G.player;
    const myDir = pl.surfDir();
    const h = pl.heightAbove();
    const sz = ev.sz || 1;
    const m = { lv: ev.lv, boss: !!ev.b, type: this.state(ev.pid).mons.get(ev.mid)?.type || '無', name: this.state(ev.pid).mons.get(ev.mid)?.name || '魔物' };
    const near = (d, r) => myDir.angleTo(d) * p.R < r;
    if (ev.k === 'slam') {
      const r = 3 * Math.max(1, sz * 0.8);
      G.fx.decal(p, dir, { r: r + 0.5, color: '#ffffff', dur: 0.25 });
      G.fx.burst(p.pos.clone().addScaledVector(dir, p.R + 0.3), '#ffddaa', 16, 6);
      if (near(dir, r) && h < 0.8) G.combat.hurtPlayer(m, 1.0, 'slam');
      G.fx.kick(0.15);
    } else if (ev.k === 'spore') {
      G.fx.burst(p.pos.clone().addScaledVector(dir, p.R + 1), '#c890ff', 24, 5, 1);
      if (near(dir, 3.6 * Math.max(1, sz * 0.8)) && h < 1.5) G.combat.hurtPlayer(m, 0.8, 'spore');
    } else if (ev.k === 'wave') {
      // 広がる衝撃波: ジャンプで飛び越える
      const maxR = (ev.b ? 22 : 13) * Math.max(1, sz * 0.5);
      const ringW = 1.4;
      const d = G.fx.decal(p, dir, { r: 0.1, maxR, color: '#ffb02a', dur: ev.b ? 1.9 : 1.3, grow: true, fade: false });
      d.ringW = ringW;
      G.fx.kick(0.2);
      this.waves.push({ p, dir, maxR, dur: d.dur, t: 0, m, hit: false, ringW });
    } else if (ev.k === 'shot' || ev.k === 'orbs') {
      const n = ev.k === 'orbs' ? 6 : ev.b ? 5 : 1;
      const f = new THREE.Vector3().fromArray(ev.f);
      for (let i = 0; i < n; i++) {
        let fd;
        if (ev.k === 'orbs') fd = f.clone().applyAxisAngle(dir, (i / n) * Math.PI * 2);
        else fd = f.clone().applyAxisAngle(dir, (i - (n - 1) / 2) * 0.25);
        this.projectiles.push({ p, dir: dir.clone(), fwd: fd.normalize(), speed: ev.k === 'orbs' ? 7 : 13, life: ev.k === 'orbs' ? 1.4 : 1.6, h: 1.0, m, color: typeColor(m.type) });
      }
    } else if (ev.k === 'meteor') {
      for (const s of ev.spots) {
        const sd = new THREE.Vector3().fromArray(s);
        G.fx.meteor(p, sd, '#ff6a3a', 0.35);
        setTimeout(() => {
          if (G.player.planet !== p) return;
          G.fx.decal(p, sd, { r: 3.4, color: '#ffffff', dur: 0.3 });
          G.fx.burst(p.pos.clone().addScaledVector(sd, p.R + 0.5), '#ff8a3a', 20, 8);
          if (G.player.surfDir().angleTo(sd) * p.R < 3 && G.player.heightAbove() < 1.2) G.combat.hurtPlayer(m, 1.2, 'meteor');
        }, 350);
      }
      G.fx.kick(0.25);
    }
  }

  updateProjectiles(dt) {
    // 衝撃波
    const pl = G.player;
    for (const w of this.waves) {
      w.t += dt;
      const r = w.maxR * Math.min(1, w.t / w.dur);
      if (!w.hit && pl.planet === w.p && !pl.dead) {
        const d = pl.surfDir().angleTo(w.dir) * w.p.R;
        if (Math.abs(d - (r - w.ringW / 2)) < w.ringW / 2 + 0.3 && pl.heightAbove() < 0.7) {
          w.hit = true;
          G.combat.hurtPlayer(w.m, 1.1, 'wave');
        }
      }
    }
    this.waves = this.waves.filter((w) => w.t < w.dur);
    // 弾 (星の表面に沿って飛ぶ)
    for (const b of this.projectiles) {
      b.life -= dt;
      const ax = _v.crossVectors(b.dir, b.fwd).normalize();
      _q.setFromAxisAngle(ax, (b.speed * dt) / b.p.R);
      b.dir.applyQuaternion(_q).normalize();
      b.fwd.applyQuaternion(_q).normalize();
      const pos = b.p.pos.clone().addScaledVector(b.dir, b.p.R + b.h);
      if (!b.mesh) {
        b.mesh = new THREE.Mesh(G0('bul', () => new THREE.SphereGeometry(0.35, 10, 8)), new THREE.MeshBasicMaterial({ color: b.color }));
        G.scene.add(b.mesh);
      }
      b.mesh.position.copy(pos);
      if (Math.random() < 0.5) G.fx.particle(pos, _v2.set(0, 0, 0), b.color, 0.3);
      if (pl.planet === b.p && !pl.dead && pl.avatar) {
        const pc = pl.pos.clone().addScaledVector(pl.up, 1);
        if (pc.distanceTo(pos) < 1.0) {
          G.combat.hurtPlayer(b.m, 0.8, 'shot');
          b.life = 0;
        }
      }
      if (b.life <= 0) {
        G.scene.remove(b.mesh);
        b.mesh.material.dispose();
      }
    }
    this.projectiles = this.projectiles.filter((b) => b.life > 0);
  }

  // ---------- 表示 ----------
  syncMeshes(p, dt) {
    const st = this.planets.get(p.id);
    const alive = new Set();
    if (st) {
      for (const m of st.mons.values()) {
        if (m.dead) continue;
        alive.add(m.id);
        let e = this.meshes.get(m.id);
        if (!e) {
          const group = buildMesh(m.sp, m.type, m.boss, m.elite);
          group.scale.setScalar(m.size);
          const bar = hpBarSprite(m.boss ? 4 : 1.8, m.boss ? '#ff4a8a' : m.elite ? '#ffb02a' : '#ff5a6a');
          bar.position.y = (m.sp === 'gole' ? 2.9 : 2.0) + (m.boss ? 0.6 : 0);
          bar.scale.multiplyScalar(1 / m.size);
          group.add(bar);
          const label = textSprite([{ t: `${m.boss ? '👑' : m.elite ? '★' : ''}${m.name}`, size: 24, color: m.boss ? '#ffd0e0' : m.elite ? '#ffe0a0' : '#ffffff' }, { t: `Lv${m.lv}・${m.type}`, size: 18, color: '#cfe3ff', weight: 500 }], { scale: 1.1 / m.size });
          label.position.y = bar.position.y + 0.65 / m.size + 0.2;
          group.add(label);
          G.scene.add(group);
          e = { group, bar, label, tele: 0, t: Math.random() * 5 };
          this.meshes.set(m.id, e);
        }
        const pos = this.worldPos(m, _v);
        const up = m.dir;
        e.group.position.copy(pos);
        // 向き: 上 = 地表の法線、前 = face
        const fwd = _v2.copy(m.face).addScaledVector(up, -m.face.dot(up));
        if (fwd.lengthSq() < 1e-6) fwd.set(1, 0, 0).addScaledVector(up, -up.x);
        fwd.normalize();
        const right = new THREE.Vector3().crossVectors(up, fwd).normalize();
        const mtx = new THREE.Matrix4().makeBasis(right, up, fwd);
        e.group.quaternion.setFromRotationMatrix(mtx);
        e.t += dt;
        const body = e.group.children[0];
        e.tele = Math.max(0, e.tele - dt);
        const bob = m.sp === 'puni' ? Math.abs(Math.sin(e.t * 6)) * 0.25 : m.sp === 'hane' || m.sp === 'hito' ? Math.sin(e.t * 3) * 0.2 : 0;
        body.position.y = bob;
        const pulse = e.tele > 0 ? 1 + Math.sin(e.t * 40) * 0.08 : 1;
        body.scale.set(pulse, pulse * (m.sp === 'puni' ? 1 - bob * 0.3 : 1), pulse);
        if (m.sp === 'hane') body.children.forEach((c) => { if (c.userData.wing) c.rotation.z = Math.sin(e.t * 18) * 0.5 * c.userData.wing; });
        if (m.sp === 'toge' && m.state === 'roll') body.rotation.x += dt * 20;
        // 当たったとき白く
        body.traverse((o) => {
          if (o.material?.emissive) o.material.emissiveIntensity = m.hitFlash > 0 ? 1.2 : m.boss ? 0.25 : 0.05;
          if (o.material?.emissive && m.hitFlash > 0) o.material.emissive.set('#ffffff');
          else if (o.material?.emissive) o.material.emissive.set(m.boss ? typeColor(m.type) : '#000000');
        });
        e.bar.userData.update(m.hp / m.maxHp);
        const tgt = G.combat?.target === m;
        const near = pos.distanceTo(G.player.pos) < 16;
        e.bar.visible = m.hp < m.maxHp || tgt || m.boss;
        e.label.visible = tgt || m.boss || m.elite || near;
      }
    }
    for (const [id, e] of this.meshes) {
      if (alive.has(id)) continue;
      G.scene.remove(e.group);
      disposeSprite(e.bar);
      disposeSprite(e.label);
      e.group.traverse((o) => { if (o.material && !o.isSprite) o.material.dispose(); });
      this.meshes.delete(id);
    }
  }

  // 別の星へ移ったとき
  leavePlanet(pid) {
    for (const b of this.projectiles) {
      G.scene.remove(b.mesh);
      b.mesh?.material.dispose();
    }
    this.projectiles = [];
    this.waves = [];
    // 主でなくなった星の魔物は忘れる (戻ってきたら主からもらうか、出し直す)
    const st = this.planets.get(pid);
    if (st && G.net?.playersOn(pid).some((x) => x.uid !== G.uid)) this.planets.delete(pid);
  }

  // 主が変わったら、知っている状態から続きを動かす
  ensureSpawned(p) {
    const st = this.state(p.id);
    if (!st.spawned && this.isAuth(p.id)) this.spawnInitial(p);
  }
}
