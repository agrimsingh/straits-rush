// Baker side of the relighting pass (see api.ts).
import { hexToRgb, rgbToHex } from '../../core/geom';
import type { Hex, Vec3 } from '../../core/types';
import type { HeroBuilding, HeroInstance, HeroMesh, HeroModule, HeroSurface, HeroWindow } from '../api';
import { Bvh } from '../tools/bvh';
import { flatInstances, instSurfs, xfDir, xfPoint } from '../tools/mesh';
import type { Table } from '../tools/mesh';
import type { Relight, RelightDay, RelightNight } from './api';

type Day = Required<RelightDay>;
const DAY: Day = {
  contrast: 1, ref: 0, form: 0.5, range: [0.5, 1.5], reach: 6, inter: 0.3, ground: 0.45, side: [-0.85, 0.52], sideK: 0.2,
  tint: 0.4, bounce: 1, base: 0, lift: 1, even: 0, tone: 1, cool: 0, knee: 1, vertex: 0.6, rise: [1, 30], glass: 0.5, glassGain: 1,
};
const SKIP = new Set(['emissive', 'glass-clear', 'foliage', 'soil', 'fabric']);
const GROUND = new Set(['lobby', 'shop', 'cafe', 'restaurant', 'kopitiam']);
const LIT_ROOMS = new Set(['office', 'office-open', 'meeting', 'hotel', 'home']);

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const toLin = (c: number) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const toSrgb = (v: number) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const lin = (h: Hex) => hexToRgb(h).map(toLin);
const hex = (c: number[]): Hex => rgbToHex(toSrgb(clamp(c[0], 0, 1)), toSrgb(clamp(c[1], 0, 1)), toSrgb(clamp(c[2], 0, 1)));
const lum = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const hash = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const q = (v: number, st: number) => Math.round(v / st) * st;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Traces the diffuse light reaching a point from an open sky and the ground. */
class Tracer {
  private dirs: number[] = [];
  private cache = new Map<string, [number, number]>();
  private wall = new Map<Day, number>();
  constructor(private bvh: Bvh, private ground: number, rays: number, private cell: number) {
    for (let i = 0; i < rays; i++) {
      const u = (i + 0.5) / rays, a = i * 2.39996, s = Math.sqrt(u);
      this.dirs.push(Math.cos(a) * s, Math.sin(a) * s, Math.sqrt(1 - u));
    }
  }
  /** Light arriving along d from the open surroundings. */
  private env(D: Day, x: number, y: number, z: number) {
    const side = 1 + D.sideK * (x * D.side[0] + z * D.side[1]);
    return y > 0 ? (0.75 + 0.6 * y) * side : D.ground * (0.6 + 0.4 * side) * (1 + 0.3 * y);
  }
  private each(n: Vec3, fn: (x: number, y: number, z: number) => void) {
    let tx = -n[2], ty = 0, tz = n[0]; if (Math.abs(n[1]) > 0.95) { tx = 1; tz = 0; }
    const d = tx * n[0] + tz * n[2]; tx -= n[0] * d; ty -= n[1] * d; tz -= n[2] * d;
    const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
    const bx = n[1] * tz - n[2] * ty, by = n[2] * tx - n[0] * tz, bz = n[0] * ty - n[1] * tx;
    for (let i = 0; i < this.dirs.length; i += 3) {
      const a = this.dirs[i], b = this.dirs[i + 1], h = this.dirs[i + 2];
      fn(tx * a + bx * b + n[0] * h, ty * a + by * b + n[1] * h, tz * a + bz * b + n[2] * h);
    }
  }
  /** [openness 0..1, unobstructed light relative to an upright wall] */
  at(D: Day, p: Vec3, n: Vec3): [number, number] {
    const c = this.cell, key = `${Math.round(p[0] / c)},${Math.round(p[1] / c)},${Math.round(p[2] / c)},${Math.round(n[0] * 6)},${Math.round(n[1] * 6)},${Math.round(n[2] * 6)}`;
    const hit = this.cache.get(key); if (hit !== undefined) return hit;
    let wall = this.wall.get(D);
    if (wall === undefined) { let s = 0; this.each([-D.side[1], 0, D.side[0]], (x, y, z) => { s += this.env(D, x, y, z); }); this.wall.set(D, (wall = s)); }
    let ox = p[0] + n[0] * 0.03, oy = Math.max(p[1] + n[1] * 0.03, this.ground + 0.05), oz = p[2] + n[2] * 0.03;
    // backing behind a hairline joint is lit like the cladding in front of it
    const cover = this.bvh.cast(p[0] + n[0] * 0.003, p[1] + n[1] * 0.003, p[2] + n[2] * 0.003, n[0], n[1], n[2], 0.15);
    if (cover < 0.15) { const k = cover + 0.04; ox = p[0] + n[0] * k; oy = Math.max(p[1] + n[1] * k, this.ground + 0.05); oz = p[2] + n[2] * k; }
    const R = D.reach; let sum = 0, open = 0;
    this.each(n, (dx, dy, dz) => {
      const e = this.env(D, dx, dy, dz), t = this.bvh.cast(ox, oy, oz, dx, dy, dz, R);
      open += e; sum += e * (t >= R ? 1 : D.inter + (1 - D.inter) * 0.6 * (t / R) ** 1.5);
    });
    const v: [number, number] = [sum / open, open / wall];
    this.cache.set(key, v); return v;
  }
}

