import { clamp, obbCorners, shadeHex } from '../../core/geom';
import { at, frameBetween } from '../../core/sink';
import type { Frame } from '../../core/sink';
import type { Vec2, Vec3 } from '../../core/types';
import { BACK, S, TOPCAP, UNDER, t3, bx, disc, fan, hz, spandrel } from './kit';
import { HORZ, annulus, archivolt, blk, corniceP, mould, pierce, reveal4 } from './relief';
import type { Hole } from './relief';
import { pitched, slope } from './roof';
import type { C } from './kit';

const W4 = (f: Frame, s: number, d: number): Vec2 => [f.x + f.tx * s + f.nx * d, f.z + f.tz * s + f.nz * d];
export const lightCol = '#ffc888';

/** Pediment: tympanum, raking cornice and a roof running back `depth`. */
export function pediment(c: C, f: Frame, s0: number, s1: number, h: number, d: number, depth: number, roof: () => void, k = 0.21) {
  const g = c.g, w = s1 - s0, up = clamp(w * k, 0.8, 4), m = (s0 + s1) / 2;
  const A = at(f, s0, h, d), B = at(f, s1, h, d), T = at(f, m, h + up, d);
  roof();
  slope(g, B, at(f, s1, h, d - depth), at(f, m, h + up, d - depth), T);
  slope(g, at(f, s0, h, d - depth), A, T, at(f, m, h + up, d - depth));
  S(c, c.tm === 'stone' ? 'stone' : 'paint', shadeHex(c.st === 'palladian' ? c.trim : c.wall, 0.95), 0.9);
  g.face3(A, B, T);
  g.face3(at(f, s1, h, d - depth), at(f, s0, h, d - depth), at(f, m, h + up, d - depth));
  if (c.lod > 0) return up;
  S(c, c.tm, c.trim, 1, c.glow * 0.6);
  const t = clamp(w * 0.035, 0.25, 0.6), o = 0.45;
  for (const [a, sg] of [[s0 - 0.15, 1], [s1 + 0.15, -1]] as const) {
    const p0 = at(f, a, h, d + o), p1 = at(f, m, h + up - t, d + o), p2 = at(f, m, h + up + 0.06, d + o), p3 = at(f, a, h + t, d + o);
    if (sg > 0) { g.quad(p0, p1, p2, p3); g.quad(at(f, a, h, d), at(f, m, h + up - t, d), p1, p0, [0.5, 0.5, 0.7, 0.7]); g.quad(p3, p2, at(f, m, h + up + 0.06, d), at(f, a, h + t, d)); }
    else { g.quad(p1, p0, p3, p2); g.quad(at(f, m, h + up - t, d), at(f, a, h, d), p0, p1, [0.5, 0.5, 0.7, 0.7]); g.quad(p2, p3, at(f, a, h + t, d), at(f, m, h + up + 0.06, d)); }
  }
  if (c.orn > 0.5 && w > 6) {
    S(c, c.tm, c.trim, 1, c.glow * 0.5); archivolt(g, f, 'round', m - up * 0.42, m + up * 0.42, h + up * 0.12, h + up * 0.5, up * 0.13, 8, d, 0.2);
    S(c, 'shutter', shadeHex(c.trim, 0.85), 0.8); fan(g, f, 'round', m - up * 0.42, m + up * 0.42, h + up * 0.14, h + up * 0.5, 8, d + 0.08);
  }
  return up;
}

/** Frames around a square of half-size w centred at (s, d) of f, front first. */
export function square(f: Frame, s: number, d: number, w: number, y = f.y): Frame[] {
  const q = [W4(f, s - w, d + w), W4(f, s + w, d + w), W4(f, s + w, d - w), W4(f, s - w, d - w)];
  return q.map((a, i) => frameBetween(a, q[(i + 1) % 4], y));
}
function shaft(c: C, fs: Frame[], h0: number, h1: number, ao = 1) { for (const q of fs) c.g.rect(q, 0, h0, q.len, h1, 0, undefined, ao * 0.85, ao); }
function collar(c: C, fs: Frame[], h: number, t: number, o: number) {
  for (const q of fs) { if (c.lod) c.g.rect(q, -o, h - t, q.len + o, h, o); else mould(c.g, q, -o, q.len + o, h - t, 0, corniceP(o, t)); }
}

/**
 * Tower rising from `h0` (frame height). `shaftTop` is where the belfry ends.
 * kind: spire | cupola | belfry | clock | lantern
 */
