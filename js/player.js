// 自分のキャラの動き: 球体の星の上を歩く・ジャンプ・二段ジャンプで隣の星へ・スーパージャンプ
// とカメラ (星の上向きに合わせて回る三人称カメラ)
import * as THREE from '../vendor/three.module.min.js';
import { G } from './game.js';
import { clamp, damp } from './util.js';
import { Avatar } from './avatar.js';
import { surfacePoint } from './universe.js';

const GRAV = 30;
const JUMP_V = 12.5;
const DOUBLE_V = 11.5;
const AIR_ACC = 22;
const BRIDGE_R = 3.0; // 橋の輪の半径 (この中で二段ジャンプすると隣の星へ)
const PAD_R = 3.0;

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _q0 = new THREE.Quaternion();
const ease = (t) => t * t * (3 - 2 * t);

export class Player {
  constructor() {
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.up = new THREE.Vector3(0, 1, 0);
    this.upSmooth = new THREE.Vector3(0, 1, 0);
    this.facing = new THREE.Vector3(0, 0, -1);
    this.moveDir = new THREE.Vector3();
    this.grounded = true;
    this.jumps = 0;
    this.planet = null;
    this.flight = null;
    this.avatar = null;
    this.dead = false;
    this.invuln = 0;
    this.moving = false;
    this.dashT = 0;
    this.slamT = 0;
    this.airTime = 0;
    this.speedMul = 1;
  }

  makeAvatar(char) {
    if (this.avatar) {
      this.avatar.setChar(char);
      return;
    }
    this.avatar = new Avatar(char, { name: G.save.data.name, sub: '', nameColor: '#9affc8', labelScale: 1.4 });
    G.scene.add(this.avatar.group);
  }

  refreshLabel() {
    const d = G.save.data;
    const title = G.save.titleName();
    this.avatar?.setName(d.name, `Lv${d.lv} ${G.save.char().name}${title ? '・' + title : ''}`);
  }

  placeOn(p, dir) {
    this.planet = p;
    this.up.copy(dir).normalize();
    this.upSmooth.copy(this.up);
    this.pos.copy(surfacePoint(p, this.up));
    this.vel.set(0, 0, 0);
    this.grounded = true;
    this.jumps = 0;
    // 向き: 上向きに垂直な適当な方向
    _v.set(0, 0, -1);
    if (Math.abs(_v.dot(this.up)) > 0.9) _v.set(1, 0, 0);
    this.facing.copy(_v).addScaledVector(this.up, -_v.dot(this.up)).normalize();
    G.rig?.reset(this.facing);
  }

  heightAbove() {
    if (!this.planet) return 0;
    return this.pos.distanceTo(this.planet.pos) - this.planet.R;
  }

  // 今いる星の地表上での向き (星の中心から)
  surfDir(out = new THREE.Vector3()) {
    return out.copy(this.pos).sub(this.planet.pos).normalize();
  }

  nearBridge() {
    if (!this.planet || this.planet.special) return null;
    const d = this.surfDir(_v2);
    for (const b of this.planet.bridges) if (d.angleTo(b.dir) * this.planet.R < BRIDGE_R + 0.6) return b;
    return null;
  }

  nearPad() {
    if (!this.planet || !this.grounded || this.planet.special) return null;
    const d = this.surfDir(_v2);
    for (const pad of this.planet.pads) if (d.angleTo(pad.dir) * this.planet.R < PAD_R) return pad;
    return null;
  }

  activePlanets() {
    return G.activePlanets || [this.planet];
  }

  jump() {
    if (this.dead || this.flight || G.paused) return;
    const stats = G.save.stats();
    if (this.grounded) {
      const radial = this.up.clone().multiplyScalar(JUMP_V);
      this.vel.addScaledVector(this.up, -this.vel.dot(this.up)).add(radial);
      this.grounded = false;
      this.jumps = 1;
      this.airTime = 0;
      G.audio?.sfx('jump');
      G.events?.count('jump');
    } else if (this.jumps < 2) {
      this.jumps = 2;
      const b = this.nearBridge();
      if (b) {
        this.startHop(b);
        return;
      }
      this.vel.addScaledVector(this.up, -this.vel.dot(this.up)).addScaledVector(this.up, DOUBLE_V * (stats.jumpMul || 1));
      this.avatar.spin = 0.5;
      G.audio?.sfx('jump2');
    }
  }

