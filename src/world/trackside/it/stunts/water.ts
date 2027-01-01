// Floating course edges and the rail that runs over the water.
import type { Rail, TrackSample } from '../../contract';
import { Ctx, type PathInfo } from '../../ctx';
import { Frame, Geo, P, UP, add, cross, len, lerp3, lin, mat, mul, norm, rng, shade, sub, v3, type Mat, type V3 } from '../../geo';
import { glow } from '../../props';
import { contact, mirror, trail } from '../../water/parts';
import type { Variant } from './flag';
import { M, Pen, arc } from './kit';
import { PAL, buoy, feather, flagMast, pylon } from './props';
import type { Out } from './ramp';

export interface Lane { pi: PathInfo; run: number[]; kind: string }
interface Keep { x: number; z: number; r: number }

/** Things other systems stand in the water beside the course. */
export function keepOut(ctx: Ctx): Keep[] {
  const t = ctx.track, out: Keep[] = [];
  const river = t.meta?.river as { boats?: [number, number, number][]; bridges?: { c: [number, number]; d: [number, number]; half: number; width: number }[] } | undefined;
  for (const [x, z, h] of river?.boats ?? []) for (const k of [-6, 0, 6]) out.push({ x: x - Math.sin(h) * k, z: z - Math.cos(h) * k, r: 3.5 });
  for (const b of river?.bridges ?? []) for (let k = -b.half; k <= b.half; k += 8) out.push({ x: b.c[0] + b.d[0] * k, z: b.c[1] + b.d[1] * k, r: b.width / 2 + 6 });
  for (const r of t.ramps ?? []) {
    const pi = ctx.path(r.path), q = ctx.frameAt(pi, r.s - 0.5);
    if (q.kind === 'water' && r.width >= q.halfWidth * 2 - 0.5) for (const sg of [-1, 1]) { const p = Ctx.pt(q, sg * (q.halfWidth + 1.3)); out.push({ x: p[0], z: p[2], r: 4 }); }
  }
  const main = ctx.paths[0], gl = t.glides?.[0];
  if (main && gl && ctx.theme.id === 'skyline') {
    const mark = (s: number, side: number) => { const p = ctx.pt(main, s, side * (ctx.sample(main, s).halfWidth + 5)); out.push({ x: p[0], z: p[2], r: 5 }); };
    for (const side of [1, -1]) mark(gl.s1 + 70, side);
    for (const c of t.corners ?? []) if (!c.path && c.s0 > gl.s1 + 150) mark(c.apex, -c.dir);
  }
  for (const k of ctx.taken) out.push({ x: k.x, z: k.z, r: k.r + 1 });
  return out;
}

/** Whether open water lies at p. */
function afloatAt(ctx: Ctx, q: TrackSample, p: V3, margin = -0.3) {
  if (ctx.onTrack(p[0], p[1], p[2], margin, q)) return false;
  const w = ctx.opts.site?.waterAt;
  return !w || w(p[0], p[2]) !== null;
}

/** Frame whose +x points away from the course and +z toward oncoming karts. */
function edgeFrame(o: V3, dir: V3, side: number) {
  const rt = cross(dir, UP);
  return side > 0 ? new Frame(o, mul(rt, -1), UP, dir) : new Frame(o, rt, UP, mul(dir, -1));
}

