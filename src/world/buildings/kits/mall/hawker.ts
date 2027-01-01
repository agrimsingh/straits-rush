// Open-sided hawker centre: columns, ventilated roof, stall rows and tables.
import { clamp, distToRing, mixHex, obbCorners, obbPoint, pointInPoly, safeInset, shadeHex } from '../../core/geom';
import { F_BACK, F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, at, frameOf } from '../../core/sink';
import type { Frame, Sink } from '../../core/sink';
import type { Material, OBB, Part, Vec3 } from '../../core/types';
import { boxiness, coarse, obbFrame, rngFor } from './util';
import type { K, Look } from './util';

/** Eave and ridge heights above ground. OSM often overstates single-storey halls. */
export function hallDims(part: Part, levels?: number): { eave: number; ridge: number; storeys: number } {
  const storeys = (levels ? levels >= 2 : part.top >= 13.5 || /amoy street|tiong bahru market|albert cent/i.test(part.p.label)) && part.top >= 9 ? 2 : 1;
  const eave = storeys === 2 ? clamp(part.top - 2, 7, 8.5) : clamp(Math.min(part.p.gf, part.top - 0.6), 3, 5);
  const span = part.obb.hv;
  const rise = storeys === 2 ? clamp(span * 0.15, 1.2, 3) : clamp(Math.min(span, 12) * 0.6, 1.5, 7);
  return { eave, ridge: eave + Math.max(1.5, Math.min(rise, Math.max(part.top - eave + 2, 2.5))), storeys };
}

const STALLS = ['#a8322a', '#2c5688', '#d0a43a', '#3c7a52', '#cfcac0', '#c96a2c', '#2f2f30', '#4a8aa0'];

function roofPlane(g: Sink, a: Vec3, b: Vec3, c: Vec3, d: Vec3, col: string, near: boolean, mat: Material = 'metal') {
  const len = Math.hypot(b[0] - a[0], b[2] - a[2]), sl = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
  g.surf({ mat, color: col, rough: 0.6 }); g.quad(a, b, c, d, [0.88, 0.88, 1, 1], [0, 0, len, 0, len, sl, 0, sl]);
  if (!near) return;
  // standing seams down the slope
  const L3 = (p: Vec3, q: Vec3, t: number): Vec3 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t + 0.07, p[2] + (q[2] - p[2]) * t];
  g.surf({ mat, color: shadeHex(col, 0.8), rough: 0.6 });
  const n = Math.min(24, Math.floor(len / 3)), w = 0.1 / len;
  if (mat === 'metal') for (let i = 1; i < n; i++) { const t = i / n; g.quad(L3(a, b, t), L3(a, b, t + w), L3(d, c, t + w), L3(d, c, t)); }
  const o = (q: Vec3): Vec3 => [q[0], q[1] - 0.15, q[2]];
  g.surf({ mat: 'timber', color: '#8a7a66', ao: 0.7 }); g.quad(o(b), o(a), o(d), o(c));
}

function hallRoof(k: K, o: OBB, yE: number, yR: number, L: Look, vent: boolean, ov = 0.8) {
  const { g, near } = k, p = L.p, col = p.roof, mat: Material = p.roofMat === 'clay' ? 'clay' : 'metal';
  const Lh = o.hu + ov, W = o.hv + ov, rise = yR - yE;
  const P = (u: number, v: number, y: number): Vec3 => { const q = obbPoint(o, u, v); return [q[0], y, q[1]]; };
  const both = (u: number, v0: number, y0: number, v1: number, y1: number, c: string) => {
    roofPlane(g, P(u, -v0, y0), P(-u, -v0, y0), P(-u, -v1, y1), P(u, -v1, y1), c, near, mat);
    roofPlane(g, P(-u, v0, y0), P(u, v0, y0), P(u, v1, y1), P(-u, v1, y1), c, near, mat);
  };
  const slopeY = (v: number, v1: number, y1: number) => yE + ((y1 - yE) * (W - v)) / (W - v1);
  if (vent) {
    // lower slopes, then a raised clerestory monitor over the ridge
    const vw = W * 0.26, yv = yE + rise * 0.55, cl = clamp(rise * 0.25, 1, 1.6), yt = Math.max(yR, yv + cl + 1), mu = o.hu - 1.5;
    both(Lh, W, yE, vw, yv, col);
    both(mu + 0.8, vw + 0.8, yv + cl - 0.3, 0, yt, shadeHex(col, 0.95));
    const mo: OBB = { ...o, hu: mu, hv: vw };
    g.surf({ mat: 'glass', color: '#4a6068', glow: 0.5 }); g.walls(obbCorners(mo), yv - 0.4, yv + cl);
    if (near) { g.surf('paint', p.trim); g.walls(obbCorners(mo, 0.04), yv - 0.1, yv + 0.25); }
    gables(k, mo, yv + cl - 0.2, [[vw, yv + cl - 0.1], [0, yt - 0.15], [-vw, yv + cl - 0.1]], L, 'glass');
    gables(k, o, yE, [[o.hv, slopeY(o.hv, vw, yv) - 0.1], [vw, yv - 0.1], [-vw, yv - 0.1], [-o.hv, slopeY(o.hv, vw, yv) - 0.1]], L);
  } else {
    both(Lh, W, yE, 0, yR, col);
    gables(k, o, yE, [[o.hv, slopeY(o.hv, 0, yR) - 0.1], [0, yR - 0.15], [-o.hv, slopeY(o.hv, 0, yR) - 0.1]], L);
  }
  if (near) { g.surf('paint', p.trim); g.walls(obbCorners(o, ov), yE - 0.3, yE + 0.02); }
}

