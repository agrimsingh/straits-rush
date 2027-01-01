// Gothic cathedral assembled from mapped parts: aisled nave, transepts, apse and a western tower with a tall spire.
import { roofMaterial } from '../../core/facade';
import { clamp, simplify } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import { at, frameBetween } from '../../core/sink';
import type { Frame } from '../../core/sink';
import type { Building, OBB, Part, Vec2 } from '../../core/types';
import { M, W2, faces, obbIn, tube } from './fitted';
import { BACK, TOPCAP, bx, disc, hz, t3 } from './kit';
import { HORZ, VERT, annulus, archivolt, blk, dentils } from './relief';
import { pitched, slope } from './roof';

interface Plan { nave: Part; cross: Part; tower: Part; body: Part; f: Frame; L: number; nw: number; tw: number; tl: number; c0: number; c1: number; cd0: number; cd1: number }

function planOf(b: Building): Plan | null {
  if (b.parts.length < 4) return null;
  const ground = b.parts.filter((q) => q.onGround), body = b.parts[b.main];
  const tower = ground.filter((q) => q !== body && q.obb.hu < q.obb.hv * 1.4 && q.obb.hv > 3.5).sort((a, c) => c.src.y1 - a.src.y1)[0];
  if (!tower) return null;
  const arms = ground.filter((q) => q !== body && q !== tower && q.obb.hu > q.obb.hv * 2.5);
  if (arms.length < 2) return null;
  const off = (q: Part) => Math.abs((tower.obb.c[0] - q.obb.c[0]) * q.obb.v[0] + (tower.obb.c[1] - q.obb.c[1]) * q.obb.v[1]);
  const nave = arms.reduce((a, c) => (off(c) < off(a) ? c : a)), cross = arms.find((q) => q !== nave)!;
  let u = nave.obb.u; if ((tower.obb.c[0] - nave.obb.c[0]) * u[0] + (tower.obb.c[1] - nave.obb.c[1]) * u[1] < 0) u = [-u[0], -u[1]];
  // frame on the tower front, looking out along the nave axis
  const t: Vec2 = [u[1], -u[0]], o = nave.obb.c, along = (q: Vec2) => (q[0] - o[0]) * u[0] + (q[1] - o[1]) * u[1], across = (q: Vec2) => (q[0] - o[0]) * t[0] + (q[1] - o[1]) * t[1];
  const ext = (q: Part, fn: (v: Vec2) => number) => { const v = q.poly.map(fn); return [Math.min(...v), Math.max(...v)]; };
  const [ta0, ta1] = ext(tower, along), [tc0, tc1] = ext(tower, across), [c0, c1] = ext(cross, across), [ca0, ca1] = ext(cross, along);
  const f: Frame = { x: o[0] + u[0] * ta1, y: b.groundY, z: o[1] + u[1] * ta1, tx: t[0], tz: t[1], nx: u[0], nz: u[1], len: 0 };
  return { nave, cross, tower, body, f, L: ta1 + nave.obb.hu, nw: nave.obb.hv, tw: (tc1 - tc0) / 2, tl: ta1 - ta0, c0, c1, cd0: ca0 - ta1, cd1: ca1 - ta1 };
}
export const isCathedral = (b: Building, part: Part) => part.p.x.hall === 'cathedral' && !b.override?.mass && !!planOf(b);

