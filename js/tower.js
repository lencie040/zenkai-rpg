// 試練の塔: 専用の小さな星で、押し寄せる魔物の波を倒して階を上る (ひとり用)
import * as THREE from '../vendor/three.module.min.js';
import { G } from './game.js';
import { clamp, rand, pick } from './util.js';
import { PlanetView } from './planets.js';
import { SPECIES } from './monsters.js';
import { makeGear } from './items.js';

const TYPES = ['炎', '水', '草', '電', '氷', '闘', '毒', '地', '飛', '超', '虫', '岩', '霊', '竜', '悪', '鋼', '妖', '光', '闇', '月'];

export class Tower {
  constructor() {
    this.planet = null;
    this.active = false;
  }

  floorLevel(f) {
    return clamp(4 + f * 2, 1, 110);
  }

  enter(fromPlanet, floor) {
    if (this.active) return;
    this.from = fromPlanet;
    this.floor = floor;
    this.wave = 0;
    this.waves = floor % 5 === 0 ? 4 : 3;
    this.active = true;
    this.cleared = false;
    const R = 16;
    const lv = this.floorLevel(floor);
    const theme = { ground: '#3a3060', sky: '#b080ff', props: [{ kind: 'pillar', color: '#c8b8ff', weight: 3 }, { kind: 'crystal', color: '#d0a0ff', weight: 3 }, { kind: 'obelisk', color: null, weight: 1 }], particle: 'spark', landmark: 'tower', hobbies: [] };
    const w = { id: `塔${floor}F`, name: `試練の塔 ${floor}階`, num: 0, rec: lv, theme, seed: 777 + floor, residents: [], dan: G.danId };
    const center = G.planet.pos.clone().add(new THREE.Vector3(0, 2600, 0));
    this.planet = { id: 'tower:' + G.uid, w, R, pos: center, special: true, links: [], bridges: [], pads: [], town: new THREE.Vector3(0, 1, 0), letter: '塔', dan: G.danId, cluster: null };
    this.view = new PlanetView(this.planet);
    this.view.setFull(true);
    this.view.label.visible = false;
    G.world.group.add(this.view.group);
    G.activePlanets = [this.planet];
    G.player.flight = null;
    G.player.placeOn(this.planet, new THREE.Vector3(0, 1, 0));
    G.game.arrive(this.planet);
    G.ui.banner(`試練の塔 ${floor}階`, `魔物Lv${lv}・${this.waves}つの波を倒せ！`);
    this.next = G.time + 2.5;
    G.mons.state(this.planet.id).spawned = true;
  }

  spawnWave() {
    this.wave++;
    const p = this.planet;
    const lv = this.floorLevel(this.floor);
    const last = this.wave === this.waves;
    const n = 3 + Math.floor(this.floor / 4);
    const shapes = Object.keys(SPECIES);
    const t = pick(TYPES);
    for (let i = 0; i < n; i++) {
      const sh = shapes[(i + this.wave) % shapes.length];
      const sp = { type: Math.random() < 0.6 ? t : pick(TYPES), shape: sh, name: '塔の' + SPECIES[sh].name };
      const d = new THREE.Vector3(rand(-1, 1), rand(-0.3, 1), rand(-1, 1)).normalize();
      const m = G.mons.spawn(p, { slot: `w${this.wave}-${i}`, sp, lv, dir: d });
      m.tower = true;
      m.state = 'chase';
      m.target = G.uid;
      m.aggro = 40;
    }
    if (last && this.floor % 5 === 0) {
      const m = G.mons.spawn(p, { slot: 'keeper', sp: { type: pick(TYPES), shape: 'gole', name: '塔の番人' }, lv: lv + 3, elite: true, dir: new THREE.Vector3(0, -1, 0), hpMul: 1.5, name: `塔の番人 (${this.floor}階)` });
      m.tower = true;
      m.aggro = 40;
    }
    G.ui.toast(`第${this.wave}波 (${this.wave}/${this.waves})`, 'quest');
    G.audio?.sfx('ui');
  }

  update(dt) {
    if (!this.active) return;
    const alive = G.mons.list(this.planet.id).length;
    if (G.player.dead) {
      this.exit(false);
      return;
    }
    if (alive === 0 && G.time > this.next && !this.cleared) {
      if (this.wave < this.waves) {
        this.spawnWave();
        this.next = G.time + 1.5;
      } else {
        this.clear();
      }
    }
  }

  clear() {
    this.cleared = true;
    const f = this.floor;
    const s = G.save;
    const lv = this.floorLevel(f);
    const gold = 80 + f * 40;
    s.addGold(gold);
    s.addItem('stone', 2 + Math.floor(f / 3));
    let extra = '';
    if (f % 5 === 0 || Math.random() < 0.3) {
      const r = f >= 30 ? 3 : f >= 15 ? 2 : f % 5 === 0 ? 2 : 1;
      const g = makeGear(lv, Math.random() < 0.1 ? Math.min(4, r + 1) : r);
      s.addGear(g);
      extra = `・${g.name}`;
    }
    if (f > s.data.stats.towerBest) s.data.stats.towerBest = f;
    G.quests.track('tower');
    s.checkAch();
    s.persist(true);
    G.audio?.sfx('quest');
    G.ui.towerCleared(f, `${gold}G・魔石×${2 + Math.floor(f / 3)}${extra}`);
  }

  exit(won = true) {
    if (!this.active) return;
    this.active = false;
    const st = G.mons.planets.get(this.planet.id);
    if (st) G.mons.planets.delete(this.planet.id);
    G.world.group.remove(this.view.group);
    this.view.dispose();
    const p = this.from;
    G.game.enterCluster(p.letter, true);
    G.player.dead = false;
    G.player.placeOn(p, p.town);
    if (!won) {
      G.save.healFull();
      G.ui.death(false);
      G.ui.toast('試練の塔から戻ってきた', 'dim');
    }
    G.game.arrive(p);
    this.planet = null;
  }
}