/** One stretch of course edge. `bay` courses are wide, so they take heavier marks. */
export function buildLane(ctx: Ctx, { pi, run }: Lane, v: Variant, o: Out, fx: Geo, bay: boolean, keep: Keep[]) {
  const q0 = pi.p.samples[run[0]!]!, L = (run.length - 1) * pi.p.spacing, wy = q0.pos.y;
  const near = new Pen(o.near, wy, 1, true), far = new Pen(o.far, wy, 1, false), both = [near, far];
  const timber = v === 'timber', pal = timber ? PAL.timber : PAL.marine;
  const site = ctx.opts.site;
  const clear = (q: TrackSample, p: V3, r: number) => afloatAt(ctx, q, p, r) && !keep.some((k) => Math.hypot(k.x - p[0], k.z - p[2]) < k.r + r) && !site?.inBuilding?.(p[0], p[2], r);
  const corners = (ctx.track.corners ?? []).filter((c) => (c.path ?? 0) === pi.p.index);

  for (const side of [1, -1]) {
    const col = side > 0 ? pal.red : pal.amber;
    const at = (s: number, e = 0) => { const q = ctx.frameAt(pi, q0.s + s); return { q, p: Ctx.pt(q, side * (q.halfWidth + 0.3 + e)) }; };
    const R = rng(Math.floor(q0.s) * 3 + side + 7);
    const unit = 6, n = Math.max(1, Math.round(L / unit)), U = L / n;
    let line: V3[] = [];
    const flush = () => { trail(o.decal, line, 0.9, 0.9, 1.0); line = []; };
    const W = bay ? 2.2 : 1.6;
    for (let i = 0; i < n; i++) {
      const A = at(i * U), B = at((i + 1) * U), mid = lerp3(A.p, B.p, 0.5), s = q0.s + (i + 0.5) * U;
      if (!afloatAt(ctx, A.q, A.p) || !afloatAt(ctx, B.q, B.p)) { flush(); continue; }
      const dir = norm(sub(B.p, A.p)), l = len(sub(B.p, A.p)), f = edgeFrame(mid, dir, side), k = 0.9 + R() * 0.18;
      const roomy = clear(A.q, at(i * U, W + 0.4).p, 0.5) && clear(B.q, at((i + 1) * U, W + 0.4).p, 0.5);
      const bend = corners.find((c) => c.dir === -side && s > c.s0 - 10 && s < c.apex + 15);
      // Arrows on a board facing the course point down the course.
      const flip = side < 0;
      const gi = Math.round(s / unit);
      if (!line.length) line.push(add(A.p, f.x, 0.5));
      line.push(add(B.p, f.x, 0.5));
      for (const p of both) {
        p.use(0, 0, (gi % 7) * 1.3);
        if (timber) jetty(p, f, l, roomy ? W : 0.8, col, k, gi, roomy, !!bend, flip);
        else dock(p, f, l, roomy ? W : 0.8, col, k, gi, roomy, !!bend, flip);
      }
      // Marks.
      const every = bay ? 5 : 4;
      if (gi % every === 0) {
        const c = roomy ? f.p(W - 0.4, 0.45, 0) : f.p(0.4, 0, 0);
        if (roomy) {
          const h = bay ? 4.2 : 3.4, g = new Frame(c, f.x, UP, f.z);
          for (const p of both) {
            p.use();
            if (timber) { flagMast(p, g, h, col, true, bay ? 1.2 : 1); p.box(g, 0, h * 0.45, 0, 0.2, 0.8, 0.2, M.coat(col, 0.6)); }
            else feather(p, g.child(0, 0, 0, side > 0 ? Math.PI / 2 + 0.6 : -Math.PI / 2 - 0.6), h, col);
            p.box(g, 0, 0.9, 0, 0.22, 0.15, 0.22, M.lamp(col, 1.2));
          }
          glow(fx, add(c, UP, 0.9), lin(col), 1.2, 0.5);
        } else {
          const sc = bay ? 1.3 : 1;
          const h = buoy(near, c, col, sc, v, side > 0); buoy(far, c, col, sc, v, side > 0);
          mirror(o.decal, c, 0.6 * sc, h, lin(col), 0.6, 0.35);
          contact(o.decal, Frame.at(c, 0), 0.7 * sc, 0.7 * sc, 1.2, 1.1);
          glow(fx, add(c, UP, h), lin(col), 1.3, 0.6);
        }
      }
    }
    flush();
  }
}

