// The bay course: composite floating ramps and a low edge, drawn with the stunt layer's surfaces.
import { rampHeight, rampProfile } from '../../../../sim/track';
import type { Ramp, TrackSample } from '../../contract';
import { Ctx, type PathInfo } from '../../ctx';
import { Frame, UP, add, cross, hashStr, len, lerp, lerp3, lin, mul, norm, rng, shade, sub, type Geo, type Mat, type V3 } from '../../geo';
import { glow } from '../../props';
import { contact, hash, mirror, trail } from '../../water/parts';
import { M, Pen, arc } from '../stunts/kit';
import type { Out } from '../stunts/ramp';
import type { Lane, keepOut } from '../stunts/water';
import { bayEdge, framedRamp } from './edge';
import type { Fix } from './flag';

/** Weathered harbour colours. */
const C = { red: 0xb04a38, ochre: 0xc8962e, white: 0xd6d4cc, slate: 0x3c4a5a, dark: 0x2e3134, alu: 0xaeb2b6, galv: 0x8c9094 };

/** Moulded pillar buoy with a fender, a pale band and a caged lantern. Returns the lantern height. */
function mark(p: Pen, c: V3, col: number, s: number): number {
  const r = hash(c[0], c[2]), f = Frame.at(c, r * 6.28, s).pitch((r - 0.5) * 0.05);
  const body = shade(M.poly(col, 0.62), 0.94 + r * 0.1), dark = M.rubber(C.dark), steel = M.coat(0x4a4e52), pale = M.mark(C.white, 0.08);
  p.use(0, 0, r * 9);
  p.turn(f, [[0.56, -0.3, 0.6, 0.14, body], [0.65, 0.14, 0.66, 0.2, dark], [0.66, 0.2, 0.65, 0.27, dark], [0.6, 0.27, 0.56, 0.4, body], [0.56, 0.4, 0.34, 0.52, body],
    [0.32, 0.52, 0.26, 0.95, body], [0.27, 0.95, 0.25, 1.12, pale], [0.245, 1.12, 0.21, 1.4, body], [0.21, 1.4, 0.27, 1.42, steel], [0.27, 1.42, 0.27, 1.46, steel], [0.27, 1.46, 0.01, 1.46, steel]], 12);
  if (p.fine) for (let i = 0; i < 4; i++) {
    const k = f.child(0, 0, 0, i * 1.571);
    p.bar(k.p(0.5, 0.42, 0), k.p(0.29, 0.85, 0), 0.06 * s, 0.08 * s, shade(body, 0.85), k.z);
    p.rod(k.p(0.23, 1.46, 0), k.p(0.2, 1.8, 0), 0.022 * s, steel, 4);
  }
  p.turn(f, [[0.11, 1.46, 0.1, 1.68, M.lamp(0xe8d4a8, 0.8)], [0.01, 1.8, 0.24, 1.8, steel], [0.24, 1.8, 0.24, 1.84, steel], [0.24, 1.84, 0.01, 1.9, body]], 10);
  return 1.58 * s;
}

/** Short lamp post on a walkway. */
function post(p: Pen, f: Frame, col: number) {
  const body = M.coat(0x5a5e62, 0.55), tint = M.coat(col, 0.6);
  p.turn(f, [[0.16, 0, 0.16, 0.06, body], [0.16, 0.06, 0.1, 0.1, body], [0.1, 0.1, 0.09, 0.8, body], [0.095, 0.8, 0.092, 1.15, tint], [0.092, 1.15, 0.09, 1.25, M.mark(C.white, 0.08)],
    [0.08, 1.25, 0.08, 1.42, M.lamp(0xe8d4a8, 0.8)], [0.12, 1.42, 0.12, 1.47, body], [0.12, 1.47, 0.01, 1.52, body]], 8);
}

function afloatAt(ctx: Ctx, q: TrackSample, p: V3, margin = -0.3) {
  if (ctx.onTrack(p[0], p[1], p[2], margin, q)) return false;
  const w = ctx.opts.site?.waterAt;
  return !w || w(p[0], p[2]) !== null;
}

