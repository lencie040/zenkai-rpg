// データの読み込みと整形
// 世界線・キャラ・タイプ相性・技は「オリキャラ多元宇宙」の data.json をそのまま使う。
// 公開サイトの最新版を先に取りに行き、だめなら同梱の写し (data/data.json) を使う。
import { splitTypes, loadTypeChart, clamp, hashStr } from './util.js';
import { themeOf } from './themes.js';

export const SOURCE = 'https://lencie040.github.io/oc-multiverse/';
export const MAX_LEVEL = 100;

// 世界団: 読み・色・推奨レベル帯
export const DAN_INFO = {
  '䥚': { yomi: 'しょ', color: '#7ab8ff', base: 1, mul: 1.55 },
  '壞': { yomi: 'かい', color: '#ff7a8a', base: 45, mul: 1.4 },
  '𢜤': { yomi: 'あい', color: '#ffd27a', base: 60, mul: 2.0 },
  '𡻦': { yomi: 'もし', color: '#c8a0ff', base: 65, mul: 1.0 },
};
// 世界団をまたぐスーパージャンプ台がある世界線 (参考サイトの「世界線の果て」)
export const EDGE_WORLDS = { '䥚': '憶界', '壞': '零界EX', '𢜤': '菓界SP', '𡻦': '氷界' };
export const DAN_ROUTES = [['䥚', '壞'], ['壞', '𢜤'], ['壞', '𡻦']];
// 世界団どうしの位置 (背景の銀河の向き)
export const DAN_POS = { '䥚': [-1300, 80, 0], '壞': [0, 0, 0], '𢜤': [340, 30, -240], '𡻦': [340, -25, 240] };

async function fetchJson(url, ms) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal, cache: 'no-cache' });
    if (!r.ok) throw new Error(r.status);
    return await r.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function loadData() {
  const params = new URLSearchParams(location.search);
  if (!params.has('localdata')) {
    try {
      const raw = await fetchJson(SOURCE + 'data/data.json?t=' + Math.floor(Date.now() / 600000), 5000);
      if (raw?.worlds?.length && raw?.chars?.length) return { raw, live: true };
    } catch (e) {
      console.info('[data] 公開サイトのデータを読めなかったので同梱の写しを使います', e?.message || e);
    }
  }
  const raw = await fetchJson('data/data.json', 15000);
  return { raw, live: false };
}

export function recLevel(w) {
  const info = DAN_INFO[w.dan] || { base: 50, mul: 1.5 };
  return clamp(Math.round(info.base + Math.min(w.num || 0, 40) * info.mul), 1, MAX_LEVEL);
}

export function buildModel(raw) {
  loadTypeChart(raw.types);
  const worlds = new Map();
  for (const w of raw.worlds) {
    worlds.set(w.id, {
      ...w,
      letter: [...w.id][0],
      residents: [],
    });
  }
  const chars = [];
  for (const c0 of raw.chars) {
    const w = worlds.get(c0.hani);
    if (!w) continue;
    const c = { ...c0 };
    c.types = splitTypes(c.type);
    if (!c.types.length) c.types = ['無'];
    c.img = c.img ? SOURCE + c.img : '';
    c.dan = w.dan;
    c.sigs = c.sigs || [];
    c.abilities = (c.abilities || []).filter(Boolean);
    chars.push(c);
    w.residents.push(c.id);
  }
  const dans = (raw.dans || []).map((d) => ({ ...d, ...(DAN_INFO[d.id] || { color: '#7affc8' }), worlds: [] }));
  const danById = new Map(dans.map((d) => [d.id, d]));
  for (const w of worlds.values()) {
    danById.get(w.dan)?.worlds.push(w.id);
    w.rec = recLevel(w);
    w.theme = themeOf(w);
    w.isEdge = EDGE_WORLDS[w.dan] === w.name;
    w.seed = hashStr('w:' + w.id);
  }
  const moves = raw.moves || [];
  return {
    worlds, chars, dans, danById,
    charById: new Map(chars.map((c) => [c.id, c])),
    moves,
    movesByName: new Map(moves.map((m) => [m.name, m])),
    types: raw.types,
  };
}

export const worldLabel = (w) => `${w.id} ${w.name}`;
