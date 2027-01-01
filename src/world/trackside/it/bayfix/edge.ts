// Built course furniture for the bay: a framed composite ramp and a low edge with clear corner boards.
import { rampHeight } from '../../../../sim/track';
import type { Ramp, TrackSample } from '../../contract';
import { Ctx, type PathInfo } from '../../ctx';
import { Frame, UP, add, cross, hashStr, len, lerp, lerp3, lin, mul, norm, rng, shade, sub, type Geo, type Mat, type V3 } from '../../geo';
import { glow } from '../../props';
import { contact, hash, mirror, trail } from '../../water/parts';
import { can, float, rope } from '../riverfix/marks';
import { M, Pen, arc } from '../stunts/kit';
import type { Out } from '../stunts/ramp';
import type { Lane, keepOut } from '../stunts/water';

const C = { red: 0xb4483a, ochre: 0xc8962e, white: 0xd4d2ca, dark: 0x2e3134, alu: 0xb0b4b8, amber: 0xe6b02a };
/** Asks the stunt deck surface for modest chevrons. */
const MODEST = -1;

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

/** Chevron board on braced legs, turned a little toward oncoming drivers. */
function turnBoard(p: Pen, f: Frame, x: number, y: number, side: number, w = 3.6, h = 0.8) {
  const g = f.child(x, y, 0, -Math.PI / 2 - side * 0.3), leg = M.steel(0x8c9094), c = 0.25 + h / 2;
  for (const sx of [-1, 1]) {
    p.bar(g.p(sx * w * 0.32, 0, -0.08), g.p(sx * w * 0.32, 0.25 + h, -0.08), 0.07, 0.07, leg, g.x);
    if (p.fine) p.bar(g.p(sx * w * 0.32, 0.25 + h * 0.7, -0.1), g.p(sx * w * 0.32, 0, -0.6), 0.05, 0.05, leg, g.x);
  }
  p.box(g, 0, c, -0.03, w + 0.1, h + 0.1, 0.06, M.coat(0x34373a), 0, true);
  p.panel(g, 0, c, 0.008, w, h, M.arrows(C.amber, 0.3), side < 0);
}

/** Lamp bollard on a walkway. */
function bollard(p: Pen, f: Frame, col: number) {
  const body = M.coat(0x4e5256, 0.55), tint = M.coat(col, 0.6);
  p.turn(f, [[0.18, 0, 0.18, 0.06, body], [0.18, 0.06, 0.12, 0.12, body], [0.12, 0.12, 0.11, 0.7, body], [0.115, 0.7, 0.11, 1.1, tint], [0.112, 1.1, 0.11, 1.2, M.mark(C.white, 0.05)],
    [0.09, 1.2, 0.09, 1.38, M.lamp(0xe8d4a8, 0.8)], [0.14, 1.38, 0.14, 1.43, body], [0.14, 1.43, 0.01, 1.5, body]], 8);
}

