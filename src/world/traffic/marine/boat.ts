/** Procedural Singapore River bumboat. Bow toward -Z, origin at the waterline centre. */
import * as THREE from 'three';
import { Rng } from '../../../core/rng';
import type { BoatSeat } from '../api';
import { UV } from './atlas';
import { DARK, GLOSS, heroFittings, LIGHT as VARNISH, roofCells, sign, TEAK } from './cabin';
import { BOAT } from './fleet';
import { Builder, Rig, Role, type V3 } from './mesh';
import { person } from './people';

type UV2 = [number, number];
const HL = 7.0;
const DECK = BOAT.deckY, AFT = 0.72, FORE = 0.8;
/** Cabin extent; the light rig in material.ts mirrors these numbers. BAYS counts the open helm bay and six windows. */
export const CAB0 = -5.0, CAB1 = 3.9, BAYS = 7, EAVE = 2.3, ROOF = 2.47, CW = 1.74;
const BAY = (CAB1 - CAB0) / BAYS, W0 = CAB0 + BAY;
const SILL = 1.22, TRANSOM = 1.9, HEAD = 2.23;
/** Half width of the doorways and of the raised roof hoods over them. */
const DW = 0.44, NW = 0.56, HOOD = 2.57, MAST = -2.3;
export const MAST_TOP = 2.92;
const WOOD = 0x54281b, WOOD2 = 0x3e1e18, LIGHT = 0x6a3826, STEEL = 0xb0b4b8;

const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Half beam at the sheer. */
function beam(z: number): number {
  if (z < -2.8) { const u = Math.min(1, (-2.8 - z) / (HL - 2.8)); return 2.0 - 0.95 * Math.pow(u, 1.8); }
  if (z > 5.0) { const u = (z - 5.0) / (HL - 5.0); return 2.0 - 0.2 * u * u; }
  return 2.0;
}
/** Sheer rises toward the bow and slightly at the stern. */
const sheer = (z: number) => 0.62 + 0.18 * sm(-1, -7, z) + 0.13 * sm(2.5, 7, z);
const inner = (z: number) => beam(z) - 0.28;
const cabW = (z: number) => Math.min(CW, inner(z) + 0.02);
/** Bulwark runs from a sloped end at the bow to just inside the stern. */
const B0 = -6.05, B1 = -5.15, B2 = 6.72;
const rise = (z: number) => Math.min(1, Math.max(0, (z - B0) / (B1 - B0)));
const bandTop = (z: number) => sheer(z) + (0.41 - 0.16 * sm(3.5, 6.7, z)) * rise(z);
const capY = (z: number) => sheer(z) + (0.53 - 0.18 * sm(3.5, 6.7, z)) * rise(z);

const ROWS = [1, 2, 3, 4, 5, 6].map((i) => CAB0 + (i + 0.55) * BAY);
const COLS = [-1.3, -0.72, 0.72, 1.3];
export const HELM: [number, number] = [0.93, CAB0 + 0.85];
const SEATED = [[1, 3], [3, 0], [4, 3], [0, 0], [2, 3], [5, 0], [2, 1], [5, 3], [3, 2], [0, 3], [4, 0], [1, 1], [4, 2]];
/** Occupancy slot of the stand-in helmsman on the rideable boat. */
export const STAND_IN = 0.5;

export function seats(): BoatSeat[] {
  // A window seat with a clear outward view between two posts comes first.
  const out: BoatSeat[] = [{ pos: { x: -1.3, y: DECK, z: ROWS[1] }, heading: 0, seatHeight: 0.45 }];
  for (const z of ROWS) for (const x of COLS) if (!(x === -1.3 && z === ROWS[1])) out.push({ pos: { x, y: DECK, z }, heading: 0, seatHeight: 0.45 });
  for (const s of [-1, 1]) for (const z of [4.9, 5.7]) out.push({ pos: { x: s * 1.35, y: AFT, z }, heading: s > 0 ? Math.PI / 2 : -Math.PI / 2, seatHeight: 0.42 });
  return out;
}
export const BOARDING = { x: -1.75, y: AFT, z: 4.4 };
export const DECK_RING: [number, number][] = [[-1.3, -4.9], [1.3, -4.9], [1.65, -3.4], [1.65, 6.5], [-1.65, 6.5], [-1.65, -3.4]];

const cache = new Map<string, THREE.BufferGeometry>();
let panes: THREE.BufferGeometry | null = null;
export function boatGeometry(lod: 0 | 1 | 2, passengers = true, hero = false): THREE.BufferGeometry {
  const key = `${lod}${passengers}${hero}`;
  let g = cache.get(key);
  if (!g) cache.set(key, (g = generate(lod, passengers, hero)));
  return g;
}
/** Clear glazing of the rideable boat, drawn apart so the rider sees through it. */
export function boatGlass(): THREE.BufferGeometry {
  boatGeometry(0, false, true);
  return panes!;
}

/** Closed plan outline with rounded corners, running aft along the starboard side. */
function plan(zs: number[], w: (z: number) => number, z0: number, z1: number, rc: number, corner: number): [number, number][] {
  const side = zs.filter((z) => z > z0 + rc && z < z1 - rc);
  const out: [number, number][] = [];
  const arc = (sx: number, zc: number, a0: number) => {
    const cx = sx * (w(zc) - rc);
    for (let i = 0; i <= corner; i++) { const a = a0 + (i / Math.max(1, corner)) * (Math.PI / 2); out.push([cx + Math.cos(a) * rc, zc + Math.sin(a) * rc]); }
  };
  arc(1, z0 + rc, -Math.PI / 2);
  for (const z of side) out.push([w(z), z]);
  arc(1, z1 - rc, 0);
  arc(-1, z1 - rc, Math.PI / 2);
  for (const z of [...side].reverse()) out.push([-w(z), z]);
  arc(-1, z0 + rc, Math.PI);
  out.push(out[0]);
  return out;
}
/** Sweep a profile [outward, up] around a plan outline. */
function sweep(b: Builder, path: [number, number][], y: (z: number) => number, prof: [number, number][]) {
  const n = path.length;
  const nrm = path.map((_, i) => {
    const a = path[(i - 1 + n - 1) % (n - 1)], c = path[(i + 1) % (n - 1)], dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz) || 1;
    return [dz / l, -dx / l];
  });
  b.grid(prof.map(([o, d]) => path.map((p, i) => [p[0] + nrm[i][0] * o, y(p[1]) + d, p[1] + nrm[i][1] * o] as V3)), undefined, true);
}

/** Lower hull: t 0 below the waterline, 1 at the sheer. */
function hp(z: number, t: number, s: number): V3 {
  const top = sheer(z), y = -0.3 + (top + 0.3) * t, drop = top - y;
  const fwd = sm(-3.5, -7, z), aft = sm(5, 7, z);
  // Flared topsides curving into the bilge, and a raked stem.
  return [s * (beam(z) - 0.08 - drop * drop * 0.22 - fwd * drop * 0.08), y, z + fwd * drop * 1.0 - aft * drop * 0.3];
}
const ord = <T,>(s: number, a: T[]) => (s > 0 ? [...a].reverse() : a);

