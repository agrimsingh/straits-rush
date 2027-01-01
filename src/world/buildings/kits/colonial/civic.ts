import { roofMaterial, wallMaterial } from '../../core/facade';
import type { FacadeSpec } from '../../core/facade';
import { clamp, mixHex, obbCorners, pointInPoly, shadeHex } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import { at, frameBetween, frameOf } from '../../core/sink';
import type { Frame, Sink } from '../../core/sink';
import type { Building, Hex, Material, Part, Vec2, Vec3 } from '../../core/types';
import { square } from './features';
import { BACK, TOPCAP, UNDER, band, bx, disc, fan, hz, lit, ring, side, spandrel, t3 } from './kit';
import { slope } from './roof';

/** Parts drawn whole by this module. */
export type CivicKind = 'temple' | 'rotunda' | 'clocktower' | 'link';
export function civicKind(part: Part): CivicKind | null {
  const k = part.p.x.civic;
  if (k === 'temple' || k === 'link') return part.onGround && part.top > 8 ? k : null;
  if (k === 'rotunda') return part.obb.hv > 3 ? k : null;
  if (k === 'clocktower') return part.onGround && part.top > 20 ? k : null;
  return null;
}
/** Ordinary parts whose walls are floodlit up their full height. */
export const floodlit = (part: Part) => part.p.x.civic === 'floodlit' || part.p.x.civic === 'rusticated';

interface K {
  ctx: BuildCtx; g: Sink; lod: number; part: Part; gy: number; on: number;
  wm: Material; tm: Material; wall: Hex; trim: Hex; glow: Hex; pane: number;
  /** base slot washing surfaces in `col` from absolute height y */
  wash(col: Hex, y: number): void;
  s(m: Material, col: Hex, k?: number, ao?: number): void;
}

const W2 = (f: Frame, s: number, d: number): Vec2 => [f.x + f.tx * s + f.nx * d, f.z + f.tz * s + f.nz * d];

export function civicPart(ctx: BuildCtx, part: Part, kind: CivicKind, front: number) {
  const { g, lod, b } = ctx, p = part.p, gy = b.groundY;
  const on = p.glowMode === 'none' ? 0 : 0.6;
  const wm = wallMaterial(p.mat), tm: Material = wm === 'stone' || wm === 'granite' ? wm : 'plaster';
  const spec = (o: Partial<FacadeSpec>) => ctx.spec(b.p, { pattern: 'blank', wear: 0.2, height: 80, ...o });
  const pane = spec({ pattern: 'punched', interior: 'civic', lit: 1, warm: 0.85, emit: 0.8, split: [2, 3], frameW: 1.2, blinds: 0.2, glowMode: 'none', depth: 6 });
  const c: K = {
    ctx, g, lod, part, gy, on, wm, tm, wall: p.wall, trim: p.trim, glow: p.glow, pane,
    wash: (col, y) => { g.baseSlot = spec({ glow: shadeHex(col, 0.75), glowMode: on ? 'wash' : 'none', groundY: Math.round(y / 4) * 4 }); },
    s: (m, col, k = 0, ao = 1) => { g.surf({ mat: m, color: col, ao, glow: on * k }); },
  };
  c.wash(p.glow, gy);
  const q = obbCorners(part.obb), fs = q.map((a, i) => frameBetween(a, q[(i + 1) % 4], gy));
  const a = (front * Math.PI) / 180, fx = Math.sin(a), fz = -Math.cos(a);
  const f = fs.reduce((m, e) => (e.nx * fx + e.nz * fz > m.nx * fx + m.nz * fz ? e : m));
  const depth = fs.find((e) => Math.abs(e.nx * f.nx + e.nz * f.nz) < 0.5)!.len;
  if (kind === 'temple') temple(c, f, depth);
  else if (kind === 'rotunda') rotunda(c);
  else if (kind === 'clocktower') clockTower(c, f, Math.min(f.len, depth) / 2, depth);
  else link(c, fs);
}

