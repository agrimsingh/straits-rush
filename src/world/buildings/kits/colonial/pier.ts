import { roofMaterial } from '../../core/facade';
import type { FacadeSpec } from '../../core/facade';
import { Rng, clamp, obbCorners, shadeHex } from '../../core/geom';
import type { BuildCtx } from '../../core/kit';
import { at, frameBetween } from '../../core/sink';
import type { Frame, Sink } from '../../core/sink';
import type { Hex, OBB, Part, Vec2, Vec3 } from '../../core/types';
import { BACK, TOPCAP, UNDER, archPt, band, bx, cells, disc, fan, gv, hz, lit, litQuad, ring, side, t3 } from './kit';
import { slope } from './roof';

/** Proportions of a pier hall: arcade wall, clerestory and gable rise. */
export function pierStack(part: Part) {
  const T = part.top - part.base, H = clamp(T * 0.5, 3.2, 6.5), rest = Math.max(1.5, T - H);
  return { H, cl: rest * 0.24, rh: rest * 0.76 };
}
export const isPier = (part: Part) => part.p.x.hall === 'pier' && part.onGround && part.obb.hv > 5 && part.obb.hu > part.obb.hv * 1.4;

const WARM = '#ffb060';
interface Hall { g: Sink; lod: number; H: number; wall: Hex; trim: Hex; on: number; rooms: number[]; far: number; r: Rng; deep: number }

