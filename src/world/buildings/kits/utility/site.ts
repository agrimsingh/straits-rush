// Construction site: hoarding, partly built frame, safety netting, core, crane and site offices.
import { clamp, distToRing, mixHex, obbCorners, obbPoint, pointInPoly, safeInset, shadeHex, simplify } from '../../core/geom';
import type { Rng } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import { F_FRONT, F_LEFT, F_RIGHT, at, frameBetween, frameOf } from '../../core/sink';
import type { OBB, Part, Vec2 } from '../../core/types';
import { num, rngAt } from './util';

/** Inset frame outline; falls back to a box fitted inside awkward footprints. */
function frameRing(part: Part, d: number): Vec2[] | null {
  const src = part.poly.length > 16 ? simplify(part.poly, 3) : part.poly;
  const r = safeInset(src, d), o = part.obb;
  const fits = (q: Vec2[]) => q.every((c) => pointInPoly(c[0], c[1], part.poly, part.holes) && distToRing(c[0], c[1], part.poly) > d * 0.4);
  if (!part.holes.length && fits(r) && !r.some((c, i) => { const n = r[(i + 1) % r.length]; return !pointInPoly((c[0] + n[0]) / 2, (c[1] + n[1]) / 2, part.poly); })) return r;
  for (const k of [0.7, 0.55, 0.4, 0.28]) for (const [u, v] of [[0, 0], [0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]]) {
    const box = obbCorners({ ...o, c: obbPoint(o, u * o.hu, v * o.hv), hu: o.hu * k, hv: o.hv * k });
    if (fits(box)) return box;
  }
  return null;
}

function crane(ctx: BuildCtx, q: Vec2, y0: number, H: number, jib: number, ang: number, col: string) {
  const { g } = ctx, near = ctx.lod === 0, ux = Math.cos(ang), uz = Math.sin(ang), [x, z] = q, top = y0 + H;
  const P = (u: number, h: number, v = 0) => [x + ux * u - uz * v, top + h, z + uz * u + ux * v] as [number, number, number];
  g.surf('paint', col);
  if (near) {
    const w = 0.9;
    for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.block(x + a * w, y0, z + c * w, 0.22, H, 0.22, 1, 0, 15);
    for (let h = Math.max(y0, top - 48); h < top - 3; h += 4.5) { g.beam([x - w, h, z - w], [x + w, h + 4.5, z - w], 0.09, 3); g.beam([x + w, h, z + w], [x - w, h + 4.5, z + w], 0.09, 3); g.beam([x + w, h, z - w], [x + w, h + 4.5, z + w], 0.09, 3); g.beam([x - w, h, z + w], [x - w, h + 4.5, z - w], 0.09, 3); }
    if (top - 48 > y0) g.block(x, y0, z, 1.6, H - 48, 1.6);
    g.beam(P(-jib * 0.3, 0.4), P(jib, 0.4), 0.45, 4);
    g.beam(P(-jib * 0.3, 1.9), P(jib * 0.97, 1.1), 0.25, 3);
    for (let u = 0; u < jib - 5; u += 5) { const hh = (t: number) => 1.9 - (0.8 * (t + jib * 0.3)) / (jib * 1.27); g.beam(P(u, 0.5), P(u + 2.5, hh(u + 2.5)), 0.1, 3); g.beam(P(u + 2.5, hh(u + 2.5)), P(u + 5, 0.5), 0.1, 3); }
    g.beam(P(0, 0), P(0, 8), 0.6, 4); g.beam(P(0, 8), P(jib * 0.55, 1.4), 0.08, 3); g.beam(P(0, 8), P(-jib * 0.28, 1.5), 0.08, 3);
    g.surf('rubber', '#2a2a2a'); g.beam(P(jib * 0.6, 0), P(jib * 0.6, -H * 0.4), 0.06, 3);
    g.surf('paint', '#d0d0c8'); g.block(...xz(P(1.5, 0, 1.6), top - 2.4), 2, 2.2, 1.6, ux, uz, 63);
  } else {
    g.block(x, y0, z, 2, H, 2, ux, uz); const m = P(jib * 0.35, 0); g.block(m[0], top, m[2], jib * 1.3, 1.8, 1.4, ux, uz, 63);
  }
  const c = P(-jib * 0.27, 0); g.surf('concrete', '#8d8b86'); g.block(c[0], top - 2.5, c[2], 3.5, 3, 2.6, ux, uz, 63);
  g.light('#ff2a1a', 5); g.block(x, top + (near ? 8 : 2), z, 0.6, 0.6, 0.6);
}
const xz = (p: number[], y: number): [number, number, number] => [p[0], y, p[2]];