/** Height of the tallest ordinary sibling under a point. */
function below(b: Building, part: Part, x: number, z: number) {
  let h = part.base;
  for (const q of b.parts) if (q !== part && q.top < part.top && !civicKind(q) && pointInPoly(x, z, q.poly)) h = Math.max(h, q.top - (q.p.roofH || 0) * (/hip|gable/.test(q.p.roofline) ? 1 : 0));
  return h;
}

function tube(g: Sink, x: number, y: number, z: number, r0: number, h: number, seg: number, r1: number, k0: number, k1: number) {
  let prev = -1;
  for (let i = 0; i <= seg; i++) {
    const t = (i / seg) * Math.PI * 2, nx = Math.cos(t), nz = -Math.sin(t);
    g.glow(k0); const q = g.vtx(x + nx * r0, y, z + nz * r0, nx, 0, nz, (t * r0), y);
    g.glow(k1); g.vtx(x + nx * r1, y + h, z + nz * r1, nx, 0, nz, t * r0, y + h);
    if (prev >= 0) { g.tri(prev, q, q + 1); g.tri(prev, q + 1, prev + 1); }
    prev = q;
  }
}

/** Round column with plinth and flared capital, lit from its foot. */
function order(c: K, f: Frame, s: number, d: number, h0: number, h1: number, r: number) {
  const g = c.g, [x, y, z] = at(f, s, h0, d), H = h1 - h0, k = c.on;
  c.s(c.tm, c.trim, 0.2);
  if (c.lod === 2) { g.rect(f, s - r, h0, s + r, h1, d + r); return; }
  if (c.lod) { tube(g, x, y, z, r, H, 5, r * 0.88, k * 0.4, k * 0.15); return; }
  bx(g, f, s - r * 1.3, h0, s + r * 1.3, h0 + r * 0.8, d - r * 1.3, d + r * 1.3, TOPCAP | BACK);
  const cap = r * 2.4;
  tube(g, x, y + r * 0.8, z, r, H - r * 0.8 - cap, 12, r * 0.86, k * 0.4, k * 0.15);
  g.glow(k * 0.22);
  g.cyl(x, y + H - cap, z, r * 0.86, cap * 0.75, 10, r * 1.3, false);
  bx(g, f, s - r * 1.4, h1 - cap * 0.25, s + r * 1.4, h1, d - r * 1.4, d + r * 1.4, UNDER | BACK);
}

/** Lit arched opening on a wall. */
function archWin(c: K, f: Frame, m: number, w: number, h0: number, h1: number, d: number, seed: number, arch = true) {
  const g = c.g, up = arch ? Math.min(w / 2, (h1 - h0) / 2) : 0, l = m - w / 2, r = m + w / 2;
  g.pane(f, c.pane, l, h0, r, h1 - up, d, { bars: true, seed });
  if (arch) { c.s('paint', '#5a4a38', 3); fan(g, f, 'round', l, r, h1 - up, h1, c.lod ? 4 : 8, d); }
  if (c.lod) return;
  c.s(c.tm, c.trim, 0.15);
  if (arch) ring(g, f, 'round', l, r, h1 - up, h1, 0.3, 8, d + 0.05);
  else bx(g, f, l - 0.35, h1, r + 0.35, h1 + 0.35, d - 0.05, d + 0.2, UNDER);
  g.rect(f, l - 0.3, h0, l, h1 - up, d + 0.05); g.rect(f, r, h0, r + 0.3, h1 - up, d + 0.05);
}

