// 画面: HUD・お知らせ・メニュー・キャラ選択・世界図鑑・クエストボード・会話
import { G } from './game.js';
import { $, $$, h, esc, fmt, typeColor, solidColor, isTouch, mmss, clamp } from './util.js';
import { charKit, SHAPES, SLOT_UNLOCK } from './kits.js';
import { charImageURL, kanjiDataURL } from './sprites.js';
import { expToNext, UNLOCKS, ACHIEVEMENTS, unlockLv } from './save.js';
import { RARITY, SLOTS, gearLabel, statLine, gearPower, sellPrice, enhanceCost, CONSUMABLES, MATERIALS, STAR_SHOP, MAX_PLUS } from './items.js';
import { MAX_LEVEL, worldLabel, SOURCE, DAN_ROUTES } from './data.js';

const RANKS = ['E', 'D', 'C', 'B', 'A', 'S', 'SS', 'SSS', 'Z', 'ZZ', 'ZZZ'];
const rankLabel = (r) => RANKS[r - 1] ?? '—';
const typeChip = (t) => `<span class="tchip" style="background:${typeColor(t)}">${esc(t)}</span>`;
const portrait = (c, cls = 'pt') => `<img class="${cls}" src="${esc(c.img || kanjiDataURL(c, 128))}" alt="" loading="lazy" onerror="this.onerror=null;this.src='${kanjiDataURL(c, 128)}'">`;

export class UI {
  constructor() {
    this.ov = $('#overlay');
    this.panel = null;
    this.hudT = 0;
    this.chatOpen = false;
    this.tab = 'status';
    this.charFilter = { q: '', dan: '', type: '', sort: 'id', img: false, page: 1 };
    this.hintsShown = new Set(JSON.parse(localStorage.getItem('zk-hints') || '[]'));
    this.bindHud();
  }

  // ---------- 小さなお知らせ ----------
  toast(msg, kind = '') {
    const box = $('#toasts');
    const el = h('div', { class: 'toast ' + kind }, msg);
    box.append(el);
    while (box.children.length > 4) box.firstChild.remove();
    setTimeout(() => el.classList.add('out'), 2600);
    setTimeout(() => el.remove(), 3200);
  }
  floatText() {}
  announce(msg, color = '#ffffff') {
    const el = $('#announce');
    el.textContent = msg;
    el.style.color = color;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    this.chatLine('お知らせ', msg, 'sys');
    G.audio?.sfx('warn');
  }
  banner(title, sub = '') {
    const el = $('#banner');
    el.innerHTML = `<b>${esc(title)}</b><small>${esc(sub)}</small>`;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
  }
  levelUp(lv) {
    this.banner(`レベルアップ！ Lv${lv}`, lv >= MAX_LEVEL ? '最大レベルに到達！' : 'HPが全回復した');
    G.fx.burst(G.player.pos.clone().addScaledVector(G.player.up, 1.5), '#ffe066', 60, 9, 1);
    this.buildSkills();
  }
  unlock(u) {
    setTimeout(() => {
      const el = h('div', { class: 'unlock' }, h('small', {}, '新コンテンツ解禁'), h('b', {}, u.name), h('p', {}, u.desc));
      $('#unlocks').append(el);
      setTimeout(() => el.classList.add('out'), 6500);
      setTimeout(() => el.remove(), 7200);
      G.audio?.sfx('rare');
      this.buildSkills();
    }, 900);
  }
  achievement(a) {
    this.toast(`🏆 実績「${a.title}」達成！ ${fmt(a.gold)}G`, 'quest');
  }
  loot(text, color = '#ffffff', sold = false) {
    const box = $('#loot');
    const el = h('div', { class: 'lootline', style: { color } }, text + (sold ? ' (持ち物がいっぱいなので売却)' : ''));
    box.append(el);
    while (box.children.length > 6) box.firstChild.remove();
    setTimeout(() => el.classList.add('out'), 3000);
    setTimeout(() => el.remove(), 3600);
  }
  cutin(c, sk) {
    const el = $('#cutin');
    el.innerHTML = `${portrait(c, 'cut-img')}<div><small>${esc(c.name)}</small><b>${esc(sk.name)}</b></div>`;
    el.style.setProperty('--c', sk.color);
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
  }
  hurtFlash() {
    const el = $('#hurt');
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
  }
  hint(key, text) {
    if (!G.save.data.settings.hints || this.hintsShown.has(key)) return;
    this.hintsShown.add(key);
    localStorage.setItem('zk-hints', JSON.stringify([...this.hintsShown]));
    const el = $('#hint');
    el.innerHTML = `💡 ${esc(text)}`;
    el.classList.add('show');
    clearTimeout(this.hintTimer);
    this.hintTimer = setTimeout(() => el.classList.remove('show'), 6500);
  }
  death(on) {
    $('#death').classList.toggle('show', on);
  }
  deathCount(n) {
    $('#death').innerHTML = `<b>戦闘不能…</b><small>${n}秒後に広場で復活します</small>`;
  }
  flash(on) {
    $('#flash').classList.toggle('show', on);
  }

  // ---------- チャット ----------
  chatLine(name, text, kind = 'all') {
    const log = $('#chat-log');
    const el = h('div', { class: 'cl ' + kind }, h('b', {}, name), ' ', text);
    log.append(el);
    while (log.children.length > 40) log.firstChild.remove();
    log.scrollTop = log.scrollHeight;
    el.dataset.t = Date.now();
    log.classList.add('fresh');
    clearTimeout(this.chatFade);
    this.chatFade = setTimeout(() => log.classList.remove('fresh'), 8000);
  }
  openChat() {
    const inp = $('#chat-in');
    inp.hidden = false;
    inp.focus();
    this.chatOpen = true;
    G.input.typing = true;
    $('#chat-log').classList.add('fresh', 'open');
  }
  closeChat() {
    const inp = $('#chat-in');
    inp.hidden = true;
    inp.blur();
    this.chatOpen = false;
    G.input.typing = false;
    $('#chat-log').classList.remove('open');
  }

