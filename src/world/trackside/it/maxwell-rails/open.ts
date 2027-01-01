// Open boundary along Banda Street and Maxwell Road. The low black and white kerb stays, and spaced chevron
// bollards or one slim rail take the place of the barred railing, so the planted verges read as in the photos.
// Spectators close to the kerb keep the rail unless a hedge laid here stands between.
// Everything is drawn into the Maxwell streetscape's own meshes and shares its material.
import * as THREE from 'three';
import type { Behind } from '../../../roads/iterate/maxwell-fit/edge';
import type { Host } from '../../../roads/iterate/maxwell-fit/host';
import { marker } from '../../../roads/iterate/maxwell-fit/models';
import { Frame, Geo, paint, surf, type Surf, type V } from '../../../roads/iterate/maxwell-photo/geo';
import { drift, type Station } from '../../../roads/iterate/maxwell-photo/plants';
import { LOOKS, opens, stood, type Look } from './flag';
import { openSweep } from './sweep';

/** Metres between bollards along beds and along open pavement. */
const GAP = 6, WALK_GAP = 3.5;
/** Where bollards and the rail stand behind the edge line. */
const X = 0.36, RAIL_X = 0.3;
/** Height of the slim rail above the road. */
const TOP = 0.8;
/** Stretches shorter than this join their neighbour. */
const SHORT = 8;
/** Spectators nearer the edge than this keep a rail before them when several stand together. */
const CROWD = 3.2;

const own = (hex: number, glow: number): Surf => ({ ...paint(hex, 0.5, 0, glow), leaf: 0.25 });
const BODY = paint(0x9a9ea0, 0.45, 0.3, 0.06), CHEV = surf('chev', { rough: 0.4, glow: 0.2 });
const STEEL = paint(0x3c6450, 0.45, 0.1, 0.15), MARK = own(0xc8a040, 0.2);

type Draw = (g: Geo, far: boolean) => void;
export type Both = (s: number, f: Frame | null, draw: Draw) => void;

/** One stretch of edge that carried the barred railing. */
export interface EdgeLine {
  side: number; d0: number; d1: number;
  at(d: number): Station;
  /** Level of the ground behind the kerb, above the line. */
  ground(d: number): number;
  bed(d: number): boolean;
  /** A hedge laid here holds back the spectators behind it. */
  hedged?(d: number): boolean;
  /** Spectators of another layer stand right behind. */
  watched?: boolean;
  /** The barred railing between two distances. */
  barred(a: number, b: number): Draw;
}

interface Site extends Host {
  /** Furniture standing near the edge. */
  taken: [number, number, number][];
  behind(p: V, out: V, s: number, side: number): Behind | null;
}

/** Splits [a, b] where `kind` changes. Short stretches join a neighbour. */
export function stretches<K>(a: number, b: number, kind: (d: number) => K): [number, number, K][] {
  const out: [number, number, K][] = [];
  for (let d = a; d < b - 0.01;) {
    const k = kind(d + 0.25); let e = d + 0.5;
    while (e < b && kind(e + 0.25) === k) e += 0.5;
    e = Math.min(b, e);
    const prev = out[out.length - 1];
    if (prev && (e - d < SHORT || prev[2] === k)) prev[1] = e;
    else if (prev && out.length === 1 && prev[1] - prev[0] < SHORT) { prev[1] = e; prev[2] = k; }
    else out.push([d, e, k]);
    d = e;
  }
  return out;
}

/** Grey bollard with a chevron band. */
function post(g: Geo, p: V, out: V, far: boolean) {
  const f = g.f, seg = far ? 6 : 10, r = far ? 0.11 : 0.1;
  g.f = new Frame(p, [out[2], 0, -out[0]], out);
  g.use(BODY).lathe(0, 0, far ? [[r, -0.15, 0.6], [r, 0.62]] : [[0.125, -0.15, 0.5], [0.125, 0.04, 0.8], [r, 0.07, 0.8], [r, 0.62]], seg);
  g.use(CHEV).lathe(0, 0, [[r + 0.002, 0.62], [r + 0.002, 0.9]], seg, [1, 1]);
  g.use(BODY).lathe(0, 0, far ? [[r, 0.9], [0, 1.0]] : [[r, 0.9], [r, 0.96], [r * 0.8, 1.0], [0, 1.02]], seg);
  g.f = f;
}