interface FaceInfo { c: Vec3; n: Vec3; area: number; pts: Vec3[] }

function faceInfo(m: HeroMesh, fi: number, I: HeroInstance | null): FaceInfo {
  const f = m.faces[fi], P = (i: number): Vec3 => (I ? xfPoint(I, m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]) : [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]]);
  const c: Vec3 = [0, 0, 0], n: Vec3 = [0, 0, 0]; let area = 0;
  const tris: { c: Vec3; a: number; v: Vec3[] }[] = [];
  for (let k = 0; k + 2 < f.count; k += 3) {
    const id = [m.idx[f.start + k], m.idx[f.start + k + 1], m.idx[f.start + k + 2]], v = id.map(P);
    const u = [v[1][0] - v[0][0], v[1][1] - v[0][1], v[1][2] - v[0][2]], w = [v[2][0] - v[0][0], v[2][1] - v[0][1], v[2][2] - v[0][2]];
    const x = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], a = Math.hypot(x[0], x[1], x[2]) / 2;
    if (a < 1e-8) continue;
    const tc: Vec3 = [(v[0][0] + v[1][0] + v[2][0]) / 3, (v[0][1] + v[1][1] + v[2][1]) / 3, (v[0][2] + v[1][2] + v[2][2]) / 3];
    const i0 = id[0], vn: Vec3 = I ? xfDir(I, m.nrm[i0 * 3], m.nrm[i0 * 3 + 1], m.nrm[i0 * 3 + 2]) : [m.nrm[i0 * 3], m.nrm[i0 * 3 + 1], m.nrm[i0 * 3 + 2]];
    for (let j = 0; j < 3; j++) { c[j] += tc[j] * a; n[j] += vn[j] * a; }
    area += a; tris.push({ c: tc, a, v });
  }
  if (area <= 0) return { c: P(m.idx[f.start]), n: [0, 1, 0], area: 0, pts: [] };
  const l = Math.hypot(...n) || 1;
  for (let j = 0; j < 3; j++) { c[j] /= area; n[j] /= l; }
  const pts: Vec3[] = [];
  if (f.count === 6 && tris.length === 2) {
    pts.push(c);
    if (area > 1.5) for (const t of tris) for (const v of t.v) pts.push([lerp(c[0], v[0], 0.6), lerp(c[1], v[1], 0.6), lerp(c[2], v[2], 0.6)]);
  } else {
    tris.sort((a, b) => b.a - a.a);
    for (const t of tris.slice(0, 6)) pts.push(t.c);
  }
  return { c, n, area, pts };
}
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Per-vertex adjustment the baker applies after its own light sample. */
export interface Relit {
  /** Called once the slot table exists. */
  attach(t: Table): void;
  /** Rewrites [ao, sky, r, g, b, indoor] in place and returns the occlusion multiplier to apply. */
  vertex(p: Vec3, n: Vec3, s: Float32Array, slot: number, win: boolean, aoK: number): number;
}

