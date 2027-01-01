import type { Vec3 } from '../../../sim/kart/types';
import type { GreyboxLayout, RoadSample } from '../layout/types';
import { findLaunches } from './features';
import { add, Batch, frame, fp, mul, rgb, up, v3, type RGB } from './geom';
import { KIND, KIND_HAZARD, KIND_RAMP } from './materials';
import { at, hLeft, isRampSeg, outer, wallHeightOf, type Occupancy, type Track } from './track';

export const WHITE: RGB = [1, 1, 1];
export const CONCRETE = rgb(0x9a958c);
export const CONCRETE_DARK = rgb(0x6f6c67);
const WALL_C = rgb(0xb4b0a8);
const WALL_RED = rgb(0xa8322a);
const WALL_BLUE = rgb(0x2a4f7a);

export const BARRIER_H = 1.05;
export const BARRIER_W = 0.6;
export const LEDGE_W = 2.2;
/** Height props must clear to be seen over the barrier. */
export const wallLift = (l: GreyboxLayout): number => Math.max(1.5, wallHeightOf(l) + 0.2);

export const surfBatch = () => new Batch(['aA', 'aB', 'aC']);

export interface RoadOut {
  /** Priority layers, highest first: main road, main shoulders, side roads, side shoulders (same order as collision). */
  layers: Batch[];
  water: Batch;
  deck: Batch;
  walls: Batch;
  marks: Batch;
  fence: Batch;
  /** Per track, per segment: ledge present [right, left]. */
  ledge: boolean[][][];
}

function wallProfile(h: number, w: number): [number, number][] {
  // (outward offset, height). The foot sits exactly on the collision edge.
  const k = Math.min(1, h);
  return [[0, -0.05], [w * 0.3, 0.36 * k], [w * 0.36, h], [w * 0.8, h], [w, -0.05]];
}

/** Extrudes a profile along a run of frames. */
export function extrude(
  b: Batch,
  frames: { o: Vec3; out: Vec3 }[],
  prof: [number, number][],
  colAt: (i: number, edge: number) => RGB,
  caps = true,
): void {
  const P = (f: { o: Vec3; out: Vec3 }, e: [number, number]) => up(add(f.o, f.out, e[0]), e[1]);
  const mid: [number, number] = [prof.reduce((a, e) => a + e[0], 0) / prof.length, prof.reduce((a, e) => a + e[1], 0) / prof.length];
  for (let i = 0; i + 1 < frames.length; i++) {
    const f0 = frames[i], f1 = frames[i + 1];
    for (let e = 0; e + 1 < prof.length; e++) {
      const a = P(f0, prof[e]), c = P(f1, prof[e + 1]);
      const m = P(f0, mid);
      const em = P(f0, [(prof[e][0] + prof[e + 1][0]) / 2, (prof[e][1] + prof[e + 1][1]) / 2]);
      const col = colAt(i, e);
      b.quadFace(a, P(f1, prof[e]), c, P(f0, prof[e + 1]), e === 0 ? mul(col, 0.7) : col, v3(em.x - m.x, em.y - m.y, em.z - m.z), col);
    }
  }
  if (caps && frames.length > 1) {
    const cap = (f: { o: Vec3; out: Vec3 }, g: { o: Vec3; out: Vec3 }, i: number) => {
      const d = v3(f.o.x - g.o.x, 0, f.o.z - g.o.z);
      for (let e = 1; e + 1 < prof.length; e++) b.face3(P(f, prof[0]), P(f, prof[e]), P(f, prof[e + 1]), colAt(i, 1), d);
    };
    cap(frames[0], frames[1], 0);
    cap(frames[frames.length - 1], frames[frames.length - 2], frames.length - 2);
  }
}