function hoarding(ctx: BuildCtx, part: Part, H: number, r: Rng) {
  const { g, b } = ctx, p = part.p, near = ctx.lod === 0, lo = ctx.skirtY - b.groundY;
  if (!near) {
    const ring = part.poly.length > 10 ? simplify(part.poly, b.parts.length > 2 ? 8 : 4) : part.poly;
    g.surf('metal', p.trim); g.walls(ring, ctx.skirtY, b.groundY + H); if (b.parts.length < 3) g.walls(ring.slice().reverse(), b.groundY, b.groundY + H);
    return;
  }
  let gate = part.edges.find((e) => e.front && e.len > 14) ?? null;
  // short internal codes such as 'IR2' make poor hoarding copy
  let labelled = p.label.length < 5, labelN = 0;
  for (const e of part.edges) {
    if (e.ctx.abut > 2.5) continue;
    const f = frameOf(e, b.groundY);
    g.surf({ mat: 'metal', color: p.trim, rough: 0.5 }); g.rect(f, 0, lo, e.len, H, 0, [e.s0, 0], 0.9, 1);
    g.surf({ mat: 'metal', color: '#9a9c9c', ao: 0.8 }); g.quad(at(f, e.len, lo, -0.15), at(f, 0, lo, -0.15), at(f, 0, H, -0.15), at(f, e.len, H, -0.15));
    g.surf('paint', p.accent); g.rect(f, 0, H - 0.5, e.len, H - 0.15, 0.03);
    if (e.len < 8) continue;
    if (e.rank >= 0.4) { g.surf({ mat: 'metal', color: '#5c6064', glow: 0 }); g.rect(f, 0, lo, e.len, 0.35, 0.04); for (let s = 6; s < e.len; s += part.area > 15000 ? 18 : 12) { g.light('#fff0d8', 2.2); g.rect(f, s, H + 0.05, s + 0.5, H + 0.2, 0.5); } }
    if (e === gate) {
      gate = null; const w = 8, s = (e.len - w) * r.range(0.2, 0.8);
      g.surf('metal', '#5d6266'); g.rect(f, s, 0, s + w, Math.min(H, 3), 0.05);
      for (let i = 0; i < 8; i++) { g.surf('paint', i % 2 ? '#c8a22a' : '#2a2a2a'); g.rect(f, s + i, 1.2, s + i + 1, 1.45, 0.07); }
      g.light('#ffb040', 3); g.box(f, s - 0.4, 3, 0.05, s - 0.1, 3.3, 0.3);
    }
    for (let s = r.range(4, 15); s < e.len - 14; s += r.range(25, 45)) {
      if (e.rank < 0.4) break;
      if (!labelled && (e.front || e.rank > 0.7) && e.len > 20) { labelled = part.area < 15000 || labelN++ > 2; g.sign(f, s, 0.6, s + 12, Math.min(H - 0.7, 2.6), 0.1, { text: p.label, bg: shadeHex(p.accent, 0.7), fg: '#dcdad4', face: 'sans', glow: 1.6, boardGlow: 0.3 }); }
      else {
        // abstract site graphics
        const gt = Math.min(H - 0.7, H > 4 ? 4.5 : 2.5), gw = H > 4 ? 13 : 9;
        g.surf({ mat: 'paint', color: mixHex(p.accent, '#4a5c6c', 0.6), glow: 0.2 }); g.rect(f, s, 0.8, s + gw, gt, 0.1);
        g.surf({ mat: 'paint', color: '#c9c6be', glow: 0.2 }); g.quad(at(f, s + 2, 0.8, 0.13), at(f, s + 4.5, 0.8, 0.13), at(f, s + 5.5, gt, 0.13), at(f, s + 3, gt, 0.13));
        for (let i = 0; i < 4; i++) g.rect(f, s + 6 + i, 0.8, s + 6.7 + i, 0.8 + (gt - 0.8) * (0.3 + ((i * 5 + Math.round(s)) % 4) * 0.17), 0.13);
      }
    }
  }
}

