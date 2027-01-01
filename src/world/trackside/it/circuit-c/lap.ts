// More of marina-night, engineered from a survey of the route and of whatever stands beside it.
import * as THREE from 'three';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import type { Track } from '../../../../sim/track';
import { registry, type ResolvedPlant } from '../../../vegetation/core/api';
import { cutTriangles } from '../../cut';
import type { Trackside, TracksideCut } from '../../types';
import { Flood } from './flood';
import { Rng, type Mesh, type Pic } from './mesh';
import { VARIANTS } from './plan';
import { Course, Found, Strip, banks, eachTri, impacts, reader, type Hit, type Lamp, type Mat } from './survey';
import { BOARDS, Works, anyBoard, arrow, marker, type Cue, type Kind, type Unit } from './works';

export interface Style {
  /** Share of wall units that carry a board. */
  cover: number;
  /** Units in one sponsor run. */
  run: [number, number];
  /** Impact energy above which absorbing blocks go in. */
  impact: number;
  pale: boolean;
  /** Painted blocks between runs. */
  paint: number;
  /** Share of impact runs faced with boards. */
  wrap: number;
}
export const STYLES: Record<string, Style> = {
  lap: { cover: 0.8, run: [4, 6], impact: 6, pale: false, paint: 0.3, wrap: 0.5 },
  open: { cover: 0.5, run: [3, 4], impact: 9, pale: true, paint: 0.25, wrap: 0 },
};

interface Zone {
  id: string; s0: number; s1: number;
  /** Root of the authored stretch that owns this span. */
  host?: string;
  rig?: boolean;
  gain: number;
}

// Authored stretches of the lap. circuit-b dresses s 0–780, 3540–3934 and 4350–4555; the causeway keeps its own edges.
const ZONES: Zone[] = [
  { id: 'espbridge', s0: 781, s1: 1037, host: 'lookdev-trial-fixtures', rig: true, gain: 1.5 },
  { id: 'bayfront', s0: 2690, s1: 3184, host: 'lookdev-trial-fixtures2', rig: true, gain: 1.4 },
  { id: 'flyer', s0: 3934, s1: 4350, host: 'lookdev-stretch-flyer', rig: true, gain: 1.6 },
];

/** Boards that sit well together: each run picks from one family. */
const FAMILIES = [[11, 7, 8, 16], [13, 11, 17, 7], [12, 16, 10, 4], [7, 11, 14, 16], [8, 13, 11, 7], [16, 11, 4, 10]];

export interface LapLive { set(v: string | null): void; update(): void; dispose(): void; stats: Record<string, unknown> }

