// Ground storey: shopfront bays, covered walkways, loading docks and service walls.
import { clamp, shadeHex, mixHex } from '../../core/geom';
import { groundRing, isSetBack, wallWithHoles } from '../../core/shapes';
import { F_ALL, F_BACK, F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, at, frameBetween, frameOf } from '../../core/sink';
import type { Frame } from '../../core/sink';
import type { Edge, Frontage, Part, Vec3 } from '../../core/types';
import { knob } from './styles';
import { ceiling, rngFor } from './util';
import type { K, Look } from './util';

const COL = F_FRONT | F_BACK | F_LEFT | F_RIGHT;

export function frontsByEdge(k: K, part: Part): Map<number, Frontage[]> {
  const m = new Map<number, Frontage[]>();
  for (const f of k.ctx.frontages) if (f.part === part.index) { const l = m.get(f.edge); if (l) l.push(f); else m.set(f.edge, [f]); }
  return m;
}

function dockEdge(part: Part, fe: Map<number, Frontage[]>, k: K): Edge | null {
  let best: Edge | null = null, bs = -1;
  for (const e of part.edges) {
    if (e.front || fe.has(e.i) || e.len < 16 || e.ctx.abut >= 2 || isSetBack(k.ctx, e)) continue;
    const s = Math.min(e.len, 60) * (1.3 - e.rank) * (e.ctx.roadClass === 1 ? 2 : e.ctx.roadClass === 5 ? 0.2 : 1);
    if (s > bs) { bs = s; best = e; }
  }
  return best;
}