/** Temple front filling a shallow part: podium, free-standing columns, deep entablature and pediment. */
function temple(c: K, f: Frame, depth: number) {
  const { g, lod, part, on } = c, p = part.p, W = f.len, m = W / 2, H = part.top, base = clamp(p.gf, 3, H * 0.45);
  const ent = clamp((H - base) * 0.15, 1.6, 2.8), top = H - ent, span = top - base, r = clamp(span / 21, 0.4, 0.75);
  const back = -Math.max(depth, 3), cd = -r * 1.5, paired = p.group > 1;
  const n = clamp(Math.round(W / p.bay), 2, 16), inset = r * (paired ? 3.2 : 1.6), pitch = (W - inset * 2) / n;
  const glazed = p.win[0] >= 0.7;
  // podium
  c.s(glazed ? 'rustic' : c.wm, glazed ? p.accent : c.wall);
  lit(g, f, 0, -1, W, base, 0, on * 0.2, on * 0.2, on * 0.08, on * 0.08);
  g.glow(on * 0.08); side(g, f, 0, -1, base, back, 0, -1); side(g, f, W, -1, base, back, 0, 1);
  c.s(c.tm, c.trim, 0.1); hz(g, f, 0, W, base, back, 0, true, 0.7, 1);
  if (lod < 2) {
    band(g, f, -0.2, W + 0.2, base + 0.1, 0.45, 0.3);
    for (let i = 0; i < n; i++) archWin(c, f, inset + (i + 0.5) * pitch, Math.min(pitch * 0.55, 3), 0.5, base - 1, 0.05, 70 + i * 11);
  }
  // wall behind the columns
  c.wash(c.glow, c.gy + base + span * 0.5);
  c.s(c.wm, c.wall);
  lit(g, f, 0, base, W, top, back, on * 0.12, on * 0.12, on * 0.05, on * 0.05, 0.85);
  if (lod < 2) {
    if (glazed) {
      const glass = c.ctx.spec(p, { pattern: 'punched', interior: 'civic', glass: '#4a5a62', frame: '#3a4044', split: [3, 4], lit: 0.8, emit: 0.9, reflect: 1.4, depth: 10, glowMode: 'none', blinds: 0 });
      for (let i = 0; i < n; i++) g.pane(f, glass, inset + i * pitch, base + 0.3, inset + (i + 1) * pitch, top - 0.2, back + 0.1, { bars: true, seed: 9 + i * 31 });
    } else {
      const rows = span > 10 ? 2 : 1, rh = span / rows;
      for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) archWin(c, f, inset + (i + 0.5) * pitch, Math.min(pitch * 0.42, 2.8), base + j * rh + rh * 0.12, base + j * rh + rh * 0.82, back + 0.08, 5 + i * 7 + j * 31, j === 0);
    }
  } else { c.s('paint', '#5a5650', 1); g.rect(f, 0.5, base + 1, W - 0.5, top - 1, back + 0.2); }
  // end cheeks
  c.s(c.wm, c.wall, 0.1);
  for (const s of [0, W - 0.8]) bx(g, f, s, base, s + 0.8, top, back, back + Math.min(1.2, depth * 0.3));
  c.wash('#e4eeff', c.gy + base + span * 0.4);
  for (let i = 0; i <= n; i++) {
    const s = inset + i * pitch;
    if (paired && !lod && (i === 0 || i === n)) { order(c, f, s - r * 1.5, cd, base, top, r); order(c, f, s + r * 1.5, cd, base, top, r); }
    else order(c, f, s, cd, base, top, r);
  }
  if (lod < 2 && glazed) { c.s(c.tm, c.trim, 0.15); bx(g, f, 0, base, W, base + 1, cd - 0.2, cd + 0.2, TOPCAP); }
  // entablature and cornice
  c.wash(c.glow, c.gy + top);
  c.s(c.tm, c.trim, 0.18);
  bx(g, f, 0, top, W, H, back, 0, UNDER | TOPCAP);
  if (lod < 2) {
    bx(g, f, -0.6, H - ent * 0.35, W + 0.6, H + 0.1, back, 0.7, UNDER | TOPCAP);
    c.s(c.tm, shadeHex(c.trim, 0.88), 0.1); g.rect(f, 0, top + ent * 0.3, W, top + ent * 0.65, 0.04);
    if (!lod) {
      c.s(c.tm, c.trim, 0.15);
      if (!p.label) for (let s = 0.3; s < W - 0.3; s += 0.9) bx(g, f, s, H - ent * 0.35 - 0.3, s + 0.35, H - ent * 0.35, 0, 0.5, UNDER);
      if (p.label) g.sign(f, W * 0.15, top + ent * 0.3, W * 0.85, top + ent * 0.65, 0.08, { text: p.label, face: 'serif', fg: '#4a4a48', glow: 0.1, cutout: true, pad: 0.05 });
    }
  }
  // pediment
  const up = p.roofH > 0 ? p.roofH : clamp(W * 0.2, 2, 5), y = H + 0.1, d = 0.2, deep = Math.max(depth + 2, 6);
  c.s(c.tm, shadeHex(c.trim, 0.9), 0.14); t3(g, f, 0, y, W, y, m, y + up, d);
  g.surf({ mat: roofMaterial(p.roofMat), color: p.roof });
  slope(g, at(f, W + 0.5, y, d + 0.5), at(f, W + 0.5, y, d - deep), at(f, m, y + up + 0.1, d - deep), at(f, m, y + up + 0.1, d + 0.5));
  slope(g, at(f, -0.5, y, d - deep), at(f, -0.5, y, d + 0.5), at(f, m, y + up + 0.1, d + 0.5), at(f, m, y + up + 0.1, d - deep));
  if (lod === 2) return;
  c.s(c.tm, c.trim, 0.2);
  const t = clamp(up * 0.14, 0.4, 0.7);
  for (const q of [[[-0.6, y], [m, y + up - t * 0.5], [m, y + up + t * 0.5], [-0.6, y + t]], [[m, y + up - t * 0.5], [W + 0.6, y], [W + 0.6, y + t], [m, y + up + t * 0.5]]] as Vec2[][]) { if (lod) g.shape(f, q, d + 0.3); else g.extrude(f, q, d, d + 0.6); }
  if (!lod) { c.s(c.tm, shadeHex(c.trim, 0.97), 0.18); disc(g, f, m, y + up * 0.4, up * 0.24, 12, d + 0.1); }
}

