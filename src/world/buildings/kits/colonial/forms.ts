// General treatments layered on the base styles: stripped-classical blocks, Indo-Saracenic mosques
// and post-war multi-storey churches.
import { clamp, mixHex } from '../../core/geom';
import { at } from '../../core/sink';
import type { Frame } from '../../core/sink';
import type { Hex } from '../../core/types';
import { tube } from './fitted';
import { BACK, S, TOPCAP, UNDER, bx, cells, fan, hz, side, spandrel, t3 } from './kit';
import { HORZ, VERT, annulus, archivolt, blk, corniceP, courses, dentils, joinery, mould, pierce, reveal4 } from './relief';
import type { Hole } from './relief';
import type { C } from './kit';

/** Broad multi-pane windows stacked in recessed vertical strips, with relief panels between floors. */
export function strips(c: C, f: Frame, len: number, n: number, slot: number, rich: boolean, phase: number) {
  const g = c.g, bw = len / n, H = c.n * c.fl, w = clamp(bw * c.p.win[0], 1, bw - 1.2), D = rich ? 0.55 : 0.4, P = D * 0.45;
  const sill = clamp(c.p.sill * c.fl, 0.4, c.fl * 0.35), wh = Math.min(c.p.win[1] * c.fl, c.fl - sill - 0.3);
  const lo = sill, hi = (c.n - 1) * c.fl + sill + wh, panel = mixHex(c.wall, c.accent, 0.35);
  for (let i = 0; i < n; i++) {
    const l = i * bw + (bw - w) / 2, r = l + w;
    for (let j = 0; j < c.n; j++) {
      const y0 = j * c.fl + sill, y1 = y0 + wh;
      cells(g, f, slot, 1.6, 3.2, l, y0, r, y1, 1, 1, -D, phase + i * 3 + j * 7, 0.9, 0.6);
      S(c, c.tm, c.trim, 1, c.glow * 0.3);
      hz(g, f, l, r, y1, -D, j < c.n - 1 ? -P : 0, false, 0.4, 0.65); hz(g, f, l, r, y0, -D, j ? -P : 0, true, 0.75, 1);
      S(c, 'metal', c.frame, 1, c.glow * 0.2);
      if (rich) joinery(g, f, { s0: l, h0: y0, s1: r, h1: y1 }, -D, 4, 2, 0.04, 0.08, 0);
      c.near.add(f, l, () => { S(c, 'metal', c.frame, 1, c.glow * 0.2); joinery(g, f, { s0: l, h0: y0, s1: r, h1: y1 }, -D, rich ? 1 : 4, rich ? 1 : 2, 0.06, 0.1); }, 'none', 0.8);
    }
    S(c, c.wm, c.wall, 1, c.glow * 0.3);
    g.rect(f, i ? l - (bw - w) : 0, 0, l, H, 0, undefined, 1, 0.9);
    if (i === n - 1) g.rect(f, r, 0, len, H, 0, undefined, 1, 0.9);
    g.rect(f, l, 0, r, lo); g.rect(f, l, hi, r, H, 0, undefined, 1, 0.8);
    side(g, f, l, lo, hi, -D, 0, 1, 0.45, 0.92); side(g, f, r, lo, hi, -D, 0, -1, 0.45, 0.92);
    for (let j = 0; j < c.n - 1; j++) {
      const a = j * c.fl + sill + wh, b = (j + 1) * c.fl + sill;
      g.surf({ mat: 'stone', color: panel, glow: c.glow * 0.3, rough: 0.2 }); g.rect(f, l, a, r, b, -P, undefined, 0.95, 0.8);
      S(c, c.tm, c.trim, 1, c.glow * 0.4);
      blk(g, f, l, b - 0.14, r, b, -P, -P + 0.2, HORZ);
      if (rich) { const m = (l + r) / 2, y = (a + b) / 2 - 0.05, rr = Math.min(0.3, (b - a) * 0.25); annulus(g, f, m, y, rr * 0.6, rr * 0.5, 10, -P, 0.12); }
    }
    S(c, c.tm, c.trim, 1, c.glow * 0.4); blk(g, f, l - 0.15, lo - 0.2, r + 0.15, lo, 0, 0.25);
  }
  // pilasters between the strips
  S(c, c.tm, mixHex(c.wall, c.trim, 0.7), 1, c.glow * 0.7);
  for (let i = 0; i <= n; i++) {
    const s = clamp(i * bw, 0.5, len - 0.5), o = i % 2 ? 0.18 : 0.35;
    bx(g, f, s - 0.45, 0.3, s + 0.45, H - 0.9, 0, o, 0, 0.6);
    if (rich) bx(g, f, s - 0.55, H - 1.3, s + 0.55, H - 0.9, 0, o + 0.12, UNDER);
  }
}