function gables(k: K, o: OBB, yE: number, prof: [number, number][], L: Look, mat: Material = 'plaster') {
  for (const side of [1, 3]) {
    const f = obbFrame(o, side, yE), m = f.len / 2;
    const cl = prof.map(([v, y]) => [m + v, y - yE] as [number, number]);
    cl.push([cl[cl.length - 1][0], -0.3], [cl[0][0], -0.3]);
    k.g.surf({ mat, color: mat === 'glass' ? '#4a6068' : L.p.wall }); k.g.shape(f, cl, 0);
    if (k.near) {
      const bk: Frame = { x: f.x + f.tx * f.len, y: f.y, z: f.z + f.tz * f.len, tx: -f.tx, tz: -f.tz, nx: -f.nx, nz: -f.nz, len: f.len };
      k.g.surf({ mat: 'plaster', color: L.p.wall, ao: 0.6 }); k.g.shape(bk, cl.map(([s, h]) => [f.len - s, h] as [number, number]), 0.1);
    }
  }
}

export function hawkerHall(k: K, part: Part, L: Look) {
  const { g, ctx, near } = k, { b } = ctx, p = L.p, gy = b.groundY, o = part.obb;
  const { eave, ridge, storeys } = hallDims(part, b.src.levels);
  const r = rngFor(k.seed, part.index, 8);
  if (!part.onGround || part.area < 80) {
    g.facade(L.main); g.walls(part.poly, part.onGround ? ctx.skirtY : part.y0, Math.min(part.y1, gy + eave + (part.onGround ? 1 : 99))); g.surf('metal', p.roof); g.cap(part.poly, Math.min(part.y1, gy + eave + (part.onGround ? 1 : 99)), part.holes);
    if (!part.onGround) g.cap(part.poly, part.y0, part.holes, true);
    return;
  }
  const yE = gy + eave, clear = storeys === 2 ? 4 : eave;
  // floor slab
  g.surf('concrete', '#8a857c'); g.walls(part.poly, ctx.skirtY, gy + 0.15); g.surf('tile', '#9c9080'); g.cap(part.poly, gy + 0.15, part.holes);

  // roof
  const boxy = boxiness(part);
  if (!part.holes.length && boxy > 0.72) {
    // wide halls are a row of parallel ventilated roofs
    const nb = storeys === 1 && o.hv > 13 ? clamp(Math.round(o.hv / 11), 2, 4) : 1;
    if (storeys === 2) {
      g.surf('concrete', shadeHex(p.trim, 0.8)); g.cap(part.poly, yE);
      const inner = safeInset(part.poly, 2.5); g.surf('metal', p.roof);
      const top = safeInset(inner, Math.min(6, o.hv * 0.5)); g.loft(inner, yE + 0.3, top, gy + ridge); g.cap(top, gy + ridge); g.walls(inner, yE, yE + 0.3);
      g.surf('concrete', p.trim); g.walls(part.poly, yE, yE + 1);
    } else for (let i = 0; i < nb; i++) {
      const hv = o.hv / nb, sub: OBB = { ...o, c: obbPoint(o, 0, -o.hv + hv * (2 * i + 1)), hv };
      const rise = nb === 1 ? ridge - eave : Math.min(ridge - eave + 0.5, hv * 0.62);
      hallRoof(k, nb === 1 ? o : { ...sub, hv: hv - 0.3 }, yE, yE + rise * (i % 2 ? 0.9 : 1), L, hv > 6.5, nb === 1 ? 0.8 : 0.5);
    }
  } else {
    const outer = near ? part.poly : coarse(part.poly, 16, o.hu);
    g.surf('paint', p.trim); g.walls(outer, yE - 0.4, yE);
    g.surf('metal', p.roof);
    if (!part.holes.length) { const inner = safeInset(outer, Math.min(6, o.hv * 0.5)); g.loft(outer, yE, inner, gy + Math.min(ridge, eave + 3.5)); g.cap(inner, gy + Math.min(ridge, eave + 3.5)); }
    else { g.cap(outer, yE, part.holes); if (near) g.sweep(outer, yE, [[0, 0], [-4, 2.2], [-8, 0]]); }
    g.baseSlot = L.lit; g.surf({ mat: 'concrete', color: '#a89e90', ao: 0.65 }); if (near) g.cap(outer, yE - 0.4, part.holes, true); g.baseSlot = L.main;
  }

  if (storeys === 2) {
    g.facade(L.main); g.walls(part.poly, gy + clear, yE, 0, 0.9, 1, gy + clear);
    g.surf({ mat: 'concrete', color: '#a8a296', ao: 0.6 }); g.cap(part.poly, gy + clear, part.holes, true);
  }

  // perimeter columns and fascia beam
  let per = 0; for (const e of part.edges) per += e.len;
  const step = Math.max(near ? 7 : 16, per / (near ? 50 : 10));
  const front = part.edges.find((e) => e.front);
  for (const e of part.edges) {
    const f = frameOf(e, gy);
    if (e.ctx.abut < 3) {
      if (!near && e.len < 12) continue;
      if (e.len > 3) { const m = Math.max(1, Math.round(e.len / step)); g.surf('concrete', p.wall); for (let i = 0; i < m; i++) { const s = Math.max(0.3, (i * e.len) / m); g.box(f, s - 0.25, 0, -0.6, s + 0.25, clear - 0.3, -0.1, near ? 15 : F_FRONT | F_LEFT | F_RIGHT, 0.8); } }
      g.surf(L.mat, p.trim); g.box(f, 0, clear - 0.6, -0.5, e.len, clear, -0.15, near ? F_FRONT | F_BACK | F_BOTTOM | F_TOP : F_FRONT);
      if (near && e.len > 14 && e !== front && r.chance(0.4)) { g.surf('concrete', shadeHex(p.wall, 0.9)); g.box(f, 0.5, 0, -0.5, e.len * 0.35, 0.9, -0.25, 31, 0.8); }
      // name board hung on the perimeter beam
      if (p.label && e.len > 10 && k.labels > 0 && (e === front || (Math.abs(e.t[0] * (front?.t[0] ?? 0) + e.t[1] * (front?.t[1] ?? 0)) < 0.5 && e.len > 15))) {
        k.labels--; const sw = Math.min(e.len - 2, 12), x = e.len / 2, hy = storeys === 2 ? clear - 0.5 : clear - 1.05;
        g.surf('paint', p.accent); g.box(f, x - sw / 2, hy, -0.2, x + sw / 2, hy + 1, 0.12, F_LEFT | F_RIGHT | F_BOTTOM | F_TOP | F_BACK);
        g.sign(f, x - sw / 2, hy, x + sw / 2, hy + 1, 0.13, { text: p.label, bg: p.accent, fg: '#dcd8cc', glow: 1.6, boardGlow: 0.35, face: 'condensed', pad: 0.08 });
      }
    } else { g.surf('plaster', p.wall); g.rect(f, 0, 0, e.len, eave); g.quad(at(f, e.len, 0, -0.2), at(f, 0, 0, -0.2), at(f, 0, eave, -0.2), at(f, e.len, eave, -0.2)); }
  }

  // stall rows: one double row down the middle, more on wide halls
  const rows = o.hv > 16 ? 2 : 1, depth = Math.min(4, o.hv * 0.35), len = Math.max(4, o.hu * 1.5);
  const slot = L.lobby;
  const places = b.src.places ?? [];
  for (let ri = 0; ri < rows; ri++) {
    const vc = rows === 1 ? 0 : (ri ? 0.45 : -0.45) * o.hv;
    const row: OBB = { ...o, c: obbPoint(o, 0, vc), hu: len / 2, hv: depth };
    const sh = Math.min(3.6, clear - 0.3);
    // break into modules so concave plans stay inside
    const mods = Math.max(1, Math.round(len / (rows > 1 && o.hu > 30 ? 22 : 14))), mw = len / mods;
    for (let mi = 0; mi < mods; mi++) {
      const mod: OBB = { ...row, c: obbPoint(row, -row.hu + (mi + 0.5) * mw, 0), hu: mw / 2 - (mi % 2 ? 1.5 : 0.5) };
      if (mod.hu < 1.5) continue;
      const ring = obbCorners(mod);
      if (!ring.every((q) => pointInPoly(q[0], q[1], part.poly, part.holes) && distToRing(q[0], q[1], part.poly) > 2)) continue;
      g.surf('tile', '#b0a898'); if (near) g.prism(ring, gy, gy + sh); else g.walls(ring, gy, gy + sh);
      for (const side of [0, 2]) {
        const f = obbFrame(mod, side, gy);
        const n = Math.max(1, Math.round(f.len / 3.6)), w = f.len / n;
        if (!near) { g.surf({ mat: 'paint', color: mixHex('#b8a890', r.pick(STALLS), 0.3), glow: 0.7 }); g.rect(f, 0, 0.8, f.len, sh - 0.1, 0.05); continue; }
        for (let i = 0; i < n; i++) {
          const x = i * w, c = r.pick(STALLS);
          if (r.chance(0.1)) { g.surf('shutter', '#8d8f8c'); g.rect(f, x + 0.1, 0.15, x + w - 0.1, sh - 1, 0.04); }
          else {
            g.pane(f, slot, x + 0.12, 1.1, x + w - 0.12, sh - 1, 0.04, { seed: i + mi * 7 });
            g.surf('metal', '#a4a6a6'); if (k.bud.can(6, 1200)) g.box(f, x + 0.12, 0.95, 0, x + w - 0.12, 1.12, 0.4, F_FRONT | F_TOP);
          }
          const pl = places.length ? places[(mi * 8 + i * 2 + side / 2) % places.length] : null;
          if (pl && k.text > 0) { k.text--; g.sign(f, x + 0.08, sh - 0.95, x + w - 0.08, sh - 0.1, 0.05, { text: pl.name.slice(0, 22), bg: c, fg: c === '#cfcac0' || c === '#d0a43a' ? '#7a1e18' : '#dcd8cc', glow: 1, boardGlow: 0.8, face: 'condensed' }); }
          else { g.surf({ mat: 'paint', color: c, glow: 0.9 }); g.rect(f, x + 0.08, sh - 0.95, x + w - 0.08, sh - 0.1, 0.05); }
        }
      }
    }
  }
  // tables and lights between stalls and the edge
  if (near) {
    const aisle = o.hv - depth;
    const lanes: number[] = [];
    if (rows === 1) { if (aisle > 5) for (let v = depth + 3.5; v < o.hv - 2.5; v += 4) lanes.push(v); }
    else for (let v = 2.2; v < o.hv * 0.45 - depth - 2.5; v += 4) lanes.push(v);
    {
      let cnt = 0; const tcol = r.pick(['#c7a46a', '#b9b6ae', '#c98a5a']);
      for (let u = -o.hu + 5; u < o.hu - 4 && cnt < 36; u += 4.5) for (const sg of [-1, 1]) for (const v of lanes) {
        const q = obbPoint(o, u + r.range(-0.3, 0.3), sg * v);
        if (cnt >= 36 || distToRing(q[0], q[1], part.poly) < 2 || !pointInPoly(q[0], q[1], part.poly, part.holes)) continue;
        cnt++;
        g.surf('paint', mixHex(tcol, '#d0ccc4', r.next() * 0.3)); g.block(q[0], gy + 0.85, q[1], 1.2, 0.07, 1.2, o.u[0], o.u[1], 63);
        g.surf('metal', '#555555'); g.block(q[0], gy + 0.1, q[1], 0.12, 0.8, 0.12, o.u[0], o.u[1], 15);
        g.surf('paint', '#b0603e'); for (const s2 of [-1, 1]) { const t = obbPoint({ ...o, c: q }, s2 * 0.95, 0); g.block(t[0], gy + 0.15, t[1], 0.35, 0.45, 0.35, o.u[0], o.u[1], 31); }
      }
    }
    g.light('#f2f6ff', 2.5);
    const nu = Math.min(8, Math.max(1, Math.round(len / 10)));
    for (let i = 0; i < nu; i++) for (const sg of [-1, 1]) {
      const q = obbPoint(o, -len / 2 + ((i + 0.5) * len) / nu, sg * (rows === 1 ? Math.min(o.hv - 2, depth + 3) : 3));
      if (pointInPoly(q[0], q[1], part.poly)) g.block(q[0], gy + Math.min(clear - 0.4, 3.8), q[1], 2.4, 0.08, 0.15, o.u[0], o.u[1], 63);
    }
  }
}
