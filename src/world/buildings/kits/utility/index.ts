// Canopies, kiosks, sheds, MRT exit shelters and construction sites.
import { clamp, mixHex, obbCorners, obbPoint, pointInPoly, safeInset, shadeHex, simplify } from '../../core/geom';
import type { Rng } from '../../core/geom';
import { defineKit } from '../../core/kit';
import type { BuildCtx } from '../../core/kit';
import { F_BOTTOM, F_FRONT, F_LEFT, F_RIGHT, F_TOP, at, frameBetween, frameOf } from '../../core/sink';
import type { Edge, Knob, Override, Params, Part, SrcBuilding } from '../../core/types';
import { site } from './site';
import { cap2, masts, num, rngAt, uprights } from './util';
import { EVENT_PLAZA, canopyKind, fitsKiosk, onWaterfront, waterfrontCanopy, waterfrontFar, waterfrontKiosk } from './waterfront';

export const STYLES = ['canopy', 'kiosk', 'shed', 'exit', 'site'] as const;
type Style = (typeof STYLES)[number];
const KNOBS: Record<string, Knob> = {
  posts: { min: 3, max: 16, default: 6, doc: 'spacing of canopy or frame columns in metres' },
  stage: { min: 0, max: 1, default: 0.5, doc: 'construction: share of the data height that is built (0 = cleared ground); 1 when geo already gives built height' },
  hoard: { min: 2, max: 12, default: 3, doc: 'construction: hoarding height in metres' },
  crane: { min: 0, max: 6, default: 1, doc: 'construction: number of tower cranes' },
  plinth: { min: 0, max: 1.2, default: 0.5, doc: 'exit: height of the flood plinth in metres' },
};
const sty = (s: string) => ((STYLES as readonly string[]).includes(s) ? (s as Style) : 'kiosk');

function classify(s: SrcBuilding): Style {
  const use = s.use ?? '', t = s.type, ty = s.typology;
  if (s.construction || ty === 'construction' || (!ty && t === 'construction')) return 'site';
  const lifted = Math.min(...s.parts.map((p) => p.y0));
  if (ty === 'canopy' || /^(roof|carport|pavilion)$/.test(t) || /shelter|bicycle_parking|fuel/.test(use)) return 'canopy';
  if (lifted > 1.5 && Math.max(...s.parts.map((p) => p.y1 - p.y0)) < 2) return 'canopy';
  if (ty === 'station' || /train_station|subway_entrance/.test(t) || /\bMRT\b/.test(s.name ?? '')) {
    if (t === 'transportation' && s.area > 600 && s.h < 8) return 'canopy';
    return s.area > 1800 || s.h > 14 ? 'shed' : 'exit';
  }
  if (ty === 'industrial') return 'shed';
  if (t === 'transportation' && s.area > 600 && s.h < 8) return 'canopy';
  if (t === 'kiosk' || /shop|cafe|restaurant|fast_food/.test(use) || (s.places?.length && s.area < 150)) return 'kiosk';
  if (s.area < 35 && t === 'yes') return ((s.c[0] * 7 + s.c[1]) & 1) ? 'kiosk' : 'shed';
  return 'shed';
}

