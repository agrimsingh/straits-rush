// Lays composed garden edges, each fitted to the photographs of its stretch, along the south carousel
// and the Colonial Garden of supertree-loop.
import * as THREE from 'three';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import type { Pipeline } from '../../../../render/lighting/pipeline';
import type { RenderSystem } from '../../../../render/lighting/shared';
import { loadPbr } from '../../../../render/materials/pbr/store';
import type { Track } from '../../../../sim/track';
import type { CrowdSpot, CrowdsService } from '../../../crowds/api';
import { shareAssets } from '../../../lookdev/stretch/nature/assets';
import { locator } from '../itperf/locate';
import { inTurn, type Pace } from '../itperf/pace';
import { warmUp } from '../itperf/warm';
import { tierFor } from '../../../lookdev/stretch/nature/garden';
import { glowMesh } from '../../../lookdev/stretches/causeway/fx';
import type { Fix, Glow, Tree } from '../../../lookdev/trials/garden-a/span';
import type { Trackside } from '../../types';
import { buildEarly } from './early';
import { add, bakeSteps, clamp, Geo, kitMaterial, lift, loadKit, MAT, mix, mul, norm, Rng, ss, sub, UP, type Lamp, type V } from './kit';
import { EDGES, FAR, FOAM, PAL, RAILS, RUNS, zoneAt, type Edge, type Rail, type Seg } from './layout';

export interface Host { root: THREE.Group; fixes: Fix[]; trees: Tree[] }
export type Variant = 'fit' | 'craft';
export interface Built { root: THREE.Group; u: ReturnType<typeof kitMaterial>['u']; stats: Record<string, number | string>; dispose(): void }

const WARM: V = [1.12, 0.98, 0.76], LEAFY: V = [1.22, 1.0, 0.62];
const STONE: V = [0.56, 0.54, 0.5], WOOD: V = [0.62, 0.46, 0.32], ROCK: V = [0.22, 0.215, 0.21];
const POSES = ['cheer', 'clap', 'cheer', 'watch', 'photo', 'cheer', 'clap', 'watch'];

interface St { s: number; o: V; out: V; f: V; g(d: number): number }
const P = (q: St, o: number, h: number): V => [q.o[0] + q.out[0] * o, q.o[1] + h, q.o[2] + q.out[2] * o];

export function build(ctx: WorldContext, race: RaceSession, t: Track, host: Host, variant: Variant, garden: THREE.Group | null = null): Promise<Built | null> {
  return inTurn(ctx, race, 1, (pace) => assemble(pace, ctx, race, t, host, variant, garden), () => host.root.parent === race.root && (!garden || garden.parent === race.root));
}