/** Single-storey arcaded hall with a gabled roof raised on a clerestory inside a flat perimeter deck. */
export function pierHall(ctx: BuildCtx, part: Part, water: number) {
  const { g, lod, b } = ctx, p = part.p, o = part.obb, gy = b.groundY;
  const { H, cl, rh } = pierStack(part);
  const on = p.glowMode === 'none' ? 0 : 1;
  const spec = (s: Partial<FacadeSpec>) => ctx.spec(p, { glowMode: 'none', height: Math.round(part.top), ...s });
  const base = spec({ pattern: 'blank', wear: 0.3 });
  g.baseSlot = base;
  const far = spec({ pattern: 'arched', bay: 7, floor: H, win: [0.74, 0.8], sill: 0.04, split: [3, 2], group: 1, interior: 'food', lit: 1, emit: 0.8, frame: '#5a4a3c', blinds: 0, recess: 0.6 });
  const room = (warm: number, emit: number, lit: number, blinds: number) => spec({ interior: 'food', warm, emit, lit, blinds, depth: 8, split: [1, 2], frame: '#4a3c30', glass: '#3a3a36', reflect: 0.7 });
  const rooms = lod === 2 ? [] : [room(0.85, 0.75, 1, 0), room(0.6, 0.5, 1, 0.5), room(0.95, 0.32, 1, 0), room(0.4, 0.55, 1, 0.3)];

  // four faces; `ends[0]` is the water end
  const C4 = obbCorners(o);
  const faces = C4.map((a, i) => frameBetween(a, C4[(i + 1) % 4], gy));
  const wb = (water * Math.PI) / 180, wx = Math.sin(wb), wz = -Math.cos(wb);
  const facing = (f: Frame) => f.nx * wx + f.nz * wz;
  const ends = faces.filter((f) => f.len < o.hu * 1.5 + o.hv * 0.5).sort((a, c) => facing(c) - facing(a));
  const sides = faces.filter((f) => !ends.includes(f));
  const h: Hall = { g, lod, H, wall: p.wall, trim: p.trim, on, rooms, far, r: new Rng(b.seed ^ 0x9e1), deep: clamp(o.hv * 0.4, 2.5, 4.5) };
  const sk = ctx.skirtY - gy;

  const solid = clamp(o.hu * 0.26, 5, 10);
  for (const f of sides) {
    const landRight = f.tx * wx + f.tz * wz < 0;
    const s0 = landRight ? 0 : solid, s1 = landRight ? f.len - solid : f.len;
    arcade(h, f, s0, s1, Math.max(3, Math.round((s1 - s0) / 7.2)), sk);
    endBay(h, f, landRight ? s1 : 0, landRight ? f.len : s0, sk);
  }
  arcade(h, ends[0], 0, ends[0].len, Math.max(3, Math.round(ends[0].len / 4) | 1), sk);
  endBay(h, ends[1], 0, ends[1].len, sk);

  // flat perimeter deck and cornice
  g.surf('membrane', '#77716a'); g.cap(C4, gy + H);
  if (lod < 2) {
    g.surf({ mat: 'plaster', color: p.trim, glow: on * 0.12 });
    g.sweep(C4, gy + H, lod ? [[0.3, -0.4], [0.3, 0.25]] : [[0.12, -0.55], [0.15, -0.35], [0.4, -0.2], [0.4, 0.25], [-0.3, 0.25], [-0.3, 0]]);
  }

  // raised gabled nave
  const inset = clamp(o.hv * 0.26, 1.5, 3), endIn = clamp(o.hv * 0.3, 1.5, 3.5);
  const N: OBB = { ...o, hu: o.hu - endIn, hv: o.hv - inset };
  const NC = obbCorners(N), nf = NC.map((a, i) => frameBetween(a, NC[(i + 1) % 4], gy + H));
  const rm = roofMaterial(p.roofMat), red = p.roof;
  const roof = () => g.surf({ mat: rm, color: red, glow: on * 0.05 });
  for (const f of nf) {
    if (f.len < N.hu * 1.5 + N.hv * 0.5) continue;
    clerestory(h, f, cl);
    // roof slope, warmed from the eave upward
    const e = lod ? 0 : 0.7, drop = (rh / N.hv) * e;
    roof();
    const A = at(f, -0.1, cl - drop, e), B = at(f, f.len + 0.1, cl - drop, e), M0 = at(f, -0.1, cl + rh * 0.3, -N.hv * 0.3), M1 = at(f, f.len + 0.1, cl + rh * 0.3, -N.hv * 0.3);
    const T0 = at(f, -0.1, cl + rh, -N.hv), T1 = at(f, f.len + 0.1, cl + rh, -N.hv);
    if (lod === 2) slope(g, A, B, T1, T0);
    else {
      const l = Math.hypot(rh, N.hv), n: Vec3 = [(f.nx * rh) / l, N.hv / l, (f.nz * rh) / l];
      litQuad(g, [A, B, M1, M0], n, [on * 0.16, on * 0.16, on * 0.05, on * 0.05]);
      litQuad(g, [M0, M1, T1, T0], n, [on * 0.05, on * 0.05, on * 0.03, on * 0.03]);
    }
    if (!lod) {
      g.surf({ mat: 'paint', color: '#c8a078', glow: on * 0.9 }); hz(g, f, -0.1, f.len + 0.1, cl - drop - 0.02, 0, e, false, 1, 1);
      g.surf({ mat: 'paint', color: shadeHex(red, 0.6), glow: on * 0.05 }); g.rect(f, -0.1, cl - drop - 0.12, f.len + 0.1, cl - drop + 0.05, e);
    }
  }
  if (!lod) { g.surf('plaster', shadeHex(red, 0.85)); g.prism(obbCorners({ ...N, hv: 0.2 }), gy + H + cl + rh - 0.1, gy + H + cl + rh + 0.15); }
  for (const f of nf) if (f.len < N.hu * 1.5 + N.hv * 0.5) gable(h, f, cl, rh);
}

