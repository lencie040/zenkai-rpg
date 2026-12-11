// 起動・ゲーム全体の進行・メインループ
import * as THREE from '../vendor/three.module.min.js';
import { G } from './game.js';
import { loadData, buildModel } from './data.js';
import { buildUniverse } from './universe.js';
import { WorldView } from './planets.js';
import { Player, CameraRig } from './player.js';
import { MonsterManager } from './monsters.js';
import { Combat } from './combat.js';
import { FX } from './fx.js';
import { NPCs } from './npcs.js';
import { Quests } from './quests.js';
import { Events } from './events.js';
import { Tower } from './tower.js';
import { Net } from './net.js';
import { Input } from './input.js';
import { Audio } from './audio.js';
import { UI } from './ui.js';
import { SaveData, unlockLv } from './save.js';
import { $, isPhone, isTouch, clamp } from './util.js';

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const BOARD_R = 3.2;

function setLoading(text, k) {
  const el = $('#loading-text');
  if (el) el.textContent = text;
  const bar = $('#loading-fill');
  if (bar && k != null) bar.style.width = `${Math.round(k * 100)}%`;
}

function fail(e) {
  console.error(e);
  const el = $('#loading');
  if (el) {
    el.classList.add('error');
    $('#loading-text').innerHTML = `読み込みに失敗しました…<br><small>${String(e?.message || e)}</small><br><button onclick="location.reload()">もう一度</button>`;
  }
}

class Game {
  constructor() {
    this.started = false;
    this.clock = new THREE.Clock();
    this.fpsT = 0;
    this.fpsN = 0;
    this.pixelScale = 1;
    this.titleAng = 0;
  }

  async boot() {
    setLoading('世界のデータを読み込み中…', 0.1);
    const { raw, live } = await loadData();
    G.dataLive = live;
    setLoading('世界線を宇宙に並べています…', 0.35);
    await new Promise((r) => setTimeout(r, 0));
    G.model = buildModel(raw);
    G.uni = buildUniverse(G.model);
    G.save = new SaveData();
    const gfx = G.save.data.settings.gfx;
    G.quality = gfx === 'auto' ? (isPhone() ? 'low' : 'mid') : gfx;
    document.documentElement.style.setProperty('--ui', G.save.data.settings.ui / 100);

    setLoading('3Dの準備中…', 0.55);
    this.initRenderer();
    G.fx = new FX();
    G.world = new WorldView();
    G.mons = new MonsterManager();
    G.combat = new Combat();
    G.npcs = new NPCs();
    G.quests = new Quests();
    G.events = new Events();
    G.tower = new Tower();
    G.net = new Net();
    G.audio = new Audio();
    G.input = new Input(G.renderer.domElement);
    G.ui = new UI();
    G.game = this;

    // タイトル画面の背景: 最後にいた (または最初の) 星のまわり
    const last = G.uni.planets.get(G.save.data.lastPlanet) || G.uni.start;
    G.danId = last.dan;
    G.world.loadDan(G.danId);
    G.world.setCluster(last.letter);
    G.activePlanets = G.uni.dans.get(G.danId).clusters.get(last.letter).planets;
    G.planet = last;
    this.titlePlanet = last;

    setLoading('準備完了！', 1);
    this.loop();
    setTimeout(() => {
      $('#loading').classList.add('done');
      setTimeout(() => $('#loading').remove(), 600);
    }, 150);
    G.ui.showTitle(() => {
      if (G.save.fresh) {
        G.ui.openCharSelect(true, () => this.start());
      } else this.start();
    });
  }

  initRenderer() {
    const canvas = $('#game');
    const r = new THREE.WebGLRenderer({ canvas, antialias: G.quality !== 'low', powerPreference: 'high-performance' });
    G.renderer = r;
    this.basePR = G.quality === 'low' ? Math.min(devicePixelRatio, 1.25) : G.quality === 'high' ? Math.min(devicePixelRatio, 2) : Math.min(devicePixelRatio, 1.6);
    r.setPixelRatio(this.basePR);
    r.setSize(innerWidth, innerHeight);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#04050d');
    G.scene = scene;
    const cam = new THREE.PerspectiveCamera(isTouch() && innerHeight > innerWidth ? 70 : 60, innerWidth / innerHeight, 0.1, 20000);
    G.camera = cam;
    scene.add(cam);
    // 光: 星はどこでも明るく見えるように、カメラについてくる光 + 空と地面の光
    this.hemi = new THREE.HemisphereLight('#cfe6ff', '#3a3050', 1.25);
    scene.add(this.hemi);
    this.amb = new THREE.AmbientLight('#ffffff', 0.55);
    scene.add(this.amb);
    this.sun = new THREE.DirectionalLight('#fff4e0', 1.6);
    scene.add(this.sun, this.sun.target);
    G.rig = new CameraRig(cam);
    addEventListener('resize', () => this.resize());
    this.resize();
  }