export interface GroundOpts { plinth?: string; col?: string; beam?: string; loose?: boolean }
export function groundFloor(k: K, part: Part, L: Look, H: number, o: GroundOpts = {}): void {
  const { g, ctx, near } = k, { b, plan } = ctx, p = L.p, gy = b.groundY;
  const fe = frontsByEdge(k, part);
  if (plan.walkable) {
    g.surf({ mat: L.soffitMat, color: L.soffit, ao: 0.6 }); g.cap(part.poly, gy + H, part.holes, true);
    g.surf(L.mat, L.p.trim);
    for (const e of part.edges) { const n = Math.max(1, Math.round(e.len / 10)); for (let i = 0; i < n && k.bud.can(100); i++) { const f = frameOf(e, gy), s = (i * e.len) / n; g.box(f, s + 0.2, -1, -1, s + 1, H, -0.2, COL); } }
    const o = part.obb; g.surf('glass', p.glass); g.block(o.c[0], gy - 1, o.c[1], Math.min(6, o.hu * 0.8), H + 1, Math.min(5, o.hv), o.u[0], o.u[1]);
    return;
  }
  const inner = groundRing(ctx, part), n = part.poly.length;
  const granite = L.style === 'granite' || L.style === 'clad';
  const plinth = o.plinth ?? (granite ? mixHex(shadeHex(p.wall, 0.78), '#4a4540', 0.2) : shadeHex(p.wall, 0.92));
  const deep = plan.recess > 6;
  const pmat = granite ? 'granite' : L.style === 'tropical' ? 'concrete' : L.mat;
  const docks = knob(p, 'dock'), de = docks > 0 ? dockEdge(part, fe, k) : null;
  const plaza = !o.loose && docks <= 0 && part.area > 1000;
  let colLen = 0; for (const e of part.edges) if (isSetBack(ctx, e)) colLen += e.len;
  const spacing = Math.max(L.style === 'strata' ? 6 : deep ? 14 : L.style === 'granite' ? 9 : 10, colLen / (near ? (o.loose ? 140 : 60) : o.loose ? 14 : 12));
  const colW = L.style === 'granite' || deep ? 1.3 : L.style === 'strata' ? 0.7 : 0.9;

  if (k.heavy) {
    // distant shell without setback
    for (const e of part.edges) {
      if (e.ctx.abut >= H) continue;
      g.facade(fe.has(e.i) || e.rank > 0.4 ? L.glass : L.solid); g.rect(frameOf(e, gy), 0, -3, e.len, H, 0, [e.s0, 0], 0.75, 0.7);
    }
    for (const h of part.holes) { g.facade(L.solid); g.walls(h, ctx.skirtY, gy + H); }
    return;
  }
  for (const e of part.edges) {
    if (e.ctx.abut >= H) continue;
    const f = frameOf(e, gy), fs = fe.get(e.i) ?? [], back = isSetBack(ctx, e);
    const d = back ? -plan.recess : 0, lo = -3;
    const a = inner[e.i], c = inner[(e.i + 1) % n];
    const proj = (q: number[]) => (q[0] - e.a[0]) * e.t[0] + (q[1] - e.a[1]) * e.t[1];
    let s0 = back || plan.recess >= 0.05 ? proj(a) : 0, s1 = back || plan.recess >= 0.05 ? proj(c) : e.len;
    if (fs.length) { s0 = Math.min(s0, fs[0].s + fs[0].opening.from); const z = fs[fs.length - 1]; s1 = Math.max(s1, z.s + z.opening.to); }
    if (s1 - s0 < 0.15) continue;
    const ao0 = back ? (deep ? 0.55 : 0.7) : 0.9, ao1 = back ? (deep ? 0.4 : 0.55) : 0.85;
    if (!near && back && e.len < 8) { g.facade(L.glass); g.rect(f, 0, lo, e.len, H, 0, [e.s0, 0], 0.6, 0.6); continue; }
    if (!near) {
      if (fs.length || back || e.rank > 0.35) { g.facade(L.glass); g.rect(f, s0, lo, s1, H, d, [Math.round(e.s0 / 4.5) * 4.5, 0], ao0, ao1); }
      else { g.surf(pmat, plinth); g.rect(f, s0, lo, s1, H, d, [e.s0, 0], ao0, ao1); }
    } else if (fs.length) {
      const holes = fs.map((q) => ({ s0: q.s + q.opening.from, s1: q.s + q.opening.to, h0: q.floorY - gy, h1: q.floorY - gy + q.opening.top }));
      g.surf(pmat, plinth);
      wallWithHoles(ctx, f, s0, lo, s1, H, holes, d, (x0, y0, x1, y1) => g.rect(f, x0, y0, x1, y1, d, [e.s0, 0], ao0, ao1));
      // shop pilasters give the plinth some depth
      if (k.bud.can(fs.length * 8, 1500)) for (const q of fs) {
        const x = q.s, w = Math.min(0.35, q.opening.from);
        if (q.s > 0.5 && w > 0.1) { g.surf(L.mat === 'timber' ? 'concrete' : L.mat, shadeHex(p.wall, 0.85)); g.box(f, x - w, lo + 2, d, x + w, H, d + 0.18, F_FRONT | F_LEFT | F_RIGHT); }
      }
    } else if (e === de) {
      dockWall(k, L, f, s0, s1, H, docks, plinth);
    } else if ((back || o.loose || (plaza && e.rank > 0.25) || e.rank > 0.32 || (L.style === 'atrium' && e.rank > 0.3)) && e.ctx.abut < 1) {
      // glazing on exposed walls without shop units
      if (e.len < 6) { g.facade(L.glass); g.rect(f, s0, 0, s1, H, d, [e.s0, 0], ao0, ao1); g.surf('granite', plinth); g.rect(f, s0, lo, s1, 0, d); }
      else {
        g.surf(pmat, plinth); g.rect(f, s0, lo, s1, 0.3, d + 0.05, [e.s0, 0]);
        g.rect(f, s0, H - 1.1, s1, H, d + 0.08, [e.s0, 0], 0.8, 0.9);
        g.facade(L.glass); g.rect(f, s0, 0.3, s1, H - 1.1, d, [e.s0, 0], ao0, ao1);
        if (k.bud.can(e.len, 1800)) { g.surf(L.mat, shadeHex(p.wall, 0.9)); const m = Math.max(1, Math.round((s1 - s0) / 12)); for (let i = 0; i <= m; i++) { const x = clamp(s0 + ((s1 - s0) * i) / m, s0 + 0.5, s1 - 0.5); g.box(f, x - 0.5, -1, d, x + 0.5, H - 1.1, d + 0.25, F_FRONT | F_LEFT | F_RIGHT); } }
      }
    } else serviceWall(k, L, f, e, s0, s1, H, d, plinth);

    if (!back) continue;
    const top = gy + H, A: Vec3 = [e.a[0], top, e.a[1]], B: Vec3 = [e.b[0], top, e.b[1]];
    g.baseSlot = L.lit; g.surf({ mat: L.soffitMat, color: L.soffit, ao: 0.75 });
    g.quad(A, [a[0], top, a[1]], [c[0], top, c[1]], B, [0.9, 0.9, 0.7, 0.7]);
    g.baseSlot = L.main;
    if (plan.recess >= 0.8 && e.len > (near ? 3 : 15)) {
      // downstand beam closes the joint between arcade and facade
      if (near) {
        g.surf({ mat: L.mat, color: o.beam ?? p.trim, glow: 0.06 }); g.box(f, 0, H - 0.6, -0.45, e.len, H, 0, F_FRONT | F_BACK | F_BOTTOM);
        g.light('#ffe6c4', 2.2); ceiling(g, f, 1, -plan.recess * 0.55, e.len - 1, -plan.recess * 0.55 + 0.18, H - 0.03);
      }
      const cc = o.col ?? (L.style === 'atrium' || L.style === 'clad' ? '#b4b4b0' : L.style === 'tropical' ? '#6d6b67' : p.wall);
      g.surf({ mat: L.style === 'tropical' ? 'concrete' : o.col ? 'paint' : L.style === 'atrium' || L.style === 'clad' ? 'metal' : L.mat, color: cc, glow: 0.12 });
      const m = Math.max(1, Math.round(e.len / spacing)), r = ctx.plan.recess;
      const round = near && !deep && (L.style === 'atrium' || L.style === 'clad');
      // columns stand on the piers between shop units so signs stay clear
      const every = Math.max(1, Math.round(spacing / (fs[0]?.width ?? spacing)));
      const at0 = fs.length > 1 ? fs.filter((_, i) => i % every === 0).map((q) => q.s) : Array.from({ length: m }, (_, i) => ((i + 0.5) * e.len) / m);
      for (const at1 of at0) {
        const s = clamp(at1, colW, e.len - colW), dz = -Math.min(r * 0.3, colW * 0.7 + 0.3);
        if (round && k.bud.can(16, 1500)) { const q = at(f, s, 0, dz); g.cyl(q[0], gy - 1, q[2], colW / 2, H + 1, 8, colW / 2, false); }
        else g.box(f, s - colW / 2, -1, dz - colW / 2, s + colW / 2, H, dz + colW / 2, near ? COL : F_FRONT | F_LEFT | F_RIGHT, 0.8);
      }
    }
    for (const [nb, q, r] of [[part.edges[(e.i + n - 1) % n], e.a, a], [part.edges[(e.i + 1) % n], e.b, c]] as [Edge, number[], number[]][]) {
      if (isSetBack(ctx, nb) || Math.hypot(q[0] - r[0], q[1] - r[1]) < 0.1) continue;
      g.surf({ mat: pmat, color: plinth, ao: 0.7 });
      const s1f = frameBetween([q[0], q[1]], [r[0], r[1]], gy), s2f = frameBetween([r[0], r[1]], [q[0], q[1]], gy);
      g.rect(s1f, 0, lo, s1f.len, H); g.rect(s2f, 0, lo, s2f.len, H);
    }
  }
  if (part.holeEdges.length) for (const h of part.holes) { g.facade(L.glass); g.walls(h, ctx.skirtY, gy + H, 0, 0.7, 0.9, gy); }
}