/** One run of round arches between paired pilasters. */
function arcade(h: Hall, f: Frame, s0: number, s1: number, n: number, sk: number) {
  const { g, lod, H, on } = h, bw = (s1 - s0) / n;
  if (lod === 2) { cells(g, f, h.far, 7, H, s0, 0, s1, H, n); g.surf('plaster', h.wall); g.rect(f, s0, sk, s1, 0); return; }
  const pw = clamp(bw * 0.26, 0.9, 1.9), ow = bw - pw, crown = H - 0.85, up = Math.min(ow / 2, crown * 0.55), hs = crown - up;
  const seg = lod ? 4 : 10, T = 0.7, K = on * 0.42, lo = on * 0.07;
  // glow falls off with distance from the nearest lamp
  const lampH = hs * 0.92;
  const glowAt = (s: number, y: number) => {
    const k = clamp(Math.round((s - s0) / bw), 0, n), ds = Math.abs(s - (s0 + k * bw)), dy = y - lampH;
    return lo + K * Math.exp(-(ds * ds) / 3.2 - (dy * dy) / 5);
  };
  g.surf('plaster', h.wall);
  g.rect(f, s0, sk, s1, 0);
  for (let i = 0; i <= n; i++) {
    const c = s0 + i * bw, l = Math.max(s0, c - pw / 2), r = Math.min(s1, c + pw / 2), m = clamp(c, l, r);
    g.surf('plaster', h.wall);
    for (const [a, z] of [[l, m], [m, r]]) for (const [y0, y1] of [[0, lampH], [lampH, crown]]) lit(g, f, a, y0, z, y1, 0, glowAt(a, y0), glowAt(z, y0), glowAt(z, y1), glowAt(a, y1));
  }
  for (let i = 0; i < n; i++) {
    const l = s0 + i * bw + pw / 2, r = l + ow, m = (l + r) / 2;
    g.surf('plaster', h.wall);
    litSpandrel(g, f, l, r, hs, crown, seg, glowAt);
    lit(g, f, l - pw / 2, crown, r + pw / 2, H, 0, glowAt(l - pw / 2, crown), glowAt(r + pw / 2, crown), lo, lo);
    if (lod) {
      g.pane(f, h.rooms[(i * 7 + (f.nx > 0 ? 1 : 0)) % 4], l, 0.1, r, crown, -0.25, { seed: i * 13 + 5, bars: true });
      continue;
    }
    // reveals
    g.surf({ mat: 'plaster', color: h.wall, glow: on * 0.16 });
    side(g, f, l, 0, hs, -T, 0, 1, 0.6, 0.95); side(g, f, r, 0, hs, -T, 0, -1, 0.6, 0.95);
    intrados(g, f, l, r, hs, crown, seg, T);
    interior(h, f, l, r, crown, T, i);
    // mouldings
    g.surf({ mat: 'plaster', color: h.trim, glow: on * 0.14 });
    ring(g, f, 'round', l, r, hs, crown, 0.22, seg, 0.06);
    bx(g, f, m - 0.2, crown - 0.1, m + 0.2, crown + 0.4, 0, 0.14, UNDER);
  }
  // paired pilasters with a lantern between
  for (let i = 0; i <= n; i++) {
    const c = clamp(s0 + i * bw, s0 + pw / 2, s1 - pw / 2), q = pw * 0.27, w = pw * 0.13;
    if (lod) {
      g.surf('plaster', h.trim); lit(g, f, c - pw * 0.4, 0, c + pw * 0.4, crown, 0.08, on * 0.3, on * 0.3, on * 0.12, on * 0.12);
      continue;
    }
    for (const sg of [-1, 1]) {
      const x = c + sg * q;
      g.surf({ mat: 'plaster', color: h.trim, glow: on * 0.2 });
      side(g, f, x - w, 0, crown, 0, 0.16, -1); side(g, f, x + w, 0, crown, 0, 0.16, 1);
      lit(g, f, x - w, 0, x + w, lampH, 0.16, on * 0.3, on * 0.3, on * 0.6, on * 0.6);
      lit(g, f, x - w, lampH, x + w, crown, 0.16, on * 0.6, on * 0.6, on * 0.12, on * 0.12);
      g.glow(on * 0.2);
      bx(g, f, x - w - 0.07, hs - 0.25, x + w + 0.07, hs - 0.05, 0, 0.24, TOPCAP | UNDER);
      bx(g, f, x - w - 0.06, 0, x + w + 0.06, 0.6, 0, 0.23, TOPCAP);
    }
    g.surf({ mat: 'plaster', color: h.trim, glow: on * 0.08 }); bx(g, f, c - 0.25, H + 0.2, c + 0.25, H + 0.75, -0.4, 0.1, TOPCAP | BACK);
    if (i === 0 || i === n) continue;
    g.surf('metal', '#2e2a26'); bx(g, f, c - 0.16, lampH + 0.45, c + 0.16, lampH + 0.55, 0.05, 0.45, TOPCAP | UNDER);
    if (on) g.light(WARM, 3.2); else g.surf('glass', '#6a6458');
    bx(g, f, c - 0.11, lampH - 0.05, c + 0.11, lampH + 0.45, 0.15, 0.4, UNDER);
  }
  if (!lod) { g.surf({ mat: 'stone', color: '#a8a296', glow: on * 0.08 }); band(g, f, s0, s1, 0.12, 0.4, 0.3); }
}