function defaults(s: SrcBuilding, h: number, r: Rng, hint: Override): Partial<Params> {
  const style = hint.style ? sty(hint.style) : classify(s);
  const base: Partial<Params> = { style, base: 'blank', top: 'none', roofline: 'flat', roofH: 0, arcade: 0, wear: 0.3, gf: Math.min(4, Math.max(2.8, h)), floor: 4, bay: 3, pattern: 'blank', label: '', interior: 'lobby' };
  switch (style) {
    case 'canopy': {
      const wood = /wood|timber/.test(s.roofMat ?? '') || s.type === 'pavilion' || (!!s.name && s.area > 500 && r.chance(0.5));
      const [w, t, f, a] = wood ? ['#9a7a5a', '#8a8c8c', '#55585a', '#a3815c'] : r.pick([['#b9bab6', '#c8c8c3', '#8e9294', '#b4b5b1'], ['#a9aaa6', '#bfc0bc', '#6d7276', '#a5a6a2'], ['#9aa0a2', '#b3b7b8', '#4e5356', '#9ea2a3']]);
      return { ...base, mat: wood ? 'timber' : 'metal', wall: w, trim: t, frame: f, accent: a, roof: r.pick(['#9a9c9a', '#a8a8a2', '#8a8e90']), roofMat: 'metal', x: { posts: s.area > 1500 ? 12 : r.pick([5, 6, 7]) } };
    }
    case 'kiosk': {
      if (onWaterfront(s)) {
        const [w, t, f, a] = s.id === EVENT_PLAZA ? ['#c9c8c2', '#d2d1cb', '#3a3836', '#9a7a5a'] : r.pick([['#c6c4bc', '#cfcec8', '#3c3e40', '#9a7a5a'], ['#8e7054', '#4a4c4e', '#34363a', '#9a7c5c'], ['#b4b0a6', '#c4c2bc', '#40423f', '#8e7256']]);
        return { ...base, mat: w === '#8e7054' ? 'timber' : 'plaster', wall: w, trim: t, frame: f, accent: a, glass: '#44504f', roof: '#8e8e8a', roofMat: 'metal', wear: 0.2, interior: 'food', lit: 1, warm: 0.8, label: s.name ?? s.places?.[0]?.name ?? '' };
      }
      const [w, t, f, a] = r.pick([['#b8b2a6', '#c9c4b8', '#4a4640', '#8a6446'], ['#a9aca6', '#bdbfb9', '#3f4a44', '#3f6650'], ['#8f9698', '#b0b4b4', '#33373a', '#9a4a34'], ['#c0b49e', '#cfc6b4', '#5a4c40', '#3c5a78']]);
      return { ...base, mat: r.chance(0.5) ? 'timber' : 'metal', wall: w, trim: t, frame: f, accent: a, roof: '#8a8c8a', roofMat: 'metal', wear: 0.35, interior: 'food', lit: 0.9, warm: 0.7, label: s.name ?? s.places?.[0]?.name ?? '' };
    }
    case 'shed':
      if (onWaterfront(s) && s.area < 400 && s.typology !== 'industrial' && s.typology !== 'station') return { ...base, mat: 'concrete', wall: '#b0aca2', trim: '#c4c2bc', frame: '#44474a', accent: '#8a6c50', roof: '#8a8a86', wear: 0.25, warm: 0.8 };
      return { ...base, mat: /warehouse|industrial/.test(s.type) || s.typology === 'industrial' ? 'metal' : 'concrete', wall: r.pick(['#a8a59c', '#b3aea2', '#9a9a94', '#a7a294']), trim: '#8c8a84', frame: '#55585a', accent: r.pick(['#6a6f72', '#5d6a60', '#7a6a5a']), roof: '#84837e', wear: 0.5 };
    case 'exit':
      return { ...base, mat: 'granite', wall: '#a9a69e', trim: r.pick(['#c4c4c0', '#b8bab8', '#a8a49c']), frame: '#7d8387', glass: '#5a7070', accent: '#1f3a5c', roof: '#a4a6a4', roofMat: 'metal', pattern: 'mullion', bay: 1.8, win: [0.95, 0.95], interior: 'lobby', lit: 1, warm: 0.25, wear: 0.2, label: s.name ?? '' };
    case 'site': {
      const small = s.area < 400, flat = h < 8;
      return { ...base, mat: 'concrete', wall: '#9c9a94', trim: r.pick(['#cfcfc9', '#cfcfc9', '#3a5c80', '#41685a', '#b9b8b2']), frame: r.pick(['#3f6f78', '#4f7a52', '#56707e', '#466a6a']), accent: r.pick(['#2f5a86', '#a04a32', '#3f6a55', '#c09a3a']), roof: '#7d7060', roofMat: 'gravel', wear: 0.45, label: s.name ?? s.site ?? '',
        x: { posts: 8, stage: s.progress !== undefined ? (h < 4 ? 0 : 1) : flat && s.hSrc !== 0 ? 0.3 : r.range(0.35, 0.7), hoard: s.area > 6000 ? (r.chance(0.5) ? 6 : 3.2) : 3, crane: small ? 0 : s.area > 8000 ? 2 : 1 } };
    }
  }
}

const open = (e: Edge) => e.ctx.abut < 2;