export function buildLap(ctx: WorldContext, race: RaceSession, t: Track, ts: Trackside, root: THREE.Group, solid: THREE.Material, veil: THREE.Material): LapLive {
  const D = t.data, LEN = D.paths[0]!.length;
  const stats: Record<string, unknown> = {};
  let energy: Strip | null = null;
  let undo: (() => void)[] = [];
  let parts: { near: THREE.Mesh; far: THREE.Mesh; veil: THREE.Mesh | null; box: THREE.Box3 }[] = [];
  let style: Style | null = null, name = '';
  const waiting = new Map<string, { z: Zone; since: number }>();
  const courses = new Map<string, Course>();
  const corners = D.corners.filter((c) => c.path === 0 && c.turnDeg > 35).sort((a, b) => a.s0 - b.s0);
  // Rails that reach into a hand-laid stretch already have its divider.
  const rails = D.rails.filter((r) => r.path === 0 && !VARIANTS.street!.some((st) => r.s1 >= st.s0 && r.s0 <= st.s1));
  const rides = D.wallRides.filter((w) => w.path === 0);
  const branches = D.paths.filter((p) => p.branch && p.branch.parent === 0).map((p) => p.branch!);
  const now = ctx.params.manual;

  const clear = () => {
    waiting.clear();
    for (const f of undo.splice(0).reverse()) f();
    for (const p of parts) for (const o of [p.near, p.far, p.veil]) if (o) { o.geometry.dispose(); o.removeFromParent(); }
    parts = [];
  };

  const install = (z: Zone, st: Style) => {
    const t0 = performance.now();
    let C = courses.get(z.id); if (!C) courses.set(z.id, (C = new Course(t, z.s0, z.s1)));
    const K = C;
    const host = z.host ? race.root.children.find((o) => o.name === z.host) : undefined;
    const F = new Found(LEN);
    const reach = 0.95;
    const solids: THREE.Mesh[] = [], fences: THREE.Mesh[] = [];
    host?.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.geometry?.attributes.dSurf) return;
      if (/fence/.test(m.name)) fences.push(m);
      else if (!/road|fade|carpark|leaves|shade/.test(m.name)) solids.push(m);
    });
    const kitMeshes = (l: string) => ((ts.layers[l] ?? []) as THREE.Mesh[]).filter((m) => m.isMesh && m.matrixAutoUpdate === false && !m.name.includes('hero-near'));

    // ---- which metres get a wall
    const on = new Strip(LEN);
    const walled = (s: number, side: number) => {
      const q = t.sampleAt(0, s);
      if (!q.solid || q.mode !== 'road' || !(side > 0 ? q.wallL && !q.rideL : q.wallR && !q.rideR)) return false;
      if (rides.some((w) => w.side === side && s > w.s0 - 6 && s < w.s1 + 3)) return false;
      // The gore where a shortcut leaves keeps its crash cushion.
      return !branches.some((b) => b.kind !== 'skill' && b.side === side && s > b.splitS - 2 && s < b.splitS + 70);
    };
    const runs: { side: number; a: number; b: number }[] = [];
    for (const side of [1, -1]) {
      let a = -1;
      for (let s = Math.ceil(z.s0); s <= z.s1 + 1; s++) {
        const w = s <= z.s1 && walled(s, side);
        if (w && a < 0) a = s;
        if (!w && a >= 0) { const b = Math.min(z.s1, s - 1); if (b - a > 4) { runs.push({ side, a, b }); for (let k = a; k <= b; k++) on.set(k, side, 1); } a = -1; }
      }
    }
    const mine = (h: Hit) => on.get(h.s, h.side) > 0;

    // ---- survey
    const lamps: Lamp[] = [];
    const scan = (m: THREE.Mesh, rig: boolean, own: boolean) => {
      const g = m.geometry, R = reader(g, rig), N = g.attributes.normal!;
      eachTri(g, K.box, (x, y, zz, a, b, c, P) => {
        const h = K.loc(x, y, zz, 15); if (!h || h.e > 7 || h.h < -1 || h.h > 16) return;
        const mat = R.mat(a);
        if (mat === 'glow') { if (own && h.h > 3.2 && R.glow(a) > 1.5 && !R.red(a)) lamps.push({ p: [x, y, zz], s: h.s, k: 1 }); return; }
        if (h.s < z.s0 || h.s > z.s1) return;
        const lo = Math.min(P.getY(a), P.getY(b), P.getY(c)) - (y - h.h), hi = Math.max(P.getY(a), P.getY(b), P.getY(c)) - (y - h.h);
        if (h.e > 0.55 && h.e < 2.4 && hi > 4.9 && lo < 6.5 && mat !== 'pic') F.mast.max(h.s, h.side, 1);
        if (mat === 'keep') return;
        if (h.e > -0.8 && h.e < 2 && h.h < 1.4 && h.h > 0.2) { F.deep.max(h.s, h.side, h.e); }
        if (host && h.h > 1.15 && h.h < 2.5 && h.e > -1.6 && h.e < 2.4 && (mat === 'pic' || (mat === 'paint' && R.red(a))) && !(h.e > 0.5 && F.mast.peak(h.s, h.side, 1) > 0)) {
          const d = K.dir(h.s, h.side);
          if (Math.abs(N.getX(a) * d[0] + N.getZ(a) * d[2]) < 0.93) F.cue(h.s, h.side);
        }
      });
    };
    for (const m of solids) scan(m, !!z.rig, true);
    if (!host) {
      for (const m of [...kitMeshes('solid'), ...kitMeshes('detail')]) scan(m, false, false);
      for (const m of kitMeshes('fx')) {
        const g = m.geometry, M = g.attributes.aMat!, P = g.attributes.position!, I = g.index!.array;
        for (let i = 0; i < I.length; i += 6) {
          const v = I[i]!; if (I[i + 1] === v || M.getX(v) !== 2) continue;
          const x = P.getX(v), y = P.getY(v), zz = P.getZ(v), h = K.loc(x, y, zz, 15);
          if (h && h.h > 3.5 && h.h < 16) lamps.push({ p: [x, y, zz], s: h.s, k: 1 });
        }
      }
    }
    // Rigs that expose their fixtures give exact aims.
    const rigTex = (solids[0]?.material as THREE.ShaderMaterial | undefined)?.uniforms?.fLights?.value as THREE.DataTexture | undefined;
    let L: Lamp[] = banks(lamps);
    if (rigTex?.image?.data) {
      const A = rigTex.image.data as Float32Array, got: Lamp[] = [];
      for (let i = 0; i + 15 < A.length; i += 16) {
        if (A[i + 14]! < 0.5) continue;
        const h = K.loc(A[i]!, A[i + 1]!, A[i + 2]!, 20); if (!h) continue;
        got.push({ p: [A[i]!, A[i + 1]!, A[i + 2]!], s: h.s, k: A[i + 5]!, range: A[i + 3]!, dir: [A[i + 8]!, A[i + 9]!, A[i + 10]!], cone: A[i + 11]!, inner: A[i + 12]! });
      }
      if (got.length) L = got;
    } else for (const l of L) l.k = 1;

    // Headroom under anything crossing the road.
    const deckAt = ts.site?.deckAt;
    if (deckAt) for (let s = z.s0; s <= z.s1; s += 2) for (const side of [1, -1]) {
      const p = K.out(s, side, 0.3);
      for (const up of [4, 7]) { const y = deckAt(p[0], p[2], p[1] + up); if (y !== null && y > p[1] + 2.5) { F.roof.min(s, side, y - p[1] - 1.6); break; } }
    }

    // ---- cues
    const cues: Cue[] = [];
    const ok = (s: number, side: number) => s > z.s0 + 2 && s < z.s1 - 2 && on.get(s - 2, side) > 0 && on.get(s + 2, side) > 0;
    const near = (s: number, side: number, r: number) => cues.some((c) => c.side === side && Math.abs(c.s - s) < r + c.w / 2);
    F.cues = F.cues.filter((c) => c.n > 1 && (corners.some((k) => -k.dir === c.side && c.s > k.s0 - 70 && c.s < k.s1 + 12) || F.mast.peak(c.s, c.side, 2) === 0));
    corners.forEach((c, ci) => {
      if (c.s1 < z.s0 - 10 || c.s0 - 70 > z.s1) return;
      const side = -c.dir, n = Math.max(3, Math.min(8, Math.round(c.length / 9)));
      // Chevrons stay where the host hung them, so no bend loses a cue.
      const had = F.cues.filter((q) => q.side === side && q.s > c.s0 - 4 && q.s < c.s1 + 2).map((q) => q.s).sort((a, b) => a - b);
      const spots = had.length >= 2 ? had : Array.from({ length: n }, (_, j) => c.s0 + c.length * (0.1 + (0.84 * j) / (n - 1)));
      for (const s of spots) if (ok(s, side) && !near(s, side, 4)) cues.push({ s, side, pic: arrow(c.dir, st.pale), w: 4, h: 1, turn: 0.25 });
      const prev = ci ? corners[ci - 1]!.s1 : -1e9;
      for (let i = 0; i < 3; i++) { const s = c.s0 - 50 + i * 16; if (s > prev + 10 && ok(s, side) && !K.onHop(s, 3)) cues.push({ s, side, pic: marker(i), w: 1.15, h: 1.15, turn: 0.6 }); }
    });
    // Keep every cue the host had that the corners above do not explain.
    const kitCues: { s: number; side: number; x: number; z: number; r: number; take: boolean }[] = [];
    const explain = (s: number, side: number) => near(s, side, 20) || corners.some((c) => -c.dir === side && s > c.s0 - 60 && s < c.s1 + 12);
    const adopt = (s: number, side: number, dist = false) => {
      if (explain(s, side)) return true;
      if (!ok(s, side)) return false;
      const c = corners.find((q) => q.s1 > s - 10 && q.s0 < s + 180);
      if (!c || s > c.s1 + 1) return false;
      const to = c.s0 - s;
      cues.push(dist || to > 15 ? { s, side, pic: marker(to > 120 ? 0 : to > 70 ? 1 : 2), w: 1.15, h: 1.15, turn: 0.6 } : { s, side, pic: arrow(c.dir, st.pale), w: 3.6, h: 0.9, turn: 0.3 });
      return true;
    };
    for (const c of F.cues) adopt(c.s, c.side);
    if (!host) {
      for (const f of ts.footprints ?? []) {
        // Chevron and braking boards of the kit; smaller marks are hazard warnings and stay.
        if (f.kind !== 'sign' || f.r < 0.7) continue;
        const h = K.loc(f.x, K.p(z.s0, 0)[1], f.z); if (!h || h.e < -0.5 || h.e > 4) continue;
        const s = h.s, side = h.side;
        if (branches.some((b) => b.side === side && s > b.splitS - 30 && s < b.splitS + 80)) continue;
        if (kitCues.some((q) => Math.hypot(q.x - f.x, q.z - f.z) < 1)) continue;
        kitCues.push({ s, side, x: f.x, z: f.z, r: f.r > 1 ? 2.9 : 1.6, take: adopt(s, side, f.r < 1) });
      }
    }
    const atCue = (x: number, zz: number) => kitCues.some((q) => q.take && Math.abs(q.x - x) < q.r && Math.abs(q.z - zz) < q.r && Math.hypot(q.x - x, q.z - zz) < q.r);

    // ---- clear the old edge
    let gone = 0;
    const taken = (_g: THREE.BufferGeometry, g: number[]) => { gone += g.length / 3; };
    const myRails = rails.filter((r) => r.s1 > z.s0 && r.s0 < z.s1);
    const onRail = (h: Hit) => h.h > -0.05 && h.h < 0.9 && myRails.some((r) => h.s > r.s0 - 1 && h.s < r.s1 + 1 && Math.abs(h.d - r.offset) < 0.7);
    const railPad = myRails.reduce((m, r) => Math.max(m, z.s0 - r.s0 + 2, r.s1 - z.s1 + 2), 0);
    const mast = (h: Hit) => F.mast.peak(h.s, h.side, 1) > 0;
    const edgeHit = (h: Hit, mat: Mat, lim: number) => {
      if (mat === 'keep' || !mine(h) || h.h < -0.45 || h.h > 4.7 || h.e < -1.7) return false;
      if (h.e > lim) return false;
      if (h.e < -0.5 && h.h < 1.0) return false;
      if (h.e > 0.5 && mast(h)) return false;
      return true;
    };
    const hostCue = (h: Hit) => h.h > 0.95 && h.h < 3.3 && h.e > -1.8 && h.e < 2.6 && F.cues.some((c) => c.side === h.side && c.n > 1 && Math.abs(c.s - h.s) < 2.2) && explain(h.s, h.side);
    for (const m of solids) {
      const R = reader(m.geometry, !!z.rig);
      const r = cutTriangles(m.geometry, { layers: [], box: K.box, hit: (x, y, zz, v) => {
        const h = K.loc(x, y, zz, Math.max(1, railPad)); if (!h) return false;
        if (onRail(h)) return true;
        if (h.s < z.s0 - 1 || h.s > z.s1 + 1) return false;
        const mat = R.mat(v);
        if (mat === 'keep') return false;
        if (hostCue(h) && !(mat === 'metal' && h.e > 0.6 && mast(h))) return true;
        return edgeHit(h, mat, reach);
      } });
      if (r) { gone += r.gone.length / 3; undo.push(r.undo); }
    }
    for (const m of fences) {
      const r = cutTriangles(m.geometry, { layers: [], box: K.box, hit: (x, y, zz) => { const h = K.loc(x, y, zz, 2); return !!h && h.e > -1.5 && h.e < 2 && (mine(h) || on.peak(h.s, h.side, 3) > 0); } });
      if (r) { gone += r.gone.length / 3; undo.push(r.undo); }
    }
    const readers = new WeakMap<THREE.BufferGeometry, ReturnType<typeof reader>>();
    const rd = (g: THREE.BufferGeometry) => { let r = readers.get(g); if (!r) readers.set(g, (r = reader(g, false))); return r; };
    const deepAt = (h: Hit) => Math.min(1.9, Math.max(1.0, F.deep.peak(h.s, h.side, 2) + 0.25));
    const cuts: TracksideCut[] = [
      { layers: ['solid', 'detail'], box: K.box, taken, hit: (x, y, zz, v, g) => {
        const h = K.loc(x, y, zz, railPad); if (!h) return false;
        if (onRail(h)) return true;
        if (h.s < z.s0 || h.s > z.s1) return false;
        if (h.e < -1.7 || h.e > 5 || h.h < -0.45 || h.h > 4.7) return false;
        const mat = rd(g).mat(v);
        if (mat === 'keep') return false;
        if (kitCues.length && atCue(x, zz)) return true;
        if (!mine(h)) return false;
        if (h.e > 1.0 && h.e > deepAt(h)) return false;
        return edgeHit(h, mat, 2);
      } },
      { layers: ['feature'], box: K.box, taken, hit: (x, y, zz) => { const h = K.loc(x, y, zz, railPad); return !!h && onRail(h); } },
      { layers: ['fence'], box: K.box, taken, hit: (x, y, zz) => { const h = K.loc(x, y, zz, 1); return !!h && h.e > -1.2 && h.e < 2.4 && h.h > -0.3 && h.h < 4.8 && on.peak(h.s, h.side, 3) > 0; } },
      { layers: ['sign'], box: K.box, taken, hit: (x, y, zz, v, g) => {
        const h = K.loc(x, y, zz); if (!h || h.e < -1 || h.e > 5 || h.h < -0.5 || h.h > 4.6) return false;
        if (atCue(x, zz)) return true;
        if (h.e > 2 || !mine(h)) return false;
        const retro = g.attributes.aMat?.getY(v) ?? 0;
        return retro < 0.5 || explain(h.s, h.side);
      } },
    ];
    for (const c of cuts) undo.push(ts.cut!(c));

    // Shrubs standing in the line of the new wall.
    if (host) for (const list of [...registry.plants]) {
      const keep = list.filter((p: ResolvedPlant) => { const h = K.loc(p.x, p.y, p.z); return !(h && h.e > -1 && h.e < 0.9 && h.h > -1 && h.h < 2 && mine(h)); });
      if (keep.length === list.length) continue;
      const all = list.slice(); list.length = 0; list.push(...keep); registry.version++;
      undo.push(() => { list.length = 0; list.push(...all); registry.version++; });
    }

    // ---- light
    const W = new Works(K, new Flood(K, L, z.gain), Math.round(z.s0));

    // ---- layout
    energy ??= impacts(t);
    const E = energy, rng = new Rng(Math.round(z.s0) * 3 + 11);
    const fam = FAMILIES[Math.floor(z.s0 / 300) % FAMILIES.length]!;
    const count: Record<string, number> = {};
    const line = new Strip(LEN);
    let peak = 0;
    const hung: { a: number; b: number; side: number; k: number }[] = [];
    for (const run of runs) {
      const { side, a, b } = run;
      // Split into units: 4 m on straights, 2 m where the edge curves.
      const cutsAt = [a];
      for (let s = a; s < b - 0.01;) {
        const k = Math.max(Math.abs(t.sampleAt(0, s).curvature), Math.abs(t.sampleAt(0, s + 4).curvature));
        let step = k > 0.012 || K.onHop(s + 2, 3) || Math.abs(K.hw(s) - K.hw(s + 4)) > 0.15 ? 2 : 4;
        if (b - s - step < 1.5) step = b - s;
        s += step; cutsAt.push(s);
      }
      const kindAt = (s: number): Kind => {
        const q = t.sampleAt(0, s), en = E.peak(s, side, 8); peak = Math.max(peak, en);
        const c = corners.find((k) => -k.dir === side && s > k.s0 - 12 && s < k.s1 + 4);
        const land = D.ramps.some((r) => r.path === 0 && !r.glide && r.width > 12 && s > r.s + 6 && s < r.s + 30);
        if (c && (en > st.impact || (c.turnDeg > 50 && s > c.s0 - 4 && s < c.apex + c.length * (st.wrap ? 0.35 : 0.15)))) return 'impact';
        if (en > st.impact * 2.5) return 'impact';
        if (land && st.wrap && q.kind === 'road') return 'impact';
        if (q.kind === 'deck') return 'parapet';
        if (q.style === 'city-bridge') return 'rail';
        if (q.style === 'underpass' && !host) return 'rail';
        return 'wall';
      };
      const U: Unit[] = [];
      for (let i = 0; i < cutsAt.length - 1; i++) {
        const u0 = cutsAt[i]!, u1 = cutsAt[i + 1]!, m = (u0 + u1) / 2, kind = kindAt(m);
        const roof = F.roof.low(m, side, 4);
        U.push({ a: u0, b: u1, side, kind, e: 0, deep: 0.6, paint: 0, fence: Math.max(2.2, Math.min(3.5, roof - 0.7)), i, first: i === 0, last: i === cutsAt.length - 2 });
      }
      // Absorb short interruptions.
      for (let i = 0; i < U.length;) {
        let j = i; while (j < U.length && U[j]!.kind === U[i]!.kind) j++;
        if (U[j - 1]!.b - U[i]!.a < 9 && (i > 0 || j < U.length)) { const k = i > 0 ? U[i - 1]!.kind : U[j]!.kind; for (let q = i; q < j; q++) U[q]!.kind = k; }
        i = j;
      }
      // Dressing in runs.
      let owed = rng.f() * 0.6 + 0.3, left = 0, pic: Pic | undefined, mode = 0, bi = rng.i(fam.length) + (side > 0 ? 0 : 2), grp = 0;
      for (let i = 0; i < U.length;) {
        const u = U[i]!, len = u.b - u.a;
        // Two short units share one board.
        const pair = len < 3 && U[i + 1] && U[i + 1]!.b - U[i + 1]!.a < 3 && U[i + 1]!.kind === u.kind ? 2 : 1;
        if (left <= 0 || (i > 0 && U[i - 1]!.kind !== u.kind)) {
          left = st.run[0] + rng.i(st.run[1] - st.run[0] + 1); grp++;
          const cover = u.kind === 'impact' ? st.wrap : u.kind === 'rail' || u.kind === 'parapet' ? st.cover * 0.7 : st.cover;
          // Spread the boards evenly so every stretch of wall shows the same mix.
          const was = mode;
          owed += cover * (was === 1 || grp === 1 ? 1 : 0.6);
          mode = owed > 0.7 || (was !== 1 && grp > 1 && cover > 0.4) ? 1 : rng.f() < st.paint ? 2 : 0;
          if (mode === 1) {
            owed -= 1; bi++;
            // Opposite walls carry different sponsors.
            const clash = () => hung.some((q) => q.side !== side && q.k === fam[bi % fam.length] && q.a < u.a + 30 && q.b > u.a - 20);
            for (let q = 0; q < fam.length && clash(); q++) bi++;
            hung.push({ a: u.a, b: u.a + left * 4, side, k: fam[bi % fam.length]! });
          }
          pic = mode === 1 ? anyBoard(fam[bi % fam.length]! % BOARDS) : undefined;
          if (u.kind === 'impact' && mode !== 1) mode = 2;
          if (mode !== 1) left = Math.min(left, st.cover < 0.7 ? 3 : 2);
        }
        left--;
        const fwd = side > 0;
        for (let q = 0; q < pair; q++) {
          const w = U[i + q]!;
          w.pic = len < 3 && pair === 1 ? undefined : pic;
          if (pair === 2) { const h = fwd ? q : 1 - q; w.u0 = h * 0.5; w.u1 = h * 0.5 + 0.5; }
          if (mode === 2) w.paint = w.kind === 'impact' ? (Math.floor(w.a / 8) % 2) : (Math.floor(w.a / 4) % 2 ? 2 : 1);
        }
        i += pair;
      }
      for (let i = 0; i < U.length; i++) {
        const u = U[i]!, m = (u.a + u.b) / 2;
        if (u.kind === 'impact') {
          // Room behind the line decides how far the blocks come forward.
          const room = host ? 0.75 : Math.max(0.75, Math.min(1.5, F.deep.peak(m, side, 2)));
          u.deep = 1.05; u.e = Math.min(0, room - u.deep);
          if (K.onHop(m, 4) || myRails.some((r) => m > r.s0 - 5 && m < r.s1 + 5 && K.hw(m) - r.offset * side < 3.5)) { u.e = 0; u.deep = 0.75; }
          const P = U[i - 1], N = U[i + 1];
          if (!P || P.kind !== 'impact') u.ta = -u.e + 0.1;
          if (!N || N.kind !== 'impact') u.tb = -u.e + 0.1;
          if ((u.ta || u.tb) && u.pic) { u.pic = undefined; const o = u.u0 === undefined ? undefined : U[(u.u0 === 0) === (side > 0) ? i + 1 : i - 1]; if (o) o.pic = undefined; }
        }
        if (u.kind === 'wall' && u.b - u.a > 3 && i % 30 === 29 && !near(m, side, 6)) { u.mark = 'gate'; u.pic = undefined; }
        else if (i % 7 === 3) u.mark = 'plate';
        count[u.kind] = (count[u.kind] ?? 0) + Math.round(u.b - u.a);
        for (let s = Math.floor(u.a); s <= u.b; s++) line.set(s, side, u.e + (u.kind === 'impact' ? u.deep - 0.14 : 0.4));
      }
      for (const u of U) W.unit(u);
    }
    for (const c of cues) W.cue(c, line.get(c.s, c.side));
    // A rail crossing the end of a stretch is rebuilt whole.
    for (const r of myRails) W.divider(r.s0, r.s1, r.offset);

    let tris = 0, far = 0;
    const put = (m: Mesh, mat: THREE.Material, order = 0) => {
      const o = new THREE.Mesh(m.geometry(), mat); o.name = `${mat.name}-${z.id}`; o.matrixAutoUpdate = false; o.renderOrder = order; o.userData.noReflection = true; o.visible = false;
      root.add(o); return o;
    };
    for (const c of W.chunks.values()) {
      if (!c.near.n) continue;
      const nm = put(c.near, solid), fm = put(c.far, solid), vm = c.veil.n ? put(c.veil, veil, 3) : null;
      tris += c.near.idx.length / 3; far += c.far.idx.length / 3;
      parts.push({ near: nm, far: fm, veil: vm, box: nm.geometry.boundingBox! });
    }
    stats[z.id] = { span: [z.s0, z.s1], host: !!host, tris, far, cut: gone, lamps: L.length, cues: cues.length, found: F.cues.filter((c) => c.n > 1).map((c) => `${c.side > 0 ? 'L' : 'R'}${Math.round(c.s)}`).join(' '), peak: Math.round(peak), ...count, ms: Math.round(performance.now() - t0) };
  };

  const pump = (all: boolean) => {
    if (!style) return;
    for (const [id, w] of waiting) {
      const there = !w.z.host || race.root.children.some((o) => o.name === w.z.host && o.children.length);
      if (!there && performance.now() - w.since < 15000) continue;
      waiting.delete(id);
      install(w.z, style);
      if (!all) break;
    }
  };
  const update = () => {
    if (waiting.size) pump(now);
    const c = ctx.camera.position;
    for (const p of parts) {
      const d = p.box.distanceToPoint(c);
      p.near.visible = d < 70; p.far.visible = d >= 70 && d < 420;
      if (p.veil) p.veil.visible = d < 260;
    }
  };
  const set = (v: string | null) => {
    clear(); name = v ?? ''; style = STYLES[name] ?? null;
    if (!style) return;
    for (const z of ZONES) waiting.set(z.id, { z, since: performance.now() });
    pump(true); update();
  };
  return { set, update, dispose: clear, stats };
}