function litSpandrel(g: Sink, f: Frame, l: number, r: number, hs: number, top: number, n: number, k: (s: number, y: number) => number) {
  const P: Vec2 = [0, 0];
  for (let half = 0; half < 2; half++) {
    const cs = half ? r : l, base = gv(g, f, cs, top, 0, k(cs, top));
    for (let j = 0; j <= n / 2; j++) { archPt('round', l, r, hs, top, half * (n / 2) + j, n, P); gv(g, f, P[0], P[1], 0, k(P[0], P[1])); }
    for (let j = 0; j < n / 2; j++) g.tri(base, base + 1 + j, base + 2 + j);
  }
}
function intrados(g: Sink, f: Frame, l: number, r: number, hs: number, top: number, n: number, T: number) {
  const P: Vec2 = [0, 0], m = (l + r) / 2; let i = -1;
  for (let k = 0; k <= n; k++) {
    archPt('round', l, r, hs, top, k, n, P);
    const dx = m - P[0], dy = hs - P[1], L = Math.hypot(dx, dy) || 1, a = at(f, P[0], P[1], 0), c = at(f, P[0], P[1], -T);
    const q = g.vtx(a[0], a[1], a[2], (dx / L) * f.tx, dy / L, (dx / L) * f.tz, k, 0, 0.85);
    g.vtx(c[0], c[1], c[2], (dx / L) * f.tx, dy / L, (dx / L) * f.tz, k, T, 0.55);
    if (i >= 0) { g.tri(i, i + 1, q + 1); g.tri(i, q + 1, q); }
    i = q;
  }
}