export function site(ctx: BuildCtx, part: Part, cheap: boolean) {
  const { g, b } = ctx, p = part.p, near = ctx.lod === 0 && !cheap, gy = b.groundY;
  const r = rngAt(b.seed, part.index), rs = rngAt(b.seed, 999);
  const hoard = clamp(num(p, 'hoard', 3), 2, 12), stage = clamp(num(p, 'stage', 0.5), 0, 1);
  const yard = gy + 0.2;
  if (part.onGround) { hoarding(cheap ? { ...ctx, lod: 1 } : ctx, part, hoard, r); g.surf('gravel', p.roof); const yr = !near && part.poly.length > 16 && !part.holes.length ? simplify(part.poly, 3) : part.poly; g.cap(yr, yard, part.holes); }
  if (cheap) return;
  // placeholder heights in the data still imply a few storeys going up
  const guess = b.src.progress === undefined && b.h < 9;
  const final = guess && b.src.hSrc !== 0 && part.area > 600 ? clamp(Math.sqrt(part.area) * 0.5, 14, 45) : part.top;
  const built = (guess ? Math.max(final, b.h) : b.h) * stage;
  const y0 = part.onGround ? yard : part.y0, y1 = gy + Math.min(final, built) + 0.3;
  const FL = 3.8, nF = Math.floor((y1 - y0) / FL);
  const marg = part.onGround ? clamp(part.obb.hv * 0.2, 1.5, 10) : 0.5;
  const ring = nF >= 1 && part.area > 150 ? frameRing(part, marg) : null;
  let used: Vec2[] = ring ?? [];
  const footY = part.onGround ? yard : part.y0;
  if (ring && nF >= 1) {
    const top = y0 + nF * FL, openF = Math.min(3, Math.max(1, Math.floor(nF / 3))), netTop = top - openF * FL;
    let cx = 0, cz = 0; for (const q of ring) { cx += q[0] / ring.length; cz += q[1] / ring.length; }
    if (netTop > y0) {
      // darker inner frame seen through the gaps in the netting
      const park = ctx.spec(p, { pattern: 'bands', mat: 'concrete', wall: p.wall, trim: p.wall, floor: FL, bay: 8, win: [0.98, 0.5], sill: 0.3, interior: 'carpark', lit: 0.25, warm: 0.2, wear: 0.5 });
      const netFrom = Math.min(netTop, y0 + FL * Math.min(2, nF));
      g.facade(park); g.walls(ring, y0, netFrom, 0, 0.8, 1);
      if (netTop > netFrom + 1) {
        for (let i = 0; i < ring.length; i++) {
          const f = frameBetween(ring[i], ring[(i + 1) % ring.length], netFrom), hh = netTop - netFrom;
          const rr = rngAt(b.seed, i + 31 * part.index);
          // lower floors are stripped of netting as the frame matures
          const bare = (b.src.progress ?? 0.5) > 0.6 ? Math.floor((hh * 0.35) / FL) * FL : 0;
          if (bare > 0) { g.facade(park); g.rect(f, 0, 0, f.len, bare, 0, [0, netFrom - gy]); }
          if (near && f.len > 20) {
            const k = Math.round(f.len / 10), w = f.len / k;
            for (let j = 0; j < k; j++) {
              const gap = rr.chance(0.18) && hh - bare > 12 ? FL * rr.int(1, 2) : 0;
              if (gap) { g.facade(park); g.rect(f, j * w, bare, (j + 1) * w, bare + gap, 0, [0, netFrom - gy]); }
              g.surf('fabric', shadeHex(p.frame, rr.range(0.86, 1.1))); g.rect(f, j * w, bare + gap, (j + 1) * w, hh, 0, [j * w, netFrom - gy]);
            }
          } else { g.surf('fabric', p.frame); g.rect(f, 0, bare, f.len, hh, 0, [0, netFrom - gy]); }
          if (near) {
            g.surf('metal', '#a0a4a4'); const st = Math.max(FL * 2, hh / 8);
            for (let h = bare + st; h < hh - 1; h += st) g.rect(f, 0, h, f.len, h + 0.25, 0.06);
            if (f.len > 14 && hh > 10) { g.surf('paint', '#c8a43a'); g.box(f, f.len * 0.4, netFrom > y0 ? -(netFrom - y0) : 0, 0.2, f.len * 0.4 + 2.2, hh + 3, 0.8, F_FRONT | F_LEFT | F_RIGHT); }
          }
        }
      }
      g.surf('concrete', shadeHex(p.wall, 0.9)); g.cap(ring, netTop);
    }
    if (!part.onGround) { g.surf({ mat: 'concrete', color: p.wall, ao: 0.6 }); g.cap(ring, y0, [], true); }
    // exposed slabs at the working level
    for (let i = near ? 1 : openF; i <= openF; i++) {
      const y = netTop + i * FL;
      g.surf('concrete', p.wall);
      if (i === openF && near) { g.surf('timber', '#9a7a55'); }
      g.walls(ring, y - 0.35, y); if (near || i === openF) g.cap(ring, y); if (near) { g.surf({ mat: 'concrete', color: p.wall, ao: 0.55 }); g.cap(ring, y - 0.35, [], true); }
    }
    const cols: Vec2[] = [], step = near ? 7 : 14;
    for (let i = 0; i < ring.length; i++) {
      const f = frameBetween(ring[i], ring[(i + 1) % ring.length], 0), k = Math.max(1, Math.round(f.len / step));
      for (let j = 0; j < k && cols.length < (near ? 36 : b.parts.length > 2 ? 4 : 8); j++) { const a = at(f, 0.5 + ((f.len - 1) * j) / k, 0, -0.6); cols.push([a[0], a[2]]); }
    }
    g.surf('concrete', '#a3a19a');
    for (const c of cols) g.block(c[0], netTop, c[1], 0.7, top - netTop + (near ? 1.2 : 0), 0.7, part.obb.u[0], part.obb.u[1], near ? 31 : 1 | 4);
    // lift core runs ahead of the floors
    const c: Vec2 = pointInPoly(cx, cz, ring) ? [cx, cz] : part.obb.c, room = distToRing(c[0], c[1], ring);
    if (pointInPoly(c[0], c[1], ring) && room > 4) {
      const o: OBB = { ...part.obb, c, hu: Math.min(8, room * 0.6), hv: Math.min(5, room * 0.45) }, core = obbCorners(o), ct = top + (built > 20 ? 9 : 3);
      g.surf('concrete', '#a8a59d'); g.prism(core, netTop, ct);
      g.surf('paint', mixHex(p.accent, '#b0b0aa', 0.35)); g.walls(obbCorners(o, 0.5), ct - 4, ct + 0.5);
      if (near) { g.light('#fff2d8', 3); for (const q of obbCorners(o, 0.8)) g.block(q[0], ct + 0.6, q[1], 0.8, 0.5, 0.8, 1, 0, 63); }
      cranes(ctx, part, c, Math.max(footY, top - 2), ct - Math.max(footY, top - 2) + 14, ring, rs);
    } else cranes(ctx, part, obbPoint(part.obb, 0, 0), footY, y1 - footY + 16, ring, rs);
  } else if (part.onGround && part.area > 500 && (stage > 0 || (b.src.progress ?? 0) > 0) && (b.parts.length < 3 || part.index === b.main) && pointInPoly(part.obb.c[0], part.obb.c[1], part.poly, part.holes)) {
    // excavation works: pile caps and a tower base
    const o = part.obb;
    for (let i = 0; i < (near ? 10 : 2); i++) { const q = obbPoint(o, r.range(-0.6, 0.6) * o.hu, r.range(-0.6, 0.6) * o.hv); if (distToRing(q[0], q[1], part.poly) < 8 || !pointInPoly(q[0], q[1], part.poly, part.holes)) continue; g.surf('concrete', '#8f8c85'); g.block(q[0], yard, q[1], r.range(4, 9), r.range(0.6, 1.5), r.range(4, 8), o.u[0], o.u[1]); if (near) { g.surf('metal', '#5a4034'); g.block(q[0], yard, q[1], 0.8, 4, 0.8); } }
    used = [];
    cranes(ctx, part, o.c, yard, 35, null, rs);
  }
  // stacked site offices
  if (part.onGround && near && part.area > 800) {
    const e = part.edges.filter((q) => q.ctx.abut < 2 && q.len > 20).sort((a, c) => c.len - a.len)[0];
    if (e) {
      const f = frameOf(e, yard), n = clamp(Math.floor(e.len / 25), 1, 4), s0 = e.len * 0.15;
      for (let i = 0; i < n; i++) {
        const s = s0 + i * 6.4, mid = at(f, s + 3, 0, -3), bk = at(f, s + 3, 0, -5);
        if (!pointInPoly(bk[0], bk[2], part.poly, part.holes) || used.length && (pointInPoly(mid[0], mid[2], used) || pointInPoly(bk[0], bk[2], used))) break;
        const lv = r.int(1, 3);
        g.surf('metal', '#c4c6c4'); g.box(f, s, 0, -4.4, s + 6, lv * 2.7, -2, 63, 1);
        g.surf({ mat: 'glass', color: '#5a6a70', glow: 0.6 });
        for (let l = 0; l < lv; l++) { g.rect(f, s + 1, l * 2.7 + 1, s + 2.6, l * 2.7 + 2, -1.97); g.quad(at(f, s + 5, l * 2.7 + 1, -4.43), at(f, s + 3.4, l * 2.7 + 1, -4.43), at(f, s + 3.4, l * 2.7 + 2, -4.43), at(f, s + 5, l * 2.7 + 2, -4.43)); }
      }
    }
  }
}

