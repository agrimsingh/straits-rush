/** Per-vertex cabin light for the cars. Wear, gloss reduction and cross-car falloff come from the shared car shader (`runtime/car-wear.ts`), so this adds only what depends on each car's own layout. */
import { setLight, srgbToLinear, type MeshArrays, type V3 } from './mesh';
import { DOORS, DOOR_W } from './stock';
import { lerp, smooth } from './train-geo';
import { BAY_X } from './train-shell';

/** Deterministic 0..1 hash. */
export function hash(a: number, b = 0, c = 0) {
  const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return v - Math.floor(v);
}
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const byte = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
const rgb = (c: number): V3 => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
const hex = (r: number, g: number, b: number) => (byte(r) << 16) | (byte(g) << 8) | byte(b);

/** Pull a colour toward its own grey; `keep` is the share of chroma left. */
export function mute(c: number, keep: number, gain = 1) {
  const [r, g, b] = rgb(c), l = 0.3 * r + 0.59 * g + 0.11 * b;
  return hex(lerp(l, r, keep) * gain, lerp(l, g, keep) * gain, lerp(l, b, keep) * gain);
}
/** Slight tone and warmth drift for one panel or fitting. */
export function drift(c: number, seed: number, amt = 0.025) {
  const [r, g, b] = rgb(c), k = 1 + (hash(seed, 1) - 0.5) * 2 * amt, w = (hash(seed, 2) - 0.5) * amt * 0.8;
  return hex(r * (k + w), g * k, b * (k - w));
}


/** A bench along one wall. */
export interface BenchSpan { s: number; z0: number; z1: number; closed: boolean }
/** A small object standing on the floor or against a wall. */
export interface Contact { x: number; y: number; z: number; r: number; k: number }

export interface CabinLight {
  zA: number; zB: number; lx: number; ly: number;
  /** Lamp rows: first lamp start, pitch and lit length. */
  lamp0: number; pitch: number; lit: number;
  tint: V3; seat: number; seed: number;
  benches: BenchSpan[]; contacts: Contact[]; gain: number;
}

/** Brightness of the lamp row at z, with dips between fittings and small differences between them. */
function rowLevel(L: CabinLight, side: number, z: number, blur: number) {
  const t = z - L.lamp0, i = Math.floor(t / L.pitch), f = t - i * L.pitch;
  const gap = L.pitch - L.lit;
  const c = t / L.pitch - 0.5, j = Math.floor(c);
  const level = 0.96 + 0.08 * lerp(hash(j, side, L.seed), hash(j + 1, side, L.seed), smooth(0, 1, c - j));
  const d = Math.abs(f - (L.lit + gap / 2)), d2 = Math.min(d, Math.abs(f + gap / 2));
  const dip = (1 - smooth(0, blur + gap / 2, d2)) * Math.min(0.3, 0.08 + gap * 0.6) * (0.25 / (0.25 + blur));
  const end = smooth(-0.6, 0.4, Math.min(t, L.zB - 0.6 - z));
  return level * (1 - dip) * lerp(0.7, 1, end);
}