/** Modelled dining bay behind an arch: floor, ceiling, cheeks, a lit backdrop, tables and pendants. */
function interior(h: Hall, f: Frame, l: number, r: number, top: number, T: number, i: number) {
  const { g, on } = h, R = h.r, w = r - l, m = (l + r) / 2, D = -T - (l < 4 || r > f.len - 4 ? Math.min(h.deep, 2.6) : h.deep), kind = (i * 5 + R.int(0, 3)) % 4;
  const lvl = [0.34, 0.24, 0.14, 0.26][kind] * on, ceil = top + 0.2, a = l - 0.3, z = r + 0.3;
  const tone = ['#c8a888', '#b8a898', '#a88c74', '#b4b0a4'][kind];
  g.surf({ mat: 'timber', color: '#6e5440', glow: lvl * 0.5, ao: 0.5 }); hz(g, f, a, z, 0.1, D, -0.05, true, 0.6, 0.9);
  g.surf({ mat: 'plaster', color: '#b8a088', glow: lvl * 0.8, ao: 0.4 }); hz(g, f, a, z, ceil, D, -T, false, 0.7, 0.8);
  g.surf({ mat: 'plaster', color: tone, glow: lvl * 0.7, ao: 0.45 });
  side(g, f, a, 0.1, ceil, D, -T, 1, 0.5, 0.8); side(g, f, z, 0.1, ceil, D, -T, -1, 0.5, 0.8);
  g.rect(f, a, top, z, ceil, D);
  g.pane(f, h.rooms[kind], a, 0.1, z, top, D, { seed: R.int(1, 250) });
  // inner face of the arcade so oblique views stay closed
  g.surf({ mat: 'plaster', color: tone, glow: lvl * 0.4, ao: 0.4 });
  g.quad(at(f, l, 0, -T), at(f, a, 0, -T), at(f, a, ceil, -T), at(f, l, ceil, -T));
  g.quad(at(f, z, 0, -T), at(f, r, 0, -T), at(f, r, ceil, -T), at(f, z, ceil, -T));
  g.quad(at(f, r, top, -T), at(f, l, top, -T), at(f, l, ceil, -T), at(f, r, ceil, -T));
  // furniture
  const tables = w > 4.5 ? 2 : 1;
  for (let t = 0; t < tables; t++) {
    const x = l + (w * (t + 0.5)) / tables + R.range(-0.3, 0.3), d = -T - R.range(1.1, Math.min(2.4, -D - T - 0.7));
    g.surf({ mat: 'fabric', color: kind === 2 ? '#8a6a50' : '#d0c8b8', glow: lvl * 0.8, ao: 0.6 });
    bx(g, f, x - 0.6, kind === 2 ? 0.75 : 0.1, x + 0.6, 0.85, d - 0.5, d + 0.5, TOPCAP);
    g.surf({ mat: 'timber', color: '#4a3428', glow: lvl * 0.3, ao: 0.6 });
    for (const sg of [-1, 1]) bx(g, f, x + sg * 0.95 - 0.2, 0.1, x + sg * 0.95 + 0.2, 1.0, d - 0.22, d + 0.22, TOPCAP);
    if (on) { g.light(kind === 3 ? '#ffd8a8' : WARM, 2.4); bx(g, f, x - 0.22, ceil - 1.5, x + 0.22, ceil - 1.25, d - 0.22, d + 0.22, UNDER); }
  }
  if (kind === 1 || kind === 3) { // curtains drawn to the sides
    g.surf({ mat: 'fabric', color: kind === 1 ? '#b8a48c' : '#7a3a30', glow: lvl * 0.6, ao: 0.6 });
    const cw = w * R.range(0.1, 0.22);
    g.rect(f, l, 0.1, l + cw, top, -T - 0.15); g.rect(f, r - cw, 0.1, r, top, -T - 0.15);
  }
  // slim glazing bars
  g.surf('metal', '#3a322c');
  const bars = w > 4.5 ? 3 : 1;
  for (let k = 1; k <= bars; k++) { const x = l + (w * k) / (bars + 1), y = top - (w / 2) * (1 - Math.sqrt(Math.max(0, 1 - ((x - m) / (w / 2)) ** 2))); g.rect(f, x - 0.04, 0.1, x + 0.04, y, -T + 0.1); }
  g.rect(f, l, 0.1, r, 0.3, -T + 0.1);
  g.rect(f, l, Math.min(2.7, top * 0.62), r, Math.min(2.7, top * 0.62) + 0.08, -T + 0.1);
}

/** Solid end bay with blind panels. */
function endBay(h: Hall, f: Frame, s0: number, s1: number, sk: number) {
  const { g, lod, H, on } = h, w = s1 - s0, m = (s0 + s1) / 2;
  g.surf('plaster', h.wall);
  g.rect(f, s0, sk, s1, 0);
  lit(g, f, s0, 0, m, H, 0, on * 0.3, on * 0.08, on * 0.05, on * 0.1);
  lit(g, f, m, 0, s1, H, 0, on * 0.08, on * 0.2, on * 0.08, on * 0.05);
  if (lod) return;
  const n = Math.max(1, Math.round(w / 3.6));
  for (let i = 0; i < n; i++) {
    const c = s0 + (w * (i + 0.5)) / n;
    g.surf({ mat: 'plaster', color: h.trim, glow: on * 0.14 }); bx(g, f, c - 0.85, 1.1, c + 0.85, H - 1.2, 0, 0.08, TOPCAP);
    g.surf({ mat: 'plaster', color: shadeHex(h.wall, 0.86), glow: on * 0.08 }); g.rect(f, c - 0.65, 1.3, c + 0.65, H - 1.4, 0.1);
  }
  g.surf('stone', '#a8a296'); band(g, f, s0, s1, 0.6, 0.8, 0.12);
}

