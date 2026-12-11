// オンライン: サーバーなしの P2P (WebRTC)。
// 接続相手を見つける合図だけ公開の Nostr リレーを使い (trystero)、あとはブラウザどうしが直接つながる。
// 部屋は世界団ごと。?net=local で同じブラウザのタブどうし (BroadcastChannel)、?net=off でひとり用。
import * as THREE from '../vendor/three.module.min.js';
import { G } from './game.js';
import { Avatar } from './avatar.js';

const APP_ID = 'lencie040-zenkai-rpg-v1';
const STATE_HZ = 10;
const STALE = 6000;
const r3 = (v) => [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2)];

class LocalTransport {
  constructor(room) {
    this.ch = new BroadcastChannel('zenkai-rpg:' + room);
    this.id = G.uid;
    this.handlers = { msg: null, join: null, leave: null };
    this.ch.onmessage = (e) => {
      const { from, to, data, kind } = e.data || {};
      if (from === this.id) return;
      if (to && to !== this.id) return;
      if (kind === 'hello') {
        this.handlers.join?.(from);
        this.ch.postMessage({ from: this.id, to: from, kind: 'hi' });
        return;
      }
      if (kind === 'hi') {
        this.handlers.join?.(from);
        return;
      }
      if (kind === 'bye') {
        this.handlers.leave?.(from);
        return;
      }
      this.handlers.msg?.(data, from);
    };
    setTimeout(() => this.ch.postMessage({ from: this.id, kind: 'hello' }), 50);
    addEventListener('beforeunload', () => this.ch.postMessage({ from: this.id, kind: 'bye' }));
  }
  send(data, to = null) {
    this.ch.postMessage({ from: this.id, to, data });
  }
  async leave() {
    this.ch.postMessage({ from: this.id, kind: 'bye' });
    this.ch.close();
  }
}

class P2PTransport {
  constructor(mod, room) {
    this.handlers = { msg: null, join: null, leave: null };
    // 落ちている中継サーバーがあっても大丈夫なように、多めの中継につなぐ
    this.room = mod.joinRoom({ appId: APP_ID, identity: 'none', relayConfig: { redundancy: 8, warnOnRelayFailure: false } }, room);
    this.act = this.room.makeAction('m');
    this.act.onMessage((data, ctx) => this.handlers.msg?.(data, ctx.peerId));
    this.room.onPeerJoin(({ peerId }) => this.handlers.join?.(peerId));
    this.room.onPeerLeave(({ peerId }) => this.handlers.leave?.(peerId));
    this.room.onError?.((e) => console.warn('[net]', e?.code || e?.message || e));
  }
  send(data, to = null) {
    this.act.send(data, to ? { target: to } : undefined).catch(() => {});
  }
  async leave() {
    try {
      await this.room.leave();
    } catch {}
  }
}

export class Net {
  constructor() {
    this.peers = new Map(); // uid → 他のプレイヤー
    this.byPeer = new Map(); // peerId → uid
    this.t = null;
    this.mode = new URLSearchParams(location.search).get('net') || 'p2p';
    this.status = 'off';
    this.lastState = 0;
    this.party = { leader: null, members: [] };
    this.invites = new Map();
    this.mod = null;
    this.room = '';
  }

  async connect(danId) {
    const idx = G.model.dans.findIndex((d) => d.id === danId);
    const room = `dan${idx}`;
    if (this.room === room && this.t) return;
    await this.disconnect();
    this.room = room;
    if (this.mode === 'off') {
      this.status = 'solo';
      return;
    }
    this.status = 'connecting';
    try {
      if (this.mode === 'local') this.t = new LocalTransport(room);
      else {
        this.mod ||= await import('../vendor/trystero.js');
        this.t = new P2PTransport(this.mod, room);
      }
      this.t.handlers.msg = (d, peer) => this.onMessage(d, peer);
      this.t.handlers.join = (peer) => {
        this.sendState(peer);
      };
      this.t.handlers.leave = (peer) => {
        const uid = this.byPeer.get(peer);
        if (uid) this.removePeer(uid);
      };
      this.status = 'online';
    } catch (e) {
      console.warn('[net] つながりませんでした', e);
      this.status = 'solo';
      this.t = null;
    }
  }

  async disconnect() {
    for (const uid of [...this.peers.keys()]) this.removePeer(uid);
    if (this.t) {
      const t = this.t;
      this.t = null;
      await t.leave();
    }
    this.room = '';
  }

  send(msg, to = null) {
    if (!this.t) return;
    msg.u = G.uid;
    this.t.send(msg, to);
  }

  peerCount() {
    return this.peers.size;
  }

  // ---------- 自分の様子 ----------
  stateMsg() {
    const pl = G.player;
    const s = G.save;
    return {
      t: 'st', n: s.data.name, c: s.data.charId, lv: s.data.lv, pl: pl.planet?.id || '', p: r3(pl.pos), up: r3(pl.upSmooth),
      hp: Math.round(s.hp), mh: s.stats().maxHp, a: (pl.moving ? 1 : 0) | (pl.grounded ? 0 : 2) | (pl.dead ? 4 : 0) | (pl.flight ? 8 : 0),
      ti: s.titleName(), pt: this.party.leader || '', f: pl.moveDir.dot(G.rig.right) > 0 ? 1 : -1,
    };
  }
  sendState(to = null) {
    this.send(this.stateMsg(), to);
  }
  sendStateSoon() {
    this.lastState = 0;
  }