/** One low rail on posts. */
function rail(g: Geo, l: EdgeLine, a: number, b: number, far: boolean) {
  const n = Math.max(1, Math.round((b - a) / 2.4)), P = (b - a) / n, seg = far ? 3 : 5, r = far ? 0.05 : 0.04;
  g.use(STEEL).tube(Array.from({ length: n + 1 }, (_, i) => l.at(a + i * P).at(RAIL_X, TOP)), r, seg);
  for (let i = 0; i <= n; i++) {
    const q = l.at(a + i * P);
    g.use(STEEL).tube([q.at(RAIL_X, 0), q.at(RAIL_X, TOP + 0.04)], r + 0.01, seg, 0.95, !far);
    if (!far && i % 2 === 0) g.use(MARK).tube([q.at(RAIL_X, TOP - 0.18), q.at(RAIL_X, TOP - 0.1)], r + 0.017, 6);
  }
}

/** Splits a long run so that each piece lands in its own cell. */
function pieces(a: number, b: number, each: (p: number, q: number) => void) {
  const n = Math.max(1, Math.ceil((b - a) / 30));
  for (let k = 0; k < n; k++) each(a + ((b - a) * k) / n, a + ((b - a) * (k + 1)) / n);
}

type Cells = Map<number, { near: Geo; far: Geo }>;
type Part = { g: Geo; i0: number; i1: number; v0: number; v1: number };

/**
 * Collects the boundary of the Maxwell streetscape. `bind` takes over once the meshes are built.
 * In `dev` mode it exposes `__maxwellRails.set(on)`.
 */
