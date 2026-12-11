// 星の上の置物 (木・建物・水晶など) を手続き的に作り、1つの星ぶんを1つのメッシュにまとめる
import * as THREE from '../vendor/three.module.min.js';

const C = (hex) => new THREE.Color(hex);
const M4 = () => new THREE.Matrix4();
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// 部品: { g: geometry(原点基準), c: 色, e: 発光の強さ(0-1), m: 追加の変換 }
const P = (g, c, m = null, e = 0) => ({ g, c, m, e });
const at = (x, y, z, rx = 0, ry = 0, rz = 0, s = 1) => {
  const m = M4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), typeof s === 'number' ? V(s, s, s) : s);
  return m;
};

const cyl = (rt, rb, h, seg = 7) => new THREE.CylinderGeometry(rt, rb, h, seg, 1).translate(0, h / 2, 0);
const box = (w, hh, d) => new THREE.BoxGeometry(w, hh, d).translate(0, hh / 2, 0);
const cone = (r, hh, seg = 7) => new THREE.ConeGeometry(r, hh, seg).translate(0, hh / 2, 0);
const ball = (r, w = 8, hs = 6) => new THREE.SphereGeometry(r, w, hs);
const ico = (r, d = 0) => new THREE.IcosahedronGeometry(r, d);
const oct = (r) => new THREE.OctahedronGeometry(r, 0);
const dode = (r) => new THREE.DodecahedronGeometry(r, 0);
const torus = (r, t, rs = 6, ts = 12, arc = Math.PI * 2) => new THREE.TorusGeometry(r, t, rs, ts, arc);

