// セーブデータ・レベル・能力値・コンテンツ解禁・実績 (称号)
import { G } from './game.js';
import { clamp, jstDateKey } from './util.js';
import { charKit } from './kits.js';
import { gearStats, sellPrice, enhanceCost, MAX_PLUS, makeGear } from './items.js';
import { MAX_LEVEL } from './data.js';

const KEY = 'zenkai-rpg-save-v1';

export const expToNext = (lv) => Math.round(30 + Math.pow(lv, 2.2) * 4);
export const monsterExp = (L) => Math.round(10 + L * L * 0.6 + L * 4);
export const monsterGold = (L) => Math.round(3 + L * 1.6);

// レベルで解禁されるもの
export const UNLOCKS = [
  { lv: 1, key: 'start', name: '冒険のはじまり', desc: '通常攻撃・スキル1・ジャンプ・二段ジャンプで隣の世界線へ・クエストボード' },
  { lv: 3, key: 'skill2', name: 'スキル2', desc: 'キャラごとの2つ目の技が使えるようになった' },
  { lv: 5, key: 'daily', name: 'デイリークエスト', desc: '毎日3つの依頼が届く (メニュー → クエスト)' },
  { lv: 8, key: 'forge', name: '鍛冶', desc: 'クエストボードで装備を強化できるようになった (魔石を使う)' },
  { lv: 10, key: 'superjump', name: 'スーパージャンプ', desc: '世界群の玄関星にある★の台から、別の世界群へ大ジャンプできる' },
  { lv: 10, key: 'skill3', name: 'スキル3', desc: 'キャラのいちばん高い能力で決まる補助技' },
  { lv: 12, key: 'party', name: 'パーティ', desc: '近くのプレイヤーを誘って一緒に戦える (経験値を分け合う)' },
  { lv: 15, key: 'boss', name: 'ワールドボス', desc: '20分ごとにどこかの世界線に大魔物が出現。倒すと豪華な報酬' },
  { lv: 15, key: 'hipotion', name: 'ハイ回復薬', desc: 'ショップでハイ回復薬が買えるようになった' },
  { lv: 20, key: 'tower', name: '試練の塔', desc: 'クエストボードから挑戦。階を上るほど報酬が良くなる' },
  { lv: 20, key: 'warp', name: 'ワープ', desc: '世界図鑑から、行ったことのある世界線へワープできる (お金がかかる)' },
  { lv: 25, key: 'ult', name: '必殺技', desc: 'キャラの専用技・奥義が使えるようになった' },
  { lv: 30, key: 'awaken', name: '覚醒', desc: 'キャラの2つ目の特性も発動するようになった' },
  { lv: 45, key: 'danjump', name: '世界団ジャンプ', desc: '世界線の果て (憶界など) の台から、別の世界団へ渡れる' },
];
export const unlockLv = (key) => UNLOCKS.find((u) => u.key === key)?.lv ?? 1;