/** Ribbed dome, floodlit from its base in the part's glow colour. */
function dome(c: K, x: number, y: number, z: number, R: number, h: number, lantern: boolean) {
  const { g, lod, on } = c, col = c.part.p.roof, seg = [24, 12, 6][lod], rings = [8, 4, 3][lod], end = lantern ? 1.36 : Math.PI / 2;
  c.wash(c.glow, y + h);
  g.surf({ mat: 'paint', color: col, rough: -0.1 });
  const base = g.vertexCount;
  for (let j = 0; j <= rings; j++) {
    const a = (j / rings) * end, ca = Math.cos(a), sa = Math.sin(a), l = Math.hypot(ca / R, sa / h);
    g.glow(on * (0.9 - 0.45 * (j / rings)));
    for (let i = 0; i <= seg; i++) {
      const t = (i / seg) * Math.PI * 2, cx = Math.cos(t), cz = -Math.sin(t);
      g.vtx(x + cx * ca * R, y + sa * h, z + cz * ca * R, (cx * ca) / R / l, sa / h / l, (cz * ca) / R / l, (i / seg) * R * 6, a * R);
      if (j && i) { const q = base + j * (seg + 1) + i, p = q - seg - 2; g.tri(p, p + 1, q); g.tri(p, q, q - 1); }
    }
  }
  if (!lod) {
    c.s('paint', shadeHex(col, 0.78), 0.6);
    for (let i = 0; i < 16; i++) {
      const t = (i / 16) * Math.PI * 2, P = (a: number): Vec3 => [x + Math.cos(t) * Math.cos(a) * R, y + Math.sin(a) * h, z + Math.sin(t) * Math.cos(a) * R];
      for (let j = 0; j < 6; j++) g.beam(P((j / 6) * end), P(((j + 1) / 6) * end), R * 0.016, 3);
    }
  }
  return y + Math.sin(end) * h;
}

