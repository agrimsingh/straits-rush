/** The twin 1987 entrance pavilions on Dhoby Ghaut Green: rounded aluminium canopies sloping down over the escalators. */
import type { Atlas } from '../../kit/atlas';
import { fill, text } from '../../kit/atlas';
import { Build, M, lit, paper } from '../../kit/build';
import { P, type Surf, type V3 } from '../../kit/mesh';
import { board, dirSign } from '../../kit/signs';
import type { NetStation } from '../../network';
import { Rng } from '../../../../core/rng';
import { BODY, ENTRANCES, EX, EW, HEAD, HEAD_D, LIP, NSL, PLINTH, ROOF, S_DOOR, S_END, S_TOP, STEP_RUN, er, ez, frameOf, type Entrance } from './site';
import { DP, FE, FW, PI, S, entrySign, louvres } from './common';

const alu: Surf = { c: 0xcfd0ce, p: DP.paint, r: 0.48, m: 0.3 };
const seam: Surf = { c: 0x55585a, r: 0.5 };
const soffit: Surf = { c: 0x9a9c9e, p: DP.perf, r: 0.4, m: 0.5 };
const stone: Surf = { c: 0x9c968c, p: P.stone, r: 0.7 };
const pave: Surf = { c: 0xa8a49c, p: DP.pave, r: 0.7 };
const frame: Surf = { c: 0x2e3236, r: 0.4, m: 0.5 };
const glazing: Surf = { c: 0x3a4c4a, r: 0.08, e: 0.4 * 8 };
const T = 1.5, OV = 1.6; // canopy thickness and overhang
const KNEE = 21, TOE = S_END + 1;

export function buildExterior(A: Atlas, st: NetStation, ground: number) {
  const B = new Build(frameOf(NSL, ground), A, 0);
  B.chunk('exterior');
  const lamps: V3[] = [];
  B.zone = B.bakes.zone(-20, -2, -100, 25, 15, 120, [0.22, 0.21, 0.2]); B.bakes.zones[B.zone].corners = false;
  B.bakes.enclosure = (x, y, z) => (y < ROOF + 0.05 && ENTRANCES.some((e) => { const s = (z - e.z0) * e.dir; return x > BODY[0] - 0.5 && x < BODY[1] + 0.5 && s > S_DOOR[0] - 0.2 && s < S_TOP + LIP; }) ? 0.5 : 0);
  for (const e of ENTRANCES) pavilion(B, st, e, lamps);
  return { B, lamps };
}

