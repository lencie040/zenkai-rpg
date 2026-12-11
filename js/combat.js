// 戦闘: スキルの発動・ダメージ計算・被ダメージ・報酬・仲間呼び
// オート戦闘はなし。ボタン (キー) を押したときだけ攻撃する
import * as THREE from '../vendor/three.module.min.js';
import { G } from './game.js';
import { clamp, rand, pick, typeColor, effectiveness } from './util.js';
import { SLOT_UNLOCK } from './kits.js';
import { monsterExp, monsterGold } from './save.js';
import { rollGear, RARITY, CONSUMABLES } from './items.js';
import { Avatar } from './avatar.js';

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion();

export class Combat {
  constructor() {
    this.cds = [0, 0, 0, 0, 0];
    this.cdMax = [1, 1, 1, 1, 1];
    this.target = null;
    this.combo = 0;
    this.comboT = 0;
    this.buff = { atk: 0, haste: 0, open: 0, shield: 0 };
    this.orbs = [];
    this.traps = [];
    this.bolts = [];
    this.summons = [];
    this.potionCd = 0;
    this.lastHurt = -99;
    this.lastAttack = -99;
    this.summonCd = 0;
    this.deadT = 0;
  }

  skills() {
    return G.save.kit().skills;
  }
  slotOpen(i) {
    return G.save.data.lv >= SLOT_UNLOCK[i];
  }
  inCombat() {
    return G.time - this.lastHurt < 6 || G.time - this.lastAttack < 4;
  }

  // ---------- 狙い ----------
  validTarget(m) {
    if (!m || m.dead) return false;
    if (m.pid !== G.player.planet?.id) return false;
    return G.mons.worldPos(m, _v).distanceTo(G.player.pos) < 30;
  }
  acquire(maxD = 22) {
    if (this.validTarget(this.target)) return this.target;
    const pl = G.player;
    let best = null, bs = Infinity;
    for (const m of G.mons.list(pl.planet.id)) {
      const mp = G.mons.worldPos(m, _v);
      const d = mp.distanceTo(pl.pos);
      if (d > maxD) continue;
      _v2.copy(mp).sub(pl.pos).normalize();
      const front = _v2.dot(pl.facing);
      const score = d * (1.4 - front * 0.6);
      if (score < bs) { bs = score; best = m; }
    }
    this.target = best;
    return best;
  }
  cycleTarget() {
    const pl = G.player;
    const list = G.mons.list(pl.planet.id).map((m) => ({ m, d: G.mons.worldPos(m, _v).distanceTo(pl.pos) })).filter((x) => x.d < 30).sort((a, b) => a.d - b.d);
    if (!list.length) { this.target = null; return; }
    const i = list.findIndex((x) => x.m === this.target);
    this.target = list[(i + 1) % list.length].m;
  }

  // プレイヤーから見た位置 (前方距離・横・距離)
  rel(m) {
    const pl = G.player;
    const mp = G.mons.worldPos(m, _v);
    const d = mp.clone().sub(pl.pos);
    const dist = d.length();
    d.addScaledVector(pl.up, -d.dot(pl.up));
    const right = _v2.crossVectors(pl.facing, pl.up).normalize();
    return { fwd: d.dot(pl.facing), side: d.dot(right), dist, size: m.size || 1 };
  }

  faceTarget(m) {
    if (!m) return;
    const pl = G.player;
    const d = G.mons.worldPos(m, _v).sub(pl.pos);
    d.addScaledVector(pl.up, -d.dot(pl.up));
    if (d.lengthSq() > 0.01) pl.facing.copy(d.normalize());
  }

