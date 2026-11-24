import * as THREE from 'three';
import { settings } from './settings.js';

// Spatial audio with no audio files: the background music and the ping are generated in code as AudioBuffers.
// AudioListener on the camera + PositionalAudio on an object = Web Audio PannerNode (HRTF: direction cues for headphones) driven by the scene graph.

// Background music (A1): a calm, slow loop made in code, so there is no third-party track and no licence to worry about.
// Four slow chords (Fmaj7, Em7, Dm7, Cmaj7) on a soft pad, a low bass and a few bell notes, through a low-pass filter and a long
// generated reverb ("slowed + reverb" mood). Rendered once by an OfflineAudioContext; the reverb tail is folded back onto the start
// so the 16 s loop repeats with no seam.
const midi = (n) => 440 * 2 ** ((n - 69) / 12);
const CHORDS = [[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [48, 52, 55, 59]];
const BELLS = [[[0, 76], [2, 72]], [[0.5, 74], [2.5, 71]], [[0, 72], [2, 69]], [[1, 71], [3, 67]]];   // [beat time (s), note] per bar
async function makeMusic(sr) {
  const BAR = 4, LEN = BAR * CHORDS.length, TAIL = 5;
  const ctx = new OfflineAudioContext(1, (LEN + TAIL) * sr, sr);
  const ir = ctx.createBuffer(1, 3.5 * sr, sr), d = ir.getChannelData(0);
  let seed = 3;
  for (let i = 0; i < d.length; i++) { seed = (seed * 16807) % 2147483647; d[i] = (seed / 1073741824 - 1) * Math.exp(-i / sr * 1.6); }
  const reverb = ctx.createConvolver(); reverb.buffer = ir;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1600;
  const dry = ctx.createGain(); dry.gain.value = 0.5;
  const wet = ctx.createGain(); wet.gain.value = 0.35;
  lp.connect(dry).connect(ctx.destination);
  lp.connect(reverb).connect(wet).connect(ctx.destination);
  const note = (freq, t, dur, type, peak, attack, release, detune = 0) => {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq; o.detune.value = detune;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + attack); g.gain.setTargetAtTime(0, t + dur, release);
    o.connect(g).connect(lp); o.start(t); o.stop(t + dur + release * 6);
  };
  CHORDS.forEach((chord, i) => {
    const t = i * BAR;
    chord.forEach((n, k) => note(midi(n), t, BAR, 'triangle', 0.07, 1.2, 0.6, k % 2 ? 5 : -5));   // pad
    note(midi(chord[0] - 12), t, BAR, 'sine', 0.16, 0.4, 0.5);                                   // bass
    BELLS[i].forEach(([at, n]) => note(midi(n), t + at, 0.05, 'sine', 0.09, 0.01, 0.5));          // bell
  });
  const out = await ctx.startRendering();
  const all = out.getChannelData(0), n = LEN * sr;
  const loop = new AudioBuffer({ length: n, numberOfChannels: 1, sampleRate: sr }), l = loop.getChannelData(0);
  l.set(all.subarray(0, n));
  for (let i = n; i < all.length; i++) l[i - n] += all[i];   // fold the tail onto the start
  return loop;
}

function makePing(ctx) {
  const sr = ctx.sampleRate, len = Math.floor(sr * 0.35);
  const buf = ctx.createBuffer(1, len, sr), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) { const t = i / sr; d[i] = 0.5 * Math.exp(-t * 12) * Math.sin(2 * Math.PI * 880 * t); }
  return buf;
}

const BEARINGS = [
  [30, 'ahead'], [75, 'ahead and to the %'], [120, 'to the %'], [165, 'behind and to the %'], [181, 'behind you'],
];

export class SpatialAudio {
  constructor(camera, captions) {
    this.camera = camera; this.captions = captions;
    this.listener = new THREE.AudioListener();
    camera.add(this.listener);
    this.ctx = this.listener.context;
    this.source = null; this.mesh = null; this.pingSound = null;
    this._v = new THREE.Vector3(); this._lastCaption = ''; this._acc = 0;
    this.started = false;
  }

  // The music plays from an invisible point behind the tiles. A large reference distance and a low roll-off keep it at an even,
  // quiet level (0.35, under the game sounds) wherever the visitor stands, while it still comes from one direction.
  attach(mesh) {
    const a = new THREE.PositionalAudio(this.listener);
    a.setLoop(true);
    a.setVolume(0.35);
    a.setRefDistance(6);
    a.setRolloffFactor(0.5);
    a.setDistanceModel('inverse');
    a.panner.panningModel = 'HRTF';
    mesh.add(a);
    this.source = a; this.mesh = mesh;
    makeMusic(this.ctx.sampleRate).then((buf) => { a.setBuffer(buf); this.sync(); }).catch((e) => console.warn('music did not render', e));
    this.pingSound = new THREE.Audio(this.listener);
    this.pingSound.setBuffer(makePing(this.ctx));
  }

  // Call from a click/tap handler: browsers keep the AudioContext suspended until a user gesture.
  start() {
    this.ctx.resume();
    this.started = true;
    this.sync();
  }

  resume() { this.ctx.resume(); }

  // Apply on/off + volume from settings.
  sync() {
    this.listener.setMasterVolume(settings.volume);
    if (!this.source?.buffer || !this.started) return;   // the music may still be rendering
    if (settings.audio && !this.source.isPlaying) this.source.play();
    if (!settings.audio && this.source.isPlaying) this.source.pause();
  }

  ping() {
    if (!this.pingSound || !settings.audio || !this.started) return;
    if (this.pingSound.isPlaying) this.pingSound.stop();
    this.pingSound.play();
  }

  // Describe where the source is, relative to where the user faces: the caption for people who cannot hear direction.
  describe() {
    if (!this.mesh) return '';
    this.camera.updateWorldMatrix(true, false);
    this.mesh.getWorldPosition(this._v);
    const local = this.camera.worldToLocal(this._v);
    const dist = local.length();
    const ang = Math.abs(Math.atan2(local.x, -local.z)) * 180 / Math.PI;
    const side = local.x < 0 ? 'left' : 'right';
    const [, text] = BEARINGS.find(([max]) => ang <= max);
    return `[soft music, ${text.replace('%', side)}, ${Math.round(dist)} m]`;
  }

  update(dt) {
    this._acc += dt;
    if (this._acc < 0.25) return;
    this._acc = 0;
    const playing = this.started && settings.audio && this.source?.isPlaying;
    const text = playing ? this.describe() : '';
    if (text !== this._lastCaption) { this._lastCaption = text; this.captions?.setAmbient(text); }
  }
}