function canopy(ctx: BuildCtx, part: Part) {
  const { g, b } = ctx, p = part.p, near = ctx.lod === 0;
  const top = Math.max(part.y1, b.groundY + 2.8);
  const th = part.onGround ? clamp(0.25 + Math.sqrt(part.area) / 150, 0.25, 0.8) : clamp((part.top - part.base) * 0.45, 0.2, 0.7);
  const y = top - th, wood = p.mat === 'timber';
  const ring = !near && part.poly.length > 24 ? simplify(part.poly, part.area > 3000 ? 2.5 : 1) : part.poly, holes = part.holes;
  g.surf('paint', p.trim); g.walls(ring, y, top); for (const h of holes) g.walls(h, y, top);
  g.surf('metal', p.roof); g.cap(ring, top, holes);
  g.baseSlot = ctx.spec(p, { glowMode: 'soffit', glow: wood ? '#ffcf90' : '#fff0dc' });
  g.surf({ mat: wood ? 'timber' : 'paint', color: p.accent, ao: 0.85 }); g.cap(ring, y, holes, true);
  if (y - b.groundY > 30 || /skybridge|link/i.test(b.src.name ?? '')) return;
  // posts
  const step = num(p, 'posts', 6), pts = masts(part, near ? step : step * 1.6, near ? 70 : 16, y - b.groundY);
  const rad = clamp((y - b.groundY) / 30, 0.11, 0.5);
  g.surf('metal', p.frame);
  const tree = y - b.groundY > 7 && part.area > 500;
  for (const q of pts) {
    if (tree) {
      const fork = y - (y - b.groundY) * 0.3; g.cyl(q[0], b.groundY - 1, q[1], rad, fork - b.groundY + 1, near ? 8 : 4, rad * 0.8, false);
      for (let i = 0; i < (near ? 4 : 2); i++) { const a = i * 1.5708 + 0.6, sp = (y - fork) * 0.9; g.beam([q[0], fork, q[1]], [q[0] + Math.cos(a) * sp, y, q[1] + Math.sin(a) * sp], rad * 0.5, near ? 4 : 3); }
    } else g.cyl(q[0], b.groundY - 1, q[1], rad, y - b.groundY + 1, near ? 6 : 3, rad, false);
  }
  if (near) {
    const o = part.obb; let n = 0;
    for (const q of pts) {
      if (n++ > 30) break;
      const c = { ...o, c: q, hu: 0, hv: 0 }, l = obbPoint(c, 1.5, 0.8);
      if (!pointInPoly(l[0], l[1], part.poly, part.holes)) continue;
      g.light('#fff0d8', 2.5); g.block(l[0], y - 0.06, l[1], 1.8, 0.06, 0.18, o.u[0], o.u[1], 15 | F_BOTTOM);
    }
  }
}

/** Shared small-building shell. Returns the Y of the ceiling. */
function kiosk(ctx: BuildCtx, part: Part) {
  const { g, b } = ctx, p = part.p, near = ctx.lod === 0, gy = part.onGround ? b.groundY : part.y0;
  // estimated heights on tiny footprints are often far too tall
  const y1 = part.onGround ? gy + (part.top > 6 && b.src.hSrc === 2 ? 3.8 : Math.max(3, part.top)) : Math.max(part.y1, gy + 2.6), eave = y1 - 0.35;
  const body = part.obb.hv > 1.5 ? 0.4 : 0;
  const ring = body ? safeInset(part.poly, body) : part.poly;
  const lo = part.onGround ? ctx.skirtY : part.y0;
  const slot = ctx.spec(p, { interior: 'food', lit: p.lit, reflect: 0.6, depth: 3, split: [1, 1] });
  const front = part.edges.find((e) => e.front) ?? part.edges[0];
  g.surf(p.mat === 'timber' ? 'timber' : 'paint', p.wall); g.walls(ring, lo, eave, 0, 0.75, 0.8);
  const r = rngAt(b.seed, part.index);
  for (const e of part.edges) {
    if (!open(e) || e.len < 3) continue;
    const f = frameOf(e, gy), w = e.len - body * 2 - 0.8, h = eave - gy;
    const main = e === front || (e.len > 6 && e.rank > 0.5 && part.edges.length < 8);
    if (!main || w < 1.5) continue;
    const s0 = body + 0.4, s1 = s0 + w, wt = Math.min(h - 0.8, 2.5);
    g.pane(f, slot, s0, 1.05, s1, wt, -body + 0.03, { bars: true });
    g.surf({ mat: 'paint', color: p.accent, glow: 0.4 }); g.rect(f, body, h - 0.65, e.len - body, h, -body + 0.03);
    if (near) {
      g.surf('metal', '#a8aaaa'); g.box(f, s0, 0.95, -body, s1, 1.05, -body + 0.4);
      g.surf('fabric', shadeHex(p.accent, 1.1)); g.quad(at(f, s0, wt - 0.25, -body + 1.1), at(f, s1, wt - 0.25, -body + 1.1), at(f, s1, wt + 0.15, -body), at(f, s0, wt + 0.15, -body));
      g.surf({ mat: 'fabric', color: p.accent, ao: 0.6 }); g.quad(at(f, s1, wt + 0.13, -body), at(f, s1, wt - 0.27, -body + 1.1), at(f, s0, wt - 0.27, -body + 1.1), at(f, s0, wt + 0.13, -body));
      if (p.label) g.sign(f, s0, h - 0.65, s1, h, -body + 0.05, { text: p.label, fg: '#dcd8cc', bg: p.accent, boardGlow: 0.5 });
      g.surf('metal', p.frame); for (let x = s0; x <= s1 + 0.01; x += w / Math.max(1, Math.round(w / 3))) g.box(f, x - 0.05, 1, -body, x + 0.05, wt, -body + 0.1, F_FRONT | F_LEFT | F_RIGHT);
    }
  }
  if (near && r.chance(0.7)) { const e = part.edges.find((q) => q !== front && open(q) && q.len > 4); if (e) { g.surf('shutter', '#6e7274'); g.rect(frameOf(e, gy), e.len / 2 - 0.5, 0, e.len / 2 + 0.5, 2.1, -body + 0.03); } }
  cap2(g, part, eave, y1, p.trim, p.roof);
  g.light('#ffe0b0', 2);
  if (near && body) { const f = frameOf(front, gy), hh = eave - gy - 0.03; g.quad(at(f, 0.6, hh, -0.3), at(f, front.len - 0.6, hh, -0.3), at(f, front.len - 0.6, hh, -0.15), at(f, 0.6, hh, -0.15)); }
}