  // ---------- ダメージ計算 ----------
  calc(skill, m, mult = 1) {
    const s = G.save.stats();
    const pe = s.pe;
    const kit = G.save.kit();
    const atk = skill.cat === 'p' ? s.atkP : s.atkS;
    const L = m.lv;
    const def = (6 + L * 2) * (m.elite ? 1.2 : 1) * (m.boss ? 1.35 : 1);
    let dmg = (skill.power / 40) * atk * (60 / (60 + def)) * mult;
    let eff = effectiveness(skill.type, [m.type]);
    if (eff === 0) eff = 0.25;
    dmg *= eff;
    if (kit.types.includes(skill.type)) dmg *= 1.2;
    const hpR = G.save.hp / s.maxHp;
    if (pe.lowHpPower && hpR <= 0.5) dmg *= 1 + pe.lowHpPower;
    for (const tb of pe.typeBoosts || []) if (tb.type === skill.type) dmg *= tb.k;
    if (this.buff.atk > 0) dmg *= 1.35;
    if (this.buff.open > 0) dmg *= 1.25;
    if (pe.generic) dmg *= 1 + pe.generic;
    const crit = Math.random() < s.crit;
    if (crit) dmg *= 1.6;
    if (pe.inflict && Math.random() < pe.inflict) dmg *= 1.3;
    dmg *= rand(0.92, 1.08);
    return { dmg: Math.max(1, Math.round(dmg)), crit, eff };
  }

  hit(skill, m, mult = 1, opts = {}) {
    if (!m || m.dead) return 0;
    const r = this.calc(skill, m, mult);
    const pos = G.mons.worldPos(m, new THREE.Vector3()).addScaledVector(G.player.up, 1.4 * (m.size || 1));
    const col = r.crit ? '#ffe04a' : r.eff >= 2 ? '#ff8a5a' : r.eff < 1 ? '#a0a8b8' : '#ffffff';
    G.fx.number(pos, `${r.dmg}${r.crit ? '!' : ''}`, col, r.crit || skill.shape === 'ult');
    if (r.eff >= 2 && Math.random() < 0.5) G.fx.number(pos.clone().addScaledVector(G.player.up, 0.8), 'ばつぐん!', '#ff8a5a');
    if (r.eff < 1 && Math.random() < 0.3) G.fx.number(pos.clone().addScaledVector(G.player.up, 0.8), 'いまひとつ…', '#a0a8b8');
    G.fx.burst(pos, skill.color || typeColor(skill.type), 6, 4, 0.35);
    G.mons.damage(m, r.dmg);
    if (opts.drain) this.heal(r.dmg * 0.5, true);
    this.lastAttack = G.time;
    G.audio?.sfx(r.crit ? 'crit' : 'hit');
    return r.dmg;
  }

  monstersWhere(pred) {
    const out = [];
    for (const m of G.mons.list(G.player.planet.id)) {
      const r = this.rel(m);
      if (pred(r, m)) out.push(m);
    }
    return out;
  }
  monstersNearDir(dir, radius) {
    const p = G.player.planet;
    return G.mons.list(p.id).filter((m) => m.dir.angleTo(dir) * p.R < radius + (m.size || 1) * 0.6);
  }

  // ---------- スキルを使う ----------
  use(i) {
    const pl = G.player;
    if (G.paused || pl.dead || pl.flight || !pl.planet) return;
    if (!this.slotOpen(i)) {
      G.ui.toast(`Lv${SLOT_UNLOCK[i]}で解禁されます`, 'dim');
      return;
    }
    if (this.cds[i] > 0) return;
    const sk = this.skills()[i];
    const s = G.save.stats();
    const cd = sk.basic ? sk.cd : sk.cd * (1 - s.cdr);
    const m = sk.util ? null : this.acquire(sk.shape === 'melee' ? 8 : 24);
    if (m) this.faceTarget(m);
    this.cdMax[i] = cd;
    this.cds[i] = cd;
    this.lastAttack = G.time;
    this.cast(sk, m);
    G.net?.send({ t: 'cast', s: sk.shape, c: sk.color, d: pl.surfDir().toArray().map((x) => +x.toFixed(3)), f: pl.facing.toArray().map((x) => +x.toFixed(3)), td: m ? m.dir.toArray().map((x) => +x.toFixed(3)) : null, n: sk.basic ? '' : sk.name });
    if (!sk.basic) G.quests?.track('skill', { slot: i });
  }

