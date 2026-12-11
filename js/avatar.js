// キャラの見た目 (自分・他のプレイヤー・住人で共通)
// 立ち絵があるキャラは立ち絵、ないキャラは漢字メダル + 小さな足
import * as THREE from '../vendor/three.module.min.js';
import { charTexture, shadowTexture, textSprite, disposeSprite, hpBarSprite } from './sprites.js';
import { solidColor } from './util.js';

const UP = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion();

export class Avatar {
  constructor(char, { name = '', sub = '', nameColor = '#ffffff', hp = false, labelScale = 1.5 } = {}) {
    this.group = new THREE.Group();
    this.body = new THREE.Group();
    this.group.add(this.body);
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.9, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }));
    this.shadow.position.y = 0.06;
    this.shadow.renderOrder = 1;
    this.group.add(this.shadow);
    this.labelScale = labelScale;
    this.nameColor = nameColor;
    this.t = Math.random() * 10;
    this.face = 1;
    this.spin = 0;
    this.squash = 0;
    this.feet = [];
    if (hp) {
      this.hpBar = hpBarSprite(1.8, '#5aff8a');
      this.group.add(this.hpBar);
    }
    this.setChar(char);
    this.setName(name, sub);
  }

  setChar(char) {
    this.char = char;
    if (this.sprite) {
      this.body.remove(this.sprite);
      this.sprite.material.map?.dispose();
      this.sprite.material.dispose();
    }
    for (const f of this.feet) this.body.remove(f);
    this.feet = [];
    const entry = charTexture(char);
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, alphaTest: 0.08 }));
    this.sprite.center.set(0.5, 0);
    this.body.add(this.sprite);
    const apply = (e) => {
      if (this.char !== char) return;
      const tex = e.tex.clone();
      tex.needsUpdate = true;
      tex.wrapS = THREE.RepeatWrapping;
      this.sprite.material.map?.dispose();
      this.sprite.material.map = tex;
      this.sprite.material.needsUpdate = true;
      this.portrait = e.portrait;
      this.aspect = e.aspect;
      this.applyScale();
      for (const f of this.feet) f.visible = !e.portrait;
    };
    apply(entry);
    if (!entry.portrait && char.img) entry.listeners.push(apply);
    // 足 (メダルのとき)
    const footCol = solidColor(char.colors?.[2] || char.colors?.[1], '#555555');
    for (const x of [-0.32, 0.32]) {
      const f = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), new THREE.MeshLambertMaterial({ color: footCol }));
      f.scale.set(1, 0.6, 1.3);
      f.position.set(x, 0.12, 0);
      f.visible = !this.portrait;
      this.body.add(f);
      this.feet.push(f);
    }
    this.applyScale();
  }

  applyScale() {
    const h = this.portrait ? 2.6 : 1.7;
    const w = this.portrait ? h * (this.aspect || 1) : 1.7;
    this.baseW = w;
    this.baseH = h;
    this.sprite.position.y = this.portrait ? 0 : 0.18;
    this.sprite.scale.set(w * this.face, h, 1);
    if (this.label) this.label.position.y = h + 0.75;
    if (this.hpBar) this.hpBar.position.y = h + 0.3;
  }

  setName(name, sub = '') {
    if (this.label) {
      this.group.remove(this.label);
      disposeSprite(this.label);
      this.label = null;
    }
    if (!name) return;
    const lines = [{ t: name, size: 26, color: this.nameColor }];
    if (sub) lines.push({ t: sub, size: 18, color: '#d8e6ff', weight: 500 });
    this.label = textSprite(lines, { scale: this.labelScale, bg: 'rgba(8,10,28,.5)' });
    this.label.position.y = (this.baseH || 2) + 0.75;
    this.group.add(this.label);
  }

  setHp(r) {
    this.hpBar?.userData.update(r);
  }

  say(text, sec = 5) {
    if (this.bubble) {
      this.group.remove(this.bubble);
      disposeSprite(this.bubble);
    }
    this.bubble = textSprite([{ t: text.length > 24 ? text.slice(0, 23) + '…' : text, size: 24, color: '#222', weight: 800 }], { scale: 1.5, bg: 'rgba(255,255,255,.92)' });
    this.bubble.position.y = (this.baseH || 2) + 1.7;
    this.group.add(this.bubble);
    this.bubbleUntil = performance.now() + sec * 1000;
  }

  // pos: 足の位置, up: その場の上向き
  place(pos, up) {
    this.group.position.copy(pos);
    _q.setFromUnitVectors(UP, up);
    this.group.quaternion.copy(_q);
  }

  // moving: 歩いているか, air: 空中か, dirSign: 右向き=1 左向き=-1 (0なら維持)
  animate(dt, moving, air, dirSign = 0, height = 0) {
    this.t += dt;
    if (dirSign) this.face = dirSign > 0 ? 1 : -1;
    this.squash = Math.max(0, this.squash - dt * 4);
    const bob = moving && !air ? Math.abs(Math.sin(this.t * 11)) * 0.18 : 0;
    const breathe = !moving && !air ? Math.sin(this.t * 2.2) * 0.025 : 0;
    const sq = this.squash;
    this.sprite.position.y = (this.portrait ? 0 : 0.18) + bob;
    const sx = (1 + sq * 0.25 - breathe) * this.baseW * this.face, sy = (1 - sq * 0.25 + breathe) * this.baseH;
    this.sprite.scale.set(sx, sy, 1);
    this.spin = Math.max(0, this.spin - dt);
    this.sprite.material.rotation = this.spin > 0 ? this.spin * 12 : 0;
    for (let i = 0; i < this.feet.length; i++) {
      const f = this.feet[i];
      f.position.y = 0.12 + (moving && !air ? Math.max(0, Math.sin(this.t * 11 + i * Math.PI)) * 0.2 : 0);
    }
    // 影: 空中では小さく薄く
    const s = Math.max(0.35, 1 - height * 0.12);
    this.shadow.scale.setScalar(s);
    this.shadow.position.y = 0.06 - height;
    this.shadow.material.opacity = s;
    if (this.bubble && performance.now() > this.bubbleUntil) {
      this.group.remove(this.bubble);
      disposeSprite(this.bubble);
      this.bubble = null;
    }
  }

  land() {
    this.squash = 1;
  }

  dispose() {
    this.sprite.material.map?.dispose();
    this.sprite.material.dispose();
    if (this.label) disposeSprite(this.label);
    if (this.bubble) disposeSprite(this.bubble);
    if (this.hpBar) disposeSprite(this.hpBar);
    this.shadow.geometry.dispose();
    this.shadow.material.dispose();
    for (const f of this.feet) {
      f.geometry.dispose();
      f.material.dispose();
    }
  }
}
