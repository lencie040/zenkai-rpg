// イベント: ワールドボス (20分ごと)・経験値アップの時間・流星群 (毎時30分)・季節のイベント
// 時刻だけで決まるので、オンラインの全員が同じ予定を共有できる (サーバー不要)
import * as THREE from '../vendor/three.module.min.js';
import { G } from './game.js';
import { hashStr, jstParts, rand, mmss, clamp } from './util.js';
import { planetSpecies } from './monsters.js';

const BOSS_SLOT = 20 * 60 * 1000;
const BOSS_LEN = 12 * 60 * 1000;
const BOSS_TITLES = ['大魔物', '星喰い', '界獣', '汎異の王', '終焉の使い'];

const SEASONS = {
  12: { key: 'holiday', name: '全界ホリデー', item: 'gift', icon: '🎁', desc: '星のあちこちにプレゼントが！ 集めると良いものがもらえる', color: '#ff5a6a' },
  1: { key: 'newyear', name: '新春・全界まつり', item: 'gift', icon: '🧧', desc: 'お年玉袋が落ちている。集めると良いものがもらえる', color: '#ffd23a' },
  4: { key: 'hanami', name: '花見の季節', item: 'gift', icon: '🌸', desc: '桜の花びらの包みが落ちている', color: '#ffb0d0' },
  8: { key: 'summer', name: '夏まつり', item: 'gift', icon: '🎆', desc: '花火玉が落ちている', color: '#5ab0ff' },
  10: { key: 'halloween', name: 'ハロウィン', item: 'gift', icon: '🎃', desc: 'お菓子のかぼちゃが落ちている', color: '#ff8a1a' },
};

export class Events {
  constructor() {
    this.defeated = new Set(JSON.parse(sessionStorage.getItem('zk-bossdown') || '[]'));
    this.pickups = [];
    this.lastBossNotice = '';
    this.spawnT = 0;
    this.lastMeteorNotice = -1;
  }

  // ---------- ワールドボス ----------
  bossSlot(now = Date.now()) {
    const k = Math.floor(now / BOSS_SLOT);
    return { k, start: k * BOSS_SLOT, end: k * BOSS_SLOT + BOSS_LEN, next: (k + 1) * BOSS_SLOT };
  }
  bossPlanet(danId, k) {
    const dan = G.uni.dans.get(danId);
    const list = dan.planets.filter((p) => p.w.rec >= 8 || dan.planets.length < 10);
    return list[hashStr(`boss:${danId}:${k}`) % list.length];
  }
  bossInfo(danId = G.danId) {
    const s = this.bossSlot();
    const p = this.bossPlanet(danId, s.k);
    const key = `${danId}:${s.k}`;
    const now = Date.now();
    const sp = planetSpecies(p)[0];
    const name = `${BOSS_TITLES[s.k % BOSS_TITLES.length]}${sp.name}`;
    return { ...s, p, key, name, active: now < s.end && !this.defeated.has(key), lv: clamp(Math.max(p.w.rec, 15) + 5, 1, 110) };
  }
  markDefeated(key) {
    if (!key) return;
    this.defeated.add(key);
    sessionStorage.setItem('zk-bossdown', JSON.stringify([...this.defeated].slice(-20)));
  }

  maybeSpawnBoss(p, auth) {
    if (!auth || p.special) return;
    const b = this.bossInfo();
    if (!b.active || b.p !== p) return;
    const st = G.mons.state(p.id);
    if (!st.spawned) return;
    if ([...st.mons.values()].some((m) => m.boss && m.bossKey === b.key && !m.dead)) return;
    if (st.bossSpawned === b.key) return;
    st.bossSpawned = b.key;
    const n = G.net?.playersOn(p.id).length || 1;
    const sp = planetSpecies(p)[0];
    const bossSp = { ...sp, shape: 'gole' };
    const dir = p.town.clone().negate();
    G.mons.spawn(p, { slot: 'boss', sp: bossSp, lv: b.lv, boss: true, bossKey: b.key, dir, hpMul: 12 + (n - 1) * 8, name: b.name });
  }

  // ---------- 経験値アップ ----------
  expMul() {
    const { h, wd } = jstParts();
    let m = 1;
    if (h === 12 || h === 20 || h === 21) m = 1.5;
    if (wd === 0 || wd === 6) m *= 1.2;
    return m;
  }
  expLabel() {
    const m = this.expMul();
    return m > 1 ? `経験値×${m.toFixed(1)}` : '';
  }

  // ---------- 流星群 ----------
  meteorActive() {
    const { mi } = jstParts();
    return mi >= 30 && mi < 35;
  }
  season() {
    return SEASONS[jstParts().mo] || null;
  }

  // メニューに出す予定表
  schedule() {
    const now = Date.now();
    const b = this.bossInfo();
    const list = [];
    if (b.active && now >= b.start) list.push({ icon: '👑', name: `ワールドボス「${b.name}」`, where: `${b.p.w.name} (${b.p.w.id})・Lv${b.lv}`, when: `あと${mmss((b.end - now) / 1000)}`, live: true, lock: !G.save.unlocked('boss') ? 'Lv15から報酬' : '' });
    else list.push({ icon: '👑', name: 'ワールドボス', where: `次は ${this.bossPlanet(G.danId, b.k + 1).w.name}`, when: `${mmss((b.next - now) / 1000)}後`, lock: !G.save.unlocked('boss') ? 'Lv15から報酬' : '' });
    const p = jstParts();
    const mStart = p.mi < 30 ? (30 - p.mi) * 60 - p.s : p.mi >= 35 ? (90 - p.mi) * 60 - p.s : 0;
    list.push({ icon: '🌠', name: '流星群', where: '星のかけらが降ってくる (毎時30〜35分)', when: this.meteorActive() ? `開催中 あと${mmss((35 - p.mi) * 60 - p.s)}` : `${mmss(mStart)}後`, live: this.meteorActive() });
    const em = this.expMul();
    list.push({ icon: '✨', name: '経験値アップ', where: '12時台・20〜21時台は×1.5、土日は×1.2 (日本時間)', when: em > 1 ? `開催中 ×${em.toFixed(1)}` : '開催前', live: em > 1 });
    const s = this.season();
    if (s) list.push({ icon: s.icon, name: s.name, where: s.desc, when: '今月いっぱい', live: true });
    return list;
  }

