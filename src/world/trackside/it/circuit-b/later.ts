// Lays the modules along the later stretches: the flyover and Temasek turn, Raffles Boulevard under the viaduct,
// the cut beside them, the home straight, and the gaps other systems leave.
import { Ctx, type PathInfo } from '../../ctx';
import { add, cross, dot, len, lerp3, lin, mul, norm, rng, sub, UP, type V3 } from '../../geo';
import type { Inst } from './draw';
import type { Look } from './layout';
import type { Pack } from './pack';
import { guardFor, guardRun, type Guard } from './impact';
import { FLYER, GAPS, LATER, type Edge, type Record as Rec, type Station } from './record';

type Kind = 'wall' | 'cast' | 'para' | 'blocks' | 'deep';
interface Zone {
  s0: number; s1: number; side: number; kind: Kind; b?: number[];
  /** Straight fence without the cranked top. */
  flat?: boolean;
  /** Banners on the fence, in the dressed look. */
  hang?: number[];
  /** Colour pattern of the blocks. */
  mix?: 'band' | 'rear';
  /** Impact hardware that replaces the blocks. */
  g?: Guard; sb?: number;
}

// Cells: 0 blue, 1 green, 2 red, 3 yellow, 4 navy, 5 white/blue, 6 white/red, 7 green, 8 white/teal, 9 teal, 10 burgundy, 11 charcoal.
const z = (s0: number, s1: number, side: number, kind: Kind, b?: number[], o: Partial<Zone> = {}): Zone => ({ s0, s1, side, kind, b, ...o });

const ZONES: Zone[] = [
  // Landing off the water.
  z(1940, 2000, 1, 'blocks', [0], { g: 'belt' }), z(1940, 2000, -1, 'blocks', [9], { g: 'abs' }),
  // Off the Bayfront bridge onto the flyover.
  z(3530, 3588, 0, 'para', [9, 0, 5]),
  // Temasek Avenue: red and pale barriers down the left, as photographed during setup.
  z(3588, 3636, 1, 'wall', [0, 8], { hang: [4] }), z(3636, 3700, 1, 'blocks', [11], { mix: 'band', g: 'skin', sb: 0 }), z(3700, 3736, 1, 'wall', [1, 5]),
  z(3588, 3640, -1, 'wall', [10, 5], { hang: [1] }), z(3640, 3690, -1, 'wall', [0, 3]),
  // Temasek turn.
  z(3736, 3826, 1, 'deep', [4, 11], { mix: 'rear', g: 'abs' }),
  z(3715, 3772, -1, 'wall', [7, 0]), z(3772, 3830, -1, 'wall', [9, 8]),
  // Raffles Boulevard under the viaduct: pale cast walls under fencing.
  z(3826, 3870, 1, 'cast', [4], { flat: true }), z(3870, 3910, 1, 'cast', [9], { flat: true }), z(3910, 3960, 1, 'blocks', [11], { flat: true, mix: 'band', g: 'belt' }),
  z(3830, 3876, -1, 'cast', [1], { flat: true }), z(3876, 3960, -1, 'cast', [2], { flat: true }),
  // Home straight, leading into the start.
  z(4360, 4420, 1, 'wall', [2, 5]), z(4420, 4468, 1, 'wall', [0, 3]), z(4468, 4516, 1, 'wall', [7, 8]), z(4516, 4560, 1, 'wall', [0, 5]),
  z(4360, 4420, -1, 'wall', [1, 8]), z(4420, 4468, -1, 'wall', [9, 6]), z(4468, 4516, -1, 'wall', [4, 3]), z(4516, 4560, -1, 'wall', [10, 6]),
];
/** Along the cut, in its own metres. */
const CUT: Zone[] = [
  z(-10, 50, -1, 'wall', [0, 3]), z(50, 100, -1, 'blocks', [11], { mix: 'band', g: 'tyre' }), z(100, 220, -1, 'cast', [4]),
  z(-10, 220, 1, 'cast', [9]),
];
const PLAZA: Zone[] = [
  z(-10, 60, -1, 'wall', [9, 5]), z(60, 110, -1, 'blocks', [0], { g: 'skin' }), z(110, 200, -1, 'wall', [4, 8]),
  z(-10, 200, 1, 'wall', [1, 8]),
];

const CONC = lin(0xa9a59e), CAST = lin(0xc2c0ba), PALE = lin(0xc4c3bf), GREY = lin(0xb0b0ac), RED = lin(0x9c2c24), MARK = lin(0xa8231c);
const AMBER = lin(0xffa020), GREEN = lin(0x30d060);

