// Opens the event barriers on the left of Robinson Road (chinatown-sprint s 1860–1962) wherever the real street
// has a planted verge. Onlookers step back behind an open rail or chevron posts.
import * as THREE from 'three';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import type { Pipeline } from '../../../../render/lighting/pipeline';
import type { RenderSystem } from '../../../../render/lighting/shared';
import { loadPbr } from '../../../../render/materials/pbr/store';
import type { Track } from '../../../../sim/track';
import { getBuildingIndex } from '../../../buildings/api';
import { shareAssets } from '../../../lookdev/stretch/nature/assets';
import { tierFor } from '../../../lookdev/stretch/nature/garden';
import { SYSTEM } from '../../../lookdev/stretches/robinson/plan';
import { BEDS } from '../../../roads/iterate/southbridge-bake/layout';
import { PLAN as FITTED } from '../../../vegetation/cecil-a/plan';
import { SPECIES } from '../../../vegetation/core/catalog';
import { registry, trunksNear } from '../../../vegetation/core/api';
import { RIMS } from '../duskverges/layout';
import { vergeGeometry, vergeMaterial } from '../duskverges/material';
import { add, clamp, Geo, lift, loadKit, mix, mul, norm, Rng, sub, UP, MAT, type Kit, type Lamp, type V } from '../garden-c/kit';
import { locator } from '../itperf/locate';
import { inTurn, type Pace } from '../itperf/pace';
import { warmUp } from '../itperf/warm';
import type { TracksideCut } from '../../types';
import { POSTS, ROWS, SPANS, type Look, type Span } from './layout';

export const KIT = 'tracks/it-robinson-verges/kit.bin';
const BASE_KIT = 'tracks/it-duskverges/kit.bin';
export interface Built { root: THREE.Group; stats: Record<string, number | string>; show(on: boolean): void; dispose(): void }

const KERB = 0.2, CH = 40, FANS = 'lookdev:robinson:fans';
const STONE: V = [0.5, 0.5, 0.5], WARM: V = [1.05, 0.98, 0.88];
const EDGES: Record<string, { h: number; w: number; len: number }> = { ...RIMS, ledge: { h: 0.22, w: 0.4, len: 2.4 } };
const PLAIN = 11, GLOW = 12;

interface Fan { x: number; y: number; z: number; h: number; kind: number; seat?: number; walk?: number; chat?: boolean }
type Rehouse = (id: string, fans: Fan[]) => void;
interface Fans { rehouse: Rehouse | null; rebuild(): void; has(id: string): boolean }

/** A change that the live switch can take back and apply again. */
interface Swap { on(): void; off(): void }

/** Collapses the triangles of a merged mesh whose centre passes the test. */
function cut(mesh: THREE.Mesh, c: TracksideCut, pace: Pace) {
  const g = mesh.geometry, P = g.attributes.position, I = g.index;
  const at: number[] = [], was: number[] = [];
  function* scan() {
    if (!P || !I) return;
    const A = I.array, b = c.box;
    for (let i = 0; i < A.length; i += 3) {
      if (i && i % 24576 === 0) yield;
      const p = A[i]!, q = A[i + 1]!, r = A[i + 2]!;
      if (p === q) continue;
      const x = (P.getX(p) + P.getX(q) + P.getX(r)) / 3, z = (P.getZ(p) + P.getZ(q) + P.getZ(r)) / 3;
      if (x < b.min.x || x > b.max.x || z < b.min.z || z > b.max.z || !c.hit(x, (P.getY(p) + P.getY(q) + P.getY(r)) / 3, z, p, g)) continue;
      at.push(i); was.push(q, r);
    }
  }
  return Promise.resolve(pace.run(scan())).then(() => {
    const set = (on: boolean) => {
      if (!I || !at.length) return;
      const A = I.array;
      at.forEach((i, k) => { A[i + 1] = on ? A[i]! : was[k * 2]!; A[i + 2] = on ? A[i]! : was[k * 2 + 1]!; });
      I.needsUpdate = true;
    };
    return { gone: at.length, on: () => set(true), off: () => set(false) };
  });
}

