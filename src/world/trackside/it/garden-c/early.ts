// Lays composed edges along the start straight and the shore promenade of
// supertree-loop. The spectator bays of the `garden` edges stay as they are; the open stretches between them are rebuilt.
import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import type { Track } from '../../../../sim/track';
import type { CrowdSpot, CrowdsService } from '../../../crowds/api';
import type { Fix, Glow, Tree } from '../../../lookdev/trials/garden-a/span';
import { moreOn, standsOn } from '../../../vegetation/dense/stands/state';
import type { Trackside } from '../../types';
import { locator } from '../itperf/locate';
import type { Pace } from '../itperf/pace';
import { FAR2, GRID_BAYS, PLACED, RIMS, SCHEMES, SEA_BAYS, STONE, WOOD, type Group, type Rim } from './early-layout';
import { add, clamp, lift, MAT, mix, mul, norm, Rng, ss, sub, UP, type Geo, type Lamp, type Model, type V } from './kit';
import { FAR } from './layout';

export interface EarlyCtx {
  ctx: WorldContext; race: RaceSession; t: Track; ts: Trackside; host: { root: THREE.Group; fixes: Fix[]; trees: Tree[] };
  garden: THREE.Group | null; M: Record<string, Model>;
  chunk(s: number): { near: Geo; far: Geo };
  lamps: Lamp[]; glows: Glow[]; spots: CrowdSpot[]; undo: (() => void)[]; pace: Pace;
}

const WARM: V = [1.12, 0.98, 0.76], LEAFY: V = [1.2, 1.0, 0.64];
const POSES = ['cheer', 'clap', 'cheer', 'watch', 'photo', 'cheer', 'clap', 'watch'];
const TALL = new Set(['bismarck', 'young', 'coconut', 'ribbon', 'king', 'date', 'cane', 'traveller', 'lowfan']);
const NONE = 0, OPEN = 1, KEEP = 2, LOW = 3, BAY = 4;

interface St { o: V; out: V; f: V; g(d: number): number }
const P = (q: St, o: number, h: number): V => [q.o[0] + q.out[0] * o, q.o[1] + h, q.o[2] + q.out[2] * o];
interface FanSet { n: number; x: Float32Array; y: Float32Array; z: Float32Array }
interface Fans { defs(): Iterable<{ id: string; spots?: readonly CrowdSpot[] }>; sets: Map<string, FanSet> }
interface Stand { p: V; s: number; side: number; o: number; w: number }
interface Cell { kind: number; room: number; n?: number }

