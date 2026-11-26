import * as THREE from 'three';
import { settings, set, onChange, reset, effectiveTurnMode } from './settings.js';
import { Button3D, GLASS } from './menu.js';
import { PALETTE } from './scene.js';
import { applyPreset, presetNames } from './my-comfort.js';

// The ONE settings panel (A1): a frosted-glass card in the scene, to the right of the tiles, that faces the visitor.
// Every setting is a gaze button, so it works in mono, stereo and a headset without a controller, touch or key.
// Four pages (Gaze, Comfort, Access, Viewer) keep each page short, so every button stays large (about 3.5 deg from Home).
// Static text (title, row names, values) is drawn on the card's canvas; the buttons are Button3D planes just in front of it.
const W = 1.9, TOP = 0.82, BOTTOM = -1.22, H = TOP - BOTTOM;   // meters, in panel space
const PX = 560;                                                // canvas pixels per meter
const BH = 0.21;                                               // button height: 3.6 deg from Home at 3.3 m (the minimum is 3)
const ROW_Y = [0.2, -0.05, -0.3, -0.55, -0.8];
const TAB_Y = 0.47, RESET_Y = -1.08;
const SELECTED = { base: 'rgba(111,220,198,0.45)', hover: 'rgba(111,220,198,0.7)' };
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const onOff = (v) => (v ? 'On' : 'Off');