/** Joinery helpers that scale with the level of detail: 0 hero, 1 near, 2 mid. */
class Kit {
  glass: number[] = [];
  constructor(readonly b: Builder, readonly q: number) {}
  /** True while building joinery seen from inside the rideable cabin. */
  inside = false;
  wood(c = WOOD, axis = -1, rough = 0.26) {
    if (this.inside) return this.b.timber(c === WOOD ? TEAK : c === WOOD2 ? DARK : c === LIGHT ? VARNISH : c, axis, undefined, GLOSS);
    return this.b.timber(c, axis, undefined, rough);
  }
  /** Sagging line between two points. */
  rope(a: V3, c: V3, sag = 0.04) {
    const b = this.b, n = this.q === 0 ? 4 : this.q === 1 ? 2 : 1;
    const at = (i: number): V3 => { const t = i / n; return [lerp(a[0], c[0], t), lerp(a[1], c[1], t) - sag * 4 * t * (1 - t), lerp(a[2], c[2], t)]; };
    b.m(0x8e887a, 0.9);
    for (let i = 0; i < n; i++) {
      if (this.q < 2) { b.tube(at(i), at(i + 1), 0.012, 0.012, this.q ? 3 : 4); continue; }
      const p = at(i), q = at(i + 1);
      b.card([p[0], p[1] - 0.014, p[2] - 0.008], [p[0], p[1] + 0.014, p[2] + 0.008], [q[0], q[1] + 0.014, q[2] + 0.008], [q[0], q[1] - 0.014, q[2] - 0.008]);
    }
  }
  steel() { return this.b.m(STEEL, 0.3, { metal: 0.8 }); }
  /** Box, chamfered on the hero. */
  bx(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skip = 1) {
    if (this.q === 0) this.b.block(x0, y0, z0, x1, y1, z1, 0.01); else this.b.box(x0, y0, z0, x1, y1, z1, skip);
  }
  /** Member between two points. */
  bar(a: V3, c: V3, w: number, h: number, up: V3 = [0, 1, 0]) { this.b.beam(a, c, w, h, this.q === 0 ? 0.008 : 0, up, this.q === 0); }
  /** Clear pane. Traffic models leave the opening empty, since an opaque pane would hide the cabin. */
  pane(a: V3, c: V3, d: V3, e: V3) {
    if (this.q === 0) for (const p of [a, c, d, a, d, e]) this.glass.push(...p);
  }
  paneZ(x0: number, x1: number, y0: number, y1: number, z: number) { this.pane([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]); }
  /** Balusters from a to c, hanging `h` below the line. */
  slats(a: V3, c: V3, h: number, pitch = 0.16) {
    const b = this.b;
    if (this.q === 2) { b.m(WOOD, 0.5, { role: Role.Slats, metal: pitch }); b.card([a[0], a[1] - h, a[2]], [c[0], c[1] - h, c[2]], c, a); this.wood(); return; }
    const n = Math.max(1, Math.round(Math.hypot(c[0] - a[0], c[2] - a[2]) / pitch));
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n, x = lerp(a[0], c[0], u), y = lerp(a[1], c[1], u), z = lerp(a[2], c[2], u);
      if (this.q === 0) b.beam([x, y - h, z], [x, y, z], 0.03, 0.03, 0.006, [0, 0, 1], false);
      else b.box(x - 0.016, y - h, z - 0.016, x + 0.016, y, z + 0.016, 3);
    }
  }
  lantern(x: number, y: number, z: number, top: number) {
    const b = this.b, keep = b.cover;
    b.m(0xc41c10, 0.6, { role: Role.Lantern, glow: 1.3, cover: 0 });
    if (this.q === 0) {
      const prof: [number, number][] = [];
      for (let i = 0; i <= 8; i++) { const a = -1.25 + (2.5 * i) / 8; prof.push([Math.cos(a) * 0.085, Math.sin(a) * 0.078]); }
      b.lathe([x, y, z], prof, 14);
      b.m(0x1c1410, 0.5, { cover: 0 });
      b.tube([x, y + 0.07, z], [x, y + 0.09, z], 0.034, 0.03, 8, true); b.tube([x, y - 0.09, z], [x, y - 0.07, z], 0.03, 0.034, 8, true);
      b.tube([x, y + 0.09, z], [x, top, z], 0.004, 0.004, 3);
      b.m(0xc8a040, 0.7, { cover: 0 }); b.tube([x, y - 0.16, z], [x, y - 0.09, z], 0.014, 0.006, 5);
    } else if (this.q === 1) {
      b.lathe([x, y, z], [[0.03, -0.075], [0.085, 0], [0.03, 0.075]], 7);
      b.m(0x1c1410, 0.5, { cover: 0 }); b.tube([x, y + 0.07, z], [x, top, z], 0.008, 0.008, 3);
    } else b.lathe([x, y, z], [[0.03, -0.075], [0.088, 0], [0.03, 0.075]], 4);
    b.cover = keep;
  }
  ring(c: V3, ax: 'x' | 'z') {
    const [n, m] = this.q === 0 ? [40, 8] : this.q === 1 ? [12, 4] : [9, 3];
    // Solid orange; the shader adds narrow reflective bands.
    this.b.m(0xd8602a, 0.5, { role: Role.Ring });
    const i0 = this.b.count;
    this.b.torus(c, 0.28, 0.07, ax, n, m);
    for (let k = 0; k <= n; k++) for (let j = 0; j < m; j++) this.b.surf[(i0 + k * m + j) * 4 + 1] = k / n;
    if (this.q === 0) {
      // Grab line looping outside the ring.
      const at = (a: number, r: number): V3 => (ax === 'x' ? [c[0], c[1] + Math.cos(a) * r, c[2] + Math.sin(a) * r] : [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r, c[2]]);
      const N = 20;
      this.b.m(0xcfc8b8, 0.9);
      for (let i = 0; i < N; i++) { const R = (j: number) => 0.352 + 0.025 * Math.abs(Math.sin((j / N) * Math.PI * 4)); this.b.tube(at((i / N) * 6.2832, R(i)), at(((i + 1) / N) * 6.2832, R(i + 1)), 0.008, 0.008, 3); }
    }
  }
  tyre(c: V3, ax: 'x' | 'y' | 'z', k = 1) {
    const [n, m] = this.q === 0 ? [16, 6] : this.q === 1 ? [8, 3] : [7, 3];
    this.b.m(0x262628, 0.8, { role: Role.Rubber }); this.b.torus(c, 0.2 * k, 0.085 * k, ax, n, m);
  }
}