/** One stretch of both course edges: a railed walkway, or a line of floats. */
export function bayEdge(ctx: Ctx, { pi, run }: Lane, walk: boolean, o: Out, fx: Geo, keep: ReturnType<typeof keepOut>) {
  const q0 = pi.p.samples[run[0]!]!, L = (run.length - 1) * pi.p.spacing, wy = q0.pos.y;
  const both = [new Pen(o.near, wy, 1, true), new Pen(o.far, wy, 1, false)];
  const site = ctx.opts.site;
  const clear = (q: TrackSample, p: V3, r: number) => afloatAt(ctx, q, p, r) && !keep.some((k) => Math.hypot(k.x - p[0], k.z - p[2]) < k.r + r) && !site?.inBuilding?.(p[0], p[2], r);
  const corners = (ctx.track.corners ?? []).filter((c) => (c.path ?? 0) === pi.p.index);
  const W = 1.6;

  for (const side of [1, -1]) {
    const col = side > 0 ? C.red : C.ochre;
    const at = (s: number, e = 0) => { const q = ctx.frameAt(pi, q0.s + s); return { q, p: Ctx.pt(q, side * (q.halfWidth + 0.3 + e)) }; };
    const R = rng(Math.floor(q0.s) * 3 + side + 7);
    const unit = 6, n = Math.max(1, Math.round(L / unit)), U = L / n;
    let line: V3[] = [];
    const flush = () => { trail(o.decal, line, walk ? 0.75 : 0.35, walk ? 0.8 : 0.6, walk ? 0.9 : 0.8); line = []; };
    const buoy = (c: V3, sc: number) => {
      let h = 0;
      for (const p of both) h = can(p, c, col, sc);
      mirror(o.decal, c, 0.55 * sc, h, lin(col), 0.55, 0.25);
      contact(o.decal, Frame.at(c, 0), 0.6 * sc, 0.6 * sc, 1.0, 1.0);
      glow(fx, add(c, UP, h), lin(0xe8d4a8), 1.0, 0.4);
    };
    for (let i = 0; i < n; i++) {
      const A = at(i * U), B = at((i + 1) * U), mid = lerp3(A.p, B.p, 0.5), s = q0.s + (i + 0.5) * U;
      if (!afloatAt(ctx, A.q, A.p) || !afloatAt(ctx, B.q, B.p)) { flush(); continue; }
      const dir = norm(sub(B.p, A.p)), l = len(sub(B.p, A.p)), f = edgeFrame(mid, dir, side), k = 0.92 + R() * 0.14;
      const bend = corners.some((c) => c.dir === -side && s > c.s0 - 12 && s < c.apex + 15);
      const gi = Math.round(s / unit), off = walk ? 0.7 : 0.4;
      if (!line.length) line.push(add(A.p, f.x, off));
      line.push(add(B.p, f.x, off));
      const roomy = clear(A.q, at(i * U, W + 0.6).p, 0.5) && clear(B.q, at((i + 1) * U, W + 0.6).p, 0.5);
      const board = bend && roomy && gi % 4 !== 3;
      for (const p of both) {
        p.use(0, 0, (gi % 7) * 1.3);
        if (walk) walkway(p, f, l, roomy ? W : 0.8, col, k, gi, roomy, board, side);
        else floats(p, f, l, col, k, gi, bend, board, side);
      }
      if (board) continue;
      if (walk && roomy) {
        if (gi % 4 !== 3) continue;
        const c = f.p(W - 0.4, 0.45, 1.4);
        for (const p of both) { p.use(); bollard(p, new Frame(c, f.x, UP, f.z), col); }
        glow(fx, add(c, UP, 1.3), lin(0xe8d4a8), 1.0, 0.4);
      } else if (gi % (pi.p.index ? 6 : bend ? 3 : 4) === 0) buoy(f.p(walk ? 0.5 : 1.2, 0, 0), bend ? 1.35 : 1.15);
    }
    flush();
  }
}

