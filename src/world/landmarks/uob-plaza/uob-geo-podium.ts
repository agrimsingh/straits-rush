// Frontage of the UOB Plaza podium after commons-137279416 and commons-69886432:
// broad glazed links, a set-back top floor before a raised roof screen, capped piers and a beamed city room.
import { offsetRing, ringEdges, type Edge, type MeshBuilder, type Ring, type Surface } from '../_kit/kit';
import { bar, front, medallion, onEdge, post, rect } from './geom';
import { PASS, PIERS, POD, T2 } from './plan';
import { FRONT, MARK, PART, Q1 } from './uob-geo-plan';
import type { GeoMats, Wall } from './uob-geo-shade';
import { band, run, wall, type Run } from './uob-geo-walls';

const whole = (e: Edge, y0: number, y1: number, bays: number, o: Partial<Run> = {}): Run => ({ e, t0: 0, t1: e.len, y0, y1, bays, ...o });

function ledge(b: MeshBuilder, s: Surface, r: Ring, y: number, out: number, h: number, k = 0.04) {
  b.shade({ glow: k, phase: 3 }, () => b.extrude(s, offsetRing(r, out), y, y + h, { bottom: true, smooth: 0, holes: [offsetRing(r, -0.4)] }));
}

export interface PodiumKit { pod: Wall; podUp: Wall; p3: Surface }