function generate(lod: number, passengers: boolean, hero: boolean): THREE.BufferGeometry {
  const b = new Builder(); b.tex = UV.white; b.rig = hero ? Rig.Cabin : Rig.Bumboat;
  const r = new Rng(1904);
  const hi = lod === 0, lo = lod === 2;
  const zs = hi ? [-7, -6.6, -6.1, -5.5, -4.9, -4.3, -3.7, -3.0, 0, 3, 5.2, 6.2, 7] : lo ? [-7, -5.3, -3.2, 7] : [-7, -6.2, -5.3, -4.3, -3.0, 2.5, 5.2, 7];

  // ---- lower hull ----
  const ts = hi ? [0, 0.3, 0.55, 0.8, 1] : lo ? [0, 1] : [0, 0.5, 1];
  const uOf = (z: number) => (HL - z) / (2 * HL);
  b.m(0xffffff, 0.5, { role: Role.Hull, uv: UV.hull });
  for (const s of [1, -1]) { const o = ord(s, zs); b.grid(ts.map((t) => o.map((z) => hp(z, t, s))), ts.map((t) => o.map((z) => [uOf(z), t] as UV2))); }
  b.m(0xffffff, 0.5, { uv: UV.bow }); b.grid(ts.map((t) => [hp(-HL, t, 1), hp(-HL, t, -1)]));
  b.m(0xffffff, 0.5, { uv: UV.stern }); b.grid(ts.map((t) => [hp(HL, t, -1), hp(HL, t, 1)]));
  const deck = (y: (z: number) => number, w: (z: number) => number, list: number[]) =>
    b.grid([...list].reverse().map((z) => [[-w(z), y(z), z], [w(z), y(z), z]] as V3[]));
  // Ledge around the bulwark.
  b.m(0x3c3a39, 0.85, { role: Role.Mat });
  if (lo) deck((z) => sheer(z) + 0.01, (z) => beam(z) - 0.08, zs);
  else {
    for (const s of [1, -1]) { const q = ord(s, zs); b.grid([q.map((z) => [s * (beam(z) - 0.08), sheer(z) + 0.01, z] as V3), q.map((z) => [s * (inner(z) - 0.06), sheer(z) + 0.01, z] as V3)]); }
    deck((z) => sheer(z) + 0.01, (z) => inner(z), [B2 - 0.05, HL]);
  }

  // ---- bulwark ----
  const wzs = lo ? [B0, B1, -3.2, B2] : hi ? [B0, B1, -4.6, -3.9, -3.0, 0, 3, 5.2, B2] : [B0, B1, -4.2, -3.0, 3.5, 5.2, B2];
  const wp = (z: number, y: number, s: number, o = 0): V3 => [s * (inner(z) + o), y, z];
  const strip = (y0: (z: number) => number, y1: (z: number) => number, o = 0) => {
    for (const s of [1, -1]) { const q = ord(s, wzs); b.grid([y0, y1].map((f) => q.map((z) => wp(z, f(z), s, o)))); }
    const w = inner(B2) + o; b.quad([-w, y0(B2), B2 + o], [w, y0(B2), B2 + o], [w, y1(B2), B2 + o], [-w, y1(B2), B2 + o]);
  };
  b.m(0xffffff, 0.42, { role: Role.Band }); strip((z) => sheer(z) - 0.02, bandTop);
  b.m(0x9c2e24, 0.42, { role: Role.Trim }); strip(bandTop, capY);

  if (lo) { far(b, zs); return b.build(); }
  const k = new Kit(b, hero ? 0 : hi ? 1 : 2);

  // Stern number and side registrations.
  b.m(0xe0dcd2, 0.5, { role: Role.Num, uv: UV.num, glow: 0.25 });
  { const at = (x: number, t: number): V3 => { const p = hp(HL, t, 1); return [x, p[1], p[2] + 0.012]; }; b.quad(at(-0.3, 0.5), at(0.3, 0.5), at(0.3, 0.82), at(-0.3, 0.82)); }
  b.m(0x1e1a16, 0.5, { role: Role.Reg, uv: UV.reg });
  for (const s of [1, -1]) {
    const q = ord(s, [-3.35, -2.95, -2.55]);
    b.grid([0.14, 0.34].map((d) => q.map((z) => wp(z, sheer(z) + d, s, 0.012))), [0, 1].map((v) => q.map((_, i) => [i / 2, v] as UV2)));
  }

  // Continuous rubber strake with a moulded groove.
  b.m(0x303032, 0.7, { role: Role.Rubber });
  const path = plan(zs, (z) => beam(z) - 0.06, -HL - 0.02, HL + 0.02, 0.3, hi ? 3 : 1);
  sweep(b, path, sheer, hi ? [[-0.08, -0.09], [0.03, -0.075], [0.065, -0.03], [0.05, 0], [0.065, 0.03], [0.03, 0.075], [-0.08, 0.09]] : [[-0.06, -0.09], [0.065, 0], [-0.06, 0.09]]);
  b.m(0xffffff, 0.5, { role: Role.HullLed, glow: 0.45 });
  // Just under the yellow band, stopping short of the bow panel.
  for (const s of [1, -1]) { const q = ord(s, [-3.6, -3.0, 3.5, 5.2, B2 - 0.1]); b.grid([0.03, hi ? 0.075 : 0.09].map((d) => q.map((z) => wp(z, sheer(z) + d, s, 0.015)))); }

  // ---- decks and lining ----
  const span = (z0: number, z1: number) => [z0, ...wzs.filter((z) => z > z0 + 0.05 && z < z1 - 0.05), z1];
  b.m(0x4a4a4c, 0.9, { role: Role.Mat }); deck(() => AFT, inner, span(CAB1, B2));
  b.m(0x3e3c3c, 0.9, { role: Role.Mat });
  { const fz = zs.filter((z) => z < CAB0).concat(CAB0); deck((z) => Math.max(FORE, sheer(z) + 0.02), (z) => (z < B0 ? beam(z) - 0.1 : inner(z)), fz); }
  for (const s of [1, -1]) {
    const q = ord(-s, wzs);
    k.inside = hero; k.wood(WOOD2, 3); k.inside = false;
    b.grid([q.map((z) => wp(z, DECK, s, -0.06)), q.map((z) => wp(z, capY(z) + 0.04, s, -0.06))]);
    b.grid([q.map((z) => wp(z, capY(z) + 0.04, s, -0.06)), q.map((z) => wp(z, capY(z) + 0.04, s, 0.025))]);
    const o = ord(s, wzs); if (hi) b.grid([o.map((z) => wp(z, capY(z) - 0.01, s, 0.025)), o.map((z) => wp(z, capY(z) + 0.04, s, 0.025))]);
  }
  { const w = inner(B2); b.box(-w, AFT, B2 - 0.06, w, capY(B2) + 0.04, B2 - 0.005, 1); b.box(-w, capY(B2) - 0.01, B2 - 0.005, w, capY(B2) + 0.04, B2 + 0.025, 1); }

  k.inside = hero; cabin(k); k.inside = false;
  if (hero) heroFittings(b, { c0: CAB0, c1: CAB1, w0: W0, bay: BAY, eave: EAVE, deck: DECK, aft: AFT, fore: FORE, head: HEAD, dw: DW, rows: ROWS, helm: HELM, w: cabW, glass: k.glass });
  else fittings(k);
  b.cover = 0.7;
  if (hero) b.occ = STAND_IN;
  person(b, HELM[0], DECK, HELM[1], 0, r, hi ? 0 : 1, true, 0.5);
  b.occ = 0;
  // Moored boats drawn at the middle level carry passengers too.
  const crowd = passengers || lod === 1;
  if (crowd) {
    // Window seats first, spread along the cabin.
    SEATED.slice(0, hi ? 13 : 8).forEach(([i, j], n) => {
      b.occ = 0.1 + (n / (hi ? 13 : 8)) * 0.85;
      person(b, COLS[j], DECK, ROWS[i], r.range(-0.2, 0.2), r, hi ? 2 : 1);
    });
    b.occ = 0;
  }
  b.cover = 0;
  roof(b, k);
  decks(k);
  if (crowd) [[1, 5.9, 0.2], [-1, 5.6, 0.35], [1, 4.9, 0.6]].forEach(([s, z, o]) => {
    b.occ = o; person(b, s * 1.35, AFT - 0.03, z, (s * Math.PI) / 2 + r.range(-0.25, 0.25), r, hi ? 0 : 3); b.occ = 0;
  });
  fenders(k);
  if (hero && !panes) { panes = new THREE.BufferGeometry(); panes.setAttribute('position', new THREE.Float32BufferAttribute(k.glass, 3)); panes.computeVertexNormals(); }
  return b.build();
}

