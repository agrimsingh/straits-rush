// Lays the modules along every barrier line this system dresses.
import { Ctx } from '../../ctx';
import { add, cross, dot, len, lerp3, lin, mul, norm, rng, sub, UP, type V3 } from '../../geo';
import type { Inst } from './draw';
import type { Pack } from './pack';
import { guardFor, guardRun, type Guard, type Impact } from './impact';
import { layoutLater } from './later';
import { layoutDeck } from './deck';
import { CROWDS, lightAt, zoneAt, zoneGain, type Kind } from './plan';
import { early as mine, type Cue, type Host, type Record as Rec, type Station } from './record';

export interface Look {
  gain: number; board: number; metal: number; glow: number; sat: number; occ: number; mesh: number; wire: number;
  /** Light levels per stretch. */
  raffles: number; esplanade: number; rest: number;
  /** Units faced with boards out of every six. */
  faced: number;
  /** Hang banners where the plan allows. */
  banners: boolean;
  /** Blocks carry boards in place of red bands. */
  printed: boolean;
  fence: boolean;
  shade: number;
  /** Later spans: dress them, dress them for race day, and their light. */
  later: boolean; rich: boolean; late: number; floor: number; ref: number;
  /** Impact hardware, which also brings in the causeway and the gaps; empty keeps the earlier blocks. */
  impact: Impact;
  /** Light on the causeway. */
  deck: number;
}

const BASE: Look = { gain: 1, board: 1.15, metal: 1, glow: 1, sat: 0.95, occ: 1, mesh: 0.9, wire: 1.0, raffles: 1.7, esplanade: 1.25, rest: 1.2, faced: 3, banners: false, printed: false, fence: true, shade: 0.55, later: true, rich: false, late: 1.25, floor: 0.5, ref: 1.25, impact: 'mix', deck: 1.15 };
export const LOOKS: Record<string, Look> = {
  street: BASE,
  race: { ...BASE, faced: 6, printed: true, banners: true },
  event: { ...BASE, rich: true },
  tyres: { ...BASE, impact: 'tyres' },
  /** The earlier blocks, without the causeway and the gaps. */
  prev: { ...BASE, impact: '' },
  /** Only the first span. */
  first: { ...BASE, later: false, impact: '' },
};
export const LAYOUT_KEYS = ['raffles', 'esplanade', 'rest', 'faced', 'banners', 'printed', 'fence', 'shade', 'later', 'rich', 'late', 'floor', 'ref', 'impact', 'deck'] as const;

/** Impact hardware of each corner of the first span, by where its zone starts. */
const GUARDS: Record<number, [Guard, number]> = {
  226: ['skin', 0], 420: ['abs', 0], 480: ['belt', 0], 507: ['abs', 0], 525: ['abs', 0], 529: ['abs', 0], 580: ['tyre', 1], 606: ['belt', 0], 664: ['skin', 9],
};

const CONC = lin(0xa9a59e), PALE = lin(0xc4c3bf), GREY = lin(0xb4b4b0), RED = lin(0xa82c22), MARK = lin(0xa8231c);
const CUE = lin(0x7a58e8), AMBER = lin(0xffa020), GREEN = lin(0x30d060);
const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/** A line of barrier resampled by true length. */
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

type O = Omit<Inst, 'model' | 'a' | 'd'>;
interface Unit { A: Station; B: Station; s: number; side: number; kind: Kind; fenced: boolean; o: O; shift: number }

