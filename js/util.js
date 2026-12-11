// 共通の小物: 乱数・ハッシュ・数学・色・タイプ相性・DOM
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const rand = (a, b) => a + Math.random() * (b - a);
export const randInt = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const chance = (p) => Math.random() < p;

export function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (const ch of String(s)) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  h ^= h >>> 15;
  return h >>> 0;
}

// シード付き乱数 (mulberry32)
export function seeded(seed) {
  let s = (seed >>> 0) || 1;
  const f = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.range = (a, b) => a + f() * (b - a);
  f.int = (a, b) => Math.floor(a + f() * (b - a + 1));
  f.pick = (arr) => arr[Math.floor(f() * arr.length)];
  return f;
}

export function weighted(entries, rnd = Math.random) {
  const total = entries.reduce((s, [, w]) => s + Math.max(0, w), 0);
  let r = rnd() * total;
  for (const [v, w] of entries) {
    r -= Math.max(0, w);
    if (r <= 0) return v;
  }
  return entries[entries.length - 1][0];
}

export const fmt = (n) => Math.round(n).toLocaleString('ja-JP');
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const uid = () => Math.random().toString(36).slice(2, 10);

// スプレッドシートの色名 → HEX (参考サイトと同じ対応)
export const COLOR_NAMES = {
  白: '#f4f4f4', 黒: '#2c2c2c', 灰: '#9a9a9a', 赤: '#e04646', 薄赤: '#f19a9a',
  橙: '#f39a3b', 薄橙: '#fbc994', 黄: '#f5d43a', 薄黄: '#fbeea0', 濃黄: '#e0b000',
  黄緑: '#a5d64a', 薄黄緑: '#d2ef9e', 緑: '#3cb45a', 濃緑: '#1f6b34', 青緑: '#2fb3a0',
  水: '#7ecbf0', 薄水: '#bfe6f7', 青: '#3a6fd8', 薄青: '#a9c2f0', 紫: '#9a5cc8',
  薄紫: '#cdb3ea', 桃: '#f28ab0', 薄桃: '#f8c6d6', 茶: '#8a5a33', 濃茶: '#5a3a1e',
  薄茶: '#c8a27a', 虹: 'rainbow',
};
export const colorOf = (name, fallback = '#cccccc') => COLOR_NAMES[name] || fallback;
export const solidColor = (name, fallback = '#cccccc') => {
  const c = colorOf(name, fallback);
  return c === 'rainbow' ? '#ff8fd1' : c;
};

export function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

export const TYPE_COLOR = {
  水: '#3a8fe0', 炎: '#e8542a', 草: '#4cae4c', 花: '#f07ab8', 電: '#f2c81e', 氷: '#7ad8e8', 飛: '#8fa8f0',
  地: '#b8894a', 岩: '#9a8a5a', 鋼: '#8a9aaa', 闘: '#c0403a', 超: '#e85a8a', 悪: '#5a4a5a', 霊: '#6a5aa8',
  竜: '#5a3ae0', 虫: '#9ab82a', 毒: '#9a4ab0', 光: '#e8c840', 闇: '#3a2a5a', 無: '#a8a890',
  妖: '#d86ad8', 食: '#e89a4a', 古: '#8a7a5a', 虚: '#6a6a8a', 埃: '#a89a8a', 賢: '#4a8ac8', 虹: '#e86a9a', 反: '#5ac8a8', 月: '#c8b8f0',
};
export const typeColor = (t) => TYPE_COLOR[t] || '#a8a890';

// タイプ相性 (data.json の types.chart)
let CHART = {};
let ALL_TYPES = [];
export function loadTypeChart(t) {
  CHART = t?.chart || {};
  ALL_TYPES = t?.types || Object.keys(CHART);
}
export const allTypes = () => ALL_TYPES;
export const typeMult = (a, d) => CHART[a]?.[d] ?? 1;
export function effectiveness(atkType, defTypes) {
  let m = 1;
  for (const d of defTypes) m *= typeMult(atkType, d);
  return m;
}
export function splitTypes(s) {
  return s ? s.split(/[／/・]/).map((x) => x.trim()).filter(Boolean) : [];
}

// 日本時間の日付・時刻 (イベントとデイリーの基準)
export function jstParts(ms = Date.now()) {
  const d = new Date(ms + 9 * 3600e3);
  return { y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), s: d.getUTCSeconds(), wd: d.getUTCDay() };
}
export function jstDateKey(ms = Date.now()) {
  const p = jstParts(ms);
  return `${p.y}-${String(p.mo).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`;
}
export function mmss(sec) {
  sec = Math.max(0, Math.ceil(sec));
  const m = Math.floor(sec / 60), s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

// DOM
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (k === 'html') e.innerHTML = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return e;
}

export const isTouch = () => matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
export const isPhone = () => matchMedia('(max-width: 760px), (max-height: 500px)').matches;

export const FONT = '"M PLUS Rounded 1c", "OC Jigmo", "Hiragino Maru Gothic ProN", "Hiragino Sans", "Noto Sans JP", sans-serif';