/** Window frames, bulkheads, doors and lanterns. */
function cabin(k: Kit) {
  const b = k.b, q = k.q, mid = q === 2;
  const posts = Array.from({ length: 7 }, (_, i) => W0 + i * BAY);
  const ly = (TRANSOM + HEAD) / 2;

  for (const s of [-1, 1]) {
    const P = (z: number, y: number, o = 0): V3 => [s * (cabW(z) + o), y, z];
    b.cover = 0.3;
    // Deep side members: sill, transom and header.
    const run = (y0: number, y1: number, t: number, z0 = W0) => {
      const list = mid ? (z0 < W0 ? [z0, -3.0, CAB1] : [W0, CAB1]) : z0 < W0 ? [z0, -4.4, W0, -3.0, CAB1] : [W0, -3.0, CAB1];
      for (let i = 0; i + 1 < list.length; i++) k.bar(P(list[i], (y0 + y1) / 2), P(list[i + 1], (y0 + y1) / 2), t, y1 - y0);
    };
    k.wood(WOOD, 2);
    if (mid) run(1.12, SILL, 0.1); else { run(1.12, SILL - 0.03, 0.07); run(SILL - 0.035, SILL, 0.13); } run(TRANSOM - 0.03, TRANSOM + 0.03, 0.08); run(HEAD, EAVE, 0.09, CAB0);
    k.wood(WOOD, 1);
    for (let i = 0; i < 7; i++) {
      const [x, , z] = P(posts[i], 0), t = i === 0 || i === 6 ? 0.07 : 0.045;
      k.bx(x - 0.05, SILL, z - t, x + 0.05, HEAD, z + t, 3);
      if (q === 0) b.block(x - 0.058, SILL, z - t - 0.008, x + 0.058, SILL + 0.07, z + t + 0.008, 0.008);
    }
    // Number stacked on the front post.
    {
      b.m(0xe8e2d6, 0.5, { role: Role.NumStack, uv: UV.numStack });
      const x = s * (cabW(W0) + 0.056), d = s * 0.06;
      b.quad([x, 1.42, W0 + d], [x, 1.42, W0 - d], [x, 1.82, W0 - d], [x, 1.82, W0 + d]);
    }
    for (let i = 0; i < 6; i++) {
      const z = W0 + (i + 0.5) * BAY;
      k.lantern(s * (cabW(z) + 0.01), ly, z, HEAD);
      if (q === 0) {
        // Inner stop beads give each opening a second reveal.
        k.wood(WOOD2);
        const a = posts[i] + 0.05, c = posts[i + 1] - 0.05;
        for (const e of [a, c]) b.box(P(e, 0, -0.03)[0] - 0.012, SILL, e - 0.012, P(e, 0, -0.03)[0] + 0.012, TRANSOM, e + 0.012, 3);
        b.beam(P(a, TRANSOM - 0.045, -0.03), P(c, TRANSOM - 0.045, -0.03), 0.024, 0.03, 0, [0, 1, 0], false);
      }
    }
    // Rolled blinds in some upper lights.
    if (!mid) for (const i of s > 0 ? [1, 4] : [2]) {
      b.m(0x8a6a48, 0.9); const a = posts[i] + 0.05, c = posts[i + 1] - 0.05;
      b.tube(P(a, HEAD - 0.03, -0.1), P(c, HEAD - 0.03, -0.1), 0.03, 0.03, 6, true);
    }
    // Open helm bay: a rail that slopes down to the foredeck.
    b.cover = 0.15;
    k.wood(WOOD);
    const top = 1.62, foot = capY(B1) + 0.02;
    k.bar(P(W0, top), P(CAB0 + 0.05, top), 0.07, 0.05);
    k.bar(P(CAB0 + 0.05, top), P(B0 + 0.25, capY(B0 + 0.25) + 0.02), 0.07, 0.05);
    if (mid) k.slats(P(CAB0 + 0.05, top), P(W0, top), top - 1.15);
    else {
      k.slats(P(CAB0 + 0.08, top), P(W0 - 0.06, top), top - foot + 0.05, 0.15);
      for (const z of [-5.45, -5.25]) { const y = lerp(capY(B0 + 0.25) + 0.02, top, (z - B0 - 0.25) / (CAB0 + 0.05 - B0 - 0.25)); k.bar(P(z, capY(z)), P(z, y), 0.03, 0.03, [0, 0, 1]); }
    }
    b.cover = 0;
    k.ring(P(-4.45, 1.42, 0.11), 'x');
  }

  // ---- bulkheads ----
  for (const e of [-1, 1]) {
    const z = e < 0 ? CAB0 : CAB1, w = cabW(z), floor = e < 0 ? FORE : AFT, sill = 1.36, o = e * 0.04;
    b.cover = 0.35;
    k.wood(WOOD2, 5); b.box(-w, DECK, z - 0.03, w, floor, z + 0.03, 11);
    for (const s of [-1, 1]) {
      const x0 = s * DW, x1 = s * w, xm = (x0 + x1) / 2;
      // Lower panel with a raised frame around a recessed field.
      k.wood(WOOD2, 5); b.box(x0, floor, z - 0.03, x1, sill, z + 0.03, 11);
      k.wood(WOOD);
      k.bx(x0, sill - 0.02, z - 0.07, x1, sill + 0.03, z + 0.07, 0);
      k.bx(x0, TRANSOM - 0.03, z - 0.045, x1, TRANSOM + 0.03, z + 0.045, 8);
      k.bx(x0, HEAD, z - 0.05, x1, EAVE, z + 0.05, 10);
      k.bx(x0 - 0.05, floor, z - 0.06, x0 + 0.05, EAVE, z + 0.06, 3);
      if (e < 0) k.bx(x1 - 0.06, floor, z - 0.06, x1 + 0.06, EAVE, z + 0.06, 3);
      if (mid) {
        // One raised field stands in for the frame.
        k.wood(WOOD, 0); const p = x0 + s * 0.12, o2 = x1 - s * 0.12;
        b.face([0, 0, e], [p, floor + 0.1, z + e * 0.04], [o2, floor + 0.1, z + e * 0.04], [o2, sill - 0.1, z + e * 0.04], [p, sill - 0.1, z + e * 0.04]);
      } else for (const f of [e, -e]) {
        if (e < 0 && f > 0) continue;
        const a = z + f * 0.03, c = z + f * 0.05;
        k.bx(x0 + s * 0.12, floor + 0.1, a, x1 - s * 0.12, floor + 0.16, c, 8); k.bx(x0 + s * 0.12, sill - 0.16, a, x1 - s * 0.12, sill - 0.1, c, 8);
        for (const x of [x0 + s * 0.15, x1 - s * 0.15]) k.bx(x - 0.03, floor + 0.16, a, x + 0.03, sill - 0.16, c, 3);
      }
      const a = x0 + s * 0.05, c = x1 - s * 0.05;
      if (e > 0) {
        // Two sliding panes; the outer one is drawn half open on the port side.
        const open = s < 0 ? 0.3 : 0;
        k.wood(LIGHT); k.bx(xm - s * open - 0.025, sill, z - 0.025, xm - s * open + 0.025, TRANSOM, z + 0.025, 3);
        if (!mid) for (const y of [sill + 0.05, TRANSOM - 0.05]) k.bx(a, y - 0.02, z - 0.02, c - s * open, y + 0.02, z + 0.02, 8);
        k.paneZ(a, c - s * open, sill + 0.03, TRANSOM - 0.03, z + 0.005);
        sign(b, UV.notice, xm + s * (0.28 - open), TRANSOM - 0.22, z + 0.02, 0.2, 0.2, 1);
        sign(b, UV.seated, xm - s * 0.25, TRANSOM + 0.1, z + o, 0.42, 0.1, 1);
      } else {
        // Casement hinged at the top and propped open.
        const y0 = TRANSOM - 0.04, L = 0.48, dz = -0.36, dy = -0.3;
        k.wood(WOOD);
        k.bar([a, y0 + dy, z + dz], [c, y0 + dy, z + dz], 0.04, 0.04);
        for (const x of [a + s * 0.02, c - s * 0.02]) k.bar([x, y0, z], [x, y0 + dy, z + dz], 0.04, 0.04, [1, 0, 0]);
        k.pane([a, y0, z], [c, y0, z], [c, y0 + dy, z + dz], [a, y0 + dy, z + dz]);
        if (!mid) { k.steel(); b.tube([xm, y0 - L, z], [xm, y0 + dy, z + dz], 0.008, 0.008, 4); }
      }
      k.lantern(xm + s * 0.15, ly - (e > 0 ? 0.04 : -0.02), z + e * (e > 0 ? 0.16 : q === 0 ? 0.12 : 0.02), HEAD);
      // Door leaf swung outward.
      const hx = s * (DW + 0.02), len = 0.46, ang = 0.18, dx = s * Math.sin(ang), dz = e * Math.cos(ang);
      const D = (u: number, y: number): V3 => [hx + dx * u, y, z + e * 0.06 + dz * u];
      k.wood(WOOD);
      if (!mid) k.bar(D(0.03, floor + 0.03), D(0.03, EAVE - 0.04), 0.04, 0.06, [dx, 0, dz]);
      k.bar(D(len, floor + 0.03), D(len, EAVE - 0.04), 0.04, 0.06, [dx, 0, dz]);
      k.bar(D(0, EAVE - 0.07), D(len, EAVE - 0.07), 0.04, 0.07);
      k.bar(D(0, 1.36), D(len, 1.36), 0.04, 0.08);
      k.wood(WOOD2, 5); k.bar(D(0.03, (floor + 1.36) / 2), D(len, (floor + 1.36) / 2), 0.025, 1.36 - floor - 0.08);
      k.pane(D(0.05, 1.4), D(len - 0.03, 1.4), D(len - 0.03, EAVE - 0.1), D(0.05, EAVE - 0.1));
      if (q === 0) { k.steel(); const p = D(len - 0.02, 1.5); b.tube([p[0] - s * 0.05, 1.42, p[2]], [p[0] - s * 0.05, 1.6, p[2]], 0.01, 0.01, 6, true); }
    }
    // Header under the hood; the rideable boat leaves the front one open to daylight.
    k.wood(WOOD2, 4); if (q > 0 || e > 0) b.box(-DW, EAVE, z - 0.04, DW, HOOD - 0.04, z + 0.04, 2);
    // Threshold stripe.
    if (!mid) { b.m(0xc8a030, 0.6); b.box(-DW + 0.05, floor, z - 0.04, DW - 0.05, floor + 0.012, z + 0.04); }
  }
  if (mid) {
    // Warm backdrop on the far side only, so mid-distance cabins read as lit.
    b.m(0x3a2a22, 0.6, { role: Role.Backlit, glow: 0.9, cover: 0.5 });
    for (const s of [-1, 1]) { const q2 = ord(-s, [W0, CAB1 - 0.1]); b.grid([1.15, EAVE].map((y) => q2.map((z) => [s * (cabW(z) - 0.08), y, z] as V3))); }
  }
  b.cover = 0;
}