  // ---------- 受け取り ----------
  onMessage(d, peerId) {
    if (!d || typeof d !== 'object' || !d.u || d.u === G.uid) return;
    const uid = String(d.u);
    this.byPeer.set(peerId, uid);
    const rp = this.peers.get(uid);
    switch (d.t) {
      case 'st':
        this.onState(uid, d, peerId);
        break;
      case 'chat':
        G.ui.chatLine(String(d.n || '?').slice(0, 16), String(d.m || '').slice(0, 120), d.ch === 'party' ? 'party' : 'all');
        rp?.avatar?.say(String(d.m || '').slice(0, 60));
        break;
      case 'hit': {
        if (!G.mons.isAuth(d.pid)) break;
        const m = G.mons.state(d.pid).mons.get(d.mid);
        if (m) G.mons.applyHit(m, Math.max(0, Math.min(1e7, Number(d.d) || 0)), uid);
        break;
      }
      case 'ms':
        if (Array.isArray(d.l)) G.mons.applySnapshot(d.pid, d.l);
        break;
      case 'ma':
        if (!G.mons.isAuth(d.pid)) G.mons.showAttack(d);
        break;
      case 'mf':
        if (!G.mons.isAuth(d.pid)) G.mons.resolveAttack(d);
        break;
      case 'mk': {
        if (d.bk) G.events.markDefeated(d.bk);
        const st = G.mons.planets.get(d.pid);
        const m = st?.mons.get(d.mid);
        const by = Array.isArray(d.by) ? d.by.map(String) : [];
        if (m) {
          m.dead = true;
          st.mons.delete(d.mid);
          G.mons.onKilled(m, by);
        } else if (by.includes(G.uid)) {
          G.combat.reward({ lv: d.lv, elite: d.elite, boss: d.boss, pid: d.pid, type: d.type, name: '魔物' }, 1);
        }
        break;
      }
      case 'cast':
        G.combat.remoteCast(d, rp);
        break;
      case 'heal':
        if (Array.isArray(d.to) && d.to.includes(G.uid) && !G.player.dead) {
          G.combat.heal(Math.max(0, Math.min(1e6, Number(d.a) || 0)));
          G.ui.toast(`${rp?.name || '仲間'} が回復してくれた`, 'buff');
        }
        break;
      case 'pinv':
        if (d.to === G.uid && !this.party.leader) G.ui.partyInvite(uid, rp?.name || d.n || '?');
        break;
      case 'pacc':
        if (d.to === G.uid && (!this.party.leader || this.party.leader === G.uid)) {
          if (!this.party.leader) this.party = { leader: G.uid, members: [G.uid] };
          if (!this.party.members.includes(uid) && this.party.members.length < 4) this.party.members.push(uid);
          this.send({ t: 'party', l: G.uid, m: this.party.members });
          G.ui.toast(`${rp?.name || '?'} がパーティに入った`, 'quest');
          G.ui.refreshParty();
        }
        break;
      case 'party': {
        const mem = Array.isArray(d.m) ? d.m.map(String) : [];
        if (mem.includes(G.uid)) this.party = { leader: String(d.l), members: mem };
        else if (this.party.leader === String(d.l)) {
          this.party = { leader: null, members: [] };
          G.ui.toast('パーティが解散した', 'dim');
        }
        G.ui.refreshParty();
        break;
      }
      case 'pleave':
        if (this.party.leader === G.uid && this.party.members.includes(uid)) {
          this.party.members = this.party.members.filter((x) => x !== uid);
          if (this.party.members.length <= 1) this.party = { leader: null, members: [] };
          this.send({ t: 'party', l: G.uid, m: this.party.members });
          G.ui.refreshParty();
        }
        break;
    }
  }