/** Colonnaded drum carrying a dome and lantern. `roofH` is the dome's rise; the lantern stands above `top`. */
function rotunda(c: K) {
  const { g, lod, part, on, gy } = c, [x, z] = part.obb.c, R = (part.obb.hu + part.obb.hv) / 2;
  const rise = part.p.roofH || R * 0.9, y0 = gy + below(c.ctx.b, part, x, z) - 0.5, y1 = gy + part.top - rise, H = Math.max(3, y1 - y0), seg = [24, 12, 6][lod];
  c.wash(c.ctx.b.p.glow, y0 + H * 0.4);
  const keep = g.baseSlot, col = c.wall;
  c.s(c.wm, col);
  tube(g, x, y0, z, R * 0.92, H, seg, R * 0.92, on * 0.25, on * 0.12);
  if (lod < 2) {
    const n = 12, r0 = R * 0.92 + 0.12;
    for (let i = 0; i < n; i++) {
      const t = ((i + 0.5) / n) * Math.PI * 2, nx = Math.cos(t), nz = Math.sin(t), w = R * 0.1;
      const f = frameBetween([x + nx * r0 - nz * w, z + nz * r0 + nx * w], [x + nx * r0 + nz * w, z + nz * r0 - nx * w], y0);
      archWin(c, f, w, w * 2, H * 0.25, H * 0.72, 0, i * 19);
      const u = (i / n) * Math.PI * 2;
      c.s(c.tm, c.trim, 0.25);
      for (const o of lod ? [0] : [-0.07, 0.07]) g.cyl(x + Math.cos(u + o) * R, y0 + H * 0.18, z + Math.sin(u + o) * R, R * 0.04, H * 0.62, 6, R * 0.036, false);
    }
  }
  c.s(c.tm, c.trim, 0.2);
  g.cyl(x, y0, z, R * 1.06, H * 0.18, seg);
  g.cyl(x, y0 + H * 0.76, z, R * 0.92, H * 0.06, seg, R * 1.08, false);
  g.cyl(x, y0 + H * 0.82, z, R * 1.08, H * 0.18, seg);
  g.cyl(x, y0 + H, z, R * 0.94, rise * 0.12, seg);
  const top = dome(c, x, y0 + H + rise * 0.12, z, R * 0.9, rise, true);
  // lantern
  const lr = R * 0.2, lh = R * 0.62, ly = top - 0.4, ls = lod ? 6 : 10;
  g.baseSlot = keep;
  c.s(c.tm, c.trim, 0.3); g.cyl(x, ly, z, lr * 1.2, lh * 0.2, ls);
  c.s('paint', '#40464a', 3); g.cyl(x, ly + lh * 0.2, z, lr * 0.75, lh * 0.6, ls, lr * 0.75, false);
  c.s(c.tm, c.trim, 0.3);
  if (lod < 2) for (let i = 0; i < 8; i++) { const t = (i / 8) * Math.PI * 2; g.block(x + Math.cos(t) * lr, ly + lh * 0.2, z + Math.sin(t) * lr, lr * 0.22, lh * 0.6, lr * 0.22); }
  g.cyl(x, ly + lh * 0.8, z, lr * 1.25, lh * 0.15, ls);
  c.s('paint', part.p.roof, 0.8); g.cyl(x, ly + lh * 0.95, z, lr * 1.05, lh * 0.45, ls, lr * 0.3, false);
  g.cyl(x, ly + lh * 1.4, z, lr * 0.15, lh * 0.4, 4, 0.02, false);
}

