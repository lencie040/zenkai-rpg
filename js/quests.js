// クエスト: 世界線ごとの依頼 (クエストボード) とデイリークエスト
import { G } from './game.js';
import { seeded, hashStr, jstDateKey, pick } from './util.js';
import { expToNext } from './save.js';
import { planetSpecies, eliteName } from './monsters.js';
import { makeGear } from './items.js';

const MAX_ACTIVE = 6;
const DROP_SUFFIX = ['かけら', 'しずく', '羽根', 'コア', '胞子', 'ウロコ'];

const DAILY_POOL = [
  { key: 'kill', desc: '魔物を30体倒す', need: 30 },
  { key: 'hop', desc: '二段ジャンプで星を5回渡る', need: 5 },
  { key: 'visit', desc: '3つの世界線を訪れる', need: 3 },
  { key: 'elite', desc: 'ヌシを1体倒す', need: 1 },
  { key: 'skill', desc: 'スキルを40回使う', need: 40 },
  { key: 'jump', desc: 'ジャンプを50回する', need: 50 },
  { key: 'quest', desc: 'クエストを2回達成する', need: 2 },
  { key: 'superjump', desc: 'スーパージャンプを1回する', need: 1, lv: 10 },
  { key: 'boss', desc: 'ワールドボスを倒す', need: 1, lv: 15 },
  { key: 'tower', desc: '試練の塔で1階以上突破する', need: 1, lv: 20 },
  { key: 'typekill', desc: '', need: 12 },
];

export class Quests {
  constructor() {
    this.visitedToday = new Set();
  }

  // ---------- 世界線のクエスト ----------
  qstate(pid) {
    const q = G.save.data.quests;
    return (q[pid] ||= { step: 0, prog: 0, active: false, reps: 0 });
  }

  def(p, step = this.qstate(p.id).step) {
    const sp = planetSpecies(p)[0];
    const rec = p.w.rec;
    if (step === 0) return { kind: 'kill', title: '魔物退治', desc: `${p.w.name}の魔物を5体倒そう`, need: 5, rk: 0.5, gk: 1 };
    if (step === 1) {
      const item = `${sp.name}の${DROP_SUFFIX[hashStr(p.id) % DROP_SUFFIX.length]}`;
      return { kind: 'collect', title: '素材集め', desc: `${sp.name}を倒して「${item}」を4個集めよう`, need: 4, item, sp: sp.name, rk: 0.55, gk: 1 };
    }
    if (step === 2) {
      const to = this.neighborOf(p);
      return { kind: 'visit', title: 'お届けもの', desc: `「${to.w.name}」(${to.w.id}) へ手紙を届けよう`, need: 1, target: to.id, rk: 0.4, gk: 0.8 };
    }
    if (step === 3) return { kind: 'elite', title: 'ヌシ討伐', desc: `ヌシ「${eliteName(p)}」を倒そう (★マークの強い魔物)`, need: 1, rk: 1, gk: 2.5, gear: true };
    return { kind: 'kill', title: '討伐依頼 (くり返し)', desc: `${p.w.name}の魔物を8体倒そう`, need: 8, rk: 0.3, gk: 0.6, repeat: true };
  }

  neighborOf(p) {
    const ids = p.links.length ? p.links : p.pads.map((x) => x.to);
    const id = ids[hashStr('nb:' + p.id) % Math.max(1, ids.length)] || p.id;
    return G.uni.planets.get(id) || p;
  }

  rewardOf(p, d) {
    const rec = p.w.rec;
    return { exp: Math.round(expToNext(rec) * d.rk), gold: Math.round((30 + rec * 10) * d.gk) };
  }

  activeList() {
    const out = [];
    for (const [pid, st] of Object.entries(G.save.data.quests)) {
      if (!st.active) continue;
      const p = G.uni.planets.get(pid);
      if (!p) continue;
      out.push({ p, st, d: this.def(p, st.step) });
    }
    return out;
  }

  accept(p) {
    const st = this.qstate(p.id);
    if (st.active) return;
    if (this.activeList().length >= MAX_ACTIVE) {
      G.ui.toast(`同時に受けられるクエストは${MAX_ACTIVE}つまでです`, 'dim');
      return;
    }
    st.active = true;
    st.prog = 0;
    G.save.persist(true);
    const d = this.def(p);
    G.ui.toast(`クエスト受注: ${d.title}`, 'quest');
    G.audio?.sfx('ui');
    G.ui.refreshTracker();
  }

  abandon(pid) {
    const st = this.qstate(pid);
    st.active = false;
    st.prog = 0;
    G.save.persist(true);
    G.ui.refreshTracker();
  }