  // 二段ジャンプで隣の星へ
  startHop(b) {
    const to = G.uni.planets.get(b.to);
    const from = this.planet;
    const back = from.pos.clone().sub(to.pos).normalize();
    const land = surfacePoint(to, back);
    this.startFlight({
      p0: this.pos.clone(), p3: land, up0: this.up.clone(), up1: back, h0: 7, h1: 6, dur: 1.15, kind: 'hop',
      onEnd: () => this.landOn(to, back),
    });
    this.avatar.spin = 1.15;
    G.audio?.sfx('hop');
    G.events?.count('hop');
  }

  // スーパージャンプ台から別の世界群・世界団へ
  startSuperJump(pad) {
    const to = G.uni.planets.get(pad.to);
    const backPad = to.pads.find((x) => x.to === this.planet.id);
    const landDir = backPad ? backPad.dir.clone() : to.town.clone();
    G.audio?.sfx('super');
    G.events?.count('superjump');
    this.invuln = 99;
    if (pad.kind === 'dan') {
      const up0 = this.surfDir();
      const far = this.pos.clone().addScaledVector(up0, 420);
      this.startFlight({
        p0: this.pos.clone(), p3: far, up0, up1: up0, h0: 40, h1: 40, dur: 1.8, kind: 'super',
        onEnd: () => {
          G.ui.flash(true);
          setTimeout(() => {
            G.game.changeDan(to.dan, to, () => {
              const target = surfacePoint(to, landDir);
              const start = target.clone().addScaledVector(landDir, 420);
              this.planet = to;
              this.pos.copy(start);
              this.startFlight({
                p0: start, p3: target, up0: landDir, up1: landDir, h0: -40, h1: 60, dur: 2.0, kind: 'super',
                onEnd: () => this.landOn(to, landDir),
              });
              G.ui.flash(false);
            });
          }, 350);
        },
      });
      return;
    }
    const p0 = this.pos.clone(), p3 = surfacePoint(to, landDir);
    const D = p0.distanceTo(p3);
    G.game.enterCluster(to.letter);
    this.startFlight({
      p0, p3, up0: this.surfDir(), up1: landDir, h0: D * 0.45, h1: D * 0.45, dur: clamp(2.4 + D / 420, 2.8, 5.5), kind: 'super',
      onEnd: () => this.landOn(to, landDir),
    });
  }

  startFlight(f) {
    f.t = 0;
    f.p1 = f.p0.clone().addScaledVector(f.up0, f.h0);
    f.p2 = f.p3.clone().addScaledVector(f.up1, f.h1);
    _q.setFromUnitVectors(f.up0, f.up1);
    f.qEnd = _q.clone();
    this.flight = f;
    this.grounded = false;
    this.vel.set(0, 0, 0);
  }

  landOn(p, dir) {
    this.flight = null;
    this.invuln = 1.0;
    const prev = this.planet;
    this.placeKeepFacing(p, dir);
    this.avatar.land();
    G.audio?.sfx('land');
    if (prev !== p || G.planet !== p) G.game.arrive(p);
  }

  placeKeepFacing(p, dir) {
    const f = this.facing.clone();
    this.planet = p;
    this.up.copy(dir).normalize();
    this.pos.copy(surfacePoint(p, this.up));
    this.vel.set(0, 0, 0);
    this.grounded = true;
    this.jumps = 0;
    f.addScaledVector(this.up, -f.dot(this.up));
    if (f.lengthSq() < 1e-4) f.set(1, 0, 0).addScaledVector(this.up, -this.up.x);
    this.facing.copy(f.normalize());
  }

  update(dt) {
    const av = this.avatar;
    if (!this.planet) return;
    this.invuln = Math.max(0, this.invuln - dt);
    if (this.flight) {
      this.updateFlight(dt);
    } else if (!this.dead) {
      this.updateMove(dt);
    }
    // 上向きのなめらか版 (カメラ用)
    const k = this.flight ? 4 : this.grounded ? 10 : 5;
    this.upSmooth.lerp(this.up, 1 - Math.exp(-k * dt)).normalize();
    // 見た目
    const camRight = G.rig.right;
    let sign = 0;
    if (this.moving) sign = this.moveDir.dot(camRight) > 0.15 ? 1 : this.moveDir.dot(camRight) < -0.15 ? -1 : 0;
    av.place(this.pos, this.upSmooth);
    av.animate(dt, this.moving, !this.grounded, sign, this.flight ? 0 : Math.max(0, this.heightAbove()));
    av.group.visible = !this.dead || Math.floor(G.time * 6) % 2 === 0;
  }

