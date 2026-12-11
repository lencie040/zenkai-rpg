// 音: WebAudio で作る効果音と、ゆったりした BGM (ファイル不要)
import { G } from './game.js';

const SCALES = {
  '䥚': [0, 2, 4, 7, 9],
  '壞': [0, 3, 5, 7, 10],
  '𢜤': [0, 2, 4, 6, 9],
  '𡻦': [0, 2, 3, 7, 8],
};

export class Audio {
  constructor() {
    this.ctx = null;
    this.bgmOn = false;
    this.nextNote = 0;
    this.step = 0;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch {
      return;
    }
    const c = this.ctx;
    this.master = c.createGain();
    this.master.connect(c.destination);
    this.se = c.createGain();
    this.se.connect(this.master);
    this.bgm = c.createGain();
    this.bgm.connect(this.master);
    // 残響のかわりのディレイ
    this.delay = c.createDelay(1);
    this.delay.delayTime.value = 0.32;
    this.fb = c.createGain();
    this.fb.gain.value = 0.32;
    this.delay.connect(this.fb);
    this.fb.connect(this.delay);
    this.delay.connect(this.bgm);
    this.noise = c.createBuffer(1, c.sampleRate * 0.5, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.applySettings();
  }

  applySettings() {
    if (!this.ctx) return;
    const s = G.save.data.settings;
    this.master.gain.value = s.sound ? 1 : 0;
    this.se.gain.value = s.se * 0.6;
    this.bgm.gain.value = s.bgm * 0.25;
  }

  tone(freq, dur, { type = 'sine', vol = 0.3, slide = 0, attack = 0.005, out = null, at = 0 } = {}) {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime + at;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(out || this.se);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  hiss(dur, { vol = 0.2, freq = 1200, q = 1, at = 0 } = {}) {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime + at;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f);
    f.connect(g);
    g.connect(this.se);
    s.start(t);
    s.stop(t + dur + 0.05);
  }

  sfx(name) {
    if (!this.ctx || !G.save.data.settings.sound) return;
    switch (name) {
      case 'jump': this.tone(380, 0.16, { type: 'square', vol: 0.08, slide: 2 }); break;
      case 'jump2': this.tone(560, 0.2, { type: 'square', vol: 0.08, slide: 2.2 }); break;
      case 'hop': this.tone(500, 0.5, { type: 'triangle', vol: 0.15, slide: 2.5 }); this.tone(750, 0.4, { type: 'sine', vol: 0.1, slide: 2, at: 0.1 }); break;
      case 'land': this.hiss(0.08, { vol: 0.12, freq: 400 }); break;
      case 'super': [0, 4, 7, 12, 16].forEach((n, i) => this.tone(440 * 2 ** (n / 12), 0.5, { type: 'triangle', vol: 0.12, at: i * 0.07 })); this.hiss(1.4, { vol: 0.08, freq: 2500, q: 0.5 }); break;
      case 'swing': this.hiss(0.1, { vol: 0.18, freq: 2200, q: 2 }); break;
      case 'shoot': this.tone(900, 0.12, { type: 'sawtooth', vol: 0.05, slide: 0.4 }); break;
      case 'beam': this.tone(300, 0.35, { type: 'sawtooth', vol: 0.07, slide: 3 }); break;
      case 'whoosh': this.hiss(0.3, { vol: 0.2, freq: 900, q: 0.8 }); break;
      case 'boom': this.tone(120, 0.4, { type: 'sine', vol: 0.3, slide: 0.4 }); this.hiss(0.3, { vol: 0.2, freq: 300 }); break;
      case 'zap': this.tone(1200, 0.2, { type: 'square', vol: 0.06, slide: 0.3 }); break;
      case 'magic': [0, 5, 9].forEach((n, i) => this.tone(660 * 2 ** (n / 12), 0.3, { type: 'sine', vol: 0.08, at: i * 0.05 })); break;
      case 'buff': [0, 4, 7].forEach((n, i) => this.tone(520 * 2 ** (n / 12), 0.35, { type: 'triangle', vol: 0.1, at: i * 0.06 })); break;
      case 'heal': [0, 7, 12].forEach((n, i) => this.tone(600 * 2 ** (n / 12), 0.4, { type: 'sine', vol: 0.1, at: i * 0.08 })); break;
      case 'ult': this.tone(110, 1.2, { type: 'sawtooth', vol: 0.12, slide: 4 }); this.hiss(1, { vol: 0.15, freq: 800, q: 0.5 }); break;
      case 'hit': this.tone(220, 0.08, { type: 'square', vol: 0.06, slide: 0.5 }); break;
      case 'crit': this.tone(330, 0.15, { type: 'square', vol: 0.09, slide: 0.4 }); this.hiss(0.1, { vol: 0.12, freq: 3000 }); break;
      case 'hurt': this.tone(160, 0.2, { type: 'sawtooth', vol: 0.12, slide: 0.5 }); break;
      case 'down': [0, -3, -7].forEach((n, i) => this.tone(330 * 2 ** (n / 12), 0.5, { type: 'triangle', vol: 0.12, at: i * 0.18 })); break;
      case 'levelup': [0, 4, 7, 12, 7, 12, 16].forEach((n, i) => this.tone(523 * 2 ** (n / 12), 0.3, { type: 'square', vol: 0.07, at: i * 0.08 })); break;
      case 'quest': [0, 4, 7, 12].forEach((n, i) => this.tone(587 * 2 ** (n / 12), 0.35, { type: 'triangle', vol: 0.1, at: i * 0.09 })); break;
      case 'coin': this.tone(988, 0.08, { type: 'square', vol: 0.06 }); this.tone(1319, 0.25, { type: 'square', vol: 0.06, at: 0.07 }); break;
      case 'rare': [0, 7, 12, 19, 24].forEach((n, i) => this.tone(659 * 2 ** (n / 12), 0.4, { type: 'triangle', vol: 0.09, at: i * 0.06 })); break;
      case 'ui': this.tone(740, 0.06, { type: 'sine', vol: 0.08 }); break;
      case 'warn': this.tone(440, 0.2, { type: 'square', vol: 0.06 }); this.tone(440, 0.2, { type: 'square', vol: 0.06, at: 0.25 }); break;
    }
  }

  // BGM: 世界団ごとの音階で、ゆっくりした分散和音
  updateBgm() {
    const c = this.ctx;
    if (!c || !G.save.data.settings.sound || G.save.data.settings.bgm <= 0) return;
    const now = c.currentTime;
    if (this.nextNote < now) this.nextNote = now + 0.1;
    const scale = SCALES[G.danId] || SCALES['䥚'];
    const root = 220 * 2 ** (((G.planet?.w.num || 0) % 5) / 12);
    const fight = G.combat?.inCombat();
    const beat = fight ? 0.22 : 0.42;
    while (this.nextNote < now + 0.5) {
      const st = this.step++;
      const deg = scale[(st * 3 + Math.floor(st / 8)) % scale.length];
      const oct = st % 8 === 0 ? 0 : st % 3 === 0 ? 2 : 1;
      const f = root * 2 ** (deg / 12) * 2 ** (oct - 1);
      const at = this.nextNote - now;
      this.tone(f * 2, beat * 2.2, { type: 'triangle', vol: 0.05, attack: 0.02, out: this.bgm, at });
      this.tone(f * 2, beat * 2.2, { type: 'sine', vol: 0.03, attack: 0.02, out: this.delay, at });
      if (st % 8 === 0) this.tone(root / 2, beat * 8, { type: 'sine', vol: 0.06, attack: 0.3, out: this.bgm, at });
      this.nextNote += beat;
    }
  }
}
