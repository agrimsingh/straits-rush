import { roofMaterial } from '../../core/facade';
import { clamp, obbCorners, obbPoint, pointInPoly, shadeHex, inset, mixHex, simplify } from '../../core/geom';
import { roofCap, roofHeight } from '../../core/shapes';
import type { OBB, Part, Vec2 } from '../../core/types';
import { knob } from './styles';
import { GREENS, V, rngFor, roofSpots } from './util';
import type { K, Look } from './util';

/** OSM pyramid roof cells lose half their height in core; recover it for free-standing caps. */
export function capHeight(part: Part): number {
  const rh = roofHeight(part);
  if (part.p.roofline === 'pyramidal' && part.src.roofH && !part.onGround) {
    const body = part.top - part.base, want = clamp(part.src.roofH, rh, body);
    return body - want < 4 ? body : want;
  }
  return rh;
}

function pyramid(k: K, part: Part, y: number, rh: number, L: Look, night: boolean) {
  const { g } = k, p = L.p, ring = part.poly, c = part.obb.c, apex = V(c, y + rh);
  const glassy = part.src.roofMat === 'glass' || p.roofMat === 'glass';
  const col = glassy ? p.glass : mixHex(p.roof, '#c8c8c4', 0.6);
  for (let i = 0; i < ring.length; i++) {
    if (night && (rh >= 8 || (i + part.index) % 2 === 0)) g.surf({ mat: 'metal', color: mixHex(col, p.glow, 0.25), glow: rh >= 8 ? 0.1 + 0.06 * (i % 2) : 0.12 }); else g.surf({ mat: glassy ? 'glass' : 'metal', color: col, rough: 0.3 });
    g.face3(V(ring[i], y), V(ring[(i + 1) % ring.length], y), apex);
  }
  if (k.near && night && rh < 8) {
    g.light(p.glow, 2);
    const o = inset(ring, -0.08);
    if (p.glowMode === 'wash' || p.glowMode === 'edges') g.walls(o, y - 0.3, y);
  } else if (k.near && rh > 8 && k.bud.can(200, 200)) {
    g.surf('metal', '#8d9092');
    for (const q of ring.slice(0, 8)) g.beam(V(q, y), apex, 0.25, 3);
    for (let i = 1; i < 5; i++) { const t = i / 5, rr = ring.map((q) => [q[0] + (c[0] - q[0]) * t, q[1] + (c[1] - q[1]) * t] as Vec2); g.walls(rr, y + rh * t - 0.2, y + rh * t + 0.15); }
  }
}

export function roof(k: K, part: Part, L: Look, y: number, rh: number, simple: boolean) {
  const { g, ctx, near } = k, p = part.p;
  if (rh > 0.05) {
    if (p.roofline === 'pyramidal' && !part.holes.length) return pyramid(k, part, y, rh, L, k.ctx.b.parts.length > 20);
    if (simple && p.roofline !== 'slanted') { return pyramid(k, { ...part, poly: part.poly.length > 8 ? obbCorners(part.obb) : part.poly }, y, rh, L, false); }
    return roofCap(ctx, part, y, rh, L.main);
  }
  const green = part.src.roofMat === 'grass';
  const rm = green ? 'grass' : part.src.roofMat === 'glass' ? 'glass' : roofMaterial(p.roofMat === 'clay' ? 'membrane' : p.roofMat);
  g.surf(rm, green ? '#56663c' : rm === 'glass' ? p.glass : p.roof); g.cap(part.poly, y, part.holes);
  if (simple || part.area < 60) return;
  const par = p.roofline === 'flat' ? 0.5 : 1.1;
  g.surf(L.mat === 'timber' ? 'concrete' : L.mat, p.trim);
  const many = part.poly.length;
  if (near && k.bud.can(many * 6, 200)) { g.sweep(part.poly, y, [[0, 0], [0, par], [-0.35, par], [-0.35, 0]]); for (const h of part.holes) g.sweep(h, y, [[0, 0], [0, par]]); }
  else if (near || part.area > 2500) g.walls(part.poly, y, y + par);

  if (p.top === 'none') return;
  const blocked: Vec2[][] = part.covered.slice();
  const sky = knob(p, 'sky'), o = part.obb, r = rngFor(k.seed, part.index, 404);
  // skip dressing where most of the deck lies under other masses
  const hidden = blocked.length > 0 && [o.c, obbPoint(o, o.hu * 0.5, 0), obbPoint(o, -o.hu * 0.5, 0), obbPoint(o, 0, o.hv * 0.6), obbPoint(o, 0, -o.hv * 0.6)].filter((q) => part.covered.some((c) => pointInPoly(q[0], q[1], c))).length >= 4;
  if (sky > 0.05 && part.area > 1200 && !hidden && blocked.length < 30 && k.dress) {
    // one composed spine: skylight on the axis, garden wings either side, plant court beyond its end
    const hv = clamp(o.hv * 0.14, 3, 5.5);
    let spine: OBB | undefined;
    for (const t of [0.5, 0.35, 0.22]) { spine = roofSpots(o, part.poly, part.holes, blocked, clamp(o.hu * t, 6, 40), hv, 1, r, 4)[0]; if (spine) break; }
    if (spine) {
      skylight(k, spine, y, L); blocked.push(obbCorners(spine, 2));
      const beside = (du: number, dv: number, hu: number, w: number) => roofSpots({ ...spine!, c: obbPoint(spine!, du, dv), hu, hv: w }, part.poly, part.holes, blocked, hu, w, 1, r, 1.5)[0];
      if (sky > 0.55 || knob(p, 'green') > 0.25) {
        const w = clamp(o.hv * 0.2, 3.5, 10);
        for (const sd of [1, -1]) { const s = beside(0, sd * (hv + w + 4), spine.hu * 0.9, w); if (s) { garden(k, s, y, r); blocked.push(obbCorners(s, 1)); } }
      }
      if (part.area > 5000) {
        const w = clamp(o.hv * 0.2, 6, 11), hl = clamp(o.hu * 0.15, 7, 16);
        const s = beside(spine.hu + hl + 5, 0, hl, w) ?? beside(-(spine.hu + hl + 5), 0, hl, w) ?? beside(0, hv + w + 5, Math.min(hl * 1.5, spine.hu), w);
        if (s) { court(k, s, y, L); blocked.push(obbCorners(s, 2)); }
      }
    }
  }
  if (!hidden && part.area > 300 && k.roofs > 0) { k.roofs--; ctx.addRoof({ poly: part.poly, holes: part.holes, y, parapet: par, part, blocked }); }
}