/** Frame whose +x points away from the course. */
function edgeFrame(o: V3, dir: V3, side: number) {
  const rt = cross(dir, UP);
  return side > 0 ? new Frame(o, mul(rt, -1), UP, dir) : new Frame(o, rt, UP, mul(dir, -1));
}

/** One stretch of both course edges. */
export function bayLane(ctx: Ctx, lane: Lane, fix: Fix, o: Out, fx: Geo, keep: ReturnType<typeof keepOut>) {
  if (fix === 'quay' || fix === 'cruise') return bayEdge(ctx, lane, fix === 'quay', o, fx, keep);
  const { pi, run } = lane;
  const q0 = pi.p.samples[run[0]!]!, L = (run.length - 1) * pi.p.spacing, wy = q0.pos.y;
  const both = [new Pen(o.near, wy, 1, true), new Pen(o.far, wy, 1, false)];
  const site = ctx.opts.site;
  const clear = (q: TrackSample, p: V3, r: number) => afloatAt(ctx, q, p, r) && !keep.some((k) => Math.hypot(k.x - p[0], k.z - p[2]) < k.r + r) && !site?.inBuilding?.(p[0], p[2], r);
  const corners = (ctx.track.corners ?? []).filter((c) => (c.path ?? 0) === pi.p.index);
  const walk = fix === 'harbour', W = 1.5;

  for (const side of [1, -1]) {
    const col = side > 0 ? C.red : C.ochre;
    const at = (s: number, e = 0) => { const q = ctx.frameAt(pi, q0.s + s); return { q, p: Ctx.pt(q, side * (q.halfWidth + 0.3 + e)) }; };
    const R = rng(Math.floor(q0.s) * 3 + side + 7);
    const unit = 6, n = Math.max(1, Math.round(L / unit)), U = L / n;
    let line: V3[] = [];
    const flush = () => { trail(o.decal, line, walk ? 0.7 : 0.35, walk ? 0.8 : 0.6, walk ? 0.9 : 0.8); line = []; };
    for (let i = 0; i < n; i++) {
      const A = at(i * U), B = at((i + 1) * U), mid = lerp3(A.p, B.p, 0.5), s = q0.s + (i + 0.5) * U;
      if (!afloatAt(ctx, A.q, A.p) || !afloatAt(ctx, B.q, B.p)) { flush(); continue; }
      const dir = norm(sub(B.p, A.p)), l = len(sub(B.p, A.p)), f = edgeFrame(mid, dir, side), k = 0.92 + R() * 0.14;
      const bend = corners.some((c) => c.dir === -side && s > c.s0 - 10 && s < c.apex + 15);
      const gi = Math.round(s / unit), off = walk ? 0.6 : 0.3;
      if (!line.length) line.push(add(A.p, f.x, off));
      line.push(add(B.p, f.x, off));
      const roomy = clear(A.q, at(i * U, W + 0.4).p, 0.5) && clear(B.q, at((i + 1) * U, W + 0.4).p, 0.5);
      const board = bend && roomy && gi % 3 !== 1;
      for (const p of both) {
        p.use(0, 0, (gi % 7) * 1.3);
        if (walk) walkway(p, f, l, roomy ? W : 0.8, col, k, gi, roomy, board, side < 0);
        else boom(p, f, l, col, k, gi, bend, board, side < 0);
      }
      if (gi % (walk ? 5 : 3) !== (walk ? 0 : 1) || board) continue;
      if (walk && roomy) {
        const c = f.p(W - 0.35, 0.45, 1.5);
        for (const p of both) { p.use(); post(p, new Frame(c, f.x, UP, f.z), col); }
        glow(fx, add(c, UP, 1.33), lin(0xe8d4a8), 1.0, 0.4);
      } else {
        const c = f.p(walk ? 0.5 : 1.1, 0, 0), sc = bend ? 1.25 : 1.1;
        let h = 0;
        for (const p of both) h = mark(p, c, col, sc);
        mirror(o.decal, c, 0.55 * sc, h, lin(col), 0.55, 0.25);
        contact(o.decal, Frame.at(c, 0), 0.6 * sc, 0.6 * sc, 1.0, 1.0);
        glow(fx, add(c, UP, h), lin(0xe8d4a8), 1.1, 0.45);
      }
    }
    flush();
  }
}

