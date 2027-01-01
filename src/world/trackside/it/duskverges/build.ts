// Lays planted verges along Maxwell Road (chinatown-sprint s 1200–1500) in place of the parapet:
// a low kerbside bed, open rails where onlookers stand, and deeper beds and seat walls behind and between them.
import * as THREE from 'three';
import type { WorldContext } from '../../../../core/world-types';
import type { Pipeline } from '../../../../render/lighting/pipeline';
import type { RenderSystem } from '../../../../render/lighting/shared';
import { loadPbr } from '../../../../render/materials/pbr/store';
import { shareAssets, type NatureAssets } from '../../../lookdev/stretch/nature/assets';
import { tierFor } from '../../../lookdev/stretch/nature/garden';
import { trunksNear } from '../../../vegetation/core/api';
import type { Trackside } from '../../types';
import { add, clamp, Geo, lift, loadKit, MAT, mix, mul, norm, Rng, sub, UP, type Kit, type Lamp, type V } from '../garden-c/kit';
import { locator } from '../itperf/locate';
import { inTurn, type Pace } from '../itperf/pace';
import { finish } from '../itperf/steps';
import { warmUp } from '../itperf/warm';
import type { CrowdHost, EdgeHost, EdgeRun, Spot } from './hook';
import { FAR, PALMS, RIMS, ZONES, type Rim, type Zone } from './layout';
import { vergeGeometry, vergeMaterial } from './material';

export type Variant = 'kerb' | 'seat';
export const KIT = 'tracks/it-duskverges/kit.bin';
export interface Built { root: THREE.Group; u: ReturnType<typeof vergeMaterial>['u']; stats: Record<string, number | string>; dispose(): void }

interface Roads { surfaceAt?(x: number, z: number, y?: number): { y: number; kind: string } | null }
interface St { s: number; o: V; out: V; f: V; d: number }
interface Fan { i: number; s: number; e: number; h: number }

const STONE: V = [0.6, 0.575, 0.54], WARM: V = [1.1, 0.97, 0.8];
const CH = 40;

/** What every build of one race shares. */
export interface Stock { kit: Kit; assets: NatureAssets; mat: ReturnType<typeof vergeMaterial>; dispose(): void }

/** Loads the models and textures and readies the shader while the race loads, so the approach to Maxwell Road is spared. */
export async function prepare(ctx: WorldContext): Promise<Stock | null> {
  const tier = tierFor(ctx);
  const kit = await loadKit(KIT);
  if (!kit) return null;
  const [assets] = await Promise.all([shareAssets(ctx, tier.leaf, tier.scan), loadPbr(ctx.renderer)]);
  const mat = vergeMaterial(assets), g = new Geo(kit.scans);
  for (const [x, y] of [[0, 0], [0.1, 0], [0, 0.1]]) g.vert([x, y, 0], UP, x, y, MAT.mulch, STONE);
  g.I.push(0, 1, 2);
  const sample = new THREE.Mesh(finish(vergeGeometry(g, [])), mat.m);
  sample.receiveShadow = true; sample.name = 'it-duskverges-bed';
  void warmUp(ctx, sample, undefined, undefined, 8000).finally(() => sample.geometry.dispose());
  return { kit, assets, mat, dispose() { mat.m.dispose(); assets.dispose(); } };
}

export function build(E: EdgeHost, crowd: CrowdHost | null, variant: Variant, stock?: Promise<Stock | null> | null, alive?: () => boolean): Promise<Built | null> {
  return inTurn(E.c.ctx, E.c.race, 0, (pace) => assemble(pace, E, crowd, variant, stock ?? null), alive);
}