/** Bakes the interior light from the lamp rows and a soft station light on the exterior. */
export function bakeCabin(m: MeshArrays, L: CabinLight, glass: boolean) {
  const n = m.pos.length / 3;
  const sc = srgbToLinear(L.seat), sm = Math.max(0.05, (sc[0] + sc[1] + sc[2]) / 3);
  const bounce: V3 = [lerp(1, sc[0] / sm, 0.12), lerp(1, sc[1] / sm, 0.12), lerp(1, sc[2] / sm, 0.12)];
  for (let i = 0; i < n; i++) {
    if (glass) { setLight(m, i, 1, 1, 1, 1); continue; }
    const x = m.pos[i * 3], y = m.pos[i * 3 + 1], z = m.pos[i * 3 + 2], nx = m.nrm[i * 3], ny = m.nrm[i * 3 + 1], nz = m.nrm[i * 3 + 2];
    const ao = m.col[i * 4 + 3] / 255, ax = Math.abs(x);

    if (m.light[i * 4 + 3] === 2) {
      // overhead station light, dimming toward the track bed
      const v = (0.78 + 0.3 * ny + 0.05 * Math.abs(nx)) * lerp(0.45, 1.08, smooth(-1.0, 2.2, y)) * ao;
      setLight(m, i, v * 0.98, v, v * 1.03, 1);
      continue;
    }

    // gentle cross-car falloff; the shared shader sharpens it per pixel
    let e = 0.85 + 0.15 * ny;
    for (const side of [-1, 1]) {
      const dx = side * L.lx - x, dy = L.ly - 0.05 - y, d2 = dx * dx + dy * dy, d = Math.sqrt(d2) + 1e-3;
      const lam = clamp01((dx * nx + dy * ny) / d);
      e += (rowLevel(L, side, z, 0.15 + d * 0.5) * 1.25 * (0.25 + 0.75 * lam)) / (1 + d2 * 0.6);
    }
    e += 0.1 * Math.abs(nz) * (1 - Math.abs(z) / 14);
    if (ny < -0.5) e += 0.4;

    let o = ao, near = 0;
    // corners at the car ends
    const wallD = Math.max(0, BAY_X - ax), endD = Math.max(0, Math.min(z - L.zA, L.zB - z));
    o *= 1 - 0.25 * (1 - smooth(0, 0.7, endD)) * (1 - smooth(0, 0.8, wallD));
    // crease under the cove
    o *= 1 - 0.12 * (1 - smooth(0, 0.12, Math.abs(y - 1.95))) * smooth(1.3, 1.46, ax);
    // inside the door reveals
    for (const d of DOORS) {
      if (Math.abs(z - d) < DOOR_W / 2 + 0.02 && ax > 1.4 && y < 1.96) o *= 1 - 0.3 * smooth(1.4, 1.5, ax);
    }
    // benches: shadow beneath and in front, occlusion behind the backrest
    for (const b of L.benches) {
      if (b.s * x <= 0 || ax < 0.5 || y > 1.3) continue;
      const out = Math.max(b.z0 - z, z - b.z1, 0), along = 1 - smooth(0, 0.35, out);
      if (along <= 0) continue;
      near = Math.max(near, along * smooth(0.6, 1.3, ax) * (1 - smooth(0.9, 1.3, y)));
      if (y < 0.4 && !(ny > 0.5 && y > 0.37)) {
        const under = b.closed ? smooth(0.8, 1.08, ax) * (1 - smooth(0, 0.3, y)) * 0.3 : smooth(0.85, 1.25, ax) * 0.5;
        o *= 1 - under * along;
        if (ny < -0.3) o *= 0.7;
      } else if (y >= 0.4) {
        // wall just above and behind the backrest, and the crease at the draught screens
        o *= 1 - 0.25 * along * smooth(1.3, 1.46, ax) * (1 - smooth(0.85, 1.1, y));
        const inner = Math.min(z - b.z0, b.z1 - z);
        if (inner > -0.01 && y < 1.0 && Math.abs(nz) < 0.7) o *= 1 - 0.2 * (1 - smooth(0, 0.25, inner));
      }
    }
    for (const c of L.contacts) {
      const d = Math.hypot(x - c.x, (y - c.y) * 1.4, z - c.z);
      if (d < c.r) o *= 1 - c.k * (1 - smooth(c.r * 0.3, c.r, d));
    }
    const out = Math.max(L.zA - z, z - L.zB, 0);
    o = Math.max(0.12, o * lerp(1, 0.78, smooth(0, 0.4, out)));

    const v = Math.min(2.35, e * L.gain) * o;
    const ch = (k: number) => Math.min(2.4, v * L.tint[k] * lerp(1, bounce[k], near));
    setLight(m, i, ch(0), ch(1), ch(2), 1);
    m.col[i * 4 + 3] = byte(255 * Math.min(1, o));
  }
}