const MARK = new WeakMap<HeroSurface, { D: Day; f: number; zone: number; comp: number }>();

function nightWin(w: HeroWindow, N: RelightNight, key: number): HeroWindow {
  if (!LIT_ROOMS.has(w.room)) return w;
  const fill = N.fill ?? 0.3, dim = N.dim ?? 0.3, peak = N.peak ?? 0.6, neu = N.neutral ?? 0.35;
  const k0 = w.kelvin ?? (w.room === 'home' || w.room === 'hotel' ? 3000 : 4200);
  const kelvin = Math.round(lerp(k0, 4300, neu) / 50) * 50;
  const ease = (v: number) => (v > peak ? peak + (v - peak) * 0.45 : v);
  if (w.cell) {
    const sh = w.litShare ?? 0.25;
    return w.lit > 0 && sh > 0 ? { ...w, kelvin, lit: r3(ease(w.lit)), litShare: r3(Math.min(0.85, sh + (1 - sh) * fill * 0.6)) } : w;
  }
  if (w.lit > 0) return { ...w, kelvin, lit: r3(ease(w.lit)) };
  const h = hash(key);
  return h < fill ? { ...w, kelvin, lit: r3(q(dim * (0.7 + 0.6 * hash(key + 7.1)), 0.05)) } : { ...w, kelvin };
}

function nightSurf(s: HeroSurface, N: RelightNight, f: number, wall: boolean): HeroSurface {
  if (s.indoor) return s;
  const desat = (c: Hex) => { const v = lin(c), l = lum(v); return hex(v.map((x) => lerp(x, l, N.desat ?? 0.25))); };
  const glow = s.glow ?? (s.mat === 'emissive' ? 1 : 0);
  if (glow > 0) {
    const knee = N.glowKnee ?? 0.5, g = glow > knee ? knee + (glow - knee) * (N.glow ?? 0.6) : glow;
    return { ...s, glow: r3(g), glowColor: s.glowColor ? desat(s.glowColor) : s.glowColor };
  }
  if (N.wash && wall && s.mat !== 'glass-clear' && !s.wash) return { ...s, glow: r3(N.wash * q(clamp(f, 0.5, 1.4), 0.1)), glowColor: N.washColor ?? '#e6e2dc' };
  return s;
}