/** Floor, ceiling and furniture of the traffic model. */
function fittings(k: Kit) {
  const b = k.b, hi = k.q === 1;
  b.cover = 0.75;
  const fl = [CAB0, W0, CAB1];
  k.wood(0x7a5a44, 3, 0.5); b.grid([...fl].reverse().map((z) => [[-cabW(z) + 0.06, DECK, z], [cabW(z) - 0.06, DECK, z]] as V3[]));
  k.wood(0x8a5e44, 3, 0.45);
  for (const s of [-1, 1]) b.grid(fl.map((z) => { const a: V3 = [s * NW, EAVE - 0.004, z], c: V3 = [s * cabW(z), EAVE - 0.004, z]; return s > 0 ? [a, c] : [c, a]; }));
  b.quad([-NW, EAVE - 0.004, CAB0 + 1.4], [NW, EAVE - 0.004, CAB0 + 1.4], [NW, EAVE - 0.004, CAB1 - 1.3], [-NW, EAVE - 0.004, CAB1 - 1.3]);
  k.wood(WOOD2);
  for (let i = 1; i < BAYS; i += hi ? 1 : 2) { const z = CAB0 + i * BAY; b.cbox(0, EAVE - 0.04, z, cabW(z) * 2, 0.07, 0.06, 10); }
  b.m(0xfff0dc, 0.5, { role: Role.Lamp, glow: 2.2, cover: 0 });
  for (let i = 2; i < BAYS; i += 2) b.cbox(0, EAVE - 0.03, CAB0 + (i + 0.5) * BAY, 0.14, 0.05, 0.18, 2);
  for (const z of ROWS) for (const s of [-1, 1]) {
    const x0 = s * 0.42, x1 = s * 1.6;
    k.wood(LIGHT);
    if (hi) {
      b.box(x0, DECK + 0.41, z - 0.2, x1, DECK + 0.45, z + 0.2, 1);
      for (const y of [0.6, 0.72, 0.84]) b.box(x0, DECK + y, z + 0.22, x1, DECK + y + 0.09, z + 0.25, 10);
      k.wood(WOOD2); for (const x of [x0 + s * 0.1, x1 - s * 0.1]) b.box(x - 0.025, DECK, z - 0.15, x + 0.025, DECK + 0.41, z + 0.18, 3);
    } else {
      b.face([0, 1, 0], [x0, DECK + 0.45, z - 0.2], [x1, DECK + 0.45, z - 0.2], [x1, DECK + 0.45, z + 0.2], [x0, DECK + 0.45, z + 0.2]);
      b.m(LIGHT, 0.4, { role: Role.Slats, metal: -0.12 });
      b.card([x0, DECK + 0.58, z + 0.23], [x1, DECK + 0.58, z + 0.23], [x1, DECK + 0.94, z + 0.23], [x0, DECK + 0.94, z + 0.23]);
    }
  }
  k.wood(WOOD, 5);
  b.box(0.55, DECK, CAB0 + 0.05, 1.3, 1.3, CAB0 + 0.4); b.box(-1.3, DECK, CAB0 + 0.05, -0.6, 1.15, CAB0 + 0.4);
  k.wood(WOOD2);
  b.box(0.72, DECK, HELM[1] - 0.2, 1.14, DECK + 0.5, HELM[1] + 0.2); b.box(0.72, DECK + 0.6, HELM[1] + 0.2, 1.14, DECK + 0.9, HELM[1] + 0.24, 1);
  b.box(-DW, DECK, CAB0, DW, 0.66, CAB0 + 0.25, 9); if (hi) { b.box(-DW, DECK, CAB0 + 0.25, DW, 0.53, CAB0 + 0.5, 9); b.box(-DW, DECK, CAB1 - 0.3, DW, 0.56, CAB1, 9); }
  if (hi) { b.m(0x3a2416, 0.4); b.torus([0.93, 1.25, CAB0 + 0.5], 0.17, 0.018, 'z', 12, 3); b.cbox(0.93, 1.25, CAB0 + 0.5, 0.34, 0.025, 0.025, 0); b.cbox(0.93, 1.25, CAB0 + 0.5, 0.025, 0.34, 0.025, 0); }
}