export function createSettingsPanel({ scene, gaze, actions }) {
  const group = new THREE.Group();
  group.position.set(2.7, 1.7, -1.9);   // right of the tiles, clear of them even at Target size 1.6
  scene.add(group);

  let presetName = '', lastTrial = '—';
  const step = (key, d, lo, hi, digits = 1) => set(key, +clamp(settings[key] + d, lo, hi).toFixed(digits));
  const stepIpd = (d) => set('ipd', clamp(Math.round(settings.ipd * 1000) + d, 40, 90) / 1000);   // 3 mm steps: 55 ... 64 ... 70 reachable
  const VIGNETTE = { off: 'Off', motion: 'During motion', always: 'Always' };

  // Row kinds: stepper (- value +), one wide button, or two buttons. b(x, w, text, action, caption) describes one button;
  // caption (optional) is what the "[chime] ..." caption reads after the action, e.g. "Dwell time 0.9 s".
  const b = (x, w, text, action, caption) => ({ x, w, text, action, caption });
  const stepper = (name, value, dec, inc) => ({ name, value, buttons: [
    b(0.12, 0.26, () => '−', dec, () => `${name} ${value()}`), b(0.74, 0.26, () => '+', inc, () => `${name} ${value()}`)] });
  const wide = (name, text, action) => ({ name, buttons: [b(0.43, 0.88, text, action, () => `${name}: ${text()}`)] });
  const pair = (name, left, right) => ({ name, buttons: [b(0.2, 0.42, ...left), b(0.66, 0.42, ...right)] });

  const pages = {
    Gaze: [
      stepper('Dwell time', () => `${settings.dwell.toFixed(1)} s`, () => step('dwell', -0.1, 0.5, 3), () => step('dwell', 0.1, 0.5, 3)),
      stepper('Target size', () => `${settings.targetScale.toFixed(1)}x`, () => step('targetScale', -0.1, 0.8, 1.6), () => step('targetScale', 0.1, 0.8, 1.6)),
      wide('Gaze trial', () => 'Start 10-target trial', () => actions.startTrial()),
      { name: 'Last trial', value: () => lastTrial, buttons: [] },
    ],
    Comfort: [
      wide('Preset', () => presetName || 'None', () => {
        presetName = presetNames[(presetNames.indexOf(presetName) + 1) % presetNames.length];
        applyPreset(presetName);
      }),
      wide('Vignette', () => VIGNETTE[settings.vignette], () => {
        const k = Object.keys(VIGNETTE); set('vignette', k[(k.indexOf(settings.vignette) + 1) % k.length]);
      }),
      wide('Turning', () => (settings.reducedMotion && settings.turnMode === 'smooth' ? 'Snap (reduced motion)' : effectiveTurnMode() === 'snap' ? 'Snap' : 'Smooth'),
        () => set('turnMode', settings.turnMode === 'snap' ? 'smooth' : 'snap')),
      stepper('Turn angle', () => `${settings.snapAngle}°`, () => step('snapAngle', -15, 15, 90, 0), () => step('snapAngle', 15, 15, 90, 0)),
      pair('Turn now', [() => '◀ Left', () => actions.turn(-1), () => 'Turn left'], [() => 'Right ▶', () => actions.turn(1), () => 'Turn right']),
    ],
    Access: [
      wide('High contrast', () => onOff(settings.contrast), () => set('contrast', !settings.contrast)),
      wide('Reduced motion', () => onOff(settings.reducedMotion), () => set('reducedMotion', !settings.reducedMotion)),
      pair('Seated', [() => onOff(settings.seated), () => set('seated', !settings.seated), () => `Seated: ${onOff(settings.seated)}`],
        [() => 'Reset height', () => actions.resetHeight(), () => 'Reset height']),
      pair('Sound', [() => `Sound ${onOff(settings.audio).toLowerCase()}`, () => set('audio', !settings.audio), () => `Sound: ${onOff(settings.audio)}`],
        [() => `Captions ${onOff(settings.captions).toLowerCase()}`, () => set('captions', !settings.captions), () => `Captions: ${onOff(settings.captions)}`]),
      stepper('Volume', () => settings.volume.toFixed(1), () => step('volume', -0.1, 0, 1), () => step('volume', 0.1, 0, 1)),
    ],
    Viewer: [
      stepper('IPD', () => `${Math.round(settings.ipd * 1000)} mm`, () => stepIpd(-3), () => stepIpd(3)),
      wide('Viewer fit', () => onOff(settings.viewerFit), () => set('viewerFit', !settings.viewerFit)),
      stepper('Lens spacing', () => `${settings.lensSpacing} mm`, () => step('lensSpacing', -1, 50, 75, 0), () => step('lensSpacing', 1, 50, 75, 0)),
      wide('Show FPS (developer)', () => onOff(settings.showFps), () => set('showFps', !settings.showFps)),
    ],
  };
  const names = Object.keys(pages);
  let page = names[0];

  // ---- Buttons ------------------------------------------------------------------------------------------------------
  const all = [];   // { btn, page, spec }
  const place = (btn, x, y) => { btn.group.position.set(x, y, 0.01); group.add(btn.group); };
  for (const name of names) {
    pages[name].forEach((row, r) => row.buttons.forEach((spec) => {
      const btn = new Button3D({ label: spec.text(), w: spec.w, h: BH, onActivate: () => spec.action() });
      place(btn, spec.x, ROW_Y[r]);
      all.push({ btn, page: name, spec });
    }));
  }
  const tabs = names.map((name, i) => {
    const btn = new Button3D({ label: name, w: 0.42, h: BH, onActivate: () => show(name) });
    place(btn, -0.69 + i * 0.46, TAB_Y);
    btn.group.userData.target.label = `${name} page`;
    gaze.add(btn.group);
    return { btn, name };
  });
  const resetBtn = new Button3D({ label: 'Reset settings', w: 0.66, h: BH, onActivate: () => { reset(); presetName = ''; refresh(); } });
  place(resetBtn, 0, RESET_Y);
  gaze.add(resetBtn.group);

  // ---- Card: a translucent rounded rectangle with a soft top highlight; the text of the current page -------------------
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(W * PX); canvas.height = Math.round(H * PX);
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const card = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  card.position.y = (TOP + BOTTOM) / 2;
  card.renderOrder = -1;   // drawn before its buttons from every viewing angle
  group.add(card);
  const cx = (x) => (x + W / 2) * PX, cy = (y) => (TOP - y) * PX;

  function drawCard() {
    const g = canvas.getContext('2d'), w = canvas.width, h = canvas.height, hi = settings.contrast;
    g.clearRect(0, 0, w, h);
    g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 72);
    if (hi) g.fillStyle = '#000000';
    else {
      const body = g.createLinearGradient(0, 0, 0, h);
      body.addColorStop(0, 'rgba(58,64,128,0.62)'); body.addColorStop(1, 'rgba(22,26,62,0.72)');
      g.fillStyle = body;
    }
    g.fill();
    if (!hi) {   // frosted highlight across the top third
      const shine = g.createLinearGradient(0, 0, 0, h * 0.35);
      shine.addColorStop(0, 'rgba(255,255,255,0.14)'); shine.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = shine; g.fill();
    }
    g.lineWidth = hi ? 10 : 3; g.strokeStyle = hi ? '#ffffff' : 'rgba(255,255,255,0.4)'; g.stroke();

    const text = hi ? '#ffffff' : '#e6e8ff', value = hi ? '#ffeb3b' : '#ffffff', soft = hi ? '#ffffff' : 'rgba(230,232,255,0.65)';
    g.textBaseline = 'middle';
    g.fillStyle = value; g.font = 'bold 64px sans-serif'; g.textAlign = 'left';
    g.fillText('Settings', cx(-0.84), cy(0.7));
    g.fillStyle = soft; g.font = '34px sans-serif'; g.textAlign = 'right';
    g.fillText('Look at a button until the ring fills', cx(0.86), cy(0.7), 0.95 * PX);
    g.strokeStyle = hi ? '#ffffff' : 'rgba(255,255,255,0.15)'; g.lineWidth = 2;
    for (const y of [0.34, -0.94]) { g.beginPath(); g.moveTo(cx(-0.84), cy(y)); g.lineTo(cx(0.86), cy(y)); g.stroke(); }

    pages[page].forEach((row, r) => {
      g.fillStyle = text; g.font = '48px sans-serif'; g.textAlign = 'left';
      g.fillText(row.name, cx(-0.84), cy(ROW_Y[r]), 0.8 * PX);
      if (row.value) {
        g.fillStyle = value; g.font = 'bold 52px sans-serif'; g.textAlign = 'center';
        g.fillText(row.value(), cx(0.43), cy(ROW_Y[r]), (row.buttons.length ? 0.34 : 0.88) * PX);   // between - and +, or across the row
      }
    });
    tex.needsUpdate = true;
  }

  // ---- Page switching and keeping every label in sync -----------------------------------------------------------------
  function show(name) {
    page = name;
    for (const { btn, page: p } of all) {
      btn.group.visible = p === page;
      if (p === page) gaze.add(btn.group); else gaze.remove(btn.group);   // only the visible page is a gaze target
    }
    tabs.forEach((t) => { t.btn.colors = t.name === page ? SELECTED : GLASS; t.btn.look(); });
    drawCard();
  }
  function refresh() {
    for (const { btn, spec } of all) {
      const label = spec.text();
      if (label !== btn.label) btn.setLabel(label);
      btn.group.userData.target.label = spec.caption ? spec.caption() : label;
    }
    group.scale.setScalar(settings.targetScale);
    drawCard();
  }
  onChange(refresh);
  refresh();
  show(page);

  const _v = new THREE.Vector3();
  return {
    group, show, refresh,
    get page() { return page; },
    buttons: Object.fromEntries([...tabs.map((t) => [t.name, t.btn]), ['reset', resetBtn]]),
    addResult(text, mean) {   // from the trial: shown on the Gaze page
      lastTrial = `${mean.toFixed(2)} s · dwell ${settings.dwell.toFixed(1)} · ${(4 * settings.targetScale).toFixed(1)}°`;
      console.info('[trial]', text);
      show('Gaze');
    },
    // Turn the card toward the viewer (yaw only), so it stays readable from the Closer pad.
    update(camera) {
      camera.getWorldPosition(_v);
      group.rotation.y = Math.atan2(_v.x - group.position.x, _v.z - group.position.z);
    },
  };
}