/** Relights one LOD in place. `sculpt` says whether the hero has sculpt bounce and glass grading. */
export function relight(h: HeroBuilding, m: HeroMesh, lod: number, ground: number): Relit | null {
  const R: Relight | undefined = h.relight;
  if (!R || lod > (R.lods ?? 1)) return null;
  const sculpt = !!h.sculpt && lod < 2, finish = !!h.finish && lod < 2;
  const base: Day = { ...DAY, ...R.day };
  const zones: Day[] = [base], zoneOf = new Map<RelightDay, number>();
  const zoneAt = (p: Vec3, n: Vec3): number => {
    const z = R.zone?.(p, n);
    if (z === null) return -1; if (!z) return 0;
    let i = zoneOf.get(z); if (i === undefined) { i = zones.push({ ...base, ...z }) - 1; zoneOf.set(z, i); }
    return i;
  };
  const skip = (s: HeroSurface) => SKIP.has(s.mat) || !!s.indoor || !!s.shaft || (s.mirror ?? 0) > 0.5 || !!R.skip?.(s);

  // occluders: everything solid but foliage and hairline bars
  const inst = flatInstances(m), tris: number[] = [];
  const gather = (src: HeroMesh, I: HeroInstance | null) => {
    for (const f of src.faces) {
      if (f.win < 0) { const s = src.surfs[f.surf]; if (s.mat === 'glass-clear' || s.mat === 'foliage' || s.indoor) continue; if (f.count === 6 && Math.min(f.size[0], f.size[1]) < 0.04) continue; }
      for (let k = 0; k < f.count; k++) {
        const i = src.idx[f.start + k] * 3;
        if (I) tris.push(...xfPoint(I, src.pos[i], src.pos[i + 1], src.pos[i + 2])); else tris.push(src.pos[i], src.pos[i + 1], src.pos[i + 2]);
      }
    }
  };
  gather(m, null); for (const I of inst) gather(I.mod.mesh, I);
  const T = new Tracer(new Bvh(tris), ground, lod ? 16 : 24, lod ? 0.5 : 0.2);
  const trace = (D: Day, F: FaceInfo): [number, number] => { let s = 0, o = 0; for (const p of F.pts) { const v = T.at(D, p, F.n); s += v[0]; o += v[1]; } const k = Math.max(1, F.pts.length); return [s / k, o / k]; };

  // ---- measure ----
  interface Rec { F: FaceInfo; z: number; e: number; o: number }
  const measure = (src: HeroMesh, fi: number, I: HeroInstance | null, S: HeroSurface[]): Rec | null => {
    const f = src.faces[fi];
    if (f.win < 0 && skip(S[f.surf])) return null;
    if (f.win >= 0 && R.skipWin?.(src.wins[f.win])) return null;
    const F = faceInfo(src, fi, I); if (!F.area) return null;
    const z = zoneAt(F.c, F.n); if (z < 0) return null;
    const [e, o] = trace(zones[z], F); return { F, z, e, o };
  };
  const recs = m.faces.map((_, fi) => measure(m, fi, null, m.surfs));
  const byMod = new Map<HeroModule, HeroInstance[]>();
  for (const I of inst) { const l = byMod.get(I.mod); if (l) l.push(I); else byMod.set(I.mod, [I]); }
  const modRecs = new Map<HeroModule, (Rec | null)[]>();
  for (const [mod, list] of byMod) {
    const src = mod.mesh, picks = [0.2, 0.5, 0.8].slice(0, Math.min(3, list.length)).map((t) => list[Math.floor(t * list.length)]);
    const S = instSurfs(picks[0]);
    modRecs.set(mod, src.faces.map((_, fi) => {
      let acc: Rec | null = null, n = 0;
      for (const I of picks) { const r = measure(src, fi, I, S); if (!r) continue; if (!acc) acc = { ...r }; else { acc.e += r.e; acc.o += r.o; } n++; }
      if (acc) { acc.e /= n; acc.o /= n; } return acc;
    }));
  }

  // ---- reference openness per zone: the upper part of the visible faces, so hidden backing does not set the level ----
  const acc = zones.map(() => ({ s: [] as [number, number][], w: [] as [number, number][], b: 0, ba: 0 }));
  const tally = (src: HeroMesh, rs: (Rec | null)[], k: number) => rs.forEach((r, fi) => {
    if (!r) return; const f = src.faces[fi], A = acc[r.z], w = r.F.area * k;
    if (r.e < zones[r.z].inter + 0.05) return;
    if (f.win >= 0) { A.w.push([r.e, w]); return; }
    if (r.F.n[1] > 0.9 && r.F.area > 20) return;
    A.s.push([r.e, w]);
    const b = src.surfs[f.surf].bounce; if (b) { A.b += b * w; A.ba += w; }
  });
  tally(m, recs, 1); for (const [mod, rs] of modRecs) tally(mod.mesh, rs, byMod.get(mod)!.length);
  const pct = (L: [number, number][], p: number) => {
    if (!L.length) return 1; L.sort((a, b) => a[0] - b[0]);
    const tot = L.reduce((s, x) => s + x[1], 0); let c = 0;
    for (const [v, w] of L) { c += w; if (c >= tot * p) return v; }
    return L[L.length - 1][0];
  };
  const mean = acc.map((A, i) => zones[i].ref || pct(A.s, 0.6)), wmean = acc.map((A) => pct(A.w, 0.6));
  const rise = (D: Day, y: number) => { const t = clamp((y - ground) / D.rise[1], 0, 1); return lerp(D.rise[0], 1, t * t * (3 - 2 * t)); };
  const mult = (z: number, e: number, o: number, y: number) => { const D = zones[z]; return clamp((e / mean[z]) ** D.contrast * o ** D.form, D.range[0], D.range[1]) * rise(D, y); };
  // centre of the vertex channel: leaves room to brighten parts of a face
  const centre = zones.map((D) => 1 - 0.12 * D.vertex);

  // ---- surfaces ----
  const memo = new Map<HeroSurface, Map<string, HeroSurface>>();
  const surf = (s: HeroSurface, z: number, f: number, wall: boolean): HeroSurface => {
    const fq = r3(q(f, 0.05)), key = `${z}|${fq}|${wall ? 1 : 0}`;
    let mm = memo.get(s); if (!mm) memo.set(s, (mm = new Map()));
    const hit = mm.get(key); if (hit) return hit;
    const D = zones[z], A = acc[z];
    let o: HeroSurface = { ...s };
    const hasB = (sculpt || finish) && ((s.bounce ?? 0) > 0 || D.base > 0);
    // without bounce the tint carries the whole multiplier
    const kt = hasB ? D.tint : Math.max(D.tint, D.bounce * 0.8);
    // the baker's own occlusion averages near this centre, so the level holds
    const comp = 1 / centre[z];
    if (s.tint) {
      let c = lin(s.tint), k = fq ** kt * D.tone;
      c = c.map((v) => v * k);
      const l = lum(c); if (l > D.knee) { const l2 = D.knee + (l - D.knee) * 0.4; c = c.map((v) => (v * l2) / l); }
      c = [c[0] * (1 - D.cool), c[1], c[2] * (1 + D.cool)];
      o.tint = hex(c);
      if (s.glow && !s.glowColor) o.glowColor = s.tint;
    }
    if (hasB) {
      const avg = A.ba ? A.b / A.ba : D.base, b0 = s.bounce ? lerp(s.bounce, avg, D.even) : D.base;
      // bounce is multiplied by albedo, so take out what the tint already did
      o.bounce = r3(Math.max(0.02, q(b0 * D.lift * fq ** (D.bounce - kt), 0.02)));
    }
    if (R.night) o = nightSurf(o, R.night, fq, wall);
    MARK.set(o, { D, f: fq, zone: z, comp });
    mm.set(key, o); return o;
  };

  // ---- windows ----
  const win = (w: HeroWindow, r: Rec | null, key: number): HeroWindow => {
    if (R.skipWin?.(w)) return w;
    let o = w;
    if (r) {
      const D = zones[r.z], g = r3(q(clamp((r.e / wmean[r.z]) ** D.glass, 0.65, 1.3) * D.glassGain, 0.0625));
      if (Math.abs(g - 1) > 0.01) {
        if (sculpt) o = { ...w, grade: { ...w.grade, gain: r3(clamp((w.grade?.gain ?? 1) * g, 0.1, 1.95)) } };
        else {
          const rf = w.reflect ?? (GROUND.has(w.room) ? 0.15 : 0.5);
          o = { ...w, reflect: r3(clamp(rf * g, 0.05, 1)) };
          if (finish && !GROUND.has(w.room) && w.see !== undefined) o.see = r3(w.see * g);
        }
      }
    }
    return R.night ? nightWin(o, R.night, w.seed ?? key) : o;
  };

  const apply = (src: HeroMesh, rs: (Rec | null)[]) => {
    const index = new Map<HeroSurface, number>(), orig = new Map<number, number>();
    src.faces.forEach((f, fi) => {
      const r = rs[fi];
      if (f.win >= 0) return;
      const s = src.surfs[f.surf];
      let o = s;
      if (r) o = surf(s, r.z, mult(r.z, r.e, r.o, r.F.c[1]), Math.abs(r.F.n[1]) < 0.7);
      else if (R.night && !R.skip?.(s)) o = nightSurf(s, R.night, 1, false);
      if (o === s) return;
      let i = index.get(o); if (i === undefined) { i = src.surfs.push(o) - 1; index.set(o, i); orig.set(i, f.surf); }
      f.surf = i;
    });
    return orig;
  };
  apply(m, recs);
  const wrec = new Map<number, Rec | null>();
  m.faces.forEach((f, fi) => { if (f.win >= 0) wrec.set(f.win, recs[fi]); });
  m.wins = m.wins.map((w, i) => win(w, wrec.get(i) ?? null, i * 1.37));

  // modules: resolve each placement's overrides against the authored surfaces, then relight
  const authored = new Map<HeroModule, { S: HeroSurface[]; W: HeroWindow[]; orig: Map<number, number>; wrec: Map<number, Rec | null> }>();
  for (const [mod, rs] of modRecs) {
    const src = mod.mesh, S = src.surfs.slice(), W = src.wins.slice(), wr = new Map<number, Rec | null>();
    src.faces.forEach((f, fi) => { if (f.win >= 0) wr.set(f.win, rs[fi]); });
    authored.set(mod, { S, W, orig: apply(src, rs), wrec: wr });
    src.wins = W.map((w, i) => win(w, wr.get(i) ?? null, i * 2.11));
  }
  // flatten nested placements so each carries its own resolved overrides
  const flat: HeroInstance[] = inst.map((I, k) => {
    const A = authored.get(I.mod)!, src = I.mod.mesh;
    const so = I.opts.surf, wo = I.opts.win;
    const S = src.surfs.map((s, i) => {
      const oi = A.orig.get(i) ?? i, a = A.S[oi]; if (!a) return s;
      const ov = so ? (typeof so === 'function' ? so(a) : so) : undefined;
      if (!ov) return s;
      const b = { ...a, ...ov }, mk = MARK.get(s);
      if (mk) return surf(b, mk.zone, mk.f, true);
      return R.night && !R.skip?.(b) ? nightSurf(b, R.night, 1, false) : b;
    });
    const slot = new Map(src.surfs.map((s, i) => [s, S[i]] as const));
    const W = A.W.map((w, i) => {
      const ov = wo ? (typeof wo === 'function' ? wo(w, i) : wo) : undefined;
      return win(ov ? { ...w, ...ov } : w, A.wrec.get(i) ?? null, k * 3.7 + i);
    });
    return { ...I, opts: { ...I.opts, surf: (s: HeroSurface) => slot.get(s), win: (_w: HeroWindow, i: number) => W[i] } };
  });
  for (const mod of byMod.keys()) mod.mesh.instances.length = 0;
  m.instances.splice(0, m.instances.length, ...flat);

  // ---- vertices ----
  const slots = new Map<number, { D: Day; f: number; zone: number; comp: number }>();
  const N = R.night;
  return {
    attach(t) {
      const add = t.surf.bind(t);
      t.surf = (s: HeroSurface) => { const i = add(s), mk = MARK.get(s); if (mk && !slots.has(i)) slots.set(i, mk); return i; };
    },
    vertex(p, n, s, slot, isWin, aoK) {
      if (s[5] > 0.5) return aoK;
      if (isWin) {
        const z = zoneAt(p, n); if (z < 0) return aoK;
        const D = zones[z]; if (!D.vertex) return aoK;
        const g = clamp(T.at(D, p, n)[0] / wmean[z], 0.5, 1.2);
        s[0] = lerp(s[0], clamp(0.85 * g, 0.2, 1), D.vertex * Math.min(1, D.glass * 1.5));
        return aoK;
      }
      if (N?.fixtures !== undefined) for (let k = 2; k < 5; k++) s[k] *= N.fixtures;
      const mk = slots.get(slot); if (!mk || !mk.D.vertex) return aoK;
      const t = T.at(mk.D, p, n), v = mult(mk.zone, t[0], t[1], p[1]) / mk.f;
      const want = clamp(v / mk.comp, 0.3, 1);
      const was = 0.3 + 0.7 * clamp(s[0] * aoK, 0, 1);
      s[0] = (lerp(was, want, mk.D.vertex) - 0.3) / 0.7;
      return 1;
    },
  };
}