/** Low chevron board on two legs, its arrows pointing down the course. */
function turnBoard(p: Pen, f: Frame, x: number, y: number, flip: boolean) {
  const g = f.child(x, y, 0, -Math.PI / 2), w = 3.8, h = 0.62, leg = M.steel(C.galv);
  for (const sx of [-1, 1]) p.bar(g.p(sx * 1.2, 0, -0.06), g.p(sx * 1.2, 0.3 + h, -0.06), 0.06, 0.06, leg, g.x);
  p.box(g, 0, 0.3 + h / 2, -0.03, w + 0.08, h + 0.08, 0.05, M.coat(0x3a3d40), 0, true);
  p.panel(g, 0, 0.3 + h / 2, 0.005, w, h, M.arrows(0xd8aa3c, 0.25), flip);
}

/** Narrow floating walkway: grey composite slats in an aluminium frame, rubber fenders and an open steel rail. */
function walkway(p: Pen, f: Frame, l: number, W: number, col: number, k: number, i: number, roomy: boolean, board: boolean, flip: boolean) {
  const hl = l / 2 - 0.05, y = 0.45, alu = M.steel(C.alu, 0.45, 0.45), deck = shade(M.sheet(0x7c7e7e, 0.85), k), hull = M.poly(0x3a3e42, 0.6);
  // Float modules under the frame.
  const nm = p.fine ? 3 : 1;
  for (let j = 0; j < nm; j++) p.box(f, W / 2, 0.02, -hl + ((j + 0.5) * 2 * hl) / nm, W - 0.16, 0.5, (2 * hl) / nm - 0.14, hull, 0.04);
  p.box(f, W / 2, y - 0.1, 0, W, 0.16, hl * 2, alu, 0.02);
  // Deck panels.
  const np = p.fine ? 4 : 1, pl = (2 * hl) / np;
  for (let j = 0; j < np; j++) {
    const z0 = -hl + j * pl + 0.02, z1 = z0 + pl - 0.04, x0 = 0.36, x1 = W - 0.06;
    if (p.fine) p.use(x1 - x0, z1 - z0, i * 1.7 + j);
    p.quad(f.p(x0, y, z1), f.p(x1, y, z1), f.p(x1, y, z0), f.p(x0, y, z0), UP, shade(deck, 0.94 + ((i * 7 + j * 3) % 5) * 0.03), [0, 0, x1 - x0, 0, x1 - x0, z1 - z0, 0, z1 - z0]);
  }
  p.use(0, 0, (i % 7) * 1.3);
  // Painted kerb strip and rubbing strake on the course side.
  const paint = M.coat(i % 2 ? col : C.white, 0.7);
  p.box(f, 0.15, y - 0.1, 0, 0.4, 0.3, hl * 2 - 0.06, paint, 0.03);
  p.box(f, -0.08, y - 0.3, 0, 0.1, 0.12, hl * 2 - 0.2, M.rubber(C.dark));
  if (p.fine) {
    for (const z of [-1.6, 1.6]) p.ring(f.child(-0.2, 0.24, z, Math.PI / 2), 0.25, 0.1, M.rubber());
    p.box(f, W / 2, y + 0.01, hl, 0.5, 0.03, 0.3, M.steel(0x6c7074));
    if (i % 2 === 0) p.box(f, 0.5, y + 0.05, 0, 0.08, 0.1, 0.36, M.coat(0x2a2c2e));
  }
  if (!roomy) return;
  const x = W - 0.1, steel = M.steel(0xa4a8ac, 0.45, 0.45), top = y + 0.95;
  for (const z of [-hl + 0.15, 0, hl - 0.15]) p.rod(f.p(x, y, z), f.p(x, top, z), 0.045, steel, 5);
  p.rod(f.p(x, top, -hl), f.p(x, top, hl), 0.055, steel, 5);
  if (p.fine) for (const h of [0.35, 0.65]) p.rod(f.p(x, y + h, -hl), f.p(x, y + h, hl), 0.024, M.steel(0x8a8e92), 3);
  if (board) turnBoard(p, f, x - 0.12, y - 0.12, flip);
  else if (p.fine && i % 6 === 1) p.ring(f.child(x - 0.1, y + 0.6, -1.5, Math.PI / 2), 0.26, 0.07, M.poly(0xc0602e, 0.6), M.poly(C.white, 0.6));
}