/** Deep square openings in a rusticated ground storey. */
export function deepBays(c: C, f: Frame, s0: number, s1: number, H: number, slot: number, col: Hex, phase: number) {
  const g = c.g, n = Math.max(1, Math.round((s1 - s0) / c.p.bay)), bw = (s1 - s0) / n, w = Math.min(bw * 0.62, bw - 1), D = 1.3, h0 = 0.35, h1 = H - 0.9;
  const pier = (a: number, b: number) => c.near.add(f, a, () => { S(c, c.tm, col, 1, c.glow * 0.4); courses(g, f, a, b, 0.5, h1, 0, 0.1, 0.6); }, 'auto');
  for (let i = 0; i < n; i++) {
    const l = s0 + i * bw + (bw - w) / 2, r = l + w;
    cells(g, f, slot, 1.6, 3.2, l, h0, r, h1, 1, 1, -D, phase + i * 5, 0.85, 0.55);
    S(c, 'rustic', col, 1, c.glow * 0.4);
    const a = i ? l - (bw - w) : s0;
    g.rect(f, a, 0, l, H); pier(a, l); if (i === n - 1) { g.rect(f, r, 0, s1, H); pier(r, s1); }
    g.rect(f, l, 0, r, h0); g.rect(f, l, h1, r, H);
    S(c, c.tm, col, 1, c.glow * 0.6);
    reveal4(g, f, l, h0, r, h1, 0, -D, 0.45);
    S(c, 'metal', c.frame); joinery(g, f, { s0: l, h0, s1: r, h1 }, -D, 3, 2, 0.06, 0.12, 0);
    S(c, 'granite', mixHex(col, '#6a6864', 0.6)); blk(g, f, l, 0, r, h0, 0, 0.12, HORZ);
    if (i % 2 === 0) { g.light('#ffd6a0', 2.2); hz(g, f, (l + r) / 2 - 0.2, (l + r) / 2 + 0.2, h1 - 0.03, -0.8, -0.5, false); }
  }
}

/** Tiered minaret with moulded bands and small openings on each stage. */
function minaret(c: C, f: Frame, s: number, d: number, h0: number, h1: number, r: number) {
  const g = c.g, [x, , z] = at(f, s, 0, d), y = f.y, H = h1 - h0, seg = c.lod ? 4 : 8, k = c.glow, body = H * 0.84;
  const rot = Math.atan2(-f.nz, f.nx) + Math.PI / seg;
  S(c, c.wm, c.wall, 1, k);
  tube(g, x, y + h0, z, r, body, seg, r * 0.78, k, k * 0.6, true, rot);
  if (c.lod < 2) {
    const tiers = Math.max(3, Math.round(body / 1.7)), th = body / tiers;
    for (let i = 0; i < tiers; i++) {
      const t = (i + 1) / tiers, rr = r * (1 - 0.22 * t), yy = y + h0 + body * t;
      if (!c.lod || i % 2 || i === tiers - 1) { S(c, c.tm, c.accent, 1, k); tube(g, x, yy - 0.28, z, rr * 0.98, 0.14, seg, rr * 1.2, k, k, true, rot); tube(g, x, yy - 0.14, z, rr * 1.2, 0.14, seg, rr * 1.2, k, k, true, rot); g.cyl(x, yy, z, rr * 1.2, 0.01, seg, rr * 1.2, true); }
      if (c.lod || i === 0) continue;
      for (let j = 0; j < seg; j += 2) {
        const a = rot + ((j + 0.5) / seg) * Math.PI * 2, nx = Math.cos(a), nz = -Math.sin(a), q = rr * 0.95;
        const o: Frame = { x: x + nx * q, y: yy - th, z: z + nz * q, tx: nz, tz: -nx, nx, nz, len: 0 }, y0 = th * 0.3, y1 = th * 0.68;
        S(c, 'paint', mixHex(c.accent, c.frame, 0.6), 0.8); g.rect(o, -0.12, y0, 0.12, y1, 0.04);
        S(c, c.tm, c.trim, 1, k);
        blk(g, o, -0.2, y0, -0.12, y1, -0.1, 0.14, VERT); blk(g, o, 0.12, y0, 0.2, y1, -0.1, 0.14, VERT);
        blk(g, o, -0.22, y1, 0.22, y1 + 0.1, -0.1, 0.18, HORZ); blk(g, o, -0.22, y0 - 0.08, 0.22, y0, -0.1, 0.18, HORZ);
      }
    }
  }
  S(c, c.tm, mixHex(c.wall, c.trim, 0.5), 1, k * 0.8);
  tube(g, x, y + h0 + body, z, r * 0.7, H * 0.07, seg, r * 0.55, k * 0.7, k * 0.7, true, rot);
  S(c, c.tm, c.accent, 1, k * 0.8);
  g.cyl(x, y + h0 + body + H * 0.07, z, r * 0.6, H * 0.1, seg, 0.03, false);
}

