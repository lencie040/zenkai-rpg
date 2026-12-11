// 見た目の演出: ダメージ数字・地表の予告円・粒・斬撃・光線・画面の揺れ
import * as THREE from '../vendor/three.module.min.js';
import { G } from './game.js';
import { dotTexture } from './sprites.js';
import { rand } from './util.js';

const UP = new THREE.Vector3(0, 1, 0);
const _v = new THREE.Vector3();

// 球面のふちに貼る円・輪 (攻撃の予告や範囲の表示)
const decalGeoCache = new Map();
function capGeo(R, maxAng) {
  const key = `${R.toFixed(1)}:${maxAng.toFixed(2)}`;
  if (!decalGeoCache.has(key)) decalGeoCache.set(key, new THREE.SphereGeometry(R, 72, Math.max(6, Math.ceil(maxAng * 40)), 0, Math.PI * 2, 0, Math.min(Math.PI, maxAng + 0.02)));
  return decalGeoCache.get(key);
}
function decalMaterial(color) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) }, uInner: { value: 0 }, uOuter: { value: 0.1 }, uAlpha: { value: 1 }, uFill: { value: 0 }, uRim: { value: 0.03 },
    },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform vec3 uColor; uniform float uInner; uniform float uOuter; uniform float uAlpha; uniform float uFill; uniform float uRim; varying vec3 vP;
      void main(){
        float a = acos(clamp(normalize(vP).y, -1., 1.));
        if (a > uOuter || a < uInner) discard;
        float rim = 1.0 - smoothstep(0.0, uRim, uOuter - a);
        float rimIn = uInner > 0.0 ? 1.0 - smoothstep(0.0, uRim, a - uInner) : 0.0;
        float fill = (a - uInner) < (uOuter - uInner) * uFill ? 0.42 : 0.14;
        gl_FragColor = vec4(uColor, uAlpha * max(max(rim, rimIn) * 0.95, fill));
      }`,
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
}

export class FX {
  constructor() {
    this.layer = document.getElementById('fxlayer');
    this.nums = [];
    this.decals = [];
    this.temps = [];
    this.shake = 0;
    // 粒のプール
    const N = 900;
    this.N = N;
    this.pPos = new Float32Array(N * 3);
    this.pCol = new Float32Array(N * 3);
    this.pVel = new Float32Array(N * 3);
    this.pLife = new Float32Array(N);
    this.pMax = new Float32Array(N);
    this.pGrav = new Float32Array(N);
    this.pNext = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.pCol, 3));
    this.points = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.45, vertexColors: true, map: dotTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.points.frustumCulled = false;
    G.scene.add(this.points);
    for (let i = 0; i < N; i++) this.pPos[i * 3 + 1] = 1e6;
    this.col = new THREE.Color();
  }

  // ---------- 粒 ----------
  particle(pos, vel, color, life = 0.7, grav = 0) {
    const i = this.pNext;
    this.pNext = (this.pNext + 1) % this.N;
    this.pPos.set([pos.x, pos.y, pos.z], i * 3);
    this.pVel.set([vel.x, vel.y, vel.z], i * 3);
    this.col.set(color);
    this.pCol.set([this.col.r, this.col.g, this.col.b], i * 3);
    this.pLife[i] = life;
    this.pMax[i] = life;
    this.pGrav[i] = grav;
  }
  burst(pos, color, n = 14, speed = 6, life = 0.6) {
    for (let k = 0; k < n; k++) {
      _v.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(speed * rand(0.4, 1));
      this.particle(pos, _v, color, life * rand(0.6, 1.2));
    }
  }
  trail(pos) {
    for (let k = 0; k < 2; k++) {
      _v.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(1.5);
      this.particle(pos, _v, Math.random() < 0.5 ? '#fff0a0' : '#ffd23a', 0.8);
    }
  }

  // ---------- 数字 ----------
  number(pos, text, color = '#ffffff', big = false) {
    if (!this.layer) return;
    if (this.nums.length > 40) this.nums.shift().el.remove();
    const el = document.createElement('div');
    el.className = 'dmg' + (big ? ' big' : '');
    el.textContent = text;
    el.style.color = color;
    this.layer.appendChild(el);
    this.nums.push({ el, pos: pos.clone(), t: 0, dx: rand(-18, 18) });
  }

  // ---------- 地表の円・輪 ----------
  // planet: 星, dir: 中心の向き, opts: { r: 半径(ワールド単位), inner, color, dur, grow: 輪が広がる, fill: 予告の塗り }
  decal(planet, dir, { r = 3, inner = 0, color = '#ff4a4a', dur = 1, grow = false, fill = false, fade = true, maxR = null } = {}) {
    const R = planet.R + 0.06;
    const maxAng = (maxR || r) / planet.R;
    const mesh = new THREE.Mesh(capGeo(R, maxAng), decalMaterial(color));
    mesh.position.copy(planet.pos);
    mesh.quaternion.setFromUnitVectors(UP, dir.clone().normalize());
    mesh.renderOrder = 2;
    const u = mesh.material.uniforms;
    u.uOuter.value = r / planet.R;
    u.uInner.value = inner / planet.R;
    u.uRim.value = 0.3 / planet.R;
    G.scene.add(mesh);
    const d = { mesh, planet, t: 0, dur, grow, fill, fade, r, inner, maxR: maxR || r, dir: dir.clone().normalize(), dead: false };
    this.decals.push(d);
    return d;
  }

  // ---------- 一時的なメッシュ ----------
  temp(obj, dur, update) {
    G.scene.add(obj);
    this.temps.push({ obj, t: 0, dur, update });
    return obj;
  }

  slash(pos, up, facing, color, wide = 1) {
    const g = new THREE.RingGeometry(1.4, 2.6 * wide, 20, 1, -Math.PI * 0.42, Math.PI * 0.84);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    const right = _v.crossVectors(facing, up).normalize().clone();
    const mtx = new THREE.Matrix4().makeBasis(right, facing.clone(), up.clone());
    m.quaternion.setFromRotationMatrix(mtx);
    m.position.copy(pos).addScaledVector(up, 1.1);
    this.temp(m, 0.22, (o, k) => {
      o.material.opacity = 0.85 * (1 - k);
      o.scale.setScalar(1 + k * 0.35);
    });
  }

  // 星の表面に沿った光線
  beam(planet, d0, d1, color, h = 1.1, width = 0.35) {
    const pts = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const d = d0.clone().lerp(d1, t).normalize();
      pts.push(planet.pos.clone().addScaledVector(d, planet.R + h));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, width, 6, false), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.temp(m, 0.35, (o, k) => {
      o.material.opacity = 0.9 * (1 - k);
    });
    for (let i = 0; i < 10; i++) this.burst(pts[Math.floor((i / 10) * 16)], color, 2, 3, 0.4);
  }

  // 空から落ちてくる玉
  meteor(planet, dir, color, delay, r = 1.2) {
    const target = planet.pos.clone().addScaledVector(dir, planet.R);
    const start = planet.pos.clone().addScaledVector(dir, planet.R + 16);
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), new THREE.MeshBasicMaterial({ color }));
    m.position.copy(start);
    this.temp(m, delay, (o, k) => {
      o.position.lerpVectors(start, target, k * k);
      if (Math.random() < 0.6) this.particle(o.position, _v.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)), color, 0.4);
    });
  }

  flashScreen(color = '#ffffff', ms = 220) {
    const el = document.getElementById('screenflash');
    if (!el) return;
    el.style.background = color;
    el.style.transition = 'none';
    el.style.opacity = '0.55';
    requestAnimationFrame(() => {
      el.style.transition = `opacity ${ms}ms ease-out`;
      el.style.opacity = '0';
    });
  }

  kick(amount = 0.3) {
    this.shake = Math.max(this.shake, amount);
  }

  update(dt) {
    // 粒
    const N = this.N;
    for (let i = 0; i < N; i++) {
      if (this.pLife[i] <= 0) continue;
      this.pLife[i] -= dt;
      if (this.pLife[i] <= 0) {
        this.pPos[i * 3 + 1] = 1e6;
        continue;
      }
      const k = i * 3;
      this.pPos[k] += this.pVel[k] * dt;
      this.pPos[k + 1] += this.pVel[k + 1] * dt;
      this.pPos[k + 2] += this.pVel[k + 2] * dt;
      const damp = Math.exp(-2.5 * dt);
      this.pVel[k] *= damp;
      this.pVel[k + 1] *= damp;
      this.pVel[k + 2] *= damp;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;

    // 地表の円
    for (const d of this.decals) {
      d.t += dt;
      const k = Math.min(1, d.t / d.dur);
      const u = d.mesh.material.uniforms;
      if (d.grow) {
        const outer = d.maxR * k;
        u.uOuter.value = outer / d.planet.R;
        u.uInner.value = Math.max(0, outer - (d.ringW || 1.2)) / d.planet.R;
      }
      if (d.fill) u.uFill.value = k;
      if (d.fade && !d.fill) u.uAlpha.value = 1 - k * k;
      if (k >= 1 || d.dead) {
        G.scene.remove(d.mesh);
        d.mesh.material.dispose();
        d.done = true;
      }
    }
    this.decals = this.decals.filter((d) => !d.done);

    for (const t of this.temps) {
      t.t += dt;
      const k = Math.min(1, t.t / t.dur);
      t.update?.(t.obj, k, dt);
      if (k >= 1) {
        G.scene.remove(t.obj);
        t.obj.traverse((o) => {
          o.geometry?.dispose();
          o.material?.dispose?.();
        });
        t.done = true;
      }
    }
    this.temps = this.temps.filter((t) => !t.done);

    // 数字
    const cam = G.camera;
    const w = innerWidth, hh = innerHeight;
    for (const n of this.nums) {
      n.t += dt;
      _v.copy(n.pos).project(cam);
      const x = (_v.x * 0.5 + 0.5) * w + n.dx * n.t;
      const y = (-_v.y * 0.5 + 0.5) * hh - n.t * 60;
      n.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${1 + Math.max(0, 0.25 - n.t) * 1.6})`;
      n.el.style.opacity = String(Math.min(1, 2.5 - n.t * 2.6));
      n.el.style.display = _v.z > 1 ? 'none' : '';
      if (n.t > 0.95) {
        n.el.remove();
        n.done = true;
      }
    }
    this.nums = this.nums.filter((n) => !n.done);

    // 揺れ
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 1.5);
      const s = this.shake;
      cam.position.x += rand(-s, s);
      cam.position.y += rand(-s, s);
      cam.position.z += rand(-s, s);
    }
  }
}
