import * as THREE from 'three';
import { settings } from './settings.js';

// A1 scene: a calm dusk room for the memory game. Nothing in it competes with the tiles: a soft gradient sky with a few faint
// stars, a dark floor with a gentle pool of light under the play area, and fog that fades the far floor into the sky.
// 1 three.js unit = 1 meter. Palette (shared with the tiles, the glass panel and the buttons):
export const PALETTE = {
  night: '#0c1029', dusk: '#1d2452', haze: '#3c3b6e',   // sky, top to horizon
  floor: 0x161b38,
  cream: '#f7f3ea', ink: '#1d2140',                    // tile faces and their text
  gold: '#f4c86a', teal: '#6fdcc6', rose: '#ef7b8b',   // accents: tile backs, success / progress, exit
};

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const skyTexture = () => canvasTexture(1024, 512, (g, w, h) => {
  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, PALETTE.night); grad.addColorStop(0.38, PALETTE.dusk); grad.addColorStop(0.5, PALETTE.haze); grad.addColorStop(1, PALETTE.night);
  g.fillStyle = grad; g.fillRect(0, 0, w, h);
  let s = 7;   // fixed seed: the same stars on every load
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 140; i++) {
    const y = rnd() * h * 0.42;   // upper sky only
    g.fillStyle = `rgba(255,255,255,${(0.25 + rnd() * 0.5) * (1 - y / (h * 0.45))})`;
    g.fillRect(rnd() * w, y, 1.5, 1.5);
  }
});

// Floor: dark, with a soft lighter pool under the tiles and the start position (it shows where to stand and where to look).
const floorTexture = () => canvasTexture(512, 512, (g, w, h) => {
  g.fillStyle = '#161b38'; g.fillRect(0, 0, w, h);
  const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w * 0.07);   // 0.07 x 60 m = a pool about 4 m across
  r.addColorStop(0, 'rgba(120,130,200,0.35)'); r.addColorStop(1, 'rgba(120,130,200,0)');
  g.fillStyle = r; g.fillRect(0, 0, w, h);
});

export function createEnvironment(scene) {
  scene.fog = new THREE.Fog(PALETTE.haze, 12, 30);   // the floor fades fully into the sky's horizon colour at its 30 m edge
  scene.add(new THREE.HemisphereLight(0xc4ccff, 0x1a1530, 1.3));   // cool sky light from above, dark violet bounce from below
  const key = new THREE.DirectionalLight(0xffe2c0, 1.2);           // one warm key light from the front right (no shadows: nothing casts one worth seeing)
  key.position.set(3, 6, 4);
  scene.add(key);

  const floorMat = new THREE.MeshStandardMaterial({ map: floorTexture(), roughness: 1 });
  // A 60 m disc centred 1.6 m ahead, so the pool of light at the texture centre lies between Home and the tiles.
  const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 64).rotateX(-Math.PI / 2), floorMat);
  floor.position.z = -1.6;
  scene.add(floor);

  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(90, 32, 16),
    new THREE.MeshBasicMaterial({ map: skyTexture(), side: THREE.BackSide, depthWrite: false, fog: false }));
  sky.renderOrder = -1;
  scene.add(sky);

  // High contrast: a near-black floor so the tiles and the panel stand out.
  function setContrast(on) { floorMat.color.setHex(on ? 0x333333 : 0xffffff); }
  setContrast(settings.contrast);

  return { floor, setContrast };
}
