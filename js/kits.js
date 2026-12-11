// キャラごとのスキル構成
// - 通常攻撃: 物理(A)が高いキャラは近接、特殊(C)が高いキャラは魔法弾
// - スキル1・2: キャラのタイプの技 (data.json の技表から。足りなければタイプごとの技)
// - スキル3: いちばん高い能力で決まる補助技 (回復・防御・疾風など)
// - 必殺技: 専用技 (sigs) があればそれ、なければタイプの奥義
// - 特性: キャラの特性の文章から効果を読み取る
import { hashStr, seeded, clamp, typeColor } from './util.js';

export const SHAPES = {
  melee: { icon: '⚔️', desc: '前方を斬りつける' },
  bolt: { icon: '✴️', desc: '狙った敵に弾を撃つ' },
  barrage: { icon: '💫', desc: '扇状に弾を5発撃つ' },
  beam: { icon: '🔆', desc: '一直線に貫く光線' },
  cone: { icon: '🌪️', desc: '前方に吹きつける' },
  nova: { icon: '💥', desc: '自分のまわりを攻撃' },
  meteor: { icon: '☄️', desc: '狙った場所に落とす (少し遅れて命中)' },
  dash: { icon: '💨', desc: '突進して駆け抜ける (無敵)' },
  slam: { icon: '🦶', desc: '跳び上がって地面を叩き、衝撃波を出す' },
  chain: { icon: '⚡', desc: '敵から敵へ連鎖する' },
  orb: { icon: '🔮', desc: 'まわりを回る玉で6秒間攻撃' },
  trap: { icon: '🕸️', desc: '地面に罠を張り5秒間攻撃' },
  drain: { icon: '🩸', desc: '攻撃して与えたダメージの半分回復' },
  buff: { icon: '🔥', desc: '8秒間、与えるダメージ+35%' },
  heal: { icon: '💚', desc: '自分とまわりの仲間のHPを回復' },
  shield: { icon: '🛡️', desc: '8秒間、最大HPの30%のバリア' },
  haste: { icon: '👟', desc: '6秒間、移動が速くなり回避しやすくなる' },
  ult: { icon: '🌟', desc: '必殺技: 広い範囲に大ダメージ' },
};

// タイプごとの技 (技表に無いときの予備)
const TYPE_SKILLS = {
  無: [['たいあたり', 'dash'], ['衝撃波', 'nova']], 炎: [['火炎弾', 'bolt'], ['爆炎陣', 'nova']], 水: [['水流弾', 'bolt'], ['渦潮', 'trap']],
  電: [['雷撃', 'chain'], ['放電', 'nova']], 草: [['葉の刃', 'barrage'], ['根しばり', 'trap']], 氷: [['氷柱', 'bolt'], ['吹雪', 'cone']],
  闘: [['連撃拳', 'melee'], ['踏み込み', 'dash']], 毒: [['毒弾', 'bolt'], ['毒沼', 'trap']], 地: [['地割れ', 'beam'], ['地震', 'slam']],
  飛: [['風の刃', 'barrage'], ['急降下', 'slam']], 超: [['念動波', 'beam'], ['サイコ爆発', 'meteor']], 虫: [['群れの突撃', 'barrage'], ['糸しばり', 'trap']],
  岩: [['岩落とし', 'meteor'], ['岩石砲', 'bolt']], 霊: [['怨霊弾', 'bolt'], ['霊域', 'orb']], 竜: [['竜の息吹', 'cone'], ['竜の爪', 'melee']],
  悪: [['闇討ち', 'dash'], ['悪の波動', 'beam']], 鋼: [['鋼鉄砲', 'bolt'], ['鉄球', 'slam']], 妖: [['妖精の光', 'barrage'], ['妖しの輪', 'orb']],
  食: [['食材シュート', 'barrage'], ['つまみ食い', 'drain']], 古: [['古代の石', 'bolt'], ['化石の雨', 'meteor']], 闇: [['闇の弾', 'bolt'], ['闇夜', 'nova']],
  虚: [['虚空弾', 'bolt'], ['虚無', 'meteor']], 埃: [['砂ぼこり', 'cone'], ['塵旋風', 'orb']], 賢: [['知恵の矢', 'bolt'], ['論理結界', 'trap']],
  虹: [['虹の光線', 'beam'], ['プリズム', 'barrage']], 花: [['花吹雪', 'cone'], ['花の輪', 'orb']], 反: [['反物質弾', 'bolt'], ['対消滅', 'nova']],
  光: [['光線', 'beam'], ['閃光', 'nova']], 月: [['月光弾', 'bolt'], ['月の輪', 'orb']],
};
const ULT_NAMES = {
  無: '全界衝撃', 炎: '紅蓮滅却', 水: '大海嘯', 電: '万雷轟々', 草: '森羅万象', 氷: '絶対氷河', 闘: '百裂無双', 毒: '猛毒の海', 地: '大地崩壊',
  飛: '天空乱舞', 超: '超次元崩壊', 虫: '大群行進', 岩: '岩山落とし', 霊: '百鬼夜行', 竜: '竜王の咆哮', 悪: '暗黒の宴', 鋼: '鋼鉄の嵐', 妖: '妖精の大宴',
  食: 'フルコース', 古: '太古の目覚め', 闇: '常闇の帳', 虚: '虚無の果て', 埃: '大砂塵', 賢: '真理の光', 虹: '七色の奇跡', 花: '百花繚乱', 反: '対消滅爆縮',
  光: '天照', 月: '満月の加護',
};
const BASE_POWER = { melee: 105, bolt: 100, barrage: 42, beam: 120, cone: 90, nova: 100, meteor: 145, dash: 110, slam: 125, chain: 80, orb: 26, trap: 24, drain: 95 };
const BASE_CD = { melee: 3.5, bolt: 4, barrage: 5, beam: 6, cone: 5, nova: 6, meteor: 7, dash: 6, slam: 7, chain: 5.5, orb: 10, trap: 9, drain: 6 };