/** Grey post with a yellow and black chevron band, as on the real street. */
function post(g: Geo, o: V, ax: V, az: V, seg: number) {
  const r = 0.09, body: V = [0.42, 0.43, 0.44], dark: V = [0.03, 0.03, 0.03], amber: V = [1.5, 0.95, 0.08];
  const dir = (k: number) => { const a = (k / seg) * Math.PI * 2; return add(mul(ax, Math.cos(a)), az, Math.sin(a)); };
  const quad = (k: number, a0: number, a1: number, b0: number, b1: number, r0: number, r1: number, mat: number, c: V) => {
    const i0 = g.n, n0 = dir(k), n1 = dir(k + 1);
    g.vert(lift(add(o, n0, r0), a0), n0, 0, 0, mat, c, a0 < 0.3 ? 0.6 : 1); g.vert(lift(add(o, n1, r0), b0), n1, 0, 0, mat, c, b0 < 0.3 ? 0.6 : 1);
    g.vert(lift(add(o, n0, r1), a1), n0, 0, 0, mat, c); g.vert(lift(add(o, n1, r1), b1), n1, 0, 0, mat, c);
    g.grid(i0, 2, 2);
  };
  const zig = (k: number) => { const q = ((k / seg) * 3) % 1; return Math.abs(q - 0.5) * 0.16; };
  for (let k = 0; k < seg; k++) {
    const z0 = 0.68 + zig(k), z1 = 0.68 + zig(k + 1);
    quad(k, -0.2, 0.62, -0.2, 0.62, r, r, PLAIN, body);
    for (const [d0, d1, lit] of [[-1, 0, 0], [0, 0.07, 1], [0.07, 0.13, 0], [0.13, 0.2, 1], [0.2, 1, 0]] as const) {
      quad(k, d0 < 0 ? 0.62 : z0 + d0, d1 === 1 ? 1.02 : z0 + d1, d0 < 0 ? 0.62 : z1 + d0, d1 === 1 ? 1.02 : z1 + d1, r, r, lit ? GLOW : PLAIN, lit ? amber : dark);
    }
    quad(k, 1.02, 1.12, 1.02, 1.12, r, r * 0.95, PLAIN, body);
    quad(k, 1.12, 1.16, 1.12, 1.16, r * 0.95, 0.001, PLAIN, body);
  }
}

let kits: Promise<(Kit | null)[]> | null = null;

export function build(ctx: WorldContext, race: RaceSession, t: Track, look: Look, alive?: () => boolean): Promise<Built | null> {
  return inTurn(ctx, race, 1, (pace) => assemble(pace, ctx, race, t, look), alive);
}

