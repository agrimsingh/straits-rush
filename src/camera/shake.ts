import { tuning } from '../sim/kart/tuning';
import type { KartEvent } from '../sim/kart/types';
import { shakeScale } from './comfort';
import { clamp, finite } from './spring';

const TAU = Math.PI * 2;
const DIP_LIFE = 1.5;

function landStrength(e: KartEvent): number {
  const c = tuning.camera;
  return clamp((finite(e.value) - c.shakeLandMin) / Math.max(0.01, c.shakeLandRef - c.shakeLandMin), 0, 1);
}

/** 0..1 severity of an event, or -1 when it causes no shake. */
function severity(e: KartEvent): number {
  const c = tuning.camera;
  const v = Math.max(0, finite(e.value));
  const norm = (ref: number) => clamp(v / Math.max(0.01, ref), 0, 1);
  switch (e.type) {
    case 'boostStart':
      if (e.source === 'coin') return -1;
      if (e.source === 'rail') return c.shakeBoost + (e.level > 0 ? (e.level - 2) * 0.3 : 0.3);
      return c.shakeBoost + 0.2 + (e.level > 0 ? (e.level - 2) * 0.2 : 0.3);
    case 'land': {
      const f = landStrength(e);
      return f > 0 ? c.shakeLand * f : -1;
    }
    case 'wall':
      return c.shakeWall * norm(c.shakeWallRef);
    case 'bump':
      return c.shakeBump * norm(c.shakeBumpRef);
    case 'knocked':
      return c.shakeKnocked;
    default:
      return -1;
  }
}

function hash(i: number, seed: number): number {
  let h = Math.imul(i ^ Math.imul(seed, 0x9e3779b1), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return ((h >>> 0) / 0xffffffff) * 2 - 1;
}

/** Smooth 1D value noise in -1..1. */
function noise(t: number, seed: number): number {
  const i = Math.floor(t);
  const f = t - i;
  const u = f * f * (3 - 2 * f);
  const a = hash(i, seed);
  return a + (hash(i + 1, seed) - a) * u;
}

/** Impulse response of an underdamped spring, normalised to peak 1. */
function dipResponse(t: number, hz: number, zeta: number): number {
  const z = clamp(zeta, 0.05, 0.95);
  const w = TAU * Math.max(0.5, hz);
  const s = Math.sqrt(1 - z * z);
  const wd = w * s;
  const tp = Math.acos(z) / wd;
  const peak = Math.exp(-z * w * tp) * Math.sin(wd * tp);
  return (Math.exp(-z * w * t) * Math.sin(wd * t)) / peak;
}

/**
 * Deterministic shake from decaying trauma (output scales with trauma squared) plus an
 * underdamped landing dip. `side` (+ = left), `vert` and `dip` are metres; `rotYaw`, `rotPitch` radians.
 */
export class Shake {
  side = 0;
  vert = 0;
  rotYaw = 0;
  rotPitch = 0;
  dip = 0;
  trauma = 0;
  private shown = 0;
  private clock = 0;
  private dipAge = Infinity;
  private dipAmp = 0;
  private dipCarry = 0;

  clear(): void {
    this.side = this.vert = this.rotYaw = this.rotPitch = this.dip = 0;
    this.trauma = this.shown = this.clock = this.dipCarry = this.dipAmp = 0;
    this.dipAge = Infinity;
  }

  onEvent(e: KartEvent): void {
    const c = tuning.camera;
    if (e.type === 'land') {
      const f = landStrength(e);
      if (f > 0) {
        this.dipCarry = this.dipRaw();
        this.dipAmp = f;
        this.dipAge = 0;
      }
    }
    const s = severity(e);
    if (s < 0) return;
    const [lo, hi] = c.traumaRange;
    this.kick(lo + (hi - lo) * clamp(s, 0, 1));
  }

  /** Add trauma (0..1). */
  kick(amount: number): void {
    this.trauma = clamp(this.trauma + Math.max(0, amount), 0, 1);
  }

  private dipRaw(): number {
    if (this.dipAge >= DIP_LIFE) return 0;
    const c = tuning.camera;
    const fade = clamp((DIP_LIFE - this.dipAge) / 0.3, 0, 1);
    return fade * (this.dipCarry * Math.exp(-this.dipAge * 15) - c.landDip * this.dipAmp * dipResponse(this.dipAge, c.landDipFreq, c.landDipDamping));
  }

  /** `road` is the 0..n weight of road texture. */
  update(dt: number, road: number): void {
    const c = tuning.camera;
    this.clock = (this.clock + dt) % 4096;
    this.trauma = Math.max(0, this.trauma - Math.max(0.1, c.traumaDecay) * dt);
    // Short rise so a new hit does not pop; falls straight along with the decay.
    const target = Math.pow(this.trauma, Math.max(1, c.traumaExponent));
    this.shown += (target - this.shown) * (1 - Math.exp(-dt / Math.max(0.005, c.traumaRiseTime)));
    if (this.trauma === 0 && this.shown < 1e-4) this.shown = 0;

    const scale = shakeScale();
    const a = this.shown * scale;
    const t = this.clock * c.shakeFreq;
    const off = c.shakeAmp * a;
    const rot = ((c.shakeRotDeg * Math.PI) / 180) * a;
    this.side = off * noise(t, 1);
    this.vert = off * noise(t, 2);
    this.rotYaw = rot * noise(t * 0.8, 3);
    this.rotPitch = rot * noise(t * 0.8, 4);

    if (road > 0) {
      const r = c.roadTexture * road * scale;
      const w = TAU * c.roadTextureFreq * this.clock;
      this.vert += r * (0.6 * Math.sin(w) + 0.4 * Math.sin(w * 1.37 + 1.3));
      this.side += r * 0.5 * (0.6 * Math.sin(w * 0.71 + 0.4) + 0.4 * Math.sin(w * 1.19 + 2.1));
    }

    if (this.dipAge < DIP_LIFE) this.dipAge += dt;
    this.dip = this.dipRaw() * scale;
  }
}