/** Boom of rounded floats on a line, with a low board behind it on bends. */
function boom(p: Pen, f: Frame, l: number, col: number, k: number, i: number, bend: boolean, board: boolean, flip: boolean) {
  const tint = shade(M.poly(col, 0.62), k), pale = shade(M.poly(C.white, 0.62), k), r = bend ? 0.4 : 0.36;
  const n = 3, seg = l / n, x = 0.3;
  for (let j = 0; j < n; j++) {
    const z0 = -l / 2 + j * seg + 0.1, z1 = z0 + seg - 0.2, m = bend || (i % 2 === 0) ? tint : pale;
    if (p.fine) {
      const e = 0.22, prof = (q: number) => arc(r * q, 0.08, 7, -0.45);
      p.sweep([f.p(x, 0, z0 + e), f.p(x, 0, z1 - e)], prof(1), m, { smooth: true });
      for (const [a, b] of [[z0, z0 + e], [z1, z1 - e]] as const) p.rod(f.p(x, 0.08, a), f.p(x, 0.08, b), r * 0.45, m, 8, false, r);
      if (bend) p.sweep([f.p(x, 0, (z0 + z1) / 2 - 0.2), f.p(x, 0, (z0 + z1) / 2 + 0.2)], prof(1.03), pale, { smooth: true });
    } else p.sweep([f.p(x, 0, z0), f.p(x, 0, z1)], arc(r, 0.08, 3, -0.3), m, { smooth: true });
  }
  p.rod(f.p(x, 0.08, -l / 2), f.p(x, 0.08, l / 2), 0.035, M.rubber(0x4a463e), 3);
  if (!board) return;
  p.box(f, 1.3, 0.05, 0, 0.9, 0.5, 4.0, M.poly(0x5a5e62, 0.6), 0.05);
  turnBoard(p, f, 1.3, 0.2, flip);
}