async function assemble(pace: Pace, ctx: WorldContext, race: RaceSession, t: Track, look: Look): Promise<Built | null> {
  const host = race.root.getObjectByName(SYSTEM);
  if (!host) return null;
  const t0 = performance.now(), tier = tierFor(ctx), bare = look === 'bare', railed = look === 'rail';
  const [base, own] = await (kits ??= Promise.all([loadKit(BASE_KIT), loadKit(KIT)]));
  if (!base || !own) { kits = null; return null; }
  const [assets] = await Promise.all([shareAssets(ctx, tier.leaf, tier.scan), loadPbr(ctx.renderer)]);
  const t1 = performance.now();
  const M = { ...base.models, ...own.models }, drop: (() => void)[] = [() => assets.dispose()], swaps: Swap[] = [];
  pace.own(drop); pace.resume();
  const R = new Rng(29), lamps: Lamp[] = [];
  let planted = 0;

  // ---- the left edge, sampled every half metre
  const A0 = 1850, A1 = 1970, find = locator(t);
  const line = Array.from({ length: (A1 - A0) * 2 + 1 }, (_, i) => {
    const s = A0 + i / 2, q = t.sampleAt(0, s), d = q.halfWidth + q.shoulderL, o = t.pointAt(0, s, d, 0), w = t.pointAt(0, s, d + 1, 0), f = t.frameAt(0, s);
    return { o: [o.x, o.y, o.z] as V, out: norm([w.x - o.x, 0, w.z - o.z]), f: [f.fx, 0, f.fz] as V, d };
  });
  const at = (s: number) => line[clamp(Math.round((s - A0) * 2), 0, line.length - 1)]!;
  const along = (s: number, e: number, h: number): V => {
    const x = clamp((s - A0) * 2, 0, line.length - 1.001), k = Math.floor(x), a = line[k]!, b = line[k + 1]!;
    return lift(mix(add(a.o, a.out, e), add(b.o, b.out, e), x - k), h);
  };
  const box = new THREE.Box3();
  for (let s = A0; s <= A1; s += 5) { box.expandByPoint(new THREE.Vector3(...along(s, -1, 0))); box.expandByPoint(new THREE.Vector3(...along(s, 14, 0))); }
  box.expandByScalar(1);
  const inBox = (x: number, z: number) => x > box.min.x && x < box.max.x && z > box.min.z && z < box.max.z;
  const loc = (x: number, y: number, z: number) => { const l = find(0, x, y, z); return { s: l.s, e: l.offset - at(l.s).d, h: y - at(l.s).o[1] }; };
  const spanAt = (s: number) => SPANS.find((q) => s >= q.s0 && s < q.s1);

  const blds = getBuildingIndex();
  const rooms = new Map<number, number>();
  const room = (s: number) => {
    const k = Math.round(s); let v = rooms.get(k);
    if (v === undefined) {
      v = 10;
      for (let e = 1; e < 10; e += 0.25) { const p = along(k, e, 0.5); if (blds?.resolveCircle(p[0], p[1], p[2], 0.15, 1.5).hit) { v = e; break; } }
      rooms.set(k, v);
    }
    return v;
  };

  const trunks: [number, number][] = [], seen = new Set<string>();
  for (let s = 1860; s <= 1960; s += 20) {
    const p = along(s, 2, 0);
    for (const q of trunksNear(p[0], p[2], 16)) { const k = `${q.x},${q.z}`; if (seen.has(k)) continue; seen.add(k); const l = loc(q.x, q.y, q.z); if (l.e > -1 && l.e < 10) trunks.push([l.s, l.e]); }
  }
  const posts: [number, number, number][] = [...POSTS, ...trunks.map(([s, e]) => [s, e, 0.4] as [number, number, number])];
  // Hand-fitted trees give way to onlookers, so their planned ground stays clear whichever layer builds first.
  const berths: [number, number, number][] = [];
  if (ctx.params.raw.get('cecila') !== '0') for (const q of FITTED.trees) {
    if (q.side < 0 || q.s < A0 || q.s > A1) continue;
    const f = t.frameAt(0, q.s), o = f.L + q.e, [x, z] = q.xz ?? [f.x + f.fz * o, f.z - f.fx * o], l = loc(x, f.y, z);
    if (l.e < -1 || l.e > 10) continue;
    const i = SPECIES[q.sp], k = clamp(q.h / i.height, 0.5, 1.6);
    posts.push([l.s, l.e, 0.4]);
    berths.push([l.s, l.e, Math.max(0.5, i.trunk * k * 1.1) + (q.c > 14 ? 0.7 : 0.4) + 0.15]);
  }
  const free = (s: number, e: number, r = 0) => !posts.some(([a, b, c]) => Math.hypot(a - s, b - e) < c + r);
  const standable = (s: number, e: number) => free(s, e, 0.1) && !berths.some(([a, b, c]) => Math.hypot(a - s, b - e) < c);

  // ---- output
  const chunks = new Map<number, { near: Geo; far: Geo; c: THREE.Vector3 }>();
  const chunk = (s: number) => {
    const k = Math.floor(s / CH); let q = chunks.get(k);
    if (!q) { const p = along(k * CH + CH / 2, 0, 0); chunks.set(k, (q = { near: new Geo(base.scans), far: new Geo(base.scans), c: new THREE.Vector3(...p) })); }
    return q;
  };
  const run = (s: number, name: string, a: V, b: V, out: V, L0: number, sy = 1, sz = 1, tint: V = STONE, far = 'f_' + name) => {
    const d = sub(b, a), L = Math.hypot(d[0], d[1], d[2]); if (L < 0.15 || !M[name]) return;
    const ax = mul(d, 1 / L), az = norm(add(out, ax, -(out[0] * ax[0] + out[2] * ax[2]))), q = chunk(s);
    q.near.put(M[name]!, a, ax, az, [L / L0, sy, sz], tint);
    if (M[far]) q.far.put(M[far]!, a, ax, az, [L / L0, sy, sz], tint);
  };
  /** A soft wash over the planting, with no hot spot. */
  const wash = (s: number, e: number, h: number) => lamps.push({ p: along(s, e, h), c: WARM, I: 1.3, r: 4.5, soft: 2.5, hard: 0.5 });
  const modules = (name: string, L0: number, from: number, till: number, pos: (s: number) => V, sy = 1, sz = 1, tint?: V) => {
    if (till - from < 0.3) return;
    const n = Math.max(1, Math.round((till - from) / L0));
    for (let k = 0; k < n; k++) { const a = from + ((till - from) * k) / n, b = from + ((till - from) * (k + 1)) / n; run(a, name, pos(a), pos(b), at(a).out, L0, sy, sz, tint); }
  };
  /** A stone edge whose top lies at `top`. */
  const edge = (kind: string, from: number, till: number, e: number, top: (s: number) => number, sz = 1) => {
    const r = EDGES[kind]!; modules(kind, r.len, from, till, (s) => along(s, e, top(s) - r.h), 1, sz);
  };
  const endWall = (kind: string, s: number, e0: number, e1: number, top: number, sg: number) => {
    const r = EDGES[kind]!, n = Math.max(1, Math.round((e1 - e0) / r.len));
    for (let k = 0; k < n; k++) run(s, kind, along(s, e0 + ((e1 - e0) * k) / n, top - r.h), along(s, e0 + ((e1 - e0) * (k + 1)) / n, top - r.h), mul(at(s).f, -sg), r.len);
  };
  const soil = (from: number, till: number, e0: number, e1: number, h: (s: number, e: number) => number, mat = MAT.mulch) => {
    const q = chunk((from + till) / 2), sh = [0, 0.5, 1, 1];
    for (const far of [false, true]) {
      const g = far ? q.far : q.near, rows = Math.max(1, Math.ceil((till - from) / (far ? 4 : 1.5))), i0 = g.n;
      for (let r = 0; r <= rows; r++) {
        const s = from + ((till - from) * r) / rows;
        sh.forEach((x, k) => {
          const e = e0 + (e1 - e0) * x + (k === 3 ? 0.1 : 0), y = k === 3 ? KERB - 0.1 : h(s, e);
          g.vert(along(s, e, y), UP, s * 0.6, e * 0.6, mat, mat === MAT.mulch ? [1.15, 1.05, 0.95] : [0.85, 0.95, 0.8], k === 0 ? 0.65 : 0.85);
        });
      }
      g.grid(i0, rows + 1, sh.length);
    }
  };
  const row = (list: string[], len: number, from: number, till: number, e: number, h: (s: number, e: number) => number, H: number, W: number, salt = 0) => {
    if (till - from < 0.5) return;
    const n = Math.max(1, Math.round((till - from) / len));
    for (let k = 0; k < n; k++) {
      const a = from + ((till - from) * k) / n, b = from + ((till - from) * (k + 1)) / n;
      const name = list[(Math.floor((a + 0.5) / len) + salt) % list.length]!;
      const [h0, w0] = ROWS[name]!;
      const m = Math.max(1, Math.round((b - a) / 2)), hh = H * R.r(0.92, 1.1), tone = mul([1, 1, 1], R.r(0.93, 1.07));
      for (let j = 0; j < m; j++) {
        const p = a + ((b - a) * j) / m, q = a + ((b - a) * (j + 1)) / m;
        const A = along(p, e, h(p, e) - 0.03), B = along(q, e, h(q, e) - 0.03);
        // The hydrant stands clear of planting.
        if (Math.abs((p + q) / 2 - 1868) < 1.3 && Math.abs(e - 1) < 0.9) continue;
        run(p, name, A, B, at(p).out, 2, hh / h0, W / w0, tone);
        planted++;
      }
    }
  };

  // ---- the strip
  const kept = !!host.getObjectByName('roads-it-southbridge-bake');
  /** Where onlookers may stand behind each span. */
  const front = new Map<Span, number>();

  const lay = (z: Span) => {
    const { s0, s1 } = z, narrow = z.strip < 1.3;
    const old = kept ? BEDS.filter(([, a, b]) => b > s0 && a < s1) : [];
    const rm = EDGES.kerb!, e0 = 0.22 + rm.w - 0.03;
    const W = old.length ? Math.max(z.strip, old[0]![3] + old[0]![4] + 0.05) : z.strip + (narrow ? 0 : 0.1);
    const lift0 = old.length ? 0.22 : 0.14;
    const hs = (_s: number, e: number) => KERB + lift0 + (e - e0) * 0.06;
    front.set(z, W + (narrow ? 0.4 : 0.6));

    // Runs of the strip that are ours to build.
    const mine: [number, number][] = [];
    let c = s0;
    for (const [, a, b] of old) { if (a > c + 0.3) mine.push([c, a]); c = Math.max(c, b); }
    if (s1 > c + 0.3) mine.push([c, s1]);
    for (const [a, b] of mine) {
      edge('kerb', a, b, 0.22, (s) => hs(s, e0) + 0.04);
      endWall('kerb', a, 0.22, W, hs(a, e0) + 0.04, -1); endWall('kerb', b, 0.22, W, hs(b, e0) + 0.04, 1);
      soil(a, b, e0, W, hs);
      const D = W - e0, rows = D > 1.25 ? 2 : 1, w = D / rows;
      for (let k = 0; k < rows; k++) row(z.front, z.len, a, b, e0 + w * (k + 0.5), hs, z.low * (rows > 1 ? 0.9 + 0.25 * k : 1.05), Math.max(0.8, w * 1.25), k * 2);
    }
    // Low growth in the lip before the landed beds.
    for (const [, a, b, e] of old) {
      const p = Math.max(a, s0), q = Math.min(b, s1);
      soil(p, q, 0.2, e + 0.05, () => KERB + 0.02);
      row(['cs', 'cg'], 3, p, q, (0.2 + e) / 2 + 0.05, () => KERB + 0.02, 0.32, 0.55);
    }

    const top = (s: number) => Math.max(KERB + 0.16, hs(s, W) + 0.06), re = W + (narrow ? 0.08 : 0.12);
    edge('ledge', s0, s1, W - 0.05, top, narrow ? 0.6 : 1);
    if (railed) modules('rail', 2.4, s0 + 0.1, s1 - 0.1, (s) => along(s, re, top(s) - 0.02), 0.85, 0.6, [1, 1, 1]);
    else {
      const n = Math.max(1, Math.round((s1 - s0) / 3.6));
      for (let k = 0; k < n; k++) {
        let s = s0 + ((k + 0.5) * (s1 - s0)) / n;
        if (!free(s, re, 0.4)) s += 1.1;
        const q = chunk(s), o = along(s, re, top(s) - 0.12);
        post(q.near, o, at(s).f, at(s).out, 12); post(q.far, o, at(s).f, at(s).out, 6);
      }
    }
    for (let s = s0 + 3; s < s1 - 1; s += 7) wash(s, W * 0.5, hs(s, W) + 1.4);
  };
  if (!bare) for (const z of SPANS) { lay(z); if (pace.due()) await pace.rest(); }

  // ---- clear the barriers
  let gone = 0;
  const barrier = (x: number, y: number, z: number) => {
    const l = loc(x, y, z);
    if (l.e < 0.0 || l.e > 0.75 || l.h < KERB - 0.25 || l.h > KERB + 1.2) return false;
    // Kerb stones lie within 0.2 m of the line and below the footway.
    if (l.e < 0.21 && l.h < KERB + 0.01) return false;
    if (Math.abs(l.s - 1926) < 0.4 && l.e > 0.6) return false;
    return SPANS.some((q) => l.s > q.s0 - 0.06 && l.s < q.s1 - 0.06);
  };
  for (const o of host.children) if ((o as THREE.Mesh).isMesh && (o.name === 'robinson-facade' || o.name === 'robinson-barrier')) {
    const c = await cut(o as THREE.Mesh, { layers: [], box, hit: barrier }, pace);
    gone += c.gone; swaps.push(c);
  }
  if (!bare) for (const list of [...registry.plants]) {
    const q = list[0]; if (!q || !inBox(q.x, q.z) || !/hedge|bed/.test(q.species)) continue;
    const l = loc(q.x, q.y, q.z); if (!spanAt(l.s) || l.e < 0 || l.e > 3) continue;
    swaps.push({ on() { registry.plants.delete(list); registry.version++; }, off() { registry.plants.add(list); registry.version++; } });
  }

  // ---- onlookers step back behind the strip and keep their place along it
  const F = (window as unknown as { __crowds?: { sim?: { fans?: Fans } } }).__crowds?.sim?.fans;
  const stats: Record<string, number | string> = { look, moved: 0 };
  if (F?.rebuild && !bare) {
    const prev = F.rehouse;
    let live = false;
    const hook: Rehouse = (id, fans) => {
      prev?.(id, fans);
      if (!live || id !== FANS) return;
      const here: { f: Fan; s: number; e: number; f0: number }[] = [];
      for (const f of fans) {
        if (!inBox(f.x, f.z)) continue;
        const l = loc(f.x, f.y, f.z), z = SPANS.find((q) => l.s > q.s0 - 0.3 && l.s < q.s1 + 0.3);
        if (z && l.e > -0.5 && l.e < 8) here.push({ f, s: l.s, e: l.e, f0: front.get(z)! });
      }
      here.sort((a, b) => a.e - b.e);
      const stood: [number, number][] = here.filter((q) => q.e >= q.f0 + 1.2).map((q) => [q.s, q.e]);
      let moved = 0;
      for (const { f, s, e, f0 } of here) {
        if (e >= f0 + 1.2) continue;
        // The front row stays in front; rows behind it close up where the footway is narrow.
        const last = Math.max(f0, room(s) - 0.3), want = Math.min(last, f0 + Math.max(0, e - 1) * 0.7);
        let best: [number, number] = [s, want];
        search: for (const ds of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.4, -2.4]) for (const de of [0, 0.5, -0.4, 1, 1.5]) {
          const q = s + ds, w = want + de;
          if (w < f0 - 0.01 || w > Math.max(f0, room(q) - 0.3) + 0.01 || !spanAt(q) || !standable(q, w)) continue;
          if (stood.some(([a, b]) => Math.abs(a - q) < 0.45 && Math.abs(b - w) < 0.45)) continue;
          best = [q, w]; break search;
        }
        stood.push(best);
        [f.x, f.y, f.z] = along(best[0], best[1], KERB); moved++;
      }
      stats.moved = moved;
    };
    // A hook installed later may wrap this one, so switching off only idles it.
    F.rehouse = hook;
    swaps.push({ on() { live = true; F.rebuild(); }, off() { live = false; F.rebuild(); } });
    drop.push(() => { live = false; if (F.rehouse === hook) F.rehouse = prev; });
  }

  // ---- meshes
  const { m, u } = vergeMaterial(assets);
  drop.push(() => m.dispose());
  u.dvA.value.set(1.05, 0.35, 0.88, 1.25);
  const root = new THREE.Group(); root.name = 'it-robinson-verges'; root.userData.perfLayer = 'tracks';
  const parts: { near: THREE.Mesh; far: THREE.Mesh; c: THREE.Vector3 }[] = [];
  let tris = 0;
  for (const q of chunks.values()) {
    if (!q.near.I.length) continue;
    const mk = async (g: Geo) => { const me = new THREE.Mesh(await pace.run(vergeGeometry(g, lamps)), m); drop.push(() => me.geometry.dispose()); me.matrixAutoUpdate = false; me.receiveShadow = true; me.userData.noReflection = true; me.name = 'it-robinson-verges-bed'; root.add(me); return me; };
    tris += q.near.I.length / 3; parts.push({ near: await mk(q.near), far: await mk(q.far), c: q.c });
  }
  if (pace.on && parts.length) await warmUp(ctx, root, pace, () => true);
  race.root.add(root);
  Object.assign(stats, { tris, planted, gone, lamps: lamps.length, chunks: parts.length, buildMs: Math.round(performance.now() - t0), loadMs: Math.round(t1 - t0) });
  let shown = false;
  const show = (on: boolean) => {
    if (on === shown) return;
    shown = on; root.visible = on && host.visible;
    for (const w of swaps) if (on) w.on(); else w.off();
  };
  show(true);
  const reach = tier.lite ? 60 : 90;
  const rs: RenderSystem = {
    name: 'it-robinson-verges', init() {}, update() {},
    preRender(rc) {
      root.visible = shown && host.visible;
      const cam = rc.camera.position; let vis = 0;
      for (const p of parts) { const d = p.c.distanceTo(cam); p.near.visible = d < reach; p.far.visible = d >= reach && d < 260; const s = p.near.visible ? p.near : p.far.visible ? p.far : null; if (s) vis += s.geometry.index!.count / 3; }
      stats.vis = vis;
    },
  };
  const pipe = ctx.services.get<{ pipeline: Pipeline }>('render')?.pipeline;
  pipe?.systems.push(rs);
  return {
    root, stats, show,
    dispose() {
      show(false);
      if (pipe) { const i = pipe.systems.indexOf(rs); if (i >= 0) pipe.systems.splice(i, 1); }
      root.removeFromParent();
      drop.reverse().forEach((f) => f());
    },
  };
}