/** Barrier topped by an open fence when the collision wall is taller than a concrete barrier. */
export function buildWallRun(b: Batch, fence: Batch, frames: { o: Vec3; out: Vec3 }[], ss: number[], height: number, centred: boolean, hot: (i: number) => boolean): void {
  if (frames.length < 2) return;
  const w = centred ? 0.3 : BARRIER_W;
  const h = Math.min(height, centred ? Math.max(BARRIER_H, 1.2) : BARRIER_H);
  const o = centred ? -w / 2 : 0;
  const prof: [number, number][] = centred ? [[o, 0], [o, 0.4 * h], [o, h], [-o, h], [-o, 0.4 * h], [-o, 0]] : wallProfile(h, w);
  extrude(b, frames, prof, (i, e) => {
    const face = centred ? e === 1 || e === 3 : e === 1;
    return face && Math.floor(ss[i] / 5) % 2 === 0 ? (hot(i) ? WALL_RED : WALL_BLUE) : WALL_C;
  });
  if (height - h < 0.3) return;
  const mid = centred ? 0 : w * 0.55;
  const F = (i: number, y: number) => up(add(frames[i].o, frames[i].out, mid), y);
  const steel = rgb(0x8a8f93);
  let lastPost = -1e9;
  const keep = b.cur.aA;
  b.cur.aA = [0, 0.5, 0.5, 0];
  for (let i = 0; i < frames.length; i++) {
    if (ss[i] - lastPost > 7.5 || i === frames.length - 1) {
      lastPost = ss[i];
      b.tube(F(i, h - 0.05), F(i, height), 0.055, 0.055, steel, 3);
    }
    if (i + 1 < frames.length) {
      const s0 = ss[i], s1 = ss[i + 1];
      fence.quad(F(i, h), F(i + 1, h), F(i + 1, height), F(i, height), WHITE, [s0, h - height, s1, h - height, s1, 0, s0, 0]);
    }
  }
  b.cur.aA = keep;
}

/** True when a freestanding wall runs within r of p. */
export function nearFreeWall(layout: GreyboxLayout, p: Vec3, r: number, anyHeight = false): boolean {
  for (const w of layout.walls) for (let i = 0; i + 1 < w.points.length; i++) {
    const a = w.points[i], b = w.points[i + 1];
    const ex = b.x - a.x, ez = b.z - a.z, l2 = ex * ex + ez * ez || 1;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.z - a.z) * ez) / l2));
    if ((anyHeight || Math.abs(a.y + (b.y - a.y) * t - p.y) < 4) && Math.hypot(p.x - a.x - ex * t, p.z - a.z - ez * t) < r) return true;
  }
  return false;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

function analysis(t: Track) {
  const kl = new Array<number>(t.n).fill(0);
  const kr = new Array<number>(t.n).fill(0);
  const line = new Array<number>(t.n).fill(0);
  const lip = new Array<number>(t.n).fill(99);
  for (const c of t.corners) {
    const s0 = t.sm[c.i0].s;
    const len = (t.sm[c.i1].s - s0 + t.L) % t.L || (t.ribbon.closed ? t.L : 0);
    const full = len > t.L - 30;
    for (let i = 0; i < t.n; i++) {
      let d = t.ribbon.closed ? (((t.sm[i].s - s0) % t.L) + t.L) % t.L : t.sm[i].s - s0;
      if (t.ribbon.closed && d > (len + t.L) / 2) d -= t.L;
      const ramp = (a: number, b: number) => (full ? 1 : clamp01(Math.min(d - a, b - d) / 8));
      const inner = ramp(-6, len + 4);
      const outside = full ? 0 : ramp(len * 0.45, len + 18);
      const l = c.dir > 0 ? inner : outside;
      const r = c.dir > 0 ? outside : inner;
      kl[i] = Math.max(kl[i], l);
      kr[i] = Math.max(kr[i], r);
      const ph = d / Math.max(len, 1);
      const env = full ? 0.3 : clamp01(Math.min(d + 50, len + 50 - d) / 50);
      const swing = Math.cos(Math.max(-1, Math.min(1, (ph - 0.5) * 1.6)) * Math.PI);
      line[i] += c.dir * env * (0.6 * swing + 0.1) * t.sm[i].halfWidth * 0.8;
    }
  }
  // distance to gap lips
  for (let i = 0; i < t.segCount; i++) {
    const prev = i > 0 || t.ribbon.closed ? t.wrap(i - 1) : -1;
    if (prev < 0) continue;
    if (t.solid(prev) && !t.solid(i)) {
      const s = t.sm[i].s;
      for (let k = 0; k < t.n; k++) { const d = t.delta(t.sm[k].s, s); if (d >= -0.01) lip[k] = Math.min(lip[k], Math.max(0, d)); }
    }
  }
  for (let k = 0; k < t.n; k++) {
    const m = t.sm[k].halfWidth * 0.7;
    line[k] = Math.max(-m, Math.min(m, line[k]));
  }
  return { kl, kr, line, lip };
}