export async function buildEarly(E: EarlyCtx): Promise<{ planted: number; groups: number }> {
  const { ctx, race, t, ts, host, garden, M, lamps, glows, spots, undo, pace } = E, find = locator(t);
  const len = t.data.paths[0].length;
  const wrap = (s: number) => ((s % len) + len) % len;
  // Stations run on past the start line, so the straight before it and the shore after it are one stretch.
  const LAP = Math.ceil(len), U = (s: number) => (s < 1000 ? s + LAP : s), W = (s: number) => (s >= LAP ? s - LAP : Math.min(s, len - 0.01));
  const mine = (s: number) => s < 280 || s > 1570;
  const chunk = (s: number) => E.chunk(W(s));
  const key = (s: number, side: number) => Math.floor(wrap(s)) * 2 + (side > 0 ? 1 : 0);
  const cellKey = (s: number, side: number) => key(W(s), side);
  const pieces = race.root.getObjectByName('supertree-loop-setpieces');
  const crowds = ctx.services.get<CrowdsService>('crowds');
  const R = new Rng(113);
  let planted = 0, groups = 0;

  const groundAt = (x: number, z: number) => { const made = ts.madeGround?.(x, z) ?? -Infinity; return made > -Infinity ? made : ctx.world.groundHeight(x, z); };
  const station = (s: number, side: number): St => {
    const w = W(s), f = t.frameAt(0, w), e = side > 0 ? f.L : f.R, p = t.pointAt(0, w, side * e, 0.03), q = t.pointAt(0, w, side * (e + 1), 0.03);
    const o: V = [p.x, p.y, p.z], out = norm([q.x - p.x, 0, q.z - p.z]), memo = new Map<number, number>();
    return { o, out, f: [f.fx, 0, f.fz], g: (d) => { const k = Math.round(d * 4); let v = memo.get(k); if (v === undefined) memo.set(k, (v = groundAt(o[0] + out[0] * d, o[2] + out[2] * d) - o[1])); return v; } };
  };
  const locate = (x: number, y: number, z: number) => { const l = find(0, x, y, z); return mine(l.s) ? { s: U(l.s), side: l.offset > 0 ? 1 : -1, o: l.outside, h: y - l.y } : null; };

  // ---- people
  const crowd = new Set<number>();
  const mark = (x: number, y: number, z: number) => { const l = locate(x, y, z); if (l && l.o <= 8 && Math.abs(l.h) <= 6) crowd.add(key(l.s, l.side)); };
  const fans = (globalThis as { __crowds?: { sim?: { fans?: Fans } } }).__crowds?.sim?.fans;
  if (fans?.defs) for (const d of [...fans.defs()]) {
    if (pace.due()) await pace.rest();
    if (d.id.startsWith('it-garden-c') || d.id.startsWith('crowds:onlookers:')) continue;
    const set = fans.sets.get(d.id);
    if (d.id.startsWith('it-garden:') || !set) for (const q of d.spots ?? []) mark(q.pos.x, q.pos.y, q.pos.z);
    else for (let i = 0; i < set.n; i++) mark(set.x[i], set.y[i], set.z[i]);
  }
  if (pace.due()) await pace.rest();
  for (const a of ts.spectators) if (a.path === t.data.paths[0].id) for (let s = a.s0 - 1; s <= a.s1 + 1; s++) crowd.add(key(s, a.side));

  // ---- corner boards and distance signs
  const boards: { s: number; side: number }[] = [];
  for (const q of ts.edgeCover?.posts ?? []) if (q.sign) { const l = locate(q.x, q.y, q.z); if (l && l.o < 8) boards.push(l); }
  const seen = new Set<number>();
  for (const m of ts.layers.sign ?? []) {
    if (pace.due()) await pace.rest();
    const g = (m as THREE.Mesh).geometry, A = g?.attributes.position, I = g?.index; if (!A || !I) continue;
    for (let i = 0; i < I.count; i += 3) {
      const v = I.getX(i); if (v === I.getX(i + 1)) continue;
      const x = A.getX(v), y = A.getY(v), z = A.getZ(v), c = Math.floor(x) * 8192 + Math.floor(z);
      if (seen.has(c)) continue; seen.add(c);
      const l = locate(x, y, z); if (l && l.o < 7 && l.h < 6) boards.push(l);
    }
  }

  // ---- trunks and lamp poles
  const stands: Stand[] = [];
  const stand = (p: V, w: number) => { const l = locate(p[0], p[1], p[2]); if (l && l.o < 10) stands.push({ p, s: l.s, side: l.side, o: l.o, w }); };
  const lay = standsOn(ctx.params.raw) ? await assetIO.tryJson<{ kinds: string[]; plants: number[][]; more?: { plants: number[][] } }>('vegetation/dense/stands.pack.bin/layout.json') : null;
  pace.resume();
  if (lay) for (const [k, x, y, z, , w] of [...lay.plants, ...(moreOn(ctx.params.raw) ? lay.more?.plants ?? [] : [])]) if (TALL.has(lay.kinds[k])) stand([x, y, z], w);
  for (const q of (pieces?.userData.relight as { palms?: { p: V }[] } | undefined)?.palms ?? []) stand([q.p[0], q.p[1], q.p[2]], 6);
  for (const q of host.trees) if (q.out < 10 && mine(q.s) && q.kind !== 'shrub') stand(q.p, q.crown);
  const fit = (host.root.getObjectByName('garden-a-fittings') as THREE.Mesh | undefined)?.geometry;
  if (fit?.index) {
    const A = fit.attributes.position, I = fit.index, poles = new Set<number>();
    for (let i = 0; i < I.count; i += 3) {
      const a = I.getX(i), b = I.getX(i + 1), c = I.getX(i + 2);
      const ya = A.getY(a), yb = A.getY(b), yc = A.getY(c), lo = Math.min(ya, yb, yc), hi = Math.max(ya, yb, yc);
      if (hi - lo < 2.5) continue;
      const v = ya === lo ? a : yb === lo ? b : c, x = A.getX(v), z = A.getZ(v), k = Math.round(x) * 8192 + Math.round(z);
      if (poles.has(k)) continue; poles.add(k);
      stand([x, lo, z], 0.3);
    }
  }
  const near = (p: V, r: number) => stands.some((q) => Math.abs(q.p[0] - p[0]) < r && Math.abs(q.p[2] - p[2]) < r && Math.hypot(q.p[0] - p[0], q.p[2] - p[2]) < r);

  const branches = t.data.paths.filter((q) => q.index > 0);
  const blocked = (p: V) => {
    const [x, y, z] = p;
    if (ts.site?.inBuilding?.(x, z, 0.5) || ts.site?.waterAt?.(x, z) != null) return true;
    for (const b of branches) { const l = find(b.index, x, y, z); if (l.outside < 1.2 && Math.abs(l.y - y) < 8) return true; }
    return false;
  };

  // ---- output
  const lamp = (p: V, I: number, r: number, o: Partial<Lamp> = {}) => lamps.push({ p, c: WARM, I, r, ...o });
  const lows: { f: Fix; s: number; side: number }[] = [];
  for (const f of host.fixes) {
    const l = locate(f.p[0], f.p[1], f.p[2]); if (!l) continue;
    if (f.kind === 0) lamp(mix(f.p, f.at, 0.35), f.I * f.n * 20, f.r * 2.0, { c: f.c, dir: norm(sub(f.at, f.p)), cone: 0.35, soft: 12, leaf: 0.3 });
    else lows.push({ f, s: l.s, side: l.side });
  }
  const plant = (s: number, name: string, p: V, k = 1, yaw = R.r(0, 6.283)) => {
    const m = M[name]; if (!m) return;
    const c = chunk(s), ax: V = [Math.cos(yaw), 0, Math.sin(yaw)], az: V = [-ax[2], 0, ax[0]], o = lift(p, -0.05), v = mul([0.95, 1, 0.9], R.r(0.82, 1.1));
    c.near.put(m, o, ax, az, k, v); planted++;
    const f = FAR2[name] ?? FAR[name];
    if (!f) c.far.put(m, o, ax, az, k, v);
    else if (!f[0].startsWith('f_grass') || planted % 2) c.far.put(M[f[0]], o, ax, az, k * f[1] * (f[0].startsWith('f_grass') ? 1.4 : 1), v);
  };
  const prop = (s: number, name: string, p: V, face: V, k: number | V = 1) => {
    const c = chunk(s), az = norm([-face[0], 0, -face[2]]), ax: V = [az[2], 0, -az[0]], f = FAR2[name] ?? FAR[name];
    c.near.put(M[name], p, ax, az, k, STONE, WOOD);
    if (f) c.far.put(M[f[0]], p, ax, az, typeof k === 'number' ? k * f[1] : k, STONE, WOOD); else c.far.put(M[name], p, ax, az, k, STONE, WOOD);
    return p;
  };
  const run = (s: number, name: string, a: V, b: V, out: V, L0: number, far?: [string, number], sy = 1, sz = 1) => {
    const d = sub(b, a), L = Math.hypot(d[0], d[1], d[2]); if (L < 0.2) return;
    const ax = mul(d, 1 / L), az = norm(add(out, ax, -(out[0] * ax[0] + out[2] * ax[2]))), c = chunk(s);
    c.near.put(M[name], a, ax, az, [L / L0, sy, sz], STONE, WOOD);
    c.far.put(M[far ? far[0] : name], a, ax, az, [L / L0, sy * (far ? far[1] : 1), sz], STONE, WOOD);
  };
  // A tight pool on one clump, with a little spill around it.
  const up = (s: number, p: V, to: V, I = 7, r = 4) => {
    const d = norm(sub(to, p)), az = norm([d[0], 0, d[2]]);
    chunk(s).near.put(M.spike, p, [az[2], 0, -az[0]], az);
    lamp(add(p, d, 0.25), I * 1.5, r * 1.15, { c: LEAFY, dir: d, cone: 0.55, soft: 1.2, hard: 0.6, leaf: 1.0 });
    lamp(mix(p, to, 0.4), I * 0.24, 2.8, { c: LEAFY, soft: 1.2, hard: 0.5, leaf: 0.85 });
    glows.push({ p: lift(p, 0.3), size: 0.2, k: 0.3, c: WARM });
  };
  const bollard = (s: number, p: V) => {
    prop(s, 'bollard', p, [1, 0, 0]);
    lamp(lift(p, 0.95), 2.4, 3.2, { soft: 0.6, leaf: 0.7 });
    glows.push({ p: lift(p, 0.75), size: 0.3, k: 0.45, c: WARM });
  };

  const cover = new Map<number, { d: number; sea: boolean }>();
  const swapped: V[] = [];
  // The start straight and the shore promenade are one edge. Without the `garden` edges only the straight is laid.
  const GRID_END = LAP + 20, s0 = 1597, s1 = garden ? LAP + 256 : GRID_END, N = s1 - s0, hero = 'cycad2';
  for (const side of [1, -1] as const) {
    if (pace.due()) await pace.rest();
    const sc = SCHEMES[side > 0 ? 0 : 1], sea = side > 0;
    const sts = Array.from({ length: N + 1 }, (_, i) => station(s0 + i, side));
    const at = (s: number) => sts[clamp(Math.round(s - s0), 0, N)];
    const along = (s: number, o: number, h: number): V => { const x = clamp(s - s0, 0, N - 1e-3), k = Math.floor(x); return mix(P(sts[k], o, h), P(sts[k + 1], o, h), x - k); };
    const gr = (s: number, o: number) => { const x = clamp(s - s0, 0, N - 1e-3), k = Math.floor(x), a = sts[k].g(o); return a + (sts[k + 1].g(o) - a) * (x - k); };
    const facing = (s: number, k = 0.5) => norm(add(mul(at(s).f, -1), at(s).out, -k));
    const inward = (s: number) => mul(at(s).out, -1);
    const here = boards.filter((q) => q.side === side && q.s > s0 - 20 && q.s < s1 + 20);
    const boardNear = (s: number, a: number, b: number) => here.some((q) => q.s > s - a && q.s < s + b);
    const trunks = stands.filter((q) => q.side === side && q.s > s0 - 4 && q.s < s1 + 4);

    // ---- classify each metre
    const cells: Cell[] = [];
    for (let i = 0; i < N; i++) {
      const s = s0 + i, q = t.sampleAt(0, W(s)), st = sts[i];
      const c: Cell = { kind: (side > 0 ? q.wallL : q.wallR) && q.solid ? OPEN : NONE, room: 0 };
      cells.push(c);
      if (!c.kind) continue;
      if (sea) c.room = 5;
      else {
        for (const d of [0.8, 1.8, 2.8, 3.8, 4.8, 6]) { if (blocked(P(st, d, 0))) break; c.room = d; }
        if (c.room < 2.8) { c.kind = NONE; continue; }
      }
      if (sea && s >= GRID_END) continue;
      for (let d = -1; d <= 2; d++) if (crowd.has(cellKey(s + d, side))) c.kind = KEEP;
      if (c.kind === OPEN) for (const b of here) if (b.s > s - 2.5 && b.s < s + 8) c.kind = LOW;
    }
    const bays: [number, number, number][] = !crowds ? [] : [...GRID_BAYS[side], ...(sea ? SEA_BAYS.map(([a, b, n]) => [a + LAP, b + LAP, n] as [number, number, number]) : [])];
    for (const [a, b, n] of bays) for (let s = a; s < b; s++) { const c = cells[s - s0]; if (c && c.kind === OPEN) { c.kind = BAY; c.n = n; } }
    if (crowds) {
      const ring: [number, number][] = [], E = GRID_END - s0;
      for (let i = 0; i <= E; i += 6) { const p = P(sts[i], 0, 0); ring.push([p[0], p[2]]); }
      for (let i = E - (E % 6); i >= 0; i -= 6) { const p = P(sts[i], 11, 0); ring.push([p[0], p[2]]); }
      undo.push(crowds.suppress(`it-garden-c:grid${side}`, { ring }));
    }
    const ahead = new Array<number>(N).fill(99), behind = new Array<number>(N).fill(99);
    const busyAt = (i: number) => cells[i].kind === KEEP || cells[i].kind === BAY;
    let beyond = 99;
    for (let d = 20; d > 0; d--) if (crowd.has(cellKey(s1 + d - 1, side))) beyond = d;
    for (let i = N - 1, n = beyond - 1; i >= 0; i--) { n = busyAt(i) ? 0 : n + 1; ahead[i] = n; }
    for (let i = 0, n = 99; i < N; i++) { n = busyAt(i) ? 0 : n + 1; behind[i] = n; }
    const idxOf = (s: number) => clamp(Math.round(s - s0), 0, N - 1);
    const roof = (s: number, o: number) => {
      const i = idxOf(s); let r = sc.roof;
      if (ahead[i] < 12) r = Math.min(r, (o < 2.5 ? 1.1 : o < 4 ? 1.5 : 2.0) + ahead[i] * 0.2);
      if (behind[i] < 3) r = Math.min(r, 1.8 + behind[i] * 0.5);
      if (boardNear(s, 3, 10)) r = Math.min(r, o < 4 ? 1.2 : 2.6);
      return r;
    };
    const put = (s: number, nm: string, o: number, y: number, k = 1, lim = roof(s, o)) => {
      const p = along(s, o, y), m = M[nm];
      if (!m || near(p, m.h > 1.5 ? 1.1 : 0.5)) return false;
      const room = lim - y;
      if (m.h * k > room) {
        k = room / m.h;
        if (k < 0.65) { if (room < 0.3) return false; nm = room > 0.65 ? 'mound' : 'lily'; k = Math.min(1.2, room / M[nm].h); }
      }
      plant(s, nm, p, k); return true;
    };
    const pick = (list: string[], s: number, salt = 0) => (R.next() < 0.8 ? list[Math.floor(s / 3.5 + salt * 1.7 + (side > 0 ? 0 : 2)) % list.length] : R.pick(list));
    const modules = (name: string, L0: number, o: number, h: number, from: number, to: number, far?: [string, number], sy = 1, sz = 1) => {
      const c = Math.max(1, Math.round((to - from) / L0));
      for (let k = 0; k < c; k++) { const a = from + ((to - from) * k) / c, b = from + ((to - from) * (k + 1)) / c; run(a, name, along(a, o, h), along(b, o, h), at(a).out, L0, far, sy, sz); }
    };
    const edging = (e: Rim, from: number, to: number, o: number) => {
      const r = RIMS[e];
      modules(e, r.len, o, 0, from, to, r.far);
      if (e === 'sea') for (let s = from + 1.2; s < to - 0.5; s += 4.8) lamp(along(s, o - 0.4, r.h * 0.6), 0.7, 2.4, { leaf: 0.3 });
    };
    /** Closes the end of a raised bed with a return of its wall. */
    const endWall = (e: Rim, s: number, o0: number, o1: number, sg: number) => {
      const r = RIMS[e], c = Math.max(1, Math.round((o1 - o0) / r.len));
      for (let k = 0; k < c; k++) run(s, e, along(s, o0 + ((o1 - o0) * k) / c, 0), along(s, o0 + ((o1 - o0) * (k + 1)) / c, 0), mul(at(s).f, -sg), r.len, r.far);
    };
    const railing = (o: number, h: number, from: number, to: number, sy = 1) => modules('searail', 2.4, o, h, from, to, ['f_sea', 1], sy);
    const soil = (from: number, to: number, A: number, D: number, h: (s: number, o: number) => number, drop = 0.9) => {
      const sh = [0, 0.2, 0.4, 0.6, 0.8, 1, 1], c = chunk((from + to) / 2);
      for (const far of [false, true]) {
        const g = far ? c.far : c.near, rows = Math.max(1, Math.ceil((to - from) / (far ? 3 : 1))), i0 = g.n;
        for (let r = 0; r <= rows; r++) {
          const s = from + ((to - from) * r) / rows, q = at(s);
          sh.forEach((x, k) => {
            const o = A + (D - A) * x + (k === 6 ? drop : 0);
            const y = k === 6 ? Math.min(h(s, o), gr(s, o)) - 0.5 : h(s, o), sl = (h(s, o + 0.25) - h(s, o - 0.25)) / 0.5;
            g.vert(along(s, o, y), norm(add(UP, q.out, -clamp(sl, -2, 2))), s * 0.6, o * 0.6, MAT.mulch, [1.1, 1.0, 0.95], k === 0 ? 0.6 : 0.8);
          });
        }
        g.grid(i0, rows + 1, sh.length);
      }
    };
    const skirt = (s: number, o0: number, o1: number, top: number, sg: number) => {
      const nn = mul(at(s).f, sg), c = chunk(s), tone = mul(STONE, 0.4);
      for (const g of [c.near, c.far]) { const i0 = g.n; g.vert(along(s, o0, -2.6), nn, o0, -2.6, MAT.granite, tone, 0.6); g.vert(along(s, o0, top), nn, o0, top, MAT.granite, tone); g.vert(along(s, o1, -2.6), nn, o1, -2.6, MAT.granite, tone, 0.6); g.vert(along(s, o1, top), nn, o1, top, MAT.granite, tone); g.grid(i0, 2, 2); }
    };
    /** A paved floor from `o0` out to `D`. */
    const floor = (from: number, to: number, o0: number, D: number, y: number) => {
      const w = D - o0, n = Math.max(1, Math.round(w / 2.4));
      for (let k = 0; k < n; k++) modules('apron', 2, o0 + (w * k) / n, y - 0.08, from, to, ['f_pave', 1], 1, w / n / 2.4);
    };
    const take = (from: number, to: number, d: number) => { for (let s = Math.floor(from); s < to; s++) cover.set(cellKey(s, side), { d, sea: sea && s >= GRID_END }); };
    const nameOf = (s: number) => (s - LAP > 130 ? 3 : 2);

    // ---- runs
    const placedAt = PLACED.filter((q) => q[0] === side).map(([, w, g]) => ({ s: U(w), g }));
    const runs: { kind: number; a: number; b: number; g?: Group }[] = [];
    for (let i = 0; i < N;) {
      let j = i; while (j < N && cells[j].kind === cells[i].kind) j++;
      const kind = cells[i].kind, L = j - i;
      if (kind === OPEN) {
        const fx = placedAt.filter((q) => q.s >= s0 + i - 1 && q.s < s0 + j + 1).sort((x, y) => x.s - y.s);
        if (fx.length) {
          // Each chosen group takes its share of the gap.
          let a = i;
          fx.forEach((q, k) => {
            const b = k === fx.length - 1 ? j : Math.round((q.s + fx[k + 1].s) / 2 - s0);
            if (b - a > sc.len * 1.6) {
              // In a long stretch the chosen group sits around its own metre.
              const c0 = clamp(Math.round(q.s - s0 - sc.len / 2), a, b - sc.len), c1 = c0 + sc.len;
              if (c0 - a >= 4) runs.push({ kind, a, b: c0 });
              runs.push({ kind, a: c0 - a >= 4 ? c0 : a, b: b - c1 >= 4 ? c1 : b, g: q.g });
              for (let x = c1; b - c1 >= 4 && x < b;) { const n = Math.max(1, Math.round((b - x) / sc.len)), y = x + Math.round((b - x) / n); runs.push({ kind, a: x, b: y }); x = y; }
            } else runs.push({ kind, a, b, g: q.g });
            a = b;
          });
        } else {
          const c = Math.max(1, Math.round(L / sc.len));
          for (let k = 0; k < c; k++) runs.push({ kind, a: i + Math.round((L * k) / c), b: i + Math.round((L * (k + 1)) / c) });
        }
      } else if (kind === BAY || kind === LOW) for (let a = i; a < j; a += 24) runs.push({ kind, a, b: Math.min(j, a + 24) });
      else runs.push({ kind, a: i, b: j });
      i = j;
    }

    let turn = 0, lastBoll = -99, prevPaved = false;
    for (const [ri, rn] of runs.entries()) {
      if (pace.due()) await pace.rest();
      lay(rn, ri);
    }
    function lay(rn: (typeof runs)[number], ri: number) {
      const a = s0 + rn.a, b = s0 + rn.b, L = b - a, mid = (a + b) / 2;
      if (rn.kind === NONE || rn.kind === KEEP) { prevPaved = false; return; }
      const cs = cells.slice(rn.a, rn.b), room = Math.min(...cs.map((c) => c.room));
      const prev = runs[ri - 1], next = runs[ri + 1];
      for (const l of lows) if (l.side === side && l.s >= a && l.s < b) swapped.push(l.f.p);

      if (rn.kind === BAY) {
        // People stand on a paved floor level with the road, behind a rail.
        prevPaved = false;
        const n = cs[0].n ?? 10, y = 0.08, per = Math.max(2, Math.floor((L - 1.2) / 0.75)), rows = clamp(Math.ceil(n / (per * 0.85)), 1, 3), D = Math.max(sea ? sc.depth : 3.4, 1.6 + rows * 0.85 + 0.6);
        modules('paving', 2, 0.03, 0, a, b, ['f_pave', 1], 1, 0.6);
        floor(a, b, 0.6, D, y);
        modules('kerb', 2, D, y - 0.05, a, b);
        skirt(a, 0.05, D, y, -1); skirt(b, 0.05, D, y, 1);
        railing(0.35, y, a + 0.2, b - 0.2, 1);
        if (sea) railing(D + 0.08, y + 0.1, a, b, 1);
        for (const q of trunks) if (q.w > 1 && q.s > a - 0.5 && q.s < b + 0.5 && q.o < D + 0.5) {
          prop(q.s, 'treepit', along(q.s, q.o, y), inward(q.s), [0.7, 1, 0.7]);
          for (let k = 0; k < 6; k++) { const an = k * 1.05; plant(q.s, sc.low[k % sc.low.length], add(add(along(q.s, q.o, y + 0.25), at(q.s).f, Math.cos(an) * 0.6), at(q.s).out, Math.sin(an) * 0.6), 0.9); }
        }
        const cnt = Math.ceil(n / rows); let placed = 0;
        for (let r = 0; r < rows + 1 && placed < n; r++) for (let k = 0; k < cnt && placed < n; k++) {
          const s = a + 0.7 + ((k + 0.25 + (r % 2) * 0.5 + R.r(-0.15, 0.15)) / cnt) * (L - 1.4), o = Math.min(D - 0.4, 1.2 + r * 0.85 + R.r(-0.1, 0.3));
          const p = along(s, o, y), aim = add(along(s, -6, 0), at(s).f, -5);
          if (near(p, 1.0)) continue;
          spots.push({ pos: { x: p[0], y: p[1], z: p[2] }, heading: Math.atan2(p[0] - aim[0], p[2] - aim[2]) + R.r(-0.3, 0.3), pose: R.pick(POSES) }); placed++;
        }
        if (L >= 8) prop(mid, 'banner' + (ri % 2), along(mid, 0.33, y + 0.6), inward(mid));
        for (let s = a + 1.5; s < b; s += 4.5) lamp(along(s, -0.6, 2.0), 2.2, 5, { leaf: 0.5 });
        if (!sea) {
          for (let s = a + 0.6; s < b - 0.3; s += 1.3) { const o = D + R.r(0.8, 2.2); put(s, pick(['bush', 'hedge', 'bushg'], s), o, gr(s, o), R.r(1.2, 1.5), 2.3); }
          for (let s = a + 3; s < b - 1; s += 7) up(s, along(s - 1, D + 0.4, gr(s, D + 0.4) + 0.1), along(s, D + 1.6, gr(s, D + 1.6) + 1.8), 8, 5.5);
        }
        take(a, b, D + 0.5);
        return;
      }

      if (rn.kind === LOW) {
        // Low cover before a corner board.
        prevPaved = false;
        const D = Math.min(room, 3.2), h = (s: number, o: number) => Math.max(0.1, gr(s, o) + 0.05) + 0.1 * Math.sin(clamp(o / D) * 3.1);
        modules('kerb', 2, 0.03, 0, a, b);
        soil(a, b, 0.28, D, h);
        for (let s = a + 0.3; s < b - 0.2; s += 0.55) for (let o = 0.6; o < D; o += 0.8) { const oo = o + R.r(-0.15, 0.2); put(s + R.r(-0.2, 0.2), pick(sc.low, s, o), oo, h(s, oo), R.r(1.0, 1.3), h(s, oo) + 0.7); }
        for (let s = a + 2; s < b - 1; s += 7) up(s, along(s, 0.45, h(s, 0.45)), along(s + 1, 2.2, h(s, 2.2) + 0.7), 6, 4);
        if (room > 4.5) for (let s = a + 0.6; s < b - 0.4; s += 1.3) { const o = 4.8 + R.r(0, 1.4); if (ahead[idxOf(s)] > 3) put(s, pick(sc.back, s), o, gr(s, o), R.r(1.1, 1.4), 2.6); }
        take(a, b, D + 1.5);
        return;
      }

      // ---- an open stretch
      const clearOf = (s: number, r: number, o1: number) => !trunks.some((q) => Math.abs(q.s - s) < r && q.o < o1);
      let grp: Group = L < 5 ? 'bed' : rn.g ?? sc.groups[turn++ % sc.groups.length];
      if (grp === 'roll' && (L < 6 || room < 3.8)) grp = 'clumps';
      if (grp === 'board' && ahead[idxOf(a + 4)] < 12) grp = 'sign';
      groups++;

      const paved = grp === 'roll';
      const rim: Rim = paved ? 'paving' : sc.rim, Rm = RIMS[rim], strip = paved ? 0 : sc.strip;
      const o1 = strip + Rm.o, D = Math.min(room, sc.depth), ph = R.r(0, 9);
      const open0 = prev?.kind !== OPEN || prevPaved, open1 = next?.kind !== OPEN;
      // A paved recess reaches `F` out from the kerb; planting continues behind it in a raised planter.
      const F = paved ? 2.0 : o1, fy = 0.08;
      const backRim: Rim | null = paved ? 'sealo' : null;
      const F2 = backRim ? F + RIMS[backRim].o : F, H0 = backRim ? RIMS[backRim].h : Rm.h;
      const h = (s: number, o: number) => {
        const x = clamp((o - F2) / Math.max(0.5, D - F2)), cr = paved ? 0.3 : sc.crown;
        const prof = Math.sin(Math.min(1, x * 1.3) * 1.5708) * (1 - (sea ? 0.8 : 0.6) * ss(0.7, 1, x)) * (0.8 + 0.2 * Math.sin(s * 0.7 + ph));
        const ease = 0.5 + 0.5 * ss(0, 7, ahead[idxOf(s)]);
        return H0 + 0.02 + cr * prof * ease * (sea ? 1 : Math.min(open0 ? ss(a - 1, a + 2, s) : 1, open1 ? ss(b + 1, b - 2, s) : 1));
      };
      const on = (s: number, o: number, dy = 0) => along(s, o, h(s, o) + dy);
      if (strip) modules('paving', 2, 0.03, 0, a, b, ['f_pave', 1], 1, strip + 0.05);
      edging(rim, a, b, 0.03 + strip);
      if (backRim) {
        floor(a, b, o1 - 0.02, F + 0.1, fy);
        edging(backRim, a, b, F);
        if (prev?.kind === OPEN && !prevPaved) endWall(sc.rim, a, 0.03 + sc.strip, Math.min(D, 3.2), 1);
      }
      soil(a, b, F2, D, h, sea ? 0.1 : 0.9);
      for (const [s, sg, open] of [[a, -1, open0], [b, 1, open1]] as [number, number, boolean][]) {
        if (!open && !backRim) continue;
        skirt(s, 0.05, D, Rm.h - 0.05, sg);
        if (backRim) endWall(backRim, s, F, D, sg);
        else endWall(rim, s, 0.03 + strip, sea ? D : Math.min(D, 3.2), sg);
      }
      prevPaved = paved;
      if (sea) {
        modules('kerb', 2, D - 0.05, Rm.h - 0.05, a, b);
        railing(D + 0.05, Rm.h + 0.12, a, b, 0.95);
      }
      take(a, b, D + 1.5);

      const busy: [number, number, number][] = [];
      const hold = (s: number, o: number, r: number) => busy.push([s, o, r]);
      let veil: ((s: number, o: number) => boolean) | null = null;
      const lit = (s: number, o: number, H: number, I = 8) => up(s, on(s - 1.0, Math.max(F2 + 0.15, o - 1.2)), on(s, o, H), I, 4 + H);
      const focal = (nm: string, s: number, o: number, k = 1, I = 8) => {
        for (const d of [0, 1.2, -1.2]) {
          const q = clamp(s + d, a + 0.8, b - 0.8);
          if (put(q, nm, o, h(q, o) - 0.03, k)) { hold(q, o, 0.55); if (I) lit(q, o, Math.min(M[nm].h * k, 3) * 0.8, I); return; }
        }
      };
      const back = Math.min(D - 0.6, F2 + (sea ? 1.5 : 2.8)), front = Math.min(D - 0.7, F2 + (sea ? 0.9 : 1.1)), tall = sc.tall[ri % sc.tall.length];

      switch (grp) {
        case 'bed':
          if (L > 2.5) lit(mid, front, 0.8, 6);
          break;
        case 'clumps':
          focal('burgundy', mid - 1.5, front + 0.2, 1.2, 9); focal('burgundy', mid - 0.6, front + 0.6, 1.0, 0);
          focal(sea ? 'crinumg' : tall, mid + 2, back, 1.05, sea ? 0 : 8);
          if (L > 9) focal('burgundy', b - 2, front + 0.5, 1.1, sea ? 6 : 0);
          break;
        case 'flowers':
          focal('ixora', mid, front + 0.2, 1.15, 9);
          for (const k of [-1.4, 1.4]) focal(k < 0 ? 'redfl' : 'shrubred', mid + k, front, 1.2, 0);
          if (!sea) focal(tall, mid + 2.5, back, 1.0, 7);
          break;
        case 'cycad':
          focal(hero, mid, Math.min(back, front + 0.7), sea ? 0.95 : 1.05, 10); focal('cycad', mid + 2.2, front + 0.3, 0.85, 0);
          focal('burgundy', mid - 2.3, front + 0.1, 1.1, 0);
          break;
        case 'roll': {
          // Rolled timber benches on the paved strip at the foot of the dome.
          const cnt = L > 11 ? 2 : 1;
          for (let k = 0; k < cnt; k++) { const s = a + ((k + 0.5) * L) / cnt; prop(s, 'rollbench', along(s, 0.75, fy), inward(s), 1.15); lamp(along(s - 1, -0.6, 1.8), 2.6, 5, { leaf: 0.4 }); }
          focal('burgundy', mid, F2 + 0.8, 1.1, 8); focal(hero, a + 2, Math.min(D - 0.6, F2 + 1.6), 1.0, 8);
          break;
        }
        case 'sign': case 'board': {
          // Stand clear of the group before it, so that it shows past them.
          let s = a + Math.min(prev?.kind === KEEP || prev?.kind === BAY ? 4.5 : 3.5, L * 0.4);
          for (const d of [0, 1.5, -1, 3]) if (clearOf(s + d, 1.6, 3.5)) { s += d; break; }
          const wide = grp === 'sign';
          const o = o1 + (sea ? 0.8 : wide ? 1.0 : 0.8), f = facing(s, 0.55);
          const y = Math.min(h(s, o), Rm.h + 0.12);
          const p = prop(s, wide ? 'name' + nameOf(s) : 'board2', along(s, o, y), f, sea ? 0.9 : 1.0);
          for (let d = -1; d <= 5; d++) hold(s - d, Math.max(o1, o - d * 0.3), wide ? 1.2 : 0.8);
          hold(s + 1, o - 0.4, wide ? 1.1 : 0.7);
          const w = wide ? 1.3 : 0.8;
          veil = (q, oo) => { const d = q - s; return d > -5 && d < 2.5 + w && oo < o + 0.6 + Math.max(0, d) * 0.7 + w * 0.5; };
          for (let d = -4; d <= 1.5; d += 0.5) { const q = clamp(s + d, a + 0.2, b - 0.2), oo = o1 + R.r(0.2, 0.45); put(q, pick(sc.low, q), oo, h(q, oo), 0.9, h(q, oo) + 0.4); }
          lamp(add(lift(p, 1.2), f, 1.0), 1.8, 3.5, { c: [1.05, 1.0, 0.95], leaf: 0.5 });
          if (b - s > 4) { focal(sea ? 'cycad' : hero, Math.min(b - 1.2, s + 4.5), back + (sea ? 0 : 0.4), 1.0, 9); focal('burgundy', Math.min(b - 1, s + 4.5), front, 1.1, 6); }
          break;
        }
      }

      // Fill the bed around the group.
      const free = (s: number, o: number) => o < D - 0.15 && !busy.some(([x, y, r]) => Math.hypot(x - s, y - o) < r);
      for (let s = a + 0.3; s < b - 0.2; s += 0.5) { const o = F2 + R.r(0.2, 0.45); if (free(s, o)) put(s, pick(sc.low, s), o, h(s, o), R.r(1.1, 1.4)); }
      for (let s = a + 0.5; s < b - 0.3; s += 0.8) for (let o = F2 + 0.85; o < D - 0.2; o += 0.9) {
        const q = s + R.r(-0.25, 0.25), oo = o + R.r(-0.2, 0.2);
        if (!free(q, oo)) continue;
        if (veil?.(q, oo)) { put(q, pick(sc.low, q, 1), oo, h(q, oo), 0.95, h(q, oo) + 0.5); continue; }
        const deep = oo > F2 + (sea ? 1.5 : 2.1);
        if (deep && !sea && R.next() < 0.25) continue;
        const nm = deep ? pick(sc.back, q, 3) : R.next() < 0.12 ? 'drift' : pick(sc.mid, q, 1);
        // On the seaward side the planting stays under the handrail.
        put(q, nm, oo, h(q, oo), R.r(1.0, 1.3) * (deep && !sea ? 1.15 : 1), sea ? Math.min(roof(q, oo), Rm.h + 1.1) : undefined);
      }
      // Planting carries on behind the bed on the dome side.
      if (!sea) for (let s = a + 0.8; s < b - 0.4; s += 1.8) { const o = D + R.r(0.6, 2.2); put(s, pick(['bush', 'hedge', 'bushg'], s), o, gr(s, o), R.r(1.3, 1.7), 2.4); }
      if (L > 6) for (let s = a + (sea ? 1.5 : 3); s < b - 1; s += sea ? 7 : 6) up(s, on(s, F2 + 0.15), along(s + 1, Math.min(D - 0.3, F2 + 2.0), h(s, F2 + 2.0) + 1.1), sea ? 6 : 7, 4.5);
      for (let s = a + 2; s < b; s += 6) lamp(along(s, -1.1, 1.8), 2.2, 5.5, { leaf: 0.15 });
      if (L > 3 && b - lastBoll > 8) { const s = paved ? a + 0.5 : b - 0.8; if (s - lastBoll > 6) { bollard(s, along(s, 0.3, fy)); lastBoll = s; } }
    }
  }

  // ---- clear what stood here
  const box = new THREE.Box3();
  for (let s = s0; s < LAP + 260; s += 20) { const p = t.pointAt(0, W(s)); box.expandByPoint(new THREE.Vector3(p.x, p.y, p.z)); }
  box.expandByScalar(25);
  let hint = 0;
  // A coarse grid of the cells near the covered edge spares most lookups.
  const grid = new Set<number>(), gk = (x: number, z: number) => Math.floor(x / 8) * 8192 + Math.floor(z / 8);
  for (const k of cover.keys()) {
    if ((k >> 1) % 4) continue;
    const side = k & 1 ? 1 : -1, f = t.frameAt(0, k >> 1), p = t.pointAt(0, k >> 1, side * ((side > 0 ? f.L : f.R) + 3));
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) grid.add(gk(p.x + i * 8, p.z + j * 8));
  }
  const under = (x: number, y: number, z: number) => {
    if (!grid.has(gk(x, z))) return null;
    const l = find(0, x, y, z, hint); hint = l.s;
    if (l.outside > 9) return null;
    const c = cover.get(key(l.s, l.offset));
    if (!c) return null;
    const o = l.outside > 0 ? l.outside : Math.abs(l.offset) - l.halfWidth;
    return o > -0.3 && o < c.d ? { o, h: y - l.y, sea: c.sea } : null;
  };
  const cut = async (m: THREE.Object3D | undefined, hit: (x: number, y: number, z: number, v: number, g: THREE.BufferGeometry) => boolean) => {
    const g = (m as THREE.Mesh | undefined)?.geometry; if (!g) return;
    const r = await pace.cut(g, { layers: [], box, hit }); if (r) undo.push(r.undo);
  };
  const hideGlows = (m: THREE.Object3D | undefined, hit: (x: number, y: number, z: number) => boolean) => {
    const A = (m as THREE.Mesh | undefined)?.geometry?.attributes.aG as THREE.BufferAttribute | undefined; if (!A) return;
    const kept: [number, number][] = [];
    for (let i = 0; i < A.count; i++) if (hit(A.getX(i), A.getY(i), A.getZ(i))) { kept.push([i, A.getW(i)]); A.setW(i, 0); }
    if (!kept.length) return;
    A.needsUpdate = true;
    undo.push(() => { for (const [i, w] of kept) A.setW(i, w); A.needsUpdate = true; });
  };
  for (const m of garden?.children ?? []) {
    if (m.name === 'it-garden-edge') await cut(m, (x, y, z) => !!under(x, y, z));
    else if (m.name === 'it-garden-glow') hideGlows(m, (x, y, z) => !!under(x, y, z));
  }
  for (const m of pieces?.children ?? []) {
    if (m.name === 'supertree-solid') await cut(m, (x, y, z, v, g) => {
      const k = g.attributes.aFit?.getX(v); if (k === 12 || k === 11 || k === 6) return false;
      const u = under(x, y, z); return !!u && !u.sea && u.h < 3 && u.h > -2.5 && u.o < 6;
    });
    else if (m.name === 'supertree-cards') await cut(m, (x, y, z, v, g) => { if (g.attributes.aFit?.getX(v) !== 4) return false; const u = under(x, y, z); return !!u && u.h < 1.5; });
  }
  const onLow = (x: number, y: number, z: number) => swapped.some((p) => Math.abs(p[0] - x) < 0.6 && Math.abs(p[2] - z) < 0.6 && y < p[1] + 0.6 && y > p[1] - 3);
  await cut(host.root.getObjectByName('garden-a-fittings'), onLow);
  hideGlows(host.root.getObjectByName('garden-a-glow'), onLow);
  if (pace.due()) await pace.rest();
  if (ts.cut) {
    // The kit's glass barrier on the start straight gives way.
    const sb = new THREE.Box3(); for (let s = 1590; s <= LAP + 25; s += 8) sb.expandByPoint(new THREE.Vector3(...station(s, 1).o)); sb.expandByScalar(5);
    const hit = (lo: number) => (x: number, y: number, z: number, _v: number, g: THREE.BufferGeometry) => {
      if (g.attributes.aFit) return false;
      const l = find(0, x, y, z, hint); hint = l.s;
      return l.offset > 0 && (l.s > 1595 || l.s < 21) && l.outside < 1 && l.offset > l.halfWidth - 0.4 && y - l.y > lo && y - l.y < 1.8;
    };
    undo.push(ts.cut({ layers: ['fence', 'detail', 'fx'], box: sb, hit: hit(0) }));
    undo.push(ts.cut({ layers: ['solid'], box: sb, hit: hit(0.08) }));
  }
  return { planted, groups };
}