/** Cambered roof: wings overhang the stern around a notch, and raised hoods cover both doorways. */
function roof(b: Builder, k: Kit | null) {
  const q = k ? k.q : 3, hi = q < 2, lo = q === 3;
  const R0 = CAB0 - 0.18, R1 = CAB1 + 0.52, rw = (z: number) => cabW(z) + 0.12;
  const ry = (x: number) => ROOF - 0.018 * x * x;
  const rz = lo ? [R0, -3.2, R1] : hi ? [R0, -4.4, -3.6, -2.8, R1] : [R0, -4.0, -2.8, R1];
  const ks = lo ? [0, 1] : [0, 0.5, 1];
  const paint = () => b.m(0xbab7b0, 0.6, { role: Role.Roof });
  const edge = () => b.timber(WOOD2, -1, 0, 0.4);
  const T = 0.045; // thickness of the pale cap
  const H0 = CAB0 + 1.4, H1 = CAB1 - 1.3, HF = CAB0 - 0.5, HA = CAB1 + 0.04;
  const top = (x0: number, x1: number, z0: number, z1: number) => b.face([0, 1, 0], [x0, ry(x0), z0], [x1, ry(x1), z0], [x1, ry(x1), z1], [x0, ry(x0), z1]);
  if (q === 0) { paint(); roofCells(CAB0, BAY, H0, H1, CW, (x0, x1, a, c, open) => { if (!open) top(x0, x1, a, c); }); }
  for (const s of [-1, 1]) {
    const X = (z: number, u: number) => s * lerp(NW, rw(z), u);
    const span = (list: number[]) => b.grid([...list].reverse().map((z) => (s > 0 ? ks : [...ks].reverse()).map((u) => [X(z, u), ry(X(z, u)), z] as V3)));
    paint();
    if (q === 0) { span([R0, -4.4, H0]); span([H1, R1]); top(s * CW, s * rw(0), H0, H1); } else span(rz);
    const o = ord(s, rz);
    // Pale lip over a timber fascia.
    b.grid([o.map((z) => [s * rw(z), ry(rw(z)) - T, z] as V3), o.map((z) => [s * rw(z), ry(rw(z)), z] as V3)]);
    for (const [z, f] of [[R0, -1], [R1, 1]]) {
      const a = s * NW, c = s * rw(z);
      paint(); b.face([0, 0, f], [a, ry(a) - T, z], [c, ry(c) - T, z], [c, ry(c), z], [a, ry(a), z]);
      edge(); b.face([0, 0, f], [a, EAVE, z], [c, EAVE, z], [c, ry(c) - T, z], [a, ry(a) - T, z]);
    }
    edge(); b.s.metal = 2.4;
    b.grid([o.map((z) => [s * (rw(z) - 0.01), EAVE, z] as V3), o.map((z) => [s * (rw(z) - 0.01), ry(rw(z)) - T, z] as V3)]);
    // Soffit.
    if (!lo) b.grid([o.map((z) => [s * rw(z), EAVE, z] as V3), o.map((z) => [s * (cabW(z) - 0.02), EAVE, z] as V3)]);
    for (const [z0, z1] of [[CAB1, R1], [R0, CAB0]]) {
      b.face([0, -1, 0], [s * NW, EAVE, z0], [s * rw(z0), EAVE, z0], [s * rw(z1), EAVE, z1], [s * NW, EAVE, z1]);
      b.face([-s, 0, 0], [s * NW, EAVE, z0], [s * NW, EAVE, z1], [s * NW, ry(NW), z1], [s * NW, ry(NW), z0]);
    }
  }
  paint(); if (q > 0) b.face([0, 1, 0], [-NW, ry(NW), H0], [NW, ry(NW), H0], [NW, ry(NW), H1], [-NW, ry(NW), H1]);
  // Hoods.
  for (const [z0, z1, c0, c1] of [[HF, H0, CAB0, H0], [H1, HA, H1, CAB1]]) {
    paint(); b.box(-NW - 0.03, HOOD - T, z0 - 0.03, NW + 0.03, HOOD, z1 + 0.03, 1);
    edge(); b.box(-NW, ROOF - 0.01, z0, NW, HOOD - T, z1, 3);
    if (!lo) {
      b.face([0, -1, 0], [-NW, ROOF - 0.01, z0], [NW, ROOF - 0.01, z0], [NW, ROOF - 0.01, z1], [-NW, ROOF - 0.01, z1]);
      // The well seen from inside.
      if (q === 0) b.m(0xc4b8a2, 0.7, { role: Role.Ceiling, cover: 0.5 }); else b.timber(0x5a3426, 3, 0.7, 0.45);
      b.face([0, -1, 0], [-NW, ROOF - 0.025, c0], [NW, ROOF - 0.025, c0], [NW, ROOF - 0.025, c1], [-NW, ROOF - 0.025, c1]);
      const w = NW - 0.01, y = ROOF - 0.02;
      if (q === 0) b.timber(DARK, -1, 0.5, GLOSS);
      if (hi) for (const zz of [lerp(c0, c1, 0.33), lerp(c0, c1, 0.66)]) b.box(-w, y - 0.05, zz - 0.025, w, y, zz + 0.025, 10);
      b.face([1, 0, 0], [-w, EAVE - 0.01, c0], [-w, EAVE - 0.01, c1], [-w, y, c1], [-w, y, c0]);
      b.face([-1, 0, 0], [w, EAVE - 0.01, c0], [w, EAVE - 0.01, c1], [w, y, c1], [w, y, c0]);
      const zi = c0 === CAB0 ? c1 : c0;
      b.face([0, 0, c0 === CAB0 ? -1 : 1], [-w, EAVE - 0.01, zi], [w, EAVE - 0.01, zi], [w, y, zi], [-w, y, zi]);
    }
  }
  // Mast with a crossbar.
  edge();
  const mt = lo ? 0.06 : 0.045;
  if (k) { if (hi) b.box(-0.12, ROOF - 0.02, MAST - 0.12, 0.12, ROOF + 0.05, MAST + 0.12); b.tube([0, ROOF, MAST], [0, MAST_TOP - 0.06, MAST], 0.07, 0.05, hi ? 8 : 6, true); }
  else b.box(-mt, ROOF - 0.02, MAST - mt, mt, MAST_TOP - (lo ? 0 : 0.06), MAST + mt, lo ? 3 : 1);
  b.box(-0.28, MAST_TOP - 0.2, MAST - 0.025, 0.28, MAST_TOP - (lo ? 0.13 : 0.15), MAST + 0.025, lo ? 1 : 0);
  if (!k) return;
  b.m(0xfff0dc, 0.4, { role: Role.Nav, glow: 1.4 }); b.cbox(0, MAST_TOP - 0.03, MAST, 0.06, 0.06, 0.06, 1);
  // Raised rails along the roof edges.
  b.m(0x8c8880, 0.5, { metal: 0.3 });
  for (const s of [-1, 1]) {
    const y = (z: number) => ry(rw(z)) + 0.09, list = [R0 + 0.5, -3.6, -2.8, R1 - 0.4];
    for (let i = 0; i < 3; i++) k.bar([s * (rw(list[i]) - 0.1), y(list[i]), list[i]], [s * (rw(list[i + 1]) - 0.1), y(list[i + 1]), list[i + 1]], 0.035, 0.035);
    for (let i = 0; i <= 6; i += hi ? 1 : 2) { const z = lerp(R0 + 0.55, R1 - 0.45, i / 6), x = s * (rw(z) - 0.1); b.box(x - 0.015, ry(x) - 0.01, z - 0.02, x + 0.015, y(z), z + 0.02, 3); }
  }
  // Navigation lights.
  for (const s of [-1, 1]) {
    b.m(s < 0 ? 0xff2a18 : 0x30e070, 0.4, { role: Role.Nav, glow: 1.4 });
    b.cbox(s * (rw(R0) - 0.15), ry(1.4) + 0.03, R0 + 0.12, 0.06, 0.06, 0.08, 1);
  }
  b.m(0xffffff, 0.5, { role: Role.Led, glow: hi ? 0.7 : 0.9 });
  for (const s of [1, -1]) { const o = ord(s, [-2.8, CAB1]); b.grid([EAVE + 0.005, EAVE + (hi ? 0.03 : 0.05)].map((y) => o.map((z) => [s * (rw(z) + 0.002), y, z] as V3))); }
  if (hi) { b.m(0x222222, 0.5); b.tube([-1.6, ROOF - 0.05, R1 - 0.2], [-1.6, ROOF + 0.3, R1 - 0.2], 0.012, 0.006, 4); }
}