export function cathedral(ctx: BuildCtx, part: Part) {
  const P = planOf(ctx.b)!;
  if (part.index !== P.body.index) return;
  const m = new M(ctx, part, { grime: 0.6 }), g = m.g, lod = m.lod, gy = m.gy, p = m.p, f = P.f;
  const k = ctx.b.h / 63, TIP = 61 * k, SH = 28 * k, EAVE = 14 * k, RIDGE = 8 * k, AISLE = 9.5 * k;
  const rm = roofMaterial(p.roofMat);
  const look = { roof: () => m.s(rm, p.roof, 0), ridge: () => m.s(rm, p.roof, 0), gable: () => m.w(0.12), under: () => m.w(0.1, 0.7), fascia: () => m.w(0.12), vent: () => m.w(0.1) };
  const { nw, tw, tl, L, c0, c1, cd0, cd1 } = P;
  const nave: OBB = { c: W2(f, 0, -(L + tl) / 2), u: [f.nx, f.nz], v: [f.tx, f.tz], hu: (L - tl) / 2, hv: nw };
  const arm = obbIn(f, c0, c1, cd0, cd1);
  m.deep = 0.6;
  const glassFill: ['glass', string, number] = ['glass', p.glass, 1.8];
  const lancet = (q: Frame, c: number, w: number, h0: number, h1: number, d = 0) => {
    m.arched(q, c - w / 2, h0, c + w / 2, h1, { arch: 'pointed', fill: glassFill, d, sw: 0.3, sd: 0.3, sc: m.wall, bars: [w > 3 ? 4 : 2, 2], barCol: m.wall });
    if (lod) return;
    // outer hood mould over the archivolt
    const up = Math.min(w * 0.8, (h1 - h0) * 0.7); m.w(0.14);
    archivolt(g, q, 'pointed', c - w / 2 - 0.3, c + w / 2 + 0.3, h1 - up, h1 + 0.3, 0.2, 8, d, 0.48);
  };
  const buttress = (q: Frame, s: number, w: number, H: number, D: number) => {
    m.w(0.14);
    blk(g, q, s - w, m.sk, s + w, H * 0.45, 0, D, VERT); blk(g, q, s - w * 0.85, H * 0.45, s + w * 0.85, H * 0.8, 0, D * 0.65, VERT); blk(g, q, s - w * 0.7, H * 0.8, s + w * 0.7, H, 0, D * 0.35, VERT);
    for (const [h, a, b, ww] of [[H * 0.45, D, D * 0.65, w], [H * 0.8, D * 0.65, D * 0.35, w * 0.85]]) g.quad(at(q, s - ww, h, a), at(q, s + ww, h, a), at(q, s + ww * 0.85, h + 0.8, b), at(q, s - ww * 0.85, h + 0.8, b));
    hz(g, q, s - w * 0.7, s + w * 0.7, H, 0, D * 0.35);
  };
  const pinnacle = (x: number, z: number, y0: number, y1: number, r: number, tip: number) => {
    m.w(0.14);
    if (lod < 2) tube(g, x, gy + y0, z, r, y1 - y0, 4, r, 0.16 * m.on, 0.12 * m.on, true, Math.PI / 4);
    tube(g, x, gy + y1, z, r, tip, 4, 0.02, 0.16 * m.on, 0.1 * m.on, true, Math.PI / 4);
  };

  // ---- tower and spire
  const tf = faces(f, -tw, tw, -tl, 0), [sx, sz] = W2(f, 0, -tl / 2), R = tw * 0.82;
  m.wash(0, 2.4);
  for (const q of tf) {
    const c = q.len / 2;
    m.w(0.14);
    if (lod === 2) g.rect(q, 0, m.sk, q.len, SH);
    else { m.face(q, 0, m.sk, q.len, SH, 0, 1, 1, [0.19, 0.12]); }
    if (lod < 2) {
      for (const o of [-1, 0, 1]) m.arched(q, c + o * 2.2 - 0.7, SH - 7.5 * k, c + o * 2.2 + 0.7, SH - 3 * k, { arch: 'pointed', fill: ['louvre', '#a4a5a4', 0.1], sw: 0.25, sd: 0.3, sc: m.wall, depth: 0.9 });
      for (const o of [-1, 1]) lancet(q, c + o * 1.8, 1.8, 10 * k, 17.5 * k);
      m.w(0.14); m.cornice(q, -0.4, q.len + 0.4, SH, 0, 0.7, 0.9); m.cornice(q, -0.3, q.len + 0.3, 19 * k + 0.5, 0, 0.5, 0.6);
      if (!lod) { m.cornice(q, -0.2, q.len + 0.2, 8.5 * k, 0, 0.4, 0.5); dentils(g, q, 1.5, q.len - 1.5, SH - 0.9, 0, 0.8, 0.35, 0.5, 0.3); }
      m.box(q, 0, SH, q.len, SH + 1.4, -0.4, 0, TOPCAP | BACK);
      if (q === tf[0]) {
        // the west door stands on whichever wall is outermost
        const out = Math.max(0, ...simplify(part.poly, 1.2).filter((v) => Math.abs((v[0] - f.x) * f.tx + (v[1] - f.z) * f.tz) < tw + 2).map((v) => (v[0] - f.x) * f.nx + (v[1] - f.z) * f.nz));
        if (!lod) { m.w(0.12); bx(g, q, c - 3, m.sk, c + 3, 7.6, out - 1, out + 0.1, TOPCAP); }
        m.arched(q, c - 1.8, 0, c + 1.8, 6.5, { arch: 'pointed', fill: ['timber', '#5a4636', 0.2], d: out + 0.1, sw: 0.7, sd: 1.0, sc: m.wall, sill: false });
      }
      if (!lod) for (const s of [0.7, q.len - 0.7]) buttress(q, s, 0.7, SH - 0.9, 1.4);
    }
    m.wash(0, 2.4);
    const [x, z] = W2(q, 0.5, -0.5); pinnacle(x, z, SH - 1, SH + 4 * k, 1.0, 5 * k);
  }
  if (lod < 2) { m.w(0.1); hz(g, tf[0], 0, tf[0].len, SH, -tl, 0); }
  m.wash(SH, 2.2, '#ffb870');
  m.s('plaster', '#e6d2b4', 0.2);
  const rot = Math.atan2(-f.nz, f.nx) + Math.PI / 8, seg = lod === 2 ? 4 : 8, sp = TIP - SH;
  const st: [number, number, number][] = [[0.95, 0, 0.6], [0.8, 0.14, 0.5], [0.48, 0.5, 0.4], [0.03, 1, 0.3]];
  for (let i = 0; i < 3; i++) tube(g, sx, gy + SH + st[i][1] * sp, sz, R * st[i][0], (st[i + 1][1] - st[i][1]) * sp, seg, R * st[i + 1][0], st[i][2] * m.on, st[i + 1][2] * m.on, true, rot);
  if (!lod) {
    m.w(0.16);
    for (let i = 0; i < 4; i++) { const q = tf[i], c = q.len / 2, d = -tl / 2 + R * 0.85; bx(g, q, c - 1.1, SH, c + 1.1, SH + 5 * k, d - 1.5, d); t3(g, q, c - 1.2, SH + 5 * k, c + 1.2, SH + 5 * k, c, SH + 8.5 * k, d); }
    for (let i = 0; i < 8; i++) { const a = rot + (i * Math.PI) / 4; pinnacle(sx + Math.cos(a) * R * 1.02, sz - Math.sin(a) * R * 1.02, SH, SH + 3.5 * k, 0.45, 3.5 * k); }
  }
  if (lod < 2) { m.s('metal', '#b8b4aa', 0.3); m.mast(sx, gy + TIP - 0.5, sz, 3, f.tx, f.tz); }

  // ---- nave and transepts
  m.wash(0, 2.6);
  m.w(0.13);
  for (const q of [...faces(f, -nw, nw, -L, -tl), ...faces(f, c0, c1, cd0, cd1)]) { m.face(q, 0, m.sk, q.len, EAVE, 0, 1, 1, [0.19, 0.06]); if (!lod) m.cornice(q, 0, q.len, EAVE, 0, 0.5, 0.6); }
  pitched(g, nave, gy + EAVE, RIDGE, 'gable', lod ? 0 : 0.3, lod, look, 0, false);
  pitched(g, arm, gy + EAVE, RIDGE * 0.9, 'gable', lod ? 0 : 0.3, lod, look, 0, false);
  // apse
  const [ax, az] = W2(f, 0, -L);
  m.w(0.13); tube(g, ax, ctx.skirtY, az, nw, EAVE - m.sk, 10, nw, 0.16 * m.on, 0.12 * m.on);
  m.s(rm, p.roof, 0); g.cyl(ax, gy + EAVE, az, nw + 0.2, RIDGE, 10, 0.05, false);

  // transept ends with paired pinnacles
  const af = faces(f, c0, c1, cd0, cd1);
  for (const q of [af[1], af[3]]) {
    const c = q.len / 2;
    for (const s of [0.4, q.len - 0.4]) { const [x, z] = W2(q, s, -0.4); pinnacle(x, z, lod === 2 ? EAVE : m.sk, EAVE + 5 * k, 0.9, 6 * k); }
    if (lod < 2) { lancet(q, c, 3.6, 4 * k, EAVE - 1.2); m.w(0.12); if (lod) disc(g, q, c, EAVE + 3.2 * k, 0.8, 8, 0.05); else { annulus(g, q, c, EAVE + 3 * k, 0.9, 0.35, 12, 0, 0.4); for (const s of [1.2, q.len - 1.2]) buttress(q, s, 0.7, EAVE, 1.6); } }
  }
  if (lod === 2) return;

  // ---- aisles and porches following the mapped outline
  const AW = nw + 4.2, outer = simplify(part.poly, 1.2);
  m.w(0.13);
  const rim = outer.map((a, i) => frameBetween(a, outer[(i + 1) % outer.length], gy));
  for (const q of rim) m.face(q, 0, m.sk, q.len, AISLE, 0, 1, 1, [0.19, 0.06]);
  m.s(rm, p.roof, 0); g.cap(outer, gy + AISLE);
  if (!lod) { m.w(0.13); g.sweep(outer, gy + AISLE - 0.4, [[0.2, 0], [0.2, 1.2], [-0.2, 1.2], [-0.2, 0.4]]); }
  // lean-to aisle roofs between tower and transept
  for (const sg of [-1, 1]) {
    const a = at(f, sg * (AW + 0.3), AISLE, -tl), b = at(f, sg * (AW + 0.3), AISLE, cd1), c = at(f, sg * nw, AISLE + 2.2, cd1), d = at(f, sg * nw, AISLE + 2.2, -tl);
    m.s(rm, p.roof, 0); if (sg > 0) slope(g, a, b, c, d); else slope(g, b, a, d, c);
    const q = sg > 0 ? frameBetween(W2(f, AW, -tl), W2(f, AW, cd1), gy) : frameBetween(W2(f, -AW, cd1), W2(f, -AW, -tl), gy);
    m.w(0.13); m.face(q, 0, m.sk, q.len, AISLE, 0, 1, 1, [0.19, 0.06]);
    if (!lod) { m.cornice(q, 0, q.len, AISLE, 0, 0.45, 0.5); blk(g, q, 0, 1.6, q.len, 1.9, 0, 0.25, HORZ); }
    const n = Math.max(2, Math.round(q.len / 4.6)), bw = q.len / n;
    for (let i = 0; i < n; i++) lancet(q, (i + 0.5) * bw, 2.2, 2.4, AISLE - 1.2);
    if (!lod) for (let i = 0; i <= n; i++) { const s = clamp(i * bw, 0.5, q.len - 0.5); buttress(q, s, 0.6, AISLE, 1.8); const [x, z] = W2(q, s, 0.3); pinnacle(x, z, AISLE, AISLE + 1.2, 0.6, 2.6); }
  }
  // windows on the remaining exposed stretches
  for (const q of rim) {
    if (q.len < 4) continue;
    const mx = (q.x + q.tx * q.len / 2) - f.x, mz = (q.z + q.tz * q.len / 2) - f.z, dd = mx * f.nx + mz * f.nz, ss = mx * f.tx + mz * f.tz;
    if (dd > cd1 && Math.abs(ss) < AW + 2.5) continue;
    if (dd > cd0 - 1 && dd < cd1 + 1 && ss > c0 - 1 && ss < c1 + 1) continue;
    const n = Math.max(1, Math.floor(q.len / 4.5));
    for (let j = 0; j < n; j++) { lancet(q, ((j + 0.5) * q.len) / n, 1.8, 3, AISLE - 1.5); if (!lod && j) buttress(q, (j * q.len) / n, 0.45, AISLE - 0.4, 1.1); }
  }
  for (const q of [af[0], af[2]]) for (let s = 3; s < q.len - 2; s += 5) {
    const w = q === af[0] ? c0 + s : c1 - s; if (Math.abs(w) < nw + 14) continue;
    lancet(q, s, 2, 4, EAVE - 1.5);
  }
  for (const sg of [-1, 1]) { const [x, z] = W2(f, sg * nw, -L); pinnacle(x, z, 0, EAVE + 2, 0.9, 6 * k); }
}