class Line {
  acc: number[] = [0];
  constructor(readonly st: Station[]) { for (let i = 1; i < st.length; i++) this.acc.push(this.acc[i - 1]! + Math.hypot(st[i]!.o[0] - st[i - 1]!.o[0], st[i]!.o[2] - st[i - 1]!.o[2])); }
  get L() { return this.acc[this.acc.length - 1]!; }
  at(d: number): Station {
    let lo = 0, hi = this.acc.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.acc[m]! <= d) lo = m; else hi = m; }
    const A = this.st[lo]!, B = this.st[hi]!, t = Math.min(1, Math.max(0, (d - this.acc[lo]!) / Math.max(1e-6, this.acc[hi]! - this.acc[lo]!)));
    return { o: lerp3(A.o, B.o, t), out: norm(lerp3(A.out, B.out, t)), v: A.v + (B.v - A.v) * t };
  }
}

interface Lamp { p: V3; d: V3; r2: number; I: number; co: number }

/** The spots and fittings the kit bakes its light from. */
function lamps(ctx: Ctx): Lamp[] {
  const co = (c: number) => Math.min(0.97, Math.max(-0.4, Math.cos(c)));
  const out: Lamp[] = [];
  for (const l of ctx.lights) if (l.direction) out.push({ p: [l.position.x, l.position.y, l.position.z], d: [l.direction.x, l.direction.y, l.direction.z], r2: l.range ** 2, I: l.intensity * (l.range <= 30 ? 1.7 : 1), co: co(l.cone ?? 0.9) });
  for (const f of ctx.fixtures) {
    const v = sub(f.to, f.p), d2 = dot(v, v), d = norm(v), r2 = f.r * f.r, w = Math.max(0.2, (1 - (d2 / r2) ** 2) ** 2);
    out.push({ p: f.p, d, r2, I: (f.lux * (d2 + 0.0081 * r2)) / (w * Math.max(0.4, -d[1])), co: co(f.cone) });
  }
  return out;
}

/** Light reaching a wall face. */
function gather(all: Lamp[], p: V3, n: V3): number {
  let e = 0;
  for (const l of all) {
    let x = l.p[0] - p[0], y = l.p[1] - p[1] - 0.6, w = l.p[2] - p[2];
    const r2 = x * x + y * y + w * w;
    if (r2 > l.r2) continue;
    const r = Math.sqrt(r2) || 1; x /= r; y /= r; w /= r;
    const spot = Math.min(1, Math.max(0, (-(x * l.d[0] + y * l.d[1] + w * l.d[2]) - l.co) / 0.3));
    if (!spot) continue;
    const k = (l.I * spot * (1 - (r2 / l.r2) ** 2) ** 2) / (r2 + 0.0081 * l.r2);
    e += k * (0.35 + 0.65 * Math.min(1, Math.max(0, x * n[0] + w * n[2] + y * 0.3)));
  }
  return e;
}

type O = Omit<Inst, 'model' | 'a' | 'd'>;
interface Unit { A: Station; B: Station; s: number; side: number; path: number; kind: Kind; fence: '' | 'tall' | 'flat'; o: O; back: number }