/** Full-size clock tower: arched entrance bay at its foot, clock stage, open belfry and a dome on a stepped base. */
function clockTower(c: K, f: Frame, w: number, depth: number) {
  const { g, lod, part, on, gy } = c, p = part.p, H = part.top, L = w * 2, m = f.len / 2, d = -depth / 2;
  const [x, z] = W2(f, m, d);
  const fs = square(f, m, d, w), foot = below(c.ctx.b, part, x, z) || H * 0.36, gf = Math.min(p.gf, foot * 0.5);
  const span = H - foot, belfry = foot + span * 0.63, crown = foot + span * 0.79;
  const course = (q: Frame[], h: number, t: number, o: number) => {
    c.s(c.tm, c.trim, 0.18);
    for (const e of q) { if (lod) g.rect(e, -o, h - t, e.len + o, h, o); else bx(g, e, -o, h - t, e.len + o, h, 0, o, TOPCAP | UNDER); }
  };
  // entrance bay projecting from the foot
  const e0 = square(f, m, d, w + 0.4)[0], E = e0.len, em = E / 2, out = 2.2, ef: Frame = { ...e0, x: e0.x + e0.nx * out, z: e0.z + e0.nz * out };
  c.s('rustic', p.accent); lit(g, ef, 0, -1, E, gf, 0, on * 0.2, on * 0.2, on * 0.1, on * 0.1);
  side(g, ef, 0, -1, gf, -out - 1, 0, -1); side(g, ef, E, -1, gf, -out - 1, 0, 1);
  c.s(c.wm, c.wall, 0.15); bx(g, ef, 0, gf, E, foot, -out - 1, 0, TOPCAP);
  const dw = E * 0.42, dh = gf * 0.85;
  if (lod < 2) {
    c.s(c.tm, c.trim, 0.15); g.rect(ef, em - dw / 2 - 0.6, 0, em + dw / 2 + 0.6, dh - dw / 2, 0.04); fan(g, ef, 'round', em - dw / 2 - 0.6, em + dw / 2 + 0.6, dh - dw / 2, dh + 0.6, 10, 0.04);
    archWin(c, ef, em, dw, 0.1, dh, 0.1, 3);
    archWin(c, ef, em, dw * 0.8, gf + 1, foot - 3, 0.08, 8, false);
    for (const s of lod ? [1, E - 1] : [0.6, 1.7, E - 1.7, E - 0.6]) order(c, ef, s, 0.3, gf, foot - 1.5, 0.35);
    c.s(c.tm, c.trim, 0.18); bx(g, ef, -0.4, foot - 1.5, E + 0.4, foot, -out - 1, 0.9, TOPCAP | UNDER);
    // segmental arch over the bay
    const aw = E * 0.8, ah = aw * 0.3;
    fan(g, ef, 'round', em - aw / 2, em + aw / 2, foot, foot + ah, 12, 0.5);
    c.s(c.tm, shadeHex(c.trim, 0.85), 0.1); fan(g, ef, 'round', em - aw / 2 + 0.7, em + aw / 2 - 0.7, foot + 0.1, foot + ah - 0.6, 12, 0.56);
  } else { c.s('paint', '#4a4640', 2); g.rect(ef, em - dw / 2, 0, em + dw / 2, dh, 0.1); }

  // shaft
  c.wash(c.glow, gy + foot + span * 0.2);
  c.s(c.wm, c.wall);
  for (const e of fs) lit(g, e, 0, foot - 2, L, belfry, 0, on * 0.25, on * 0.25, on * 0.1, on * 0.1);
  course(fs, belfry, 1.1, 0.6);
  const cr = w * 0.42, cy = belfry - cr - 2;
  for (const e of fs) {
    c.s(c.tm, c.trim, 0.2); if (lod < 2) disc(g, e, w, cy, cr * 1.22, lod ? 10 : 24, 0.1);
    c.s('paint', '#2c3036', 0.6); disc(g, e, w, cy, cr, lod ? 10 : 24, 0.18);
    if (lod === 2) continue;
    c.s('paint', '#c8a868', 1.6);
    g.shape(e, [[w - cr * 0.07, cy], [w + cr * 0.07, cy], [w + cr * 0.05, cy + cr * 0.7], [w - cr * 0.05, cy + cr * 0.7]], 0.26);
    g.shape(e, [[w, cy - cr * 0.08], [w + cr * 0.5, cy - cr * 0.35], [w + cr * 0.55, cy - cr * 0.22], [w, cy + cr * 0.08]], 0.26);
    for (let i = 0; i < 12; i += lod ? 3 : 1) { const t = (i / 12) * Math.PI * 2; disc(g, e, w + Math.cos(t) * cr * 0.75, cy + Math.sin(t) * cr * 0.75, cr * 0.07, 4, 0.25); }
    // corner pilasters, taller buttresses below
    c.s(c.tm, c.trim, 0.2);
    const pw = w * 0.3, knee = foot + span * 0.2;
    for (const s of [-0.2, L - pw + 0.2]) {
      if (lod) { g.rect(e, s, foot, s + pw, belfry - 1.1, 0.3); continue; }
      bx(g, e, s, foot, s + pw, knee, 0, 0.6, TOPCAP);
      bx(g, e, s + 0.15, knee, s + pw - 0.15, belfry - 1.1, 0, 0.25);
    }
    c.s('paint', '#3a3e42', 2.5);
    g.rect(e, w - 0.5, knee - 2, w + 0.5, knee + 2, 0.08);
    g.rect(e, w - 0.2, (knee + cy) / 2, w + 0.2, (knee + cy) / 2 + 1.8, 0.08);
  }
  // open belfry
  const bw = w * 0.92, bs = square(f, m, d, bw), BL = bw * 2, pier = bw * 0.42, head = crown - 1.2;
  c.s(c.tm, c.trim); hz(g, fs[0], 0, L, belfry, -L, 0);
  c.wash(c.glow, gy + belfry);
  c.s('paint', '#34383c', 3);
  for (const e of square(f, m, d, bw * 0.5)) g.rect(e, 0, belfry, e.len, head);
  c.s(c.wm, c.wall, 0.18);
  for (const e of bs) {
    bx(g, e, 0, belfry, pier, head, -pier, 0, lod ? 0 : BACK);
    g.rect(e, BL - pier, belfry, BL, head); side(g, e, BL - pier, belfry, head, -pier, 0, -1);
    g.rect(e, 0, head, BL, crown);
    if (lod < 2) {
      for (const k of [1, 2]) { const s = pier + ((BL - 2 * pier) * k) / 3; bx(g, e, s - 0.25, belfry, s + 0.25, head, -0.6, -0.1); }
      spandrel(g, e, 'round', pier, BL - pier, head - 0.8, head, 6, 0, 0.5);
      bx(g, e, pier, belfry, BL - pier, belfry + 1, -0.4, 0, TOPCAP);
    }
  }
  course(bs, crown + 0.2, 0.9, 0.6);
  c.s(c.tm, c.trim); hz(g, bs[0], 0, BL, crown + 0.2, -BL, 0);
  // stepped base and dome
  const rest = H - crown, y = gy + crown + 0.2, seg = [16, 8, 6][lod];
  c.s(c.tm, c.trim, 0.2);
  g.cyl(x, y, z, bw * 0.95, rest * 0.14, seg); g.cyl(x, y + rest * 0.14, z, bw * 0.8, rest * 0.2, seg);
  const tip = dome(c, x, y + rest * 0.34, z, bw * 0.72, rest * 0.55, false);
  c.s('paint', '#8a8060', 0.5); g.cyl(x, tip - 0.2, z, 0.35, rest * 0.15, 6, 0.05, false);
}