function shed(ctx: BuildCtx, part: Part) {
  const { g, b } = ctx, p = part.p, near = ctx.lod === 0;
  const small = part.area < 250 && b.parts.length === 1 && (/toilet/.test(b.src.type + b.src.use) || part.top > 7) && b.src.hSrc !== 0;
  const y0 = part.onGround ? b.groundY : part.y0, y1 = small && part.onGround ? y0 + 3.6 : part.y1, H = y1 - y0, lo = part.onGround ? ctx.skirtY : y0;
  const mat = p.mat === 'metal' ? 'metal' : 'concrete';
  g.surf(mat, p.wall); g.walls(part.poly, lo, y1, 0, 0.8, 1); for (const h of part.holes) g.walls(h, lo, y1);
  if (mat === 'metal' || H > 12 || b.src.typology === 'station' || b.src.type === 'bridge' || !part.onGround && H > 2) {
    const bridge = !part.onGround || b.src.type === 'bridge' || b.src.typology === 'station';
    const slot = ctx.spec(p, bridge ? { pattern: 'ribbon', bay: 3, floor: Math.max(2.5, Math.min(H, 4.5)), win: [0.97, 0.6], sill: 0.25, interior: 'civic', lit: 0.9, split: [2, 1], wall: p.trim } : { pattern: 'ribbon', bay: 6, floor: 5, win: [0.97, 0.25], sill: 0.6, lit: 0.3, interior: 'dark' });
    for (const e of part.edges) if (e.len > 5 && (bridge || H > 4)) g.facadeRect(frameOf(e, y0), slot, bridge ? 3 : 6, 0, bridge ? 0 : 4, e.len, H - (bridge ? 0 : 0.6), 0.03);
  }
  g.surf('concrete', shadeHex(p.wall, 0.75)); if (near && part.onGround) g.sweep(part.poly, y0 - 1, [[0.06, 0], [0.06, 1.5]]);
  g.surf('concrete', p.trim); g.walls(part.poly, y1, y1 + 0.35);
  g.surf(p.mat === 'metal' ? 'metal' : 'membrane', p.roof); g.cap(part.poly, y1 + 0.1, part.holes);
  if (!part.onGround) { g.surf({ mat: 'concrete', color: '#8a8884', ao: 0.6 }); g.cap(part.poly, y0, part.holes, true); }
  if (!part.onGround || H < 2.6) return;
  let n = 0;
  for (const e of part.edges) {
    if (!open(e) || e.len < 4 || (!e.front && (!near || n > 14))) continue;
    const f = frameOf(e, y0), r = rngAt(b.seed, e.i + part.index * 50);
    const big = part.area > 600;
    for (let s = e.len < 12 ? e.len / 2 : 4 + r.range(0, 4); s < e.len - 2 && n < 16; s += r.range(9, 16)) {
      n++;
      const dw = big && r.chance(0.5) ? 3.5 : 1.8, dh = Math.min(H - 0.8, dw > 2 ? 3.8 : 2.3);
      g.surf(dw > 2 ? 'shutter' : 'metal', p.accent); g.rect(f, s - dw / 2, 0, s + dw / 2, dh, 0.08);
      if (!near) continue;
      g.surf('concrete', p.trim); g.box(f, s - dw / 2 - 0.3, dh + 0.2, 0, s + dw / 2 + 0.3, dh + 0.35, 0.6);
      g.light('#f4f0e0', 1.6); g.rect(f, s - 0.2, dh + 0.05, s + 0.2, dh + 0.18, 0.1);
      if (s + dw / 2 + 4.5 < e.len) { g.surf('louvre', '#73777a'); g.box(f, s + dw / 2 + 1, 1.2, 0, s + dw / 2 + 4, Math.min(H - 0.5, 3), 0.08, F_FRONT | F_LEFT | F_RIGHT | F_TOP); }
    }
  }
  if (near && part.area > 150 && pointInPoly(part.obb.c[0], part.obb.c[1], part.poly, part.holes)) { const o = part.obb; g.surf('metal', '#8d8f8e'); g.block(o.c[0], y1, o.c[1], Math.min(4, o.hu * 0.6), 1.3, Math.min(2.5, o.hv * 0.6), o.u[0], o.u[1]); }
}