export function podiumFront(b: MeshBuilder, g: GeoMats, K: PodiumKit) {
  const m = g.m, { x0, x1, z0, z1, soffit: ys, top, upper } = POD;
  const slabR = rect(x0, z0, x1, z1), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, deep = b.lod === 0 ? 99 : 0, low = b.lod < 2 ? 99 : 0;
  const trim = g.part(15, PART.trim), cap = g.part(15, PART.cap), screen = g.part(15, PART.screen), bow = g.part(15, PART.bow);
  const D = FRONT.skin;
  for (const e of ringEdges(slabR)) {
    const n = Math.abs(e.n[1]) > 0.9 ? 15 : 12;
    wall(b, K.pod, whole(e, ys, top, n, { k: 0.035 }), e.n[1] < -0.9 ? low : deep, D);
  }
  if (b.lod < 2) {
    // stepped foot and head of the slab
    ledge(b, trim, slabR, ys - 0.15, D + 0.25, 0.55, 0.05);
    ledge(b, cap, slabR, ys + 0.4, D + 0.08, 0.3, 0.03);
    ledge(b, trim, slabR, top - 0.45, D + 0.35, 1.3);
    // grey caps carry the piers into the foot of the slab
    for (const x of [PIERS.xw, PIERS.xe]) for (const [z, r] of [[z0, Math.PI], [z1, 0]] as const) b.at(x, 0, z, r, () => b.shade({ glow: 0.03 }, () => {
      for (const s of [-1, 1]) {
        const c = (s * (PIERS.hw + 0.8)) / 2, w = (PIERS.hw - 0.8) / 2 + 0.1;
        bar(b, cap, c - w, c + w, ys - 0.4, ys + 0.8, -0.5, D + 0.4);
      }
    }));
  }

  // glazed links to the towers, rising beside the top floor
  const lt = FRONT.link;
  for (const r of [rect(Q1.s1, -12.5, x0, 10), rect(x1, -16.5, T2[0] - 8, 12)]) {
    for (const e of ringEdges(r)) run(b, m.link, whole(e, ys, lt, Math.max(1, Math.round(e.len / 1.5)), { k: 0 }));
    b.cap(m.roof, r, lt); b.shade({ glow: 0.3 }, () => b.cap(m.soffit, r, ys, true));
    if (b.lod < 2) {
      for (const y of [ys - 0.1, lt - 0.25]) ledge(b, trim, r, y, 0.12, 0.3, 0.02);
    }
  }

  // set-back top floor
  const ins = FRONT.inset, up = rect(x0 + 0.5, z0 + ins, x1 - 0.5, z1 - ins);
  b.cap(m.roof, up, upper);
  const bw = FRONT.bow;
  for (const e of ringEdges(up)) {
    if (Math.abs(e.n[1]) < 0.9) { wall(b, K.podUp, whole(e, top, upper, 11, { k: 0 }), 0); continue; }
    const T = (x: number) => (e.b[0] > e.a[0] ? x - e.a[0] : e.a[0] - x);
    const seg = (a: number, c: number, n: number) => {
      const t0 = Math.min(T(a), T(c)), t1 = Math.max(T(a), T(c));
      if (!n) { run(b, K.p3, { e, t0, t1, y0: top, y1: upper, bays: (t1 - t0) / 3, k: 0 }, 3); return; }
      wall(b, K.podUp, { e, t0, t1, y0: top, y1: upper, bays: n, k: 0 }, e.n[1] < -0.9 ? low : deep, 0.6);
      if (b.lod < 2) onEdge(b, e, () => b.shade({ glow: 0 }, () => {
        const X = (t: number) => t - e.len / 2, w = (t1 - t0) / n, hw = w * 0.05;
        for (let i = 0; i <= n; i++) bar(b, trim, Math.max(X(t0), X(t0) + i * w - hw), Math.min(X(t1), X(t0) + i * w + hw), top + 0.6, upper - 0.8, 0.3, 1.1, false);
        bar(b, trim, X(t0), X(t1), upper - 0.8, upper, 0.3, 1.2);
      }));
    };
    const pw = 3.6;
    seg(x0 + 0.5, PIERS.xw - pw, 1); seg(PIERS.xw - pw, PIERS.xw + pw, 0);
    seg(PIERS.xw + pw, cx - bw, 2); seg(cx - bw, cx + bw, 0);
    seg(cx + bw, PIERS.xe - pw, 2); seg(PIERS.xe - pw, PIERS.xe + pw, 0);
    seg(PIERS.xe + pw, x1 - 0.5, 1);
  }
  // roof screen standing behind the top floor
  const scr = rect(x0 + 1.5, z0 + FRONT.screenIn, x1 - 1.5, z1 - FRONT.screenIn);
  band(b, screen, scr, upper, FRONT.screen, 0.03);
  b.cap(m.roof, scr, FRONT.screen);
  if (b.lod === 2) return;
  ledge(b, trim, up, upper - 0.15, 0.3, 0.55, 0.05);
  ledge(b, cap, scr, FRONT.screen - 0.35, 0.15, 0.4, 0.03);
  for (const x of [PIERS.xw, PIERS.xe]) for (const [z, s] of [[z0, -1], [z1, 1]] as const) {
    const zz = z - s * 3.8, r = rect(x - 3.6, zz - 3, x + 3.6, zz + 3);
    band(b, K.p3, r, top, upper + 0.8, 0.05); b.cap(m.roof, r, upper + 0.8);
    ledge(b, trim, r, upper + 0.5, 0.25, 0.5, 0.05);
    b.at(x, 0, zz + s * 3, s < 0 ? Math.PI : 0, () => {
      front(b, m.reveal, -1.3, 1.3, top + 1.7, top + 4.3, 0.03);
      medallion(b, m.metal, 0, top + 3.0, 0.25, 1.15);
      b.shade({ glow: 0.03 }, () => {
        for (const k of [-1, 1]) {
          bar(b, trim, k * 1.45 - 0.18, k * 1.45 + 0.18, top + 1.5, top + 4.5, 0, 0.3);
          front(b, m.reveal, k * 2.4 - 0.28, k * 2.4 + 0.28, top + 4.6, top + 5.15, 0.03);
        }
        bar(b, trim, -1.63, 1.63, top + 4.3, top + 4.65, 0, 0.35);
        bar(b, trim, -1.63, 1.63, top + 1.35, top + 1.7, 0, 0.35);
      });
    });
  }
  // bowed glazed bay between the pavilions
  for (const [z, ang] of [[z0 + ins + 0.4, Math.PI / 2], [z1 - ins - 0.4, -Math.PI / 2]] as const) {
    b.save().translate(cx, top, z).scale(bw / 3.4, 1, 1.15);
    const arc = { from: ang - Math.PI / 2, to: ang + Math.PI / 2 }, n = b.pick(16, 8);
    b.shade({ glow: 0.05 }, () => {
      b.lathe(bow, [[2.4, -1.6], [3.4, -0.6], [3.4, 1.0]], 0, 0, 0, n, arc);
      b.lathe(m.skylight, [[3.2, 1.0], [3.2, 3.9]], 0, 0, 0, n, arc);
      b.lathe(bow, [[3.0, 3.9], [3.5, 3.9], [3.5, 4.6], [0, 4.8]], 0, 0, 0, n, arc);
    });
    b.restore();
  }
  b.block(m.plant, x1 - 16, FRONT.screen, cz, 10, 2.5, 14, { top: m.roof });
  b.block(m.plant, x0 + 8, FRONT.screen, cz + 4, 5, 2, 8, { top: m.roof });

  // cross beams over the city room, above the clearance of the passage
  const beam = g.mark(m.soffit, MARK.beam), col = g.mark(m.clad, MARK.column);
  b.shade({ glow: 0.3 }, () => {
    for (let z = z0 + 9; z < z1 - 6; z += 8) b.box(beam, [x0 + 1, ys - 1.1, z - 0.6], [PASS.x1, ys, z + 0.6], { top: false, bottom: true });
    for (const x of [PASS.x0 + 0.6, PASS.x1 - 1.2]) b.box(beam, [x - 0.6, ys - 1.1, z0 + 3], [x + 0.6, ys, z1 - 3], { top: false, bottom: true });
  });
  // one column at the corner of the banking hall, clear of the driving line
  post(b, col, PASS.x1 + 1.6, z0 + 5, 0.7, 0.7, -0.5, ys, 0.1);
}