/** Plain rear wall with panel joints, fire doors and vents. */
function serviceWall(k: K, L: Look, f: Frame, e: Edge, s0: number, s1: number, H: number, d: number, col: string) {
  const { g } = k;
  g.facade(L.solid); g.rect(f, s0, -3, s1, H, d, [e.s0, 0], 0.8, 0.95);
  const w = s1 - s0;
  if (w < 14 || e.ctx.abut >= 1 || !k.bud.can(40, 1500)) return;
  const r = rngFor(k.seed, e.i, 77);
  g.surf('granite', shadeHex(col, 0.7)); g.box(f, s0, -1, d, s1, 0.6, d + 0.08, F_FRONT | F_TOP);
  for (let s = s0 + r.range(3, 10); s < s1 - 6; s += r.range(14, 32)) {
    if (r.chance(0.55)) { g.surf('metal', '#55595b'); g.rect(f, s, 0.05, s + 1.9, 2.4, d + 0.1); g.surf('concrete', shadeHex(col, 1.05)); g.box(f, s - 0.3, 2.6, d, s + 2.2, 2.8, d + 0.7, F_FRONT | F_TOP | F_BOTTOM | F_LEFT | F_RIGHT); g.light('#f0f0e0', 1.5); g.rect(f, s + 0.7, 2.45, s + 1.2, 2.58, d + 0.12); }
    else { g.surf('louvre', '#6c7072'); g.box(f, s, H - 2.6, d, s + r.range(3, 5), H - 0.8, d + 0.12, F_FRONT | F_TOP | F_BOTTOM); }
  }
}