function clerestory(h: Hall, f: Frame, cl: number) {
  const { g, lod, on } = h;
  if (on) g.light('#ffb860', lod === 2 ? 0.9 : 0.8); else g.surf('glass', '#3a3c3e');
  g.rect(f, 0, 0, f.len, cl);
  if (lod === 2) return;
  g.surf({ mat: 'plaster', color: h.trim, glow: on * 0.3 });
  g.rect(f, 0, 0, f.len, cl * 0.35, 0.04);
  const n = Math.round(f.len / (lod ? 7.2 : 2.4));
  for (let i = 0; i <= n; i++) { const s = clamp((i * f.len) / n, 0.2, f.len - 0.2), w = i % 3 ? 0.08 : 0.3; g.rect(f, s - w, 0, s + w, cl, 0.05); }
}

/** White gable wall with a segmental fanlight. */
function gable(h: Hall, f: Frame, cl: number, rh: number) {
  const { g, lod, on } = h, L = f.len, m = L / 2, top = cl + rh + 0.25, d = 0.15;
  g.surf({ mat: 'plaster', color: h.trim, glow: on * 0.2 });
  const pts: Vec2[] = [[-0.8, 0], [L + 0.8, 0], [L + 0.8, cl + 0.3], [L, cl + 0.3], [m, top], [0, cl + 0.3], [-0.8, cl + 0.3]];
  if (lod === 2) { g.rect(f, 0, 0, L, cl); t3(g, f, 0, cl, L, cl, m, top, 0); return; }
  if (lod) g.shape(f, pts, d); else g.extrude(f, pts, -0.3, d);
  const fw = L * 0.27, fh = Math.min(rh * 0.42, 2.2), y = cl * 0.55, n = lod ? 6 : 12;
  if (on) g.light('#ffb860', 0.7); else g.surf('glass', '#30343a');
  fan(g, f, 'round', m - fw, m + fw, y, y + fh, n, d + 0.04);
  g.surf({ mat: 'plaster', color: h.trim, glow: on * 0.25 });
  if (lod) { for (const k of [-0.5, 0, 0.5]) g.rect(f, m + k * fw - 0.1, y, m + k * fw + 0.1, y + fh * (1 - k * k), d + 0.08); return; }
  ring(g, f, 'round', m - fw, m + fw, y, y + fh, 0.3, n, d + 0.08);
  for (let k = 1; k < 8; k++) {
    const t = (k / 8) * Math.PI, x = m - fw * Math.cos(t), yy = y + fh * Math.sin(t), x0 = m - fw * 0.35 * Math.cos(t);
    g.shape(f, [[x0 - 0.07, y], [x0 + 0.07, y], [x + 0.07, yy], [x - 0.07, yy]], d + 0.07);
  }
  band(g, f, m - fw - 0.4, m + fw + 0.4, y, 0.25, d + 0.2, d);
  for (const sg of [-1, 1]) {
    const a = sg < 0 ? -0.1 : L + 0.1;
    g.extrude(f, [[a, cl + 0.05], [m, top - 0.25], [m, top + 0.12], [a, cl + 0.42]], d - 0.1, d + 0.22);
    g.surf({ mat: 'plaster', color: shadeHex(h.trim, 0.8), glow: on * 0.1 }); disc(g, f, m + sg * (fw + 1.1), y + fh * 0.75, 0.3, 8, d + 0.04);
    g.surf({ mat: 'plaster', color: h.trim, glow: on * 0.25 });
  }
}