async function assemble(pace: Pace, E: EdgeHost, crowd: CrowdHost | null, variant: Variant, stock: Promise<Stock | null> | null): Promise<Built | null> {
  const { c, root: host } = E, { ctx, track: t, race } = c;
  const ts = ctx.services.get<Trackside>('trackside');
  if (!ts) return null;
  const t0 = performance.now(), tier = tierFor(ctx), raised = variant === 'seat';
  const kept = stock ? await stock.catch(() => null) : null;
  const kit = kept?.kit ?? await loadKit(KIT, pace);
  if (!kit) return null;
  const [assets] = kept ? [kept.assets] : await Promise.all([shareAssets(ctx, tier.leaf, tier.scan), loadPbr(ctx.renderer)]);
  const t1 = performance.now();
  const M = kit.models, undo: (() => void)[] = kept ? [] : [() => assets.dispose()];
  pace.own(undo); pace.resume();
  const find = locator(t);
  const roads = ctx.world.services.get('roads') as Roads | undefined;
  const R = new Rng(raised ? 41 : 17);
  const lamps: Lamp[] = [];
  let planted = 0, moved = 0;

  const chunks = new Map<number, { near: Geo; far: Geo; c: THREE.Vector3 }>();
  const chunk = (s: number) => {
    const k = Math.floor(s / CH); let q = chunks.get(k);
    if (!q) { const p = t.pointAt(0, k * CH + CH / 2); chunks.set(k, (q = { near: new Geo(kit.scans), far: new Geo(kit.scans), c: new THREE.Vector3(p.x, p.y, p.z) })); }
    return q;
  };

  // ---- what stands beside the road
  const y0 = t.pointAt(0, 1300).y;
  const loc = (x: number, y: number, z: number) => find(0, x, y, z);
  const inside = (s: number) => s > 1190 && s < 1510;
  const posts: { x: number; z: number; s: number; side: number; sign: boolean }[] = [];
  for (const f of ts.footprints ?? []) {
    const l = loc(f.x, y0, f.z);
    if (inside(l.s) && Math.abs(l.offset) < 24) posts.push({ x: f.x, z: f.z, s: l.s, side: l.offset > 0 ? 1 : -1, sign: f.kind === 'sign' });
  }
  const trunks: V[] = [], seen = new Set<string>();
  for (let s = 1200; s <= 1500; s += 15) {
    const p = t.pointAt(0, s);
    for (const q of trunksNear(p.x, p.z, 28)) { const k = `${q.x},${q.z}`; if (!seen.has(k) && Math.abs(q.y - p.y) < 4) { seen.add(k); trunks.push([q.x, q.y, q.z]); } }
  }
  const nearPost = (p: V, r: number) => posts.some((q) => Math.abs(q.x - p[0]) < r && Math.abs(q.z - p[2]) < r && Math.hypot(q.x - p[0], q.z - p[2]) < r);
  const nearTrunk = (p: V, r: number) => trunks.some((q) => Math.abs(q[0] - p[0]) < r && Math.abs(q[2] - p[2]) < r && Math.hypot(q[0] - p[0], q[2] - p[2]) < r);
  const branches = t.data.paths.filter((q) => q.index > 0);
  const blocked = (p: V) => {
    if (ts.site?.inBuilding?.(p[0], p[2], 0.4)) return true;
    for (const b of branches) { const l = find(b.index, p[0], p[1], p[2]); if (l.outside < 3 && Math.abs(l.y - p[1]) < 8) return true; }
    return false;
  };
  const groundAt = (x: number, z: number, y: number) => {
    const q = roads?.surfaceAt?.(x, z, y);
    return q && Math.abs(q.y - y) < 2 ? q.y : ctx.world.groundHeight(x, z);
  };

  // ---- output
  const plant = (s: number, name: string, p: V, k = 1) => {
    const m = M[name]; if (!m) return;
    const yaw = R.r(0, 6.283), q = chunk(s), ax: V = [Math.cos(yaw), 0, Math.sin(yaw)], az: V = [-ax[2], 0, ax[0]], o = lift(p, -0.04), v = mul([0.97, 1, 0.94], R.r(0.88, 1.1));
    q.near.put(m, o, ax, az, k, v); planted++;
    const f = FAR[name]; if (f) q.far.put(M[f[0]]!, o, ax, az, k * f[1], v);
  };
  const run = (s: number, name: string, a: V, b: V, out: V, L0: number, sy = 1, sz = 1, tint: V = STONE, far = 'f_' + name) => {
    const d = sub(b, a), L = Math.hypot(d[0], d[1], d[2]); if (L < 0.2 || !M[name]) return;
    const ax = mul(d, 1 / L), az = norm(add(out, ax, -(out[0] * ax[0] + out[2] * ax[2]))), q = chunk(s), k: V = [L / L0, sy, sz];
    q.near.put(M[name]!, a, ax, az, k, tint);
    if (M[far]) q.far.put(M[far]!, a, ax, az, k, tint);
  };
  const lamp = (p: V, I: number, r: number, o: Partial<Lamp> = {}) => lamps.push({ p, c: WARM, I, r, ...o });
  const uplight = (s: number, p: V, to: V, I = 4, r = 3.5) => {
    const d = norm(sub(to, p)), az = norm([d[0], 0, d[2]]);
    chunk(s).near.put(M.spike!, p, [az[2], 0, -az[0]], az);
    lamp(add(p, d, 0.3), I, r, { dir: d, cone: 0.3, soft: 1.2, hard: 0.5 });
    lamp(mix(p, to, 0.5), I * 0.3, 2.6, { soft: 1.2, hard: 0.4 });
  };

  const to: Spot[] | null = crowd ? crowd.home.map((p) => [...p] as Spot) : null;
  const fans = (crowd?.home ?? []).map((p, i) => ({ i, l: loc(p[0], p[1], p[2]), p }));
  /** Depth of ground taken at each metre of either side. */
  const cover = new Map<number, number>();
  const key = (s: number, side: number) => Math.floor(s) * 2 + (side > 0 ? 1 : 0);
  const take = (s: number, side: number, e: number) => { const k = key(s, side); cover.set(k, Math.max(cover.get(k) ?? 0, e)); };

  const lay = async (er: EdgeRun) => {
    const side = er.side, N = Math.max(1, Math.round(er.s1 - er.s0)), step = (er.s1 - er.s0) / N;
    const sts: St[] = Array.from({ length: N + 1 }, (_, i) => {
      const s = er.s0 + i * step, q = er.at(s), f = t.frameAt(0, s);
      return { s, o: [q.x, q.y, q.z], out: [q.ox, 0, q.oz], f: [f.fx, 0, f.fz], d: q.d };
    });
    const idx = (s: number) => clamp((s - er.s0) / step, 0, N - 1e-4);
    const at = (s: number) => sts[Math.round(idx(s))]!;
    const P = (q: St, e: number, h: number): V => [q.o[0] + q.out[0] * e, q.o[1] + h, q.o[2] + q.out[2] * e];
    const along = (s: number, e: number, h: number): V => { const x = idx(s), k = Math.floor(x); return mix(P(sts[k]!, e, h), P(sts[k + 1]!, e, h), x - k); };
    const memo = new Map<number, number>();
    const g1 = (i: number, e: number) => {
      const c4 = Math.round(clamp(e, 0, 14) * 4), k = i * 64 + c4; let v = memo.get(k);
      if (v === undefined) {
        const q = sts[i]!, ee = c4 / 4;
        if (ee <= 3.9) v = er.walk(q.s, Math.max(0.4, ee)) - q.o[1];
        else { const p = P(q, ee, 0); v = groundAt(p[0], p[2], p[1]) - p[1] + 0.04; }
        memo.set(k, v);
      }
      return v;
    };
    const gr = (s: number, e: number) => { const x = idx(s), k = Math.floor(x), a = g1(k, e); return a + (g1(k + 1, e) - a) * (x - k); };
    const zoneAt = (s: number) => ZONES.find((z) => z.side === side && s >= z.s0 && s < z.s1) ?? ZONES.filter((z) => z.side === side).pop()!;
    const rimOf = (z: Zone): Rim => (raised ? 'seat' : z.rim);

    // Onlookers step back just behind the kerbside strip.
    const here: Fan[] = [];
    for (const { i, l, p } of fans) {
      if ((l.offset > 0 ? 1 : -1) !== side || l.s < er.s0 - 1 || l.s > er.s1 + 1) continue;
      const q = at(l.s); let e = Math.abs(l.offset) - q.d, h = p[1] - q.o[1];
      const lim = zoneAt(l.s).strip + (raised ? 0.7 : 0.55);
      if (e < lim) {
        const ne = lim + (lim - e) * 0.5, dh = gr(l.s, ne) - gr(l.s, e), w = along(l.s, ne, h + dh);
        to![i] = w; e = ne; h += dh; moved++;
      }
      here.push({ i, s: l.s, e, h });
    }
    const clear = (s: number, e: number, r = 0.6) => !here.some((f) => Math.abs(f.s - s) < r && Math.abs(f.e - e) < r);

    // Room behind the line and the reach of the onlookers, metre by metre.
    const room: number[] = [], reach: number[] = [];
    for (let i = 0; i <= N; i++) {
      if (pace.due()) await pace.rest();
      const q = sts[i]!; let r = 1.5;
      for (let e = 2; e <= 11; e += 0.75) { if (blocked(P(q, e, 0))) break; r = e; }
      room.push(r);
      let m = 0;
      for (const f of here) if (Math.abs(f.s - q.s) < 1.6 && f.e < 6) m = Math.max(m, f.e);
      reach.push(m);
    }
    // Close short gaps between onlookers.
    const held = reach.map((m, i) => {
      if (m) return m;
      let a = 0, b = 0, va = 0, vb = 0;
      for (let d = 1; d <= 3; d++) { if (!a && reach[i - d]) { a = d; va = reach[i - d]!; } if (!b && reach[i + d]) { b = d; vb = reach[i + d]!; } }
      return a && b && a + b <= 4 ? Math.max(va, vb) : 0;
    });

    const modules = (name: string, L0: number, from: number, till: number, pos: (s: number) => V, sy = 1, sz = 1, tint?: V, far?: string) => {
      const n = Math.max(1, Math.round((till - from) / L0));
      for (let k = 0; k < n; k++) { const a = from + ((till - from) * k) / n, b = from + ((till - from) * (k + 1)) / n; run(a, name, pos(a), pos(b), at(a).out, L0, sy, sz, tint, far); }
    };
    const edge = (rim: Rim, from: number, till: number, e: number | ((s: number) => number), top: (s: number) => number) => {
      const ef = typeof e === 'number' ? () => e : e, foot = e === 0.02 ? () => 0.16 : (s: number) => gr(s, ef(s));
      const n = Math.max(1, Math.round((till - from) / 2.4));
      for (let k = 0; k < n; k++) {
        const a = from + ((till - from) * k) / n, b = from + ((till - from) * (k + 1)) / n, mid = (a + b) / 2;
        // Walls that hold raised ground show courses of granite down to their foot.
        const kind: Rim = top(mid) - foot(mid) > RIMS[rim].h + 0.08 ? (rim === 'seat' ? 'tallseat' : 'tall') : rim, h = RIMS[kind].h;
        run(a, kind, along(a, ef(a), top(a) - h), along(b, ef(b), top(b) - h), at(a).out, RIMS[kind].len, 1, 1, STONE, 'f_' + kind);
      }
    };
    const endWall = (rim: Rim, s: number, e0: number, e1: number, top: number, sg: number) => {
      const r = RIMS[rim], n = Math.max(1, Math.round((e1 - e0) / r.len));
      for (let k = 0; k < n; k++) run(s, rim, along(s, e0 + ((e1 - e0) * k) / n, top - r.h), along(s, e0 + ((e1 - e0) * (k + 1)) / n, top - r.h), mul(at(s).f, -sg), r.len);
    };
    const soil = (from: number, till: number, e0: (s: number) => number, e1: (s: number) => number, h: (s: number, e: number) => number, mat = MAT.mulch) => {
      const q = chunk((from + till) / 2), sh = [0, 0.5, 1, 1];
      for (const far of [false, true]) {
        const g = far ? q.far : q.near, rows = Math.max(1, Math.ceil((till - from) / (far ? 4 : 1.5))), i0 = g.n;
        for (let r = 0; r <= rows; r++) {
          const s = from + ((till - from) * r) / rows, a = e0(s), b = e1(s);
          sh.forEach((x, k) => {
            const e = a + (b - a) * x + (k === 3 ? 0.25 : 0), y = k === 3 ? gr(s, e) - 0.3 : h(s, e);
            g.vert(along(s, e, y), UP, s * 0.6, e * 0.6, mat, mat === MAT.mulch ? [1.1, 1.0, 0.95] : [0.9, 1, 0.85], k === 0 ? 0.6 : 0.8);
          });
        }
        g.grid(i0, rows + 1, sh.length);
      }
    };
    /** A row of drifts along the bed. */
    const row = (list: string[], len: number, from: number, till: number, e: (s: number) => number, h: (s: number, e: number) => number, H: number, W: number, salt = 0) => {
      const n = Math.max(1, Math.round((till - from) / len));
      for (let k = 0; k < n; k++) {
        const a = from + ((till - from) * k) / n, b = from + ((till - from) * (k + 1)) / n;
        const name = list[(Math.floor((a + 0.5) / len) + salt) % list.length]!;
        if (name === '.') continue;
        const hedge = name[0] === 'h', m = Math.max(1, Math.round((b - a) / 2)), hh = H * (hedge ? 1 : R.r(0.9, 1.15));
        const tone = mul([1, 1, 1], hedge ? 1 : R.r(0.92, 1.08));
        for (let j = 0; j < m; j++) {
          const p = a + ((b - a) * j) / m, q = a + ((b - a) * (j + 1)) / m;
          const A = along(p, e(p), h(p, e(p)) - 0.03), B = along(q, e(q), h(q, e(q)) - 0.03);
          if (!hedge && hh > 0.85 && M[name + '2']) {
            // Taller drifts use their own model, so that leaves keep their size.
            const d = sub(B, A), L = Math.hypot(d[0], d[1], d[2]), ax = mul(d, 1 / L), o = at(p).out, az = norm(add(o, ax, -(o[0] * ax[0] + o[2] * ax[2]))), c2 = chunk(p);
            c2.near.put(M[name + '2']!, A, ax, az, [L / 2, hh / 1.1, W / 1.1], tone);
            c2.far.put(M['f_' + name]!, A, ax, az, [L / 2, hh / 0.6, W], tone);
          } else run(p, name, A, B, at(p).out, 2, hh / (hedge ? 0.7 : 0.6), W / (hedge ? 0.9 : 1), tone);
          planted++;
        }
      }
    };
    const signs = posts.filter((q) => q.sign && q.side === side);
    const underSign = (s: number) => signs.some((q) => s > q.s - 8 && s < q.s + 2);

    // ---- stretches of one zone
    for (const z of ZONES) {
      if (z.side !== side) continue;
      const a = Math.max(z.s0, er.s0), b = Math.min(z.s1, er.s1);
      if (b - a < 2) continue;
      if (pace.due()) await pace.rest();
      const rim = rimOf(z), rm = RIMS[rim], W = z.strip + (raised ? 0.15 : 0);
      // The soil of the strip lies just over the ground it covers.
      const top = (s: number) => Math.max(0.16 + rm.h * (raised ? 0.85 : 1), gr(s, 0.5) + (raised ? rm.h * 0.5 : 0.1), gr(s, W) + 0.04);
      const tops = new Map<number, number>();
      const T = (s: number) => { const k = Math.round(s); let v = tops.get(k); if (v === undefined) { let acc = 0; for (let d = -3; d <= 3; d++) acc += top(clamp(k + d, a, b)); tops.set(k, (v = acc / 7)); } return v; };
      const Ts = (s: number) => { const k = Math.floor(s); return T(k) + (T(k + 1) - T(k)) * (s - k); };
      const hs = (s: number, e: number) => Math.max(Ts(s) - 0.05 + (e - rm.w) * 0.08, gr(s, e) + 0.05);
      edge(rim, a, b, 0.02, Ts);
      // Growth spills over walls that hold raised ground.
      if (!raised) for (let s = a; s < b - 1; s += 2) if (Ts(s + 1) > 0.55 && R.next() < 0.75) run(s, R.next() < 0.3 ? 'spilly' : 'spill', along(s, 0.04, Ts(s)), along(s + 2, 0.04, Ts(s + 2)), at(s).out, 2, 1, 1, [1, 1, 1]);
      soil(a, b, () => rm.w, () => W, hs);
      const mid = (rm.w + W) / 2;
      if (raised) {
        // Clipped hedge along the seat wall, with the mixed planting of the place behind it.
        const hd = z.front[0]![0] === 'h' ? z.front.filter((n) => n[0] === 'h') : z.front.includes('dy') ? ['hy', 'hg', 'hy'] : ['hg'];
        row(hd, 6, a, b, () => rm.w + 0.3, hs, z.low * 0.75, 0.6);
        row(z.front.map((n) => (n[0] === 'h' && z.accents.length ? 'dg' : n)), z.len, a, b, () => W - 0.3, hs, z.low * 1.05, 0.75, 1);
      } else row(z.front, z.len, a, b, () => mid, hs, z.low * 1.1, W - rm.w + 0.15);
      for (let s = a; s < b; s++) take(s, side, W + 0.3);
      if (a === er.s0) endWall(rim, a, 0.02, W, Ts(a), -1);
      if (b === er.s1) endWall(rim, b, 0.02, W, Ts(b), 1);

      // ---- bays of onlookers and the gaps between them
      const i0 = Math.ceil(idx(a) - 1e-3), i1 = Math.min(N, Math.floor((b - er.s0) / step + 1e-3));
      const segs: { a: number; b: number; busy: boolean; m: number; r: number }[] = [];
      for (let i = i0; i < i1;) {
        const busy = held[i]! > 0; let j = i, m = 0, r = 99;
        while (j < i1 && (held[j]! > 0) === busy && j - i < 14) { m = Math.max(m, held[j]!); r = Math.min(r, room[j]!); j++; }
        if (i1 - j < 4 && j < i1) { while (j < i1 && (held[j]! > 0) === busy) { m = Math.max(m, held[j]!); r = Math.min(r, room[j]!); j++; } }
        segs.push({ a: Math.max(a, sts[i]!.s), b: j >= i1 ? b : sts[j]!.s, busy, m, r }); i = j;
      }
      const joined0 = (g: { busy: boolean; a: number; b: number }) => !g.busy && g.b - g.a >= 3;
      for (const [gi, g] of segs.entries()) {
        if (pace.due()) await pace.rest();
        fill(g, gi);
      }
      function fill(g: (typeof segs)[number], gi: number) {
        const L = g.b - g.a;
        if (g.busy && z.rail && !raised && L > 2.5) modules('rail', 2.4, g.a + 0.2, g.b - 0.2, (s) => along(s, W + 0.12, gr(s, W + 0.12)), 0.95);
        if (!z.back.length) return;
        const br: Rim = z.rise && !joined0(g) ? 'seat' : z.backRim ?? 'kerb', bm = RIMS[br];
        let e0 = g.busy ? Math.max(g.m + 0.6, W + 1.6) : W - 0.1;
        if (!g.busy && L < 3) e0 = W + 1.8;
        const e1 = Math.min(e0 + z.depth + (g.busy ? 0 : 0.6), g.r - 0.2);
        if (e1 - e0 < 1.0 || L < 2.5) return;
        const joined = e0 < W;
        const lift0 = joined ? 0 : z.rise ?? bm.h * (br === 'seat' ? 0.85 : 0.6);
        const hb = (s: number, e: number) => {
          const base = joined ? hs(s, W) + (e - W) * (z.rise ? 0.2 : 0.12) : gr(s, e0) + lift0 + (e - e0) * (z.rise ? 0.22 : 0.1);
          return Math.max(base, gr(s, e) + 0.06);
        };
        const f0 = joined ? e0 : e0 + bm.w - 0.03;
        if (!joined) edge(br, g.a, g.b, e0, (s) => hb(s, e0 + bm.w) + 0.05);
        soil(g.a, g.b, () => f0, () => e1, hb);
        for (const [s, sg, o] of [[g.a, -1, segs[gi - 1]], [g.b, 1, segs[gi + 1]]] as [number, number, typeof g | undefined][]) {
          if (!o || o.busy !== g.busy || lift0 > 0.2) endWall(lift0 > 0.3 ? 'tall' : br === 'seat' ? 'retain' : br, s, e0, e1, hb(s, (e0 + e1) / 2) + 0.03, sg);
        }
        for (let s = g.a; s < g.b; s++) take(s, side, e1 + 0.4);
        const D = e1 - f0, rows = Math.max(1, Math.round(D / 1.1)), w = D / rows;
        const low = underSign(g.a) || underSign(g.b) ? 0.75 : 1;
        for (let k = 0; k < rows; k++) {
          const e = f0 + w * (k + 0.5), H = z.high * low * ((z.rise ? 0.85 : 0.8) + (z.rise ? 0.45 : 0.3) * (rows > 1 ? k / (rows - 1) : 0.5)) * (joined && k === 0 ? 0.85 : 1);
          row(z.back, z.len * 0.9, g.a + 0.1, g.b - 0.1, () => e, hb, H, w * 1.1, k * 2 + gi);
        }
        if (z.accents.length) for (let s = g.a + R.r(1, 2.5); s < g.b - 0.8; s += R.r(2.5, 4.5)) {
          const e = f0 + D * R.r(0.45, 0.8), p = along(s, e, hb(s, e)), nm = R.pick(z.accents);
          if (nearPost(p, 0.9) || nearTrunk(p, 0.8) || !clear(s, e, 0.9)) continue;
          const k = (nm === 'lady' || nm.startsWith('bush') ? R.r(0.95, 1.15) : R.r(1.0, 1.25)) * low;
          plant(s, nm, p, k);
          if (R.next() < 0.6) uplight(s, along(s - 0.6, Math.max(f0 + 0.1, e - 0.8), hb(s, e)), lift(p, 1), 4);
        }
        // Terraces of clipped hedge climbing toward the building.
        for (let k = 0; k < (z.steps ?? 0); k++) {
          const q0 = e1 + k * 1.1, q1 = q0 + 1.1;
          if (q1 > g.r + 0.3 || !clear((g.a + g.b) / 2, q0 + 0.5, 1)) break;
          const ht = (s: number, e: number) => Math.max(hb(s, e1) + 0.4 * (k + 1), gr(s, e) + 0.3);
          edge('retain', g.a, g.b, q0 - 0.1, (s) => ht(s, q0) + 0.04);
          soil(g.a, g.b, () => q0 + 0.15, () => q1, ht);
          row(k ? ['hg', 'hy'] : ['hy', 'hy', 'hg'], 5, g.a, g.b, () => q0 + 0.65, ht, 0.5, 0.85, k);
          for (let s = g.a; s < g.b; s++) take(s, side, q1 + 0.3);
        }
        if (joined && L > 4) {
          // A lit bollard marks each end of an open bed.
          for (const s of [g.a + 0.5, g.b - 0.5]) {
            if (s === g.b - 0.5 && L < 8) continue;
            const p = along(s, W + 0.5, hb(s, W + 0.5) - 0.1);
            if (nearPost(p, 1)) continue;
            chunk(s).near.put(M.bollard!, p, [1, 0, 0], [0, 0, 1], 1.15, STONE);
            lamp(lift(p, 0.9), 1.6, 3, { soft: 0.6, leaf: 0.8 });
          }
        }
      }
      // Small fixtures in the kerbside strip.
      for (let s = a + 3; s < b - 1; s += raised ? 6 : 8) uplight(s, along(s, rm.w + 0.12, hs(s, rm.w + 0.12)), along(s + 0.8, W, hs(s, W) + 0.7), 2.6, 3);
    }
    if (side > 0) for (const [s, e, k] of PALMS) {
      if (s < er.s0 || s > er.s1 || !clear(s, e, 1)) continue;
      const p = along(s, e, gr(s, e) - 0.1);
      plant(s, 'palm', p, k);
      uplight(s, along(s - 0.8, e - 0.8, gr(s, e - 0.8)), lift(p, 5), 8, 9);
    }
  };
  for (const er of E.runs) await lay(er);

  // ---- meshes
  const { m, u } = kept?.mat ?? vergeMaterial(assets);
  const root = new THREE.Group(); root.name = 'it-duskverges'; root.userData.perfLayer = 'tracks';
  const parts: { near: THREE.Mesh; far: THREE.Mesh; c: THREE.Vector3 }[] = [];
  const drop: (() => void)[] = kept ? [] : [() => m.dispose()]; pace.own(drop);
  let tris = 0;
  for (const q of chunks.values()) {
    if (!q.near.I.length) continue;
    const mk = async (g: Geo) => { const me = new THREE.Mesh(await pace.run(vergeGeometry(g, lamps)), m); drop.push(() => me.geometry.dispose()); me.matrixAutoUpdate = false; me.receiveShadow = true; me.userData.noReflection = true; me.name = 'it-duskverges-bed'; root.add(me); return me; };
    tris += q.near.I.length / 3; parts.push({ near: await mk(q.near), far: await mk(q.far), c: q.c });
  }
  if (pace.on) await warmUp(ctx, root, pace, () => true);

  // ---- clear what stood here
  for (const n of ['china-edge-face', 'china-edge-steel']) { const o = host.getObjectByName(n); if (o) { o.visible = false; undo.push(() => { o.visible = true; }); } }
  E.beds(false); undo.push(() => E.beds(true));
  if (crowd && to && moved) { crowd.move(to); undo.push(() => crowd.move(null)); }
  const hid = c.hide('trees', {
    s: [1200, 1500], reach: 14, parts: ['planting'],
    test(x, y, z) {
      const l = c.locate(x, z); if (!l || y - l.y > 4) return false;
      const d = cover.get(key(l.s, l.lateral)); return d !== undefined && Math.abs(l.lateral) - 9.5 < d;
    },
  });
  undo.push(() => hid.restore());
  race.root.add(root);
  const stats: Record<string, number | string> = { variant, tris, planted, moved, lamps: lamps.length, chunks: parts.length, buildMs: Math.round(performance.now() - t0), loadMs: Math.round(t1 - t0), ...(pace.on ? pace.spent() : {}) };
  const reach = tier.lite ? 58 : 90;
  const rs: RenderSystem = {
    name: 'it-duskverges', init() {}, update() {},
    preRender(rc) {
      root.visible = host.visible && (host.parent?.visible ?? true);
      const cam = rc.camera.position; let vis = 0;
      for (const p of parts) { const d = p.c.distanceTo(cam); p.near.visible = d < reach; p.far.visible = d >= reach && d < 260; const s = p.near.visible ? p.near : p.far.visible ? p.far : null; if (s) vis += s.geometry.index!.count / 3; }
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
      if (!kept) m.dispose();
      undo.reverse().forEach((f) => f());
    },
  };
}