export function maxwellBoundary(site: Site, mode: Look | 'dev') {
  const lines: EdgeLine[] = [], marks: { s: number; foot: V; warm: boolean }[] = [];
  const sOf = (l: EdgeLine, d: number) => { const p = l.at(d).at(0, 0); return site.locate(p[0], p[2])?.s ?? 1100; };

  const free = (p: V, s: number, side: number) => !site.blocked(p[0], p[2], 0.15) && site.offBranch(p[0], p[2]) > 0.1
    && !site.taken.some(([x, z, r]) => Math.hypot(x - p[0], z - p[2]) < r + 0.2)
    && !site.fans.some((f) => f.side === side && Math.abs(f.s - s) < 0.6 && f.o < 1);

  let count = 0, sweep: ReturnType<typeof openSweep> | null = null;
  const lay = (look: Look, both: Both) => {
    count = 0;
    sweep?.draw(both);
    for (const l of [...lines, ...(sweep?.lines ?? [])]) {
      const kind = (d: number) => {
        const s = sOf(l, d);
        if (!opens(s, l.side)) return 'keep';
        if (look === 'rail' || l.watched || (!l.hedged?.(d) && site.fans.filter((f) => f.side === l.side && f.o < CROWD && Math.abs(f.s - s) < 5).length >= 3)) return 'rail';
        return l.bed(d) ? 'bed' : 'walk';
      };
      for (const [a, b, k] of stretches(l.d0, l.d1, kind)) {
        if (k === 'keep') pieces(a, b, (p, q) => both(sOf(l, p + 0.5), null, l.barred(p, q)));
        else if (k === 'rail') pieces(a, b, (p, q) => both(sOf(l, p + 0.5), null, (g, far) => rail(g, l, p, q, far)));
        else {
          const n = Math.max(1, Math.round((b - a) / (k === 'bed' ? GAP : WALK_GAP)));
          for (let i = 0; i < n; i++) {
            const c = a + ((i + 0.5) * (b - a)) / n;
            if (stood(sOf(l, c), l.side)) continue;
            for (const off of [0, 0.8, -0.8, 1.5, -1.5]) {
              const d = Math.min(b - 0.2, Math.max(a + 0.2, c + off)), q = l.at(d), p = q.at(X, l.ground(d)), s = sOf(l, d);
              if (!free(p, s, l.side)) continue;
              both(s, null, (g, far) => post(g, p, q.out, far));
              count++;
              break;
            }
          }
        }
      }
    }
    for (const m of marks) {
      const side = site.locate(m.foot[0], m.foot[2])?.side ?? 1;
      if (!opens(m.s, side)) both(m.s, null, (g, far) => marker(g, [m.foot[0], m.foot[1] + 1.08, m.foot[2]], m.warm, far));
    }
  };
  const barred = (both: Both) => {
    for (const l of lines) pieces(l.d0, l.d1, (p, q) => both(sOf(l, p + 0.5), null, l.barred(p, q)));
    for (const m of marks) both(m.s, null, (g, far) => marker(g, [m.foot[0], m.foot[1] + 1.08, m.foot[2]], m.warm, far));
  };

  const parts: Part[] = [];
  /** Draws the boundary into the cells. Called once every stretch is known. */
  const draw = (cell: (s: number) => { near: Geo; far: Geo }) => {
    sweep = openSweep(site, site.behind);
    if (mode !== 'dev') { sweep.set(true); lay(mode, site.both); return; }
    barred((s, _f, d) => {
      const c = cell(s);
      for (const [g, far] of [[c.near, false], [c.far, true]] as const) {
        const i0 = g.idx.length, v0 = g.n; d(g, far); parts.push({ g, i0, i1: g.idx.length, v0, v1: g.n });
      }
    });
  };

  const bind = (cells: Cells, meshes: Map<number, { near: THREE.Mesh; far: THREE.Mesh }>, key: (s: number) => number) => {
    if (mode !== 'dev') return () => sweep?.drop();
    const made = new Map<Look, Map<THREE.Mesh, THREE.BufferGeometry>>();
    const before = new Map<THREE.Mesh, THREE.BufferGeometry>();
    for (const m of meshes.values()) { before.set(m.near, m.near.geometry); before.set(m.far, m.far.geometry); }
    const build = (look: Look) => {
      const extra: Cells = new Map();
      lay(look, (s, _f, d) => {
        let k = key(s);
        if (!meshes.has(k)) k = [...meshes.keys()].reduce((a, b) => (Math.abs(b - k) < Math.abs(a - k) ? b : a));
        let c = extra.get(k); if (!c) { extra.set(k, (c = { near: new Geo(), far: new Geo() })); c.near.drift = c.far.drift = drift; }
        d(c.near, false); d(c.far, true);
      });
      const out = new Map<THREE.Mesh, THREE.BufferGeometry>();
      for (const [k, m] of meshes) for (const lod of ['near', 'far'] as const) {
        const g = cells.get(k)![lod], add = extra.get(k)?.[lod], mine = parts.filter((p) => p.g === g);
        if (!add && !mine.length) continue;
        out.set(m[lod], swapped(g, mine, add));
      }
      made.set(look, out);
      return out;
    };
    const show = (look: Look | null) => {
      const g = look ? made.get(look) ?? build(look) : null;
      sweep?.set(!!look);
      for (const [m, b] of before) m.geometry = g?.get(m) ?? b;
    };
    const set = (on: boolean) => show(on ? LOOKS[0] : null);
    set(true);
    const w = window as unknown as Record<string, unknown>;
    w.__maxwellRails = { set, show, stats: { lines: lines.length, marks: marks.length, posts: count, sweep: sweep?.lines.length, boards: sweep?.boards, crowd: sweep?.crowd } };
    return () => { delete w.__maxwellRails; sweep?.drop(); for (const g of made.values()) for (const x of g.values()) x.dispose(); };
  };

  return {
    line: (l: EdgeLine) => { lines.push(l); },
    mark: (s: number, foot: V, warm: boolean) => { marks.push({ s, foot, warm }); },
    draw, bind,
  };
}

/** The geometry of `g` with `cut` left out and `add` appended. */
function swapped(g: Geo, cut: Part[], add?: Geo) {
  const o = new Geo(), map = new Int32Array(g.n);
  let v = 0, i = 0;
  const keep = (v1: number, i1: number) => {
    const shift = o.n - v;
    for (let k = v; k < v1; k++) map[k] = k + shift;
    for (let k = v * 3; k < v1 * 3; k++) { o.pos.push(g.pos[k]!); o.nrm.push(g.nrm[k]!); o.uv.push(g.uv[k]!); }
    for (let k = v * 4; k < v1 * 4; k++) { o.col.push(g.col[k]!); o.mat.push(g.mat[k]!); }
    for (let k = i; k < i1; k++) o.idx.push(map[g.idx[k]!]!);
  };
  for (const p of cut) { keep(p.v0, p.i0); v = p.v1; i = p.i1; }
  keep(g.n, g.idx.length);
  if (add) {
    const base = o.n;
    for (const k of ['pos', 'nrm', 'uv', 'col', 'mat'] as const) for (const x of add[k]) o[k].push(x);
    for (const x of add.idx) o.idx.push(base + x);
  }
  return o.build();
}