/** Floating timber jetty section. `f` sits on its course-side edge with +x outward. */
function jetty(p: Pen, f: Frame, l: number, W: number, col: number, k: number, i: number, roomy: boolean, bend: boolean, flip: boolean) {
  const deck = shade(M.wood(PAL.timber.wood), k), beam = M.beam(PAL.timber.dark), fl = M.poly(0x30343a), hl = l / 2 - 0.05;
  const paint = M.coat(i % 2 ? col : PAL.timber.cream, 0.65);
  // Boards run across the jetty.
  p.quad(f.p(0, 0.45, hl), f.p(W, 0.45, hl), f.p(W, 0.45, -hl), f.p(0, 0.45, -hl), UP, deck, [0, 0, W, 0, W, l, 0, l]);
  p.box(f, W / 2, 0.33, 0, W - 0.04, 0.22, hl * 2, beam);
  p.box(f, W / 2, 0.05, 0, W - 0.3, 0.4, hl * 2 - 0.4, fl);
  // Painted rubbing strake and tyre fenders.
  p.box(f, -0.05, 0.36, 0, 0.12, 0.26, hl * 2 - 0.1, paint, 0.02);
  if (p.fine) {
    for (const z of [-1.5, 1.5]) p.ring(f.child(-0.2, 0.25, z, Math.PI / 2), 0.26, 0.1, M.rubber());
    p.box(f, W / 2, 0.46, hl, 0.6, 0.03, 0.3, M.steel(0x6c7074));
    if (i % 2 === 0) p.turn(f.child(0.3, 0.45, 0), [[0.14, 0, 0.1, 0.08, M.coat(0x2a2c2e)], [0.1, 0.08, 0.1, 0.3, M.coat(0x2a2c2e)], [0.16, 0.3, 0.16, 0.36, M.coat(0x2a2c2e)], [0.16, 0.36, 0.01, 0.38, M.coat(0x2a2c2e)]], 8);
  }
  if (!roomy) return;
  // Balustrade on the outer edge.
  const x = W - 0.1, post = M.beam(PAL.timber.dark);
  for (const z of [-hl + 0.1, 0, hl - 0.1]) p.bar(f.p(x, 0.45, z), f.p(x, 1.5, z), 0.12, 0.12, post, f.x, true);
  p.bar(f.p(x, 1.5, -hl), f.p(x, 1.5, hl), 0.16, 0.08, M.beam(PAL.timber.pale));
  if (p.fine) for (const y of [0.8, 1.15]) p.bar(f.p(x, y, -hl), f.p(x, y, hl), 0.05, 0.08, post);
  const g = f.child(x - 0.08, 0, 0, -Math.PI / 2);
  if (bend) p.panel(g, 0, 1.05, 0, l - 1.2, 0.75, M.arrows(0xe0a820, 0.3), flip, true);
  else if (i % 4 === 1) p.panel(g, 0, 1.02, 0, l - 1.0, 0.7, M.banner(i % 2 ? PAL.timber.accent : col, i), flip, true);
  // Mooring pile.
  if (i % 4 === 2) {
    p.rod(f.p(W + 0.25, -0.5, 0), f.p(W + 0.25, 2.6, 0), 0.2, post, 8);
    p.turn(f.child(W + 0.25, 2.6, 0), [[0.22, -0.3, 0.22, 0, M.coat(PAL.timber.cream, 0.6)], [0.22, 0, 0.01, 0.15, M.coat(PAL.timber.cream, 0.6)]], 8);
  }
}

/** Modular floating dock section with a fender boom and a steel handrail. */
function dock(p: Pen, f: Frame, l: number, W: number, col: number, k: number, i: number, roomy: boolean, bend: boolean, flip: boolean) {
  const grey = shade(M.poly(0x9a9ea2, 0.55, true), k), tint = M.poly(col, 0.5, true), white = M.poly(PAL.marine.white, 0.5, true), hl = l / 2 - 0.04;
  const alu = M.steel(0xb0b4b8, 0.5, 0.4), x0 = 0.45;
  // Fender boom along the course side.
  const n = 3, seg = l / n;
  for (let j = 0; j < n; j++) {
    const z0 = -l / 2 + j * seg + 0.06, m = (i * n + j) % 6 < 3 ? tint : white;
    p.sweep([f.p(0.22, 0, z0), f.p(0.22, 0, z0 + seg - 0.12)], arc(0.26, 0.1, p.fine ? 6 : 3, -0.5), m, { smooth: true, caps: p.fine });
  }
  const w = Math.max(0.6, W - x0);
  p.box(f, x0 + w / 2, 0.1, 0, w - 0.06, 0.6, hl * 2 - 0.06, M.poly(0x3a3e44));
  if (p.fine) {
    const nz = Math.round(l / 1), nx = Math.max(1, Math.round(w / 0.8)), cz = l / nz, cx = w / nx;
    for (let a = 0; a < nz; a++) for (let b = 0; b < nx; b++) p.box(f, x0 + (b + 0.5) * cx, 0.3, -l / 2 + (a + 0.5) * cz, cx - 0.05, 0.3, cz - 0.05, b === 0 ? (i % 2 ? tint : white) : grey, 0.04);
  } else p.box(f, x0 + w / 2, 0.3, 0, w, 0.3, hl * 2, i % 2 ? tint : grey);
  if (!roomy) return;
  const x = W - 0.15;
  for (const z of [-hl + 0.2, 0, hl - 0.2]) p.rod(f.p(x, 0.45, z), f.p(x, 1.55, z), 0.04, alu, 5);
  p.rod(f.p(x, 1.55, -hl), f.p(x, 1.55, hl), 0.045, alu, 5);
  if (p.fine) p.rod(f.p(x, 1.0, -hl), f.p(x, 1.0, hl), 0.03, alu, 4);
  const g = f.child(x - 0.06, 0, 0, -Math.PI / 2);
  if (bend) p.panel(g, 0, 1.05, 0, l - 1.0, 0.85, M.arrows(PAL.marine.amber, 0.3), flip, true);
  else if (i % 3 === 0) p.panel(g, 0, 1.05, 0, l - 0.8, 0.8, M.banner(i % 2 ? PAL.marine.accent : col, i), flip, true);
  if (p.fine && i % 4 === 1) p.ring(f.child(x - 0.14, 1.05, 1.5, Math.PI / 2), 0.28, 0.08, M.poly(0xd85a20), white);
  if (i % 8 === 6) pylon(p, f.p(W + 0.9, 0, 0), col, 2.6, 0.6);
}