  updateFlight(dt) {
    const f = this.flight;
    f.t += dt / f.dur;
    const t = Math.min(1, f.t);
    const e = f.kind === 'hop' ? t : ease(t);
    const u = 1 - e;
    this.pos.set(0, 0, 0)
      .addScaledVector(f.p0, u * u * u)
      .addScaledVector(f.p1, 3 * u * u * e)
      .addScaledVector(f.p2, 3 * u * e * e)
      .addScaledVector(f.p3, e * e * e);
    _q0.identity().slerp(f.qEnd, e);
    this.up.copy(f.up0).applyQuaternion(_q0).normalize();
    // 進む向きをカメラの前に
    _v.copy(f.p3).sub(this.pos);
    _v.addScaledVector(this.up, -_v.dot(this.up));
    if (_v.lengthSq() > 0.01) this.facing.copy(_v.normalize());
    this.moving = false;
    if (f.kind === 'super') G.fx?.trail(this.pos, f.kind);
    if (f.t >= 1) {
      const end = f.onEnd;
      this.flight = null;
      end?.();
    }
  }

  updateMove(dt) {
    const inp = G.input;
    const stats = G.save.stats();
    const p = this.planet;
    // 入力 → 地表の向き
    const fwd = G.rig.fwd, right = G.rig.right;
    const ix = G.paused ? 0 : inp.move.x, iy = G.paused ? 0 : inp.move.y;
    this.moveDir.set(0, 0, 0).addScaledVector(fwd, iy).addScaledVector(right, ix);
    this.moveDir.addScaledVector(this.up, -this.moveDir.dot(this.up));
    const mag = Math.min(1, Math.hypot(ix, iy));
    this.moving = mag > 0.08 && this.dashT <= 0;
    if (this.moveDir.lengthSq() > 1e-6) this.moveDir.normalize();
    const speed = 7.5 * (stats.spd || 1) * this.speedMul * (G.combat?.slowMul?.() ?? 1);

    if (this.dashT > 0) {
      // 突進スキル中
      this.dashT -= dt;
      this.moveAlongSurface(this.facing, this.dashSpeed * dt);
      this.vel.copy(this.facing).multiplyScalar(this.dashSpeed);
      return;
    }

    if (this.grounded) {
      if (this.moving) {
        this.facing.copy(this.moveDir);
        this.moveAlongSurface(this.moveDir, speed * mag * dt);
        this.vel.copy(this.moveDir).multiplyScalar(speed * mag);
      } else this.vel.set(0, 0, 0);
      // 足もとが星から離れていないか (別の星に乗り換え不要)
    } else {
      this.airTime += dt;
      // いちばん近い地表の星に引かれる
      let best = p, bd = Infinity;
      for (const q of this.activePlanets()) {
        const d = this.pos.distanceTo(q.pos) - q.R;
        if (d < bd) { bd = d; best = q; }
      }
      _v.copy(best.pos).sub(this.pos).normalize(); // 重力の向き
      this.up.copy(_v).negate();
      this.vel.addScaledVector(_v, GRAV * dt * (this.slamT > 0 ? 2.2 : 1));
      if (this.moving) {
        this.facing.copy(this.moveDir);
        this.vel.addScaledVector(this.moveDir, AIR_ACC * mag * dt);
      }
      // 地表方向の速さの上限
      const radial = this.vel.dot(this.up);
      _v2.copy(this.vel).addScaledVector(this.up, -radial);
      const maxT = speed * 1.15;
      if (_v2.length() > maxT) _v2.setLength(maxT);
      this.vel.copy(_v2).addScaledVector(this.up, radial);
      this.pos.addScaledVector(this.vel, dt);
      const h = this.pos.distanceTo(best.pos) - best.R;
      if (h <= 0 && this.vel.dot(this.up) <= 0) {
        const dir = this.pos.clone().sub(best.pos).normalize();
        const changed = best !== p;
        const tv = this.vel.clone().addScaledVector(dir, -this.vel.dot(dir));
        this.planet = best;
        this.up.copy(dir);
        this.pos.copy(surfacePoint(best, dir));
        this.grounded = true;
        this.jumps = 0;
        this.vel.copy(tv);
        this.avatar.land();
        if (this.slamT > 0) {
          this.slamT = 0;
          G.combat?.onSlamLand();
        }
        if (this.airTime > 0.25) G.audio?.sfx('land');
        if (changed) G.game.arrive(best);
      }
      // 迷子防止
      if (bd > 120) this.respawn(true);
    }
  }