  resize() {
    const r = G.renderer;
    r.setSize(innerWidth, innerHeight);
    G.camera.aspect = innerWidth / innerHeight;
    G.camera.fov = isTouch() && innerHeight > innerWidth ? 70 : 60;
    G.camera.updateProjectionMatrix();
    document.body.classList.toggle('portrait', innerHeight > innerWidth);
  }

  // ---------- ゲーム開始 ----------
  start() {
    if (this.started) return;
    this.started = true;
    document.body.classList.add('playing');
    const s = G.save;
    if (!s.data.usedChars.includes(s.data.charId)) s.data.usedChars.push(s.data.charId);
    G.player = new Player();
    G.player.makeAvatar(s.char());
    G.player.refreshLabel();
    s.healFull();
    const p = this.titlePlanet;
    // 他の人と重ならないように、広場の中で少しずらす
    const jit = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(5 / p.R);
    G.player.placeOn(p, p.town.clone().add(jit).normalize());
    this.enterCluster(p.letter, true);
    G.net.connect(G.danId);
    this.arrive(p, true);
    G.ui.buildSkills();
    G.ui.refreshTracker();
    G.audio.applySettings();
    if (s.fresh) {
      setTimeout(() => {
        G.ui.banner('ようこそ、多元宇宙へ！', 'ここは世界線の1つ「' + p.w.name + '」');
        G.ui.hint('move', isTouch() ? '画面の左側をなぞって移動、右側をなぞって視点を回せます' : 'WASDで移動、マウスのドラッグで視点を回せます。Spaceでジャンプ');
      }, 600);
      setTimeout(() => G.ui.hint('board', '広場の「！」のクエストボードに近づいて「話す」(F) で依頼を受けよう'), 9000);
      setTimeout(() => G.ui.hint('bridge', '地面の光る輪の中で二段ジャンプすると、隣の星 (世界線) へ跳び移れます'), 22000);
      s.fresh = false;
      s.persist(true);
    } else {
      G.ui.toast(`おかえりなさい、${s.data.name}さん`, 'quest');
    }
    G.ui.chatLine('システム', 'Enterでチャット。同じ世界団にいる人とP2Pでつながります', 'sys');
  }

  // 世界群に入る (その世界群の星を詳しく表示・重力の対象にする)
  enterCluster(letter, force = false) {
    const dan = G.uni.dans.get(G.danId);
    const cl = dan?.clusters.get(letter);
    if (!cl) return;
    G.world.setCluster(letter);
    G.activePlanets = cl.planets;
    if (force) G.world.cluster = letter;
  }

  // 別の世界団へ
  changeDan(danId, toPlanet, cb) {
    G.combat.clearPlanetStuff();
    G.npcs.clear();
    if (G.planet) G.mons.leavePlanet(G.planet.id);
    G.danId = danId;
    G.world.loadDan(danId);
    this.enterCluster(toPlanet.letter, true);
    G.net.connect(danId);
    G.ui.banner(`世界団「${danId}」`, `${G.model.danById.get(danId)?.yomi || ''}の宇宙へ`);
    cb?.();
  }

  // 星に着いた
  arrive(p, silent = false) {
    const prev = G.planet;
    if (prev && prev !== p) {
      G.mons.leavePlanet(prev.id);
      G.combat.clearPlanetStuff();
    }
    G.planet = p;
    G.npcs.rebuild(p);
    G.net.sendStateSoon();
    G.audio.updateBgm();
    const s = G.save;
    if (s.passives().openBuff) G.combat.buff.open = 10;
    if (p.special) return;
    s.data.lastPlanet = p.id;
    const first = s.visit(p.id);
    G.quests.track('arrive', { pid: p.id });
    if (prev === p && silent) return;
    const lv = s.data.lv;
    if (!silent || first) G.ui.banner(p.w.name, `${p.w.id}・世界群${p.letter}・推奨Lv${p.w.rec}${first ? '・初めて訪れた！' : ''}`);
    if (first && prev) {
      const exp = Math.round(20 + p.w.rec * 6);
      s.addExp(exp, true);
      G.ui.loot(`🌍 新しい世界線を発見！ EXP+${exp}`, '#9affc8');
    }
    if (p.w.rec >= lv + 8) G.ui.toast(`⚠ この世界線の魔物はかなり強い (推奨Lv${p.w.rec})`, 'warn');
    if (p.pads.length) {
      if (p.pads.some((x) => x.kind === 'cluster')) G.ui.hint('superpad', s.unlocked('superjump') ? '★の台に乗って「話す」(F) でスーパージャンプ！別の世界群へ飛べます' : `この星には★のスーパージャンプ台があります (Lv${unlockLv('superjump')}で使えるようになる)`);
    }
  }