/** Grind rail over water: a steel rail on a floating spine. */
export function buildRail(ctx: Ctx, pi: PathInfo, r: Rail, i0: number, i1: number, v: Variant, o: Out) {
  const pts = r.points.slice(i0, i1 + 1).map((p) => add(v3(p), UP, -0.08)), wy = ctx.frameAt(pi, r.s0).pos.y;
  const timber = v === 'timber', foot = pts.map((p) => [p[0], wy, p[2]] as V3);
  const railM = mat(0xffffff, { pat: P.traverse }), frame = timber ? M.beam(PAL.timber.dark) : M.steel(0xa8acb0, 0.5, 0.45), iron = M.coat(0x3a3e44);
  const cue = M.mark(0x9a7ae0, 0.5), lamp = M.lamp(0x9b6bff, 1.2);
  const deck: Mat = timber ? M.wood(PAL.timber.wood) : M.poly(0xc8cac8, 0.55, true), fl: Mat = timber ? M.poly(0x30343a) : M.poly(0x4a3e78);
  for (const fine of [true, false]) {
    const p = new Pen(fine ? o.near : o.far, wy, 3, fine);
    p.g.ext = [0, 0, 0, 0];
    p.g.sweepTube(pts, 0.11, railM, fine ? 10 : 5);
    p.use();
    p.sweep(pts.map((q) => add(q, UP, -0.2)), [[-0.1, -0.1], [-0.1, 0.1], [0.1, 0.1], [0.1, -0.1]], frame);
    for (const sg of [-1, 1]) p.sweep(pts.map((q) => add(q, UP, -0.2)), sg < 0 ? [[-0.11, -0.05], [-0.11, 0.05]] : [[0.11, 0.05], [0.11, -0.05]], lamp);
    for (let i = 0; i < pts.length - 1; i++) {
      const a = foot[i]!, b = foot[i + 1]!, dir = norm(sub(b, a)), rt = cross(dir, UP), L = Math.hypot(b[0] - a[0], b[2] - a[2]);
      const f = new Frame(lerp3(a, b, 0.5), rt, UP, mul(dir, -1)), h = pts[i]![1] - wy, top = Math.min(0.14, h - 0.3);
      p.use(0, 0, i % 6);
      p.box(f, 0, top - 0.28, 0, 1.4, 0.44, L - 0.14, fl, 0.05);
      p.box(f, 0, top - 0.04, 0, 1.6, 0.08, L - 0.08, deck, 0.015);
      for (const sg of [-1, 1]) p.box(f, sg * 0.66, top + 0.01, 0, 0.16, 0.03, L * 0.85, cue);
      for (const z of [0]) {
        const c = f.child(0, 0, z);
        p.box(c, 0, top + 0.015, 0, 0.6, 0.03, 0.3, iron);
        if (fine) for (const sg of [-1, 1]) { p.bar(c.p(sg * 0.35, top, 0), c.p(sg * 0.06, h - 0.2, 0), 0.08, 0.1, timber ? frame : iron, c.z); p.bolt(c.p(sg * 0.25, top + 0.03, 0.11), UP, 0.02); }
        else p.bar(c.p(0, top, 0), c.p(0, h - 0.15, 0), 0.12, 0.12, frame);
      }
      if (fine) { p.rod(add(pts[i]!, dir, -0.06), add(pts[i]!, dir, 0.06), 0.125, iron, 8); if (timber && i % 2) for (const sg of [-1, 1]) p.ring(f.child(sg * 0.85, 0.1, 0, Math.PI / 2), 0.2, 0.08, M.rubber()); }
    }
    if (i0 === 0) {
      const dir = norm(sub(foot[1]!, foot[0]!)), f = new Frame(foot[0]!, cross(dir, UP), UP, mul(dir, -1));
      p.box(f, 0, 0, 0.5, 1.4, 0.4, 1.0, fl, 0.08);
      p.turn(f.child(0, 0.2, 0.5), [[0.4, 0, 0.2, 0.25, M.coat(0x9a7ae0)], [0.16, 0.25, 0.14, 0.45, lamp], [0.17, 0.45, 0.01, 0.55, iron]], 10);
    }
  }
  trail(o.decal, foot, 0.8, 1.0, 1.1);
}