/** Floating ramp of bolted composite panels with aluminium edge beams and jointed skirts. */
export function bayRamp(ctx: Ctx, pi: PathInfo, r: Ramp, fix: Fix, o: Out) {
  if (fix === 'quay' || fix === 'cruise') return framedRamp(ctx, pi, r, fix === 'cruise', o, mark);
  const q = ctx.frameAt(pi, r.s - 0.5), pale = fix === 'clear';
  const hw = r.width / 2, d = r.offset, bl = r.bevelL ?? 0, br = r.bevelR ?? 0;
  const L = r.length, H = r.height, s0 = r.s - L, s1 = r.s - 0.02;
  const deck = M.sheet(0xb8b8b2, 0.85), lane = M.sheet(0x56606a, 0.85), sheet = M.deck(false, 0x70767c, 0);
  const skirt = M.sheet(pale ? 0xc0c0ba : 0x9a9ea2, 0.85), alu = M.steel(C.alu, 0.45, 0.45), iron = M.coat(0x3a3d42), plate = M.tread(0x8e9296);
  const paint = M.mark(0xdcdad2, 0.08), lipM = M.hazard(0xc49a3c, 0.8), fl = M.poly(0x3c4044, 0.6), fl2 = M.poly(0x5a5e62, 0.6);
  const lift = 0.04;
  const NR = 48, rows = Array.from({ length: NR + 1 }, (_, i) => ctx.frameAt(pi, lerp(s0, s1, i / NR)));
  const G = (u: number, x: number, h = 0): V3 => {
    if (u < 0 || u > 1) return ctx.pt(pi, lerp(s0, s1, u), d + x, h);
    const f = u * NR, i = Math.min(NR - 1, Math.floor(f)), t = f - i, a = Ctx.pt(rows[i]!, d + x, h), b = Ctx.pt(rows[i + 1]!, d + x, h);
    return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  };
  const hgt = (u: number, x: number) => rampHeight(r, Math.max(0, Math.min(1, u)), x);
  const T = (u: number, x: number, h = 0) => G(u, x, lift + hgt(u, x) + h);
  const fwd = norm(sub(G(1, 0), G(0, 0))), left = norm(sub(G(0.5, 1), G(0.5, 0)));
  const wy = G(0.5, 0)[1], seed = hashStr(String(r.id));
  const lanes = Math.max(1, Math.floor((hw * 2) / 4.6 + 0.5)), lw = (hw * 2) / lanes;

  for (const fine of [true, false]) {
    const p = new Pen(fine ? o.near : o.far, wy, (seed % 97) / 10, fine), R = rng(seed);
    const n = fine ? 12 : 6;
    const patch = (y0: number, y1: number, x0: number, x1: number, h: number, m: Mat, nu: number, ao?: (a: number, b: number) => number) =>
      p.grid(1, nu, (a, b) => T(lerp(y0, y1, b) / L, lerp(x0, x1, a), h), m, UP, (a, b) => [a * (x1 - x0), b * (y1 - y0)], ao);
    const along = (x: number, w: number, h: number, m: Mat, y0 = 0, y1 = L) => {
      const k = fine ? 9 : 4;
      for (let i = 0; i < k; i++) {
        const ya = lerp(y0, y1, i / k), yb = lerp(y0, y1, (i + 1) / k), a = ya / L, b = yb / L, A = x - w / 2, B = x + w / 2;
        p.quad(T(a, A, h), T(a, B, h), T(b, B, h), T(b, A, h), UP, m, [ya, 0, ya, w, yb, w, yb, 0]);
        if (fine && h > 0.02) for (const [e, sg] of [[A, -1], [B, 1]] as const) p.quad(T(a, e, -0.02), T(b, e, -0.02), T(b, e, h), T(a, e, h), mul(left, sg), shade(m, 0.75), [ya, 0, yb, 0, yb, h, ya, h], 0.6, 0.9);
      }
    };
    const across = (y: number, x0: number, x1: number, w: number, h: number, m: Mat) => {
      const a = (y - w / 2) / L, b = (y + w / 2) / L;
      p.quad(T(a, x0, h), T(a, x1, h), T(b, x1, h), T(b, x0, h), UP, m, [x0, 0, x1, 0, x1, w, x0, w]);
      if (fine && h > 0.015) p.quad(T(a, x0, -0.01), T(a, x1, -0.01), T(a, x1, h), T(a, x0, h), mul(fwd, -1), shade(m, 0.7), undefined, 0.6, 0.9);
    };

    // Deck. The composite build borrows the stunt deck's joints, bolts, ribs and tyre wear past the end of its painted marks.
    const per = 4, pw = lw / per, damp = (y: number) => 0.8 + 0.2 * Math.min(1, y / 3);
    if (!pale) {
      p.use(hw, 1);
      p.grid(fine ? 6 : 1, n, (a, b) => T(b, lerp(-hw, hw, a)), sheet, UP, (a, b) => [lerp(-hw, hw, a), 1.6 + b * L], (_a, b) => damp(b * L));
      p.use();
      if (fine) for (let i = 0; i < lanes; i++) for (const e of [1, 3]) along(-hw + i * lw + e * pw, 0.08, 0.015, M.steel(0x80848a, 0.35, 0.55));
    } else for (let i = 0; i < lanes * per; i++) {
      const x0 = -hw + i * pw, mid = i % per === 1 || i % per === 2, base = mid ? lane : deck;
      if (!fine) { p.use(); patch(0, L, x0, x0 + pw, 0, base, n, (_a, b) => damp(b * L)); continue; }
      const cuts = [0, ...[1, 2, 3, 4].map((j) => (j - (i % 2 ? 0.5 : 0)) * (L / 4.5) + (i % 2 ? 0 : -0.3)), L];
      for (let j = 0; j < cuts.length - 1; j++) {
        const y0 = cuts[j]!, y1 = cuts[j + 1]!;
        p.use(pw, y1 - y0, R() * 9);
        patch(y0, y1, x0, x0 + pw, 0, shade(base, 0.9 + R() * 0.16), 3, (_a, b) => damp(lerp(y0, y1, b)));
        if (j) across(y0, x0 + 0.02, x0 + pw - 0.02, 0.06, 0.006, M.rubber(0x2c2e30));
        for (const e of [0.12, pw - 0.12]) for (const yy of [y0 + 0.12, y1 - 0.12]) p.bolt(T(yy / L, x0 + e, 0), UP, 0.03, M.steel(0x6a6e72));
      }
    }
    p.use();
    for (let i = 1; i < lanes; i++) along(-hw + i * lw, 0.26, 0.035, plate);
    if (fine && pale) for (let i = 0; i < lanes; i++) for (const e of [1, 3]) along(-hw + i * lw + e * pw, 0.08, 0.018, iron);

    // Edge beams with a painted line inside them.
    for (const sg of [-1, 1]) {
      along(sg * (hw - 0.17), 0.34, 0.08, alu);
      along(sg * (hw - 0.17), 0.14, 0.086, M.mark(0xc49a3c, 0.08), 0.2, L - 0.2);
      if (pale) along(sg * (hw - 0.5), 0.12, 0.008, M.mark(0x3e4c5c, 0.02), 0.4, L - 0.8);
      if (fine) for (let y = 0.5; y < L; y += 0.8) p.bolt(T(y / L, sg * (hw - 0.29), 0.075), UP, 0.028);
    }

    // Three modest chevrons in each lane.
    const cw = Math.min(1.0, lw * 0.21), th = 0.42, rise = cw * 0.85;
    for (let i = 0; i < lanes; i++) {
      const c = -hw + (i + 0.5) * lw;
      for (let j = 0; j < 3; j++) {
        const tip = lerp(2.6, L - 1.5, j / 2);
        for (const sg of [-1, 1]) {
          const segs = fine ? 3 : 1;
          for (let k = 0; k < segs; k++) {
            const P = (t: number, e: number) => T((tip - rise * t + e) / L, c + sg * cw * t, 0.012);
            const t0 = k / segs, t1 = (k + 1) / segs;
            p.quad(P(t0, -th / 2), P(t1, -th / 2), P(t1, th / 2), P(t0, th / 2), UP, paint, [c + t0, tip, c + t1, tip - 0.3, c + t1, tip, c + t0, tip + th]);
          }
        }
      }
      // Grip cleats beside the chevrons.
      if (fine) for (let y = L * 0.45; y < L - 1; y += 0.75) for (const sg of [-1, 1]) {
        const x = c + sg * (lw / 2 - 0.8);
        if (pale) across(y, x - 0.22, x + 0.22, 0.07, 0.025, M.coat(0x7a7e82, 0.7));
      }
    }
    // Threshold and lip.
    p.quad(G(-0.7 / L, -hw, -0.12), G(-0.7 / L, hw, -0.12), T(0.25 / L, hw, 0.012), T(0.25 / L, -hw, 0.012), UP, M.rubber(0x3a3a3a), [0, 0, hw * 2, 0, hw * 2, 0.95, 0, 0.95]);
    across(L - 0.42, -hw + 0.34, hw - 0.34, 0.44, 0.012, lipM);
    p.rod(T(1, -hw, -0.02), T(1, hw, -0.02), 0.07, alu, 8);

    for (const sg of [-1, 1]) {
      const b = sg > 0 ? bl : br, out = mul(left, sg);
      if (b > 0) {
        const X = (f: number) => sg * (hw + b * f);
        const K = (u: number, f: number, h = 0) => G(u, X(f), lift * (1 - f) + hgt(u, X(f)) + h - 0.06 * f * f * f);
        const segs = fine ? 6 : 1;
        for (let i = 0; i < segs; i++) {
          const u0 = i / segs, u1 = (i + 1) / segs, l = (u1 - u0) * L;
          if (fine) p.use(b, l, R() * 9); else p.use();
          p.grid(5, fine ? 2 : n, (a, c) => K(lerp(u0, u1, c), a, 0.01), shade(skirt, (i % 2 ? 0.88 : 1.02) + R() * 0.06), UP, (a, c) => [a * b, c * l], (a) => 1 - 0.25 * a);
          p.use();
          if (i > 0) for (let k = 0; k < 5; k++) {
            const f0 = k / 5, f1 = (k + 1) / 5, e = 0.06 / L;
            p.quad(K(u0 - e, f0, 0.025), K(u0 - e, f1, 0.025), K(u0 + e, f1, 0.025), K(u0 + e, f0, 0.025), UP, M.steel(0x74787c, 0.35, 0.55));
          }
        }
        // Seams running down the skirt, and a row of fixings in each panel.
        if (fine) for (const m of [0.36, 0.68]) for (let i = 0; i < n; i++) p.quad(K(i / n, m - 0.015, 0.018), K(i / n, m + 0.015, 0.018), K((i + 1) / n, m + 0.015, 0.018), K((i + 1) / n, m - 0.015, 0.018), UP, M.steel(0x6e7276, 0.35, 0.55));
        if (fine) for (let i = 0; i < segs; i++) for (const m of [0.1, 0.3, 0.42, 0.62]) p.bolt(K((i + 0.12) / segs, m, 0.01), UP, 0.03, M.steel(0x6a6e72));
        for (let k = 0; k < 5; k++) p.quad(G(1, X(k / 5), -0.3), G(1, X((k + 1) / 5), -0.3), K(1, (k + 1) / 5), K(1, k / 5), fwd, M.coat(0x4a4e52), [k * 0.5, 0, k * 0.5 + 0.5, 0, k * 0.5 + 0.5, H, k * 0.5, H], 0.6, 0.9);
        if (fine) trail(o.decal, [G(0.1, X(0.9)), G(1, X(0.9))], 0.2, 0.8, 0.8);
      } else {
        for (let i = 0; i < 6; i++) {
          const u0 = i / 6, u1 = (i + 1) / 6, h0 = lift + rampProfile(H, u0), h1 = lift + rampProfile(H, u1);
          p.quad(G(u0, sg * hw, -0.3), G(u1, sg * hw, -0.3), G(u1, sg * hw, h1), G(u0, sg * hw, h0), out, M.coat(0x4a4e52));
        }
      }
      // Marker beside the lip.
      const x = sg * (hw + b + 0.75);
      if (Math.abs(d + x) > q.halfWidth - 0.6) continue;
      const base = G(1 - 0.5 / L, x);
      mark(p, base, C.ochre, 1.1);
      p.use();
      p.bar(add(base, UP, 0.12), G(1 - 0.5 / L, sg * (hw + b * 0.8), 0.12), 0.07, 0.07, iron);
      if (fine) contact(o.decal, Frame.at(base, 0), 0.65, 0.65, 1.0, 1.1);
    }
    // Framing and floats under the lip.
    const nb = Math.max(2, Math.round((hw * 2) / 1.6)), bw = (hw * 2) / nb, top = lift + H;
    p.quad(G(1 - 0.25 / L, -hw, -0.3), G(1 - 0.25 / L, hw, -0.3), G(1 - 0.25 / L, hw, top), G(1 - 0.25 / L, -hw, top), fwd, M.hole);
    p.bar(G(1, -hw, top - 0.14), G(1, hw, top - 0.14), 0.16, 0.2, alu, fwd);
    for (let i = 0; i < nb; i++) {
      const x0 = -hw + i * bw;
      p.bar(G(1 - 0.3 / L, x0 + 0.06, 0.08), G(1 - 0.3 / L, x0 + bw - 0.06, 0.08), 0.7, 0.56, i % 2 ? fl : fl2, fwd, true);
      if (fine) p.bar(G(1 - 0.05 / L, x0, 0), G(1 - 0.05 / L, x0, top - 0.2), 0.1, 0.1, alu, fwd);
    }
    if (fine) trail(o.decal, [G(1, -hw - br), G(1, hw + bl)], 0.2, 1.0, 1.0);
  }
}