async function assemble(pace: Pace, ctx: WorldContext, race: RaceSession, t: Track, host: Host, variant: Variant, garden: THREE.Group | null = null): Promise<Built | null> {
  const ts = ctx.services.get<Trackside>('trackside');
  const gaT = ((host.root.getObjectByName('garden-a-ground') as THREE.Mesh | undefined)?.material as THREE.ShaderMaterial | undefined)?.uniforms.gaT;
  if (!ts || !gaT) return null;
  const t0 = performance.now(), tier = tierFor(ctx), craft = variant === 'craft';
  const kit = await loadKit(undefined, pace);
  if (!kit) return null;
  const [assets] = await Promise.all([shareAssets(ctx, tier.leaf, tier.scan), loadPbr(ctx.renderer)]);
  pace.resume();
  const find = locator(t);
  const undo: (() => void)[] = [() => assets.dispose()]; pace.own(undo);
  const M = kit.models;
  const pieces = race.root.getObjectByName('supertree-loop-setpieces');
  const crowds = ctx.services.get<CrowdsService>('crowds');

  // ---- ground beside the route
  const groundAt = (x: number, z: number) => { const made = ts.madeGround?.(x, z) ?? -Infinity; return made > -Infinity ? made : ctx.world.groundHeight(x, z); };
  const station = (s: number, side: number): St => {
    const f = t.frameAt(0, s), e = side > 0 ? f.L : f.R, p = t.pointAt(0, s, side * e, 0.03);
    const o: V = [p.x, p.y, p.z], out: V = [f.fz * side, 0, -f.fx * side], memo = new Map<number, number>();
    return { s, o, out, f: [f.fx, 0, f.fz], g: (d) => { const k = Math.round(d * 4); let v = memo.get(k); if (v === undefined) memo.set(k, (v = groundAt(o[0] + out[0] * d, o[2] + out[2] * d) - o[1])); return v; } };
  };

  // ---- corner boards, trunks and trellis legs
  const A = t.data.paths[0].anchors, T0 = A.sw + 34, T1 = A.w2 + 6, bays = Math.round((T1 - T0) / 8);
  const posts: V[] = host.trees.filter((q) => q.out < 12 && q.s > 800 && q.s < 1100).map((q) => q.p);
  for (let i = 0; i <= bays; i++) for (const side of [1, -1]) { const q = station(T0 + ((T1 - T0) * i) / bays, side); for (const k of [-1, 0, 1]) posts.push(add(P(q, 1.6, 0), q.f, k)); }
  const nearPost = (p: V, r: number) => posts.some((q) => Math.abs(q[0] - p[0]) < r && Math.abs(q[2] - p[2]) < r && Math.hypot(q[0] - p[0], q[2] - p[2]) < r);
  const boards: { s: number; side: number; x: number; z: number }[] = [];
  for (const q of ts.edgeCover?.posts ?? []) {
    if (!q.sign) continue;
    const l = find(0, q.x, q.y, q.z);
    if (l.s > 800 && l.s < 1100 && l.outside < 8) boards.push({ s: l.s, side: l.offset > 0 ? 1 : -1, x: q.x, z: q.z });
  }
  const boardNear = (s: number, side: number, a: number, b: number) => boards.some((q) => q.side === side && q.s > s - a && q.s < s + b);

  // ---- output
  const chunks = new Map<number, { near: Geo; far: Geo; c: THREE.Vector3 }>();
  const CH = 36;
  const chunk = (s: number) => {
    const k = Math.floor(s / CH); let c = chunks.get(k);
    if (!c) { const p = t.pointAt(0, k * CH + CH / 2); chunks.set(k, (c = { near: new Geo(kit.scans), far: new Geo(kit.scans), c: new THREE.Vector3(p.x, p.y, p.z) })); }
    return c;
  };
  const lamps: Lamp[] = [], glows: Glow[] = [], spots: CrowdSpot[] = [];
  const R = new Rng(craft ? 77 : 31);
  let planted = 0;
  const lamp = (p: V, I: number, r: number, o: Partial<Lamp> = {}) => lamps.push({ p, c: WARM, I, r, ...o });
  // The path lamps reach hard surfaces; foliage takes little of their spill.
  const lows: { f: Fix; s: number; side: number }[] = [];
  for (const f of host.fixes) {
    const l = find(0, f.p[0], f.p[1], f.p[2]);
    if (l.s < 800 || l.s > 1100) continue;
    const k = f.I * f.n;
    if (f.kind === 0) lamp(mix(f.p, f.at, 0.35), k * 20, f.r * 2.0, { c: f.c, dir: norm(sub(f.at, f.p)), cone: 0.35, soft: 12, leaf: 0.3 });
    else lows.push({ f, s: l.s, side: l.offset > 0 ? 1 : -1 });
  }
  const axes = (a: number): [V, V] => [[Math.cos(a), 0, Math.sin(a)], [-Math.sin(a), 0, Math.cos(a)]];
  const yawOf = (face: V) => Math.atan2(face[0], -face[2]);
  const plant = (s: number, name: string, p: V, k = 1, yaw = R.r(0, 6.283)) => {
    const m = M[name]; if (!m) return;
    const c = chunk(s), [ax, az] = axes(yaw), o = lift(p, -0.05), v = mul([1, 1, 1], R.r(0.85, 1.12));
    c.near.put(m, o, ax, az, k, v); planted++;
    const f = FAR[name];
    if (!f) c.far.put(m, o, ax, az, k, v);
    else if (!f[0].startsWith('f_grass')) c.far.put(M[f[0]], o, ax, az, k * f[1], v);
    else if (planted % 2) c.far.put(M[f[0]], o, ax, az, k * f[1] * 1.4, v);
  };
  /** A rigid model whose front (-z) faces `face`. */
  const prop = (s: number, name: string, p: V, face: V, k: number | V = 1, tint: V = STONE, wood: V = WOOD) => {
    const c = chunk(s), az = norm([-face[0], 0, -face[2]]), ax: V = [az[2], 0, -az[0]];
    c.near.put(M[name], p, ax, az, k, tint, wood);
    const f = FAR[name];
    if (f) c.far.put(M[f[0]], p, ax, az, (k as number) * f[1], tint, wood); else c.far.put(M[name], p, ax, az, k, tint, wood);
  };
  const rock = (s: number, name: string, p: V, k: number) => { const a = R.r(0, 6.283); prop(s, name, p, [Math.cos(a), 0, Math.sin(a)], k, mul(ROCK, R.r(0.85, 1.15))); };
  /** Run a linear module from a to b, its depth toward `out`. */
  const run = (s: number, name: string, a: V, b: V, out: V, len: number, far?: [string, number], sy = 1, sz = 1) => {
    const d = sub(b, a), L = Math.hypot(d[0], d[1], d[2]); if (L < 0.2) return;
    const ax = mul(d, 1 / L), az = norm(add(out, ax, -(out[0] * ax[0] + out[2] * ax[2]))), c = chunk(s);
    c.near.put(M[name], a, ax, az, [L / len, sy, sz], STONE, WOOD);
    c.far.put(M[far ? far[0] : name], a, ax, az, [L / len, sy * (far ? far[1] : 1), sz], STONE, WOOD);
  };
  /** A stake light that picks out one thing and leaves the rest dark. */
  const uplight = (s: number, p: V, to: V, I = 7, r = 4) => {
    const d = norm(sub(to, p)), az = norm([d[0], 0, d[2]]);
    chunk(s).near.put(M.spike, p, [az[2], 0, -az[0]], az);
    lamp(add(p, d, 0.25), I * 1.4, r * 1.1, { c: LEAFY, dir: d, cone: 0.62, soft: 1.2, hard: 0.7, leaf: 0.9 });
    lamp(mix(p, to, 0.4), I * 0.22, 2.6, { c: LEAFY, soft: 1.2, hard: 0.6, leaf: 0.8 });
    glows.push({ p: lift(p, 0.3), size: 0.22, k: 0.35, c: WARM });
  };
  const bollard = (s: number, p: V) => {
    prop(s, 'bollard', p, [1, 0, 0]);
    lamp(lift(p, 0.95), 2.6, 3.2, { soft: 0.6 });
    glows.push({ p: lift(p, 0.75), size: 0.3, k: 0.45, c: WARM });
  };
  const cover = new Map<number, number>(), key = (s: number, side: number) => Math.floor(s) * 2 + (side > 0 ? 1 : 0);
  const swapped: V[] = [];

  for (const { side, segs: raw } of RUNS) {
    const segs: Seg[] = raw.map((q) => (craft && q.craft ? { ...q, ...q.craft } : q));
    const s0 = segs[0].a, s1 = segs[segs.length - 1].b, N = Math.ceil(s1 - s0);
    const sts = Array.from({ length: N + 1 }, (_, i) => station(Math.min(s1, s0 + i), side));
    const at = (s: number) => sts[clamp(Math.round(s - s0), 0, N)];
    const along = (s: number, o: number, h: number): V => { const x = clamp(s - s0, 0, N - 1e-3), k = Math.floor(x); return mix(P(sts[k], o, h), P(sts[k + 1], o, h), x - k); };
    const gr = (s: number, o: number) => { const x = clamp(s - s0, 0, N - 1e-3), k = Math.floor(x), a = sts[k].g(o); return a + (sts[k + 1].g(o) - a) * (x - k); };
    const base = (s: number) => clamp(gr(s, 1), 0, 0.25) * 0.6;
    const facing = (s: number, k = 0.5) => norm(add(mul(at(s).f, -1), at(s).out, -k));
    const inward = (s: number) => mul(at(s).out, -1);
    const pick = (list: string[], s: number, salt = 0) => (R.next() < 0.72 ? list[Math.floor(s / 3.5 + salt * 1.7 + (side > 0 ? 0 : 2)) % list.length] : R.pick(list));
    const modules = (name: string, len: number, o: number, h: (s: number) => number, from: number, to: number, far?: [string, number], sy = 1, sz = 1) => {
      const c = Math.max(1, Math.round((to - from) / len));
      for (let k = 0; k < c; k++) { const a = from + ((to - from) * k) / c, b = from + ((to - from) * (k + 1)) / c; run(a, name, along(a, o, h(a)), along(b, o, h(b)), at(a).out, len, far, sy, sz); }
    };
    const edging = (e: Edge, from: number, to: number) => {
      modules(e, EDGES[e].len, 0.03, base, from, to, EDGES[e].far);
      if (EDGES[e].h > 0.25) for (let s = from + 1.5; s < to - 0.5; s += 4.5) {
        const p = along(s, 0.06, base(s) + EDGES[e].h * 0.55);
        prop(s, 'marker', p, inward(s)); lamp(add(p, inward(s), 0.4), 0.8, 2.2, { leaf: 0.3 });
      }
    };
    const railing = (r: Rail, o: number, h: (s: number) => number, from: number, to: number, sy = 1) => modules(r, RAILS[r][0], o, h, from, to, [RAILS[r][1], 1], sy);
    const soil = (from: number, to: number, o0: number, depth: (s: number) => number, h: (s: number, o: number) => number, mat: number = MAT.mulch, tint: V = [1.3, 1.2, 1.1]) => {
      const sh = [0, 0.2, 0.45, 0.7, 0.9, 1, 1];
      const c = chunk((from + to) / 2);
      for (const far of [false, true]) {
        const g = far ? c.far : c.near, rows = Math.max(1, Math.ceil((to - from) / (far ? 3 : 0.8))), i0 = g.n;
        for (let r = 0; r <= rows; r++) {
          const s = from + ((to - from) * r) / rows, q = at(s), D = depth(s);
          sh.forEach((x, k) => {
            const o = o0 + (D - o0) * x + (k === 6 ? 0.9 : 0);
            const y = k === 6 ? Math.min(h(s, o), gr(s, o)) - 0.5 : h(s, o), sl = (h(s, o + 0.25) - h(s, o - 0.25)) / 0.5;
            g.vert(along(s, o, y), norm(add(UP, q.out, -clamp(sl, -2, 2))), s * 0.6, o * 0.6, mat, tint, k === 0 ? 0.6 : 0.8);
          });
        }
        g.grid(i0, rows + 1, sh.length);
      }
    };
    const skirt = (s: number, o0: number, o1: number, top: number, sg: number) => {
      const nn = mul(at(s).f, sg), c = chunk(s), tone = mul(STONE, 0.35);
      for (const g of [c.near, c.far]) { const i0 = g.n; g.vert(along(s, o0, -2), nn, o0, -2, MAT.granite, tone, 0.6); g.vert(along(s, o0, top), nn, o0, top, MAT.granite, tone); g.vert(along(s, o1, -2), nn, o1, -2, MAT.granite, tone, 0.6); g.vert(along(s, o1, top), nn, o1, top, MAT.granite, tone); g.grid(i0, 2, 2); }
    };
    const mark = (from: number, to: number, depth: number) => { for (let s = Math.floor(from); s < to; s++) cover.set(key(s, side), depth); };

    // Highest leaf allowed above the road at each metre, so people and corner boards stay in view.
    const roof = (s: number, o: number) => {
      let r = s > T0 - 2 ? (side > 0 ? 2.0 : 4.0) : 5.6;
      for (const q of segs) if (q.piece === 'bay') {
        const ahead = q.a - s, behind = s - q.b;
        if (ahead >= 0 && ahead < 10) r = Math.min(r, (o < 2.5 ? 1.2 : 2.0) + ahead * 0.3);
        if (behind >= 0 && behind < 2) r = Math.min(r, 2.2 + behind * 0.6);
      }
      if (boardNear(s, side, 2, 7)) r = Math.min(r, o < 3.6 ? 1.4 : 3.2);
      return r;
    };
    const put = (s: number, nm: string, o: number, y: number, k = 1, yaw?: number, lim = roof(s, o)) => {
      const p = along(s, o, y), m = M[nm];
      if (!m || nearPost(p, m.h > 2 ? 1.1 : 0.6)) return false;
      const room = lim - y;
      if (m.h * k > room) { k = room / m.h; if (k < 0.6) { if (m.h < 1.2 || room < 0.5) return false; nm = 'fern'; k = Math.min(1.2, room / M.fern.h); } }
      plant(s, nm, p, k, yaw); return true;
    };
    // Where each sign stands, so no later bed grows across its lettering.
    const signAt = (q: Seg) => {
      const col = zoneAt((q.a + q.b) / 2) === 'colonial', wide = q.piece === 'sign' || q.piece === 'board', E = EDGES[q.edge], o1 = q.rail && E.h <= 0.25 ? 0.75 : E.o;
      return { col, wide, s: col ? (q.a + q.b) / 2 - (side > 0 ? 0 : 0.8) : q.a + (wide ? 3.4 : 2.6), o: o1 + (col ? 1.0 : wide ? 1.3 : 0.9) };
    };
    const signs = segs.filter((q) => ['sign', 'way', 'board', 'post'].includes(q.piece)).map(signAt);
    const veiled = (s: number, o: number) => signs.some((g) => { const d = s - g.s, w = g.wide ? 1.8 : 0.9; return d > -5 && d < 3.2 + w && o < g.o + 0.8 + Math.max(0, d) * 0.8 + w * 0.5; });
    const lean = (s: number) => Math.atan2(at(s).out[2], at(s).out[0]) - Math.PI / 2 + R.r(-0.4, 0.4);

    if (crowds) {
      const ring: [number, number][] = [];
      for (let i = 0; i <= N; i += 5) { const p = P(sts[i], 0, 0); ring.push([p[0], p[2]]); }
      for (let i = N; i >= 0; i -= 5) { const p = P(sts[i], 11, 0); ring.push([p[0], p[2]]); }
      undo.push(crowds.suppress(`it-garden-c:${s0}${side}`, { ring }));
    }

    for (const [idx, q] of segs.entries()) {
      if (pace.due()) await pace.rest();
      lay(q, idx);
    }
    function lay(q: Seg, idx: number) {
      const { a, b, piece } = q, L = b - a, mid = (a + b) / 2, zone = zoneAt(mid), pal = PAL[zone], E = EDGES[q.edge];
      const raised = E.h > 0.25, o1 = q.rail && piece !== 'bay' && !raised ? 0.75 : E.o;
      const prev = segs[idx - 1], next = segs[idx + 1];
      edging(q.edge, a, b);
      // Each low path lamp keeps a source where it stood.
      const mine = lows.filter((l) => l.side === side && l.s >= a && l.s < b);
      for (const l of mine) swapped.push(l.f.p);

      if (piece === 'bay') {
        const n = q.n ?? 8, ro = raised ? 0.3 : Math.max(0.55, E.o + 0.25), f0 = raised ? 1.5 : ro + 0.75;
        const floor = (s: number, o: number) => Math.max(base(s) + (raised ? E.h : 0.04), gr(s, o)) + 0.03;
        const per = Math.max(2, Math.floor((L - 1.2) / 0.72)), rows = clamp(Math.ceil(n / (per * 0.8)), 1, 4), D = f0 + rows * 0.8 + 0.2;
        soil(a, b, E.o, () => D + 0.3, floor, MAT.grass, [0.9, 0.9, 0.85]);
        if (raised) { skirt(a, 0.05, D, floor(a, 1), -1); skirt(b, 0.05, D, floor(b, 1), 1); }
        railing(q.rail ?? 'inox', ro, (s) => (raised ? base(s) + E.h + 0.03 : floor(s, ro)), a + (zone === 'colonial' ? 1.3 : 0.3), b - (zone === 'colonial' ? 1.3 : 0.3), raised ? 0.85 : 0.95);
        for (let s = a + 0.3; s < b - 0.2; s += 0.5) put(s, pick(raised ? pal.low : ['grass', 'mondo', 'grass'], s), E.o + R.r(0.15, raised ? 0.5 : 0.3), floor(s, E.o + 0.2), R.r(0.7, 0.95), undefined, 1.2);
        const pad = zone === 'colonial' ? 1.4 : 0.6, span = L - pad * 2, cnt = Math.max(1, Math.ceil(n / rows));
        let placed = 0;
        for (let r = 0; r < rows + 1 && placed < n; r++) for (let k = 0; k < cnt && placed < n; k++) {
          const s = a + pad + ((k + 0.25 + (r % 2) * 0.5 + R.r(-0.15, 0.15)) / cnt) * span, o = f0 + r * 0.8 + R.r(-0.1, 0.25);
          const p = along(s, o, floor(s, o) - 0.03), aim = add(along(s, -6, 0), at(s).f, -5);
          if (nearPost(p, 0.8)) continue;
          spots.push({ pos: { x: p[0], y: p[1], z: p[2] }, heading: Math.atan2(p[0] - aim[0], p[2] - aim[2]) + R.r(-0.3, 0.3), pose: R.pick(POSES) }); placed++;
        }
        for (let s = a + 1.5; s < b; s += 5) lamp(along(s, ro - 0.8, 1.8), 2.0, 4.5, { leaf: 0.5 });
        // Planting rises behind the group.
        const b0 = D + 0.8;
        if (b0 < 6) {
          const sky = zone === 'colonial' && side > 0;
          for (let s = a + 0.5; s < b - 0.3; s += 1.0) { const o = b0 + R.r(0, 1.2); put(s, pick(pal.back, s), o, gr(s, o), R.r(1.2, 1.6), undefined, sky ? 2 : 3); }
          for (let s = a + 2.5; s < b - 1.5 && !sky; s += 5) {
            const o = b0 + 1.3, nm = pal.tall[Math.floor(s / 6) % pal.tall.length], y = gr(s, o);
            if (!boardNear(s, side, 2, 4) && put(s, nm, o, y, 1.05, nm === 'frangi' ? lean(s) : undefined, zone === 'colonial' ? 3.8 : 4.5)) uplight(s, along(s - 1, b0 - 0.3, gr(s - 1, b0) + 0.2), along(s, o, y + 2.2), 10, 6.5);
          }
        }
        for (const l of mine) bollard(l.s, along(l.s, E.o + 0.2, floor(l.s, E.o + 0.2)));
        mark(a, b, D + 0.5);
        return;
      }

      // ---- a bed
      const flat = piece === 'island' || piece === 'oval' || piece === 'seats' || piece === 'colonnade' || piece === 'low';
      const D = piece === 'colonnade' ? 2.6 : piece === 'low' ? 4.2 : piece === 'island' ? 6.2 : 5.4;
      const crown = flat ? 0.08 : piece === 'rocks' ? 0.8 : craft ? 0.6 : 0.55, ph = R.r(0, 9);
      const open0 = !prev || (prev.piece === 'bay' && !raised), open1 = !next || (next.piece === 'bay' && !raised);
      const ends = (s: number) => Math.min(open0 ? ss(a, a + 2.5, s) : 1, open1 ? ss(b, b - 2.5, s) : 1);
      const depth = (s: number) => E.o + 1.2 + (D - E.o - 1.2) * (0.35 + 0.65 * ends(s));
      const h = (s: number, o: number) => {
        const x = clamp((o - E.o) / Math.max(0.5, depth(s) - E.o)), g0 = clamp(gr(s, clamp(o, 0.5, D)), -0.2, 1.3);
        const prof = Math.sin(Math.min(1, x * 1.3) * 1.5708) * (1 - 0.7 * ss(0.7, 1, x)) * (0.8 + 0.2 * Math.sin(s * 0.7 + ph));
        const front = base(s) + E.h + 0.02;
        return Math.max(front * (1 - x) + Math.max(g0, base(s)) * x, g0 + 0.06 * ss(0, 0.3, x)) + crown * prof * ends(s);
      };
      const on = (s: number, o: number, dy = 0) => along(s, o, h(s, o) + dy);
      soil(a, b, E.o, depth, h);
      if (raised) { if (!prev || EDGES[prev.edge].h < 0.25) skirt(a, 0.05, D, base(a) + E.h, -1); if (!next || EDGES[next.edge].h < 0.25) skirt(b, 0.05, D, base(b) + E.h, 1); }
      if (q.rail) railing(q.rail, raised ? 0.3 : 0.5, (s) => (raised ? base(s) + E.h + 0.03 : h(s, 0.5)), a + 0.2, b - 0.2, raised ? 0.8 : 1);
      mark(a, b, piece === 'colonnade' ? 6.5 : D + 0.4);

      const busy: [number, number, number][] = [];
      const hold = (s: number, o: number, r: number) => busy.push([s, o, r]);
      const lit = (s: number, o: number, H: number, I = 9) => uplight(s, on(s - 1.0, Math.max(o1 + 0.15, o - 1.3)), on(s, o, H), I, 4 + H);
      const focal = (nm: string, s: number, o: number, k = 1, I = 10, yaw?: number, lim?: number) => {
        // A wide fan just before a bay would hide the people in it.
        if (nm === 'traveller' && segs.some((g) => g.piece === 'bay' && g.a > s && g.a - s < 12)) { nm = 'rhapis'; k = 1; yaw = lim = undefined; }
        if (zone === 'colonial' && side > 0 && M[nm].h > 2) { nm = 'cycad'; k = 1.2; yaw = undefined; lim = undefined; }
        for (const d of [0, 1.2, -1.2, 2.2]) {
          const ss2 = clamp(s + d, a + 0.8, b - 0.8);
          if (put(ss2, nm, o, h(ss2, o) - 0.03, k, yaw ?? (nm === 'frangi' ? lean(ss2) : undefined), lim)) { hold(ss2, o, 0.6); if (I) lit(ss2, o, Math.min(M[nm].h * k, 4) * 0.8, I); return; }
        }
      };
      const thing = (nm: string, s: number, o: number, face: V, r: number, k: number | V = 1, y = h(s, o)) => { const p = along(s, o, y); prop(s, nm, p, face, k); hold(s, o, r); return p; };
      const back = Math.min(D - 1.0, o1 + 2.8), tall = pal.tall[idx % pal.tall.length];
      const fan = (s: number) => yawOf(facing(s, 0.7));
      const ring = (p: V, rx: number, rz: number, s: number, y: number, n: number, list: string[], k = 1.2) => {
        const q2 = at(s);
        for (let i = 0; i < n; i++) { const an = (i / n) * 6.283, f = i % 2 ? 0.62 : 0.85; plant(s, list[i % list.length], add(add(lift(p, y), q2.f, Math.cos(an) * rx * f), q2.out, Math.sin(an) * rz * f), k * R.r(0.9, 1.1)); }
      };

      switch (piece) {
        case 'low':
          lit(mid, o1 + 1.5, 0.8, 8);
          break;
        case 'bed':
          focal(tall, mid + 1, back, 1, 10); focal(zone === 'web' ? 'pink' : 'bromclump', mid - 1.5, o1 + 1.3, 1.1, 7);
          break;
        case 'palm':
          focal(zone === 'colonial' ? 'oilpalm' : 'cane', mid + 0.5, back, zone === 'colonial' ? 1.05 : 1.0, 10);
          focal('ember', mid - 0.8, o1 + 1.3, 1.1, 9); focal(zone === 'web' ? 'oilpalm' : 'cycad', mid + 3, back + 0.3, 0.9, 0);
          break;
        case 'rocks':
          for (const [d, nm, k] of [[-1.5, 'rocks0', 1.1], [1.8, 'rocks2', 1.1], [3.4, 'rock0', 1]] as [number, string, number][]) { rock(mid + d, nm, on(mid + d, o1 + 1.3, -0.15), k); hold(mid + d, o1 + 1.3, 0.9); }
          lit(mid - 1, o1 + 1.4, 0.8, 8); focal('oilpalm', mid + 0.5, back + 0.3, 1, 11);
          break;
        case 'lady':
          for (let s = a + 1.2; s < b - 1.0; s += 1.4) focal(R.next() < 0.5 ? 'rhapis' : 'rhapis2', s, o1 + R.r(1.7, 3.4), R.r(1.05, 1.3), 0);
          lit(a + L * 0.3, o1 + 2.2, 2.0, 11); lit(a + L * 0.75, o1 + 2.4, 2.0, 9);
          break;
        case 'traveller':
          focal('traveller', mid + 0.5, back - 0.2, 1.05, 10, fan(mid), 5);
          focal('ember', mid - 1.2, o1 + 1.3, 1.1, 8); focal('rhapis', mid + 3.2, back + 0.4, 1, 0);
          break;
        case 'frangi':
          focal('frangi', mid + 0.4, back - 0.3, 1.15, 13); focal('bromclump', mid - 1.2, o1 + 1.3, 1, 7);
          break;
        case 'topiary':
          thing('topiary', mid, o1 + 2.2, facing(mid, 0.9), 1.8); lit(mid, o1 + 2.2, 2.2, 11);
          focal('mound', mid - 3, o1 + 1.6, 1.3, 0); focal('mound', mid + 3, o1 + 1.8, 1.2, 6);
          break;
        case 'seats': {
          // Pebble seats on a paved bay, with a stainless rail before broad leaves and lady palm.
          const y = base(mid) + 0.12;
          modules('apron', 2, E.o - 0.02, () => y - 0.02, a, b, undefined, 1, 0.7);
          railing(craft ? 'steelrail' : 'inox', E.o + 1.75, () => y, a + 0.2, b - 0.2);
          for (let s = a; s <= b; s += 0.8) { hold(s, E.o + 0.4, 0.9); hold(s, E.o + 1.3, 0.9); }
          const cnt = Math.floor(L / 2.5);
          for (let i = 0; i < cnt; i++) prop(a, ['peb0', 'peb1', 'peb2'][i % 3], along(a + ((i + 0.5) * L) / cnt, E.o + 0.55 + (i % 2) * 0.3, y), facing(a, 0.3 + i * 0.5));
          for (let s = a + 2; s < b; s += 4) lamp(along(s, E.o - 0.5, 2.2), 3.5, 5, { leaf: 0.4 });
          for (let s = a + 0.8; s < b - 0.5; s += 1.1) focal(R.next() < 0.5 ? 'alo' : 'rhapis', s, E.o + 2.6 + R.r(0, 1.0), 1.25, 0, undefined, 4);
          lit(mid - 2, E.o + 3.4, 1.8, 12); lit(mid + 2.5, E.o + 3.4, 2.0, 11);
          break;
        }
        case 'island': {
          // A round bed in a pale apron, with uplit bromeliads under a palm.
          const o = E.o + 2.8, y = Math.max(h(mid, o), h(mid, E.o + 0.5)) + 0.04, p = thing('island', mid, o, inward(mid), 2.9, 1, y);
          plant(mid, craft ? 'oilpalm' : 'cane', lift(p, 0.3), 1.05);
          plant(mid, 'ember', add(lift(p, 0.25), facing(mid, 0.6), 0.7), 1.3);
          plant(mid, 'ember', add(lift(p, 0.25), facing(mid, 0.6), -0.7), 1.2);
          ring(p, 1.6, 1.6, mid, 0.15, 14, ['bromred', 'brom', 'shrubred', 'lilygold'], 1.2);
          uplight(mid, add(lift(p, 0.15), facing(mid, 0.9), 1.5), lift(p, 1.0), 12, 4.5);
          uplight(mid, add(lift(p, 0.15), facing(mid, -0.5), 1.5), lift(p, 2.6), 10, 6);
          lamp(lift(p, 1.2), 2.5, 4.5, { leaf: 0.3 });
          break;
        }
        case 'oval': {
          // A curved raised planter with a seat and marker lights on its rim.
          const k = L < 9 ? 0.85 : 1, o = o1 + 2.1, y = Math.max(h(mid, o), h(mid, o - 1.5)) - 0.02;
          const p = thing(craft && !(zone === 'colonial' && side > 0) ? 'oval' : 'ovalstone', mid, o, inward(mid), 0, [k, 1, 1], y);
          for (let d = -2; d <= 2; d++) hold(mid + d * k, o, 1.8);
          const nm = zone === 'colonial' ? (side > 0 ? 'cycad' : 'frangi') : zone === 'web' ? 'oilpalm' : 'rhapis2';
          plant(mid, nm, lift(p, 0.5), nm === 'oilpalm' ? 0.9 : 1.1, nm === 'frangi' ? lean(mid) : undefined);
          plant(mid, 'ember', add(lift(p, 0.5), at(mid).f, -1.4 * k), 1.0); plant(mid, 'bromclump', add(lift(p, 0.5), at(mid).f, 1.4 * k), 1.0);
          ring(p, 2.6 * k, 1.15, mid, 0.45, 16, ['lilygold', 'shrubred', 'fern', 'lily'], 1.0);
          uplight(mid, add(lift(p, 0.5), facing(mid, 1.2), 1.0), lift(p, 2.8), 12, 6);
          lamp(add(lift(p, 1.5), inward(mid), 2.6), 2.5, 5, { leaf: 0.3 });
          break;
        }
        case 'colonnade': {
          // The raised deck on round columns, hung with trailing plants.
          const o = 2.6, y = base(944) + 0.1, c = Math.round(L / 5);
          modules('col', 5, o, () => y, a, b, ['f_col', 1]);
          if (prev?.piece !== 'colonnade') {
            run(a, 'colend', along(a, o, y), along(a + 1, o, y), at(a).out, 1);
            for (const [d, oo, nm] of [[-0.6, 1.2, 'rhapis2'], [-0.8, 2.6, 'rhapis'], [-0.4, 0.2, 'alo']] as [number, number, string][]) plant(a, nm, along(a + d, o + oo, y), 1.2);
            uplight(a, along(a - 2.2, o + 0.5, y), along(a, o + 1.5, y + 3.6), 7, 7);
          }
          if (next?.piece !== 'colonnade') run(b, 'colend', along(b, o + 3.4, y), along(b - 1, o + 3.4, y), mul(at(b).out, -1), 1);
          for (let i = 0; i < c; i++) {
            const s = a + ((i + 0.5) * L) / c;
            plant(s, 'mound', along(s - 0.3, o - 0.1, y + 0.05), 0.8);
            for (const d of [-1.9, 1.9]) lamp(along(s + d, o + 2.2, y + 2.9), 2.6, 3.6, { soft: 1.0, c: [1.2, 0.9, 0.6], dir: norm(add([0, -1, 0], at(s).out, 0.5)), cone: 0.3 });
            lamp(along(s - 1.6, o - 1.2, y + 1.0), 2.2, 4.5, { soft: 1.2, leaf: 0.6 });
            uplight(s, on(s - 1.2, o1 + 0.4), along(s + 0.6, o, y + 3.8), 10, 6.5);
          }
          break;
        }
        case 'sign': case 'way': case 'board': case 'post': {
          const { col, wide, s, o } = signAt(q), nm = piece === 'sign' ? (col ? 'grove1' : 'grove') : piece === 'way' ? 'way' : piece + (col ? '1' : '0');
          const f = facing(s, col ? 0.8 : 0.55);
          const p = thing(nm, s, o, f, wide ? 1.9 : 1.1, piece === 'sign' ? (col ? 0.85 : 1.0) : 1.1);
          // Keep the sightline to the lettering clear.
          for (let d = 0; d <= 4; d++) hold(s - d, Math.max(o1, o - d * 0.3), wide ? 1.5 : 1.0);
          hold(s + 1, o - 0.6, wide ? 1.4 : 0.8);
          for (let d = -3; d <= 1.5; d += 0.5) { const ss2 = clamp(s + d, a + 0.2, b - 0.2), oo = o1 + R.r(0.2, 0.5); put(ss2, pick(pal.low, ss2), oo, h(ss2, oo), 0.8); }
          lamp(add(lift(p, 1.2), f, 1.0), 1.8, 3.5, { c: [0.92, 0.97, 1.08], leaf: 0.5 });
          const hero = col ? 'frangi' : zone === 'web' ? 'oilpalm' : piece === 'sign' ? 'traveller' : 'rhapis2';
          focal(hero, Math.min(b - 1.2, s + 5.0), back + 0.9, 1.05, 10, hero === 'traveller' ? fan(s) : undefined, hero === 'traveller' ? 5 : undefined);
          if (L > 9) focal('ember', Math.min(b - 1, s + 5.2), o1 + 1.2, 1.0, 7);
          break;
        }
      }

      // Fill the bed around the focal piece.
      const free = (s: number, o: number) => o < depth(s) - 0.15 && !busy.some(([x, y, r]) => Math.hypot(x - s, y - o) < r);
      const low = piece === 'low';
      for (let s = a + 0.25; s < b - 0.2; s += 0.45) { const o = o1 + R.r(0.2, 0.55); if (free(s, o)) put(s, pick(pal.low, s), o, h(s, o), R.r(1.0, 1.3) * (low ? 0.85 : 1)); }
      for (let s = a + 0.5; s < b - 0.3; s += 0.8) for (let o = o1 + 0.95; o < D - 0.2; o += 0.9) {
        const ss2 = s + R.r(-0.2, 0.2), oo = o + R.r(-0.2, 0.2);
        if (!free(ss2, oo)) continue;
        if (veiled(ss2, oo)) { put(ss2, pick(pal.low, ss2, 1), oo, h(ss2, oo), 0.85, undefined, h(ss2, oo) + 0.55); continue; }
        const deep = oo > o1 + 2.3;
        if (deep && R.next() < 0.2) continue;
        const nm = low ? pick(deep ? pal.back : pal.mid, ss2, 2) : deep ? pick(pal.back, ss2, 3) : oo > o1 + 1.4 || R.next() < 0.6 ? pick(pal.mid, ss2, 1) : pick(pal.low, ss2, 2);
        put(ss2, nm, oo, h(ss2, oo), R.r(1.05, 1.4) * (deep ? 1.2 : 1));
      }
      if (piece !== 'colonnade' && !low) for (let s = a + 1.5; s < b - 1; s += 3.2) { const oo = D - R.r(0.4, 1.2); if (free(s, oo)) put(s, R.pick(zone === 'arrival' ? ['rhapis', 'rhapis2', 'hedge'] : ['hedge', 'heli', 'alo']), oo, h(s, oo), R.r(1.0, 1.3)); }
      if (piece !== 'colonnade') for (let s = a + 2.5; s < b - 1; s += 6) uplight(s, on(s, o1 + 0.15), on(s + 1, o1 + 2.2, 1.2), 5, 4.5);
      for (let s = a + 2; s < b; s += 5) lamp(along(s, -1.1, 1.8), raised ? 2.6 : 1.6, 5.5, { leaf: 0.12 });
      for (const l of mine) bollard(l.s, on(l.s, E.o + 0.3));
      if (!mine.length && !q.rail && !low && idx % 2 === 0) bollard(b - 0.8, on(b - 0.8, E.o + 0.3));
    }
  }

  // ---- clear what stood here
  const box = new THREE.Box3();
  for (const c of chunks.values()) box.expandByPoint(c.c);
  box.expandByScalar(45);
  let hint = 900;
  const under = (x: number, y: number, z: number) => {
    const l = find(0, x, y, z, hint); hint = l.s;
    if (l.outside > 9) return null;
    const d = cover.get(key(l.s, l.offset));
    return d !== undefined && l.outside < d ? { o: l.outside, h: y - l.y, s: l.s } : null;
  };
  const cut = async (m: THREE.Object3D | undefined, hit: (x: number, y: number, z: number, v: number, g: THREE.BufferGeometry) => boolean) => {
    const g = (m as THREE.Mesh | undefined)?.geometry; if (!g) return;
    const r = await pace.cut(g, { layers: [], box, hit }); if (r) undo.push(r.undo);
  };
  for (const m of pieces?.children ?? []) {
    if (m.name === 'supertree-solid') await cut(m, (x, y, z, v, g) => {
      const k = g.attributes.aFit?.getX(v); if (k === 12 || k === 11) return false;
      const u = under(x, y, z); if (!u || u.h > 3 || u.h < -1.5) return false;
      // Under the trellis only the old kerb and clutter go.
      return u.s < T0 - 3 || u.s > T1 + 3 || (k !== 2 && k !== 5);
    });
    else if (m.name === 'supertree-contact') await cut(m, (x, y, z) => { const u = under(x, y, z); return !!u && u.s < T0 - 3; });
  }
  await cut(host.root.getObjectByName('garden-a-fittings'), (x, y, z) => swapped.some((p) => Math.abs(p[0] - x) < 0.6 && Math.abs(p[2] - z) < 0.6 && y < p[1] + 0.6));
  if (pace.due()) await pace.rest();
  if (ts.cut) {
    const fb = new THREE.Box3(); for (let s = FOAM[0]; s <= FOAM[1] + 5; s += 5) fb.expandByPoint(new THREE.Vector3(...station(s, 1).o)); fb.expandByScalar(5);
    const hit = (x: number, y: number, z: number, v: number, g: THREE.BufferGeometry) => {
      const l = find(0, x, y, z, hint); hint = l.s;
      if (l.offset < 0 || l.s < FOAM[0] || l.s > FOAM[1]) return false;
      const h = y - l.y, o = l.outside > 0 ? l.outside : l.offset - t.frameAt(0, l.s).L;
      if (o < -0.4 || h > 1.5 || h < -0.6) return false;
      // The posts of the corner boards stay.
      if (boards.some((q) => Math.abs(q.x - x) < 1 && Math.abs(q.z - z) < 1)) { const vy = g.attributes.position.getY(v) - l.y; if (vy > 1.5 || vy < -0.3 || o > 1.35) return false; }
      return o < 1.4 || (l.s < 910 && o < 3.2);
    };
    undo.push(ts.cut({ layers: ['solid', 'detail', 'fx'], box: fb, hit }));
  }
  const early = await buildEarly({ ctx, race, t, ts, host, garden, M, chunk, lamps, glows, spots, undo, pace });
  planted += early.planted;
  if (pace.due()) await pace.rest();
  if (crowds && spots.length) { const hd = crowds.place({ id: 'it-garden-c:fans', owner: 'tracks-it', count: spots.length, fixedCount: true, style: 'spectator', inRaces: true, radius: 200, spots }); if (hd) undo.push(() => hd.release()); }

  // ---- meshes
  if (pace.due()) await pace.rest();
  const { m, u } = kitMaterial(assets, gaT);
  const drop: (() => void)[] = [() => m.dispose()]; pace.own(drop);
  const root = new THREE.Group(); root.name = 'it-garden-c'; root.userData.perfLayer = 'tracks';
  const parts: { near: THREE.Mesh; far: THREE.Mesh; c: THREE.Vector3 }[] = [];
  let tris = 0;
  for (const c of chunks.values()) {
    if (!c.near.I.length) continue;
    const mk = async (g: Geo) => { const me = new THREE.Mesh(await pace.run(bakeSteps(g, lamps)), m); drop.push(() => me.geometry.dispose()); me.matrixAutoUpdate = false; me.userData.noReflection = true; me.name = 'it-garden-c-edge'; root.add(me); return me; };
    tris += c.near.I.length / 3; parts.push({ near: await mk(c.near), far: await mk(c.far), c: c.c });
  }
  const gEnv = { value: new THREE.Vector4(1, 0.5, 1, 1) }, glow = glowMesh(glows, gEnv); glow.name = 'it-garden-c-glow'; glow.userData.noReflection = true; root.add(glow);
  drop.push(() => { glow.geometry.dispose(); (glow.material as THREE.Material).dispose(); });
  if (pace.on) await warmUp(ctx, root, pace, (o) => (o.geometry.boundingSphere?.center.distanceTo(ctx.camera.position) ?? 1e9) < 320);
  race.root.add(root);
  const stats: Record<string, number | string> = { variant, tris, planted, groups: early.groups, lamps: lamps.length, fans: spots.length, chunks: parts.length, buildMs: Math.round(performance.now() - t0), ...(pace.on ? pace.spent() : {}) };
  const reach = tier.lite ? 58 : 90;
  const rs: RenderSystem = {
    name: 'it-garden-c', init() {}, update() {},
    preRender(rc) {
      const cam = rc.camera.position; gEnv.value.y = 0.5 * (gaT.value as THREE.Vector4).x;
      let vis = 0;
      for (const p of parts) { const d = p.c.distanceTo(cam); p.near.visible = d < reach; p.far.visible = d >= reach && d < 280; const s = p.near.visible ? p.near : p.far.visible ? p.far : null; if (s) vis += s.geometry.index!.count / 3; }
      stats.vis = vis;
    },
  };
  const pipe = ctx.services.get<{ pipeline: Pipeline }>('render')?.pipeline;
  pipe?.systems.push(rs);
  return {
    root, u, stats,
    dispose() {
      if (pipe) { const i = pipe.systems.indexOf(rs); if (i >= 0) pipe.systems.splice(i, 1); }
      root.removeFromParent();
      for (const p of parts) { p.near.geometry.dispose(); p.far.geometry.dispose(); }
      glow.geometry.dispose(); (glow.material as THREE.Material).dispose(); m.dispose();
      undo.reverse().forEach((f) => f());
    },
  };
}