  cast(sk, m) {
    const pl = G.player;
    const p = pl.planet;
    const pd = pl.surfDir();
    const col = sk.color || typeColor(sk.type);
    const aimDir = m ? m.dir.clone() : this.ahead(7);
    switch (sk.shape) {
      case 'melee': {
        if (sk.basic) {
          this.combo = G.time - this.comboT < 0.9 ? (this.combo + 1) % 3 : 0;
          this.comboT = G.time;
        }
        const k = sk.basic && this.combo === 2 ? 1.5 : 1;
        const range = (sk.range || 3.6) * (sk.basic ? 1 : 1.25);
        G.fx.slash(pl.pos, pl.up, pl.facing, col, sk.basic ? 1 : 1.4);
        const hits = this.monstersWhere((r) => r.dist < range + r.size * 0.8 && r.fwd > -0.3 && Math.abs(r.side) < range * 0.9);
        hits.forEach((x) => this.hit(sk, x, k));
        G.audio?.sfx('swing');
        break;
      }
      case 'bolt':
      case 'drain':
        this.shoot(sk, m, pl.facing.clone(), { homing: m ? 1 : 0, drain: sk.shape === 'drain' });
        G.audio?.sfx('shoot');
        break;
      case 'barrage':
        for (let k = -2; k <= 2; k++) this.shoot(sk, m, pl.facing.clone().applyAxisAngle(pl.up, k * 0.22), { homing: m ? 0.35 : 0, life: 0.7 });
        G.audio?.sfx('shoot');
        break;
      case 'beam': {
        const L = 16;
        const end = this.ahead(L);
        G.fx.beam(p, pd, end, col, 1.1, 0.45);
        this.monstersWhere((r) => r.fwd > -0.5 && r.fwd < L + 1 && Math.abs(r.side) < 1.7 + r.size * 0.5).forEach((x) => this.hit(sk, x));
        G.audio?.sfx('beam');
        break;
      }
      case 'cone': {
        for (let k = 0; k < 26; k++) {
          const dir = pl.facing.clone().applyAxisAngle(pl.up, rand(-0.55, 0.55)).multiplyScalar(rand(9, 16)).addScaledVector(pl.up, rand(0, 2));
          G.fx.particle(pl.pos.clone().addScaledVector(pl.up, 1), dir, col, 0.5);
        }
        this.monstersWhere((r) => r.dist < 8 + r.size * 0.6 && r.fwd > 0 && Math.abs(Math.atan2(r.side, r.fwd)) < 0.75).forEach((x) => this.hit(sk, x));
        G.audio?.sfx('whoosh');
        break;
      }
      case 'nova': {
        G.fx.decal(p, pd, { r: 0.1, maxR: 6.5, color: col, dur: 0.35, grow: true, fade: false });
        G.fx.burst(pl.pos.clone().addScaledVector(pl.up, 1), col, 30, 9);
        this.monstersNearDir(pd, 6.5).forEach((x) => this.hit(sk, x));
        G.fx.kick(0.15);
        G.audio?.sfx('boom');
        break;
      }
      case 'meteor': {
        const dir = aimDir.clone();
        G.fx.decal(p, dir, { r: 4, color: col, dur: 0.6, fill: true });
        G.fx.meteor(p, dir, col, 0.55, 1.4);
        setTimeout(() => {
          if (G.player.planet !== p) return;
          G.fx.burst(p.pos.clone().addScaledVector(dir, p.R + 0.6), col, 30, 10);
          G.fx.kick(0.2);
          this.monstersNearDir(dir, 4).forEach((x) => this.hit(sk, x));
          G.audio?.sfx('boom');
        }, 560);
        break;
      }
      case 'dash': {
        const L = 9;
        const hits = this.monstersWhere((r) => r.fwd > -0.5 && r.fwd < L + 1 && Math.abs(r.side) < 2 + r.size * 0.5);
        pl.dash(L, 0.22);
        for (let k = 0; k < 16; k++) G.fx.particle(pl.pos.clone().addScaledVector(pl.up, 1), pl.facing.clone().multiplyScalar(-rand(2, 8)).addScaledVector(pl.up, rand(-1, 1)), col, 0.4);
        setTimeout(() => hits.forEach((x) => this.hit(sk, x)), 140);
        G.audio?.sfx('whoosh');
        break;
      }
      case 'slam':
        this.slamSkill = sk;
        pl.slam();
        G.audio?.sfx('jump');
        break;
      case 'chain': {
        let cur = m || this.acquire(16);
        const done = new Set();
        let from = pl.pos.clone().addScaledVector(pl.up, 1.2);
        for (let k = 0; k < 4 && cur; k++) {
          done.add(cur);
          const to = G.mons.worldPos(cur, new THREE.Vector3()).addScaledVector(pl.up, 1);
          this.zap(from, to, col);
          this.hit(sk, cur, k === 0 ? 1 : 0.8);
          from = to;
          const prev = cur;
          cur = G.mons.list(p.id).filter((x) => !done.has(x) && !x.dead).map((x) => ({ x, d: G.mons.worldPos(x, _v).distanceTo(G.mons.worldPos(prev, _v2)) })).filter((o) => o.d < 9).sort((a, b) => a.d - b.d)[0]?.x;
        }
        G.audio?.sfx('zap');
        break;
      }
      case 'orb':
        this.orbs.forEach((o) => G.scene.remove(o.mesh));
        this.orbs = [0, 1, 2].map((k) => {
          const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.4, 10, 8), new THREE.MeshBasicMaterial({ color: col }));
          G.scene.add(mesh);
          return { mesh, a: (k / 3) * Math.PI * 2, life: 6, tick: 0, sk };
        });
        G.audio?.sfx('magic');
        break;
      case 'trap': {
        const dir = aimDir.clone();
        const d = G.fx.decal(p, dir, { r: 3.6, color: col, dur: 5, fade: false });
        d.mesh.material.uniforms.uFill.value = 1;
        this.traps.push({ p, dir, life: 5, tick: 0, sk, col });
        G.audio?.sfx('magic');
        break;
      }
      case 'buff':
        this.buff.atk = 8;
        G.fx.burst(pl.pos.clone().addScaledVector(pl.up, 1.2), '#ff7a3a', 30, 6);
        G.ui.toast(`${sk.name}！ 与ダメージ+35%`, 'buff');
        G.audio?.sfx('buff');
        break;
      case 'haste':
        this.buff.haste = 6;
        G.fx.burst(pl.pos.clone().addScaledVector(pl.up, 1.2), '#9affc8', 30, 6);
        G.ui.toast(`${sk.name}！ 移動速度アップ`, 'buff');
        G.audio?.sfx('buff');
        break;
      case 'shield':
        this.buff.shield = 8;
        G.save.shield = Math.round(G.save.stats().maxHp * 0.3);
        G.fx.burst(pl.pos.clone().addScaledVector(pl.up, 1.2), '#8ac8ff', 30, 6);
        G.ui.toast(`${sk.name}！ バリアを張った`, 'buff');
        G.audio?.sfx('buff');
        break;
      case 'heal': {
        const amt = G.save.stats().maxHp * 0.3;
        this.heal(amt);
        G.fx.burst(pl.pos.clone().addScaledVector(pl.up, 1.2), '#5aff8a', 36, 6, 0.9);
        G.fx.decal(p, pd, { r: 0.1, maxR: 12, color: '#5aff8a', dur: 0.5, grow: true, fade: false });
        G.net?.healNearby(amt * 0.8, 12);
        G.audio?.sfx('heal');
        break;
      }
      case 'ult': {
        G.ui.cutin(G.save.char(), sk);
        G.fx.flashScreen(col, 400);
        G.fx.kick(0.5);
        G.fx.decal(p, pd, { r: 0.1, maxR: 10, color: col, dur: 0.5, grow: true, fade: false });
        G.fx.burst(pl.pos.clone().addScaledVector(pl.up, 1.5), col, 80, 14, 1);
        this.monstersNearDir(pd, 10).forEach((x) => this.hit(sk, x));
        for (let k = 0; k < 6; k++) {
          const dir = pd.clone().applyAxisAngle(pl.facing, rand(-1, 1) * (7 / p.R)).applyAxisAngle(pl.up, 0).add(new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(6 / p.R)).normalize();
          G.fx.meteor(p, dir, col, 0.4 + k * 0.12, 1.1);
          setTimeout(() => {
            if (G.player.planet !== p) return;
            G.fx.burst(p.pos.clone().addScaledVector(dir, p.R + 0.5), col, 16, 8);
            this.monstersNearDir(dir, 3.2).forEach((x) => this.hit({ ...sk, power: 110 }, x));
          }, (0.4 + k * 0.12) * 1000);
        }
        G.audio?.sfx('ult');
        break;
      }
    }
  }

  ahead(dist) {
    const pl = G.player;
    const p = pl.planet;
    const pd = pl.surfDir();
    const ax = _v.crossVectors(pd, pl.facing).normalize();
    _q.setFromAxisAngle(ax, dist / p.R);
    return pd.clone().applyQuaternion(_q).normalize();
  }

  onSlamLand() {
    const pl = G.player;
    const sk = this.slamSkill;
    if (!sk) return;
    this.slamSkill = null;
    const p = pl.planet;
    const pd = pl.surfDir();
    G.fx.decal(p, pd, { r: 0.1, maxR: 6, color: sk.color, dur: 0.4, grow: true, fade: false });
    G.fx.burst(pl.pos.clone().addScaledVector(pl.up, 0.4), sk.color, 30, 9);
    G.fx.kick(0.35);
    this.monstersNearDir(pd, 6).forEach((x) => this.hit(sk, x));
    G.audio?.sfx('boom');
  }

  zap(a, b, col) {
    const pts = [a.clone()];
    for (let i = 1; i < 6; i++) pts.push(a.clone().lerp(b, i / 6).add(new THREE.Vector3(rand(-0.5, 0.5), rand(-0.5, 0.5), rand(-0.5, 0.5))));
    pts.push(b.clone());
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: col, transparent: true }));
    G.fx.temp(line, 0.25, (o, k) => { o.material.opacity = 1 - k; });
  }

  shoot(sk, target, fwd, { homing = 0, life = 0.9, drain = false } = {}) {
    const pl = G.player;
    const p = pl.planet;
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(sk.basic ? 0.28 : 0.38, 10, 8), new THREE.MeshBasicMaterial({ color: sk.color }));
    G.scene.add(mesh);
    this.bolts.push({ p, dir: pl.surfDir(), fwd: fwd.addScaledVector(pl.up, -fwd.dot(pl.up)).normalize(), speed: 34, life, target, homing, sk, mesh, drain, h: 1.1 });
  }

  heal(amt, quiet = false) {
    const s = G.save.stats();
    const before = G.save.hp;
    G.save.hp = Math.min(s.maxHp, G.save.hp + amt);
    const got = Math.round(G.save.hp - before);
    if (got > 0 && !quiet) G.fx.number(G.player.pos.clone().addScaledVector(G.player.up, 2.6), `+${got}`, '#5aff8a');
  }

  usePotion() {
    const pl = G.player;
    if (pl.dead || this.potionCd > 0) return;
    const items = G.save.data.items;
    const key = G.save.hp / G.save.stats().maxHp < 0.4 && items.hipotion > 0 ? 'hipotion' : items.potion > 0 ? 'potion' : items.hipotion > 0 ? 'hipotion' : null;
    if (!key) {
      G.ui.toast('回復薬がありません (クエストボードのショップで買えます)', 'dim');
      return;
    }
    items[key]--;
    const c = CONSUMABLES[key];
    this.heal(G.save.stats().maxHp * c.heal);
    this.potionCd = 6;
    G.fx.burst(pl.pos.clone().addScaledVector(pl.up, 1.2), '#5aff8a', 20, 4);
    G.audio?.sfx('heal');
    G.save.persist();
    G.quests?.track('potion');
  }

  // ---------- 被ダメージ ----------
  hurtPlayer(m, mult, kind) {
    const pl = G.player;
    if (pl.dead || pl.flight || pl.invuln > 0) return;
    const s = G.save.stats();
    const pe = s.pe;
    const evade = (pe.evade || 0) + (this.buff.haste > 0 ? 0.25 : 0);
    if (Math.random() < evade) {
      G.fx.number(pl.pos.clone().addScaledVector(pl.up, 2.4), 'MISS', '#bfe6f7');
      pl.invuln = 0.3;
      return;
    }
    const L = m.lv || 1;
    const atk = (8 + L * 3) * (m.elite ? 1.3 : 1) * (m.boss ? 1.6 : 1);
    const def = (s.defP + s.defS) / 2;
    let eff = effectiveness(m.type || '無', G.save.kit().types);
    eff = clamp(eff === 0 ? 0.5 : eff, 0.5, 2);
    let dmg = 0.75 * atk * (60 / (60 + def)) * mult * eff * (1 - (pe.guard || 0)) * rand(0.9, 1.1);
    dmg = Math.max(1, Math.round(dmg));
    if (G.save.shield > 0) {
      const ab = Math.min(G.save.shield, dmg);
      G.save.shield -= ab;
      dmg -= ab;
      if (ab) G.fx.number(pl.pos.clone().addScaledVector(pl.up, 2.6), `🛡${ab}`, '#8ac8ff');
    }
    if (dmg <= 0) return;
    G.save.hp -= dmg;
    this.lastHurt = G.time;
    pl.invuln = 0.45;
    G.fx.number(pl.pos.clone().addScaledVector(pl.up, 2.4), `-${dmg}`, '#ff5a6a', dmg > s.maxHp * 0.2);
    G.fx.kick(0.18);
    G.ui.hurtFlash();
    G.audio?.sfx('hurt');
    if (kind === 'wave' || kind === 'slam') G.ui.hint('jumpdodge', '地面を走る攻撃は、ジャンプでかわせます！');
    // 仲間呼び
    if (pe.summon && this.summonCd <= 0 && G.save.hp / s.maxHp < 0.5) this.callFriend();
    if (G.save.hp <= 0) this.die();
  }

  die() {
    const pl = G.player;
    G.save.hp = 0;
    pl.dead = true;
    this.deadT = 5;
    G.save.data.stats.deaths++;
    G.ui.death(true);
    G.audio?.sfx('down');
    this.target = null;
  }

  // ---------- 報酬 ----------
  reward(m, share = 1) {
    const save = G.save;
    const lv = save.data.lv;
    const L = m.lv;
    let k = clamp(1 - (lv - L - 5) * 0.12, 0.15, 1.25);
    if (m.elite) k *= 5;
    if (m.boss) k *= 25;
    if (m.tower) k *= 1.5;
    const exp = Math.max(1, Math.round(monsterExp(L) * k * share));
    const gold = Math.round(monsterGold(L) * (m.elite ? 6 : m.boss ? 40 : 1) * share * rand(0.8, 1.2));
    save.addExp(exp, true);
    save.addGold(gold);
    const pos = G.player.pos.clone().addScaledVector(G.player.up, 3);
    G.fx.number(pos, `+${exp} EXP`, '#9affc8');
    if (gold) G.fx.number(pos.clone().addScaledVector(G.player.up, 0.6), `+${gold} G`, '#ffe066');
    // 魔石
    const stones = m.boss ? 12 : m.elite ? 3 : Math.random() < 0.22 ? 1 : 0;
    if (stones) {
      save.addItem('stone', stones);
      G.ui.loot(`💎 魔石 ×${stones}`);
    }
    if (Math.random() < (m.boss ? 1 : m.elite ? 0.5 : 0.04)) {
      const n = m.boss ? 3 : 1;
      save.addItem('potion', n);
      G.ui.loot(`🧪 回復薬 ×${n}`);
    }
    const gear = rollGear(L, { boss: m.boss, elite: m.elite });
    if (gear) {
      const kept = save.addGear(gear);
      G.ui.loot(`${RARITY[gear.r].n} ${gear.name}`, RARITY[gear.r].col, !kept);
      if (gear.r >= 3) G.audio?.sfx('rare');
    }
    save.data.stats.kills++;
    if (m.elite) save.data.stats.eliteKills++;
    if (m.boss) {
      save.data.stats.bossKills++;
      G.ui.banner('ワールドボス撃破！', `${m.name} を倒した`);
    }
    G.quests?.track('kill', { pid: m.pid, type: m.type, elite: m.elite, boss: m.boss, lv: L });
    save.checkAch();
    G.player.refreshLabel?.();
  }

  // ---------- 仲間呼び (特性「〜一族」など) ----------
  callFriend() {
    this.summonCd = 60;
    const me = G.save.char();
    const pool = G.model.chars.filter((c) => c.id !== me.id && (me.zoku ? c.zoku === me.zoku : c.hani === me.hani));
    const c = pool.length ? pick(pool) : pick(G.model.chars);
    const av = new Avatar(c, { name: c.name, sub: '助っ人', nameColor: '#ffe0a0', labelScale: 1.1 });
    G.scene.add(av.group);
    const off = rand(0, Math.PI * 2);
    this.summons.push({ av, c, life: 18, shot: 0, off });
    G.ui.toast(`${c.name} が助けに来た！`, 'buff');
    G.audio?.sfx('magic');
  }

  // ---------- 毎フレーム ----------
  update(dt) {
    for (let i = 0; i < 5; i++) this.cds[i] = Math.max(0, this.cds[i] - dt);
    this.potionCd = Math.max(0, this.potionCd - dt);
    this.summonCd = Math.max(0, this.summonCd - dt);
    for (const k in this.buff) this.buff[k] = Math.max(0, this.buff[k] - dt);
    if (this.buff.shield <= 0) G.save.shield = 0;
    const pl = G.player;
    pl.speedMul = this.buff.haste > 0 ? 1.45 : 1;
    const s = G.save.stats();
    // 復活待ち
    if (pl.dead) {
      this.deadT -= dt;
      G.ui.deathCount(Math.ceil(this.deadT));
      if (this.deadT <= 0) {
        G.ui.death(false);
        pl.respawn();
      }
    } else {
      // 自然回復
      const pe = s.pe;
      let regen = pe.regen ? s.maxHp * pe.regen : 0;
      if (!this.inCombat()) regen += s.maxHp * 0.04;
      if (regen) G.save.hp = Math.min(s.maxHp, G.save.hp + regen * dt);
      if (pe.rain && Math.random() < 0.6) {
        const d = new THREE.Vector3(rand(-4, 4), 0, rand(-4, 4));
        G.fx.particle(pl.pos.clone().add(d).addScaledVector(pl.up, 7), pl.up.clone().multiplyScalar(-12), '#9ad0ff', 0.5);
      }
    }
    if (this.target && !this.validTarget(this.target)) this.target = null;

    // 弾
    for (const b of this.bolts) {
      b.life -= dt;
      if (b.p !== pl.planet) b.life = 0;
      if (b.target && !b.target.dead && b.homing) {
        const td = b.target.dir;
        const want = td.clone().sub(b.dir);
        want.addScaledVector(b.dir, -want.dot(b.dir));
        if (want.lengthSq() > 1e-8) b.fwd.lerp(want.normalize(), Math.min(1, 10 * b.homing * dt)).normalize();
      }
      const ax = _v.crossVectors(b.dir, b.fwd).normalize();
      _q.setFromAxisAngle(ax, (b.speed * dt) / b.p.R);
      b.dir.applyQuaternion(_q).normalize();
      b.fwd.applyQuaternion(_q);
      b.fwd.addScaledVector(b.dir, -b.fwd.dot(b.dir)).normalize();
      b.mesh.position.copy(b.p.pos).addScaledVector(b.dir, b.p.R + b.h);
      if (Math.random() < 0.7) G.fx.particle(b.mesh.position, _v2.set(0, 0, 0), b.sk.color, 0.25);
      for (const m of G.mons.list(b.p.id)) {
        if (m.dir.angleTo(b.dir) * b.p.R < 0.9 + (m.size || 1) * 0.5) {
          this.hit(b.sk, m, 1, { drain: b.drain });
          b.life = 0;
          break;
        }
      }
      if (b.life <= 0) {
        G.scene.remove(b.mesh);
        b.mesh.geometry.dispose();
        b.mesh.material.dispose();
      }
    }
    this.bolts = this.bolts.filter((b) => b.life > 0);

    // まわる玉
    for (const o of this.orbs) {
      o.life -= dt;
      o.a += dt * 4;
      o.tick -= dt;
      const p = pl.planet;
      const right = _v.crossVectors(pl.facing, pl.up).normalize();
      const off = pl.facing.clone().multiplyScalar(Math.cos(o.a) * 2.6).addScaledVector(right, Math.sin(o.a) * 2.6);
      o.mesh.position.copy(pl.pos).add(off).addScaledVector(pl.up, 1.1);
      if (o.tick <= 0) {
        o.tick = 0.35;
        for (const m of G.mons.list(p.id)) if (G.mons.worldPos(m, _v2).distanceTo(o.mesh.position) < 1.8 + (m.size || 1) * 0.5) this.hit(o.sk, m);
      }
      if (o.life <= 0) {
        G.scene.remove(o.mesh);
        o.mesh.geometry.dispose();
        o.mesh.material.dispose();
      }
    }
    this.orbs = this.orbs.filter((o) => o.life > 0);
    // 罠
    for (const t of this.traps) {
      t.life -= dt;
      t.tick -= dt;
      if (t.tick <= 0 && t.p === pl.planet) {
        t.tick = 0.5;
        this.monstersNearDir(t.dir, 3.6).forEach((m) => this.hit(t.sk, m));
        G.fx.burst(t.p.pos.clone().addScaledVector(t.dir, t.p.R + 0.4), t.col, 4, 3, 0.4);
      }
    }
    this.traps = this.traps.filter((t) => t.life > 0);
    // 助っ人
    for (const sm of this.summons) {
      sm.life -= dt;
      sm.shot -= dt;
      const p = pl.planet;
      const right = _v.crossVectors(pl.facing, pl.up).normalize();
      const want = pl.pos.clone().addScaledVector(right, Math.cos(sm.off) * 2.4).addScaledVector(pl.facing, -1.5 + Math.sin(sm.off));
      const d = want.sub(p.pos).normalize();
      const pos = p.pos.clone().addScaledVector(d, p.R);
      sm.av.group.position.lerp(pos, 1 - Math.exp(-6 * dt));
      sm.av.place(sm.av.group.position, d);
      sm.av.animate(dt, true, false, 0, 0);
      if (sm.shot <= 0) {
        sm.shot = 1.1;
        const m = G.mons.nearest(sm.av.group.position, 14);
        if (m) {
          const sk = { name: '助っ人', type: sm.c.types[0], color: typeColor(sm.c.types[0]), power: 70, cat: 's', shape: 'bolt' };
          this.zap(sm.av.group.position.clone().addScaledVector(d, 1.2), G.mons.worldPos(m, new THREE.Vector3()).addScaledVector(d, 1), sk.color);
          this.hit(sk, m);
        }
      }
      if (sm.life <= 0 || pl.dead) {
        G.scene.remove(sm.av.group);
        sm.av.dispose();
        sm.done = true;
      }
    }
    this.summons = this.summons.filter((x) => !x.done);
  }

  clearPlanetStuff() {
    for (const o of this.orbs) G.scene.remove(o.mesh);
    this.orbs = [];
    this.traps = [];
    for (const b of this.bolts) G.scene.remove(b.mesh);
    this.bolts = [];
    this.target = null;
  }

  // 他のプレイヤーのスキルの見た目
  remoteCast(msg, rp) {
    if (!rp || rp.planet !== G.player.planet?.id) return;
    const p = G.player.planet;
    const d = new THREE.Vector3().fromArray(msg.d);
    const f = new THREE.Vector3().fromArray(msg.f);
    const pos = p.pos.clone().addScaledVector(d, p.R);
    const col = msg.c || '#ffffff';
    switch (msg.s) {
      case 'melee': G.fx.slash(pos, d, f, col); break;
      case 'nova': case 'ult': case 'heal':
        G.fx.decal(p, d, { r: 0.1, maxR: msg.s === 'ult' ? 10 : msg.s === 'heal' ? 12 : 6.5, color: col, dur: 0.4, grow: true, fade: false });
        G.fx.burst(pos.clone().addScaledVector(d, 1), col, 30, 8);
        break;
      case 'beam': {
        const ax = new THREE.Vector3().crossVectors(d, f).normalize();
        const end = d.clone().applyAxisAngle(ax, 16 / p.R);
        G.fx.beam(p, d, end, col);
        break;
      }
      case 'meteor': if (msg.td) G.fx.meteor(p, new THREE.Vector3().fromArray(msg.td), col, 0.55, 1.4); break;
      default:
        if (msg.td) this.zap(pos.clone().addScaledVector(d, 1.2), p.pos.clone().addScaledVector(new THREE.Vector3().fromArray(msg.td), p.R + 1), col);
        else G.fx.burst(pos.clone().addScaledVector(d, 1.2), col, 12, 6);
    }
    if (msg.n && rp.avatar) rp.avatar.say(msg.n, 1.6);
  }
}