/** Aft deck rails and benches, and the foredeck rail. */
function decks(k: Kit) {
  const b = k.b, q = k.q, mid = q === 2;
  const rail = 1.72, low = 1.34, zb = 6.6, X = (z: number) => inner(z) - 0.03;
  const post = (x: number, z: number) => {
    k.wood(WOOD);
    k.bx(x - 0.045, 1.05, z - 0.045, x + 0.045, rail + 0.1, z + 0.045, 3);
    { k.wood(WOOD2); k.bx(x - 0.06, rail + 0.1, z - 0.06, x + 0.06, rail + 0.17, z + 0.06, 0); }
  };
  const fence = (a: [number, number], c: [number, number]) => {
    k.wood(WOOD);
    const at = (p: [number, number], y: number): V3 => [p[0], y, p[1]];
    k.bar(at(a, rail), at(c, rail), 0.08, 0.05);
    k.bar(at(a, low), at(c, low), 0.05, 0.04);
    k.slats(at(a, rail), at(c, rail), rail - 1.1, 0.17);
  };
  for (const s of [-1, 1]) {
    const z0 = s < 0 ? 4.75 : CAB1 + 0.1;
    fence([s * X(z0), z0], [s * X(zb), zb]);
    for (const z of [z0, 5.65, zb]) post(s * X(z), z);
    // Slatted bench along the side.
    const b0 = s < 0 ? 4.72 : CAB1 + 0.08, b1 = zb - 0.12;
    k.wood(LIGHT);
    if (mid) {
      b.m(LIGHT, 0.4, { role: Role.Slats, metal: 0.095 });
      b.face([0, 1, 0], [s * 1.14, AFT + 0.42, b0], [s * 1.6, AFT + 0.42, b0], [s * 1.6, AFT + 0.42, b1], [s * 1.14, AFT + 0.42, b1]);
      k.wood(WOOD2); b.box(s * 1.16, AFT + 0.3, b0, s * 1.19, AFT + 0.42, b1, 7);
      for (const z of [b0 + 0.1, b1 - 0.1]) b.box(s * 1.18, AFT, z - 0.025, s * 1.58, AFT + 0.4, z + 0.025, 11);
    }
    else {
      for (let i = 0; i < 5; i++) { const x = 1.14 + i * 0.095; k.bx(s * x, AFT + 0.385, b0, s * (x + 0.075), AFT + 0.42, b1, 1); }
      k.wood(WOOD2);
      k.bx(s * 1.16, AFT + 0.3, b0, s * 1.19, AFT + 0.385, b1, 2);
      for (const z of [b0 + 0.1, (b0 + b1) / 2, b1 - 0.1]) k.bx(s * 1.18, AFT, z - 0.025, s * 1.58, AFT + 0.385, z + 0.025, 3);
    }
    // Steel bow rail.
    k.steel();
    const seg = q === 0 ? 8 : mid ? 3 : 4, p0: V3 = [s * 0.75, 1.72, -6.6], p1: V3 = [s * 1.05, 1.72, -6.05];
    b.tube(p0, p1, 0.022, 0.022, seg);
    for (const p of [p0, p1]) b.tube([p[0], FORE, p[2]], p, 0.022, 0.022, seg);
  }
  fence([-X(zb), zb], [X(zb), zb]);
  // Gate on the port side, folded back.
  { post(-X(CAB1 + 0.1), CAB1 + 0.1); k.wood(WOOD); k.bar([-X(4.75) + 0.1, rail - 0.05, 4.8], [-X(5.3) + 0.1, rail - 0.05, 5.35], 0.04, 0.04); k.slats([-X(4.75) + 0.1, rail - 0.05, 4.8], [-X(5.3) + 0.1, rail - 0.05, 5.35], 0.5, 0.17); }
  k.ring([-1.05, 1.45, zb + 0.11], 'z'); k.ring([1.05, 1.45, zb + 0.11], 'z');
  b.m(0xf4f0e8, 0.4, { role: Role.Nav, glow: 1.5 }); b.cbox(0, 1.45, zb + 0.05, 0.08, 0.1, 0.06, 0);
  // Cleats, a coiled line and a hatch on the foredeck.
  for (const s of [-1, 1]) {
    k.steel(); b.cbox(s * 0.95, FORE + 0.04, -5.8, 0.05, 0.08, 0.05); b.cbox(s * 0.95, FORE + 0.09, -5.8, 0.05, 0.03, 0.22, mid ? 1 : 0);
    k.rope([s * 0.95, FORE + 0.08, -5.8], s > 0 ? [0.45, FORE + 0.03, -6.3] : [-0.6, FORE + 0.01, -6.5], 0.03);
  }
  b.m(0xa89c84, 0.95);
  const coils = q === 0 ? [0.2, 0.16, 0.12, 0.17] : mid ? [0.17] : [0.19, 0.13];
  coils.forEach((R, i) => b.torus([0.4, FORE + 0.025 + (i === 3 ? 0.035 : 0), -6.35], R, mid ? 0.05 : 0.024, 'y', q === 0 ? 14 : mid ? 7 : 10, mid ? 3 : q ? 3 : 5));
  b.m(0x55565a, 0.6); b.box(-0.62, FORE, -6.3, -0.12, FORE + 0.035, -5.75);
  b.m(0x2a2a2c, 0.7); b.box(-0.42, FORE + 0.035, -5.84, -0.32, FORE + 0.05, -5.8);
}