function cranes(ctx: BuildCtx, part: Part, c: Vec2, y: number, H: number, ring: Vec2[] | null, r: Rng) {
  const n = Math.round(clamp(num(part.p, 'crane', 1), 0, 6));
  if (!n) return;
  // one crane per large part, capped across the building
  const big = ctx.b.parts.filter((q) => q.area > 500).sort((a, d) => d.top * Math.sqrt(d.area) - a.top * Math.sqrt(a.area));
  const i = big.findIndex((q) => q.index === part.index);
  const count = big.length <= 1 ? n : i >= 0 && i < n ? 1 : 0;
  const col = r.pick(['#c9a23a', '#c9a23a', '#c4c4c0', '#b8552e']);
  for (let k = 0; k < count; k++) {
    let q = count > 2 ? obbPoint({ ...part.obb, c }, ((k / (count - 1)) * 1.4 - 0.7) * part.obb.hu, (k % 2 ? 1 : -1) * part.obb.hv * 0.25) : obbPoint({ ...part.obb, c }, (k ? -1 : 1) * (count > 1 ? Math.min(35, part.obb.hu * 0.55) : ring ? Math.min(14, part.obb.hu * 0.5) : 0), 4);
    if (!pointInPoly(q[0], q[1], part.poly, part.holes)) q = c;
    crane(ctx, q, ring ? y : ctx.b.groundY, clamp(H, 12, 320), clamp(part.obb.hu * 0.9, 25, 50), r.range(0, 6.28), col);
  }
}