  warp(p) {
    if (p.dan !== G.danId) return;
    G.combat.clearPlanetStuff();
    this.enterCluster(p.letter, true);
    G.player.flight = null;
    G.player.dead = false;
    G.player.placeOn(p, p.town);
    G.fx.flashScreen('#bfe8ff', 400);
    G.audio.sfx('super');
    this.arrive(p);
  }

  setChar(id) {
    const s = G.save;
    s.setChar(id);
    if (G.player) {
      G.player.makeAvatar(s.char());
      G.player.refreshLabel();
      G.ui.buildSkills();
      G.combat.cds = G.combat.cds.map(() => 0);
      G.fx.burst(G.player.pos.clone().addScaledVector(G.player.up, 1.2), '#ffffff', 40, 7, 0.8);
      G.audio.sfx('magic');
      G.net.sendStateSoon();
    }
  }

  // ---------- 調べる・話す ----------
  nearBoard() {
    const pl = G.player;
    const p = pl.planet;
    if (!p || !pl.grounded) return false;
    const v = G.tower.active ? null : G.world.views.get(p.id);
    const dir = v?.boardDir || (G.tower.active ? G.tower.view?.boardDir : null);
    if (!dir) return false;
    return pl.surfDir(_v).angleTo(dir) * p.R < BOARD_R;
  }

  contextAction() {
    const pl = G.player;
    if (!pl || pl.dead || pl.flight) return null;
    const pad = pl.nearPad();
    if (pad) {
      const key = pad.kind === 'dan' ? 'danjump' : 'superjump';
      const lock = !G.save.unlocked(key);
      return { icon: '★', label: lock ? `Lv${unlockLv(key)}で解禁` : pad.kind === 'dan' ? `世界団「${pad.toDan}」へ` : `世界群「${pad.toLetter}」へ`, locked: lock, kind: 'pad', pad };
    }
    if (this.nearBoard()) return { icon: G.tower.active ? '🗼' : '📜', label: G.tower.active ? '塔のメニュー' : 'クエストボード', kind: 'board' };
    const npc = G.npcs.nearest(3.4);
    if (npc) return { icon: '💬', label: npc.c.name, kind: 'npc', npc };
    const b = pl.nearBridge();
    if (b) return { icon: '⇧⇧', label: `二段ジャンプで「${G.uni.planets.get(b.to).w.name}」へ`, kind: 'bridge' };
    return null;
  }

  interact() {
    if (!G.player || G.ui.overlayOpen()) return;
    const a = this.contextAction();
    if (!a) return;
    if (a.kind === 'pad') {
      if (a.locked) {
        G.ui.toast(`スーパージャンプは Lv${unlockLv(a.pad.kind === 'dan' ? 'danjump' : 'superjump')} で解禁されます`, 'dim');
        G.audio.sfx('ui');
        return;
      }
      if (G.combat.inCombat() && G.player.invuln <= 0 && G.save.hp < G.save.stats().maxHp * 0.15) {
        G.ui.toast('HPが少ないときはまず回復しよう', 'dim');
      }
      G.player.startSuperJump(a.pad);
      return;
    }
    if (a.kind === 'bridge') {
      G.player.jump();
      return;
    }
    if (a.kind === 'board') {
      if (G.tower.active) G.ui.openTowerPanel();
      else G.ui.openBoard(G.player.planet);
      return;
    }
    if (a.kind === 'npc') {
      const lines = G.npcs.lines(a.npc.c);
      a.npc.av.say(lines[Math.floor(Math.random() * lines.length)], 4);
      G.ui.talk(a.npc);
    }
  }