export const ACHIEVEMENTS = [
  { key: 'visit10', title: '旅人', desc: '10の世界線を訪れる', test: (d) => d.visited.length >= 10, gold: 500 },
  { key: 'visit30', title: '渡り星', desc: '30の世界線を訪れる', test: (d) => d.visited.length >= 30, gold: 2000 },
  { key: 'visit60', title: '多元宇宙の旅人', desc: '60の世界線を訪れる', test: (d) => d.visited.length >= 60, gold: 6000 },
  { key: 'visitAll', title: '全界踏破', desc: 'すべての世界線を訪れる', test: (d) => d.visited.length >= (G.model?.worlds.size || 999), gold: 30000 },
  { key: 'kill100', title: '魔物ハンター', desc: '魔物を100体倒す', test: (d) => d.stats.kills >= 100, gold: 800 },
  { key: 'kill1000', title: '魔物キラー', desc: '魔物を1000体倒す', test: (d) => d.stats.kills >= 1000, gold: 8000 },
  { key: 'lv10', title: '一人前', desc: 'Lv10になる', test: (d) => d.lv >= 10, gold: 300 },
  { key: 'lv30', title: '熟練者', desc: 'Lv30になる', test: (d) => d.lv >= 30, gold: 3000 },
  { key: 'lv50', title: '達人', desc: 'Lv50になる', test: (d) => d.lv >= 50, gold: 10000 },
  { key: 'lv100', title: '全界の覇者', desc: 'Lv100になる', test: (d) => d.lv >= 100, gold: 100000 },
  { key: 'hop50', title: 'ぴょんぴょん', desc: '二段ジャンプで50回星を渡る', test: (d) => d.stats.hops >= 50, gold: 600 },
  { key: 'super10', title: '流れ星', desc: 'スーパージャンプを10回する', test: (d) => d.stats.superjumps >= 10, gold: 1500 },
  { key: 'boss1', title: 'ボスバスター', desc: 'ワールドボスを倒す', test: (d) => d.stats.bossKills >= 1, gold: 1500 },
  { key: 'boss10', title: '大魔物の天敵', desc: 'ワールドボスを10回倒す', test: (d) => d.stats.bossKills >= 10, gold: 10000 },
  { key: 'elite10', title: 'ヌシ狩り', desc: 'ヌシを10体倒す', test: (d) => d.stats.eliteKills >= 10, gold: 2500 },
  { key: 'tower10', title: '塔の挑戦者', desc: '試練の塔10階を突破', test: (d) => d.stats.towerBest >= 10, gold: 3000 },
  { key: 'tower30', title: '塔の覇者', desc: '試練の塔30階を突破', test: (d) => d.stats.towerBest >= 30, gold: 20000 },
  { key: 'chars10', title: '着せ替え好き', desc: '10人のキャラで遊ぶ', test: (d) => d.usedChars.length >= 10, gold: 500 },
  { key: 'chars50', title: 'みんな推し', desc: '50人のキャラで遊ぶ', test: (d) => d.usedChars.length >= 50, gold: 5000 },
  { key: 'quest20', title: '頼れる人', desc: 'クエストを20回達成', test: (d) => d.stats.quests >= 20, gold: 2000 },
  { key: 'conquer5', title: '世界線の英雄', desc: '5つの世界線のクエストをすべて達成', test: (d) => Object.values(d.quests).filter((q) => q.step >= 4).length >= 5, gold: 4000 },
];

const DEFAULT = () => ({
  v: 1, name: '', charId: '0001', lv: 1, exp: 0, gold: 120,
  equip: { weapon: null, armor: null, acc: null }, bag: [],
  items: { potion: 5, hipotion: 0, stone: 0, star: 0, gift: 0 },
  visited: [], quests: {}, daily: { date: '', list: [], bonus: false },
  stats: { kills: 0, bossKills: 0, hops: 0, superjumps: 0, deaths: 0, eliteKills: 0, towerBest: 0, quests: 0, jumps: 0 },
  ach: [], title: '', usedChars: [],
  settings: { gfx: 'auto', sound: true, bgm: 0.45, se: 0.7, ui: 100, names: true, hints: true },
  lastPlanet: 'A0', seenUnlocks: ['start'], created: Date.now(), favs: [],
});

function merge(base, o) {
  for (const k of Object.keys(base)) {
    if (o[k] === undefined) continue;
    if (base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) merge(base[k], o[k] || {});
    else base[k] = o[k];
  }
  for (const k of Object.keys(o)) if (!(k in base)) base[k] = o[k];
  return base;
}

export class SaveData {
  constructor() {
    this.data = DEFAULT();
    this.fresh = true;
    try {
      const s = localStorage.getItem(KEY);
      if (s) {
        this.data = merge(DEFAULT(), JSON.parse(s));
        this.fresh = false;
      }
    } catch (e) {
      console.warn('セーブデータを読めませんでした', e);
    }
    this._stats = null;
    this.hp = null;
    this.shield = 0;
    this.lastSave = 0;
    this.dirty = false;
  }