function pavilion(B: Build, st: NetStation, e: Entrance, lamps: V3[]) {
  const o = B.o, g = B.g, A = B.atlas, Z = (s: number) => ez(e, s), r = new Rng('pav' + e.id);
  const [bx0, bx1] = BODY, [d0, d1] = S_DOOR, lip = S_TOP + LIP, m0 = EX - EW, m1 = EX + EW;
  const inRot = e.dir > 0 ? 0 : PI, outRot = e.dir > 0 ? PI : 0;
  const box = (f: Surf, x0: number, y0: number, s0: number, x1: number, y1: number, s1: number, skip = 'y') => o.box(f, x0, y0, Z(s0), x1, y1, Z(s1), skip);
  const fl = (f: Surf, x0: number, s0: number, x1: number, s1: number, y: number, down = false) => o.floor(f, ...er(e, x0, s0, x1, s1), y, down);
  const under = (s: number) => (s <= KNEE ? ROOF : ROOF - ((s - KNEE) / (TOE - KNEE)) * (ROOF - 0.2));

  // forecourt and lobby floor
  fl(pave, bx1, -1, 15, S_END, e.apron); fl(pave, -12, -1, bx0, S_END, e.apron);
  box(stone, -12, -0.6, -1, 15, e.apron, S_END, 'yY');
  fl(stone, bx0, d0, bx1, S_TOP - 1.5, PLINTH); fl(stone, bx0, S_TOP - 1.5, m0, lip, PLINTH); fl(stone, m1, S_TOP - 1.5, bx1, lip, PLINTH);
  // lining between the portal plane and the raised floor
  B.vquad(S.cream, m0 + 0.01, Z(S_TOP - 1.5), -0.1, PLINTH, Z(lip), -0.1, PLINTH, 1); B.vquad(S.cream, m1 - 0.01, Z(S_TOP - 1.5), -0.1, PLINTH, Z(lip), -0.1, PLINTH, -1);
  o.panel(M.tread, EX, PLINTH / 2 - 0.05, Z(S_TOP - 1.49), EW * 2, PLINTH + 0.1, inRot);
  // The portal only shows what lies below it, so the raised landings are repeated here, nested just inside the real ones.
  const drop = (s: number) => PLINTH - Math.max(0, s) * 0.6, cut = (PLINTH - 0.05) / 0.6;
  for (const k of [-1, 1]) {
    const lx = EX + k * 2.15, up = (e.dir > 0) === (k < 0);
    fl(M.tread, lx - 0.5, S_TOP - 1.9, lx + 0.5, S_TOP, PLINTH + 0.004);
    B.slope(M.tread, lx - 0.5, lx + 0.5, Z(S_TOP), PLINTH - 0.02, Z(S_TOP + cut), drop(cut) - 0.02);
    for (const q of [-1, 1]) {
      const a = lx + q * 0.51, b = lx + q * 0.84, xm = lx + q * 0.65, e0 = S_TOP - 1.15;
      box(M.steel, a, 0, S_TOP - 1.89, b, PLINTH + 0.245, S_TOP);
      B.slope(M.steel, a, b, Z(S_TOP), PLINTH + 0.245, Z(S_TOP + cut + 0.4), drop(cut + 0.4) + 0.245);
      B.vquad(M.steel, a, Z(S_TOP), 0, PLINTH + 0.245, Z(S_TOP + cut + 0.4), 0, drop(cut + 0.4) + 0.245, -q);
      B.vquad(M.steel, b, Z(S_TOP), 0, PLINTH + 0.245, Z(S_TOP + cut + 0.4), 0, drop(cut + 0.4) + 0.245, q);
      o.panel(up ? M.redLamp : M.greenLamp, xm, PLINTH + 0.15, Z(S_TOP - 1.895), 0.12, 0.08, outRot);
      const pts: V3[] = [];
      for (let j = 0; j <= 5; j++) { const an = (j / 5) * PI; pts.push([xm, PLINTH + 0.68 - Math.cos(an) * 0.3, Z(e0 - Math.sin(an) * 0.32)]); }
      pts.push([xm, PLINTH + 0.98, Z(S_TOP - 0.1)], [xm, drop(2.6) + 0.98, Z(S_TOP + 2.6)]);
      o.pipe(M.rubber, pts, 0.04, 5);
      g.quad(M.glass, [xm + 0.004, PLINTH + 0.25, Z(e0)], [xm + 0.004, PLINTH + 0.25, Z(S_TOP)], [xm + 0.004, PLINTH + 0.98, Z(S_TOP)], [xm + 0.004, PLINTH + 0.98, Z(e0)]);
      g.quad(M.glass, [xm + 0.004, PLINTH + 0.25, Z(S_TOP)], [xm + 0.004, drop(2) + 0.25, Z(S_TOP + 2)], [xm + 0.004, drop(2) + 0.98, Z(S_TOP + 2)], [xm + 0.004, PLINTH + 0.98, Z(S_TOP)]);
    }
    box(S.plaster, lx + k * 0.86, 0, S_TOP - 1.5, lx + k * 1.14, PLINTH + 0.295, S_TOP);
  }
  fl(stone, EX - 1.3, S_TOP - 1.5, EX + 1.3, S_TOP, PLINTH);
  for (let i = 0; i < 4; i++) fl({ c: 0x8f8e8a, p: P.granite, r: 0.45 }, EX - 1.3, S_TOP + i * 0.2667, EX + 1.3, S_TOP + (i + 1) * 0.2667, PLINTH - i * 0.16 - 0.004);
  for (const q of [-1, 1]) {
    B.vquad(M.frost, EX + q * 1.24, Z(S_TOP), PLINTH, PLINTH + 1.04, Z(S_TOP + 2.7), drop(2.7), drop(2.7) + 1.04, q);
    B.vquad(M.frost, EX + q * 1.23, Z(S_TOP), PLINTH, PLINTH + 1.04, Z(S_TOP + 2.7), drop(2.7), drop(2.7) + 1.04, -q);
  }
  o.tube(M.chrome, [EX, PLINTH + 0.95, Z(S_TOP)], [EX, drop(2.6) + 0.95, Z(S_TOP + 2.6)], 0.026, 6); o.cyl(M.chrome, EX, PLINTH, Z(S_TOP), 0.022, 0.95, 5);
  for (const s of [-1, 1]) {
    const xi = s > 0 ? bx1 : bx0, n = 4;
    for (let i = 0; i < n; i++) {
      const y = e.apron + ((PLINTH - e.apron) * (i + 1)) / n, xo = xi + s * STEP_RUN * (1 - i / n);
      box(stone, xi, e.apron - 0.1, d0, xo, y, d1);
    }
    const sm = (d0 + d1) / 2;
    for (const q of [d0 + 0.3, sm, d1 - 0.3]) {
      const a: V3 = [xi + s * (STEP_RUN + 0.2), e.apron + 0.95, Z(q)], b: V3 = [xi - s * 0.3, PLINTH + 0.95, Z(q)];
      o.tube(M.chrome, a, b, 0.025, 6); o.cyl(M.chrome, a[0], e.apron, a[2], 0.025, 0.95, 6); o.cyl(M.chrome, b[0], PLINTH, b[2], 0.025, 0.95, 6);
    }
  }

  // canopy: rounded section swept along the pavilion and down the slope
  const cx0 = bx0 - OV, cx1 = bx1 + OV, R = 0.55;
  const sec: [number, number][] = [];
  const corner = (x: number, y: number, a0: number) => { for (let i = 0; i <= 4; i++) { const a = a0 + (i / 4) * PI / 2; sec.push([x + Math.cos(a) * R, y + Math.sin(a) * R]); } };
  corner(cx1 - R, R, -PI / 2); corner(cx1 - R, T - R, 0); corner(cx0 + R, T - R, PI / 2); corner(cx0 + R, R, PI);
  const path = [HEAD_D, KNEE - 0.6, KNEE, KNEE + 0.6, TOE];
  const lift = (s: number) => (s < KNEE - 0.5 || s > KNEE + 0.5 ? under(s) : ROOF - 0.12);
  const sweep = (f: Surf, ss: number[], grow: number, fn: (s: number) => number) => {
    const n = sec.length;
    for (let k = 0; k < ss.length - 1; k++) for (let i = 0; i < n; i++) {
      const p = sec[i], q = sec[(i + 1) % n];
      const P3 = (c: [number, number], s: number): V3 => [c[0] + Math.sign(c[0] - EX) * grow, fn(s) + c[1] + (c[1] > T / 2 ? grow : -grow), Z(s)];
      if (e.dir > 0) o.quad(f, P3(p, ss[k]), P3(q, ss[k]), P3(q, ss[k + 1]), P3(p, ss[k + 1]));
      else o.quad(f, P3(q, ss[k]), P3(p, ss[k]), P3(p, ss[k + 1]), P3(q, ss[k + 1]));
    }
  };
  sweep(alu, path, 0, lift);
  for (let s = HEAD_D + 1; s < TOE; s += 1.8) if (Math.abs(s - KNEE) > 0.8) sweep(seam, [s, s + 0.03], 0.006, lift);
  fl(soffit, cx0 + R, HEAD_D, cx1 - R, KNEE - 0.6, ROOF - 0.01, true);
  o.panel(alu, EX, 0.2 + T / 2, Z(TOE), cx1 - cx0, T, inRot);

  // head wing with the finned vent screen
  const hx0 = HEAD[0], hx1 = HEAD[1];
  box(stone, hx0 + 0.6, -0.5, 0.6, hx1 - 0.6, ROOF, HEAD_D + 0.2, 'yY');
  o.at(0, 0, Z(HEAD_D / 2), FE, () => o.extrude(alu, roundSec(HEAD_D / 2 + 0.8, ROOF - 0.05, T + 0.1, R), hx0 - 0.4, hx1 + 0.4, { closed: true, caps: true }));
  for (let x = hx0 + 1; x < hx1; x += 1.8) o.at(0, 0, Z(HEAD_D / 2), FE, () => o.extrude(seam, roundSec(HEAD_D / 2 + 0.806, ROOF - 0.056, T + 0.112, R), x, x + 0.03, { closed: true }));
  louvres(B, -7.8, 1.2, Z(HEAD_D + 0.2), inRot, 3, 2.4, alu); louvres(B, 7.2, 1.2, Z(HEAD_D + 0.2), inRot, 3, 2.4, alu);
  for (const x of [-6, 0, 6]) louvres(B, x, 1.2, Z(0.6), outRot, 4.5, 2.4, alu);
  louvres(B, hx0 + 0.6, 1.2, Z(3), FW, 3, 2.4, alu); louvres(B, hx1 - 0.6, 1.2, Z(3), FE, 3, 2.4, alu);
  box({ c: 0x6a6e72, p: P.louvre, r: 0.5, m: 0.5 }, -6, ROOF + T, 1.2, 5, ROOF + T + 2.2, 9, 'y');
  for (let x = -6.2; x <= 5.2; x += 0.4) for (const s of [1.0, 9.2]) o.cbox(alu, x, ROOF + T - 0.05, Z(s), 0.08, 2.5, 0.35, 'y');
  for (let s = 1.2; s < 9.2; s += 0.4) for (const x of [-6.2, 5.2]) o.cbox(alu, x, ROOF + T - 0.05, Z(s), 0.35, 2.5, 0.08, 'y');

  // lobby
  box(stone, bx0, -0.5, HEAD_D, bx1, ROOF, d0, 'yY');
  B.onWall(board(A, 'local'), EX - 2, PLINTH + 1.6, Z(d0), 1.5, 1.5, inRot);
  B.onWall(board(A, 'map'), EX + 2, PLINTH + 1.6, Z(d0), 1.5, 1.5, inRot);
  const banner = A.add('dgban', 128, 256, (c, w, h) => {
    fill(c, '#f2f2ee', 0, 0, w, h);
    c.lineWidth = 9; c.lineCap = 'round';
    c.strokeStyle = '#c8302a'; c.beginPath(); c.arc(110, 60, 60, 2.2, 3.6); c.stroke();
    c.strokeStyle = '#222'; c.beginPath(); c.arc(80, 120, 50, 3.4, 5.0); c.stroke();
    text(c, 'dhoby', 14, 170, 34, '#222'); text(c, 'ghaut', 14, 206, 34, '#c8302a');
  });
  for (const s of [-1, 1]) {
    const x = s > 0 ? bx1 : bx0, rot = s > 0 ? FE : FW;
    box(stone, x - 0.5, -0.5, d1, x + 0.5, ROOF, d1 + 1.6, 'yY');
    B.onWall(banner, x + s * 0.5, 2.9, Z(d1 + 0.8), 1.1, 2.2, rot, paper, 0.05);
    B.hang(entrySign(A, st, e.id), x + s * 0.9, ROOF - 0.45, Z((d0 + d1) / 2), 4.2, 0.44, rot, ROOF, null);
    // glazed flank following the slope
    const g0 = d1 + 1.6, g1 = TOE - 3;
    box(stone, x - 0.2, -0.5, g0, x + 0.2, 1.3, TOE);
    const n = Math.round((g1 - g0) / 1.5);
    for (let i = 0; i < n; i++) {
      const a = g0 + ((g1 - g0) * i) / n, b = g0 + ((g1 - g0) * (i + 1)) / n;
      g.quad(glazing, [x, 1.3, Z(a)], [x, 1.3, Z(b)], [x, under(b) + 0.1, Z(b)], [x, under(a) + 0.1, Z(a)]);
      o.cbox(frame, x, 1.3, Z(a), 0.1, under(a) - 1.2, 0.1, 'yY');
    }
    o.tube(frame, [x, 2.6, Z(g0)], [x, 2.6, Z(KNEE + 5)], 0.04, 4);
    // inner wall closing the lobby beside the shaft
    box(S.cream, s > 0 ? m1 : bx0, PLINTH, S_TOP - 1.5, s > 0 ? bx1 : m0, ROOF, S_TOP - 1.2, 'yY');
  }
  // end wall over the mouth
  box(S.cream, bx0, -0.5, lip, bx1, ROOF, lip + 0.3, 'yY');
  box(stone, bx0, -0.5, TOE - 3, bx1, 1.4, TOE);
  B.onWall(dirSign(A, [{ d: 'd', codes: ['NS24', 'NE6', 'CC1'], t: 'Trains' }]), EX, 2.8, Z(lip), 3.6, 0.43, outRot, lit());
  B.hang(dirSign(A, [{ d: 'd', t: 'Way in' }]), EX, ROOF - 0.6, Z(S_TOP - 1.6), 1.8, 0.22, outRot, ROOF, dirSign(A, [{ d: 'u', ex: e.id, t: e.id === 'A' ? 'Handy Road' : 'Penang Road' }]));
  for (let s = d0 + 1.5; s < lip; s += 3.2) for (const x of [-3, 2]) B.downlight(x, ROOF - 0.01, Z(s), 6, 7);
  lamps.push([bx1 + 1, 3.6, Z(10)], [EX, 3.6, Z(14)]);

  // planting
  const bed = (x0: number, s0: number, x1: number, s1: number, n: number, bloom: number) => {
    box(stone, x0, e.apron - 0.1, s0, x1, 0.75, s1, 'yY'); fl({ c: 0x3a2e24, p: P.concrete, r: 0.95 }, x0, s0, x1, s1, 0.72);
    for (let i = 0; i < n; i++) shrub(B, r, r.range(x0 + 0.2, x1 - 0.2), 0.72, Z(r.range(s0 + 0.2, s1 - 0.2)), bloom);
  };
  bed(bx1 + 0.5, d1 + 0.2, bx1 + 2.3, TOE - 2, 46, 0xe88aa8);
  bed(bx0 - 2.3, d1 + 0.2, bx0 - 0.5, TOE - 2, 30, 0xe0603a);
  bed(bx1 + 0.6, HEAD_D + 0.3, hx1 - 0.8, d0 - 0.1, 8, 0xe0603a);
}
function roundSec(hw: number, y: number, t: number, R: number): [number, number][] {
  const out: [number, number][] = [];
  for (const [cx, cy, a0] of [[hw - R, y + R, -PI / 2], [hw - R, y + t - R, 0], [-hw + R, y + t - R, PI / 2], [-hw + R, y + R, PI]])
    for (let i = 0; i <= 4; i++) { const a = a0 + (i / 4) * PI / 2; out.push([cx + Math.cos(a) * R, cy + Math.sin(a) * R]); }
  return out;
}
function shrub(B: Build, r: Rng, x: number, y: number, z: number, bloom: number) {
  const h = r.range(0.4, 0.8), f: Surf = { c: r.pick([0x3a5a26, 0x4a6a2a, 0x2f4c24, 0x56702c]), p: P.leaf, r: 0.6 };
  for (let i = 0; i < 10; i++) {
    const a = r.range(0, PI * 2), ca = Math.cos(a), sa = Math.sin(a), L = h * r.range(0.6, 1.2), reach = L * r.range(0.4, 0.9), w = r.range(0.06, 0.1);
    const pt = (t: number, s: number): V3 => { const d = reach * t, ww = w * Math.sin(Math.PI * Math.min(0.97, t * 0.85 + 0.1)) * s; return [x + ca * d - sa * ww, y + L * Math.sin(t * 1.9), z + sa * d + ca * ww]; };
    for (let k = 0; k < 2; k++) {
      const t0 = k / 2, t1 = t0 + 0.5, uv: [number, number, number, number] = [0, t0, 1, t1];
      B.o.quad(f, pt(t0, -1), pt(t0, 1), pt(t1, 1), pt(t1, -1), uv, 0); B.o.quad(f, pt(t0, 1), pt(t0, -1), pt(t1, -1), pt(t1, 1), uv, 0);
    }
    if (i % 3 === 0) {
      const [px, py, pz] = pt(0.8, 0), b: Surf = { c: bloom, r: 0.6 }, q = 0.07;
      B.o.quad(b, [px - q, py + 0.05, pz + q], [px + q, py + 0.05, pz + q], [px + q, py + 0.08, pz - q], [px - q, py + 0.08, pz - q], undefined, 0);
      B.o.quad(b, [px - q, py, pz], [px + q, py, pz], [px + q, py + 0.12, pz], [px - q, py + 0.12, pz], undefined, 0);
    }
  }
}