const BUILDERS = {
  tree: (r, c) => [P(cyl(0.22, 0.3, 1.6), '#7a5230'), P(ico(1.2, 0), c || '#4caf50', at(0, 2.2, 0, 0, r() * 3)), P(ico(0.8, 0), c || '#5cc060', at(0.5, 2.8, 0.2))],
  bigtree: (r, c) => [P(cyl(0.5, 0.8, 3.5), '#6b4526'), P(ico(2.6, 1), c || '#3f9b3a', at(0, 5, 0)), P(ico(1.6, 0), c || '#58b84a', at(1.5, 4.2, 0.8))],
  pine: (r, c) => [P(cyl(0.18, 0.22, 1), '#6b4526'), P(cone(1.2, 1.8), c || '#2f7d4a', at(0, 0.8, 0)), P(cone(0.95, 1.5), c || '#348a52', at(0, 1.8, 0)), P(cone(0.65, 1.2), c || '#3a9a5a', at(0, 2.7, 0))],
  palm: (r, c) => [P(cyl(0.16, 0.25, 3.2), '#9a7a4a', at(0, 0, 0, 0, 0, 0.15)), ...[0, 1, 2, 3, 4].map((i) => P(cone(0.35, 2.2, 4), c || '#4caf50', at(0.45, 3.2, 0, 1.9, (i / 5) * Math.PI * 2, 0)))],
  fruittree: (r, c) => [P(cyl(0.22, 0.3, 1.6), '#7a5230'), P(ico(1.3, 0), '#5cb85c', at(0, 2.3, 0)), ...[0, 1, 2, 3].map((i) => P(ball(0.22, 6, 4), c || '#ffb0b8', at(Math.cos(i * 1.6) * 1.1, 2.1 + (i % 2) * 0.6, Math.sin(i * 1.6) * 1.1)))],
  bush: (r, c) => [P(ico(0.8, 0), c || '#4f9f4a', at(0, 0.5, 0)), P(ico(0.6, 0), c || '#5aae55', at(0.6, 0.4, 0.2))],
  flower: (r, c) => {
    const col = c || r.pick(['#ff7aa0', '#ffd23a', '#ffffff', '#c890ff', '#ff9a4a']);
    return [P(cyl(0.05, 0.05, 0.7, 4), '#4caf50'), P(ball(0.22, 6, 4), col, at(0, 0.75, 0)), P(ball(0.1, 5, 3), '#ffe066', at(0, 0.82, 0.12)), P(cyl(0.05, 0.05, 0.5, 4), '#4caf50', at(0.35, 0, 0.1)), P(ball(0.18, 6, 4), col, at(0.35, 0.55, 0.1))];
  },
  bamboo: (r, c) => [0, 1, 2].map((i) => P(cyl(0.12, 0.12, 3 + i * 0.5, 6), c || '#7ab84a', at(i * 0.35 - 0.3, 0, (i % 2) * 0.3))),
  mushroom: (r, c) => [P(cyl(0.2, 0.25, 0.8), '#f4ead8'), P(new THREE.SphereGeometry(0.7, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), c || '#e04646', at(0, 0.75, 0)), P(ball(0.1, 4, 3), '#ffffff', at(0.3, 1.2, 0.2))],
  seaweed: (r, c) => [0, 1, 2].map((i) => P(cyl(0.08, 0.14, 1.6 + i * 0.4, 5), c || '#2f9a5a', at(i * 0.25 - 0.25, 0, 0, 0.15 * (i - 1), 0, 0.2 * (i - 1)))),
  coral: (r, c) => [P(cyl(0.12, 0.2, 1.2), c || '#ff7a8a'), P(cyl(0.08, 0.12, 0.9), c || '#ff7a8a', at(0.2, 0.6, 0, 0, 0, -0.7)), P(cyl(0.08, 0.12, 0.8), c || '#ff8a9a', at(-0.2, 0.5, 0, 0, 0, 0.7))],
  rock: (r, c) => [P(dode(0.8), c || '#8a8a8a', at(0, 0.35, 0, r(), r(), r(), V(1, 0.7, 1)))],
  moonrock: (r, c) => [P(dode(0.9), c || '#b8b8c0', at(0, 0.3, 0, r(), r(), r(), V(1.2, 0.6, 1)))],
  crystal: (r, c) => [P(oct(0.5), c || '#a6e0ff', at(0, 1, 0, 0, r(), 0, V(0.8, 2.2, 0.8)), 0.35), P(oct(0.35), c || '#c6f0ff', at(0.5, 0.6, 0.2, 0, 0, -0.4, V(0.8, 1.8, 0.8)), 0.35)],
  icespike: (r, c) => [P(cone(0.45, 2.2, 5), c || '#d8f4ff'), P(cone(0.3, 1.4, 5), c || '#e8faff', at(0.5, 0, 0.2, 0, 0, -0.2))],
  spike: (r, c) => [P(cone(0.5, 2.4, 5), c || '#3a2a3a'), P(cone(0.3, 1.5, 5), c || '#4a3a4a', at(0.5, 0, -0.3, 0.2, 0, -0.3))],
  obelisk: (r, c) => [P(box(0.9, 0.3, 0.9), '#555566'), P(cyl(0.1, 0.42, 4, 4), c || '#6a6a80', at(0, 0.3, 0, 0, Math.PI / 4, 0)), P(oct(0.25), '#c8f0ff', at(0, 4.6, 0), 0.8)],
  pillar: (r, c) => [P(box(0.9, 0.25, 0.9), c || '#e8e0d0'), P(cyl(0.3, 0.3, 3, 8), c || '#f0ead8', at(0, 0.25, 0)), P(box(0.9, 0.25, 0.9), c || '#e8e0d0', at(0, 3.25, 0))],
  ruin: (r, c) => [P(cyl(0.3, 0.3, 1.6, 8), c || '#bfae8a'), P(box(0.8, 0.5, 0.6), c || '#a8987a', at(0.9, 0, 0.3, 0, 0.4, 0)), P(cyl(0.3, 0.3, 0.8, 8), c || '#bfae8a', at(-0.8, 0.3, 0, 1.5, 0, 0.2))],
  pyramid: (r, c) => [P(cone(2.4, 2.8, 4), c || '#d8b878', at(0, 0, 0, 0, Math.PI / 4, 0))],
  tomb: (r, c) => [P(box(0.7, 1, 0.25), c || '#8a8a96'), P(new THREE.CylinderGeometry(0.35, 0.35, 0.25, 8, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 2).translate(0, 1, 0), c || '#8a8a96')],
  torii: (r, c) => [P(cyl(0.12, 0.14, 2.6), c || '#e04646', at(-0.9, 0, 0)), P(cyl(0.12, 0.14, 2.6), c || '#e04646', at(0.9, 0, 0)), P(box(2.6, 0.2, 0.3), c || '#e04646', at(0, 2.6, 0)), P(box(2.2, 0.14, 0.2), '#2c2c2c', at(0, 2.15, 0))],
  building: (r, c) => {
    const hh = 1.8 + r() * 1.6;
    const col = c || r.pick(['#e8d8c0', '#d0e0f0', '#f0d0c0', '#e0e0e0']);
    return [P(box(2, hh, 1.8), col), P(cone(1.6, 1, 4), r.pick(['#c0504a', '#4a6ac0', '#5a8a5a']), at(0, hh, 0, 0, Math.PI / 4, 0)), P(box(0.5, 0.8, 0.05), '#5a3a1e', at(0, 0, 0.92)), P(box(0.45, 0.4, 0.05), '#fff6c0', at(0.55, hh * 0.55, 0.92), 0.6)];
  },
  skyscraper: (r, c) => {
    const hh = 5 + r() * 5;
    return [P(box(1.8, hh, 1.8), c || '#3a4a6a'), P(box(1.82, 0.15, 1.82), '#9ae0ff', at(0, hh * 0.3, 0), 0.9), P(box(1.82, 0.15, 1.82), '#9ae0ff', at(0, hh * 0.65, 0), 0.9), P(cyl(0.05, 0.05, 1.2, 4), '#cccccc', at(0, hh, 0))];
  },
  neon: (r, c) => [P(cyl(0.06, 0.06, 2, 4), '#555555'), P(box(1.4, 0.7, 0.12), c || r.pick(['#ff4fa0', '#4fe0ff', '#c0ff4f']), at(0, 2, 0), 1)],
  tower: (r, c) => [P(cyl(0.9, 1.1, 5, 10), c || '#d8d0c0'), P(cone(1.3, 1.8, 10), '#4a6ac0', at(0, 5, 0)), P(box(0.4, 0.5, 0.1), '#fff6c0', at(0, 3.5, 1.0), 0.6)],
  castle: (r, c) => [P(box(3, 2.5, 2.4), c || '#fff0f8'), ...[-1.5, 1.5].map((x) => P(cyl(0.6, 0.6, 3.8, 10), c || '#fff0f8', at(x, 0, 1.2))), ...[-1.5, 1.5].map((x) => P(cone(0.8, 1.4, 10), '#ff8fc7', at(x, 3.8, 1.2))), P(cone(1.4, 1.6, 4), '#ff8fc7', at(0, 2.5, 0, 0, Math.PI / 4, 0))],
  temple: (r, c) => [P(box(3, 0.4, 2.2), c || '#f4f0e6'), ...[-1.2, -0.4, 0.4, 1.2].map((x) => P(cyl(0.16, 0.16, 1.8, 8), c || '#ffffff', at(x, 0.4, 0.8))), P(box(3.2, 0.3, 2.4), c || '#f4f0e6', at(0, 2.2, 0)), P(cone(1.9, 0.8, 4), c || '#ffffff', at(0, 2.5, 0, 0, Math.PI / 4, 0, V(1, 1, 0.75)))],
  lamp: (r, c) => [P(cyl(0.06, 0.08, 2.2, 5), '#3a3a3a'), P(ball(0.22, 6, 4), c || '#fff3b0', at(0, 2.3, 0), 1)],
  lantern: (r, c) => [P(cyl(0.05, 0.05, 1.2, 4), '#3a2a1a'), P(box(0.45, 0.55, 0.45), c || '#ffb050', at(0, 1.2, 0), 0.9)],
  stage: (r, c) => [P(cyl(2, 2.1, 0.4, 12), c || '#c74f8b'), P(box(3.2, 2.2, 0.2), '#3a1f4a', at(0, 0.4, -1.6)), P(ball(0.18, 6, 4), '#ffe066', at(-1.2, 2.7, -1.5), 1), P(ball(0.18, 6, 4), '#ffe066', at(1.2, 2.7, -1.5), 1)],
  banner: (r, c) => [P(cyl(0.06, 0.06, 2.8, 5), '#8a6a4a'), P(box(0.9, 1.2, 0.04), c || r.pick(['#e04646', '#3a6fd8', '#f5d43a', '#3cb45a']), at(0.48, 1.5, 0))],
  windmill: (r, c) => [P(cyl(0.5, 0.8, 3.5, 8), c || '#f0ead8'), P(cone(0.75, 0.8, 8), '#c0504a', at(0, 3.5, 0)), ...[0, 1, 2, 3].map((i) => P(box(0.25, 2, 0.04), '#ffffff', at(0, 3, 0.75, 0, 0, (i * Math.PI) / 2 + 0.4)))],
  tv: (r, c) => [P(box(1.4, 1, 0.5), c || '#3a3a3a'), P(box(1.1, 0.75, 0.05), '#7affea', at(0, 0.12, 0.26), 0.8)],
  speaker: (r, c) => [P(box(1, 1.6, 0.8), c || '#2a2a2a'), P(cyl(0.3, 0.3, 0.05, 10), '#888888', at(0, 0.5, 0.42, Math.PI / 2)), P(cyl(0.2, 0.2, 0.05, 10), '#888888', at(0, 1.2, 0.42, Math.PI / 2))],
  frame: (r, c) => [P(box(1.4, 1.1, 0.12), c || '#b08a4a', at(0, 0.6, 0)), P(box(1.1, 0.8, 0.05), r.pick(['#8fd4ff', '#ffd0e0', '#c0ffc0']), at(0, 0.75, 0.07), 0.3), P(cyl(0.05, 0.05, 0.7, 4), '#5a3a1e')],
  clock: (r, c) => [P(cyl(0.12, 0.12, 2.2, 5), '#5a3a1e'), P(cyl(0.7, 0.7, 0.15, 14), c || '#f4ead8', at(0, 2.6, 0, Math.PI / 2)), P(box(0.06, 0.5, 0.04), '#2c2c2c', at(0, 2.6, 0.1)), P(box(0.35, 0.06, 0.04), '#2c2c2c', at(0.15, 2.6, 0.1))],
  books: (r, c) => [0, 1, 2, 3].map((i) => P(box(1 - i * 0.1, 0.25, 0.7), c && i === 0 ? c : r.pick(['#c0504a', '#3a6fd8', '#f5d43a', '#3cb45a', '#9a5cc8']), at(0, i * 0.25, 0, 0, r() * 0.6, 0))),
  paper: (r, c) => [0, 1, 2].map((i) => P(box(0.6, 0.03, 0.8), c || '#fffdf0', at(r() - 0.5, 0.02 + i * 0.03, r() - 0.5, 0, r() * 3, 0))),
  easel: (r, c) => [P(cyl(0.05, 0.05, 2, 4), '#8a6a4a', at(-0.4, 0, 0, 0, 0, 0.15)), P(cyl(0.05, 0.05, 2, 4), '#8a6a4a', at(0.4, 0, 0, 0, 0, -0.15)), P(box(1.1, 0.9, 0.05), c || '#ffffff', at(0, 1, 0.1, -0.15, 0, 0)), P(ball(0.2, 6, 4), r.pick(['#ff7aa0', '#7ad8ff', '#ffe066']), at(0.1, 1.5, 0.18))],
  key: (r, c) => [P(torus(0.4, 0.12), c || '#d4b060', at(0, 2.2, 0)), P(cyl(0.1, 0.1, 1.8, 5), c || '#d4b060'), P(box(0.4, 0.15, 0.1), c || '#d4b060', at(0.2, 0.2, 0))],
  puppet: (r, c) => [P(cyl(0.25, 0.35, 1, 6), c || '#c0504a'), P(ball(0.3, 8, 6), '#f4d8c0', at(0, 1.3, 0)), P(cyl(0.02, 0.02, 1.4, 3), '#dddddd', at(0, 1.6, 0))],
  mirror: (r, c) => [P(cyl(0.7, 0.7, 0.1, 16), c || '#d8f0ff', at(0, 1.4, 0, Math.PI / 2, 0, 0, V(1, 1, 1.5)), 0.6), P(cyl(0.08, 0.1, 0.7, 5), '#8a8a96')],
  gear: (r, c) => [P(cyl(0.9, 0.9, 0.3, 12), c || '#8a9097', at(0, 1, 0, Math.PI / 2)), ...[0, 1, 2, 3, 4, 5].map((i) => P(box(0.3, 0.4, 0.3), c || '#8a9097', at(Math.cos((i * Math.PI) / 3) * 1, 1 + Math.sin((i * Math.PI) / 3) * 1 - 0.2, 0))), P(cyl(0.1, 0.1, 1, 5), '#555555')],
  pipe: (r, c) => [P(torus(0.9, 0.2, 6, 10, Math.PI), c || '#8a9097', at(0, 0, 0)), P(cyl(0.22, 0.22, 0.3, 8), '#555555', at(0.9, 0, 0)), P(cyl(0.22, 0.22, 0.3, 8), '#555555', at(-0.9, 0, 0))],
  ingot: (r, c) => [0, 1, 2].map((i) => P(cyl(0.3, 0.45, 0.35, 4), c || '#b87333', at((i - 1) * 0.6, i === 1 ? 0.35 : 0, 0, 0, Math.PI / 4, 0, V(1.4, 1, 0.7)), 0.15)),
  numblock: (r, c) => [P(box(0.9, 0.9, 0.9), c || r.pick(['#7aa0ff', '#ff7aa0', '#7affa0', '#ffe066']), at(0, 0, 0, 0, r(), 0)), P(box(0.6, 0.6, 0.6), r.pick(['#e8e8ff', '#ffffff']), at(0.2, 0.9, 0, 0, r(), 0))],
  letterblock: (r, c) => [P(box(0.9, 0.9, 0.9), c || r.pick(['#f0f0e0', '#ffe0c0', '#e0f0ff']), at(0, 0, 0, 0, r(), 0)), P(box(0.5, 0.08, 0.05), '#2c2c2c', at(0, 0.45, 0.46)), P(box(0.08, 0.5, 0.05), '#2c2c2c', at(0, 0.2, 0.46))],
  dustpile: (r, c) => [P(ball(0.9, 8, 5), c || '#b5ab99', at(0, 0, 0, 0, 0, 0, V(1.2, 0.45, 1))), P(ball(0.5, 6, 4), c || '#c5bba9', at(0.7, 0, 0.3, 0, 0, 0, V(1, 0.5, 1)))],
  bone: (r, c) => [P(cyl(0.1, 0.1, 1.4, 5), c || '#f0e8d8', at(0, 0.2, 0, 0, 0, Math.PI / 2 - 0.2)), ...[[-0.7, 0.05], [0.7, 0.35]].flatMap(([x, y]) => [P(ball(0.17, 5, 4), c || '#f0e8d8', at(x, y + 0.12, 0.1)), P(ball(0.17, 5, 4), c || '#f0e8d8', at(x, y + 0.12, -0.1))])],
  nest: (r, c) => [P(torus(0.6, 0.25, 6, 10), c || '#8a6a3a', at(0, 0.2, 0, Math.PI / 2)), P(ball(0.18, 6, 4), '#f4f0e6', at(0, 0.25, 0)), P(ball(0.16, 6, 4), '#bfe6f7', at(0.25, 0.22, 0.1))],
  crate: (r, c) => [P(box(1, 1, 1), c || '#c28f5b', at(0, 0, 0, 0, r(), 0)), ...(r() < 0.5 ? [P(box(0.7, 0.7, 0.7), c || '#b07f4b', at(0.2, 1, 0.1, 0, r(), 0))] : [])],
  ball: (r, c) => [P(ball(0.6, 10, 8), c || r.pick(['#ff7a8a', '#7ab8ff', '#ffe066', '#7affa0']), at(0, 0.6, 0))],
  lollipop: (r, c) => [P(cyl(0.06, 0.06, 1.6, 4), '#ffffff'), P(cyl(0.6, 0.6, 0.18, 14), c || r.pick(['#ff7aa0', '#7ad8ff', '#ffe066', '#c890ff']), at(0, 2, 0, Math.PI / 2))],
  candycane: (r, c) => [P(cyl(0.12, 0.12, 1.8, 6), c || '#e04646'), P(torus(0.35, 0.12, 6, 8, Math.PI), '#ffffff', at(0.35, 1.8, 0))],
  donut: (r, c) => [P(torus(0.6, 0.28, 8, 12), c || '#d9a066', at(0, 0.3, 0, Math.PI / 2)), P(torus(0.6, 0.18, 6, 12), r.pick(['#ff8fd1', '#5a3a1e', '#ffffff']), at(0, 0.42, 0, Math.PI / 2))],
  cake: (r, c) => [P(cyl(1, 1, 0.6, 14), c || '#f7e0c0'), P(cyl(0.7, 0.7, 0.5, 14), '#ffd0e0', at(0, 0.6, 0)), P(ball(0.18, 6, 4), '#e04646', at(0, 1.25, 0))],
  honeycomb: (r, c) => [0, 1, 2].map((i) => P(cyl(0.45, 0.45, 0.8 + i * 0.3, 6), c || '#f2b632', at(Math.cos(i * 2.1) * 0.5, 0, Math.sin(i * 2.1) * 0.5))),
  drop: (r, c) => [P(ball(0.5, 8, 6), c || '#5ab4d8', at(0, 0.5, 0), 0.2), P(cone(0.42, 0.7, 8), c || '#5ab4d8', at(0, 0.8, 0), 0.2)],
  toxic: (r, c) => [P(cyl(1, 1.1, 0.08, 12), c || '#9be03a', at(0, 0, 0), 0.7), P(ball(0.2, 6, 4), c || '#9be03a', at(0.3, 0.2, 0.2), 0.7)],
  pond: (r, c) => [P(cyl(1.6, 1.7, 0.06, 16), c || '#5ab4ff', at(0, 0, 0), 0.25)],
  lava: (r, c) => [P(cyl(1.4, 1.5, 0.06, 14), c || '#ff6a20', at(0, 0, 0), 1)],
  flame: (r, c) => [P(cone(0.45, 1.2, 6), c || '#ff7a20', at(0, 0, 0), 1), P(cone(0.25, 0.8, 6), '#ffe066', at(0.15, 0, 0.1), 1)],
  volcano: (r, c) => [P(cyl(0.7, 2.6, 2.6, 9), c || '#6a3a2a'), P(cyl(0.65, 0.65, 0.08, 9), '#ff6a20', at(0, 2.6, 0), 1)],
  cloud: (r, c) => [P(ico(0.9, 1), c || '#ffffff', at(0, 3.5, 0), 0.2), P(ico(0.7, 1), c || '#ffffff', at(0.9, 3.3, 0), 0.2), P(ico(0.6, 1), c || '#ffffff', at(-0.8, 3.3, 0.2), 0.2)],
  star: (r, c) => [P(oct(0.5), c || '#fff2a0', at(0, 2.5 + r() * 2, 0, 0, r(), 0.5), 1)],
  heart: (r, c) => [P(ball(0.4, 8, 6), c || '#ff7aa0', at(-0.25, 1.3, 0), 0.3), P(ball(0.4, 8, 6), c || '#ff7aa0', at(0.25, 1.3, 0), 0.3), P(cone(0.58, 0.8, 8), c || '#ff7aa0', at(0, 1.25, 0, Math.PI), 0.3), P(cyl(0.05, 0.05, 0.6, 4), '#4caf50')],
  note: (r, c) => [P(ball(0.3, 8, 6), c || '#ffe04a', at(0, 0.3, 0, 0, 0, 0, V(1.3, 1, 1)), 0.4), P(cyl(0.05, 0.05, 1.4, 4), c || '#ffe04a', at(0.3, 0.3, 0), 0.4), P(box(0.5, 0.15, 0.08), c || '#ffe04a', at(0.55, 1.55, 0, 0, 0, -0.4), 0.4)],
  knot: (r, c) => [P(new THREE.TorusKnotGeometry(0.6, 0.18, 40, 6), c || '#7affc0', at(0, 1.4, 0), 0.4)],
  spiral: (r, c) => [P(new THREE.TorusKnotGeometry(0.7, 0.12, 48, 5, 1, 3), c || '#c96fb0', at(0, 1.4, 0, Math.PI / 2), 0.3)],
  eye: (r, c) => [P(ball(0.7, 10, 8), '#ffffff', at(0, 1, 0)), P(ball(0.35, 8, 6), c || '#7affc0', at(0, 1, 0.45), 0.5), P(ball(0.18, 6, 4), '#111111', at(0, 1, 0.65)), P(cyl(0.08, 0.12, 0.6, 4), '#5a3a5a')],
  blob: (r, c) => [P(ball(0.8, 10, 8), c || '#ffc0cb', at(0, 0.5, 0, 0, 0, 0, V(1.1, 0.75, 1)), 0.15)],
  pumpkin: (r, c) => [P(ball(0.7, 10, 6), c || '#ff8a1a', at(0, 0.5, 0, 0, 0, 0, V(1.2, 0.85, 1.2))), P(cyl(0.08, 0.1, 0.35, 5), '#3a6a2a', at(0, 1.05, 0)), P(box(0.3, 0.15, 0.05), '#ffe066', at(0, 0.5, 0.82), 1)],
  bat: (r, c) => [P(ball(0.2, 6, 4), c || '#2a2a2a', at(0, 3, 0)), P(cone(0.35, 0.5, 3), c || '#2a2a2a', at(-0.3, 3, 0, 0, 0, 1.4)), P(cone(0.35, 0.5, 3), c || '#2a2a2a', at(0.3, 3, 0, 0, 0, -1.4))],
  cotton: (r, c) => [P(cyl(0.05, 0.05, 1, 4), '#8a6a4a'), P(ico(0.4, 1), c || '#ffffff', at(0, 1.1, 0)), P(ico(0.3, 1), c || '#ffffff', at(0.3, 0.9, 0.1))],
  parasol: (r, c) => [P(cyl(0.05, 0.05, 2.2, 4), '#dddddd'), P(cone(1.3, 0.6, 8), c || r.pick(['#ff7a8a', '#7ab8ff', '#ffe066']), at(0, 2.1, 0))],
  pole: (r, c) => [P(cyl(0.07, 0.07, 3.2, 5), c || '#222222'), P(box(1.2, 0.06, 0.06), c || '#222222', at(0, 3, 0))],
  tombstone: (r, c) => BUILDERS.tomb(r, c),
};
const ALIAS = { ingots: 'ingot', bigtrees: 'bigtree' };