function skylight(k: K, s: OBB, y: number, L: Look) {
  const { g } = k, ring = obbCorners(s), top = y + 0.8, rise = s.hv * 0.45;
  g.surf('concrete', '#8f8d88'); g.walls(ring, y, top);
  const P = (u: number, v: number, h: number) => V(obbPoint(s, u, v), h), L0 = s.hu - 0.2, W = s.hv - 0.1;
  g.surf({ mat: 'glass', color: mixHex(L.p.glass, '#8a9aa0', 0.5), glow: 0.3 });
  g.quad(P(L0, -W, top), P(-L0, -W, top), P(-L0, 0, top + rise), P(L0, 0, top + rise));
  g.quad(P(-L0, W, top), P(L0, W, top), P(L0, 0, top + rise), P(-L0, 0, top + rise));
  g.face3(P(L0, W, top), P(L0, -W, top), P(L0, 0, top + rise)); g.face3(P(-L0, -W, top), P(-L0, W, top), P(-L0, 0, top + rise));
  if (!k.near) return;
  g.surf('metal', '#b0b3b3');
  const n = Math.min(16, Math.round(L0 / 2.2));
  for (let i = 0; i <= n; i++) { const u = -L0 + (2 * L0 * i) / n; for (const sd of [-1, 1]) { const q = [P(u - 0.1, sd * W, top + 0.05), P(u + 0.1, sd * W, top + 0.05), P(u + 0.1, 0, top + rise + 0.05), P(u - 0.1, 0, top + rise + 0.05)]; sd > 0 ? g.quad(q[0], q[1], q[2], q[3]) : g.quad(q[1], q[0], q[3], q[2]); } }
}

function garden(k: K, s: OBB, y: number, r: ReturnType<typeof rngFor>) {
  const { g } = k, ring = obbCorners(s);
  g.surf('paving', '#9a948a'); g.prism(ring, y, y + 0.25);
  const lawn = obbCorners({ ...s, hu: s.hu - 1.5, hv: s.hv - 1.5 });
  g.surf('grass', '#56693a'); g.cap(lawn, y + 0.3);
  if (!k.near || !k.bud.can(220, 100)) return;
  g.surf('foliage', GREENS[1]);
  const edge = s.hv - 2.2;
  for (const sd of [-1, 1]) { const c = obbPoint(s, 0, sd * edge); g.block(c[0], y + 0.3, c[1], s.hu * 2 - 5, 0.8, 1, s.u[0], s.u[1], 31); }
  const n = clamp(Math.round(s.hu / 5), 2, 4);
  for (let i = 0; i < n; i++) {
    const q = obbPoint(s, ((i + 0.5) / n * 1.5 - 0.75) * s.hu, 0), sz = Math.min(edge - 0.6, r.range(1.6, 2.4)), h = r.range(2.2, 3);
    g.surf('timber', '#5a4a3c'); g.cyl(q[0], y + 0.3, q[1], 0.18, h, 5, 0.14, false);
    g.surf('foliage', shadeHex(r.pick(GREENS), 1.05)); g.blob(q[0], y + h + sz * 0.4, q[1], sz, sz * 0.75, sz, 6, 0.15, i);
  }
}