/** MRT entrance: glazed hall on a raised flood plinth under a wide roof. */
function exit(ctx: BuildCtx, part: Part) {
  const { g, b } = ctx, p = part.p, near = ctx.lod === 0;
  if (!part.onGround || part.obb.hv < 2.5) return kiosk(ctx, part);
  const gy = b.groundY, H = clamp(part.top, 4.2, 8), pl = num(p, 'plinth', 0.5);
  const over = clamp(part.obb.hv * 0.2, 0.8, 2.5), th = 0.5;
  const ring = safeInset(part.poly, over);
  const slot = ctx.spec(p, { pattern: 'grid', mat: 'metal', bay: 1.8, floor: H, win: [0.98, 0.98], sill: 0.01, recess: 0, wall: p.frame, trim: p.frame, split: [1, 2], interior: 'civic', lit: 1, reflect: 1.1, depth: 8, blinds: 0 });
  // entrance on the short end, as most exits run along the escalator
  const ends = part.edges.filter((e) => open(e) && e.len > 4.5 && Math.abs(e.t[0] * part.obb.u[0] + e.t[1] * part.obb.u[1]) < 0.6).sort((a, c) => c.rank + c.len / 50 - (a.rank + a.len / 50));
  const door = ends[0] ?? part.edges.find((e) => e.front)!;
  const base = safeInset(part.poly, over * 0.6);
  g.surf('granite', p.wall); g.walls(base, ctx.skirtY, gy + pl); g.surf('paving', '#a39f97'); g.cap(base, gy + pl);
  const ceil = gy + H - th;
  for (let i = 0; i < ring.length; i++) {
    const f = frameBetween(ring[i], ring[(i + 1) % ring.length], gy + pl); if (f.len < 0.2) continue;
    const e = part.edges[i], hh = ceil - gy - pl;
    // the far end is a solid service core
    const solid = e.n[0] * door.n[0] + e.n[1] * door.n[1] < -0.7;
    if (solid) { g.surf('granite', shadeHex(p.wall, 0.9)); g.rect(f, 0, 0, f.len, hh, 0, undefined, 0.9, 0.7); if (near && f.len > 5) { g.surf('louvre', '#6d7276'); g.rect(f, f.len * 0.25, 0.8, f.len * 0.75, hh - 0.8, 0.03); } continue; }
    g.facade(slot); g.rect(f, 0, 0, f.len, hh, 0, [e.s0, 0], 0.95, 0.6);
    if (e.i === door.i && f.len > 3.5) {
      const w = Math.min(f.len - 1, 9), s0 = (f.len - w) / 2, dt = Math.min(hh - 0.8, 3);
      g.pane(f, slot, s0, 0, s0 + w, dt, 0.04, { bars: true, seed: 3 });
      g.surf({ mat: 'paint', color: p.accent, glow: 0.25 }); g.rect(f, s0 - 0.3, dt + 0.05, s0 + w + 0.3, dt + 0.75, 0.06);
      if (near) {
        g.surf({ mat: 'paint', color: '#d0a020', glow: 1 }); g.rect(f, s0, dt + 0.2, s0 + 0.4, dt + 0.6, 0.08);
        g.surf({ mat: 'paint', color: '#d8d8d4', glow: 1 }); if (p.label) g.sign(f, s0 + 0.6, dt + 0.12, s0 + w, dt + 0.68, 0.08, { text: p.label, cutout: true, fg: '#dcdcd8' }); else g.rect(f, s0 + 0.7, dt + 0.32, s0 + Math.min(w - 0.2, 4), dt + 0.48, 0.08);
        if (pl > 0.2) { const out = over, st = Math.ceil(pl / 0.17); g.surf('granite', '#b0ada6'); for (let k = 1; k < st + 1 && k < 8; k++) { const dd = over * 0.4 + k * Math.min(0.3, (out * 0.6) / st); g.box(f, s0, -pl - 0.5, 0, s0 + w, -(pl * k) / (st + 1), Math.max(dd, over * 0.4 + 0.2 * k), F_FRONT | F_TOP | F_LEFT | F_RIGHT); } }
      }
    } else if (near && f.len > 10) {
      // solid wainscot keeps the long sides from reading as an aquarium
      g.surf('granite', shadeHex(p.wall, 0.95)); g.box(f, 0, 0, 0, f.len, 0.9, 0.1, F_FRONT | F_TOP);
    }
  }
  cap2(g, part, ceil, gy + H, p.trim, p.roof, ctx.spec(p, { glowMode: 'soffit', glow: '#eef4ff' }));
  if (near) uprights(g, ring, gy + pl, ceil, 0.22, '#8e9294', 6);
}

