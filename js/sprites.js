// 文字・キャラの絵・影などのテクスチャとスプライト
import * as THREE from '../vendor/three.module.min.js';
import { colorOf, luminance, FONT } from './util.js';

const loader = new THREE.TextureLoader();
loader.setCrossOrigin('anonymous');

export function canvasTex(cv) {
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 2;
  return t;
}

// 文字のスプライト。lines: [{t, size, color, weight}] か文字列
export function textSprite(lines, { scale = 1, bg = 'rgba(8,10,28,.62)', pad = 10, border = null, depthTest = true, fixed = false } = {}) {
  if (typeof lines === 'string') lines = [{ t: lines }];
  const cv = document.createElement('canvas');
  const ctx = cv.getContext('2d');
  const specs = lines.map((l) => ({ size: 30, color: '#ffffff', weight: 800, ...l }));
  let w = 0, hh = pad * 2;
  for (const s of specs) {
    ctx.font = `${s.weight} ${s.size}px ${FONT}`;
    s.w = ctx.measureText(s.t).width;
    w = Math.max(w, s.w);
    hh += s.size * 1.18;
  }
  cv.width = Math.ceil(w + pad * 2.4);
  cv.height = Math.ceil(hh);
  if (bg) {
    ctx.fillStyle = bg;
    const r = Math.min(18, cv.height / 2);
    ctx.beginPath();
    ctx.roundRect(1, 1, cv.width - 2, cv.height - 2, r);
    ctx.fill();
    if (border) {
      ctx.strokeStyle = border;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }
  let y = pad;
  for (const s of specs) {
    ctx.font = `${s.weight} ${s.size}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(0,0,0,.55)';
    if (!bg) ctx.strokeText(s.t, cv.width / 2, y + 2);
    ctx.fillStyle = s.color;
    ctx.fillText(s.t, cv.width / 2, y + 2);
    y += s.size * 1.18;
  }
  const tex = canvasTex(cv);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest, depthWrite: false, sizeAttenuation: !fixed });
  const sp = new THREE.Sprite(mat);
  const k = scale / 100;
  sp.scale.set(cv.width * k, cv.height * k, 1);
  sp.userData.aspect = cv.width / cv.height;
  sp.renderOrder = 10;
  return sp;
}

export function disposeSprite(sp) {
  sp.material.map?.dispose();
  sp.material.dispose();
}

// 漢字の丸いメダル (参考サイトと同じ見た目)
function kanjiCanvas(c, size = 192) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  const m = size / 2;
  const c1 = colorOf(c.colors?.[0], '#dddddd'), c2 = colorOf(c.colors?.[1], '#ffffff');
  ctx.beginPath();
  ctx.arc(m, m, m * 0.9, 0, Math.PI * 2);
  if (c1 === 'rainbow') {
    const g = ctx.createLinearGradient(0, 0, size, size);
    ['#ff6b6b', '#ffd93d', '#6bcb77', '#4d96ff', '#c77dff'].forEach((col, i) => g.addColorStop(i / 4, col));
    ctx.fillStyle = g;
  } else ctx.fillStyle = c1;
  ctx.fill();
  ctx.lineWidth = size * 0.06;
  ctx.strokeStyle = c2 === 'rainbow' ? '#ffffff' : c2;
  ctx.stroke();
  ctx.lineWidth = size * 0.02;
  ctx.strokeStyle = 'rgba(0,0,0,.35)';
  ctx.beginPath();
  ctx.arc(m, m, m * 0.96, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = c1 === 'rainbow' || luminance(c1) > 0.55 ? '#222' : '#fff';
  ctx.font = `800 ${Math.round(size * 0.56)}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(c.kanji || c.name?.[0] || '?', m, m * 1.06);
  return cv;
}

const charCache = new Map();
// キャラの絵: 立ち絵があれば立ち絵、なければ漢字メダル。{tex, aspect, ready, onReady}
export function charTexture(c) {
  if (charCache.has(c.id)) return charCache.get(c.id);
  const entry = { tex: canvasTex(kanjiCanvas(c)), aspect: 1, ready: true, portrait: false, listeners: [] };
  charCache.set(c.id, entry);
  if (c.img) {
    loader.load(
      c.img,
      (tx) => {
        tx.colorSpace = THREE.SRGBColorSpace;
        entry.tex = tx;
        entry.aspect = tx.image.width / tx.image.height;
        entry.portrait = true;
        entry.listeners.forEach((f) => f(entry));
      },
      undefined,
      () => {},
    );
  }
  return entry;
}
export function charImageURL(c) {
  return c.img || kanjiCanvas(c, 128).toDataURL();
}
export function kanjiDataURL(c, size = 128) {
  return kanjiCanvas(c, size).toDataURL();
}

let shadowTex = null;
export function shadowTexture() {
  if (shadowTex) return shadowTex;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
  g.addColorStop(0, 'rgba(0,0,0,.55)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  shadowTex = canvasTex(cv);
  return shadowTex;
}

let dotTex = null;
export function dotTexture() {
  if (dotTex) return dotTex;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const ctx = cv.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,.75)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  dotTex = canvasTex(cv);
  return dotTex;
}

// HPバー (スプライト)。update(ratio) で描き直す
export function hpBarSprite(width = 2.2, color = '#ff5a6a') {
  const cv = document.createElement('canvas');
  cv.width = 128;
  cv.height = 16;
  const tex = canvasTex(cv);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sp.scale.set(width, width / 8, 1);
  sp.renderOrder = 11;
  let last = -1;
  sp.userData.update = (r) => {
    r = Math.max(0, Math.min(1, r));
    if (Math.abs(r - last) < 0.004) return;
    last = r;
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, 128, 16);
    ctx.fillStyle = 'rgba(0,0,0,.65)';
    ctx.fillRect(0, 0, 128, 16);
    ctx.fillStyle = color;
    ctx.fillRect(2, 2, 124 * r, 12);
    tex.needsUpdate = true;
  };
  sp.userData.update(1);
  return sp;
}