/** Frontispiece of a mosque or shrine: an arcaded screen between paired minarets under a pierced, crenellated crest. */
export function mosqueFront(c: C, f: Frame, H: number, gf: number) {
  const g = c.g, m = f.len / 2, W = Math.min(f.len, 14), a = m - W / 2, b = m + W / 2, r = clamp(W * 0.065, 0.6, 0.9), k = c.glow;
  const rise = clamp(H * 0.9, 6, 9), P = 1.3;
  for (const s of [a + r, b - r]) minaret(c, f, s, P - r * 0.6, c.lod === 2 ? H : -0.5, H + rise, r);
  if (c.lod === 2) return;
  const l0 = a + r * 1.6, l1 = b - r * 1.6, crest = H + 1.2;
  // screen wall
  const n = l1 - l0 > 7 ? 3 : 1, bw = (l1 - l0) / n, ow = Math.min(bw * 0.6, 2.8), top = clamp(Math.min(gf, H) - 1.0, 3.4, 4.8), up = ow * 0.5, hs = top - up, seg = c.lod ? 4 : 8;
  // rows of pierced ornament between the arches and the crest
  const holes: Hole[] = [];
  if (!c.lod) for (let h = top + 1.4; h < crest - 0.8; h += 0.9) { const q = Math.floor((l1 - l0) / 0.45), st = (l1 - l0) / q; for (let i = 0; i < q; i++) holes.push({ s0: l0 + i * st + st * 0.3, h0: h, s1: l0 + i * st + st * 0.7, h1: h + 0.35 }); }
  S(c, c.wm, c.wall, 1, k * 0.5);
  pierce(a + r, top, b - r, crest, holes, (x0, y0, x1, y1) => g.rect(f, x0, y0, x1, y1, P));
  g.rect(f, a + r, -0.5, l0, top, P); g.rect(f, l1, -0.5, b - r, top, P);
  hz(g, f, a + r, b - r, crest, -0.4, P); g.quad(at(f, b - r, H, -0.4), at(f, a + r, H, -0.4), at(f, a + r, crest, -0.4), at(f, b - r, crest, -0.4));
  if (holes.length) {
    for (const o of holes) reveal4(g, f, o.s0, o.h0, o.s1, o.h1, P, P - 0.18, 0.6);
    S(c, 'paint', mixHex(c.accent, c.frame, 0.25), 0.95, k ? 0.3 : 0); g.rect(f, l0, top + 1.3, l1, crest - 0.3, P - 0.18);
  }
  for (let i = 0; i < n; i++) {
    const c0 = l0 + (i + 0.5) * bw, l = c0 - ow / 2, rr = c0 + ow / 2;
    S(c, c.wm, c.wall, 1, k * 0.5);
    g.rect(f, l0 + i * bw, -0.5, l, top, P); g.rect(f, rr, -0.5, l0 + (i + 1) * bw, top, P);
    spandrel(g, f, 'pointed', l, rr, hs, top, seg, P, c.lod ? 0 : P);
    S(c, 'louvre', '#8a8074', 1, k ? 0.4 : 0);
    g.rect(f, l, 0, rr, hs, c.lod ? P + 0.05 : 0.05); fan(g, f, 'pointed', l, rr, hs, top, seg, c.lod ? P + 0.05 : 0.05);
    if (c.lod) continue;
    S(c, 'metal', '#6a645c'); joinery(g, f, { s0: l, h0: 0, s1: rr, h1: hs }, 0.3, i === n >> 1 ? 8 : 6, 2, 0.04, 0.08);
    S(c, c.tm, c.trim, 1, k * 0.8);
    side(g, f, l, -0.5, hs, 0, P, 1, 0.75, 1); side(g, f, rr, -0.5, hs, 0, P, -1, 0.75, 1);
    archivolt(g, f, 'pointed', l, rr, hs, top, 0.3, seg, P, 0.18);
    S(c, c.tm, c.accent, 1, k * 0.8); archivolt(g, f, 'pointed', l - 0.3, rr + 0.3, hs, top + 0.3, 0.1, seg, P, 0.24, false); S(c, c.tm, c.trim, 1, k * 0.8);
    for (const s of [l - 0.3, rr]) bx(g, f, s, 0, s + 0.3, hs, P, P + 0.25);
    S(c, c.tm, c.accent, 1, k * 0.8);
    for (const s of [l - 0.15, rr + 0.15]) bx(g, f, s - 0.25, hs - 0.3, s + 0.25, hs, P, P + 0.38, TOPCAP | UNDER);
    g.light('#ffd6a0', 2); hz(g, f, c0 - 0.2, c0 + 0.2, top - 0.5, P * 0.3, P * 0.7, false);
  }
  // crest
  const cn = Math.max(3, Math.round((l1 - l0) / 1.5)), st = (l1 - l0) / cn;
  S(c, c.wm, c.wall, 1, k * 0.6);
  for (let i = 0; i < cn; i++) {
    const s = l0 + i * st, h = i === cn >> 1 ? 1.5 : 1.0;
    if (c.lod) { t3(g, f, s, crest, s + st, crest, s + st / 2, crest + h, P); continue; }
    g.extrude(f, [[s, crest], [s + st, crest], [s + st / 2, crest + h]], P - 0.5, P); t3(g, f, s + st, crest, s, crest, s + st / 2, crest + h, P - 0.5);
  }
  S(c, c.tm, c.accent, 1, k * 0.6);
  S(c, c.tm, c.trim, 1, k * 0.6); mould(g, f, l0 - 0.3, l1 + 0.3, top + 0.5, P, corniceP(0.5, 0.55));
  S(c, c.tm, c.accent, 1, k * 0.6); mould(g, f, l0 - 0.3, l1 + 0.3, crest - 0.3, P, corniceP(0.25, 0.3));
  if (c.lod) return;
  for (let i = 0; i < cn; i++) { const s = l0 + (i + 0.5) * st; g.extrude(f, [[s - 0.3, crest + 0.15], [s + 0.3, crest + 0.15], [s, crest + 0.65]], P, P + 0.12); }
  for (let h = top + 2.0; h < crest - 0.8; h += 1.8) blk(g, f, l0, h, l1, h + 0.14, P, P + 0.15, HORZ);
  c.near.add(f, m, () => { S(c, c.tm, c.trim, 1, k * 0.6); dentils(g, f, l0, l1, top + 0.5, P, 0.45, 0.2, 0.2, 0.18); });
}

/** Tall fin carrying a cross over the entrance of a post-war church. */
export function crossFin(c: C, f: Frame, H: number, gf: number) {
  const g = c.g, s = clamp(f.len * 0.3, 2.5, f.len - 2.5), w = 1.8;
  S(c, c.wm, c.accent, 1, c.glow * 0.8);
  bx(g, f, s - w, gf, s + w, H + 5, -0.8, 0.9, TOPCAP | BACK);
  if (c.lod === 2) return;
  if (!c.lod) { S(c, c.tm, c.trim, 1, c.glow * 0.8); for (const o of [-1.5, 1.5]) blk(g, f, s + o - 0.15, gf, s + o + 0.15, H + 5.4, 0.9, 1.4, VERT); blk(g, f, s - w - 0.2, gf - 0.4, s + w + 0.2, gf, 0, 2.4); }
  S(c, 'paint', '#8a3a34', 1, c.glow ? 0.8 : 0);
  const y = H - 2, L = 6;
  bx(g, f, s - 0.25, y, s + 0.25, y + L, 0.9, 1.2, TOPCAP); bx(g, f, s - 1.3, y + L * 0.65, s + 1.3, y + L * 0.65 + 0.5, 0.9, 1.21, TOPCAP | UNDER);
}
