import * as THREE from 'three';
import { settings, onChange } from './settings.js';
import { PALETTE } from './scene.js';

// Gaze-activated 3D UI pieces: a rounded glass button (used by the game, the settings panel and the safe-harbor dock) and the
// teleport pads. Every button is a "target" for GazeSystem.

const css = (c) => (typeof c === 'number' ? '#' + c.toString(16).padStart(6, '0') : c);
export const GLASS = { base: 'rgba(255,255,255,0.14)', hover: 'rgba(111,220,198,0.55)' };   // the default button look

// A button is one plane with a canvas texture: rounded translucent fill, thin light border, white label.
// colors: { base, hover } as CSS colors or hex numbers. In contrast mode every button is opaque black with a thick white frame
// (yellow on hover). safe: true marks a safe-harbor target (see gaze.js and safe.js): it still works when gaze is off or paused.
export class Button3D {
  constructor({ label, w = 0.56, h = 0.3, onActivate, colors = GLASS, safe = false }) {
    this.colors = colors; this.hover = false; this.label = '';
    this.canvas = document.createElement('canvas');
    this.canvas.width = 512; this.canvas.height = Math.round(512 * h / w);
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthWrite: false }));
    this.group = new THREE.Group();
    this.group.add(this.mesh);
    this.group.userData.target = { label: '', onActivate, safe, setHover: (on) => { this.hover = on; this.look(); } };
    this.setLabel(label);
    onChange((key) => { if (key === 'contrast' || key === 'reducedMotion') this.look(); });
  }
  look() {
    this.draw();
    this.group.scale.setScalar(this.hover && !settings.reducedMotion ? 1.06 : 1);
  }
  setLabel(text) {
    this.label = text;
    this.group.userData.target.label = text.replace('\n', ' ');
    this.draw();
  }
  draw() {
    const c = this.canvas, g = c.getContext('2d'), hi = settings.contrast;
    const W = c.width, H = c.height, lw = hi ? 14 : 4, r = Math.min(W, H) * 0.28;
    g.clearRect(0, 0, W, H);
    g.beginPath(); g.roundRect(lw / 2, lw / 2, W - lw, H - lw, r);
    g.fillStyle = hi ? '#000000' : css(this.hover ? this.colors.hover : this.colors.base); g.fill();
    g.lineWidth = lw;
    g.strokeStyle = hi ? (this.hover ? '#ffeb3b' : '#ffffff') : (this.hover ? PALETTE.teal : 'rgba(255,255,255,0.45)'); g.stroke();
    const lines = this.label.split('\n');
    const px = Math.round(H * (lines.length > 1 ? 0.32 : 0.42));
    g.fillStyle = '#ffffff'; g.font = `bold ${px}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    lines.forEach((l, i) => g.fillText(l, W / 2, H / 2 + (i - (lines.length - 1) / 2) * px * 1.1, W - 40));
    this.tex.needsUpdate = true;
  }
}

// Teleport pads: gaze at a pad to blink-teleport onto it. The pad you stand on is hidden. Two spots: Home (the start) and a
// closer spot between the tiles and the panel (larger tiles and text for a visitor who wants to read them from nearer).
// Each pad is 2.25 m from the other, so it is seen about 35 degrees below eye level: above the safe-harbor dock (45 degrees
// down, safe.js), which would otherwise catch the gaze ray before it reaches the pad.
export function createPads({ scene, gaze, comfort }) {
  const spots = [[1.2, -1.9, 'Closer pad'], [0, 0, 'Home pad']];   // [x, z, label]; the last spot is Home
  const group = new THREE.Group();
  scene.add(group);
  const pads = spots.map(([x, z, label]) => {
    const pad = new THREE.Group();
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.04, 48),
      new THREE.MeshStandardMaterial({ color: PALETTE.teal, emissive: 0x1d5c52, transparent: true, opacity: 0.8 }));
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.02, 8, 48).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: PALETTE.cream }));
    let hover = false;
    // Contrast mode: opaque yellow pad with a thick black rim (white when hovered) instead of translucent teal with a cream rim.
    const paint = () => {
      const hi = settings.contrast;
      disc.material.color.set(hover ? (hi ? '#ffffff' : PALETTE.gold) : (hi ? '#ffeb3b' : PALETTE.teal));
      disc.material.emissive.setHex(hi ? 0x000000 : 0x1d5c52);
      disc.material.opacity = hi ? 1 : 0.8;
      rim.material.color.set(hi ? '#000000' : PALETTE.cream);
      rim.scale.set(1, hi ? 3 : 1, 1);
    };
    onChange((k) => { if (k === 'contrast') paint(); });
    rim.position.y = 0.02;
    pad.add(disc, rim);
    pad.position.set(x, 0.02, z);
    pad.userData.spot = new THREE.Vector3(x, 0, z);
    pad.userData.target = {
      label,
      onActivate: () => { comfort.teleportTo(pad.userData.spot); current = pad; sync(); },
      setHover: (on) => { hover = on; paint(); },
    };
    paint();
    group.add(pad); gaze.add(pad);
    return pad;
  });
  let current = pads[pads.length - 1];
  function sync() { pads.forEach((p) => { p.visible = p !== current; }); }
  function applyScale() { pads.forEach((p) => p.scale.set(settings.targetScale, 1, settings.targetScale)); }
  onChange((k) => { if (k === 'targetScale') applyScale(); });
  sync(); applyScale();
  return {
    group, pads,
    home() { comfort.teleportTo(pads[pads.length - 1].userData.spot); current = pads[pads.length - 1]; sync(); },
  };
}