export const SLOT_UNLOCK = [1, 1, 3, 10, 25]; // 通常攻撃・スキル1・スキル2・スキル3・必殺技

// 種族値をならす (合計600に揃えて、形だけ残す)
export function normStats(c) {
  let s = (c.stats || []).map((x) => clamp(Number(x) || 0, 10, 255));
  if (s.length < 6) s = [100, 100, 100, 100, 100, 100];
  const sum = s.reduce((a, b) => a + b, 0);
  const k = 600 / sum;
  const n = s.map((x) => x * k);
  return { H: n[0], A: n[1], B: n[2], C: n[3], D: n[4], S: n[5] };
}

function shapeForMove(m, rng) {
  const range = m.range || '';
  if (/全/.test(range) && m.cat !== '変化') return 'nova';
  switch (m.cat) {
    case '虚空': return rng.pick(['meteor', 'meteor', 'chain', 'drain']);
    case '物理': return rng.pick(['dash', 'slam', 'melee', 'cone']);
    case '特殊': return rng.pick(['bolt', 'beam', 'barrage', 'chain']);
    case '反質': return 'nova';
    case '封印': return 'bolt';
    default: return null;
  }
}

function makeSkill(slot, name, type, shape, powerK = 1, extra = {}) {
  const s = SHAPES[shape];
  const power = Math.round((BASE_POWER[shape] || 100) * powerK);
  return {
    slot, name, type, shape, power, cd: BASE_CD[shape] || 5, icon: s.icon, desc: s.desc, color: typeColor(type), ...extra,
  };
}

export function parsePassive(text) {
  const e = {};
  const notes = [];
  if (!text) return { e: { generic: 0.05 }, notes: ['全能力 +5%'] };
  if (/HP\s*1\/2以下|HPが半分|HP1\/3以下|ピンチ/.test(text) && /威力|上がり|攻撃|段階/.test(text)) { e.lowHpPower = 0.3; notes.push('HPが半分以下のとき与ダメージ+30%'); }
  if (/回避/.test(text)) { e.evade = 0.12; notes.push('12%の確率で攻撃をかわす'); }
  if (/回復/.test(text)) { e.regen = 0.008; notes.push('毎秒 最大HPの0.8%回復'); }
  if (/召喚|呼び出/.test(text)) { e.summon = true; notes.push('HPが半分以下になると仲間を呼ぶ (60秒に1回)'); }
  if (/急所|クリティカル/.test(text)) { e.crit = 0.1; notes.push('会心率+10%'); }
  if (/素早さ|先制|S\s*が|Sが|すばや/.test(text)) { e.speed = 0.1; notes.push('移動速度+10%'); }
  const m = text.match(/([^\s「」、。]{1})タイプの技(?:の)?威力\s*([\d.]+)\s*倍/);
  if (m) { e.typeBoost = { type: m[1], k: Number(m[2]) }; notes.push(`${m[1]}タイプの技の威力×${m[2]}`); }
  if (/雨/.test(text)) { e.rain = true; notes.push('まわりに雨を降らせる'); }
  if (/(防御|ダメージを(半減|軽減)|受けるダメージ|B\s*が|Bが|D\s*が|Dが)/.test(text)) { e.guard = 0.12; notes.push('受けるダメージ-12%'); }
  if (/登場時/.test(text) && /倍|上が/.test(text)) { e.openBuff = true; notes.push('星に着いたとき10秒間 与ダメージ+25%'); }
  if (/毒|やけど|まひ|状態異常/.test(text) && !notes.length) { e.inflict = 0.15; notes.push('攻撃が15%の確率で追加ダメージ'); }
  if (!notes.length) { e.generic = 0.05; notes.push('全能力 +5%'); }
  return { e, notes };
}