function far(ctx: BuildCtx, part: Part) {
  const { g, b } = ctx, p = part.p, st = sty(p.style);
  if (st === 'site') return;
  if ((st === 'kiosk' || st === 'shed') && fitsKiosk(ctx, part)) return waterfrontFar(ctx, part);
  if (st === 'canopy' && canopyKind(ctx, part) === 'shell') return waterfrontCanopy(ctx, part, 'shell');
  const ring = part.poly.length > 6 ? (part.area / (4 * part.obb.hu * part.obb.hv) > 0.7 || b.parts.length > 2 ? obbCorners(part.obb) : simplify(part.poly, Math.max(4, part.obb.hu * 0.15))) : part.poly;
  if (st === 'canopy') { g.surf('metal', p.roof); g.cap(ring, part.y1, ring === part.poly ? part.holes : []); g.walls(ring, part.y1 - 0.8, part.y1); return; }
  g.surf({ mat: st === 'exit' ? 'glass' : 'concrete', color: st === 'exit' ? mixHex(p.glass, p.wall, 0.3) : p.wall, glow: st === 'exit' ? 0.5 : 0 });
  g.walls(ring, part.onGround ? b.groundY - 2 : part.y0, part.y1);
  g.surf(p.roofMat === 'metal' ? 'metal' : 'membrane', p.roof); g.cap(ring, part.y1);
}

export default defineKit({
  id: 'utility', styles: STYLES, knobs: KNOBS, customFar: true, defaults,
  plan: (_b, part) => ({ height: Math.min(part.p.gf, part.top), recess: 0, edges: 'none' }),
  build(ctx) {
    const start = ctx.g.triCount;
    for (const part of ctx.parts) {
      if (part.poly.length < 3) continue;
      const s = sty(part.p.style);
      if (ctx.lod === 2) { if (part.area > 100 || ctx.parts.length === 1) far(ctx, part); if (ctx.g.triCount - start > 30) break; continue; }
      if (ctx.g.triCount - start > (ctx.lod ? 330 : 4500)) { far(ctx, part); if (s === 'site') site(ctx, part, true); continue; }
      switch (s) {
        case 'canopy': { const k = canopyKind(ctx, part); if (k) waterfrontCanopy(ctx, part, k); else canopy(ctx, part); break; }
        case 'kiosk': if (fitsKiosk(ctx, part)) waterfrontKiosk(ctx, part, false); else kiosk(ctx, part); break;
        case 'shed': if (fitsKiosk(ctx, part) && part.p.mat !== 'metal' && ctx.b.src.typology !== 'station' && ctx.b.src.type !== 'bridge') waterfrontKiosk(ctx, part, true); else shed(ctx, part); break;
        case 'exit': exit(ctx, part); break;
        case 'site': site(ctx, part, ctx.parts.length > 6 && part.index !== ctx.b.main && part.area < 300); break;
        default: { const n: never = s; void n; }
      }
    }
  },
});