/** Glazed link between two blocks under a thin flat canopy. */
function link(c: K, fs: Frame[]) {
  const { g, lod, part, gy, ctx } = c, p = part.p, H = part.top;
  const glass = ctx.spec(p, { pattern: 'mullion', mat: 'glass', bay: 3, floor: 5, win: [0.95, 0.9], sill: 0.05, glass: p.glass, wall: '#6a6e70', trim: '#8a8c8a', frame: '#5a5e60', interior: 'civic', lit: 0.7, warm: 0.8, glowMode: 'none', height: Math.round(H) });
  for (const f of fs) g.facadeRect(f, glass, 3, 0, -1, f.len, H - 0.8, 0, 0);
  c.s('metal', mixHex(p.roof, '#b0a890', 0.4), 0.1);
  for (const f of fs) bx(g, f, -0.3, H - 0.8, f.len + 0.3, H, 0, 0.3, UNDER);
  g.surf({ mat: roofMaterial(p.roofMat), color: p.roof }); g.cap(part.poly, gy + H);
  if (!lod) {
    c.s('metal', '#a89c80', 0.1);
    for (const f of fs) if (f.len < 30) for (let h = 6; h < H - 1; h += 1.5) band(g, f, 0, f.len, h, 0.25, 0.5);
  }
}