export function abilityName(text) {
  return (text?.match(/^「([^」]+)」/) || [, ''])[1] || '特性';
}

const cache = new Map();
export function charKit(c, model) {
  if (cache.has(c.id)) return cache.get(c.id);
  const rng = seeded(hashStr('kit:' + c.id));
  const st = normStats(c);
  const types = c.types?.length ? c.types : ['無'];
  const phys = st.A >= st.C;
  const t0 = types[0];
  const basic = phys
    ? makeSkill(0, '通常攻撃', t0, 'melee', 0.4, { cd: 0.42, basic: true, range: 3.6, desc: '目の前の敵を攻撃 (3段コンボ)' })
    : makeSkill(0, '通常攻撃', t0, 'bolt', 0.36, { cd: 0.5, basic: true, desc: '魔法弾を撃つ' });
  basic.icon = phys ? '⚔️' : '✨';
  basic.cat = phys ? 'p' : 's';

  // 技表からタイプの合う技
  const moves = (model?.moves || []).filter((m) => !m.sig && types.includes(m.type) && m.cat !== '変化');
  const pool = [...moves].sort((a, b) => hashStr(c.id + a.name) - hashStr(c.id + b.name));
  const atk = [];
  const used = new Set();
  for (const m of pool) {
    if (atk.length >= 2) break;
    const shape = shapeForMove(m, rng);
    if (!shape || used.has(shape)) continue;
    const pw = Number(m.power);
    const k = Number.isFinite(pw) && Math.abs(pw) >= 30 ? clamp(Math.abs(pw) / 100, 0.85, 1.35) : 1;
    atk.push(makeSkill(atk.length + 1, m.name, m.type, shape, k, { cat: m.cat === '物理' ? 'p' : m.cat === '特殊' ? 's' : phys ? 'p' : 's' }));
    used.add(shape);
  }
  // 足りなければタイプの技
  const fill = [...types, ...types];
  for (let i = 0; atk.length < 2 && i < fill.length * 2; i++) {
    const t = fill[i % fill.length];
    const list = TYPE_SKILLS[t] || TYPE_SKILLS['無'];
    const [name, shape] = list[(i + (hashStr(c.id) % 2)) % list.length];
    if (used.has(shape) && i < fill.length * 2 - 1) continue;
    atk.push(makeSkill(atk.length + 1, name, t, shape, 1, { cat: phys ? 'p' : 's' }));
    used.add(shape);
  }
  // スキル3: いちばん高い能力で決まる補助
  const order = Object.entries(st).sort((a, b) => b[1] - a[1]);
  const top = order[0][0];
  const util = {
    H: ['いやしの光', 'heal'], B: ['鉄壁の構え', 'shield'], D: ['守りの結界', 'shield'], S: ['疾風', 'haste'], A: ['闘気解放', 'buff'], C: ['魔力解放', 'buff'],
  }[top];
  const s3 = makeSkill(3, util[0], t0, util[1], 1, { cd: util[1] === 'heal' ? 14 : 16, util: true });
  // 必殺技
  const sigName = c.sigs?.[0];
  const sigMove = sigName ? model?.movesByName?.get(sigName) : null;
  const ultType = sigMove?.type && !sigMove.type.includes('／') ? sigMove.type : t0;
  const ult = makeSkill(4, sigName || `${c.kanji || ''}・${ULT_NAMES[t0] || '奥義'}`, ultType, 'ult', 1, { power: 380, cd: 40, sig: !!sigName, cat: phys ? 'p' : 's' });
  ult.desc = sigName ? `専用技！ ${SHAPES.ult.desc}` : SHAPES.ult.desc;

  // 特性: 1つ目か2つ目 (キャラごとに固定)、Lv30で覚醒すると両方
  const abil = c.abilities || [];
  const pickA = abil.length ? abil[hashStr('ab:' + c.id) % Math.min(2, abil.length)] : '';
  const other = abil.find((a) => a !== pickA) || '';
  const kit = {
    char: c, stats: st, phys, types,
    skills: [basic, atk[0], atk[1], s3, ult],
    passive: { text: pickA, name: abilityName(pickA), ...parsePassive(pickA) },
    passive2: other ? { text: other, name: abilityName(other), ...parsePassive(other) } : null,
  };
  cache.set(c.id, kit);
  return kit;
}