  complete(p, st, d) {
    const r = this.rewardOf(p, d);
    st.active = false;
    st.prog = 0;
    if (d.repeat) st.reps++;
    else st.step++;
    G.save.addExp(r.exp);
    G.save.addGold(r.gold);
    let extra = '';
    if (d.gear) {
      const g = makeGear(p.w.rec + 2, 2 + (Math.random() < 0.2 ? 1 : 0));
      G.save.addGear(g);
      extra = `・${g.name}`;
    }
    G.save.addItem('stone', 2);
    G.save.data.stats.quests++;
    G.ui.banner('クエスト達成！', `${d.title}　EXP+${r.exp}　${r.gold}G　魔石×2${extra}`);
    G.audio?.sfx('quest');
    if (st.step === 4 && !d.repeat) G.ui.toast(`${p.w.name}のクエストをすべて達成！ (世界図鑑に★)`, 'quest');
    this.trackDaily('quest', 1);
    G.save.checkAch();
    G.save.persist(true);
  }

  // ---------- 記録 ----------
  track(kind, data = {}) {
    const s = G.save.data.stats;
    if (kind === 'jump') s.jumps++;
    if (kind === 'hop') s.hops++;
    if (kind === 'superjump') s.superjumps++;
    // 世界線のクエスト
    for (const { p, st, d } of this.activeList()) {
      let inc = 0;
      if (kind === 'kill' && data.pid === p.id) {
        if (d.kind === 'kill') inc = 1;
        if (d.kind === 'elite' && data.elite) inc = 1;
        if (d.kind === 'collect' && Math.random() < 0.65) {
          inc = 1;
          G.ui.loot(`📦 ${d.item}`);
        }
      }
      if (kind === 'arrive' && d.kind === 'visit' && data.pid === d.target) inc = 1;
      if (!inc) continue;
      st.prog = Math.min(d.need, st.prog + inc);
      if (st.prog >= d.need) this.complete(p, st, d);
    }
    // デイリー
    if (kind === 'kill') {
      this.trackDaily('kill', 1);
      if (data.elite) this.trackDaily('elite', 1);
      if (data.boss) this.trackDaily('boss', 1);
      this.trackDaily('typekill', 1, data.type);
    }
    if (kind === 'arrive' && !this.visitedToday.has(data.pid)) {
      this.visitedToday.add(data.pid);
      this.trackDaily('visit', 1);
    }
    if (['hop', 'superjump', 'skill', 'potion', 'jump', 'tower'].includes(kind)) this.trackDaily(kind, 1);
    G.save.persist();
    G.ui?.refreshTracker();
  }

  // ---------- デイリー ----------
  ensureDaily() {
    const save = G.save;
    if (!save.unlocked('daily')) return null;
    const key = jstDateKey();
    const d = save.data.daily;
    if (d.date !== key) {
      const rng = seeded(hashStr('daily:' + key + ':' + save.data.name));
      const pool = DAILY_POOL.filter((x) => !x.lv || save.data.lv >= x.lv);
      const list = [];
      while (list.length < 3 && pool.length) {
        const i = Math.floor(rng() * pool.length);
        const x = pool.splice(i, 1)[0];
        const e = { key: x.key, desc: x.desc, need: x.need, prog: 0, done: false };
        if (x.key === 'typekill') {
          const t = rng.pick(['水', '炎', '草', '電', '飛', '岩', '地', '虫', '霊', '闇', '超', '氷']);
          e.type = t;
          e.desc = `${t}タイプの魔物を12体倒す`;
        }
        list.push(e);
      }
      save.data.daily = { date: key, list, bonus: false };
      this.visitedToday.clear();
      save.persist(true);
    }
    return save.data.daily;
  }

  trackDaily(key, n, type = null) {
    const d = this.ensureDaily();
    if (!d) return;
    for (const e of d.list) {
      if (e.done || e.key !== key) continue;
      if (key === 'typekill' && e.type !== type) continue;
      e.prog = Math.min(e.need, e.prog + n);
      if (e.prog >= e.need) {
        e.done = true;
        const lv = G.save.data.lv;
        const gold = 100 + lv * 25;
        G.save.addGold(gold);
        G.save.addItem('stone', 3);
        G.save.addExp(expToNext(lv) * 0.15);
        G.ui.banner('デイリー達成！', `${e.desc}　${gold}G　魔石×3`);
        G.audio?.sfx('quest');
      }
    }
    if (!d.bonus && d.list.length && d.list.every((e) => e.done)) {
      d.bonus = true;
      G.save.addItem('star', 10);
      G.save.addItem('potion', 5);
      G.ui.banner('デイリー全達成ボーナス！', '⭐ 星のかけら×10・🧪 回復薬×5');
    }
  }
}