export function tower(c: C, f: Frame, s: number, d: number, w: number, h0: number, h1: number, kind: string, roof: () => void, cross = false) {
  const keep = c.g.baseSlot;
  if (c.lod < 2) c.g.baseSlot = c.spec({ groundY: f.y + h0, height: Math.round(h1 - h0 + 2) });
  towerIn(c, f, s, d, w, h0, h1, kind, roof, cross);
  c.g.baseSlot = keep;
}
function towerIn(c: C, f: Frame, s: number, d: number, w: number, h0: number, h1: number, kind: string, roof: () => void, cross: boolean) {
  const g = c.g, fs = square(f, s, d, w), [x, z] = W4(f, s, d), lod = c.lod, L = w * 2;
  const bell = clamp(w * 1.9, 2.6, 6.5), hb = Math.max(h0, h1 - bell), gl = c.glow;
  S(c, c.wm, c.wall, 1, gl * 0.35);
  if (lod || kind === 'clock') shaft(c, fs, h0, h1);
  if (lod === 2) { roof(); g.cyl(x, f.y + h1, z, w * 0.95, w * 3.6, 4, 0, false); return; }
  if (lod === 0) {
    S(c, c.tm, c.trim, 1, gl * 0.4);
    collar(c, fs, hb, 0.5, 0.35); collar(c, fs, h1, 0.7, 0.55);
    const arch = c.arch === 'flat' ? 'round' : c.arch;
    for (const q of fs) {
      const two = w > 2.6 || (arch === 'pointed' && w > 2), ow = Math.min(two ? L * 0.16 : L * 0.3, 1.2), a = hb + 0.9, b = h1 - 1.1;
      if (kind === 'clock') {
        S(c, c.tm, c.trim); annulus(g, q, w, h1 - bell / 2, w * 0.52, w * 0.12, 14, 0, 0.3);
        S(c, 'paint', '#d8d4c8', 1, 0.8); disc(g, q, w, h1 - bell / 2, w * 0.52, 12, 0.08);
        S(c, 'metal', '#2c2c2c'); g.rect(q, w - 0.05, h1 - bell / 2, w + 0.05, h1 - bell / 2 + w * 0.42, 0.11); g.rect(q, w, h1 - bell / 2 - 0.05, w + w * 0.3, h1 - bell / 2 + 0.05, 0.11);
        continue;
      }
      const stages = hb - h0 > 8 ? [[a, b], [hb - bell + 0.9, hb - 1]] : [[a, b]];
      const holes: Hole[] = [];
      for (const [lo, hi] of stages) for (const m of two ? [w - L * 0.14, w + L * 0.14] : [w]) if (hi - lo > 0.8) holes.push({ s0: m - ow / 2, h0: lo, s1: m + ow / 2, h1: hi });
      S(c, c.wm, c.wall, 1, gl * 0.35); pierce(0, h0, L, h1, holes, (x0, y0, x1, y1) => g.rect(q, x0, y0, x1, y1, 0, undefined, 0.9, 1));
      for (const { s0: l, h0: lo, s1: r, h1: hi } of holes) {
        const rs = Math.min(ow * (arch === 'pointed' ? 0.8 : 0.5), (hi - lo) * 0.5), D = -0.5;
        S(c, c.wm, c.wall, 1, gl * 0.3); reveal4(g, q, l, lo, r, hi - rs, 0, D, 0.45, false); spandrel(g, q, arch, l, r, hi - rs, hi, 6, 0, -D);
        S(c, c.tm, c.trim, 1, gl * 0.4); archivolt(g, q, arch, l, r, hi - rs, hi, 0.2, 6, 0, 0.15); bx(g, q, l - 0.2, lo - 0.2, r + 0.2, lo, 0, 0.25, TOPCAP | UNDER);
        S(c, 'shutter', kind === 'lantern' ? c.frame : shadeHex(c.frame, 0.72), 0.75, kind === 'lantern' ? 0.25 * gl : 0);
        g.rect(q, l, lo, r, hi - rs, D); fan(g, q, arch, l, r, hi - rs, hi, 6, D);
        for (let y = lo + 0.3; y < hi - rs - 0.1; y += 0.4) blk(g, q, l, y, r, y + 0.12, D, D + 0.15, HORZ);
      }
      if (c.orn > 0.4) { S(c, c.tm, c.trim, 1, gl * 0.4); for (const e of [0, L - 0.5]) bx(g, q, e, h0, e + 0.5, h1 - 0.7, 0, 0.4); }
    }
    if (hb - h0 > 8) { S(c, c.tm, c.trim); collar(c, fs, hb - bell, 0.5, 0.35); }
    if (c.wm === 'brick') { S(c, 'plaster', c.trim); for (let h = h0 + 2; h < h1 - 1; h += 1.5) for (const q of fs) g.rect(q, 0, h, L, h + 0.5, 0.02); }
    S(c, c.tm, c.trim); hz(g, fs[0], 0, L, h1, -L, 0, true, 0.9, 0.9);
  } else {
    S(c, 'shutter', shadeHex(c.frame, 0.72), 0.85);
    for (const q of fs) g.rect(q, w * 0.6, hb + 0.8, w * 1.4, h1 - 1, 0.06);
    S(c, c.tm, c.trim); hz(g, fs[0], 0, L, h1, -L, 0, true);
  }
  let tip = f.y + h1;
  if (kind === 'spire') {
    const H = clamp(L * 2.1, 6, 15);
    roof(); g.cyl(x, tip, z, w * 0.92, H, lod ? 4 : 8, 0.03, false);
    if (!lod && c.arch === 'pointed') {
      S(c, c.tm, c.trim, 1, gl * 0.3);
      for (const q of fs) { const p = at(q, 0.3, h1, -0.3); g.cyl(p[0], p[1], p[2], 0.4, w * 1.3, 4, 0, false); }
    }
    tip += H;
  } else if (kind === 'cupola' || kind === 'clock') {
    const r = w * 0.85;
    S(c, c.tm, c.trim, 1, gl * 0.4); g.cyl(x, tip, z, r, 0.8, lod ? 6 : 8, r, false);
    roof(); g.blob(x, tip + 0.8, z, r * 1.05, r * 1.25, r * 1.05, lod ? 6 : 12, 0, 0, true);
    tip += 0.8 + r * 1.2;
  } else if (kind === 'belfry') {
    const inner = square(f, s, d, w * 0.8), a = f.y + h1, tipv: Vec3 = [x, a + w * 1.1, z];
    roof();
    for (const q of inner) slope(g, at(q, -0.3, 0, 0.3), at(q, q.len + 0.3, 0, 0.3), tipv);
    tip += w * 1.1;
  } else {
    S(c, c.tm, c.trim); collar(c, square(f, s, d, w), h1 + 0.5, 0.5, -0.1);
  }
  if (cross && lod === 0) { S(c, 'metal', '#8a8070'); g.beam([x, tip - 0.3, z], [x, tip + 1.8, z], 0.07, 3); const a = at(f, s - 0.55, tip - f.y + 1.2, d), b = at(f, s + 0.55, tip - f.y + 1.2, d); g.beam(a, b, 0.07, 3); }
}

