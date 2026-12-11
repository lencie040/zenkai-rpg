// 装備・持ち物・ショップ
import { weighted, clamp, uid, pick, rand } from './util.js';

export const RARITY = [
  { n: 'N', col: '#c8ced8', m: 1 },
  { n: 'R', col: '#5ab0ff', m: 1.25 },
  { n: 'SR', col: '#c07aff', m: 1.55 },
  { n: 'SSR', col: '#ffc83a', m: 1.9 },
  { n: 'UR', col: '#ff7ad0', m: 2.4 },
];
export const SLOTS = { weapon: '武器', armor: '防具', acc: 'アクセサリー' };
const MATS = ['木', '銅', '鉄', '銀', '金', '晶', '星', '汎異'];
const KINDS = {
  weapon: ['剣', '杖', '弓', '槌', '爪', '扇', '槍', '魔導書'],
  armor: ['服', 'ローブ', 'よろい', 'マント', 'ドレス', '着ぐるみ'],
  acc: ['指輪', 'お守り', 'ブローチ', '羽根', 'リボン', 'ペンダント'],
};
const ICON = { weapon: '🗡️', armor: '🛡️', acc: '💍' };

export function makeGear(ilv, rarity, slot = pick(['weapon', 'armor', 'acc'])) {
  ilv = clamp(Math.round(ilv), 1, 110);
  const mat = MATS[Math.min(MATS.length - 1, Math.floor(ilv / 14))];
  const kind = pick(KINDS[slot]);
  return { id: uid(), slot, name: `${mat}の${kind}`, r: rarity, ilv, plus: 0, roll: rand(0.9, 1.1) };
}

export function gearStats(it) {
  if (!it) return { atk: 0, def: 0, hp: 0, crit: 0, spd: 0 };
  const rm = RARITY[it.r].m * (it.roll || 1) * (1 + it.plus * 0.08);
  const L = it.ilv;
  const o = { atk: 0, def: 0, hp: 0, crit: 0, spd: 0 };
  if (it.slot === 'weapon') {
    o.atk = Math.round((4 + L * 1.6) * rm);
    o.crit = it.r * 0.01;
  } else if (it.slot === 'armor') {
    o.def = Math.round((3 + L * 1.2) * rm);
    o.hp = Math.round((10 + L * 5) * rm);
  } else {
    o.hp = Math.round((5 + L * 2.5) * rm);
    o.crit = 0.02 + it.r * 0.015 + it.plus * 0.003;
    o.spd = 0.01 + it.r * 0.012;
  }
  return o;
}

export function gearLabel(it) {
  return `${ICON[it.slot]} ${it.name}${it.plus ? ' +' + it.plus : ''}`;
}
export const gearIcon = (it) => ICON[it.slot];
export function gearPower(it) {
  const s = gearStats(it);
  return Math.round(s.atk * 2 + s.def * 1.6 + s.hp * 0.25 + s.crit * 400 + s.spd * 300);
}
export function statLine(it) {
  const s = gearStats(it);
  const out = [];
  if (s.atk) out.push(`攻撃+${s.atk}`);
  if (s.def) out.push(`防御+${s.def}`);
  if (s.hp) out.push(`HP+${s.hp}`);
  if (s.crit) out.push(`会心+${(s.crit * 100).toFixed(1)}%`);
  if (s.spd) out.push(`速さ+${(s.spd * 100).toFixed(1)}%`);
  return out.join(' / ');
}

export function sellPrice(it) {
  return Math.round((10 + it.ilv * 4) * (1 + it.r * 1.2) * (1 + it.plus * 0.3));
}

export function enhanceCost(it) {
  return {
    gold: Math.round(60 * (it.plus + 1) * (1 + it.ilv / 8) * (1 + it.r * 0.4)),
    stone: it.plus + 1,
    rate: Math.max(30, 100 - it.plus * 7),
  };
}
export const MAX_PLUS = 10;

// 魔物を倒したときの落とし物
export function rollGear(monLv, { boss = false, elite = false, luck = 0 } = {}) {
  const p = boss ? 1 : elite ? 0.6 : 0.075 + luck;
  if (Math.random() > p) return null;
  const r = weighted([
    [0, boss ? 0 : 60],
    [1, boss ? 30 : 28],
    [2, boss ? 45 : 9],
    [3, boss ? 20 : 2.6],
    [4, boss ? 5 : 0.4],
  ]);
  return makeGear(monLv + (boss ? 3 : 0), r);
}

export const CONSUMABLES = {
  potion: { name: '回復薬', icon: '🧪', price: 30, heal: 0.35, desc: 'HPを35%回復', lv: 1 },
  hipotion: { name: 'ハイ回復薬', icon: '💖', price: 160, heal: 0.7, desc: 'HPを70%回復', lv: 15 },
};
export const MATERIALS = {
  stone: { name: '魔石', icon: '💎', desc: '装備の強化に使う' },
  star: { name: '星のかけら', icon: '⭐', desc: '流星群で集まる。星の商人と交換できる' },
  gift: { name: 'プレゼント', icon: '🎁', desc: '季節のイベントで集まる' },
};

// 星の商人 (星のかけらと交換)
export const STAR_SHOP = [
  { key: 'gearSR', name: 'SR装備の箱', cost: 25, desc: '今のレベルのSR装備を1つ' },
  { key: 'gearSSR', name: 'SSR装備の箱', cost: 80, desc: '今のレベルのSSR装備を1つ' },
  { key: 'stone10', name: '魔石×10', cost: 12, desc: '強化用' },
  { key: 'exp', name: '経験の結晶', cost: 15, desc: '次のレベルまでの経験値の30%' },
];