/** Floating walkway section: slatted grey decking in an aluminium frame, a segmented kerb and an open rail. */
function walkway(p: Pen, f: Frame, l: number, W: number, col: number, k: number, i: number, roomy: boolean, board: boolean, side: number) {
  const hl = l / 2 - 0.06, y = 0.45, alu = M.steel(C.alu, 0.45, 0.45), hull = M.poly(0x3a3e42, 0.6);
  const nm = p.fine ? 3 : 1;
  for (let j = 0; j < nm; j++) p.box(f, W / 2, 0.02, -hl + ((j + 0.5) * 2 * hl) / nm, W - 0.2, 0.5, (2 * hl) / nm - 0.16, shade(hull, 0.9 + (j % 2) * 0.2));
  p.box(f, W / 2, y - 0.1, 0, W, 0.18, hl * 2, alu, 0.02);
  // Slats run across the walkway.
  const deck = shade(M.wood(0x8a8c8c, 0.8), k);
  p.quad(f.p(0.3, y, hl), f.p(W - 0.05, y, hl), f.p(W - 0.05, y, -hl), f.p(0.3, y, -hl), UP, deck, [0, 0, W - 0.35, 0, W - 0.35, l, 0, l]);
  // Kerb in three moulded lengths.
  const paint = shade(M.poly(i % 2 ? col : C.white, 0.65), k), nk = p.fine ? 3 : 1, kl = (hl * 2) / nk;
  for (let j = 0; j < nk; j++) p.box(f, 0.12, y - 0.1, -hl + (j + 0.5) * kl, 0.4, 0.32, kl - 0.05, paint, 0.05);
  p.box(f, -0.1, y - 0.3, 0, 0.1, 0.12, hl * 2 - 0.2, M.rubber(C.dark));
  if (p.fine) {
    for (const z of [-1.9, 1.9]) p.ring(f.child(-0.22, 0.24, z, Math.PI / 2), 0.26, 0.1, M.rubber());
    p.box(f, W / 2 + 0.1, y + 0.01, hl + 0.05, 0.6, 0.03, 0.34, M.steel(0x6c7074));
    if (i % 2 === 0) p.box(f, 0.5, y + 0.05, 0, 0.08, 0.1, 0.36, M.coat(0x2a2c2e));
  }
  if (!roomy) return;
  const x = W - 0.1, steel = M.steel(0xa8acb0, 0.45, 0.45), top = y + 0.95;
  if (board) { turnBoard(p, f, x - 0.55, y - 0.1, side); return; }
  for (const z of [-hl + 0.15, 0, hl - 0.15]) {
    p.rod(f.p(x, y, z), f.p(x, top, z), 0.05, steel, 5);
  }
  p.rod(f.p(x, top, -hl), f.p(x, top, hl), 0.06, steel, 5);
  for (const h of p.fine ? [0.35, 0.65] : [0.5]) p.bar(f.p(x, y + h, -hl), f.p(x, y + h, hl), 0.04, 0.05, M.steel(0x8a8e92));
  if (p.fine && i % 5 === 1) p.ring(f.child(x - 0.1, y + 0.6, -1.5, Math.PI / 2), 0.26, 0.07, M.poly(0xc0602e, 0.6), M.poly(C.white, 0.6));
}

/** Rounded floats on a rope, with a board on its own float at bends. */
function floats(p: Pen, f: Frame, l: number, col: number, k: number, i: number, bend: boolean, board: boolean, side: number) {
  const tint = shade(M.poly(col, 0.6), k), pale = shade(M.poly(C.white, 0.6), k), r = bend ? 0.38 : 0.33;
  const n = 3, seg = l / n, x = 0.4;
  for (let j = 0; j < n; j++) {
    const c = f.p(x, 0, -l / 2 + (j + 0.5) * seg), m = bend || i % 2 === 0 ? tint : pale;
    if (p.fine) float(p, c, f.z, seg * 0.45, r, m, bend ? pale : undefined);
    else p.sweep([add(c, f.z, -seg * 0.45), add(c, f.z, seg * 0.45)], arc(r, 0.05, 3, -0.3), m, { smooth: true });
  }
  rope(p, [f.p(x, 0, -l / 2), f.p(x, 0, l / 2)], 0.04);
  if (!board) return;
  const g = f.child(1.9, 0, 0, -side * 0.3), hull = M.poly(0x55595e, 0.6);
  for (const z of [-0.9, 0.9]) p.box(g, 0, 0.05, z, 1.2, 0.5, 1.6, hull, 0.06);
  p.box(g, 0, 0.33, 0, 1.1, 0.08, 3.4, M.steel(C.alu, 0.45, 0.45));
  turnBoard(p, f, 1.9, 0.25, side);
}