  // ---------- 拾える物 (流星群・季節) ----------
  spawnPickup(kind) {
    const p = G.player.planet;
    if (!p || p.special) return;
    const d = new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize();
    const near = G.player.surfDir().clone().add(d.multiplyScalar(0.5 + Math.random())).normalize();
    const s = this.season();
    let mesh;
    if (kind === 'star') {
      mesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.5, 0), new THREE.MeshBasicMaterial({ color: '#fff2a0' }));
    } else {
      const g = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.7, 0.8), new THREE.MeshLambertMaterial({ color: s?.color || '#ff5a6a', emissive: s?.color || '#ff5a6a', emissiveIntensity: 0.3 }));
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.74, 0.2), new THREE.MeshBasicMaterial({ color: '#ffe066' }));
      const rib2 = rib.clone();
      rib2.rotation.y = Math.PI / 2;
      g.add(box, rib, rib2);
      mesh = g;
    }
    G.scene.add(mesh);
    const pk = { kind, p, dir: near, mesh, t: 0, fall: kind === 'star' ? 1.2 : 0 };
    this.pickups.push(pk);
    if (kind === 'star') G.fx.meteor(p, near, '#fff2a0', 1.2, 0.4);
  }

  collect(pk) {
    const save = G.save;
    if (pk.kind === 'star') {
      save.addItem('star', 1);
      G.ui.loot('⭐ 星のかけら');
    } else {
      save.addItem('gift', 1);
      const s = this.season();
      const r = Math.random();
      const lv = save.data.lv;
      if (r < 0.45) {
        const g = 50 + lv * 12;
        save.addGold(g);
        G.ui.loot(`${s?.icon || '🎁'} ${g}G`);
      } else if (r < 0.75) {
        save.addItem('stone', 2);
        G.ui.loot(`${s?.icon || '🎁'} 魔石×2`);
      } else if (r < 0.95) {
        save.addItem('potion', 2);
        G.ui.loot(`${s?.icon || '🎁'} 回復薬×2`);
      } else {
        save.addItem('star', 5);
        G.ui.loot(`${s?.icon || '🎁'} 星のかけら×5`);
      }
      const n = save.data.items.gift;
      if (n % 10 === 0) {
        const g = save.giftBox(n % 30 === 0 ? 'gearSSR' : 'gearSR');
        save.addGear(g);
        G.ui.banner(`${s?.name || 'イベント'}ボーナス！`, `${n}個集めた記念に ${g.name} をもらった`);
      }
    }
    G.fx.burst(pk.mesh.position, pk.kind === 'star' ? '#fff2a0' : '#ff8aa0', 20, 6);
    G.audio?.sfx('coin');
  }

  count(kind) {
    G.quests?.track(kind);
  }

  update(dt) {
    const now = Date.now();
    // ボスのお知らせ
    const b = this.bossInfo();
    if (b.active && now >= b.start && this.lastBossNotice !== b.key) {
      this.lastBossNotice = b.key;
      G.ui.announce(`👑 ワールドボス「${b.name}」(Lv${b.lv}) が ${b.p.w.name}(${b.p.w.id}) に出現！`, '#ffb0d0');
    }
    // 流星群・季節の拾い物
    this.spawnT -= dt;
    const pl = G.player;
    if (this.spawnT <= 0 && pl.planet && !pl.planet.special) {
      this.spawnT = 6;
      const mine = this.pickups.filter((x) => x.p === pl.planet);
      if (this.meteorActive() && mine.filter((x) => x.kind === 'star').length < 5) {
        this.spawnPickup('star');
        if (this.lastMeteorNotice !== jstParts().h) {
          this.lastMeteorNotice = jstParts().h;
          G.ui.announce('🌠 流星群が始まった！ 星のかけらを拾おう', '#fff2a0');
        }
      }
      if (this.season() && mine.filter((x) => x.kind === 'gift').length < 2 && Math.random() < 0.3) this.spawnPickup('gift');
    }
    for (const pk of this.pickups) {
      pk.t += dt;
      if (pk.p !== pl.planet) {
        pk.gone = true;
      } else {
        const h = pk.fall > 0 && pk.t < pk.fall ? 0 : 0.8 + Math.sin(pk.t * 3) * 0.2;
        pk.mesh.visible = !(pk.fall > 0 && pk.t < pk.fall);
        pk.mesh.position.copy(pk.p.pos).addScaledVector(pk.dir, pk.p.R + h);
        pk.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), pk.dir);
        pk.mesh.rotateY(pk.t * 2);
        if (pk.mesh.visible && pk.mesh.position.distanceTo(pl.pos) < 2.2 && !pl.dead) {
          this.collect(pk);
          pk.gone = true;
        }
        if (pk.t > 90) pk.gone = true;
      }
      if (pk.gone) {
        G.scene.remove(pk.mesh);
        pk.mesh.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
      }
    }
    this.pickups = this.pickups.filter((x) => !x.gone);
  }
}