  persist(force = false) {
    this.dirty = true;
    const now = performance.now();
    if (!force && now - this.lastSave < 2000) return;
    this.lastSave = now;
    this.dirty = false;
    try {
      localStorage.setItem(KEY, JSON.stringify(this.data));
    } catch (e) {
      console.warn('保存できませんでした', e);
    }
  }
  tick() {
    if (this.dirty && performance.now() - this.lastSave > 2000) this.persist(true);
  }
  reset() {
    localStorage.removeItem(KEY);
    location.reload();
  }
  exportText() {
    return btoa(unescape(encodeURIComponent(JSON.stringify(this.data))));
  }
  importText(t) {
    const o = JSON.parse(decodeURIComponent(escape(atob(t.trim()))));
    if (!o || typeof o !== 'object' || !o.v) throw new Error('形式が違います');
    localStorage.setItem(KEY, JSON.stringify(merge(DEFAULT(), o)));
    location.reload();
  }

  char() {
    return G.model.charById.get(this.data.charId) || G.model.chars[0];
  }
  kit() {
    return charKit(this.char(), G.model);
  }
  setChar(id) {
    const c = G.model.charById.get(id);
    if (!c) return;
    const r = this.hp != null ? this.hp / this.stats().maxHp : 1;
    this.data.charId = id;
    if (!this.data.usedChars.includes(id)) this.data.usedChars.push(id);
    this.invalidate();
    this.hp = Math.max(1, Math.round(this.stats().maxHp * r));
    this.persist(true);
    this.checkAch();
  }

  unlocked(key) {
    return this.data.lv >= unlockLv(key);
  }
  invalidate() {
    this._stats = null;
  }

  passives() {
    const kit = this.kit();
    const list = [kit.passive];
    if (kit.passive2 && this.unlocked('awaken')) list.push(kit.passive2);
    const e = {};
    for (const p of list) {
      for (const [k, v] of Object.entries(p.e)) {
        if (typeof v === 'number') e[k] = (e[k] || 0) + v;
        else if (k === 'typeBoost') (e.typeBoosts ||= []).push(v);
        else e[k] = v;
      }
    }
    return e;
  }

  gearTotal() {
    const o = { atk: 0, def: 0, hp: 0, crit: 0, spd: 0 };
    for (const id of Object.values(this.data.equip)) {
      const it = id && this.data.bag.find((x) => x.id === id);
      if (!it) continue;
      const s = gearStats(it);
      for (const k in o) o[k] += s[k];
    }
    return o;
  }

  stats() {
    if (this._stats) return this._stats;
    const kit = this.kit();
    const b = kit.stats;
    const lv = this.data.lv;
    const g = this.gearTotal();
    const pe = this.passives();
    const gen = 1 + (pe.generic || 0);
    const m = (x) => 0.6 + x / 250;
    const s = {
      maxHp: Math.round((60 + lv * 14) * m(b.H) * gen) + g.hp,
      atkP: Math.round((10 + lv * 3) * m(b.A) * gen) + g.atk,
      atkS: Math.round((10 + lv * 3) * m(b.C) * gen) + g.atk,
      defP: Math.round((8 + lv * 2.2) * m(b.B) * gen) + g.def,
      defS: Math.round((8 + lv * 2.2) * m(b.D) * gen) + g.def,
      spd: clamp(1 + (b.S - 100) / 900 + g.spd + (pe.speed || 0), 0.85, 1.5),
      cdr: clamp((b.S - 100) / 700, -0.05, 0.15),
      crit: Math.min(0.6, 0.05 + g.crit + (pe.crit || 0)),
      pe,
    };
    s.power = Math.round(s.maxHp * 0.3 + (s.atkP + s.atkS) * 1.5 + (s.defP + s.defS) * 1.2 + s.crit * 300);
    this._stats = s;
    if (this.hp == null) this.hp = s.maxHp;
    this.hp = Math.min(this.hp, s.maxHp);
    return s;
  }

  healFull() {
    this.hp = this.stats().maxHp;
    this.shield = 0;
  }