/** Deco centrepiece: stepped parapet, vertical fins and a flag mast. */
export function decoCrown(c: C, f: Frame, m: number, w: number, h: number, base: number) {
  const g = c.g, hw = clamp(w / 2, 2, 4.5);
  S(c, c.wm, c.wall, 1, c.glow * 0.3);
  bx(g, f, m - hw, h - 0.2, m + hw, h + 1.6, -0.6, 0.25, TOPCAP | BACK);
  bx(g, f, m - hw * 0.55, h + 1.6, m + hw * 0.55, h + 2.7, -0.6, 0.3, TOPCAP | BACK);
  if (c.lod) return;
  S(c, 'plaster', c.accent, 1, c.glow * 0.3);
  for (const o of [-0.9, 0, 0.9]) bx(g, f, m + o - 0.18, base, m + o + 0.18, h + 3.3 - Math.abs(o) * 0.8, 0, 0.9, TOPCAP);
  blk(g, f, m - hw, h + 1.25, m + hw, h + 1.45, 0.25, 0.45, HORZ);
  const p = at(f, m, h + 3, -0.1); S(c, 'metal', '#b8b8b4'); g.cyl(p[0], p[1], p[2], 0.08, 5, 5, 0.04);
}

/** Steps up to a raised threshold. */
export function steps(c: C, f: Frame, s0: number, s1: number, rise: number, d = 0) {
  if (c.lod || rise < 0.15) return;
  S(c, 'stone', '#a7a298');
  const n = Math.min(4, Math.ceil(rise / 0.18));
  for (let i = 0; i < n; i++) bx(c.g, f, s0, -0.3, s1, rise * (1 - i / n), d, d + 0.34 * (i + 1), TOPCAP, 0.9);
}