// 目印になる大きな建物
const LANDMARK_SCALE = 2.6;

export function buildProp(kind, rnd, color) {
  const b = BUILDERS[ALIAS[kind] || kind] || BUILDERS.rock;
  return b(rnd, color);
}

// 部品を1つのジオメトリにまとめる (頂点色つき)。emissive は頂点色に足して光って見せる
export function mergeParts(list) {
  let count = 0;
  const geos = [];
  for (const { parts, matrix } of list) {
    for (const p of parts) {
      let g = p.g.index ? p.g.toNonIndexed() : p.g.clone();
      if (p.m) g.applyMatrix4(p.m);
      g.applyMatrix4(matrix);
      const col = C(p.c);
      geos.push({ g, col, e: p.e || 0 });
      count += g.attributes.position.count;
    }
  }
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), colr = new Float32Array(count * 3), emi = new Float32Array(count);
  let o = 0;
  for (const { g, col, e } of geos) {
    const n = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3);
    if (!g.attributes.normal) g.computeVertexNormals();
    nor.set(g.attributes.normal.array, o * 3);
    for (let i = 0; i < n; i++) {
      colr[(o + i) * 3] = col.r;
      colr[(o + i) * 3 + 1] = col.g;
      colr[(o + i) * 3 + 2] = col.b;
      emi[o + i] = e;
    }
    o += n;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(colr, 3));
  out.setAttribute('emissive', new THREE.BufferAttribute(emi, 1));
  out.computeBoundingSphere();
  return out;
}

// 頂点の "emissive" 属性で光らせる Lambert マテリアル
export function makePropMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float emissive;\nvarying float vEmi;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEmi = emissive;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vEmi;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vEmi;');
  };
  return m;
}

// 星の地表に置くための変換行列 (dir: 星の中心から見た向き)
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _up = V(0, 1, 0);
export function surfaceMatrix(center, R, dir, spin = 0, scale = 1, lift = 0) {
  _q.setFromUnitVectors(_up, dir);
  _q2.setFromAxisAngle(_up, spin);
  _q.multiply(_q2);
  const p = center.clone().addScaledVector(dir, R + lift);
  return M4().compose(p, _q, V(scale, scale, scale));
}

export { LANDMARK_SCALE };
