// Surface finish calibrated toward photographs: muted glass tints, believable reflectance, albedo in a
// physical range, rougher and less uniform cladding, and tenant-scale variation that survives at a distance.
import { FACADE_FLOATS, LUT, facadeFrom, packFacade, rgbOf } from '../../core/facade';
import type { FacadeSpec } from '../../core/facade';
import { Rng, clamp, rgbToHex } from '../../core/geom';
import { scanCode } from '../../core/scans';
import { K_PLAIN } from '../../core/sink';
import type { Frame, Sink } from '../../core/sink';
import type { Hex, Params } from '../../core/types';

const enc = (v: number) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
const linOf = (c: Hex) => { const q = rgbOf(c); return [LUT[q[0]], LUT[q[1]], LUT[q[2]]]; };
const hexOf = (v: number[]) => rgbToHex(enc(clamp(v[0], 0, 1)), enc(clamp(v[1], 0, 1)), enc(clamp(v[2], 0, 1)));
const luma = (r: number, g: number, b: number) => 0.3 * r + 0.5 * g + 0.2 * b;
export const hash2 = (a: number, b: number, s: number) => {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/**
 * Pull saturated glass toward neutral in linear light, keeping its luminance. Above a chroma of 0.5 the
 * shader starts to boost the saturation of reflected sky.
 */
export function calmTint(c: Hex, max = 0.45): Hex {
  const v = linOf(c), l = luma(v[0], v[1], v[2]);
  if (l < 1e-4) return c;
  const chroma = (Math.max(...v) - Math.min(...v)) / l;
  if (chroma <= max) return c;
  // keep some of the excess so distinctly blue or green towers stay recognisable
  const k = Math.min(max * 1.5, max + (chroma - max) * 0.2) / chroma;
  return hexOf(v.map((x) => l + (x - l) * k));
}

/** Albedo of weathered exterior cladding: near-blacks lift, the brightest whites roll off and colours lose some chroma. */
function solid(v: number[], keep: number) {
  const l = luma(v[0], v[1], v[2]);
  if (l < 1e-5) return v;
  const to = l > 0.6 ? 0.6 + (l - 0.6) * 0.5 : l < 0.12 ? 0.12 - (0.12 - l) * 0.65 : l;
  const chroma = (Math.max(...v) - Math.min(...v)) / l, k = chroma > 0.9 ? Math.min(keep, (0.9 + (chroma - 0.9) * 0.5) / chroma) : keep;
  return v.map((x) => Math.max(0, (l + (x - l) * k) * (to / l)));
}
const solidCache = new Map<Hex, Hex>();
export function solidTone(c: Hex): Hex {
  let o = solidCache.get(c);
  if (!o) { o = hexOf(solid(linOf(c), 0.85)); if (solidCache.size > 8000) solidCache.clear(); solidCache.set(c, o); }
  return o;
}

/** Head-on reflectance of real coated glazing: near-black glass is lifted and mirror glass eased. */
export function realF0(f0: number, curtain: boolean) {
  if (curtain) return clamp(0.25 + (f0 - 0.25) * 0.5, 0.15, 0.36);
  // punched glazing is raised a little toward the brightness of upper floors in route photos
  return clamp(0.12 + (f0 - 0.11) * 0.6, 0.08, 0.18);
}

/** Per-tower finish shared by every facade of the building. */
export function finishOf(seed: number, office: boolean, curtain: boolean, high = false): Partial<FacadeSpec> {
  const r = new Rng(seed ^ 0x3c6ef372), wob = r.range(0.45, 0.7);
  return {
    // local probes on high and ultra turn strong wobble into blotches
    wobble: high ? wob * 0.4 : wob, panelVar: curtain ? r.range(0.45, 0.7) : r.range(0.3, 0.45),
    blinds: office ? r.range(0.35, 0.6) : 0.6,
    gradient: curtain ? r.range(0.1, 0.35) : r.range(0, 0.2),
    grime: curtain ? 1.3 : 1.2, depth: office ? r.range(6, 10) : 5,
    // fewer invented neighbours lets more sky into the reflections
    ...(curtain ? { neighbours: r.range(0.35, 0.55) } : {}),
  };
}

const scratch = new Float32Array(FACADE_FLOATS);
const packedF0 = (s: FacadeSpec) => { packFacade(s, scratch, 0); return scratch[37]; };
/** Authored wall, trim and frame of calibrated slots, so geometry copying them is calibrated only once. */
const authored = new WeakMap<Sink, Map<number, [Hex, Hex, Hex]>>();
export const authoredOf = (g: Sink, slot: number) => authored.get(g)?.get(slot);
const PROBE: Partial<FacadeSpec> = { pattern: 'mullion', mat: 'metal', glass: '#5a6066', reflect: 1, interior: 'office', open: false, recess: 0 };
const gain = (rk: number) => (rk <= 1 ? rk : 1 + (rk - 1) * 0.5);

/**
 * Wraps a building's spec registration so every facade lands in the calibrated range. Core rescales
 * `reflect` per tower; one probe measures that factor so the result holds at every LOD.
 */
export function calibrator(reg: (o: Partial<FacadeSpec>) => number, g: Sink, p: Params, exact: boolean, fixed?: number) {
  let scale = -1;
  /** `fixed` pins the reflectance of facades that keep the building's own glass. */
  return (o: Partial<FacadeSpec>, own = false): number => {
    const s = facadeFrom(p, 0, 10, 0, o);
    const out: Partial<FacadeSpec> = { ...o, wall: solidTone(s.wall), trim: solidTone(s.trim), frame: solidTone(s.frame) };
    if (s.pattern !== 'blank' && s.pattern !== 'louvre' && !s.open && /^(office|home|hotel|civic)$/.test(s.interior)) {
      out.glass = s.glass = calmTint(s.glass, exact ? 0.8 : 0.45);
      // measured at half gain so the packing limits don't clip it
      const one = packedF0({ ...s, reflect: 0.5 }) * 2, curtain = !!(Math.round(scratch[47]) & 8);
      if (scale < 0) {
        // register first: adding a facade may reallocate the buffer
        const probe = reg(PROBE), got = g.raw().fac[probe * FACADE_FLOATS + 37] / packedF0(facadeFrom(p, 0, 10, 0, PROBE));
        scale = got <= 1 ? got : 1 + (got - 1) * 2;
      }
      const rk = clamp((o.reflect ?? 1) * scale, 0.4, 2.6), want = (own && fixed !== undefined ? fixed : realF0(Math.min(0.75, one * gain(rk)), curtain)) / one;
      out.reflect = +((want <= 1 ? want : 1 + (want - 1) * 2) / scale).toFixed(3);
    }
    const slot = reg(out);
    let m = authored.get(g); if (!m) authored.set(g, (m = new Map()));
    m.set(slot, [s.wall, s.trim, s.frame]);
    return slot;
  };
}

interface Vary { f0: number; blinds: number; wall: number; emit: number; hue?: [number, number, number] }
/** Copy of a packed facade with its own reflectance, blinds and tone. Same seed, so lights line up across patches. */
export function variant(g: Sink, p: Params, slot: number, q: Vary): number {
  const s = g.addFacade(facadeFrom(p, 0, 10, 0)), F = g.raw().fac, o = s * FACADE_FLOATS;
  F.copyWithin(o, slot * FACADE_FLOATS, (slot + 1) * FACADE_FLOATS);
  F[o + 37] = clamp(F[o + 37] * q.f0, 0.015, 0.8);
  F[o + 35] = q.blinds;
  F[o + 40] *= q.emit;
  for (let i = 0; i < 3; i++) { F[o + 8 + i] *= q.wall; F[o + 12 + i] *= q.wall; if (q.hue) F[o + 20 + i] *= q.hue[i]; }
  return s;
}

export interface Patches {
  base: number; slots: number[]; bay: number; floor: number;
  /** floors per row, longest run in bays, share of rows carrying runs */ rows: number; run: number; share: number;
  tilt: boolean; seed: number; left: number;
  /** each pane of a run leans on its own */ panes?: boolean;
}

/** Variants of one facade for tenant runs and odd panes, or null when the facade isn't suited. */
export function patchesFor(g: Sink, p: Params, slot: number, seed: number, level: 0 | 1 | 2, budget: number, contrast = 1): Patches | null {
  const F = g.raw().fac, o = slot * FACADE_FLOATS, pat = Math.round(F[o + 11]), bits = Math.round(F[o + 47]), inter = Math.round(F[o + 33]);
  if (!(bits & 1) || pat > 6 || F[o + 32] > 1.5 || inter > 2 && inter !== 6 || F[o + 44] >= 8) return null;
  const bay = F[o], floor = F[o + 1], office = inter === 0, curtain = !!(bits & 8), auto = !(Math.round(F[o + 41]) & (1 << 19));
  const w = curtain ? 1 : 0.93, w2 = curtain ? 1 : 1.06;
  const slots = [
    // blinds drawn across a tenancy
    variant(g, p, slot, { f0: 0.8, blinds: office ? 3.2 : 1.8, wall: 1, emit: 0.8 }),
    // darker interior or an older batch of glass
    variant(g, p, slot, { f0: 1 - 0.3 * contrast, blinds: 0, wall: w, emit: 1.15, hue: [1.06, 1, 0.95] }),
    // replacement panes with a slightly different coating
    variant(g, p, slot, { f0: 1 + 0.3 * contrast, blinds: F[o + 35] * 0.5, wall: w2, emit: 0.85, hue: [0.95, 1.03, 1] }),
  ];
  const [rows, metres, share] = [[2, 14, 0.6], [1, 9, 0.55], [1, 6, 0.85]][level];
  return { base: slot, slots, bay, floor, rows, run: Math.max(1, Math.round(metres / bay)), share: Math.min(1, share * contrast), tilt: curtain && !auto, seed, left: budget, panes: level === 2 };
}

/**
 * A facade rectangle carrying irregular runs of panes that differ from the rest. Runs are laid out in
 * facade space, so neighbouring pieces of one wall agree; untouched rows stay merged.
 */
export function patchWall(g: Sink, P: Patches, f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, uv: [number, number, number], ao0: number, ao1: number) {
  const [u0, v0, k] = uv, U = (s: number) => u0 + s * k, S = (u: number) => (u - u0) / k;
  const ao = (h: number) => ao0 + ((ao1 - ao0) * (h - h0)) / (h1 - h0);
  const plain = (a: number, b: number, c: number, e: number) => { g.facade(P.base); g.rect(f, a, b, c, e, d, uv, ao(b), ao(e)); };
  if (P.left < 12 || s1 - s0 < 4 || h1 - h0 < 2) { plain(s0, h0, s1, h1); return; }
  const gh = P.rows * P.floor, cell = (P.run + 2) * P.bay, ua = U(s0), ub = U(s1);
  const j0 = Math.floor((v0 + h0) / gh + 1e-3), j1 = Math.ceil((v0 + h1) / gh - 1e-3), start = g.triCount;
  let open = h0;
  // thin the runs out when this wall alone would exhaust the allowance
  const share = P.share * Math.min(1, (P.left * 0.5) / Math.max(1, (j1 - j0) * P.share * (4 + ((ub - ua) / cell + 0.5) * 2)));
  for (let j = j0; j < j1 && g.triCount - start < P.left; j++) {
    const a = j === j0 ? h0 : j * gh - v0, b = j === j1 - 1 ? h1 : (j + 1) * gh - v0;
    // some floors are busier than others
    if (b - a < gh * 0.5 || hash2(j, 7, P.seed) > share) continue;
    const shift = Math.floor(hash2(j, 11, P.seed) * (P.run + 2)) * P.bay, dens = 0.25 + 0.5 * hash2(j, 13, P.seed);
    let from = s0, any = false;
    for (let i = Math.floor((ua - shift) / cell); i * cell + shift < ub; i++) {
      if (hash2(i, j, P.seed) > dens) continue;
      const n = 1 + Math.floor(hash2(i, j, P.seed + 1) * P.run), at0 = i * cell + shift + Math.floor(hash2(i, j, P.seed + 2) * (P.run - n + 1)) * P.bay;
      const x0 = Math.max(s0, S(at0)), x1 = Math.min(s1, S(at0 + n * P.bay));
      if (x1 - x0 < 0.8) continue;
      if (!any) { plain(s0, open, s1, a); any = true; }
      plain(from, a, x0, b);
      const r = hash2(i, j, P.seed + 3), v = g.vertexCount;
      g.facade(P.slots[r < 0.36 ? 0 : r < 0.7 ? 1 : 2]);
      if (P.tilt && P.panes) {
        // high quality: every pane sits at its own slight angle, so reflections break along the mullions
        const m = clamp(Math.round((x1 - x0) / 1.5), 1, 6), pw = (x1 - x0) / m;
        for (let q = 0; q < m; q++) {
          const w0 = g.vertexCount; g.rect(f, x0 + q * pw, a, x0 + (q + 1) * pw, b, d, uv, ao(a), ao(b));
          const N = g.raw().nrm, tx = (hash2(i * 8 + q, j, P.seed + 4) - 0.5) * 0.05, ty = (hash2(i * 8 + q, j, P.seed + 5) - 0.5) * 0.06;
          for (let c = w0; c < g.vertexCount; c++) { N[c * 4] = Math.round((f.nx + f.tx * tx) * 127); N[c * 4 + 1] = Math.round(ty * 127); N[c * 4 + 2] = Math.round((f.nz + f.tz * tx) * 127); }
        }
        from = x1; continue;
      }
      g.rect(f, x0, a, x1, b, d, uv, ao(a), ao(b));
      if (P.tilt) {
        // a slight lean breaks up the reflected skyline
        const N = g.raw().nrm, tx = (hash2(i, j, P.seed + 4) - 0.5) * 0.02, ty = (hash2(i, j, P.seed + 5) - 0.5) * 0.03;
        for (let q = v; q < v + 4; q++) { N[q * 4] = Math.round((f.nx + f.tx * tx) * 127); N[q * 4 + 1] = Math.round(ty * 127); N[q * 4 + 2] = Math.round((f.nz + f.tz * tx) * 127); }
      }
      from = x1;
    }
    if (any) { plain(from, a, s1, b); open = b; }
  }
  plain(s0, open, s1, h1);
  P.left -= g.triCount - start;
}

/** Slot whose weathering the plain surfaces of this building follow. */
export function weatherSlot(spec: (o: Partial<FacadeSpec>) => number, wear: number) {
  return spec({ wear: clamp(wear, 0.25, 0.4), grime: 1.15 });
}

/** Extra roughness per material, in the vertex encoding (127 = +0.25). */
const DULL = new Float32Array(32);
for (const [m, r] of [[3, 0.16], [5, 0.2], [6, 0.1], [16, 0.14], [19, 0.08], [2, 0.04], [7, 0.05]]) DULL[m] = r * 254;
const POLISHED = scanCode('granite-polished'), MARBLE = scanCode('marble'), BRUSHED = scanCode('steel-brushed'), BRONZE = scanCode('bronze'), ALU = scanCode('aluminium');

/**
 * Post-pass over plain surfaces: calibrated albedo, duller and uneven roughness, a slow drift in tone,
 * light soiling near the ground and on undersides, and a small offset per face.
 */
export function weather(g: Sink, from: number, ground: number, seed: number, amount = 1) {
  const { pos, nrm, tint, kind, infill } = g.raw(), n = g.vertexCount, ph = (seed % 97) * 0.37;
  const inside = new Uint8Array(n - from);
  for (const q of infill) if (q.start >= from) inside.fill(1, q.start - from, q.start - from + q.count);
  let jit = 0, jit2 = 0, last = -1, c = [0, 0, 0];
  for (let v = from; v < n; v++) {
    const i = v * 4; if (kind[i] !== K_PLAIN || kind[i + 2] > 90 || kind[i + 3] === 0) continue;
    const m = kind[i + 1]; if (m === 13 || m === 17) continue;
    const x = pos[v * 3] + g.ox, y = pos[v * 3 + 1] - ground, z = pos[v * 3 + 2] + g.oz, ny = nrm[i + 1] / 127;
    // one offset per run of four vertices, which is usually one face
    if ((v - from) % 4 === 0) { const key = Math.floor(x * 0.7) * 31 + Math.floor(z * 0.7), ky = Math.floor(y * 0.5); jit = hash2(key, ky, seed) - 0.5; jit2 = hash2(ky, key, seed + 9) - 0.5; }
    const drift = Math.sin(x * 0.11 + y * 0.07 + ph) * 0.5 + Math.sin(z * 0.17 - y * 0.13 + ph * 2) * 0.5;
    const leaf = m === 12 || m === 22, room = inside[v - from] === 1, code = (leaf ? 1 : 0) * 16777216 + (tint[i] << 16) + (tint[i + 1] << 8) + tint[i + 2];
    if (code !== last) {
      last = code;
      const l0 = [LUT[tint[i]], LUT[tint[i + 1]], LUT[tint[i + 2]]], l = luma(l0[0], l0[1], l0[2]);
      c = (leaf ? l0.map((q) => l + (q - l) * 0.8) : solid(l0, 0.85)).map(enc);
    }
    let k = 1 + amount * (drift * 0.04 + jit * (leaf ? 0.2 : room ? 0.03 : 0.08));
    if (!leaf && !room) k -= amount * (0.06 * clamp(1 - y / 4, 0, 1) + (ny < -0.5 ? 0.04 : 0));
    const warm = amount * (leaf ? jit2 * 0.1 : drift * 0.012);
    tint[i] = clamp(c[0] * (k + warm), 0, 255); tint[i + 1] = clamp(c[1] * k, 0, 255); tint[i + 2] = clamp(c[2] * (k - warm), 0, 255);
    if (m === 14) continue;
    const sc = nrm[i + 3], ro = kind[i + 3] - 128;
    // `rough: -1` marks a finish meant to stay polished
    if (ro === -127) { kind[i + 3] = 128 - 100; continue; }
    const add = sc === POLISHED ? 70 : sc === MARBLE ? 45 : sc === BRUSHED || sc === BRONZE ? 40 : sc === ALU ? 30 : DULL[m];
    // glossy offsets are dropped outdoors; interiors keep a softened sheen
    kind[i + 3] = clamp(Math.round(128 + (ro < 0 ? ro * (room ? 0.5 : 0) : ro) + add * (room ? 0.5 : 1) + jit2 * (add > 0 ? 40 : 16)), 1, 255);
  }
}

/** Scale the albedo of the plain outdoor surfaces emitted between two vertices. */
export function toneGround(g: Sink, from: number, to: number, k: number) {
  const { tint, kind } = g.raw();
  for (let v = from; v < to; v++) {
    const i = v * 4; if (kind[i] !== K_PLAIN || kind[i + 3] === 0 || kind[i + 2] > 90) continue;
    const m = kind[i + 1]; if (m === 12 || m === 13 || m === 17 || m === 22) continue;
    for (let c = 0; c < 3; c++) tint[i + c] = clamp(tint[i + c] * k, 0, 255);
  }
}

/** Jointed cladding panels over a flat face, each with its own slight tone. */
export function panels(g: Sink, f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, col: Hex, pw: number, ph: number, seed: number, vary = 0.04) {
  const W = s1 - s0, H = h1 - h0; if (W < 0.4 || H < 0.4) return;
  const nx = Math.max(1, Math.round(W / pw)), ny = Math.max(1, Math.round(H / ph)), w = W / nx, h = H / ny, [r, gg, b] = rgbOf(col), gap = 0.012;
  g.color(rgbToHex(r * 0.6, gg * 0.6, b * 0.6)); g.rect(f, s0, h0, s1, h1, d + 0.006);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = 1 + (hash2(i + Math.round(s0), j + Math.round(h0), seed) - 0.5) * 2 * vary;
    g.color(rgbToHex(r * k, gg * k, b * k));
    g.rect(f, s0 + i * w + gap, h0 + j * h + gap, s0 + (i + 1) * w - gap, h0 + (j + 1) * h - gap, d + 0.012);
  }
}