/** Raised, colonnaded pavilion astride a long clubhouse front, with crenellated wings and small hipped side pavilions. */
export function pavilion(c: C, f: Frame, m: number, H: number, roof: () => void, pane: number) {
  const g = c.g, hw = 10.5, top = H + 2.6, D = 2.6, B = -12, lod = c.lod, G = 0.5;
  const look = { roof, ridge: roof, gable: roof, under: roof, fascia: roof, vent: roof };
  const box = (s: number, d: number, hu: number, hv: number) => ({ c: W4(f, s, d), u: [f.tx, f.tz] as Vec2, v: [f.nx, f.nz] as Vec2, hu, hv });
  // glazing set back behind the colonnade, split at the balcony
  const x0 = m - hw + 0.65, pitch = (2 * hw - 1.3) / 6, hb = H * 0.42;
  for (let i = 0; i < 6; i++) {
    const l = x0 + i * pitch, r = l + pitch;
    g.pane(f, pane, l, 0, r, hb - 0.4, G, { bars: true, seed: 11 + i * 17 });
    g.pane(f, pane, l, hb, r, top - 1.3, G, { bars: true, seed: 40 + i * 23 });
    if (!lod) { S(c, 'paint', '#c8c4bc', 0.8, c.glow); g.rect(f, l + pitch / 2 - 0.06, hb, l + pitch / 2 + 0.06, top - 1.3, G + 0.05); g.rect(f, l, H - 0.5, r, H - 0.35, G + 0.05); }
  }
  S(c, c.tm, c.trim, 1, c.glow);
  g.rect(f, m - hw, -0.5, m + hw, 0, G); g.rect(f, m - hw, hb - 0.4, m + hw, hb, G);
  hz(g, f, m - hw, m + hw, 0.05, G, D + 0.6, true, 0.6, 0.9);
  for (const s of [m - hw, m + hw - 1.3]) bx(g, f, s, -0.5, s + 1.3, top, 0, D);
  bx(g, f, m - hw, H, m + hw, top, B, 0, BACK);
  bx(g, f, m - hw, top - 1.3, m + hw, top, 0, D, UNDER);
  S(c, 'paint', c.accent); bx(g, f, m - hw - 0.3, top - 0.35, m + hw + 0.3, top, B - 0.3, D + 0.35, UNDER | BACK);
  for (let i = 1; i < 6; i++) {
    const s = x0 + i * pitch;
    S(c, 'stone', c.frame, 1, c.glow); bx(g, f, s - 0.5, -0.5, s + 0.5, top - 1.3, D - 1, D - 0.1);
    S(c, c.tm, c.trim, 1, c.glow); g.rect(f, s - 0.32, 0, s + 0.32, top - 1.3, D - 0.06);
    if (c.glow) { g.light(lightCol, 3); g.rect(f, s - 0.18, 0.2, s + 0.18, 0.7, D); }
  }
  S(c, c.tm, c.trim, 1, c.glow);
  bx(g, f, m - 6.5, hb - 0.4, m + 6.5, hb, 0, D + 0.9, TOPCAP | UNDER);
  bx(g, f, m - 6.5, hb, m + 6.5, hb + 1, D + 0.7, D + 0.9, TOPCAP | BACK);
  const o = box(m, (D + B) / 2, hw, (D - B) / 2);
  const y = pitched(g, o, f.y + top, 7, 'hip', 0.3, lod, look, 5.6, !lod);
  roof(); g.cap(obbCorners(o, -5.6), y);
  pediment({ ...c, st: 'arcade', wall: c.trim, orn: 0 }, f, m - 3.8, m + 3.8, top, D + 0.4, 5, roof, 0.45);
  S(c, 'glass', '#3c4c54', 1, c.glow * 3); t3(g, f, m - 2.1, top + 0.6, m + 2.1, top + 0.6, m, top + 2.3, D + 0.44);

  for (const sg of [-1, 1]) {
    const a = sg < 0 ? 0 : m + hw, z = sg < 0 ? m - hw : f.len, len = z - a;
    if (len < 8) continue;
    // crenellated parapet
    S(c, c.tm, c.trim, 1, c.glow * 0.6);
    bx(g, f, a, H - 0.1, z, H + 0.8, -0.35, 0.12, TOPCAP | BACK);
    const n = Math.max(2, Math.round(len / 4.6));
    for (let i = 0; i <= n; i++) {
      const s = clamp(a + (i * len) / n, a + 0.5, z - 0.5);
      if (lod) g.rect(f, s - 0.5, H + 0.8, s + 0.5, H + 1.7, 0.12); else bx(g, f, s - 0.5, H + 0.8, s + 0.5, H + 1.7, -0.35, 0.14, TOPCAP | BACK);
    }
    if (len < 16) continue;
    // side pavilion rising behind the parapet
    const s = m + sg * (hw + 7), d = -7.5, w = 3.6, t = H + 3.2;
    for (const q of square(f, s, d, w)) {
      g.pane(f, pane, 0.7, H + 0.6, q.len - 0.7, t - 0.4, 0.03, { bars: true });
      S(c, c.tm, c.trim, 1, c.glow * 0.5); g.rect(q, 0, H, q.len, t);
      S(c, 'paint', c.accent); g.rect(q, -0.4, t - 0.3, q.len + 0.4, t, 0.4);
    }
    pitched(g, box(s, d, w, w), f.y + t, 3, 'hip', 0.4, lod, look, 0, !lod);
  }
}
