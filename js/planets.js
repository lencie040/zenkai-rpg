// 星 (世界線) の見た目: 地面・大気・置物・橋の目印・スーパージャンプ台・クエストボード・背景の宇宙
import * as THREE from '../vendor/three.module.min.js';
import { G } from './game.js';
import { seeded, hashStr, clamp } from './util.js';
import { buildProp, mergeParts, makePropMaterial, surfaceMatrix, LANDMARK_SCALE } from './props.js';
import { textSprite, disposeSprite, dotTexture } from './sprites.js';
import { DAN_POS } from './data.js';

const UP = new THREE.Vector3(0, 1, 0);
let propMat = null;

const PARTICLES = {
  snow: { color: '#ffffff', size: 0.35, vy: -1.5 },
  ember: { color: '#ff8a3a', size: 0.3, vy: 1.8 },
  bubble: { color: '#bfefff', size: 0.4, vy: 1.2 },
  petal: { color: '#ffc0d8', size: 0.35, vy: -1 },
  leaf: { color: '#b8e070', size: 0.3, vy: -0.8 },
  star: { color: '#fff6c0', size: 0.4, vy: 0.2 },
  spark: { color: '#c8f0ff', size: 0.3, vy: 0.4 },
  dust: { color: '#d8ccb0', size: 0.25, vy: -0.3 },
  ash: { color: '#888888', size: 0.28, vy: -0.6 },
  rain: { color: '#9ad0ff', size: 0.22, vy: -9 },
  note: { color: '#ffe04a', size: 0.45, vy: 1 },
  wisp: { color: '#9ab8ff', size: 0.5, vy: 0.4 },
  heart: { color: '#ff7aa0', size: 0.4, vy: 0.8 },
  paper: { color: '#fffdf0', size: 0.35, vy: -0.6 },
};

