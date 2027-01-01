// Replaces the race edges from Marina Meadows to the launch ramp of skyline-glide.
import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import { env } from '../../../../render/lighting/shared';
import { clearanceMask, trackOf } from '../../../../sim/track';
import { cutTriangles } from '../../cut';
import type { Trackside, TracksideCut } from '../../types';
import { WEAR, cell, norm, type Pic, type V } from '../edgeday/mesh';
import { ASSET, WALLS, type Kind, type Side, type Stretch } from '../edgeday/plan';
import { Course, Strip } from '../edgeday/survey';
import { Works, arrow, fenceOff, marker, type Cue, type Edge, type Unit } from '../edgeday/works';
import { Line } from '../leap/edges';
import { kitMaterial, shadeMaterial } from '../street-b/material';
import { handover } from '../street-b/plan';
import { S0, S1, SYSTEM, lent, type Variant } from './flag';
import { isleLoop } from './isle';
import { BAY, BAYS, CROWDS, CUT_CROWDS, ISLE, JUNCTION, KERB, PLANS, SIGNS } from './plan';

export interface Live { root: THREE.Group; stats: Record<string, unknown>; set(v: string | null): Promise<void>; update(): void; dispose(): void }
interface Part { near: THREE.Mesh; far: THREE.Mesh; shade: THREE.Mesh | null; fence: THREE.Mesh | null; box: THREE.Box3 }
interface Built { root: THREE.Group; parts: Part[]; stats: Record<string, unknown> }
/** A run of barrier along one edge. */
interface Run { path: number; side: number; a: number; b: number; line?: Line; main?: (d: number) => number; turns?: [number, number][] }
/** A corner board the kit stood here. */
interface Board { x: number; y: number; z: number; ax: number; az: number; half: number; path: number; s: number; side: number; dir: number; main: number }

/** Chevrons a little larger than on the city streets, since the boards they replace here are 4.8 m wide. */
const CW = 3.8, CH = 1.3, CY = 1.6;
const within = (list: [number, number, number][], s: number, side: number) => list.some(([a, b, d]) => d === side && s >= a && s < b);