  addExp(n, quiet = false) {
    const d = this.data;
    if (d.lv >= MAX_LEVEL) return 0;
    n = Math.round(n * (G.events?.expMul() || 1));
    d.exp += n;
    let ups = 0;
    while (d.lv < MAX_LEVEL && d.exp >= expToNext(d.lv)) {
      d.exp -= expToNext(d.lv);
      d.lv++;
      ups++;
    }
    if (d.lv >= MAX_LEVEL) d.exp = 0;
    if (!quiet) G.ui?.floatText?.(`+${n} EXP`, '#9affc8');
    if (ups) {
      this.invalidate();
      this.healFull();
      G.ui?.levelUp(d.lv);
      G.audio?.sfx('levelup');
      G.player?.refreshLabel();
      for (const u of UNLOCKS) {
        if (u.lv <= d.lv && !d.seenUnlocks.includes(u.key)) {
          d.seenUnlocks.push(u.key);
          G.ui?.unlock(u);
        }
      }
      this.checkAch();
      G.net?.sendStateSoon();
    }
    this.persist();
    return n;
  }

  addGold(n) {
    this.data.gold = Math.max(0, this.data.gold + Math.round(n));
    this.persist();
  }
  addItem(key, n = 1) {
    this.data.items[key] = (this.data.items[key] || 0) + n;
    this.persist();
  }

  addGear(it) {
    const bag = this.data.bag;
    if (bag.length >= 80) {
      // いっぱいなら一番弱い未装備品を売る
      const eq = new Set(Object.values(this.data.equip));
      const cands = bag.filter((x) => !eq.has(x.id)).sort((a, b) => a.r - b.r || a.ilv - b.ilv);
      const drop = cands[0];
      if (drop && (drop.r < it.r || drop.ilv < it.ilv)) {
        this.addGold(sellPrice(drop));
        bag.splice(bag.indexOf(drop), 1);
      } else {
        this.addGold(sellPrice(it));
        return false;
      }
    }
    bag.push(it);
    // 空いている枠には自動で装備
    if (!this.data.equip[it.slot]) this.equip(it.id);
    this.persist();
    return true;
  }
  equipped(slot) {
    const id = this.data.equip[slot];
    return id ? this.data.bag.find((x) => x.id === id) : null;
  }
  equip(id) {
    const it = this.data.bag.find((x) => x.id === id);
    if (!it) return;
    this.data.equip[it.slot] = id;
    this.invalidate();
    this.persist();
  }
  unequip(slot) {
    this.data.equip[slot] = null;
    this.invalidate();
    this.persist();
  }
  sell(id) {
    const i = this.data.bag.findIndex((x) => x.id === id);
    if (i < 0) return 0;
    const it = this.data.bag[i];
    if (Object.values(this.data.equip).includes(id)) return 0;
    const g = sellPrice(it);
    this.data.bag.splice(i, 1);
    this.addGold(g);
    return g;
  }
  enhance(id) {
    const it = this.data.bag.find((x) => x.id === id);
    if (!it || it.plus >= MAX_PLUS) return { ok: false, msg: 'これ以上強化できません' };
    const c = enhanceCost(it);
    if (this.data.gold < c.gold) return { ok: false, msg: 'お金が足りません' };
    if ((this.data.items.stone || 0) < c.stone) return { ok: false, msg: '魔石が足りません' };
    this.data.gold -= c.gold;
    this.data.items.stone -= c.stone;
    const success = Math.random() * 100 < c.rate;
    if (success) it.plus++;
    this.invalidate();
    this.persist(true);
    return { ok: true, success, msg: success ? `強化成功！ +${it.plus}` : '強化失敗…（素材は消費されました）' };
  }

  visit(id) {
    if (this.data.visited.includes(id)) return false;
    this.data.visited.push(id);
    this.persist();
    this.checkAch();
    return true;
  }

  checkAch() {
    const d = this.data;
    for (const a of ACHIEVEMENTS) {
      if (d.ach.includes(a.key)) continue;
      if (!a.test(d)) continue;
      d.ach.push(a.key);
      this.addGold(a.gold);
      G.ui?.achievement(a);
      if (!d.title) d.title = a.key;
    }
    this.persist();
  }
  titleName() {
    return ACHIEVEMENTS.find((a) => a.key === this.data.title)?.title || '';
  }

  giftBox(kind) {
    const lv = this.data.lv;
    if (kind === 'gearSR') return makeGear(lv, 2);
    if (kind === 'gearSSR') return makeGear(lv, 3);
    return null;
  }

  dailyKey() {
    return jstDateKey();
  }
}