/** Framed composite ramp: panelled bays between raised stringers, ribbed skirts and floats at the waterline. */
export function framedRamp(ctx: Ctx, pi: PathInfo, r: Ramp, pale: boolean, o: Out, mark: (p: Pen, c: V3, col: number, s: number) => number) {
  const q = ctx.frameAt(pi, r.s - 0.5);
  const hw = r.width / 2, d = r.offset, bl = r.bevelL ?? 0, br = r.bevelR ?? 0;
  const L = r.length, H = r.height, s0 = r.s - L, s1 = r.s - 0.02;
  const deck = M.deck(false, pale ? 0xc4c4be : 0x8e949a, MODEST);
  const skirt = M.sheet(pale ? 0xc8c8c2 : 0xa2a6aa, 0.85), alu = M.steel(C.alu, 0.45, 0.45), iron = M.coat(0x3a3d42), plate = M.tread(0x8e9296);
  const fl = M.poly(0x3c4044, 0.6), fl2 = M.poly(0x5a5e62, 0.6), trim = M.coat(pale ? 0x3e5068 : 0xb48c3a, 0.6);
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
    const along = (x: number, w: number, h: number, m: Mat, y0 = 0, y1 = L) => {
      const k = fine ? 10 : 4;
      for (let i = 0; i < k; i++) {
        const ya = lerp(y0, y1, i / k), yb = lerp(y0, y1, (i + 1) / k), a = ya / L, b = yb / L, A = x - w / 2, B = x + w / 2;
        p.quad(T(a, A, h), T(a, B, h), T(b, B, h), T(b, A, h), UP, m, [ya, 0, ya, w, yb, w, yb, 0]);
        if (fine && h > 0.015) for (const [e, sg] of [[A, -1], [B, 1]] as const) p.quad(T(a, e, -0.02), T(b, e, -0.02), T(b, e, h), T(a, e, h), mul(left, sg), shade(m, 0.7), [ya, 0, yb, 0, yb, h, ya, h], 0.6, 0.9);
      }
    };
    const across = (y: number, x0: number, x1: number, w: number, h: number, m: Mat) => {
      const a = (y - w / 2) / L, b = (y + w / 2) / L;
      p.quad(T(a, x0, h), T(a, x1, h), T(b, x1, h), T(b, x0, h), UP, m, [x0, 0, x1, 0, x1, w, x0, w]);
      if (fine) p.quad(T(a, x0, -0.01), T(a, x1, -0.01), T(a, x1, h), T(a, x0, h), mul(fwd, -1), shade(m, 0.65), undefined, 0.6, 0.9);
    };

    p.use(hw, L);
    p.grid(fine ? 8 : 2, n, (a, b) => T(b, lerp(-hw, hw, a)), deck, UP, (a, b) => [lerp(-hw, hw, a), b * L]);
    p.use();

    // Raised stringers framing each running lane.
    const rail = M.steel(0x8c9096, 0.4, 0.5);
    for (let i = 0; i < lanes; i++) {
      const c = -hw + (i + 0.5) * lw, e = lw / 2 - 0.66;
      for (const sg of [-1, 1]) along(c + sg * e, 0.08, 0.025, rail, 0.45, L - 0.9);
      across(0.5, c - e, c + e, 0.08, 0.02, rail);
      across(L - 0.95, c - e, c + e, 0.08, 0.02, rail);
    }
    for (let i = 1; i < lanes; i++) along(-hw + i * lw, 0.22, 0.03, plate);

    // Edge beams.
    for (const sg of [-1, 1]) {
      along(sg * (hw - 0.17), 0.34, 0.09, alu);
      along(sg * (hw - 0.17), 0.16, 0.096, trim, 0.2, L - 0.2);
      if (fine) for (let y = 0.5; y < L; y += 0.75) p.bolt(T(y / L, sg * (hw - 0.3), 0.085), UP, 0.028);
    }

    // Hinged threshold plates and the lip.
    const nt = fine ? Math.round((hw * 2) / 1.25) : 1, tw = (hw * 2) / nt;
    for (let i = 0; i < nt; i++) {
      const x0 = -hw + i * tw + 0.02, x1 = x0 + tw - 0.04;
      p.quad(G(-0.8 / L, x0, -0.12), G(-0.8 / L, x1, -0.12), T(0.3 / L, x1, 0.015), T(0.3 / L, x0, 0.015), UP, shade(plate, 0.85 + R() * 0.2), [0, 0, tw, 0, tw, 1.1, 0, 1.1]);
    }
    if (fine) p.rod(T(0.3 / L, -hw, 0.02), T(0.3 / L, hw, 0.02), 0.03, iron, 5);
    p.rod(T(1, -hw, -0.02), T(1, hw, -0.02), 0.08, alu, 8);

    for (const sg of [-1, 1]) {
      const b = sg > 0 ? bl : br;
      if (b > 0) {
        const X = (f: number) => sg * (hw + b * f);
        const K = (u: number, f: number, h = 0) => G(u, X(f), lift * (1 - f) + hgt(u, X(f)) + h - 0.06 * f * f * f);
        const segs = fine ? 7 : 1;
        for (let i = 0; i < segs; i++) {
          const u0 = i / segs, u1 = (i + 1) / segs, l = (u1 - u0) * L;
          if (fine) p.use(b, l, R() * 9); else p.use();
          p.grid(5, fine ? 2 : n, (a, c) => K(lerp(u0, u1, c), a, 0.01), shade(skirt, (i % 2 ? 0.9 : 1.02) + R() * 0.06), UP, (a, c) => [a * b, c * l], (a) => 1 - 0.3 * a);
          p.use();
          // Raised rib over each joint.
          if (i > 0) for (let k = 0; k < 5; k++) p.bar(K(u0, k / 5, 0.03), K(u0, (k + 1) / 5, 0.03), 0.1, 0.06, alu, fwd);
          if (fine) for (const m of [0.2, 0.6]) for (const e of [0.2, 0.8]) p.bolt(K(lerp(u0, u1, e), m, 0.01), UP, 0.03, M.steel(0x6a6e72));
        }
        // Painted band along the top of the skirt.
        for (let i = 0; i < n; i++) p.quad(K(i / n, 0.02, 0.02), K(i / n, 0.1, 0.02), K((i + 1) / n, 0.1, 0.02), K((i + 1) / n, 0.02, 0.02), UP, trim);
        // Float modules riding at the foot of the skirt.
        if (fine) for (let i = 1; i < 6; i++) p.bar(G(i / 6 + 0.08 / L, X(1.02), 0.0), G((i + 1) / 6 - 0.08 / L, X(1.02), 0.0), 0.4, 0.3, i % 2 ? fl : fl2, left, true);
        for (let k = 0; k < 5; k++) p.quad(G(1, X(k / 5), -0.3), G(1, X((k + 1) / 5), -0.3), K(1, (k + 1) / 5), K(1, k / 5), fwd, M.coat(0x4a4e52), [k * 0.5, 0, k * 0.5 + 0.5, 0, k * 0.5 + 0.5, H, k * 0.5, H], 0.6, 0.9);
        if (fine) trail(o.decal, [G(0.1, X(1.0)), G(1, X(1.0))], 0.25, 0.8, 0.8);
      }
      const x = sg * (hw + b + 0.95);
      if (Math.abs(d + x) > q.halfWidth - 0.6) continue;
      const base = G(1 - 0.5 / L, x);
      mark(p, base, C.ochre, 1.1);
      p.use();
      p.bar(add(base, UP, 0.12), G(1 - 0.5 / L, sg * (hw + b * 0.9), 0.1), 0.08, 0.08, iron);
      if (fine) contact(o.decal, Frame.at(base, 0), 0.65, 0.65, 1.0, 1.1);
    }
    const nb = Math.max(2, Math.round((hw * 2) / 1.6)), bw = (hw * 2) / nb, top = lift + H;
    p.quad(G(1 - 0.25 / L, -hw, -0.3), G(1 - 0.25 / L, hw, -0.3), G(1 - 0.25 / L, hw, top), G(1 - 0.25 / L, -hw, top), fwd, M.hole);
    p.bar(G(1, -hw, top - 0.14), G(1, hw, top - 0.14), 0.16, 0.2, alu, fwd);
    for (let i = 0; i < nb; i++) {
      const x0 = -hw + i * bw;
      p.bar(G(1 - 0.3 / L, x0 + 0.06, 0.08), G(1 - 0.3 / L, x0 + bw - 0.06, 0.08), 0.7, 0.56, i % 2 ? fl : fl2, fwd, true);
      if (fine) {
        p.bar(G(1 - 0.05 / L, x0, 0), G(1 - 0.05 / L, x0, top - 0.2), 0.1, 0.1, alu, fwd);
        p.bar(G(1 - 0.05 / L, x0, 0.35), G(1 - 0.05 / L, x0 + bw, top - 0.22), 0.06, 0.06, alu, fwd);
      }
    }
    if (fine) trail(o.decal, [G(1, -hw - br), G(1, hw + bl)], 0.2, 1.0, 1.0);
  }
}