export function nearSelf(t: Track, i: number, span = 30) {
  const s = t.sm[i].s;
  return (rib: number, seg: number) => rib < 0 || (rib === t.index && seg >= 0 && Math.abs(t.delta(s, t.sm[seg].s)) < span);
}

export function buildRoads(layout: GreyboxLayout, tracks: Track[], occ: Occupancy): RoadOut {
  const out: RoadOut = {
    layers: [surfBatch(), surfBatch(), surfBatch(), surfBatch()],
    water: new Batch(['aA']),
    deck: new Batch(['aA']),
    walls: new Batch(['aA']),
    marks: surfBatch(),
    fence: new Batch(),
    ledge: [],
  };
  out.deck.cur.aA = [1, 0.9, 0, 0];
  out.walls.cur.aA = [0, 0.7, 0, 0];
  const base = layout.baseY;
  const wallH = wallHeightOf(layout);

  for (const t of tracks) {
    const main = t.index === 0;
    const { kl, kr, line, lip } = analysis(t);
    const marked = new Set<number>();
    if (main) for (const l of findLaunches(t, layout)) for (let k = l.i0, g = 0; k !== l.iLip && g < t.n; k = t.wrap(k + 1), g++) marked.add(k);
    const ledge: boolean[][] = [];
    out.ledge.push(ledge);

    const emit = (i: number, j: number, sj: number, kind: number, layer: number, o0: (s: RoadSample) => number, o1: (s: RoadSample) => number, side: number, op: [number, number]) => {
      const A = t.sm[i], B = t.sm[j];
      const surf = side === 0 ? A.surface : A.shoulderSurface;
      if (surf === 'water') {
        if (A.surface === 'water') return; // canals are built with the fixtures
        out.water.cur.aA = [20, 50, 1, 0];
        const a = out.water.vert(at(A, o0(A)), A.normal, WHITE);
        out.water.vert(at(A, o1(A)), A.normal, WHITE);
        out.water.vert(at(B, o0(B)), B.normal, WHITE);
        out.water.vert(at(B, o1(B)), B.normal, WHITE);
        out.water.idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        return;
      }
      const b = out.layers[(main ? 0 : 2) + (side === 0 ? 0 : 1)];
      const code = kind + 16 * layer;
      const V = (S: RoadSample, f: number, s: number, o: number) => {
        const I = (arr: number[]) => arr[i] + (arr[j] - arr[i]) * f;
        b.cur.aA = [o, kind === KIND_RAMP ? t.delta(rampS0, s) : s, S.halfWidth, code];
        const edgeAt = side === 0 ? S.halfWidth : outer(S, side);
        b.cur.aB = kind === KIND_RAMP ? [rampLen, 0, 0, 0] : [I(kl), I(kr), I(line), 0];
        b.cur.aC = [op[0], op[1], edgeAt, I(lip)];
        return b.vert(at(S, o), S.normal, WHITE);
      };
      // Fine grid approximates the bilinear collision patch and keeps markings straight.
      const a = b.count;
      const turn = Math.abs(A.left.x - B.left.x) + Math.abs(A.left.z - B.left.z);
      const twist = Math.abs((A.left.y - B.left.y) * A.halfWidth);
      const bend = Math.abs(A.normal.x - B.normal.x) + Math.abs(A.normal.z - B.normal.z);
      const cu = side === 0 && (turn > 0.01 || twist > 0.01) ? 4 : twist > 0.01 ? 2 : 1, cv = twist > 0.004 || (bend > 0.008 && turn > 0.005) ? 2 : 1;
      const L = (x: number, y: number, f: number) => x + (y - x) * f;
      const LV = (x: Vec3, y: Vec3, f: number) => v3(L(x.x, y.x, f), L(x.y, y.y, f), L(x.z, y.z, f));
      for (let r = 0; r <= cv; r++) {
        const f = r / cv;
        const S: RoadSample = { ...A, pos: LV(A.pos, B.pos, f), left: LV(A.left, B.left, f), normal: LV(A.normal, B.normal, f),
          halfWidth: L(A.halfWidth, B.halfWidth, f), shoulderL: L(A.shoulderL, B.shoulderL, f), shoulderR: L(A.shoulderR, B.shoulderR, f) };
        for (let c = 0; c <= cu; c++) V(S, f, L(A.s, sj, f), L(o0(S), o1(S), c / cu));
      }
      for (let r = 0; r < cv; r++) for (let c = 0; c < cu; c++) {
        const q = a + r * (cu + 1) + c, d = q + cu + 1;
        b.idx.push(q, q + 1, d, q + 1, d + 1, d);
      }
    };

    const hasSh = (i: number, sd: number) => {
      const A = t.sm[i], B = t.sm[(i + 1) % t.n];
      return (sd > 0 ? Math.max(A.shoulderL, B.shoulderL) : Math.max(A.shoulderR, B.shoulderR)) > 0.01;
    };
    // Is this edge a real drop (not a junction with another ribbon)?
    const joined = (i: number, sd: number) => {
      const A = t.sm[i];
      const p = add(at(A, sd * outer(A, sd)), hLeft(A), sd * 0.6);
      const B = t.sm[(i + 1) % t.n];
      const q = add(at(B, sd * outer(B, sd)), hLeft(B), sd * 0.6);
      const hit = (c: Vec3) => occ.heightAt(c.x, c.z, c.y, 1.5) !== null && occ.blocked(c.x, c.z, 0.3, c.y, c.y + 1, 1, nearSelf(t, i));
      const m = at(A, sd * outer(A, sd)), m2 = at(B, sd * outer(B, sd));
      return hit(p) || hit(q) || nearFreeWall(layout, v3((m.x + m2.x) / 2, m.y, (m.z + m2.z) / 2), 2);
    };

    let pillarS = -1e9;
    let rampS0 = 0, rampLen = 10;
    for (let i = 0; i < t.segCount; i++) {
      ledge.push([false, false]);
      if (!t.solid(i)) continue;
      const j = (i + 1) % t.n;
      const A = t.sm[i], B = t.sm[j];
      const sj = t.segEndS(i);
      const kind = KIND[A.surface] ?? 0;
      const dropL = !t.wall(i, 1) && !joined(i, 1);
      const dropR = !t.wall(i, -1) && !joined(i, -1);
      const oL = dropL && !hasSh(i, 1) ? 1 : 0;
      const oR = dropR && !hasSh(i, -1) ? 1 : 0;
      const layer = main ? 2 : 1;
      const launch = marked.has(i);
      const baked = isRampSeg(A) && !launch;
      if (baked && !(i > 0 && isRampSeg(t.sm[i - 1]))) {
        rampS0 = A.s;
        let e = i;
        while (e < t.segCount && isRampSeg(t.sm[e])) e++;
        rampLen = t.segEndS(e - 1) - A.s;
      }
      // Layer 3 is bare asphalt under a launch marking.
      emit(i, j, sj, baked ? KIND_RAMP : kind, launch && kind === 0 ? 3 : baked ? 0 : layer, (s) => s.halfWidth, (s) => -s.halfWidth, 0, [oL, oR]);
      // Kerb-surfaced shoulders are aprons for rails and wall rides.
      const sk = A.shoulderSurface === 'kerb' ? 10 : KIND[A.shoulderSurface] ?? 2;
      if (hasSh(i, 1)) emit(i, j, sj, sk, 0, (s) => s.halfWidth + s.shoulderL, (s) => s.halfWidth, 1, [dropL ? 1 : 0, 0]);
      if (hasSh(i, -1)) emit(i, j, sj, sk, 0, (s) => -s.halfWidth, (s) => -s.halfWidth - s.shoulderR, -1, [0, dropR ? 1 : 0]);

      // ---- deck
      const ea = at(A, outer(A, 1)), eb = at(B, outer(B, 1)), fa = at(A, -outer(A, -1)), fb = at(B, -outer(B, -1));
      const hgt = Math.min(ea.y, fa.y) - base;
      const skip = nearSelf(t, i);
      const lower = occ.below(A.pos.x, A.pos.z, outer(A, 1) * 0.7, Math.min(ea.y, fa.y) - 1, skip);
      const embank = hgt < 5 && lower === null;
      const thick = Math.max(0.3, Math.min(1.4, hgt));
      const top = [ea, fa, fb, eb];
      for (const sd of [1, -1]) {
        if (!t.wall(i, sd)) continue;
        const L0 = hLeft(A);
        const p0 = sd > 0 ? ea : fa, p1 = sd > 0 ? eb : fb;
        const q0 = add(p0, A.left, sd * (LEDGE_W + BARRIER_W)), q1 = add(p1, B.left, sd * (LEDGE_W + BARRIER_W));
        const mid = add(add(p0, v3(p1.x - p0.x, p1.y - p0.y, p1.z - p0.z), 0.5), L0, sd * 1.6);
        const ok = !occ.blocked(mid.x, mid.z, 1.8, mid.y - 1, mid.y + 2, 6, skip);
        const w = ok ? LEDGE_W + BARRIER_W : BARRIER_W;
        const r0 = ok ? q0 : add(p0, A.left, sd * w), r1 = ok ? q1 : add(p1, B.left, sd * w);
        // ledge top sits a little below the road so nothing reads as drivable
        const d = -0.04;
        out.deck.quadFace(up(p0, d), up(r0, d), up(r1, d), up(p1, d), CONCRETE_DARK, v3(0, 1, 0));
        ledge[i][sd > 0 ? 1 : 0] = ok;
        const k = sd > 0 ? [0, 3] : [1, 2];
        top[k[0]] = up(r0, d);
        top[k[1]] = up(r1, d);
      }
      const [Tl0, Tr0, Tr1, Tl1] = top;
      // Depth of the cliff under a step down to the adjoining deck.
      let dropAfter = 0, dropBefore = 0;
      if ((i + 1 < t.segCount || t.ribbon.closed) && t.isStep(t.wrap(i + 1))) dropAfter = B.pos.y - t.sm[(i + 2) % t.n].pos.y;
      if ((i > 0 || t.ribbon.closed) && t.isStep(t.wrap(i - 1))) dropBefore = A.pos.y - t.sm[t.wrap(i - 1)].pos.y;
      const lo = (p: Vec3) => (embank ? v3(p.x, Math.min(p.y, base - 1), p.z) : up(p, -thick));
      const Lh = hLeft(A), Rh = v3(-Lh.x, 0, -Lh.z);
      const bottomCol = mul(CONCRETE, embank ? 0.55 : 0.75);
      out.deck.quadFace(lo(Tl0), lo(Tl1), Tl1, Tl0, bottomCol, Lh, CONCRETE);
      out.deck.quadFace(lo(Tr0), lo(Tr1), Tr1, Tr0, bottomCol, Rh, CONCRETE);
      if (!embank) {
        // chamfered box girder
        const inset = (l: Vec3, r: Vec3, f: number) => v3(l.x + (r.x - l.x) * f, l.y + (r.y - l.y) * f - thick - 1.3, l.z + (r.z - l.z) * f);
        const g = [inset(Tl0, Tr0, 0.22), inset(Tl0, Tr0, 0.78), inset(Tl1, Tr1, 0.78), inset(Tl1, Tr1, 0.22)];
        const c = mul(CONCRETE, 0.7), dn = v3(0, -1, 0);
        out.deck.quadFace(lo(Tl0), g[0], g[3], lo(Tl1), c, dn);
        out.deck.quadFace(g[0], g[1], g[2], g[3], mul(c, 0.85), dn);
        out.deck.quadFace(g[1], lo(Tr0), lo(Tr1), g[2], c, dn);
        if (!t.isSolid(i - 1)) out.deck.quadFace(lo(Tl0), lo(Tr0), g[1], g[0], c, v3(-A.tangent.x, 0, -A.tangent.z));
        if (!t.isSolid(i + 1) || (i === t.segCount - 1 && !t.ribbon.closed)) out.deck.quadFace(lo(Tl1), lo(Tr1), g[2], g[3], c, v3(B.tangent.x, 0, B.tangent.z));

        if (A.s - pillarS > 40 || (!t.isSolid(i - 1) && A.s - pillarS > 6)) {
          pillarS = A.s;
          const cTop = up(inset(Tl0, Tr0, 0.5), 0.3);
          const heading = Math.atan2(-A.tangent.x, -A.tangent.z);
          const half = Math.hypot(Tl0.x - Tr0.x, Tl0.z - Tr0.z) / 2;
          const nP = Math.max(1, Math.round(half / 8));
          const f = frame(cTop, heading);
          const under = occ.below(cTop.x, cTop.z, half * 0.6, cTop.y, skip);
          if (under === null) {
            out.deck.box(f, -half * 0.6, -1.6, -1.3, half * 0.6, 0.6, 1.3, mul(CONCRETE, 0.75));
            for (let p = 0; p < nP; p++) {
              const x = nP === 1 ? 0 : (p / (nP - 1) - 0.5) * half * 0.9;
              const foot = fp(f, x, 0, 0);
              foot.y = base - 1;
              const h = cTop.y - 1.5 - foot.y;
              const r = clamp((half * 0.15) / Math.sqrt(nP), 1.2, 2.8);
              out.deck.cyl(foot, r, r, Math.max(0.1, h), CONCRETE, 8, 0.5, false);
              out.deck.cyl(foot, r * 1.7, r * 1.6, 1.8, mul(CONCRETE, 0.6), 8, 0.8, true);
            }
          }
        }
      }
      // end caps at gaps and open ends
      const capEnd = (l: Vec3, r: Vec3, dir: Vec3, gap: boolean, cliff: number) => {
        const foot = (p: Vec3) => (cliff > thick && !embank ? up(p, -cliff - thick) : lo(p));
        out.deck.quadFace(foot(l), foot(r), r, l, bottomCol, dir, CONCRETE);
        if (gap) {
          out.marks.cur.aC = [0, 0, 5, 99];
          out.marks.cur.aB = [0, 0, 0, 50];
          const w = Math.hypot(l.x - r.x, l.z - r.z);
          const nl = Math.hypot(dir.x, dir.z) || 1;
          const n = v3(dir.x / nl, 0, dir.z / nl);
          const off = (p: Vec3, dy: number) => up(add(p, n, 0.04), dy);
          const hband = Math.min(thick, 1.0);
          const V = (p: Vec3, u: number) => { out.marks.cur.aA = [u, 0, 1, KIND_HAZARD]; return out.marks.vert(p, n, WHITE); };
          const a = V(off(l, 0), 0);
          V(off(r, 0), w); V(off(r, -hband), w); V(off(l, -hband), 0);
          const e1 = v3(r.x - l.x, 0, r.z - l.z);
          // (r-l) x (0,-h,0) = (e1.z*h, 0, -e1.x*h)
          if (e1.z * n.x - e1.x * n.z > 0) out.marks.idx.push(a, a + 1, a + 2, a, a + 2, a + 3);
          else out.marks.idx.push(a, a + 2, a + 1, a, a + 3, a + 2);
        }
      };
      const before = t.isSolid(i - 1);
      const after = t.isSolid(i + 1);
      if (!before) capEnd(Tl0, Tr0, v3(-A.tangent.x, 0, -A.tangent.z), false, dropBefore);
      if (!after) capEnd(Tl1, Tr1, v3(B.tangent.x, 0, B.tangent.z), t.ribbon.closed || i < t.segCount - 1, dropAfter);
    }

    // ---- walls
    for (const sd of [1, -1]) {
      let run: { o: Vec3; out: Vec3 }[] = [];
      let segs: number[] = [];
      let ss: number[] = [];
      const flush = () => {
        if (segs.length) buildWallRun(out.walls, out.fence, run, ss, wallH, false, (k) => Math.max(kl[segs[k]], kr[segs[k]]) > 0.5);
        ss = [];
        run = [];
        segs = [];
      };
      const F = (S: RoadSample) => {
        const l = hLeft(S);
        return { o: at(S, sd * outer(S, sd)), out: v3(l.x * sd, 0, l.z * sd) };
      };
      for (let i = 0; i < t.segCount; i++) {
        if (t.solid(i) && t.wall(i, sd)) {
          if (!segs.length) { run.push(F(t.sm[i])); ss.push(t.sm[i].s); }
          const nf = F(t.sm[(i + 1) % t.n]), ns = t.segEndS(i);
          const n = run.length;
          if (n > 1 && Math.floor(ss[n - 2] / 5) === Math.floor(ss[n - 1] / 5) && ns - ss[n - 2] < 11) {
            // Merge collinear spans inside one colour band.
            const a = run[n - 2].o, m = run[n - 1].o, f = (ss[n - 1] - ss[n - 2]) / (ns - ss[n - 2]);
            const err = Math.hypot(a.x + (nf.o.x - a.x) * f - m.x, a.y + (nf.o.y - a.y) * f - m.y, a.z + (nf.o.z - a.z) * f - m.z);
            if (err < 0.02 && segs[n - 2] === t.wrap(i - 1)) { run[n - 1] = nf; ss[n - 1] = ns; continue; }
          }
          ss.push(ns);
          run.push(nf);
          segs.push(i);
        } else flush();
      }
      flush();
    }
  }
  return out;
}
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