function court(k: K, s: OBB, y: number, L: Look) {
  const { g } = k, ring = obbCorners(s), h = 3.8;
  g.surf('louvre', '#80848a'); g.walls(ring, y, y + h, 0, 0.8, 1);
  g.surf('concrete', '#77756f'); g.cap(ring, y + 0.2);
  if (!k.near) { g.cap(ring, y + h); return; }
  g.surf({ mat: 'metal', color: '#6c7072', ao: 0.7 }); g.walls(ring.slice().reverse(), y, y + h);
  for (let i = -1; i <= 1; i++) {
    const q = obbPoint(s, (i * s.hu) / 1.7, 0);
    if (i === 0) { g.surf('concrete', shadeHex(L.p.wall, 0.8)); g.block(q[0], y, q[1], s.hu * 0.4, h + 1.5, s.hv, s.u[0], s.u[1]); continue; }
    g.surf({ mat: 'metal', color: '#a4a6a4', rough: 0.4 }); g.block(q[0], y, q[1], Math.min(6, s.hu * 0.5), 2.6, Math.min(6, s.hv * 0.9), s.u[0], s.u[1]);
    g.surf('rubber', '#2c2e30'); g.cyl(q[0], y + 2.6, q[1], Math.min(1.8, s.hv * 0.35), 0.4, 10);
  }
}

/** Thin elevated slabs over open ground (Millenia Walk's trellis) are drawn as an open lattice on piers. */
export function isTrellis(k: K, part: Part): boolean {
  if (part.onGround || part.top - part.base > 1.2 || part.base < 6 || part.area < 2500 || part.holes.length) return false;
  const o = part.obb; let sup = 0;
  for (const [u, v] of [[0, 0], [0.5, 0], [-0.5, 0], [0.3, 0.4], [-0.3, -0.4]]) {
    const q = obbPoint(o, u * o.hu, v * o.hv);
    if (k.ctx.b.parts.some((s) => s !== part && s.base < part.base - 2 && s.top > part.base - 1.5 && Math.abs(s.obb.c[0] - q[0]) < s.obb.hu + 5 && pointInPoly(q[0], q[1], s.poly))) sup++;
  }
  return sup <= 2;
}

export function trellis(k: K, part: Part, L: Look) {
  const { g, ctx, near } = k, o = part.obb, y = part.y0, step = near ? 9 : 24;
  g.surf('metal', '#a9aaa8');
  if (near) for (const e of part.edges) g.beam(V(e.a, y), V(e.b, y), 0.5, 4); else g.walls(simplify(part.poly, 5), y, y + 0.8);
  const line = (along: boolean, c: number) => {
    const dir = along ? o.u : o.v, half = along ? o.hu : o.hv, s = along ? obbPoint(o, -half - 1, c) : obbPoint(o, c, -half - 1);
    const ts: number[] = [];
    for (const e of part.edges) {
      const den = dir[0] * e.t[1] - dir[1] * e.t[0]; if (Math.abs(den) < 1e-6) continue;
      const qx = e.a[0] - s[0], qz = e.a[1] - s[1], u = (qx * dir[1] - qz * dir[0]) / den;
      if (u >= 0 && u < e.len) ts.push((qx * e.t[1] - qz * e.t[0]) / den);
    }
    ts.sort((a, b) => a - b);
    for (let i = 0; i + 1 < ts.length; i += 2) g.beam([s[0] + dir[0] * ts[i], y, s[1] + dir[1] * ts[i]], [s[0] + dir[0] * ts[i + 1], y, s[1] + dir[1] * ts[i + 1]], 0.3, 3);
  };
  const sp = Math.max(step, Math.sqrt(part.area / (near ? 90 : 8)));
  for (let v = -o.hv + sp; v < o.hv - 1; v += sp) line(true, v);
  for (let u = -o.hu + sp; u < o.hu - 1; u += sp) line(false, u);
  g.surf(L.mat, L.p.wall);
  let n = 0;
  for (let u = -o.hu + sp * 2; u < o.hu; u += sp * 3) for (let v = -o.hv + sp * 2; v < o.hv && n < 10; v += sp * 3) {
    const q = obbPoint(o, u, v);
    if (!pointInPoly(q[0], q[1], part.poly) || ctx.b.parts.some((s) => s.onGround && pointInPoly(q[0], q[1], s.poly))) continue;
    n++; g.block(q[0], ctx.b.groundY - 1, q[1], 1.4, y - ctx.b.groundY + 1, 1.4, o.u[0], o.u[1], 15);
  }
}