  moveAlongSurface(dir, dist) {
    const p = this.planet;
    this.pos.addScaledVector(dir, dist);
    _v.copy(this.pos).sub(p.pos).normalize();
    this.up.copy(_v);
    this.pos.copy(p.pos).addScaledVector(_v, p.R + (this.grounded ? 0 : Math.max(0, this.heightAbove())));
    // 向きを新しい接平面へ
    this.facing.addScaledVector(this.up, -this.facing.dot(this.up));
    if (this.facing.lengthSq() > 1e-6) this.facing.normalize();
  }

  dash(dist, time) {
    this.dashT = time;
    this.dashSpeed = dist / time;
    this.invuln = Math.max(this.invuln, time + 0.1);
  }

  slam() {
    if (this.grounded) {
      this.vel.addScaledVector(this.up, JUMP_V * 1.1);
      this.grounded = false;
      this.jumps = 2;
      this.airTime = 0;
    }
    this.slamT = 2;
  }

  respawn(sameSpot = false) {
    const p = sameSpot ? this.planet : this.planet || G.uni.start;
    this.dead = false;
    this.flight = null;
    this.placeOn(p, p.town);
    G.save.healFull();
    this.invuln = 3;
    if (G.planet !== p) G.game.arrive(p);
  }
}

// 三人称カメラ: 星の上向きに合わせて、前の向きを平行移動させながら回す
export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.fwd = new THREE.Vector3(0, 0, -1);
    this.right = new THREE.Vector3(1, 0, 0);
    this.pitch = 0.42;
    this.dist = 11;
    this.distWant = 11;
    this.target = new THREE.Vector3();
  }

  reset(facing) {
    this.fwd.copy(facing);
  }

  update(dt) {
    const pl = G.player;
    const up = pl.upSmooth;
    const inp = G.input;
    // 平行移動: 前向きを接平面に戻す
    this.fwd.addScaledVector(up, -this.fwd.dot(up));
    if (this.fwd.lengthSq() < 1e-4) this.fwd.copy(pl.facing);
    this.fwd.normalize();
    if (pl.flight?.kind === 'super') {
      // スーパージャンプ中は進む向きの後ろから
      this.fwd.lerp(pl.facing, 1 - Math.exp(-3 * dt)).normalize();
    }
    const look = inp.takeLook();
    if (look.x) this.fwd.applyAxisAngle(up, -look.x).normalize();
    this.pitch = clamp(this.pitch + look.y, 0.05, 1.25);
    this.distWant = clamp(this.distWant * (1 + inp.takeZoom()), 4.5, 30);
    const wantDist = pl.flight?.kind === 'super' ? Math.max(this.distWant, 16) : this.distWant;
    this.dist = damp(this.dist, wantDist, 6, dt);
    this.right.crossVectors(this.fwd, up).normalize();

    this.target.copy(pl.pos).addScaledVector(up, 1.5);
    const cam = this.camera;
    const cp = this.target.clone()
      .addScaledVector(this.fwd, -this.dist * Math.cos(this.pitch))
      .addScaledVector(up, this.dist * Math.sin(this.pitch));
    // 地面にめりこまない
    const pnt = pl.planet;
    if (pnt) {
      const d = cp.clone().sub(pnt.pos);
      const minR = pnt.R + 1.0;
      if (d.length() < minR) cp.copy(pnt.pos).addScaledVector(d.normalize(), minR);
    }
    cam.position.copy(cp);
    cam.up.copy(up);
    cam.lookAt(this.target);
  }
}