  // 画面をタップ/クリックしたところの魔物や住人を選ぶ
  pick(x, y) {
    if (!G.player || !this.started) return false;
    const cam = G.camera;
    let best = null, bd = isTouch() ? 46 : 34, kind = '';
    const test = (pos, obj, k, extra = 0) => {
      _v.copy(pos).project(cam);
      if (_v.z > 1) return;
      const sx = ((_v.x + 1) / 2) * innerWidth, sy = ((1 - _v.y) / 2) * innerHeight;
      const d = Math.hypot(sx - x, sy - y) - extra;
      if (d < bd) {
        bd = d;
        best = obj;
        kind = k;
      }
    };
    const p = G.player.planet;
    if (p) {
      for (const m of G.mons.list(p.id)) {
        if (m.dead) continue;
        G.mons.worldPos(m, _v2);
        const up = _v2.clone().sub(p.pos).normalize();
        test(_v2.addScaledVector(up, 0.8 * (m.size || 1)), m, 'mon', m.boss ? 30 : m.elite ? 14 : 0);
      }
    }
    for (const n of G.npcs.list) {
      if (n.p !== p) continue;
      _v2.copy(n.av.group.position).addScaledVector(n.dir, 1.2);
      test(_v2, n, 'npc');
    }
    if (!best) return false;
    if (kind === 'mon') {
      G.combat.target = best;
      G.audio.sfx('ui');
      return true;
    }
    if (kind === 'npc') {
      if (best.av.group.position.distanceTo(G.player.pos) < 6) {
        G.ui.talk(best);
      } else {
        best.av.say(`${best.c.name}だよ。近くに来て話しかけてね`, 3);
      }
      return true;
    }
    return false;
  }

  // ---------- メインループ ----------
  loop() {
    requestAnimationFrame(() => this.loop());
    let dt = this.clock.getDelta();
    if (dt > 0.1) dt = 0.1;
    G.time += dt;
    try {
      this.step(dt);
    } catch (e) {
      if (!this.errShown) {
        this.errShown = true;
        console.error(e);
      }
    }
    G.renderer.render(G.scene, G.camera);
    this.perf(dt);
  }

  step(dt) {
    if (!this.started) {
      // タイトル: 星のまわりをゆっくり回る
      const p = this.titlePlanet;
      this.titleAng += dt * 0.08;
      const r = p.R * 2.8 + 12;
      G.camera.up.set(0, 1, 0);
      G.camera.position.set(p.pos.x + Math.cos(this.titleAng) * r, p.pos.y + p.R * 0.9, p.pos.z + Math.sin(this.titleAng) * r);
      G.camera.lookAt(p.pos);
      this.lights(p.pos);
      G.world.update(G.time, dt);
      G.fx.update(dt);
      return;
    }
    G.input.updateMove();
    G.player.update(dt);
    G.rig.update(dt);
    G.mons.update(dt);
    G.combat.update(dt);
    G.npcs.update(dt);
    G.events.update(dt);
    G.tower.update(dt);
    G.net.update(dt);
    G.fx.update(dt);
    G.world.update(G.time, dt);
    if (G.tower.active) G.tower.view?.update(G.time, dt);
    this.lights(G.player.pos);
    G.ui.update(dt);
    G.save.tick();
    // 星から落ちて迷子になったとき
    const pl = G.player;
    if (!pl.flight && pl.planet && pl.pos.distanceTo(pl.planet.pos) > pl.planet.R + 120) {
      pl.respawn(true);
      G.ui.toast('宇宙で迷子になったので広場に戻った', 'dim');
    }
  }

  lights(focus) {
    const cam = G.camera;
    // カメラの左上うしろから照らす
    _v.set(-0.6, 0.9, 0.5).applyQuaternion(cam.quaternion);
    this.sun.position.copy(focus).addScaledVector(_v, 50);
    this.sun.target.position.copy(focus);
    this.hemi.position.copy(cam.up);
  }

  // 重いときは解像度を下げる
  perf(dt) {
    this.fpsT += dt;
    this.fpsN++;
    if (this.fpsT < 4) return;
    const fps = this.fpsN / this.fpsT;
    this.fpsT = 0;
    this.fpsN = 0;
    if (G.save?.data.settings.gfx !== 'auto') return;
    let k = this.pixelScale;
    if (fps < 34 && k > 0.6) k = Math.max(0.6, k - 0.15);
    else if (fps > 55 && k < 1) k = Math.min(1, k + 0.1);
    if (k !== this.pixelScale) {
      this.pixelScale = k;
      G.renderer.setPixelRatio(this.basePR * k);
      G.renderer.setSize(innerWidth, innerHeight);
    }
  }
}

const game = new Game();
G.game = game;
window.__G = G; // デバッグ用
game.boot().catch(fail);