/** Loading docks: tall shutter doors under a steel canopy, with a hazard stripe and bumpers. */
function dockWall(k: K, L: Look, f: Frame, s0: number, s1: number, H: number, count: number, col: string) {
  const { g } = k, r = rngFor(k.seed, 91);
  g.facade(L.solid); g.rect(f, s0, -3, s1, H, 0, [0, 0], 0.8, 0.95);
  const bw = 5.5, gap = 1.2, n = clamp(Math.min(Math.round(count), Math.floor((s1 - s0 - 6) / (bw + gap))), 1, 4), W = n * (bw + gap) - gap;
  const x0 = s0 + 3 + (s1 - s0 - 6 - W) * r.range(0.15, 0.85), dh = Math.min(4.6, H - 0.9);
  if (dh < 2.6) return;
  for (let i = 0; i < n; i++) {
    const x = x0 + i * (bw + gap);
    g.surf('rubber', '#2a2b2c');
    g.rect(f, x - 0.3, -0.5, x + bw + 0.3, dh + 0.3, 0.05);
    g.surf('shutter', r.chance(0.2) ? '#3a3c3e' : '#8a8d8e'); g.rect(f, x, 0, x + bw, dh, 0.09, undefined, 0.9, 0.6);
    g.surf('paint', '#b8962e'); g.rect(f, x - 0.3, dh + 0.3, x + bw + 0.3, dh + 0.5, 0.06);
    for (const bx of [x - 0.75, x + bw + 0.45]) { g.surf('paint', '#c2a02c'); g.box(f, bx, -0.5, 0.5, bx + 0.25, 1.1, 0.75, F_ALL & ~F_BACK & ~F_BOTTOM); }
  }
  g.surf('metal', shadeHex(col, 0.8)); g.box(f, x0 - 1, Math.min(dh + 0.55, H - 0.3), 0, x0 + W + 1, Math.min(dh + 0.85, H), 2.6);
  g.light('#fff0d8', 2.5); for (let i = 0; i < n; i++) { const x = x0 + i * (bw + gap) + bw / 2; ceiling(g, f, x - 0.8, 1.2, x + 0.8, 1.5, Math.min(dh + 0.55, H - 0.3) - 0.03); }
}