async function loadAtlas(aniso: number) {
  const buf = await assetIO.tryRead(ASSET);
  if (!buf) return null;
  const bmp = await createImageBitmap(new Blob([buf], { type: 'image/webp' }), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const t = new THREE.Texture(bmp);
  t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true;
  return { t, dispose() { t.dispose(); bmp.close(); } };
}

export async function build(ctx: WorldContext, race: RaceSession, variant: Variant): Promise<Live | null> {
  const t = trackOf(race.track), ts = ctx.services.get('trackside') as Trackside | undefined, kit = handover.kit, lend = lent.lend;
  // The launch infrastructure has cleared the stretch; without it the earlier edges stay.
  if (!t || !ts?.cut || !ts.edgeCover || !kit || !lend) return null;
  const hi = budgetTier(ctx.quality) !== 'medium';
  const atlas = await loadAtlas(hi ? 8 : 4);
  if (!atlas) return null;
  const { material, tune } = kitMaterial(atlas.t, WEAR);
  tune.value.set(1, 0.95, 1.06, 1);
  const sm = shadeMaterial();
  let wire: THREE.Mesh | null = null;
  for (const o of ts.layers.fence ?? []) if ((o as THREE.Mesh).isMesh) { wire = o as THREE.Mesh; break; }

  const t0 = performance.now();
  const C = new Course(t, S0, S1), LEN = S1 + 20;
  const bay = race.root.getObjectByName('baked:bayfront');
  const cut = t.data.paths.find((p) => p.id === 'meadow-cut');
  const mask = clearanceMask(t);
  const corners = t.data.corners.filter((c) => c.path === 0 && c.turnDeg > 40 && c.s1 > S0 && c.s0 < S1);
  const kerbed = (s: number) => !!bay && s >= BAY;

  // ---- the barrier lines
  const runs: Run[] = [];
  const closure = ctx.services.get<{ occupies?(x: number, y: number, z: number): boolean }>('edgeView');
  const spans: Record<number, [number, number][]> = { 1: [], [-1]: [] };
  for (const bar of ts.edgeCover.barriers) {
    const pts = bar.points as V[];
    if (pts.length < 3) continue;
    const m = pts[pts.length >> 1]!, l = t.locateOn(0, m[0], m[1], m[2]);
    if (l.s < S0 - 250 || l.s > S1 + 50 || Math.abs(l.y - m[1]) > 5) continue;
    if (Math.abs(Math.abs(l.offset) - l.halfWidth) <= 0.5) {
      let hint = t.locateOn(0, pts[0]![0], pts[0]![1], pts[0]![2]).s, a = Infinity, b = -Infinity;
      for (const p of pts) { hint = t.locateOn(0, p[0], p[1], p[2], hint).s; if (hint >= S0 - 1 && hint <= S1 + 1) { a = Math.min(a, hint); b = Math.max(b, hint); } }
      if (b > a) spans[l.offset > 0 ? 1 : -1]!.push([a, b]);
      continue;
    }
    if (!cut) continue;
    const q = t.locateOn(cut.index, m[0], m[1], m[2]);
    if (Math.abs(Math.abs(q.offset) - q.halfWidth) > 0.8) continue;
    const P: V[] = [], O: V[] = [], M: number[] = [];
    for (const p of pts) {
      const r = t.locateOn(cut.index, p[0], p[1], p[2]), c = t.pointAt(cut.index, r.s, 0);
      P.push([p[0], p[1], p[2]]); O.push(norm([p[0] - c.x, 0, p[2] - c.z])); M.push(r.mainS);
    }
    if (M[0]! > M[M.length - 1]!) { P.reverse(); O.reverse(); M.reverse(); }
    const line = new Line(P, O);
    if (line.length < 3) continue;
    runs.push({ path: cut.index, side: q.offset > 0 ? 1 : -1, a: 0, b: line.length, line, main: (d) => { let i = 0; while (i < M.length - 2 && line.acc[i + 1]! < d) i++; return M[i]! + ((M[i + 1]! - M[i]!) * (d - line.acc[i]!)) / Math.max(1e-6, line.acc[i + 1]! - line.acc[i]!); } });
  }
  for (const side of [1, -1]) {
    const list = spans[side]!.sort((x, y) => x[0] - y[0]), joined: [number, number][] = [];
    for (const [a, b] of list) { const last = joined[joined.length - 1]; if (last && a - last[1] < 2) last[1] = Math.max(last[1], b); else joined.push([a, b]); }
    for (const [a, b] of joined) {
      if (b - a <= 3) continue;
      // A short stub in front of a road closure is left to the closure's own blocks.
      const m = C.out((a + b) / 2, side, 2);
      if (b - a < 25 && closure?.occupies?.(m[0], m[1], m[2])) continue;
      runs.push({ path: 0, side, a: Math.max(S0, a), b: b > S1 - 3 ? S1 : b });
    }
  }
  // The island between the two routes gets one closed kerb.
  const onIsle = (r: Run) => (r.path ? r.side > 0 && r.main!(0) > 1390 : r.side < 0 && r.a > 1395 && r.b < 1500);
  const beyond = runs.find((r) => r.path && onIsle(r))?.line, isle = beyond ? isleLoop(C, beyond, -1) : null;
  if (isle) {
    for (let i = runs.length - 1; i >= 0; i--) if (onIsle(runs[i]!)) runs.splice(i, 1);
    runs.push({ path: cut!.index, side: 1, a: 0, b: isle.line.length, line: isle.line, main: () => 1445, turns: isle.turns });
  }
  const walled = (s: number, side: number) => runs.some((r) => !r.path && r.side === side && s > r.a + 1 && s < r.b - 1);

  // ---- the kit's corner boards
  const boards: Board[] = [], posts = ts.edgeCover.posts ?? [];
  posts.forEach((p, i) => {
    if (p.sign || p.r !== 1.2 || !posts[i + 1]?.sign) return;
    let j = i + 1; while (posts[j + 1]?.sign) j++;
    const A = posts[i + 1]!, B = posts[j]!, l = t.locateOn(0, p.x, p.y, p.z);
    if (l.s < S0 || l.s > S1 + 5 || Math.abs(l.offset) > 40) return;
    const L = Math.hypot(B.x - A.x, B.z - A.z) || 1;
    let path = 0, s = l.s, side = l.offset > 0 ? 1 : -1;
    if (cut && Math.abs(Math.abs(l.offset) - l.halfWidth - 1.7) > 0.4) { const q = t.locateOn(cut.index, p.x, p.y, p.z); path = cut.index; s = q.s; side = q.offset > 0 ? 1 : -1; }
    const c = t.data.corners.find((k) => k.path === path && s > k.s0 - 5 && s < k.s1 + 5);
    boards.push({ x: p.x, y: p.y, z: p.z, ax: (B.x - A.x) / L, az: (B.z - A.z) / L, half: L / 2 + 0.6, path, s, side, dir: c?.dir ?? -side, main: l.s });
  });
  const lamps: [number, number][] = [];
  for (const f of ts.footprints ?? []) if (f.kind === 'lamp' && f.x > C.box.min.x && f.x < C.box.max.x && f.z > C.box.min.z && f.z < C.box.max.z) lamps.push([f.x, f.z]);
  const surveyMs = Math.round(performance.now() - t0);

  // ---- retire what stood here
  const undo: (() => void)[] = [];
  const retire = (on: boolean) => {
    for (const f of undo.splice(0).reverse()) f();
    lend(on);
    if (!on) return;
    for (const b of boards) {
      const box = new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(b.x, b.y + 2, b.z), new THREE.Vector3(8, 6, 8));
      undo.push(ts.cut!({ layers: ['solid', 'detail', 'sign', 'fx'], box, hit: (x, y, z) => {
        const dx = x - b.x, dz = z - b.z, h = y - b.y;
        if (Math.abs(dx * b.ax + dz * b.az) > b.half || Math.abs(dz * b.ax - dx * b.az) > 0.5 || h < -0.8 || h > 4) return false;
        return !lamps.some(([u, w]) => (u - x) ** 2 + (w - z) ** 2 < 0.6);
      } }));
    }
    // What the launch infrastructure spared of the kit's barriers around its corner boards.
    {
      const box = new THREE.Box3();
      for (let s = S0; s <= BAY; s += 10) box.expandByPoint(new THREE.Vector3(...C.p(s, 0)));
      box.expandByScalar(30);
      undo.push(ts.cut!({ layers: ['solid', 'detail', 'fence'], box, hit: (x, y, z) => {
        const h = C.loc(x, y, z);
        if (!h || h.s > BAY || h.h < -0.5 || h.h > 2.2) return false;
        const isle = !!cut && h.side < 0 && h.s > 1398 && h.s < 1496 && h.e > -0.8 && h.e < 12 && t.locateOn(cut.index, x, y, z).offset > 0;
        if (!isle && (h.e < -0.3 || h.e > 1.2 || h.h < 0.1)) return false;
        return !lamps.some(([u, w]) => (u - x) ** 2 + (w - z) ** 2 < 0.6);
      } }));
    }
    if (bay) {
      const box = new THREE.Box3();
      for (let s = BAY; s <= S1 + 8; s += 8) box.expandByPoint(new THREE.Vector3(...C.p(s, 0)));
      box.expandByScalar(16);
      // Barriers and fences of the crowd bays go; the kerb, flags and lamps stay.
      const c: TracksideCut = { layers: [], box, hit: (x, y, z) => {
        const h = C.loc(x, y, z);
        return !!h && h.s > BAY - 0.5 && h.s < S1 && h.e > -0.3 && h.e < 0.7 && h.h > 0.27 && h.h < 3.7;
      } };
      bay.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.name.startsWith('baked-') && m.name !== 'baked-road' && m.name !== 'baked-ground') { const r = cutTriangles(m.geometry, c); if (r) undo.push(r.undo); } });
    }
  };

  // ---- layout
  const cuesFor = (fenced: Strip, fenceAt: Strip, back: Strip): Cue[] => {
    const cues: Cue[] = [];
    for (const b of boards) {
      const cue: Cue = { s: b.main, side: b.side, pic: arrow(b.dir), w: CW, h: CH, y: CY, turn: 1, e: 2.2 };
      if (b.path) {
        const eye = t.pointAt(b.path, b.s - 55, 0);
        cue.w = 3.0; cue.h = 1.05; cue.y = 1.3;
        let x = b.x, z = b.z;
        const fx = eye.x - x, fz = eye.z - z, l = Math.hypot(fx, fz) || 1, ux = fz / l, uz = -fx / l;
        // Step back until the whole board clears both corridors.
        const o = t.locateOn(b.path, x, b.y, z), c = t.pointAt(b.path, o.s, 0), ox = x - c.x, oz = z - c.z, ol = Math.hypot(ox, oz) || 1;
        for (let k = 0; k < 8 && Math.min(mask.distance(x + ux * 1.5, z + uz * 1.5, 4), mask.distance(x - ux * 1.5, z - uz * 1.5, 4)) < 1.0; k++) { x += (ox / ol) * 0.4; z += (oz / ol) * 0.4; }
        cue.at = { o: [x, b.y, z], fx, fz };
        cue.side = t.locateOn(0, x, b.y, z).offset > 0 ? 1 : -1;
      } else if (fenced.peak(b.s, b.side, 2) > 0) {
        cue.e = fenceAt.low(b.s, b.side, 2) - 0.15; cue.hung = true;
        while (cue.turn > 0.2 && cue.e - 2 * probe.reach(b.s, b.side, cue.e, cue.turn, cue.w) < 0) cue.turn -= 0.1;
      } else cue.e = Math.max(2.2, back.get(b.s, b.side) + probe.reach(b.s, b.side, 2.2, 1, CW) + 0.2);
      cues.push(cue);
    }
    for (const c of corners) {
      const s = c.s0 - 50, side = -c.dir;
      if (s > S0 + 5 && walled(s, side) && !corners.some((q) => s > q.s0 - 15 && s < q.s1 + 10)) cues.push({ s, side, pic: marker(2), w: 0.9, h: 0.9, y: 1.25, turn: 1, e: 1.3 });
    }
    return cues;
  };
  const dyAt = (s: number) => (kerbed(s) ? KERB : 0);
  const probe = new Works(C, dyAt, kit.modules);

  const make = (v: Variant): Built => {
    const t1 = performance.now(), look = PLANS[v], plan = look.plan;
    const W = new Works(C, dyAt, kit!.modules);
    const at = (s: number): Stretch => plan.find((p) => s < p.s1) ?? plan[plan.length - 1]!;
    const count: Record<string, number> = {};
    const back = new Strip(LEN), fenced = new Strip(LEN), fenceAt = new Strip(LEN);

    for (const r of runs) {
      const { side } = r, main = r.main ?? ((d: number) => d);
      const isle = !!r.turns || onIsle(r);
      const sideOf = (s: number): Side => (isle ? ISLE : r.path ? look.cut : side > 0 ? at(s).L : at(s).R);
      const cornerAt = (s: number) => (r.path ? undefined : corners.find((q) => -q.dir === side && s > q.s0 - look.lead && s < Math.min(q.s1 + look.tail, BAY)));
      const kindAt = (d: number): Kind => {
        const s = main(d);
        if (isle) return ISLE.kind;
        if (r.path) return within(CUT_CROWDS, s, side) ? 'crowd' : look.cut.kind;
        if (cornerAt(s)) return 'wall';
        return within(kerbed(s) ? BAYS : CROWDS, s, side) ? 'crowd' : sideOf(s).kind;
      };
      const cuts = [r.a];
      if (r.turns) {
        const stops = [0, ...r.turns.flat()];
        for (let k = 0; k < stops.length - 1; k++) {
          const a = stops[k]!, L = stops[k + 1]! - a, n = k % 2 ? 8 : Math.max(1, Math.round(L / 1.8));
          for (let i = 1; i <= n; i++) cuts.push(a + (L * i) / n);
        }
      } else for (let s = r.a; s < r.b - 0.01;) {
        const k = r.path ? 0.02 : Math.max(Math.abs(t.sampleAt(0, s).curvature), Math.abs(t.sampleAt(0, s + 4).curvature));
        let step = k > 0.012 ? 1.8 : 3.6;
        if (!r.path && s < BAY && s + step > BAY - 0.8) step = BAY - s;
        if (r.b - s - step < 1.5) step = r.b - s;
        s += step; cuts.push(s);
      }
      const U: Unit[] = [];
      for (let i = 0; i < cuts.length - 1; i++) U.push({ a: cuts[i]!, b: cuts[i + 1]!, side, kind: kindAt((cuts[i]! + cuts[i + 1]!) / 2), i, e: 0.05, deep: 0.6, skin: 8, col: 0xbcbab4, fence: 0 });
      for (let i = 0; i < U.length;) {
        let j = i; while (j < U.length && U[j]!.kind === U[i]!.kind) j++;
        if (U[j - 1]!.b - U[i]!.a < 7 && (i > 0 || j < U.length)) { const k = i > 0 ? U[i - 1]!.kind : U[j]!.kind; for (let q = i; q < j; q++) U[q]!.kind = k; }
        i = j;
      }
      let left = 0, pic: Pic | undefined, bi = side > 0 ? 0 : 3, owed = 0.5;
      for (let i = 0; i < U.length;) {
        const u = U[i]!, m = (u.a + u.b) / 2, s = main(m), sd = sideOf(s), len = u.b - u.a;
        const solid = u.kind === 'wall';
        const pair = len < 3 && U[i + 1] && U[i + 1]!.b - U[i + 1]!.a < 3 && U[i + 1]!.kind === u.kind ? 2 : 1;
        const fresh = i === 0 || U[i - 1]!.kind !== u.kind;
        if (solid && (left <= 0 || fresh)) {
          owed += look.cover;
          pic = undefined; left = 1;
          if (owed >= 0.75) { owed -= 1; pic = cell(SIGNS[bi++ % SIGNS.length]!); }
        }
        left--;
        for (let q = 0; q < pair; q++) {
          const w = U[i + q]!, wm = (w.a + w.b) / 2, pick = Math.floor(w.a * 0.37) * 7 + (w.i % 3);
          if (!solid) {
            w.skin = sd.skins[pick % sd.skins.length]!; w.top = sd.top;
            w.col = w.kind === 'crowd' ? look.crowdCol[main(wm) < JUNCTION ? 0 : 1] : sd.col;
            w.deep = w.kind === 'crowd' ? 0.6 : w.kind === 'bars' ? 0.32 : 0.4;
            w.e = r.turns ? 0 : !r.path && kerbed(wm) ? 0.25 : 0.1;
            continue;
          }
          w.pic = len < 3 && pair === 1 ? undefined : pic;
          if (pair === 2) { const h = side > 0 ? q : 1 - q; w.u0 = h * 0.5; w.u1 = h * 0.5 + 0.5; }
          [w.skin, w.col] = WALLS[pick % WALLS.length]!;
          if (look.fence) { w.fence = look.fence; w.setback = [1.9, 1.9]; w.cables = true; }
        }
        i += pair;
      }
      if (r.line) {
        const L = r.line, edge: Edge = { s0: 0, out: (d, _s, e, h = 0) => L.at(d, e, h) as V, dir: (d, sd) => { const o = L.o(d); return [o[0] * sd * side, 0, o[2] * sd * side]; }, p: (d, o, h = 0) => L.at(d, o * side - 5, h) as V };
        W.C = edge; W.into = Math.floor((main(r.b / 2) - S0) / 80);
      }
      U.forEach((u, i) => {
        const P = U[i - 1], N = U[i + 1];
        u.first = !r.turns && (!P || P.kind !== u.kind || P.deep !== u.deep); u.last = !r.turns && (!N || N.kind !== u.kind || N.deep !== u.deep);
        if (r.turns?.some(([a, b]) => u.a > a - 0.01 && u.b < b + 0.01)) { u.bare = i % 4 !== 0; u.b += 0.06; }
        u.f0 = !P || !P.fence || u.first; u.f1 = !N || !N.fence || u.last;
        count[u.kind] = (count[u.kind] ?? 0) + Math.round(u.b - u.a);
        if (!r.path) for (let s = Math.floor(u.a); s <= u.b; s++) { back.set(s, side, u.e + u.deep); fenced.set(s, side, u.fence); fenceAt.set(s, side, fenceOff(u)); }
        if (r.line) {
          // Where the two routes part, the main edge alone marks the nose.
          const p = r.line.at((u.a + u.b) / 2), h = C.loc(p[0], p[1], p[2]);
          if (h && !isle && h.e < 1.0 && runs.some((q) => !q.path && q.side === h.side && h.s > q.a - 1 && h.s < q.b + 1)) return;
        }
        W.unit(u);
      });
      W.C = C; W.into = null;
    }
    const cues = cuesFor(fenced, fenceAt, back);
    for (const c of cues) W.cue(c);

    const root = new THREE.Group(); root.name = `${SYSTEM}-${v}`;
    const parts: Part[] = [];
    let tris = 0, far = 0;
    const put = (g: THREE.BufferGeometry, m: THREE.Material, name: string, cast: boolean, recv: boolean) => {
      const o = new THREE.Mesh(g, m); o.name = `${SYSTEM}-${name}`; o.matrixAutoUpdate = false; o.receiveShadow = recv; o.visible = false;
      o.castShadow = cast && !!ctx.quality.shadows; o.userData.noReflection = true; o.userData.shadowCascades = hi ? 3 : 2;
      root.add(o); return o;
    };
    for (const [k, c] of W.chunks) {
      if (!c.near.n) continue;
      tris += c.near.idx.length / 3; far += c.far.idx.length / 3;
      const near = put(c.near.geometry(), material, `${k}`, true, true), fm = put(c.far.geometry(), material, `${k}-far`, hi, true);
      const shade = c.shade.I.length ? put(c.shade.geometry(), sm, `${k}-shade`, false, false) : null;
      if (shade) shade.renderOrder = 2;
      const fence = wire && c.fence.idx.length ? put(c.fence.build(), wire.material as THREE.Material, `${k}-fence`, false, wire.receiveShadow) : null;
      if (fence) { fence.renderOrder = wire!.renderOrder; fence.userData.bake = { exclude: true }; }
      parts.push({ near, far: fm, shade, fence, box: near.geometry.boundingBox! });
    }
    return { root, parts, stats: { variant: v, tris, far, chunks: parts.length, cues: cues.length, runs: runs.length, bay: !!bay, ...count, surveyMs, ms: Math.round(performance.now() - t1) } };
  };

  const root = new THREE.Group(); root.name = SYSTEM; root.userData.perfLayer = 'tracks'; root.userData.noReflection = true;
  race.root.add(root);
  const sets = new Map<string, Built>();
  let cur: Built | null = null, on = false;
  const NEAR = hi ? 110 : 60, FAR = hi ? 600 : 380;
  const update = () => {
    if (!cur) return;
    tune.value.w = 1 / Math.max(0.2, env.baseExposure);
    const c = ctx.camera.position;
    for (const p of cur.parts) {
      const d = p.box.distanceToPoint(c);
      p.near.visible = d < NEAR; p.far.visible = d >= NEAR && d < FAR;
      if (p.shade) p.shade.visible = d < NEAR + 20;
      if (p.fence) { p.fence.visible = d < NEAR + 60; p.fence.material = wire!.material; }
    }
  };
  const live: Live = {
    root, stats: {}, update,
    async set(v) {
      if (cur) cur.root.visible = false;
      cur = null;
      if (!v || !(v in PLANS)) { if (on) retire(false); on = false; live.stats = { variant: 'off' }; return; }
      let b = sets.get(v);
      if (!b) { b = make(v as Variant); sets.set(v, b); root.add(b.root); }
      if (!on) retire(true);
      on = true;
      cur = b; b.root.visible = true; live.stats = b.stats;
      update();
    },
    dispose() {
      cur = null;
      if (on) retire(false);
      on = false;
      for (const b of sets.values()) for (const p of b.parts) for (const o of [p.near, p.far, p.shade, p.fence]) o?.geometry.dispose();
      sets.clear(); root.removeFromParent(); material.dispose(); sm.dispose(); atlas.dispose();
    },
  };
  try { await live.set(variant); } catch (e) { live.dispose(); throw e; }
  return live;
}