function fenders(k: Kit) {
  const b = k.b, mid = k.q === 2;
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const z = -3.9 + i * 2.0 + (s < 0 ? 0.15 : 0), x = s * (beam(z) + 0.08), y = sheer(z) - 0.24;
      k.tyre([x, y, z], 'x');
      for (const d of mid ? [0.15] : [-0.3, 0.3]) {
        const t: V3 = [x - s * 0.08, sheer(z) + 0.1, z + d];
        k.rope([x, y + 0.24, z + d * 0.3], t, 0.015);
        if (k.q === 0) k.rope(t, [s * (inner(z) + 0.03), sheer(z) + 0.14, z + d], 0.03);
      }
    }
    // Yellow elbow vents on the ledge.
    b.m(0xffffff, 0.45, { role: Role.Band });
    for (const z of [-1.5, 2.7]) {
      const x = s * (inner(z) + 0.1), y = sheer(z);
      if (mid) { b.tube([x, y, z], [x, y + 0.18, z], 0.055, 0.055, 5); b.tube([x + s * 0.03, y + 0.16, z], [x - s * 0.1, y + 0.17, z], 0.058, 0.058, 5); continue; }
      b.tube([x, y, z], [x, y + 0.16, z], 0.055, 0.055, 8); b.tube([x + s * 0.03, y + 0.15, z], [x - s * 0.1, y + 0.17, z], 0.058, 0.058, 8, true);
    }
    // Large tyres on the bow corners, resting against the hull.
    const c: V3 = [s * 0.8, 0.52, hp(-HL, 0.85, 1)[2] - 0.13];
    k.tyre(c, 'z', 1.3);
    k.rope([c[0], c[1] + 0.3, c[2]], [c[0], sheer(-7) + 0.1, -7.06], 0.03); if (!mid) k.rope([c[0], sheer(-7) + 0.1, -7.06], [c[0], FORE + 0.01, -6.7], 0.03);
    k.tyre([s * 1.68, sheer(7) + 0.02, 6.86], 'y', 1.05);
  }
}

/** Silhouette for distance. A recessed core behind real posts keeps some parallax; the shader paints the windows. */
function far(b: Builder, zs: number[]) {
  b.m(0x3a2a22, 0.6, { role: Role.Cabin, glow: 1.2 });
  b.box(-CW + 0.14, 1.1, W0 + 0.08, CW - 0.14, EAVE, CAB1 - 0.08, 3);
  b.box(-cabW(CAB0), 1.1, CAB0, cabW(CAB0), EAVE, CAB0 + 0.05, 11);
  b.m(WOOD, 0.6);
  for (const s of [-1, 1]) {
    const x = s * CW;
    b.box(x - 0.05, TRANSOM - 0.04, W0, x + 0.05, TRANSOM + 0.04, CAB1, 7);
    b.box(x - 0.05, 1.15, W0, x + 0.05, SILL + 0.02, CAB1, 7);
    for (let i = 0; i <= 6; i++) { const z = W0 + i * BAY, xx = s * (cabW(z) + 0.03); b.face([s, 0, 0], [xx, 1.2, z - 0.07], [xx, 1.2, z + 0.07], [xx, EAVE, z + 0.07], [xx, EAVE, z - 0.07]); b.face([0, 0, 1], [xx, 1.2, z], [xx - s * 0.17, 1.2, z], [xx - s * 0.17, EAVE, z], [xx, EAVE, z]); }
    b.box(s * cabW(CAB0) - 0.07, 1.1, CAB0, s * cabW(CAB0) + 0.07, EAVE, CAB0 + 0.14, 3);
    b.box(s * DW - 0.04, AFT, CAB1, s * DW + 0.04, EAVE, CAB1 + 0.45, 7);
  }
  b.box(-1.6, 1.66, CAB1, 1.6, 1.75, 6.6, 3);
  b.m(WOOD, 0.5, { role: Role.Slats, metal: 0.3 });
  b.box(-CW + 0.05, 1.1, CAB0, CW - 0.05, 1.62, W0, 7);
  b.box(-1.6, 1.1, CAB1, 1.6, 1.66, 6.6, 3);
  b.m(0x303032, 0.7, { role: Role.Rubber });
  for (const s of [1, -1]) { const q = ord(s, zs); b.grid([-0.1, 0.08].map((d) => q.map((z) => [s * (beam(z) - 0.02), sheer(z) + d, z] as V3))); }
  roof(b, null);
}