export function layoutLater(rec: Rec, pack: Pack, look: Look): Inst[] {
  const ctx = rec.ctx, main = ctx.paths[0]!, out: Inst[] = [];
  const size = (m: string) => pack.models[m]!.size[0];
  const rich = look.rich, all = lamps(ctx);
  const put = (model: string, A: V3, B: V3, outward: V3, o: O) => {
    const fwd = dot(cross(outward, UP), sub(B, A)) > 0;
    out.push({ model, a: fwd ? A : B, d: fwd ? sub(B, A) : sub(A, B), ...o });
  };
  const rigid = (model: string, P: V3, dir: V3, outward: V3, o: O) => put(model, P, add(P, norm([dir[0], 0, dir[2]]), size(model)), outward, o);
  const up = (p: V3, h: number): V3 => [p[0], p[1] + h, p[2]];
  const flat = (v: V3): V3 => norm([v[0], 0, v[2]]);

  // Join touching runs of each path and side.
  const lines: { line: Line; side: number; path: number }[] = [];
  const fresh = !!look.impact;
  const noses = fresh ? [...rec.late.noses, ...rec.gaps.noses] : rec.late.noses;
  const edges = [...rec.late.edges, ...(fresh ? rec.gaps.edges : [])].sort((a, b) => (a.path ?? 0) - (b.path ?? 0) || a.side - b.side || a.st[0]!.v - b.st[0]!.v);
  let cur: Edge | null = null, cur0: Edge | null = null;
  const close = () => {
    if (!cur) return;
    const e = cur, path = e.path ?? 0, v0 = e.st[0]!.v, gap = path ? undefined : GAPS.find(([a, b]) => v0 < b && e.st[e.st.length - 1]!.v > a && (v0 < 3000 || e.st[e.st.length - 1]!.v <= 4374));
    const from = path ? -Infinity : gap ? gap[0] - 1 : LATER[0]![0]; cur = null;
    const to = path || !fresh ? Infinity : gap ? gap[1] : v0 < 4000 ? FLYER + 0.5 : Infinity;
    let part: Station[] = [];
    const flush = () => { if (part.length > 1) { const line = new Line(part); if (line.L > 1.2) lines.push({ line, side: e.side, path }); } part = []; };
    for (const s of e.st) { if (s.v >= from && s.v <= to) part.push(s); else flush(); }
    flush();
  };
  for (const e of edges) {
    const last = cur?.st[cur.st.length - 1];
    if (cur && last && cur.side === e.side && cur.path === e.path && rec.gaps.edges.includes(cur0!) === rec.gaps.edges.includes(e) && len(sub(last.o, e.st[0]!.o)) < 0.3) cur.st.push(...e.st.slice(1));
    else { close(); cur = { ...e, st: [...e.st] }; cur0 = e; }
  }
  close();

  // The first board on the cut would stand in the fork.
  const cues = [...rec.late.cues.filter((c) => !c.path || c.s > 75), ...(fresh ? rec.gaps.cues : [])];
  const nearCue = (path: number, s: number, side: number, r: number) => cues.some((c) => (c.path ?? 0) === path && c.side === side && Math.abs(c.s - s) < r);
  const spots = (pi: PathInfo, s: number, side: number, marshal: boolean, r: number) =>
    ctx.spectators.some((c) => c.side === side && (c.kind === 'marshal') === marshal && (c.path === pi.p.id || (marshal && !c.path && pi === main)) && s > Math.min(c.s0, c.s1) - r && s < Math.max(c.s0, c.s1) + r);
  const nearNose = (p: V3, r: number) => noses.some((n) => Math.hypot(n.c[0] - p[0], n.c[2] - p[2]) < r);
  const posts = ctx.marks.filter((m) => m.kind === 'sign' && m.r === 0.4);
  const nearPost = (p: V3) => posts.some((m) => Math.hypot(m.x - p[0], m.z - p[2]) < 3.5);

  const units: Unit[] = [];
  const ends: { p: V3; dir: V3; out: V3; u: Unit }[] = [];

  for (const R of lines) {
    const { line, side, path } = R, L = line.L, pi = ctx.paths[path]!;
    const cuts = [0];
    for (let d = 0; d < L - 0.01;) {
      const k = Math.abs(ctx.frameAt(pi, line.at(d).v).curvature), step = k > 0.03 ? 3 : k > 0.018 ? 3.5 : 4;
      d += step; if (L - d < step * 0.5) d = L; cuts.push(Math.min(d, L));
    }
    const n = cuts.length - 1, r = rng(Math.floor(line.st[0]!.v * 7 + side + 11 + path));
    const at = (i: number) => line.at(cuts[i]!);
    const zone = (s: number) => (path ? (rec.inGap(path) ? PLAZA : CUT) : ZONES).find((q) => (s >= q.s0 || (fresh && !path && q.s0 === 4360 && s > 4340)) && s < q.s1 && (!q.side || q.side === side));

    // Light per unit, evened out along the run.
    const raw: number[] = [];
    for (let i = 0; i < n; i++) { const M = line.at((cuts[i]! + cuts[i + 1]!) / 2); raw.push(gather(all, M.o, mul(flat(M.out), -1))); }
    const lit = (i: number) => {
      let a = 0, w = 0;
      for (let j = -5; j <= 5; j++) { const v = raw[i + j]; if (v !== undefined) { const k = 6 - Math.abs(j); a += v * k; w += k; } }
      return look.late * (look.floor + (1 - look.floor) * Math.min(1.15, Math.sqrt(a / w / look.ref)));
    };

    let prev: Unit | null = null, runStart = 0, runKind: Kind | null = null, runZone: Zone | undefined;
    const kinds: { Z: Zone | undefined; kind: Kind; s: number }[] = [];
    for (let i = 0; i < n; i++) {
      const M = line.at((cuts[i]! + cuts[i + 1]!) / 2), s = M.v, Z = zone(s);
      let kind: Kind = Z?.kind ?? 'wall';
      if ((kind === 'blocks' || kind === 'deep') && (nearNose(M.o, 8) || nearPost(M.o))) kind = 'wall';
      kinds.push({ Z, kind, s });
    }
    const flushBlocks = (i0: number, i1: number, Z: Zone | undefined, kind: Kind) => {
      if (fresh) {
        const deep = kind === 'deep', guard = guardFor(look.impact, Z?.g ?? 'abs'), tyres = guard === 'belt' || guard === 'tyre';
        const lightAt = (d: number) => { let i = i0; while (i < i1 - 1 && cuts[i + 1]! < d) i++; return lit(i); };
        guardRun(out, { at: (d) => line.at(d), d0: cuts[i0]!, d1: cuts[i1]!, guard, shift: deep ? 0.3 : tyres ? 0.15 : 0.05, rear: deep, light: lightAt, board: Z?.sb ?? Z?.b?.[0] ?? 4, r, shade: look.shade });
        return;
      }
      const d0 = cuts[i0]!, d1 = cuts[i1]!, m = Math.max(1, Math.round((d1 - d0) / 1.5)), w = (d1 - d0) / m;
      const deep = kind === 'deep', shift = deep ? 0.3 : 0.1, pattern = Z?.mix ?? 'band';
      const group = Math.max(1, Math.round(4.5 / w));
      for (let k = 0; k < m; k++) {
        const A = line.at(d0 + k * w), B = line.at(d0 + (k + 1) * w), M = line.at(d0 + (k + 0.5) * w);
        let ui = i0; while (ui < i1 - 1 && cuts[ui + 1]! < d0 + (k + 0.5) * w) ui++;
        const g = Math.floor(k / group), printed = rich && !deep && g % 3 === 1 && (g + 1) * group <= m;
        const red = printed ? false : pattern === 'rear' ? [0, 0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0, 1, 1, 1, 1][k % 18] === 1 : Math.floor(k / 3) % 2 === 0;
        const o: O = { tint: mul(red ? RED : GREY, 0.9 + r() * 0.14), tint2: mul(RED, 0.9 + r() * 0.12), light: lit(ui) };
        const jog = shift + (r() - 0.5) * 0.03, P = add(A.o, A.out, jog), Q = add(B.o, B.out, jog);
        put(`blk${Math.floor(r() * 3)}`, P, Q, M.out, { ...o, sy: 0.98 + r() * 0.03 });
        if (deep) put('blkR', add(P, A.out, 0.02), add(Q, B.out, 0.02), M.out, o);
        if (printed && k % group === 0) {
          const C = line.at(d0 + (k + group) * w);
          put('blkB', add(A.o, A.out, shift - 0.02), add(C.o, C.out, shift - 0.02), M.out, { ...o, board: Z?.b?.[0] ?? 11 });
        }
      }
      for (let i = i0; i < i1; i++) {
        const A = at(i), B = at(i + 1), foot = shift - 0.56;
        if (look.shade > 0) put('shade', up(add(A.o, A.out, foot), 0.09), up(add(B.o, B.out, foot), 0.09), A.out, { tint: GREY, tint2: GREY, light: 1, k: look.shade });
      }
    };

    for (let i = 0; i < n; i++) {
      const A = at(i), B = at(i + 1), M = line.at((cuts[i]! + cuts[i + 1]!) / 2), { Z, kind, s } = kinds[i]!;
      const blocks = kind === 'blocks' || kind === 'deep';
      if (blocks && (runKind !== kind || runZone !== Z)) { runStart = i; runKind = kind; runZone = Z; }
      if (blocks && (i === n - 1 || kinds[i + 1]!.kind !== kind || kinds[i + 1]!.Z !== Z)) { flushBlocks(runStart, i + 1, Z, kind); runKind = null; }

      const list = Z?.b?.length ? Z.b : [0, 5, 9];
      const j = Math.floor((s - (Z?.s0 ?? 0) + (s < (Z?.s0 ?? 0) ? 24 : 0)) / 4), grp = Math.floor(j / 6);
      const board = list[(grp + (side > 0 || Z?.side ? 0 : 1)) % list.length]!;
      const light = lit(i);
      const o: O = { tint: mul(CONC, 0.9 + r() * 0.16), tint2: MARK, board, light };
      const jog = (r() - 0.5) * 0.03, v = Math.floor(r() * 3);
      const P = A.o, Q = B.o, Pj = add(P, A.out, jog), Qj = add(Q, B.out, jog);
      const tyres = fresh && blocks && ['belt', 'tyre'].includes(guardFor(look.impact, Z?.g ?? 'abs'));
      const back = kind === 'deep' ? (tyres ? 1.0 : 0.85) : kind === 'blocks' ? (tyres ? 0.17 : 0.12) : 0;

      if (kind === 'para') put(j % 6 < (rich ? 5 : 3) ? 'paraB' : 'para', P, Q, M.out, { ...o, tint: mul(PALE, 0.9 + r() * 0.12), tint2: AMBER, k: 1.4 });
      else if (kind === 'cast') {
        const faced = !path && j % 6 >= 1 && j % 6 < (rich ? 5 : 4) && (rich || grp % 2 === (side > 0 ? 0 : 1));
        put(faced ? `faced${v % 2}` : `cast${v % 2}`, Pj, Qj, M.out, { ...o, tint: mul(CAST, 0.92 + r() * 0.1) });
      } else if (kind !== 'deep') {
        const share = rich ? (grp % 3 === 2 ? 4 : 6) : grp % 2 ? 3 : 4;
        const faced = !blocks && j % 6 < share;
        const sh = tyres ? 0.12 : 0;
        put(faced ? `faced${v % 2}` : `wall${v}`, add(Pj, A.out, sh), add(Qj, B.out, sh), M.out, o);
      }
      if (!blocks && look.shade > 0) put('shade', up(P, 0.09), up(Q, 0.09), M.out, { ...o, k: look.shade });

      const q = ctx.frameAt(pi, s), behind = add(M.o, M.out, back + 1);
      const inner = path && side !== pi.p.branch!.side;
      const clear = !ctx.opts.site?.inBuilding?.(behind[0], behind[2], 0.5) && !nearNose(M.o, 7) && !nearPost(M.o)
        && !ctx.onTrack(behind[0], behind[1], behind[2], 0.6, q, 5) && !(inner && !ctx.clear(add(M.o, M.out, 3), 1, q));
      const fence: Unit['fence'] = !look.fence || !clear ? '' : Z?.flat ? 'flat' : 'tall';
      if (fence) {
        const drop = kind === 'para' ? -0.14 : 0, FA = up(add(P, A.out, back), drop), FB = up(add(Q, B.out, back), drop);
        if (fence === 'flat') { put('fenceS', FA, FB, M.out, o); put('fenceSMesh', FA, FB, M.out, { ...o, k: 0.85 }); }
        else {
          const busy = nearCue(path, s, side, 5), crowd = spots(pi, s, side, false, 8) || s > 4300;
          const gate = !busy && spots(pi, s, side, true, 2);
          const hang = rich && Z?.hang && !busy && !crowd && j % 8 >= 2 && j % 8 < 6;
          const f = gate ? 'fenceG' : hang ? 'fenceB' : !busy && !crowd && j % 23 === 9 ? 'fenceM' : !busy && j % 6 === 2 ? 'fenceP' : 'fence';
          put(f, FA, FB, M.out, { ...o, board: hang ? Z!.hang![0]! : board, tint2: f === 'fenceM' ? GREEN : MARK, k: 1.2 });
          put('fenceMesh', FA, FB, M.out, o);
          if (f === 'fenceP' && q.kind === 'road' && !crowd && ctx.clear(add(M.o, M.out, back + 1.8), 0.5, q)) rigid('stay', FA, sub(Q, P), M.out, o);
        }
      }
      const u: Unit = { A, B, s, side, path, kind, fence, o, back };
      units.push(u);
      const cls = (k: Kind) => (k === 'deep' ? 'd' : k === 'para' ? 'p' : 'w');
      if (!prev) ends.push({ p: P, dir: sub(A.o, B.o), out: A.out, u });
      else if (cls(prev.kind) !== cls(kind)) {
        ends.push({ p: prev.B.o, dir: sub(prev.B.o, prev.A.o), out: prev.B.out, u: prev });
        ends.push({ p: P, dir: sub(A.o, B.o), out: A.out, u });
      }
      if (i === n - 1) ends.push({ p: Q, dir: sub(B.o, A.o), out: B.out, u });
      prev = u;
    }
  }

  // Close ends. Runs that carry on into a neighbouring stretch stay open.
  const start = [1, -1].map((sd) => { const q = ctx.frameAt(main, 0); return Ctx.pt(q, sd * Ctx.edge(q, sd)); });
  const bridge = (fresh ? [3540, 1990, FLYER, 4350] : [3540]).flatMap((s) => [1, -1].map((sd) => { const q = ctx.frameAt(main, s); return Ctx.pt(q, sd * Ctx.edge(q, sd)); }));
  for (const e of ends) {
    const k = e.u.kind, next = ends.find((f) => f !== e && len(sub(f.p, e.p)) < 2);
    const fwd = dot(cross(e.out, UP), e.dir) > 0;
    const joined = [...start, ...bridge].some((p) => len(sub(p, e.p)) < 4);
    if (k !== 'deep' && !joined && (!next || next.u.kind === 'deep')) {
      rigid('wallCap', e.p, e.dir, e.out, { ...e.u.o, sy: k === 'para' ? 0.86 : 1 });
      if (fwd && !nearNose(e.p, 8)) rigid('endCap', e.p, e.dir, e.out, e.u.o);
    }
    if (e.u.fence && fwd && !joined && (!next?.u.fence || next.u.back !== e.u.back)) rigid(e.u.fence === 'flat' ? 'postS' : 'post', up(add(e.p, e.out, e.u.back), k === 'para' ? -0.14 : 0), e.dir, e.out, e.u.o);
  }

  for (const c of cues) {
    let best: Unit | null = null, bd = 6;
    for (const u of units) if (u.path === (c.path ?? 0) && u.side === c.side && Math.abs(u.s - c.s) < bd) { bd = Math.abs(u.s - c.s); best = u; }
    if (!best) continue;
    const brake = c.cell >= 16, model = brake ? 'brake' : 'chev';
    const t = Math.min(1, Math.max(0, (c.s - best.A.v) / Math.max(0.5, best.B.v - best.A.v)));
    const base = lerp3(best.A.o, best.B.o, t), o = flat(best.A.out), along = flat(sub(best.B.o, best.A.o));
    const turn = brake ? 0.8 : c.path ? 0.9 : 0.4;
    const face = norm(add(mul(o, -Math.cos(turn)), along, -Math.sin(turn)));
    const p = add(up(base, best.kind === 'deep' ? 0.25 : brake ? 0.1 : 0), o, best.back + 0.15);
    const g = Math.max(best.o.light, look.late * 0.9);
    out.push({ model, a: p, d: mul(cross(UP, face), size(model)), tint: CONC, tint2: AMBER, board: c.cell, light: g * (brake ? 0.8 : 1.1), k: 3 * g });
  }

  // Crash cushion: two rows of blocks closing to a point ahead of the fork.
  for (const n of noses) {
    const across = cross(n.fwd, UP), light = look.late * 0.95;
    if (fresh) {
      // A wedge of stacked tyres closing the fork.
      const r = rng(Math.round(n.s));
      for (const sd of [1, -1]) {
        const outward = mul(across, -sd), at = (d: number): Station => { const t = d / 5.4; return { o: add(add(n.c, n.fwd, -3 + d), across, sd * (0.0 + t * n.w * 0.75)), out: outward, v: d }; };
        guardRun(out, { at, d0: 0, d1: 5.4, guard: 'tyre', shift: -0.3, rear: false, light: () => light, board: 0, r, shade: 0, ends: false });
      }
      out.push({ model: 'tyreE', a: add(add(n.c, n.fwd, -3.1), across, -0.35), d: mul(n.fwd, 0.1), tint: RED, tint2: GREY, light });
      out.push({ model: 'mast', a: add(n.c, n.fwd, 1.6), d: mul(across, size('mast')), tint: GREY, tint2: AMBER, light, both: true, k: 2.5 });
      continue;
    }
    for (const sd of [1, -1]) {
      const outward = mul(across, -sd), at = (t: number): V3 => add(add(n.c, n.fwd, -3 + t * 5.4), across, sd * (0.05 + t * n.w * 0.8));
      for (let k = 0; k < 4; k++) {
        const A = at(k / 4), B = at((k + 1) / 4);
        put(`blk${k % 3}`, A, B, outward, { tint: k % 2 ? GREY : RED, tint2: RED, light, sy: 0.9 + k * 0.04 });
      }
    }
    out.push({ model: 'mast', a: add(n.c, n.fwd, 1.6), d: mul(across, size('mast')), tint: GREY, tint2: AMBER, light, both: true, k: 2.5 });
  }
  return out;
}