// 大気のふち光り
function atmosphereMaterial(color, strength = 0.9, radius = 10) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uStr: { value: strength }, uR: { value: radius } },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying float vCam;
      void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz);
        vec3 c = (modelMatrix*vec4(0.,0.,0.,1.)).xyz; vCam = length(cameraPosition - c); gl_Position = projectionMatrix*mv; }`,
    // カメラが大気の中に入ったら消す (中から見ると画面いっぱいに光ってしまうため)
    fragmentShader: `uniform vec3 uColor; uniform float uStr; uniform float uR; varying vec3 vN; varying vec3 vV; varying float vCam;
      void main(){ float d = abs(dot(vN, vV)); float f = pow(clamp(d,0.,1.), 2.2) * uStr * smoothstep(uR, uR*1.25, vCam); gl_FragColor = vec4(uColor, f); }`,
    side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
}

// 地面: 頂点色でまだら模様、広場は明るく
function groundGeometry(p, segW, segH, plaza) {
  const g = new THREE.SphereGeometry(p.R, segW, segH);
  const base = new THREE.Color(p.w.theme.ground);
  const hsl = {};
  base.getHSL(hsl);
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const s = (p.w.seed % 1000) / 100;
  const v = new THREE.Vector3(), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    const n = Math.sin(v.x * 4.1 + s) * Math.sin(v.y * 3.7 + s * 1.3) * Math.sin(v.z * 4.6 + s * 0.7) + 0.5 * Math.sin(v.x * 9 + v.z * 7 + s);
    c.setHSL(hsl.h + n * 0.015, hsl.s, clamp(hsl.l * (0.92 + n * 0.12), 0, 1));
    if (plaza && v.angleTo(p.town) < 5.5 / p.R) c.lerp(new THREE.Color('#e8dcc0'), 0.45);
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

function randomDirAround(rng, center, maxAng) {
  // center の周り maxAng 以内のランダムな向き
  const a = rng() * Math.PI * 2;
  const r = Math.acos(1 - rng() * (1 - Math.cos(maxAng)));
  const t1 = new THREE.Vector3().crossVectors(center, Math.abs(center.y) < 0.9 ? UP : new THREE.Vector3(1, 0, 0)).normalize();
  const t2 = new THREE.Vector3().crossVectors(center, t1);
  return center.clone().multiplyScalar(Math.cos(r)).addScaledVector(t1, Math.sin(r) * Math.cos(a)).addScaledVector(t2, Math.sin(r) * Math.sin(a)).normalize();
}
function randomDir(rng) {
  const u = rng() * 2 - 1, a = rng() * Math.PI * 2, s = Math.sqrt(1 - u * u);
  return new THREE.Vector3(s * Math.cos(a), u, s * Math.sin(a));
}

export class PlanetView {
  constructor(p) {
    this.p = p;
    p.view = this;
    this.group = new THREE.Group();
    this.group.position.copy(p.pos);
    this.full = false;
    this.ground = new THREE.Mesh(groundGeometry(p, 28, 18, false), new THREE.MeshLambertMaterial({ vertexColors: true }));
    this.ground.userData.planet = p.id;
    this.atmo = new THREE.Mesh(new THREE.SphereGeometry(p.R * 1.16, 32, 20), atmosphereMaterial(p.w.theme.sky, 0.95, p.R * 1.16));
    this.group.add(this.ground, this.atmo);
    this.label = textSprite([{ t: `${p.w.name}`, size: 34 }, { t: `${p.w.id}・推奨Lv${p.w.rec}`, size: 22, color: '#cfe3ff', weight: 500 }], { scale: Math.max(5, p.R * 0.42) });
    this.label.position.set(0, p.R * 1.25 + 3, 0);
    this.group.add(this.label);
    this.extras = [];
    this.anims = [];
  }

  setFull(on) {
    if (on === this.full) return;
    this.full = on;
    const p = this.p;
    if (on) {
      this.ground.geometry.dispose();
      const q = G.quality;
      this.ground.geometry = groundGeometry(p, q === 'low' ? 40 : 64, q === 'low' ? 26 : 40, true);
      this.buildProps();
      this.buildMarkers();
    } else {
      this.ground.geometry.dispose();
      this.ground.geometry = groundGeometry(p, 28, 18, false);
      for (const o of this.extras) {
        this.group.remove(o);
        o.traverse((x) => {
          if (x.isSprite) disposeSprite(x);
          else if (x.geometry) x.geometry.dispose();
          if (x.material && x.material !== propMat && !x.isSprite) x.material.dispose?.();
        });
      }
      this.extras = [];
      this.anims = [];
    }
  }

  add(o) {
    this.group.add(o);
    this.extras.push(o);
    return o;
  }

  zones() {
    const p = this.p;
    const z = [{ d: p.town, r: 7.5 }];
    for (const b of p.bridges) z.push({ d: b.dir, r: 6 });
    for (const x of p.pads) z.push({ d: x.dir, r: 5.5 });
    if (this.landmarkDir) z.push({ d: this.landmarkDir, r: 6 });
    return z;
  }

  buildProps() {
    const p = this.p;
    const rng = seeded(hashStr('props:' + p.id));
    const th = p.w.theme;
    // 目印の建物: 広場から少し離れたところ
    this.landmarkDir = randomDirAround(rng, p.town, Math.min(1.2, 16 / p.R));
    for (let i = 0; i < 20 && Math.min(...[...p.bridges, ...p.pads].map((b) => b.dir.angleTo(this.landmarkDir)), 9) < 7 / p.R; i++) {
      this.landmarkDir = randomDirAround(rng, p.town, Math.min(1.4, 18 / p.R));
    }
    if (this.landmarkDir.angleTo(p.town) < 10 / p.R) this.landmarkDir = randomDirAround(rng, p.town.clone().negate(), 0.8);
    const zones = this.zones();
    const free = (d, extra = 0) => zones.every((z) => d.angleTo(z.d) > (z.r + extra) / p.R);
    const list = [];
    const totalW = th.props.reduce((s, x) => s + x.weight, 0);
    const n = Math.round(p.R * p.R * (G.quality === 'low' ? 0.055 : 0.085));
    const O = new THREE.Vector3();
    list.push({ parts: buildProp(th.landmark, rng, null), matrix: surfaceMatrix(O, p.R, this.landmarkDir, rng() * 6, LANDMARK_SCALE) });
    for (let i = 0; i < n; i++) {
      let d = null;
      for (let k = 0; k < 8; k++) {
        const c = randomDir(rng);
        if (free(c)) { d = c; break; }
      }
      if (!d) continue;
      let r = rng() * totalW, spec = th.props[0];
      for (const x of th.props) { r -= x.weight; if (r <= 0) { spec = x; break; } }
      const s = 0.8 + rng() * 0.6;
      list.push({ parts: buildProp(spec.kind, rng, spec.color), matrix: surfaceMatrix(O, p.R, d, rng() * 6, s, -0.05) });
    }
    // 広場の飾り: 花・街灯
    for (let i = 0; i < 6; i++) {
      const d = randomDirAround(rng, p.town, 6.8 / p.R);
      if (d.angleTo(p.town) < 4.8 / p.R) continue;
      list.push({ parts: buildProp(i % 2 ? 'lamp' : 'flower', rng, null), matrix: surfaceMatrix(O, p.R, d, rng() * 6, 0.9) });
    }
    if (!propMat) propMat = makePropMaterial();
    const mesh = new THREE.Mesh(mergeParts(list), propMat);
    this.add(mesh);
  }

  buildMarkers() {
    const p = this.p;
    const O = new THREE.Vector3();
    // クエストボード
    const board = new THREE.Group();
    const wood = new THREE.MeshLambertMaterial({ color: '#8a5a33' });
    const post1 = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 2.2, 6).translate(0, 1.1, 0), wood);
    post1.position.x = -0.9;
    const post2 = post1.clone();
    post2.position.x = 0.9;
    const panel = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.3, 0.12), new THREE.MeshLambertMaterial({ color: '#d9b27a' }));
    panel.position.y = 1.6;
    const paper1 = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.75), new THREE.MeshBasicMaterial({ color: '#fffbe8' }));
    paper1.position.set(-0.45, 1.6, 0.07);
    const paper2 = paper1.clone();
    paper2.position.x = 0.45;
    board.add(post1, post2, panel, paper1, paper2);
    const bang = textSprite([{ t: '！', size: 48, color: '#ffe066' }], { scale: 1.6, bg: null });
    bang.position.y = 3.2;
    board.add(bang);
    const bdir = randomDirAround(seeded(p.w.seed), p.town, 2.6 / p.R);
    board.applyMatrix4(surfaceMatrix(O, p.R, bdir, 0));
    // 広場の中心を向かせる
    this.boardDir = bdir;
    this.add(board);
    this.anims.push((t) => { bang.position.y = 3.2 + Math.sin(t * 3) * 0.15; });

    // 橋の目印 (二段ジャンプで渡る場所)
    for (const b of p.bridges) {
      const to = G.uni.planets.get(b.to);
      const g = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.12, 6, 32).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#8ff0ff', transparent: true, opacity: 0.85 }));
      ring.position.y = 0.08;
      const disc = new THREE.Mesh(new THREE.CircleGeometry(2.4, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#8ff0ff', transparent: true, opacity: 0.18, depthWrite: false }));
      disc.position.y = 0.05;
      const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.9, 4), new THREE.MeshBasicMaterial({ color: '#c8faff' }));
      arrow.position.y = 1.4;
      const lab = textSprite([{ t: `⇧⇧ ${to.w.name}へ`, size: 28 }, { t: `${to.w.id}・推奨Lv${to.w.rec}`, size: 20, color: '#bfefff', weight: 500 }], { scale: 2.2 });
      lab.position.y = 3.2;
      lab.userData.base = p.pos.clone().addScaledVector(b.dir, p.R);
      g.add(ring, disc, arrow, lab);
      g.applyMatrix4(surfaceMatrix(O, p.R, b.dir, 0));
      this.add(g);
      this.anims.push((t) => {
        arrow.position.y = 1.3 + Math.abs(Math.sin(t * 2.5)) * 0.8;
        arrow.rotation.y = t * 2;
        ring.material.opacity = 0.55 + Math.sin(t * 4) * 0.3;
        lab.visible = !G.player || G.player.pos.distanceTo(lab.userData.base) > 3.2;
      });
    }
    // スーパージャンプ台
    for (const pad of p.pads) {
      const to = G.uni.planets.get(pad.to);
      const dan = pad.kind === 'dan';
      const col = dan ? '#ff7af0' : '#ffd23a';
      const g = new THREE.Group();
      const shape = new THREE.Shape();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 0.95 : 2.2, a = (i / 10) * Math.PI * 2 + Math.PI / 2;
        if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      const star = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.35, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 1 }).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: col, emissive: col, emissiveIntensity: 0.55 }));
      star.position.y = 0.3;
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.2, 18, 16, 1, true).translate(0, 9, 0), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      const ring = new THREE.Mesh(new THREE.TorusGeometry(3, 0.1, 6, 40).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: col }));
      ring.position.y = 0.1;
      const head = dan ? `★ 世界団「${to.dan}」へ` : `★ 世界群「${pad.toLetter}」へ`;
      const lab = textSprite([{ t: head, size: 30, color: dan ? '#ffd0ff' : '#fff0a0' }, { t: `スーパージャンプ → ${to.w.name}（推奨Lv${to.w.rec}）`, size: 20, color: '#ffffff', weight: 500 }], { scale: 2.6 });
      lab.position.y = 4.4;
      lab.userData.base = p.pos.clone().addScaledVector(pad.dir, p.R);
      g.add(star, beam, ring, lab);
      g.applyMatrix4(surfaceMatrix(O, p.R, pad.dir, 0));
      this.add(g);
      this.anims.push((t) => {
        star.rotation.y = t * 1.5;
        star.position.y = 0.3 + Math.sin(t * 3) * 0.12;
        beam.material.opacity = 0.12 + Math.sin(t * 2) * 0.05;
        ring.scale.setScalar(1 + (t % 1.5) * 0.25);
        ring.material.opacity = 1 - (t % 1.5) / 1.5;
        ring.material.transparent = true;
        lab.visible = !G.player || G.player.pos.distanceTo(lab.userData.base) > 3.6;
      });
    }
    // 舞う粒
    const spec = PARTICLES[p.w.theme.particle];
    if (spec && G.quality !== 'low') {
      const n = Math.round(clamp(p.R * 9, 90, 260));
      const rng = seeded(p.w.seed + 7);
      const dirs = [], hs = [];
      const pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        dirs.push(randomDir(rng));
        hs.push(rng() * 9);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: spec.color, size: spec.size, map: dotTexture(), transparent: true, depthWrite: false, opacity: 0.9 }));
      pts.frustumCulled = false;
      this.add(pts);
      this.anims.push((t, dt) => {
        for (let i = 0; i < n; i++) {
          hs[i] += spec.vy * dt * (0.7 + (i % 5) * 0.12);
          if (hs[i] > 9) hs[i] -= 9;
          if (hs[i] < 0) hs[i] += 9;
          const r = p.R + 0.3 + hs[i];
          const d = dirs[i];
          pos[i * 3] = d.x * r;
          pos[i * 3 + 1] = d.y * r;
          pos[i * 3 + 2] = d.z * r;
        }
        geo.attributes.position.needsUpdate = true;
      });
    }
  }

  update(t, dt) {
    if (this.full) for (const f of this.anims) f(t, dt);
  }

  dispose() {
    this.setFull(false);
    this.ground.geometry.dispose();
    this.ground.material.dispose();
    this.atmo.geometry.dispose();
    this.atmo.material.dispose();
    disposeSprite(this.label);
  }
}

// 1つの世界団ぶんの星と背景
export class WorldView {
  constructor() {
    this.group = new THREE.Group();
    G.scene.add(this.group);
    this.views = new Map();
    this.danId = null;
    this.cluster = null;
    this.clusterLabels = [];
    this.bgGroup = new THREE.Group();
    G.scene.add(this.bgGroup);
    this.buildStars();
  }

  buildStars() {
    const n = 2600;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
      const r = 9000;
      pos.set([s * Math.cos(a) * r, u * r, s * Math.sin(a) * r], i * 3);
      c.setHSL(0.55 + Math.random() * 0.2, 0.5, 0.7 + Math.random() * 0.3);
      col.set([c.r, c.g, c.b], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.stars = new THREE.Points(g, new THREE.PointsMaterial({ size: 2.2, sizeAttenuation: false, vertexColors: true, map: dotTexture(), transparent: true, depthWrite: false }));
    this.stars.frustumCulled = false;
    G.scene.add(this.stars);
  }

  galaxySprite(color) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 256;
    const ctx = cv.getContext('2d');
    const g = ctx.createRadialGradient(128, 128, 4, 128, 128, 128);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.15, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 300; i++) {
      const a = i * 0.35, r = 6 + i * 0.38;
      ctx.fillStyle = 'rgba(255,255,255,.25)';
      ctx.fillRect(128 + Math.cos(a) * r, 128 + Math.sin(a) * r * 0.55, 2, 2);
    }
    const tex = new THREE.CanvasTexture(cv);
    return new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  }

  loadDan(danId) {
    for (const v of this.views.values()) {
      this.group.remove(v.group);
      v.dispose();
    }
    this.views.clear();
    for (const l of this.clusterLabels) {
      this.group.remove(l);
      disposeSprite(l);
    }
    this.clusterLabels = [];
    this.bgGroup.clear();
    this.danId = danId;
    this.cluster = null;
    const dan = G.uni.dans.get(danId);
    for (const p of dan.planets) {
      const v = new PlanetView(p);
      this.views.set(p.id, v);
      this.group.add(v.group);
    }
    for (const cl of dan.clusters.values()) {
      const lab = textSprite([{ t: `世界群「${cl.letter}」`, size: 40, color: '#fff0a0' }, { t: `${cl.planets.length}つの世界線・推奨Lv${cl.recMin}〜${cl.recMax}`, size: 24, color: '#ffffff', weight: 500 }], { scale: 24 });
      lab.position.copy(cl.center).add(new THREE.Vector3(0, cl.radius + 25, 0));
      lab.userData.letter = cl.letter;
      this.clusterLabels.push(lab);
      this.group.add(lab);
    }
    // 他の世界団 = 遠くの銀河
    const me = DAN_POS[danId] || [0, 0, 0];
    for (const d of G.model.dans) {
      if (d.id === danId) continue;
      const o = DAN_POS[d.id] || [0, 0, 0];
      const dir = new THREE.Vector3(o[0] - me[0], o[1] - me[1], o[2] - me[2]);
      if (dir.lengthSq() < 1) dir.set(1, 0.2, 0);
      dir.normalize();
      const s = this.galaxySprite(d.color || '#7ab8ff');
      s.position.copy(dir).multiplyScalar(7000);
      s.scale.setScalar(1400);
      const lab = textSprite([{ t: `世界団「${d.id}」`, size: 40, color: '#ffffff' }], { scale: 260, bg: null });
      lab.position.copy(dir).multiplyScalar(6900).add(new THREE.Vector3(0, 650, 0));
      this.bgGroup.add(s, lab);
    }
  }

  setCluster(letter) {
    if (this.cluster === letter) return;
    this.cluster = letter;
    for (const v of this.views.values()) v.setFull(v.p.letter === letter);
    for (const l of this.clusterLabels) l.visible = l.userData.letter !== letter;
  }

  update(t, dt) {
    const cur = G.planet?.id;
    for (const v of this.views.values()) {
      v.update(t, dt);
      v.label.visible = v.p.letter === this.cluster && v.p.id !== cur;
    }
    this.stars.position.copy(G.camera.position);
    this.bgGroup.position.copy(G.camera.position);
  }
}
