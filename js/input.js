// 操作: キーボード・マウス (PC) と、仮想スティック・ボタン (スマホ)
import { G } from './game.js';
import { clamp, isTouch } from './util.js';

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.move = { x: 0, y: 0 };
    this.look = { x: 0, y: 0 };
    this.zoom = 0;
    this.stick = { x: 0, y: 0, id: null, ox: 0, oy: 0 };
    this.touch = isTouch();
    this.typing = false;
    this.bind();
  }

  takeLook() {
    const k = { x: this.look.x, y: this.look.y };
    this.look.x = 0;
    this.look.y = 0;
    // キーでの回転
    if (!this.typing) {
      const rot = (this.keys.has('KeyQ') ? -1 : 0) + (this.keys.has('KeyE') ? 1 : 0);
      k.x += rot * 0.035;
    }
    return k;
  }
  takeZoom() {
    let z = this.zoom;
    this.zoom = 0;
    if (!this.typing) {
      if (this.keys.has('Equal') || this.keys.has('NumpadAdd')) z -= 0.02;
      if (this.keys.has('Minus') || this.keys.has('NumpadSubtract')) z += 0.02;
    }
    return z;
  }

  updateMove() {
    if (this.typing || G.paused) {
      this.move.x = this.move.y = 0;
      return;
    }
    let x = 0, y = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) y += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) y -= 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    if (this.stick.id != null) {
      x = this.stick.x;
      y = this.stick.y;
    }
    // ゲームパッド
    const gp = navigator.getGamepads?.()[0];
    if (gp) {
      const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
      if (Math.hypot(ax, ay) > 0.18) {
        x = ax;
        y = -ay;
      }
      const rx = gp.axes[2] || 0, ry = gp.axes[3] || 0;
      if (Math.abs(rx) > 0.18) this.look.x += rx * 0.05;
      if (Math.abs(ry) > 0.18) this.look.y += ry * 0.03;
      this.pad(gp);
    }
    const l = Math.hypot(x, y);
    if (l > 1) {
      x /= l;
      y /= l;
    }
    this.move.x = x;
    this.move.y = y;
  }

  pad(gp) {
    const prev = this.prevPad || [];
    const pressed = (i) => gp.buttons[i]?.pressed && !prev[i];
    if (pressed(0)) G.player.jump();
    if (pressed(2)) G.combat.use(0);
    if (pressed(3)) G.combat.use(1);
    if (pressed(1)) G.combat.use(2);
    if (pressed(4)) G.combat.use(3);
    if (pressed(5)) G.combat.use(4);
    if (pressed(6)) G.combat.usePotion();
    if (pressed(7)) G.game.interact();
    if (pressed(9)) G.ui.toggleMenu();
    this.prevPad = gp.buttons.map((b) => b.pressed);
  }

  bind() {
    addEventListener('keydown', (e) => {
      if (this.typing) {
        if (e.code === 'Escape') G.ui.closeChat();
        return;
      }
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
      this.keys.add(e.code);
      if (e.repeat) return;
      const inGame = G.player && !G.ui?.overlayOpen();
      switch (e.code) {
        case 'Space':
          e.preventDefault();
          if (inGame) G.player.jump();
          break;
        case 'KeyJ':
          if (inGame) G.combat.use(0);
          break;
        case 'Digit1':
        case 'KeyK':
          if (inGame) G.combat.use(1);
          break;
        case 'Digit2':
        case 'KeyL':
          if (inGame) G.combat.use(2);
          break;
        case 'Digit3':
        case 'KeyU':
          if (inGame) G.combat.use(3);
          break;
        case 'Digit4':
        case 'KeyI':
          if (inGame) G.combat.use(4);
          break;
        case 'KeyR':
          if (inGame) G.combat.usePotion();
          break;
        case 'KeyF':
          if (inGame) G.game.interact();
          break;
        case 'Tab':
          e.preventDefault();
          if (inGame) G.combat.cycleTarget();
          break;
        case 'Enter':
          e.preventDefault();
          if (G.player) G.ui.openChat();
          break;
        case 'Escape':
          G.ui?.escape();
          break;
        case 'KeyM':
          if (G.player) G.ui.openMap();
          break;
        case 'KeyC':
          if (G.player) G.ui.openCharSelect();
          break;
        case 'KeyB':
          if (G.player) G.ui.openMenu('equip');
          break;
        case 'KeyO':
          if (G.player) G.ui.openMenu('quest');
          break;
        case 'KeyH':
          if (G.player) G.ui.toggleHud();
          break;
      }
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());

    // マウス: ドラッグで視点、クリックで攻撃/ターゲット、ホイールでズーム
    const c = this.canvas;
    let down = null;
    c.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') return;
      down = { x: e.clientX, y: e.clientY, moved: 0, b: e.button };
      c.setPointerCapture(e.pointerId);
    });
    c.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' || !down) return;
      const dx = e.movementX ?? 0, dy = e.movementY ?? 0;
      down.moved += Math.abs(dx) + Math.abs(dy);
      if (down.moved > 4) {
        this.look.x += dx * 0.006;
        this.look.y += dy * 0.004;
      }
    });
    c.addEventListener('pointerup', (e) => {
      if (e.pointerType === 'touch' || !down) return;
      if (down.moved <= 4 && !G.ui?.overlayOpen()) {
        const picked = G.game.pick(e.clientX, e.clientY);
        if (!picked && down.b === 0) G.combat.use(0);
      }
      down = null;
    });
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoom += clamp(e.deltaY, -100, 100) * 0.0012;
    }, { passive: false });

    // タッチ: 左半分=スティック、右半分=視点 (2本指でズーム)
    const touches = new Map();
    let pinch = null;
    const stickEl = document.getElementById('stick');
    const knob = document.getElementById('stick-knob');
    c.addEventListener('touchstart', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.clientX < innerWidth * 0.45 && this.stick.id == null) {
          this.stick.id = t.identifier;
          this.stick.ox = t.clientX;
          this.stick.oy = t.clientY;
          this.stick.x = this.stick.y = 0;
          if (stickEl) {
            stickEl.style.display = 'block';
            stickEl.style.left = `${t.clientX}px`;
            stickEl.style.top = `${t.clientY}px`;
            knob.style.transform = 'translate(-50%,-50%)';
          }
        } else {
          touches.set(t.identifier, { x: t.clientX, y: t.clientY, sx: t.clientX, sy: t.clientY, t: performance.now() });
        }
      }
      if (touches.size === 2) {
        const [a, b] = [...touches.values()];
        pinch = Math.hypot(a.x - b.x, a.y - b.y);
      }
    }, { passive: false });
    c.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.identifier === this.stick.id) {
          const dx = t.clientX - this.stick.ox, dy = t.clientY - this.stick.oy;
          const R = 55;
          const l = Math.hypot(dx, dy);
          const k = l > R ? R / l : 1;
          this.stick.x = (dx * k) / R;
          this.stick.y = (-dy * k) / R;
          if (knob) knob.style.transform = `translate(calc(-50% + ${dx * k}px), calc(-50% + ${dy * k}px))`;
          continue;
        }
        const p = touches.get(t.identifier);
        if (!p) continue;
        if (touches.size === 1) {
          this.look.x += (t.clientX - p.x) * 0.008;
          this.look.y += (t.clientY - p.y) * 0.006;
        }
        p.x = t.clientX;
        p.y = t.clientY;
      }
      if (touches.size === 2 && pinch) {
        const [a, b] = [...touches.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        this.zoom += (pinch - d) * 0.004;
        pinch = d;
      }
    }, { passive: false });
    const end = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.stick.id) {
          this.stick.id = null;
          this.stick.x = this.stick.y = 0;
          if (stickEl) stickEl.style.display = 'none';
          continue;
        }
        const p = touches.get(t.identifier);
        if (p && performance.now() - p.t < 250 && Math.hypot(p.x - p.sx, p.y - p.sy) < 10) G.game.pick(p.x, p.y);
        touches.delete(t.identifier);
      }
      if (touches.size < 2) pinch = null;
    };
    c.addEventListener('touchend', end);
    c.addEventListener('touchcancel', end);

    // 画面のボタン (スマホ・PC 共通)
    const hold = (el, fn) => {
      if (!el) return;
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        fn();
        el.classList.add('pressed');
      });
      el.addEventListener('pointerup', () => el.classList.remove('pressed'));
      el.addEventListener('pointerleave', () => el.classList.remove('pressed'));
    };
    document.querySelectorAll('[data-skill]').forEach((el) => hold(el, () => G.combat.use(Number(el.dataset.skill))));
    hold(document.getElementById('btn-jump'), () => G.player.jump());
    hold(document.getElementById('btn-potion'), () => G.combat.usePotion());
    hold(document.getElementById('btn-act'), () => G.game.interact());
    hold(document.getElementById('btn-target'), () => G.combat.cycleTarget());
  }
}