export function layout(rec: Rec, pack: Pack, look: Look, hosts: Host[]): Inst[] {
  const ctx = rec.ctx, pi = ctx.paths[0]!, LAP = pi.p.length, out: Inst[] = [];
  const wrap = (s: number) => ((s % LAP) + LAP) % LAP;
  const size = (m: string) => pack.models[m]!.size[0];
  const light = (s: number, side: number) => lightAt(s, side) * zoneGain(s, look);

  /** Place a module from A to B with its face toward the road. */
  const put = (model: string, A: V3, B: V3, outward: V3, o: O) => {
    const fwd = dot(cross(outward, UP), sub(B, A)) > 0;
    out.push({ model, a: fwd ? A : B, d: fwd ? sub(B, A) : sub(A, B), ...o });
  };
  const rigid = (model: string, P: V3, dir: V3, outward: V3, o: O) => put(model, P, add(P, norm([dir[0], 0, dir[2]]), size(model)), outward, o);
  const up = (p: V3, h: number): V3 => [p[0], p[1] + h, p[2]];

  // Join touching runs.
  const lines: { line: Line; side: number; kind: string }[] = [];
  const edges = [...rec.edges].sort((a, b) => a.side - b.side || a.st[0]!.v - b.st[0]!.v);
  let cur: (typeof edges)[0] | null = null;
  const close = () => {
    if (!cur) return;
    const e = cur; cur = null;
    let part: Station[] = [];
    const flush = () => {
      if (part.length > 1) { const line = new Line(part); if (line.L > 1.2) lines.push({ line, side: e.side, kind: e.kind }); }
      part = [];
    };
    for (const s of e.st) { if (e.kind === 'raffles' || mine(wrap(Math.min(s.v, e.st[e.st.length - 1]!.v - 0.01)))) part.push(s); else flush(); }
    flush();
  };
  for (const e of edges) {
    const last = cur?.st[cur.st.length - 1];
    if (cur && last && cur.side === e.side && len(sub(last.o, e.st[0]!.o)) < 0.3) {
      const off = last.v - e.st[0]!.v;
      cur.st.push(...e.st.slice(1).map((s) => ({ ...s, v: s.v + off })));
    } else { close(); cur = { ...e, st: [...e.st] }; }
  }
  close();
  const own = hosts.filter((h) => !h.deck);
  for (const h of own) for (const side of [1, -1]) {
    const st: Station[] = [];
    for (let v = 480; v <= 780; v += 2) { const o = h.out(v, side, 0), q = h.out(v, side, 1); st.push({ o, out: norm([q[0] - o[0], 0, q[2] - o[2]]), v }); }
    lines.push({ line: new Line(st), side, kind: 'host' });
  }

  const cues: Cue[] = [...rec.cues, ...own.flatMap((h) => h.cues)];
  const nearCue = (s: number, side: number, r: number) => cues.some((c) => c.side === side && Math.abs(c.s - s) < r);
  const crowd = (s: number, side: number) => CROWDS.some(([a, b, k]) => k === side && s > a - 6 && s < b + 6)
    || ctx.spectators.some((c) => c.side === side && c.kind !== 'marshal' && c.path === pi.p.id && s > Math.min(c.s0, c.s1) - 8 && s < Math.max(c.s0, c.s1) + 8);

  const units: Unit[] = [];
  const ends: { p: V3; dir: V3; out: V3; u: Unit }[] = [];

  for (const R of lines) {
    const { line, side } = R, L = line.L;
    // Shorter units through tight bends.
    const cuts = [0];
    for (let d = 0; d < L - 0.01;) {
      const k = Math.abs(ctx.frameAt(pi, line.at(d).v).curvature), step = k > 0.03 ? 3 : k > 0.018 ? 3.5 : 4;
      d += step; if (L - d < step * 0.5) d = L; cuts.push(Math.min(d, L));
    }
    const scale = L / cuts[cuts.length - 1]!;
    const n = cuts.length - 1, r = rng(Math.floor(line.st[0]!.v * 7 + side + 11));
    let prev: Unit | null = null;
    let run: { a: number; b: number; z: number; kind: Kind } | null = null;
    const flush = () => {
      if (!run) return;
      const [want, board] = GUARDS[run.z] ?? ['abs', 4], guard = look.printed ? 'skin' : guardFor(look.impact, want);
      const alone = run.kind === 'front';
      guardRun(out, { at: (d) => line.at(d), d0: run.a, d1: run.b, guard, board, r, shade: look.shade, rear: false, shift: alone ? 0.3 : guard === 'belt' || guard === 'tyre' ? 0.08 : 0.02, light: (d) => light(wrap(line.at(d).v), side) });
      run = null;
    };
    for (let i = 0; i < n; i++) {
      const a = cuts[i]! * scale, b = cuts[i + 1]! * scale, A = line.at(a), B = line.at(b), M = line.at((a + b) / 2), s = wrap(M.v);
      const Z = zoneAt(s, side), kind: Kind = Z?.kind ?? 'wall', list = Z?.b?.length ? Z.b : [0, 5, 9];
      const j = Math.floor((s - (Z?.s0 ?? 0)) / 4), grp = Math.floor(j / 6);
      const board = list[(grp + (side > 0 || Z?.side ? 0 : 1)) % list.length]!;
      const o: O = { tint: mul(CONC, 0.9 + r() * 0.16), tint2: MARK, board, light: light(s, side) };
      const shift = Z?.e ?? 0, P = add(A.o, A.out, shift), Q = add(B.o, B.out, shift);
      const jog = (r() - 0.5) * 0.03, v = Math.floor(r() * 3);
      const blocks = kind === 'blocks' || kind === 'grey' || kind === 'front';
      const faced = kind === 'boards' || (kind === 'wall' && j % 6 < look.faced);

      if (kind === 'para') put(j % 8 < Math.min(5, look.faced + 1) ? 'paraB' : 'para', P, Q, M.out, { ...o, tint: mul(PALE, 0.9 + r() * 0.12), tint2: AMBER, k: 1.6 });
      else if (kind !== 'front') put(faced ? `faced${v % 2}` : `wall${v}`, add(P, A.out, jog), add(Q, B.out, jog), M.out, o);
      if (blocks && look.impact) {
        const z = Z?.s0 ?? 0;
        if (run && run.z !== z) flush();
        if (run) run.b = b; else run = { a, b, z, kind };
      } else flush();
      if (blocks && !look.impact) {
        const printed = kind === 'grey' || (kind === 'blocks' && look.printed);
        const red = Math.floor(j / 2) % 2 === 0;
        const tint = mul(printed || !red ? GREY : RED, 0.92 + r() * 0.12);
        put(printed && j % 4 < 3 ? 'tecB' : 'tec', P, Q, M.out, { ...o, tint, board: [4, 11, 0, 1][Math.floor(s / 60) % 4]! });
      }
      const foot = blocks ? -0.56 : 0;
      if (look.shade > 0 && !(blocks && look.impact)) put('shade', up(add(P, A.out, foot), 0.09), up(add(Q, B.out, foot), 0.09), M.out, { ...o, k: look.shade });

      const q = ctx.frameAt(pi, s), idx = ctx.idx(pi, s), behind = add(M.o, M.out, 1);
      const host = R.kind === 'host' || R.kind === 'raffles';
      const fenced = look.fence && !Z?.open && kind !== 'front' && (host || (q.style !== 'underpass' && !(side > 0 ? pi.openL[idx] : pi.openR[idx]) && !ctx.opts.site?.inBuilding?.(behind[0], behind[2], 0.5)));
      const drop = kind === 'para' ? -0.14 : 0;
      if (fenced) {
        const FA = up(P, drop), FB = up(Q, drop), busy = nearCue(s, side, 5);
        const hang = look.banners && Z?.hang && !busy && !crowd(s, side) && j % 8 < 5;
        const f = hang ? 'fenceB' : !busy && j % 23 === 9 && !crowd(s, side) ? 'fenceM' : !busy && j % 6 === 2 ? 'fenceP' : 'fence';
        put(f, FA, FB, M.out, { ...o, board: hang ? Z!.hang![Math.floor(j / 8) % Z!.hang!.length]! : board, tint2: f === 'fenceM' ? GREEN : MARK, k: 1.2 });
        put('fenceMesh', FA, FB, M.out, o);
      }
      const u: Unit = { A, B, s, side, kind, fenced, o, shift };
      units.push(u);
      const cls = (k: Kind) => (k === 'blocks' || k === 'grey' ? 'b' : k === 'front' ? 'f' : k === 'para' ? 'p' : 'w');
      if (!prev) ends.push({ p: P, dir: sub(A.o, B.o), out: A.out, u });
      else if (cls(prev.kind) !== cls(kind)) {
        ends.push({ p: add(prev.B.o, prev.B.out, prev.shift), dir: sub(prev.B.o, prev.A.o), out: prev.B.out, u: prev });
        ends.push({ p: P, dir: sub(A.o, B.o), out: A.out, u });
      }
      if (i === n - 1) ends.push({ p: Q, dir: sub(B.o, A.o), out: B.out, u });
      prev = u;
    }
    flush();
  }
  // Close ends.
  for (const e of ends) {
    const k = e.u.kind, blocks = k === 'blocks' || k === 'grey' || k === 'front';
    const next = ends.find((f) => f !== e && len(sub(f.p, e.p)) < 1.5);
    const nextBlocks = next && (next.u.kind === 'blocks' || next.u.kind === 'grey' || next.u.kind === 'front');
    const fwd = dot(cross(e.out, UP), e.dir) > 0;
    if (blocks && !nextBlocks && !look.impact) rigid('tecCap', e.p, e.dir, e.out, { ...e.u.o, tint: GREY });
    if (k !== 'front' && (!next || next.u.kind === 'front')) {
      rigid('wallCap', e.p, e.dir, e.out, { ...e.u.o, sy: k === 'para' ? 0.86 : 1 });
      if (fwd) rigid('endCap', e.p, e.dir, e.out, e.u.o);
    }
    if (e.u.fenced && fwd && !next?.u.fenced) rigid('post', e.p, e.dir, e.out, e.u.o);
  }

  // Race cues stand on the wall, turned a little toward oncoming drivers.
  for (const c of cues) {
    let best: Unit | null = null, bd = 6;
    for (const u of units) if (u.side === c.side && Math.abs(u.s - c.s) < bd) { bd = Math.abs(u.s - c.s); best = u; }
    if (!best) continue;
    const brake = c.cell >= 16, model = brake ? 'brake' : 'chev';
    const t = Math.min(1, Math.max(0, (c.s - wrap(best.A.v)) / Math.max(0.5, best.B.v - best.A.v)));
    const base = lerp3(best.A.o, best.B.o, t), o = norm([best.A.out[0], 0, best.A.out[2]]);
    const along = norm([best.B.o[0] - best.A.o[0], 0, best.B.o[2] - best.A.o[2]]);
    const turn = brake ? 0.8 : 0.35;
    const face = norm(add(mul(o, -Math.cos(turn)), along, -Math.sin(turn)));
    const x = cross(UP, face), w = size(model);
    const front = best.kind === 'front';
    const p = add(up(base, brake ? 0.1 : 0), o, best.shift + (front ? -0.3 : 0.15));
    out.push({ model, a: p, d: mul(x, w), tint: CONC, tint2: AMBER, board: c.cell, light: zoneGain(c.s, look) * (brake ? 0.8 : 1.1), k: 3 * zoneGain(c.s, look) });
  }

  // Grind rails become low concrete dividers.
  const rails = [...rec.rails].sort((a, b) => a.s0 - b.s0);
  const whole: { pts: V3[]; s0: number; s1: number }[] = [];
  for (const r of rails) {
    const l = whole[whole.length - 1];
    if (l && Math.abs(l.s1 - r.s0) < 1) { l.pts.push(...r.pts.slice(1)); l.s1 = r.s1; } else whole.push({ pts: [...r.pts], s0: r.s0, s1: r.s1 });
  }
  for (const rail of whole) {
    const P = rail.pts, m = P.length - 1, total = rail.s1 - rail.s0, n = Math.max(1, Math.round(total / 2.5));
    const at = (t: number) => { const f = Math.min(m - 1e-6, t * m), i = Math.floor(f); return lerp3(P[i]!, P[i + 1]!, f - i); };
    const ground = (p: V3, s: number) => { const q = ctx.frameAt(pi, s), d = -(p[0] - q.pos.x) * Math.cos(q.heading) + (p[2] - q.pos.z) * Math.sin(q.heading); return Ctx.pt(q, d)[1]; };
    for (let i = 0; i < n; i++) {
      const s0 = rail.s0 + (total * i) / n, s1 = rail.s0 + (total * (i + 1)) / n, A = at(i / n), B = at((i + 1) / n);
      if (!ctx.frameAt(pi, s0).solid) continue;
      const ga = ground(A, s0), gb = ground(B, s1), top = 0.03, h = Math.max(0.15, (A[1] - ga + B[1] - gb) / 2 + top - 0.06);
      const end = i === 0 || i === n - 1, d = sub(B, A), flat: V3 = [d[0], gb - ga, d[2]];
      const o: O = { tint: mul(lin(0xc4c0ba), 0.9 + 0.16 * hash(Math.round(s0))), tint2: CUE, light: light(s0, 0) * 1.15, both: true, k: 1.3 * zoneGain(s0, look) };
      const G: V3 = [A[0], ga, A[2]], sz = end ? 0.8 : 1;
      out.push({ model: end ? 'spineE' : 'spine', a: G, d: flat, sy: h, sz, ...o });
      out.push({ model: 'head', a: up(G, h + 0.06), d: flat, ...o });
      if (look.shade > 0) out.push({ model: 'shade2', a: up(G, 0.08), d: flat, sz, ...o, k: look.shade });
      const dir = norm([d[0], 0, d[2]]);
      if (i === 0) {
        out.push({ model: 'spineCap', a: add(G, dir, 0.015), d: mul(dir, -0.1), sy: h, sz, ...o });
        out.push({ model: 'beacon', a: up(add(G, dir, 0.5), h + 0.06), d: mul(dir, 0.2), ...o, k: o.k! * 1.4 });
      }
      if (i === n - 1) out.push({ model: 'spineCap', a: add([B[0], gb, B[2]], dir, -0.015), d: mul(dir, 0.1), sy: h, sz, ...o });
    }
  }
  if (look.later) for (const i of layoutLater(rec, pack, look)) out.push(i);
  if (look.impact) for (const h of hosts) if (h.deck) for (const i of layoutDeck(h, pack, look)) out.push(i);
  return out;
}