  // ---------- HUD ----------
  bindHud() {
    $('#b-menu').onclick = () => this.toggleMenu();
    $('#b-map').onclick = () => this.openMap();
    $('#b-chars').onclick = () => this.openCharSelect();
    $('#b-chat').onclick = () => (this.chatOpen ? this.closeChat() : this.openChat());
    const inp = $('#chat-in');
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        const t = inp.value;
        inp.value = '';
        if (t.startsWith('/p ')) G.net.chat(t.slice(3), 'party');
        else G.net.chat(t);
        this.closeChat();
      } else if (e.key === 'Escape') this.closeChat();
    });
    $('#me').onclick = () => this.openMenu('status');
    $('#tracker').onclick = () => this.openMenu('quest');
    document.body.classList.toggle('touch', isTouch());
  }

  toggleHud() {
    document.body.classList.toggle('nohud');
  }

  buildSkills() {
    const kit = G.save.kit();
    const keys = ['J', '1', '2', '3', '4'];
    for (let i = 0; i < 5; i++) {
      const el = $(`[data-skill="${i}"]`);
      if (!el) continue;
      const sk = kit.skills[i];
      const open = G.save.data.lv >= SLOT_UNLOCK[i];
      el.style.setProperty('--c', sk.color);
      el.classList.toggle('locked', !open);
      el.innerHTML = `<span class="ic">${sk.icon}</span><span class="nm">${esc(i === 0 ? '攻撃' : sk.name)}</span><kbd>${keys[i]}</kbd><i class="cd"></i>${open ? '' : `<span class="lock">🔒Lv${SLOT_UNLOCK[i]}</span>`}`;
      el.title = `${sk.name} (${sk.type}・${SHAPES[sk.shape]?.desc || sk.desc})`;
    }
    const c = G.save.char();
    $('#me-img').src = c.img || kanjiDataURL(c, 96);
    $('#me-img').onerror = () => { $('#me-img').src = kanjiDataURL(c, 96); };
  }

  refreshTracker() {
    const el = $('#tracker');
    if (!el || !G.quests) return;
    const act = G.quests.activeList().slice(0, 3);
    const d = G.quests.ensureDaily();
    let html = '';
    for (const { p, st, d: q } of act) html += `<div class="tq"><b>${esc(q.title)}</b><small>${esc(p.w.name)}</small><span>${esc(q.desc)}</span><em>${st.prog}/${q.need}</em></div>`;
    if (d) {
      const left = d.list.filter((x) => !x.done);
      if (left.length) html += `<div class="tq daily"><b>デイリー</b><span>${left.map((x) => `${esc(x.desc)} ${x.prog}/${x.need}`).join('<br>')}</span></div>`;
    }
    if (!act.length && G.save.data.lv <= 4) html += `<div class="tq"><b>はじめに</b><span>広場の「！」のクエストボードで依頼を受けよう (Fキー / 話すボタン)</span></div>`;
    el.innerHTML = html;
  }

  refreshParty() {
    const el = $('#party-hud');
    const net = G.net;
    if (!net?.party.leader) {
      el.innerHTML = '';
      return;
    }
    el.innerHTML = net.party.members.filter((u) => u !== G.uid).map((u) => {
      const rp = net.peers.get(u);
      if (!rp) return '';
      return `<div class="pm"><b>${esc(rp.name)}</b> Lv${rp.lv}<div class="bar"><i style="width:${clamp((rp.hp / rp.mh) * 100, 0, 100)}%"></i></div></div>`;
    }).join('');
  }

  update(dt) {
    this.hudT -= dt;
    const s = G.save;
    const st = s.stats();
    const pl = G.player;
    // HP は毎フレーム
    const hp = Math.max(0, s.hp);
    $('#hp-fill').style.width = `${(hp / st.maxHp) * 100}%`;
    $('#shield-fill').style.width = `${Math.min(100, (s.shield / st.maxHp) * 100)}%`;
    $('#hp-text').textContent = `${Math.ceil(hp)} / ${st.maxHp}`;
    // クールダウン
    const cb = G.combat;
    for (let i = 0; i < 5; i++) {
      const el = $(`[data-skill="${i}"] .cd`);
      if (!el) continue;
      const k = cb.cds[i] > 0 ? cb.cds[i] / cb.cdMax[i] : 0;
      el.style.height = `${k * 100}%`;
      el.textContent = cb.cds[i] > 1 ? Math.ceil(cb.cds[i]) : '';
    }
    $('#btn-potion').classList.toggle('cool', cb.potionCd > 0);
    // ターゲット
    const t = cb.target;
    const tf = $('#target');
    if (t && !t.dead) {
      tf.hidden = false;
      $('#tg-name').textContent = `${t.boss ? '👑 ' : t.elite ? '★ ' : ''}${t.name}`;
      $('#tg-sub').innerHTML = `Lv${t.lv} ${typeChip(t.type)}`;
      $('#tg-fill').style.width = `${(t.hp / t.maxHp) * 100}%`;
      tf.classList.toggle('danger', t.lv >= s.data.lv + 6);
    } else tf.hidden = true;
    // 話す・ジャンプ台のボタン
    const act = G.game.contextAction();
    const ab = $('#btn-act');
    if (act) {
      ab.hidden = false;
      ab.innerHTML = `${act.icon} ${esc(act.label)}<kbd>F</kbd>`;
      ab.classList.toggle('locked', !!act.locked);
    } else ab.hidden = true;
    if (this.hudT > 0) return;
    this.hudT = 0.25;
    // 遅くてよいもの
    const d = s.data;
    $('#me-name').innerHTML = `<b>${esc(d.name)}</b> <span>Lv${d.lv}</span> <small>${esc(s.char().name)}</small>`;
    const need = expToNext(d.lv);
    $('#exp-fill').style.width = `${d.lv >= MAX_LEVEL ? 100 : (d.exp / need) * 100}%`;
    $('#exp-text').textContent = d.lv >= MAX_LEVEL ? 'MAX' : `EXP ${fmt(d.exp)} / ${fmt(need)}`;
    $('#potion-n').textContent = `${d.items.potion}${d.items.hipotion ? '+' + d.items.hipotion : ''}`;
    const buffs = [];
    if (cb.buff.atk > 0) buffs.push(`🔥${Math.ceil(cb.buff.atk)}`);
    if (cb.buff.haste > 0) buffs.push(`👟${Math.ceil(cb.buff.haste)}`);
    if (s.shield > 0) buffs.push(`🛡${Math.ceil(cb.buff.shield)}`);
    if (cb.buff.open > 0) buffs.push(`✨${Math.ceil(cb.buff.open)}`);
    const em = G.events.expMul();
    if (em > 1) buffs.push(`EXP×${em.toFixed(1)}`);
    $('#buffs').textContent = buffs.join(' ');
    // 現在地
    const p = pl.planet;
    if (p) {
      $('#where-name').textContent = p.special ? p.w.name : `${p.w.name}`;
      const dan = G.model.danById.get(p.dan);
      $('#where-sub').textContent = p.special ? `魔物Lv${p.w.rec}` : `${p.w.id}・世界群${p.letter}・世界団${p.dan}(${dan?.yomi || ''})・推奨Lv${p.w.rec}`;
      $('#where').classList.toggle('danger', !p.special && p.w.rec >= d.lv + 8);
    }
    // オンライン
    const net = G.net;
    const n = net.peerCount();
    $('#net-st').textContent = net.status === 'online' ? `🟢 オンライン ${n + 1}人 (世界団${G.danId})` : net.status === 'connecting' ? '🟡 接続中…' : '⚪ ひとりで冒険中';
    // イベント
    const b = G.events.bossInfo();
    const now = Date.now();
    let ev = '';
    if (b.active && now >= b.start) ev = `👑 ${b.name} @${b.p.w.name} あと${mmss((b.end - now) / 1000)}`;
    else ev = `👑 次のボスまで ${mmss((b.next - now) / 1000)}`;
    if (G.events.meteorActive()) ev += '　🌠流星群';
    const sea = G.events.season();
    if (sea) ev += `　${sea.icon}${sea.name}`;
    $('#ev-ticker').textContent = ev;
    this.refreshTracker();
    this.refreshParty();
  }

  // ---------- 画面の上に出すパネル ----------
  overlayOpen() {
    return !!this.panel;
  }
  open(html, cls = '') {
    this.close();
    const el = h('div', { class: 'panel ' + cls, html });
    const x = h('button', { class: 'x', title: '閉じる (Esc)', onclick: () => this.close() }, '✕');
    el.prepend(x);
    this.ov.append(el);
    this.ov.classList.add('show');
    this.panel = el;
    G.paused = true;
    G.audio?.sfx('ui');
    return el;
  }
  close() {
    if (!this.panel) return;
    this.panel.remove();
    this.panel = null;
    this.ov.classList.remove('show');
    G.paused = false;
    if (this.onClose) {
      const f = this.onClose;
      this.onClose = null;
      f();
    }
  }
  escape() {
    if (this.chatOpen) return this.closeChat();
    if (this.panel && !this.panel.classList.contains('locked')) return this.close();
    if (!this.panel && G.player) this.openMenu();
  }
  toggleMenu() {
    if (this.panel) this.close();
    else this.openMenu();
  }

  // ---------- タイトル ----------
  showTitle(onStart) {
    const d = G.save.data;
    const el = this.open(`
      <div class="title">
        <h1><span>全界</span>ZENKAI RPG</h1>
        <p class="sub">オリキャラ多元宇宙を、星から星へ跳びまわる3DオンラインRPG</p>
        <label>プレイヤー名 <input id="t-name" maxlength="12" value="${esc(d.name)}" placeholder="なまえ"></label>
        <button id="t-start" class="big">${G.save.fresh ? '冒険をはじめる' : 'つづきから'}</button>
        <p class="tiny">世界線${G.model.worlds.size}・キャラ${G.model.chars.length}人${G.dataLive ? '（最新データ）' : ''}　/　データ: <a href="${SOURCE}" target="_blank" rel="noopener">オリキャラ多元宇宙</a></p>
        <p class="tiny">オンライン: P2P (WebRTC) で同じ世界団にいる人とつながります</p>
      </div>`, 'title-panel locked');
    el.querySelector('.x').remove();
    const start = () => {
      const name = $('#t-name').value.trim().slice(0, 12) || `旅人${Math.floor(Math.random() * 900 + 100)}`;
      d.name = name;
      G.save.persist(true);
      G.audio.init();
      this.close();
      onStart();
    };
    $('#t-start').onclick = start;
    $('#t-name').addEventListener('keydown', (e) => { if (e.key === 'Enter') start(); });
  }

  // ---------- キャラ選択 ----------
  openCharSelect(first = false, onPick = null) {
    const f = this.charFilter;
    const types = [...new Set(G.model.chars.flatMap((c) => c.types))];
    const el = this.open(`
      <h2>${first ? '遊ぶキャラを選ぼう' : 'キャラ変更'}</h2>
      <p class="tiny">全${G.model.chars.length}人から自由に選べます。キャラによってスキル・特性・能力が変わります。レベルと装備は共通です。</p>
      <div class="cs-filter">
        <input id="cs-q" placeholder="名前・読み・世界線で検索" value="${esc(f.q)}">
        <select id="cs-dan"><option value="">世界団: すべて</option>${G.model.dans.map((d) => `<option value="${esc(d.id)}" ${f.dan === d.id ? 'selected' : ''}>${esc(d.id)} (${esc(d.yomi)})</option>`).join('')}</select>
        <select id="cs-type"><option value="">タイプ: すべて</option>${types.map((t) => `<option ${f.type === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
        <select id="cs-sort"><option value="id">番号順</option><option value="rank">ランク順</option><option value="name">名前順</option><option value="fav">お気に入り</option></select>
        <label class="chk"><input type="checkbox" id="cs-img" ${f.img ? 'checked' : ''}> 立ち絵あり</label>
        <button id="cs-rand">🎲 おまかせ</button>
      </div>
      <div class="cs-wrap"><div class="cs-grid" id="cs-grid"></div><div class="cs-detail" id="cs-detail"></div></div>`, 'wide charsel' + (first ? ' locked' : ''));
    if (first) el.querySelector('.x').remove();
    $('#cs-sort').value = f.sort;
    const render = () => this.renderCharGrid(onPick);
    $('#cs-q').oninput = (e) => { f.q = e.target.value; f.page = 1; render(); };
    $('#cs-dan').onchange = (e) => { f.dan = e.target.value; f.page = 1; render(); };
    $('#cs-type').onchange = (e) => { f.type = e.target.value; f.page = 1; render(); };
    $('#cs-sort').onchange = (e) => { f.sort = e.target.value; f.page = 1; render(); };
    $('#cs-img').onchange = (e) => { f.img = e.target.checked; f.page = 1; render(); };
    $('#cs-rand').onclick = () => {
      const list = this.filteredChars();
      const c = list[Math.floor(Math.random() * list.length)];
      if (c) this.showCharDetail(c, onPick);
    };
    render();
    this.showCharDetail(G.save.char(), onPick, true);
  }

  filteredChars() {
    const f = this.charFilter;
    const q = f.q.trim();
    let list = G.model.chars.filter((c) => {
      if (f.dan && c.dan !== f.dan) return false;
      if (f.type && !c.types.includes(f.type)) return false;
      if (f.img && !c.img) return false;
      if (f.sort === 'fav' && !G.save.data.favs.includes(c.id)) return false;
      if (q) {
        const w = G.model.worlds.get(c.hani);
        const hay = `${c.name} ${c.yomi} ${c.id} ${c.hani} ${w?.name || ''} ${c.zoku} ${c.seiryoku} ${c.kanji}`;
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    if (f.sort === 'rank') list = list.sort((a, b) => b.rank - a.rank || a.id.localeCompare(b.id));
    else if (f.sort === 'name') list = list.sort((a, b) => (a.yomi || a.name).localeCompare(b.yomi || b.name, 'ja'));
    return list;
  }

  renderCharGrid(onPick) {
    const f = this.charFilter;
    const list = this.filteredChars();
    const grid = $('#cs-grid');
    if (!grid) return;
    const n = f.page * 60;
    grid.innerHTML = '';
    for (const c of list.slice(0, n)) {
      const card = h('button', { class: 'cc' + (c.id === G.save.data.charId ? ' cur' : ''), title: c.name, html: `${portrait(c)}<b>${esc(c.name)}</b><small>${esc(c.hani)} ${c.types.map(typeChip).join('')}</small>` });
      card.onclick = () => this.showCharDetail(c, onPick);
      grid.append(card);
    }
    if (list.length > n) {
      const more = h('button', { class: 'more' }, `もっと見る (残り${list.length - n}人)`);
      more.onclick = () => { f.page++; this.renderCharGrid(onPick); };
      grid.append(more);
    }
    if (!list.length) grid.append(h('p', { class: 'tiny' }, '見つかりませんでした'));
  }

  statHex(st) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 220;
    const ctx = cv.getContext('2d');
    const keys = ['H', 'A', 'B', 'S', 'D', 'C'];
    const names = { H: 'HP', A: '攻撃', B: '防御', C: '特攻', D: '特防', S: '素早さ' };
    const P = (i, r) => [110 + Math.sin((i / 6) * Math.PI * 2) * r, 110 - Math.cos((i / 6) * Math.PI * 2) * r];
    ctx.strokeStyle = 'rgba(255,255,255,.2)';
    for (const r of [30, 60, 90]) {
      ctx.beginPath();
      keys.forEach((_, i) => ctx[i ? 'lineTo' : 'moveTo'](...P(i, r)));
      ctx.closePath();
      ctx.stroke();
    }
    ctx.beginPath();
    keys.forEach((k, i) => ctx[i ? 'lineTo' : 'moveTo'](...P(i, Math.min(90, (st[k] / 180) * 90))));
    ctx.closePath();
    ctx.fillStyle = 'rgba(122,200,255,.45)';
    ctx.fill();
    ctx.strokeStyle = '#8fd0ff';
    ctx.stroke();
    ctx.fillStyle = '#e8f0ff';
    ctx.font = '600 13px sans-serif';
    ctx.textAlign = 'center';
    keys.forEach((k, i) => {
      const [x, y] = P(i, 104);
      ctx.fillText(names[k], x, y + 4);
    });
    return cv.toDataURL();
  }

  showCharDetail(c, onPick, noScroll = false) {
    const box = $('#cs-detail');
    if (!box) return;
    const kit = charKit(c, G.model);
    const w = G.model.worlds.get(c.hani);
    const fav = G.save.data.favs.includes(c.id);
    const lv = G.save.data.lv;
    box.innerHTML = `
      <div class="cd-head">${portrait(c, 'cd-img')}<div>
        <h3>${esc(c.name)} <button class="fav ${fav ? 'on' : ''}" id="cd-fav">${fav ? '★' : '☆'}</button></h3>
        <small>${esc(c.yomi)}・No.${esc(c.id)}・ランク${rankLabel(c.rank)}</small>
        <div>${c.types.map(typeChip).join('')}</div>
        <small>${esc(w ? worldLabel(w) : c.hani)}・世界団${esc(c.dan)}</small>
        ${c.zoku ? `<small>族: ${esc(c.zoku)}</small>` : ''}${c.seiryoku ? `<small>勢力: ${esc(c.seiryoku)}</small>` : ''}${c.birthday ? `<small>誕生日: ${esc(c.birthday)}</small>` : ''}
      </div></div>
      <button class="big" id="cd-pick">${c.id === G.save.data.charId ? '選択中' : 'このキャラで遊ぶ'}</button>
      <div class="cd-body">
        <img class="hex" src="${this.statHex(kit.stats)}" alt="">
        <h4>スキル</h4>
        <ul class="sklist">${kit.skills.map((s, i) => `<li class="${lv >= SLOT_UNLOCK[i] ? '' : 'lk'}" style="--c:${s.color}"><span>${s.icon}</span><div><b>${esc(s.name)}</b> ${typeChip(s.type)} ${s.sig ? '<em>専用技</em>' : ''}<small>${['通常攻撃', 'スキル1', 'スキル2', 'スキル3', '必殺技'][i]}・${esc(s.desc || SHAPES[s.shape]?.desc)}${lv >= SLOT_UNLOCK[i] ? '' : `・Lv${SLOT_UNLOCK[i]}で解禁`}</small></div></li>`).join('')}</ul>
        <h4>特性「${esc(kit.passive.name)}」</h4>
        <p class="ab">${esc(kit.passive.text || 'なし')}</p>
        <p class="eff">ゲーム内の効果: ${kit.passive.notes.map(esc).join('・')}</p>
        ${kit.passive2 ? `<h4>覚醒特性「${esc(kit.passive2.name)}」<small>(Lv${unlockLv('awaken')}で発動)</small></h4><p class="ab">${esc(kit.passive2.text)}</p><p class="eff">効果: ${kit.passive2.notes.map(esc).join('・')}</p>` : ''}
        ${(c.abilities || []).length > 2 ? `<details><summary>その他の特性</summary>${c.abilities.slice(2).map((a) => `<p class="ab">${esc(a)}</p>`).join('')}</details>` : ''}
      </div>`;
    $('#cd-pick').onclick = () => {
      if (G.combat?.inCombat() && G.player?.planet) return this.toast('戦闘中はキャラを変えられません', 'dim');
      G.game.setChar(c.id);
      this.close();
      onPick?.();
    };
    $('#cd-fav').onclick = () => {
      const favs = G.save.data.favs;
      const i = favs.indexOf(c.id);
      if (i >= 0) favs.splice(i, 1);
      else favs.push(c.id);
      G.save.persist(true);
      this.showCharDetail(c, onPick);
    };
    box.scrollTop = 0;
    if (innerWidth < 760 && !noScroll) box.scrollIntoView({ behavior: 'smooth' });
  }

  // ---------- メニュー ----------
  openMenu(tab = this.tab) {
    this.tab = tab;
    const tabs = [['status', '👤 ステータス'], ['equip', '🗡️ 装備'], ['items', '🎒 持ち物'], ['quest', '📜 クエスト'], ['dex', '🌍 世界図鑑'], ['ach', '🏆 実績'], ['party', '👥 オンライン'], ['events', '📅 イベント'], ['unlocks', '🔓 解禁'], ['settings', '⚙️ 設定'], ['help', '❓ 遊び方']];
    const el = this.open(`<div class="tabs">${tabs.map(([k, n]) => `<button data-tab="${k}" class="${k === tab ? 'on' : ''}">${n}</button>`).join('')}</div><div class="tabbody" id="tabbody"></div>`, 'wide menu');
    $$('.tabs button', el).forEach((b) => (b.onclick = () => this.openMenu(b.dataset.tab)));
    this.renderTab(tab);
  }

  renderTab(tab) {
    const box = $('#tabbody');
    const s = G.save;
    const d = s.data;
    const st = s.stats();
    if (tab === 'status') {
      const c = s.char();
      const kit = s.kit();
      box.innerHTML = `
        <div class="st-head">${portrait(c, 'cd-img')}<div>
          <h3>${esc(d.name)} <small>${esc(s.titleName())}</small></h3>
          <p>Lv${d.lv}　${esc(c.name)} ${c.types.map(typeChip).join('')}</p>
          <p>EXP ${fmt(d.exp)} / ${fmt(expToNext(d.lv))}　所持金 ${fmt(d.gold)}G</p>
          <p class="pw">戦闘力 <b>${fmt(st.power)}</b></p>
          <button id="st-char">キャラ変更</button>
        </div></div>
        <table class="stt">
          <tr><th>最大HP</th><td>${fmt(st.maxHp)}</td><th>物理攻撃</th><td>${fmt(st.atkP)}</td></tr>
          <tr><th>特殊攻撃</th><td>${fmt(st.atkS)}</td><th>物理防御</th><td>${fmt(st.defP)}</td></tr>
          <tr><th>特殊防御</th><td>${fmt(st.defS)}</td><th>移動速度</th><td>×${st.spd.toFixed(2)}</td></tr>
          <tr><th>会心率</th><td>${(st.crit * 100).toFixed(1)}%</td><th>短縮</th><td>${Math.round(st.cdr * 100)}%</td></tr>
        </table>
        <h4>特性</h4><p class="eff">「${esc(kit.passive.name)}」${kit.passive.notes.map(esc).join('・')}${kit.passive2 && s.unlocked('awaken') ? `<br>「${esc(kit.passive2.name)}」${kit.passive2.notes.map(esc).join('・')}` : ''}</p>
        <h4>記録</h4>
        <p class="tiny">倒した魔物 ${fmt(d.stats.kills)}・ヌシ ${d.stats.eliteKills}・ワールドボス ${d.stats.bossKills}・二段ジャンプ渡り ${d.stats.hops}・スーパージャンプ ${d.stats.superjumps}・訪れた世界線 ${d.visited.length}/${G.model.worlds.size}・塔の最高 ${d.stats.towerBest}階・遊んだキャラ ${d.usedChars.length}人</p>`;
      $('#st-char').onclick = () => this.openCharSelect();
    } else if (tab === 'equip') {
      this.renderEquip(box);
    } else if (tab === 'items') {
      box.innerHTML = `<h3>持ち物</h3><ul class="items">
        ${Object.entries(CONSUMABLES).map(([k, c]) => `<li>${c.icon} <b>${c.name}</b> ×${d.items[k] || 0}<small>${c.desc}</small></li>`).join('')}
        ${Object.entries(MATERIALS).map(([k, c]) => `<li>${c.icon} <b>${c.name}</b> ×${d.items[k] || 0}<small>${c.desc}</small></li>`).join('')}
        <li>💰 <b>お金</b> ${fmt(d.gold)}G</li></ul>
        <p class="tiny">回復薬は R キー / 🧪ボタンで使えます。ショップはクエストボードにあります。</p>`;
    } else if (tab === 'quest') {
      const act = G.quests.activeList();
      const dl = G.quests.ensureDaily();
      box.innerHTML = `<h3>受注中のクエスト (${act.length}/6)</h3>
        ${act.length ? act.map(({ p, st: q, d: def }) => `<div class="qrow"><div><b>${esc(def.title)}</b> <small>${esc(p.w.name)} (${esc(p.w.id)})</small><p>${esc(def.desc)}</p></div><em>${q.prog}/${def.need}</em><button data-ab="${esc(p.id)}">やめる</button></div>`).join('') : '<p class="tiny">なし。各世界線の広場にある「！」のクエストボードで受けられます。</p>'}
        <h3>デイリークエスト</h3>
        ${dl ? dl.list.map((x) => `<div class="qrow ${x.done ? 'done' : ''}"><div><b>${x.done ? '✅' : '⬜'} ${esc(x.desc)}</b></div><em>${x.prog}/${x.need}</em></div>`).join('') + `<p class="tiny">毎日0時(日本時間)に更新。3つすべて達成でボーナス！</p>` : `<p class="tiny">Lv${unlockLv('daily')}で解禁</p>`}`;
      $$('[data-ab]', box).forEach((b) => (b.onclick = () => { G.quests.abandon(b.dataset.ab); this.renderTab('quest'); }));
    } else if (tab === 'dex') {
      this.renderDex(box);
    } else if (tab === 'ach') {
      box.innerHTML = `<h3>実績と称号 (${d.ach.length}/${ACHIEVEMENTS.length})</h3>
        <label>表示する称号 <select id="ach-title"><option value="">なし</option>${ACHIEVEMENTS.filter((a) => d.ach.includes(a.key)).map((a) => `<option value="${a.key}" ${d.title === a.key ? 'selected' : ''}>${esc(a.title)}</option>`).join('')}</select></label>
        <ul class="achs">${ACHIEVEMENTS.map((a) => `<li class="${d.ach.includes(a.key) ? 'got' : ''}"><b>${d.ach.includes(a.key) ? '🏆' : '🔒'} ${esc(a.title)}</b><small>${esc(a.desc)}・報酬 ${fmt(a.gold)}G</small></li>`).join('')}</ul>`;
      $('#ach-title').onchange = (e) => { d.title = e.target.value; s.persist(true); G.player.refreshLabel(); };
    } else if (tab === 'party') {
      this.renderOnline(box);
    } else if (tab === 'events') {
      box.innerHTML = `<h3>イベント</h3><ul class="evs">${G.events.schedule().map((e) => `<li class="${e.live ? 'live' : ''}"><span>${e.icon}</span><div><b>${esc(e.name)}</b><small>${esc(e.where)}</small>${e.lock ? `<small class="lk">${esc(e.lock)}</small>` : ''}</div><em>${esc(e.when)}</em></li>`).join('')}</ul>
      <p class="tiny">ワールドボスは20分ごと (出現から12分間)。同じ世界団にいる全員で同じボスを倒せます。</p>`;
    } else if (tab === 'unlocks') {
      box.innerHTML = `<h3>レベルで解禁されるコンテンツ</h3><ul class="unl">${UNLOCKS.map((u) => `<li class="${d.lv >= u.lv ? 'got' : ''}"><em>Lv${u.lv}</em><div><b>${d.lv >= u.lv ? '🔓' : '🔒'} ${esc(u.name)}</b><small>${esc(u.desc)}</small></div></li>`).join('')}</ul>`;
    } else if (tab === 'settings') {
      this.renderSettings(box);
    } else if (tab === 'help') {
      box.innerHTML = HELP_HTML;
    }
  }

  renderEquip(box) {
    const s = G.save;
    const d = s.data;
    const filter = this.equipFilter || '';
    const eqIds = new Set(Object.values(d.equip));
    const slots = Object.entries(SLOTS).map(([k, n]) => {
      const it = s.equipped(k);
      return `<div class="eqs"><small>${n}</small>${it ? `<b style="color:${RARITY[it.r].col}">${RARITY[it.r].n} ${esc(gearLabel(it))}</b><span>${statLine(it)}</span><button data-un="${k}">外す</button>` : '<b class="dim">なし</b>'}</div>`;
    }).join('');
    const bag = d.bag.filter((x) => !filter || x.slot === filter).sort((a, b) => gearPower(b) - gearPower(a));
    box.innerHTML = `<h3>装備中</h3><div class="eqgrid">${slots}</div>
      <h3>持っている装備 (${d.bag.length}/80)</h3>
      <div class="eqf">${[['', 'すべて'], ...Object.entries(SLOTS)].map(([k, n]) => `<button data-f="${k}" class="${filter === k ? 'on' : ''}">${n}</button>`).join('')}<button id="sell-n">N・Rをまとめて売る</button></div>
      <ul class="bag">${bag.map((it) => `<li class="${eqIds.has(it.id) ? 'on' : ''}"><b style="color:${RARITY[it.r].col}">${RARITY[it.r].n} ${esc(gearLabel(it))}</b><small>Lv${it.ilv}・${statLine(it)}・戦力${gearPower(it)}</small>
        ${eqIds.has(it.id) ? '<em>装備中</em>' : `<button data-eq="${it.id}">装備</button><button data-sell="${it.id}">売る ${sellPrice(it)}G</button>`}</li>`).join('') || '<p class="tiny">まだ装備がありません。魔物が落とします。</p>'}</ul>`;
    $$('[data-f]', box).forEach((b) => (b.onclick = () => { this.equipFilter = b.dataset.f; this.renderEquip(box); }));
    $$('[data-eq]', box).forEach((b) => (b.onclick = () => { s.equip(b.dataset.eq); G.player.refreshLabel(); this.renderEquip(box); }));
    $$('[data-un]', box).forEach((b) => (b.onclick = () => { s.unequip(b.dataset.un); this.renderEquip(box); }));
    $$('[data-sell]', box).forEach((b) => (b.onclick = () => { const g = s.sell(b.dataset.sell); if (g) G.audio.sfx('coin'); this.renderEquip(box); }));
    $('#sell-n').onclick = () => {
      let total = 0;
      for (const it of [...d.bag]) if (it.r <= 1 && !eqIds.has(it.id) && it.plus === 0) total += s.sell(it.id);
      this.toast(`まとめて売却: ${fmt(total)}G`, 'quest');
      G.audio.sfx('coin');
      this.renderEquip(box);
    };
  }

  renderDex(box) {
    const d = G.save.data;
    const warpOk = G.save.unlocked('warp');
    const cost = (p) => 50 + p.w.rec * 6;
    let html = `<h3>世界図鑑 (訪れた世界線 ${d.visited.length}/${G.model.worlds.size})</h3>
      <p class="tiny">✓=訪れた ★=クエスト制覇。${warpOk ? '訪れた世界線へワープできます (同じ世界団の中だけ)。' : `Lv${unlockLv('warp')}でワープ解禁。`}　地図は M キー。</p>`;
    for (const dan of G.model.dans) {
      const ud = G.uni.dans.get(dan.id);
      html += `<details ${dan.id === G.danId ? 'open' : ''}><summary>世界団「${esc(dan.id)}」(${esc(dan.yomi)}) ${ud.planets.filter((p) => d.visited.includes(p.id)).length}/${ud.planets.length}</summary>`;
      for (const cl of ud.clusters.values()) {
        html += `<div class="dexcl"><b>世界群「${esc(cl.letter)}」</b><small>推奨Lv${cl.recMin}〜${cl.recMax}</small><div class="dexw">`;
        for (const p of cl.planets) {
          const v = d.visited.includes(p.id);
          const star = (d.quests[p.id]?.step || 0) >= 4;
          html += `<div class="dw ${v ? 'v' : ''}" style="--g:${p.w.theme.ground};--s:${p.w.theme.sky}"><i></i><div><b>${v ? esc(p.w.name) : '？？？'}</b><small>${esc(p.w.id)}・Lv${p.w.rec}・住人${p.w.residents.length}${v ? ' ✓' : ''}${star ? ' ★' : ''}${p.hub ? '・玄関星' : ''}${p.w.isEdge ? '・世界線の果て' : ''}</small></div>
            ${v && warpOk && p.dan === G.danId && p !== G.player.planet ? `<button data-warp="${esc(p.id)}">ワープ ${cost(p)}G</button>` : ''}</div>`;
        }
        html += '</div></div>';
      }
      html += '</details>';
    }
    box.innerHTML = html;
    $$('[data-warp]', box).forEach((b) => (b.onclick = () => {
      const p = G.uni.planets.get(b.dataset.warp);
      if (G.combat.inCombat()) return this.toast('戦闘中はワープできません', 'dim');
      if (d.gold < cost(p)) return this.toast('お金が足りません', 'dim');
      G.save.addGold(-cost(p));
      this.close();
      G.game.warp(p);
    }));
  }

  renderOnline(box) {
    const net = G.net;
    const party = net.party;
    const list = [...net.peers.values()];
    box.innerHTML = `<h3>オンライン (世界団${esc(G.danId)}) — ${net.status === 'online' ? `${list.length + 1}人` : net.status === 'connecting' ? '接続中…' : 'ひとり'}</h3>
      <p class="tiny">同じ世界団にいる人と P2P (ブラウザどうしの直接通信) でつながります。チャットは Enter (パーティだけに送るときは「/p 」を先頭に)。</p>
      <h4>パーティ ${party.leader ? `(${party.members.length}/4)` : ''}</h4>
      ${party.leader ? `<ul class="plist">${party.members.map((u) => `<li>${u === party.leader ? '👑' : ''} ${esc(u === G.uid ? G.save.data.name + ' (自分)' : net.peers.get(u)?.name || '?')}</li>`).join('')}</ul><button id="p-leave">パーティを抜ける</button>` : `<p class="tiny">${G.save.unlocked('party') ? 'まだパーティに入っていません。下の一覧から誘えます。同じ星で倒した魔物の経験値を分け合えます。' : `パーティはLv${unlockLv('party')}から`}</p>`}
      <h4>みんな</h4>
      <ul class="plist">${list.map((rp) => {
        const p = G.uni.planets.get(rp.planet);
        return `<li><b>${esc(rp.name)}</b> Lv${rp.lv} ${esc(rp.char?.name || '')}<small>${p ? esc(p.w.name) : '移動中'}</small>${G.save.unlocked('party') && !party.members.includes(rp.uid) ? `<button data-inv="${esc(rp.uid)}">誘う</button>` : ''}</li>`;
      }).join('') || '<li class="tiny">ほかに誰もいません</li>'}</ul>`;
    $$('[data-inv]', box).forEach((b) => (b.onclick = () => net.invite(b.dataset.inv)));
    const lv = $('#p-leave');
    if (lv) lv.onclick = () => { net.leaveParty(); this.renderOnline(box); };
  }

  partyInvite(uid, name) {
    const el = h('div', { class: 'invite' }, h('b', {}, `${name} からパーティの誘い`));
    const yes = h('button', {}, '入る');
    const no = h('button', {}, 'ことわる');
    yes.onclick = () => { G.net.acceptInvite(uid); el.remove(); };
    no.onclick = () => el.remove();
    el.append(yes, no);
    $('#unlocks').append(el);
    setTimeout(() => el.remove(), 20000);
  }

  renderSettings(box) {
    const st = G.save.data.settings;
    box.innerHTML = `<h3>設定</h3>
      <label>グラフィック <select id="s-gfx"><option value="auto">おまかせ</option><option value="low">低 (軽い)</option><option value="mid">中</option><option value="high">高</option></select></label>
      <label class="chk"><input type="checkbox" id="s-sound" ${st.sound ? 'checked' : ''}> 音を出す</label>
      <label>BGM <input type="range" id="s-bgm" min="0" max="1" step="0.05" value="${st.bgm}"></label>
      <label>効果音 <input type="range" id="s-se" min="0" max="1" step="0.05" value="${st.se}"></label>
      <label>UIの大きさ <input type="range" id="s-ui" min="70" max="140" step="5" value="${st.ui}"></label>
      <label class="chk"><input type="checkbox" id="s-names" ${st.names ? 'checked' : ''}> 住人の名前を表示</label>
      <label class="chk"><input type="checkbox" id="s-hints" ${st.hints ? 'checked' : ''}> ヒントを表示</label>
      <label>プレイヤー名 <input id="s-name" maxlength="12" value="${esc(G.save.data.name)}"></label>
      <h4>セーブデータ</h4>
      <p class="tiny">データはこのブラウザに保存されます。別の端末へ移すときは書き出した文字列を読み込んでください。</p>
      <button id="s-exp">書き出す (コピー)</button> <button id="s-imp">読み込む</button> <button id="s-reset" class="danger">最初からやり直す</button>
      <p class="tiny">ZENKAI RPG・データ: <a href="${SOURCE}" target="_blank" rel="noopener">オリキャラ多元宇宙</a>${G.dataLive ? ' (最新)' : ' (同梱の写し)'}</p>`;
    $('#s-gfx').value = st.gfx;
    const save = () => { G.save.persist(true); G.audio.applySettings(); };
    $('#s-gfx').onchange = (e) => { st.gfx = e.target.value; save(); this.toast('グラフィック設定は次に読み込んだときに反映されます', 'dim'); };
    $('#s-sound').onchange = (e) => { st.sound = e.target.checked; save(); };
    $('#s-bgm').oninput = (e) => { st.bgm = Number(e.target.value); save(); };
    $('#s-se').oninput = (e) => { st.se = Number(e.target.value); save(); };
    $('#s-ui').oninput = (e) => { st.ui = Number(e.target.value); document.documentElement.style.setProperty('--ui', st.ui / 100); save(); };
    $('#s-names').onchange = (e) => { st.names = e.target.checked; save(); };
    $('#s-hints').onchange = (e) => { st.hints = e.target.checked; save(); };
    $('#s-name').onchange = (e) => { G.save.data.name = e.target.value.trim().slice(0, 12) || G.save.data.name; save(); G.player.refreshLabel(); };
    $('#s-exp').onclick = async () => {
      const t = G.save.exportText();
      try { await navigator.clipboard.writeText(t); this.toast('コピーしました', 'quest'); } catch { prompt('この文字列を保存してください', t); }
    };
    $('#s-imp').onclick = () => {
      const t = prompt('書き出した文字列を貼り付けてください');
      if (!t) return;
      try { G.save.importText(t); } catch (e) { this.toast('読み込めませんでした: ' + e.message, 'dim'); }
    };
    $('#s-reset').onclick = () => { if (confirm('本当に最初からやり直しますか？ (元に戻せません)')) G.save.reset(); };
  }

  // ---------- 地図 ----------
  openMap() {
    const el = this.open(`<h2>宇宙の地図 <small>世界団「${esc(G.danId)}」</small></h2>
      <div class="maptabs"><button id="mp-dan" class="on">この世界団</button><button id="mp-all">世界団どうし</button></div>
      <div class="mapwrap"><canvas id="mapcv"></canvas><div id="mapinfo" class="mapinfo">星をタップすると詳しく見られます</div></div>
      <p class="tiny">● 世界線 (色=地面) ─ 二段ジャンプで渡れる橋　┅ スーパージャンプ (世界群・世界団)　◎ 現在地　👑 ワールドボス</p>`, 'wide map');
    const cv = $('#mapcv', el);
    const draw = (mode) => this.drawMap(cv, mode);
    $('#mp-dan').onclick = (e) => { $$('.maptabs button').forEach((b) => b.classList.remove('on')); e.target.classList.add('on'); draw('dan'); };
    $('#mp-all').onclick = (e) => { $$('.maptabs button').forEach((b) => b.classList.remove('on')); e.target.classList.add('on'); draw('all'); };
    requestAnimationFrame(() => draw('dan'));
  }

  drawMap(cv, mode) {
    const W = cv.clientWidth, H = cv.clientHeight;
    const dpr = Math.min(2, devicePixelRatio || 1);
    cv.width = W * dpr;
    cv.height = H * dpr;
    const ctx = cv.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#070914';
    ctx.fillRect(0, 0, W, H);
    const visited = new Set(G.save.data.visited);
    if (mode === 'all') {
      const pos = { '䥚': [0.2, 0.5], '壞': [0.5, 0.5], '𢜤': [0.8, 0.25], '𡻦': [0.8, 0.75] };
      ctx.strokeStyle = '#ff7af0';
      ctx.setLineDash([6, 6]);
      ctx.lineWidth = 2;
      for (const [a, b] of DAN_ROUTES) {
        ctx.beginPath();
        ctx.moveTo(pos[a][0] * W, pos[a][1] * H);
        ctx.lineTo(pos[b][0] * W, pos[b][1] * H);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      for (const d of G.model.dans) {
        const [x, y] = pos[d.id] || [0.5, 0.5];
        const ud = G.uni.dans.get(d.id);
        const r = 26 + Math.sqrt(ud.planets.length) * 5;
        const g = ctx.createRadialGradient(x * W, y * H, 2, x * W, y * H, r);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.3, d.color);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x * W, y * H, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = `800 18px ${getComputedStyle(document.body).fontFamily}`;
        ctx.textAlign = 'center';
        ctx.fillText(`世界団「${d.id}」${d.id === G.danId ? '◎' : ''}`, x * W, y * H + r + 18);
        ctx.font = `500 12px ${getComputedStyle(document.body).fontFamily}`;
        ctx.fillText(`${ud.planets.length}の世界線・訪問${ud.planets.filter((p) => visited.has(p.id)).length}`, x * W, y * H + r + 34);
      }
      $('#mapinfo').textContent = `世界団どうしは「世界線の果て」(憶界・零界EX・菓界SP・氷界) のスーパージャンプ台でつながっています (Lv${unlockLv('danjump')}から)`;
      cv.onclick = null;
      return;
    }
    const dan = G.uni.dans.get(G.danId);
    const ps = dan.planets;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of ps) {
      minX = Math.min(minX, p.pos.x - p.R);
      maxX = Math.max(maxX, p.pos.x + p.R);
      minZ = Math.min(minZ, p.pos.z - p.R);
      maxZ = Math.max(maxZ, p.pos.z + p.R);
    }
    const pad = 30;
    const k = Math.min((W - pad * 2) / (maxX - minX), (H - pad * 2) / (maxZ - minZ));
    const X = (x) => pad + (x - minX) * k + (W - pad * 2 - (maxX - minX) * k) / 2;
    const Y = (z) => pad + (z - minZ) * k + (H - pad * 2 - (maxZ - minZ) * k) / 2;
    // スーパージャンプ
    ctx.setLineDash([4, 5]);
    ctx.strokeStyle = 'rgba(255,210,58,.55)';
    ctx.lineWidth = 1.5;
    for (const p of ps) for (const pad2 of p.pads) {
      if (pad2.kind !== 'cluster' || pad2.to < p.id) continue;
      const q = G.uni.planets.get(pad2.to);
      ctx.beginPath();
      ctx.moveTo(X(p.pos.x), Y(p.pos.z));
      ctx.lineTo(X(q.pos.x), Y(q.pos.z));
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(143,240,255,.7)';
    ctx.lineWidth = 2;
    for (const p of ps) for (const id of p.links) {
      if (id < p.id) continue;
      const q = G.uni.planets.get(id);
      ctx.beginPath();
      ctx.moveTo(X(p.pos.x), Y(p.pos.z));
      ctx.lineTo(X(q.pos.x), Y(q.pos.z));
      ctx.stroke();
    }
    const boss = G.events.bossInfo();
    const font = getComputedStyle(document.body).fontFamily;
    for (const p of ps) {
      const r = Math.max(3, p.R * k);
      ctx.fillStyle = visited.has(p.id) ? p.w.theme.ground : '#3a3f55';
      ctx.beginPath();
      ctx.arc(X(p.pos.x), Y(p.pos.z), r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = p.w.theme.sky;
      ctx.lineWidth = 1;
      ctx.stroke();
      if (p.pads.some((x) => x.kind === 'dan')) {
        ctx.strokeStyle = '#ff7af0';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(X(p.pos.x), Y(p.pos.z), r + 4, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (r > 5 || p.hub) {
        ctx.fillStyle = '#e8f0ff';
        ctx.font = `600 ${p.hub ? 12 : 10}px ${font}`;
        ctx.textAlign = 'center';
        ctx.fillText(visited.has(p.id) ? p.w.name : p.w.id, X(p.pos.x), Y(p.pos.z) - r - 3);
      }
      if (boss.active && boss.p === p) {
        ctx.font = '18px sans-serif';
        ctx.fillText('👑', X(p.pos.x), Y(p.pos.z) + 6);
      }
    }
    for (const cl of dan.clusters.values()) {
      ctx.fillStyle = 'rgba(255,240,160,.9)';
      ctx.font = `800 14px ${font}`;
      ctx.textAlign = 'center';
      ctx.fillText(`「${cl.letter}」`, X(cl.center.x), Y(cl.center.z - cl.radius) - 6);
    }
    const me = G.player.planet;
    if (me && !me.special) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(X(me.pos.x), Y(me.pos.z), Math.max(6, me.R * k) + 5, 0, Math.PI * 2);
      ctx.stroke();
    }
    cv.onclick = (e) => {
      const rect = cv.getBoundingClientRect();
      const mx = e.clientX - rect.left, my = e.clientY - rect.top;
      let best = null, bd = 30;
      for (const p of ps) {
        const d = Math.hypot(X(p.pos.x) - mx, Y(p.pos.z) - my) - p.R * k;
        if (d < bd) { bd = d; best = p; }
      }
      if (!best) return;
      const v = visited.has(best.id);
      $('#mapinfo').innerHTML = `<b>${esc(best.w.name)}</b> (${esc(best.w.id)}) 推奨Lv${best.w.rec}・住人${best.w.residents.length}人${v ? '・訪問済み' : ''}<br><small>橋: ${best.links.map((id) => esc(G.uni.planets.get(id).w.name)).join('、') || 'なし'}${best.pads.length ? `　★台: ${best.pads.map((x) => esc(G.uni.planets.get(x.to).w.name)).join('、')}` : ''}</small>`;
    };
  }

  // ---------- 会話・クエストボード ----------
  talk(npc) {
    const c = npc.c;
    const lines = G.npcs.lines(c);
    let i = 0;
    const el = this.open(`<div class="talk">${portrait(c, 'talk-img')}<div class="tbox"><b>${esc(c.name)}</b> ${c.types.map(typeChip).join('')}<p id="tk-line">${esc(lines[0])}</p>
      <div class="tbtn"><button id="tk-next">もっと話す</button><button id="tk-play">このキャラで遊ぶ</button><button id="tk-prof">プロフィール</button></div></div></div>`, 'talkp');
    $('#tk-next').onclick = () => { i = (i + 1) % lines.length; $('#tk-line').textContent = lines[i]; G.audio.sfx('ui'); };
    $('#tk-play').onclick = () => {
      if (G.combat.inCombat()) return this.toast('戦闘中はキャラを変えられません', 'dim');
      G.game.setChar(c.id);
      this.close();
      this.toast(`${c.name} で遊ぶことにした！`, 'quest');
    };
    $('#tk-prof').onclick = () => { this.openCharSelect(); this.showCharDetail(c); };
  }

  openBoard(p, tab = 'quest') {
    if (G.tower.active) return this.openTowerPanel();
    const tabs = [['quest', '📜 クエスト'], ['shop', '🛒 ショップ'], ['forge', '🔨 鍛冶'], ['star', '⭐ 星の商人'], ['tower', '🗼 試練の塔']];
    const el = this.open(`<h2>${esc(p.w.name)}の広場 <small>${esc(p.w.id)}・推奨Lv${p.w.rec}</small></h2><div class="tabs">${tabs.map(([k, n]) => `<button data-bt="${k}" class="${k === tab ? 'on' : ''}">${n}</button>`).join('')}</div><div class="tabbody" id="bbody"></div>`, 'wide board');
    $$('[data-bt]', el).forEach((b) => (b.onclick = () => this.openBoard(p, b.dataset.bt)));
    const box = $('#bbody');
    const s = G.save;
    const d = s.data;
    if (tab === 'quest') {
      const st = G.quests.qstate(p.id);
      const def = G.quests.def(p);
      const r = G.quests.rewardOf(p, def);
      const steps = [0, 1, 2, 3].map((i) => G.quests.def(p, i));
      box.innerHTML = `<div class="qsteps">${steps.map((q, i) => `<span class="${st.step > i ? 'done' : st.step === i ? 'cur' : ''}">${st.step > i ? '✅' : i + 1}. ${esc(q.title)}</span>`).join('')}</div>
        <div class="qcard"><h3>${esc(def.title)}</h3><p>${esc(def.desc)}</p><p class="rw">報酬: EXP ${fmt(r.exp)}・${fmt(r.gold)}G・魔石×2${def.gear ? '・SR以上の装備' : ''}</p>
        ${st.active ? `<p>進み具合 ${st.prog}/${def.need}</p><button id="q-ab">やめる</button>` : `<button class="big" id="q-acc">受ける</button>`}</div>
        ${p.w.rec > d.lv + 6 ? '<p class="warn">⚠ この世界線の魔物はあなたより強いです</p>' : ''}`;
      const acc = $('#q-acc');
      if (acc) acc.onclick = () => { G.quests.accept(p); this.openBoard(p, 'quest'); };
      const ab = $('#q-ab');
      if (ab) ab.onclick = () => { G.quests.abandon(p.id); this.openBoard(p, 'quest'); };
    } else if (tab === 'shop') {
      box.innerHTML = `<p>所持金 <b>${fmt(d.gold)}G</b></p><ul class="shop">${Object.entries(CONSUMABLES).map(([k, c]) => {
        const lock = d.lv < c.lv;
        return `<li>${c.icon} <b>${c.name}</b> <small>${c.desc}・所持${d.items[k] || 0}</small>${lock ? `<em>Lv${c.lv}から</em>` : `<button data-buy="${k}" data-n="1">${c.price}G</button><button data-buy="${k}" data-n="10">10個 ${c.price * 10}G</button>`}</li>`;
      }).join('')}</ul><p class="tiny">装備の売却はメニュー → 装備から。</p>`;
      $$('[data-buy]', box).forEach((b) => (b.onclick = () => {
        const c = CONSUMABLES[b.dataset.buy];
        const n = Number(b.dataset.n);
        if (d.gold < c.price * n) return this.toast('お金が足りません', 'dim');
        s.addGold(-c.price * n);
        s.addItem(b.dataset.buy, n);
        G.audio.sfx('coin');
        this.openBoard(p, 'shop');
      }));
    } else if (tab === 'forge') {
      if (!s.unlocked('forge')) {
        box.innerHTML = `<p class="tiny">鍛冶は Lv${unlockLv('forge')} で解禁されます</p>`;
        return;
      }
      const eqIds = new Set(Object.values(d.equip));
      const list = [...d.bag].sort((a, b) => (eqIds.has(b.id) ? 1 : 0) - (eqIds.has(a.id) ? 1 : 0) || gearPower(b) - gearPower(a)).slice(0, 40);
      box.innerHTML = `<p>所持金 <b>${fmt(d.gold)}G</b>・💎魔石 <b>${d.items.stone || 0}</b></p><ul class="bag">${list.map((it) => {
        const c = enhanceCost(it);
        return `<li class="${eqIds.has(it.id) ? 'on' : ''}"><b style="color:${RARITY[it.r].col}">${RARITY[it.r].n} ${esc(gearLabel(it))}</b><small>${statLine(it)}</small>${it.plus >= MAX_PLUS ? '<em>最大</em>' : `<button data-enh="${it.id}">強化 ${fmt(c.gold)}G 💎${c.stone} (${c.rate}%)</button>`}</li>`;
      }).join('') || '<p class="tiny">装備がありません</p>'}</ul>`;
      $$('[data-enh]', box).forEach((b) => (b.onclick = () => {
        const r = s.enhance(b.dataset.enh);
        this.toast(r.msg, r.success ? 'quest' : 'dim');
        G.audio.sfx(r.success ? 'rare' : 'hurt');
        G.player.refreshLabel();
        this.openBoard(p, 'forge');
      }));
    } else if (tab === 'star') {
      box.innerHTML = `<p>⭐ 星のかけら <b>${d.items.star || 0}</b> <small>(流星群・デイリー全達成で手に入る)</small></p><ul class="shop">${STAR_SHOP.map((x) => `<li><b>${esc(x.name)}</b> <small>${esc(x.desc)}</small><button data-star="${x.key}">⭐${x.cost}</button></li>`).join('')}</ul>`;
      $$('[data-star]', box).forEach((b) => (b.onclick = () => {
        const x = STAR_SHOP.find((y) => y.key === b.dataset.star);
        if ((d.items.star || 0) < x.cost) return this.toast('星のかけらが足りません', 'dim');
        d.items.star -= x.cost;
        if (x.key === 'stone10') s.addItem('stone', 10);
        else if (x.key === 'exp') s.addExp(expToNext(d.lv) * 0.3);
        else {
          const g = s.giftBox(x.key);
          s.addGear(g);
          this.toast(`${RARITY[g.r].n} ${g.name} を手に入れた`, 'quest');
        }
        G.audio.sfx('rare');
        s.persist(true);
        this.openBoard(p, 'star');
      }));
    } else if (tab === 'tower') {
      if (!s.unlocked('tower')) {
        box.innerHTML = `<p class="tiny">試練の塔は Lv${unlockLv('tower')} で解禁されます</p>`;
        return;
      }
      const best = d.stats.towerBest;
      const opts = [];
      for (let f = Math.max(1, best - 4); f <= best + 1; f++) opts.push(f);
      box.innerHTML = `<p>魔物の波を倒して塔を上ろう (ひとり用)。最高記録: <b>${best}階</b></p><p class="tiny">5階ごとに番人が出て、良い装備が手に入りやすい。倒れると外に戻されます。</p>
        <div class="floors">${opts.map((f) => `<button data-floor="${f}">${f}階<small>魔物Lv${G.tower.floorLevel(f)}</small></button>`).join('')}</div>`;
      $$('[data-floor]', box).forEach((b) => (b.onclick = () => { this.close(); G.tower.enter(p, Number(b.dataset.floor)); }));
    }
  }

  openTowerPanel() {
    const t = G.tower;
    this.open(`<h2>試練の塔 ${t.floor}階</h2><p>${t.cleared ? '突破！' : `第${t.wave}波 / ${t.waves}`}</p>
      <div class="tbtn">${t.cleared ? `<button class="big" id="tw-next">${t.floor + 1}階へ進む</button>` : ''}<button id="tw-exit">塔から出る</button></div>`, 'talkp');
    const nx = $('#tw-next');
    if (nx) nx.onclick = () => { const from = t.from, f = t.floor + 1; this.close(); t.exit(true); setTimeout(() => t.enter(from, f), 50); };
    $('#tw-exit').onclick = () => { this.close(); t.exit(true); };
  }

  towerCleared(f, reward) {
    this.banner(`${f}階 突破！`, reward);
    setTimeout(() => { if (G.tower.active && !this.panel) this.openTowerPanel(); }, 1800);
  }
}

const HELP_HTML = `
<h3>遊び方</h3>
<p>オリキャラ多元宇宙の<b>世界線</b>は、それぞれが小さな<b>星</b>です。魔物を倒してレベルを上げると、できることがどんどん増えていきます (メニュー →「解禁」)。ストーリーはありません。好きなキャラで、好きな星を冒険しよう。</p>
<h4>操作 (PC)</h4>
<ul class="help">
<li><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> 移動　<kbd>Space</kbd> ジャンプ (空中でもう一度で二段ジャンプ)</li>
<li><kbd>J</kbd> / クリック 通常攻撃　<kbd>1</kbd>〜<kbd>4</kbd> スキル　<kbd>R</kbd> 回復薬　<kbd>Tab</kbd> 狙う敵を変える</li>
<li><kbd>F</kbd> 話す・調べる・スーパージャンプ　ドラッグ / <kbd>Q</kbd><kbd>E</kbd> 視点　ホイール ズーム</li>
<li><kbd>Enter</kbd> チャット　<kbd>M</kbd> 地図　<kbd>C</kbd> キャラ変更　<kbd>B</kbd> 装備　<kbd>O</kbd> クエスト　<kbd>Esc</kbd> メニュー　<kbd>H</kbd> HUDを隠す</li>
</ul>
<h4>操作 (スマホ)</h4>
<ul class="help"><li>画面の左側を触ると移動スティック、右側をなぞると視点、2本指でズーム。右下のボタンで攻撃・スキル・ジャンプ。</li></ul>
<h4>星から星へ</h4>
<ul class="help">
<li><b>二段ジャンプ</b>: 同じ世界群 (汎異記号の1文字目が同じ) の星は近くに浮かんでいます。地面の<span style="color:#8ff0ff">光る輪</span>の中で二段ジャンプすると、隣の星へ跳び移れます。</li>
<li><b>スーパージャンプ</b> (Lv10〜): 世界群の玄関星 (いちばん番号が小さい世界線) にある<span style="color:#ffd23a">★の台</span>から、別の世界群へ大ジャンプ。</li>
<li><b>世界団ジャンプ</b> (Lv45〜): 世界線の果て (憶界など) の<span style="color:#ff7af0">ピンクの★台</span>から、別の世界団へ。</li>
</ul>
<h4>戦い</h4>
<ul class="help">
<li>オート戦闘はありません。自分でボタンを押して戦います。</li>
<li>魔物の攻撃は赤い円で予告されます。<b>地面を叩く攻撃や広がる衝撃波はジャンプでかわせます</b>。弾は横に動いてよけよう。</li>
<li>タイプ相性はオリキャラ多元宇宙の相性表そのまま。「ばつぐん」なら大ダメージ。キャラと同じタイプの技は威力1.2倍。</li>
<li>キャラごとにスキル・特性・能力の形が違います。スキルはキャラのタイプの技、必殺技は専用技がある場合はそれになります。</li>
</ul>
<h4>オンライン</h4>
<ul class="help">
<li>サーバーを使わない P2P 通信で、同じ世界団にいる人とつながります。同じ星にいる人とは魔物を一緒に倒せます。</li>
<li>パーティ (Lv12〜) を組むと、同じ星で倒した魔物の経験値を分け合えます。回復スキルは近くの仲間も回復します。</li>
<li>ワールドボスは20分ごとに出現。イベントの予定はメニュー →「イベント」。</li>
</ul>`;