  onState(uid, d, peerId) {
    let rp = this.peers.get(uid);
    const char = G.model.charById.get(String(d.c)) || G.model.chars[0];
    if (!rp) {
      rp = { uid, peerId, name: '', char: null, avatar: null, pos: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0), target: new THREE.Vector3(), tup: new THREE.Vector3(0, 1, 0) };
      this.peers.set(uid, rp);
      if (d.n) G.ui.chatLine('システム', `${String(d.n).slice(0, 16)} さんが来ました`, 'sys');
    }
    rp.last = performance.now();
    rp.name = String(d.n || '名無し').slice(0, 16);
    rp.lv = Number(d.lv) || 1;
    rp.planet = String(d.pl || '');
    rp.hp = Number(d.hp) || 0;
    rp.mh = Number(d.mh) || 1;
    rp.anim = Number(d.a) || 0;
    rp.dead = !!(rp.anim & 4);
    rp.title = String(d.ti || '');
    rp.face = d.f;
    if (Array.isArray(d.p)) rp.target.fromArray(d.p);
    if (Array.isArray(d.up)) rp.tup.fromArray(d.up).normalize();
    if (!rp.seen) {
      rp.pos.copy(rp.target);
      rp.up.copy(rp.tup);
      rp.seen = true;
    }
    if (!rp.char || rp.char.id !== char.id || rp.lvShown !== rp.lv || rp.titleShown !== rp.title) {
      rp.char = char;
      rp.lvShown = rp.lv;
      rp.titleShown = rp.title;
      if (!rp.avatar) {
        rp.avatar = new Avatar(char, { name: rp.name, hp: true, nameColor: '#8fd0ff', labelScale: 1.3 });
        G.scene.add(rp.avatar.group);
      } else rp.avatar.setChar(char);
      rp.avatar.setName(rp.name, `Lv${rp.lv} ${char.name}${rp.title ? '・' + rp.title : ''}`);
    }
  }

  removePeer(uid) {
    const rp = this.peers.get(uid);
    if (!rp) return;
    if (rp.avatar) {
      G.scene.remove(rp.avatar.group);
      rp.avatar.dispose();
    }
    this.peers.delete(uid);
    if (this.party.members.includes(uid)) {
      if (this.party.leader === uid) this.party = { leader: null, members: [] };
      else this.party.members = this.party.members.filter((x) => x !== uid);
      G.ui.refreshParty();
    }
    G.ui.chatLine('システム', `${rp.name} さんが去りました`, 'sys');
  }

  // ---------- 星の主 ----------
  playersOn(pid) {
    const out = [];
    const pl = G.player;
    if (pl.planet?.id === pid && !pl.flight) out.push({ uid: G.uid, pos: pl.pos, dead: pl.dead });
    const now = performance.now();
    for (const rp of this.peers.values()) {
      if (rp.planet === pid && now - rp.last < STALE && !(rp.anim & 8)) out.push({ uid: rp.uid, pos: rp.pos, dead: rp.dead });
    }
    return out;
  }
  authorityOf(pid) {
    const list = this.playersOn(pid);
    if (!list.length) return G.uid;
    return list.map((x) => x.uid).sort()[0];
  }

  // ---------- パーティ ----------
  partyShares(pid, by = []) {
    if (!this.party.leader || G.player.planet?.id !== pid) return false;
    return by.some((u) => u !== G.uid && this.party.members.includes(u));
  }
  invite(uid) {
    if (!G.save.unlocked('party')) return G.ui.toast('パーティはLv12から', 'dim');
    if (this.party.leader && this.party.leader !== G.uid) return G.ui.toast('パーティのリーダーだけが誘えます', 'dim');
    this.send({ t: 'pinv', to: uid, n: G.save.data.name });
    G.ui.toast('パーティに誘いました', 'quest');
  }
  acceptInvite(leaderUid) {
    this.send({ t: 'pacc', to: leaderUid });
  }
  leaveParty() {
    if (!this.party.leader) return;
    if (this.party.leader === G.uid) {
      this.send({ t: 'party', l: G.uid, m: [] });
    } else this.send({ t: 'pleave' });
    this.party = { leader: null, members: [] };
    G.ui.refreshParty();
  }
  healNearby(amt, r) {
    const to = [];
    for (const rp of this.peers.values()) if (rp.planet === G.player.planet?.id && rp.pos.distanceTo(G.player.pos) < r) to.push(rp.uid);
    if (to.length) this.send({ t: 'heal', to, a: Math.round(amt) });
  }
  chat(text, ch = 'all') {
    text = text.trim().slice(0, 120);
    if (!text) return;
    this.send({ t: 'chat', n: G.save.data.name, m: text, ch });
    G.ui.chatLine(G.save.data.name, text, ch === 'party' ? 'party' : 'me');
    G.player.avatar?.say(text);
  }

  // ---------- 毎フレーム ----------
  update(dt) {
    const now = performance.now();
    if (this.t && now - this.lastState > 1000 / STATE_HZ) {
      this.lastState = now;
      this.sendState();
    }
    const cluster = G.world.cluster;
    for (const rp of [...this.peers.values()]) {
      if (now - rp.last > STALE * 3) {
        this.removePeer(rp.uid);
        continue;
      }
      const p = G.uni.planets.get(rp.planet);
      const show = !!p && p.letter === cluster && p.dan === G.danId && now - rp.last < STALE;
      if (!rp.avatar) continue;
      rp.avatar.group.visible = show;
      if (!show) continue;
      rp.pos.lerp(rp.target, 1 - Math.exp(-12 * dt));
      rp.up.lerp(rp.tup, 1 - Math.exp(-10 * dt)).normalize();
      rp.avatar.place(rp.pos, rp.up);
      rp.avatar.animate(dt, !!(rp.anim & 1), !!(rp.anim & 2), rp.anim & 1 ? rp.face : 0, 0);
      rp.avatar.setHp(rp.hp / rp.mh);
      rp.avatar.sprite.material.opacity = rp.dead ? 0.4 : 1;
    }
  }
}
