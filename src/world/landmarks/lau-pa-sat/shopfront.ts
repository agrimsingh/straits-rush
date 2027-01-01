// Indoor stall fronts after the hall's own: a grey frame, a lit menu strip over the opening and a shaped
// name board on the panel above it. Built in a frame whose front faces +z.
import type { Surface, Vec2 } from '../_kit/kit';
import { N_SIGNS, isDrinks, ownMenuUV, ownStripUV, paleMenu, signUV, stripFor, type UV } from './atlas';
import type { Front } from './fronts';
import type { Geo, P3 } from './geo';
import { heroSkin } from './hero';
import type { Look } from './look';
import { lightbox, type Rand } from './stalls';

/** Convex outline in the z plane, extruded from z0 to z1. */
function slab(g: Geo, m: Surface, pts: readonly Vec2[], z0: number, z1: number) {
  const cx = pts.reduce((t, p) => t + p[0], 0) / pts.length, cy = pts.reduce((t, p) => t + p[1], 0) / pts.length;
  g.opoly(m, pts.map(([x, y]): P3 => [x, y, z1]), [0, 0, 1]);
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length];
    g.opoly(m, [[p[0], p[1], z0], [q[0], q[1], z0], [q[0], q[1], z1], [p[0], p[1], z1]], [(p[0] + q[0]) / 2 - cx, (p[1] + q[1]) / 2 - cy, 0]);
  });
}
const rounded = (x: number, y: number, w: number, h: number, r: number): Vec2[] => {
  const out: Vec2[] = [];
  [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]].forEach(([sx, sy, k]) => {
    for (let i = 0; i <= 3; i++) { const a = (k + i / 3) * (Math.PI / 2); out.push([x + sx * (w - r) + Math.cos(a) * r, y + sy * (h - r) + Math.sin(a) * r]); }
  });
  return out;
};

/** Name board at its true aspect on a backing that stands off the panel. */
function board(g: Geo, L: Look, x: number, y: number, hw: number, z: number, back: number, si: number, glow: number, style: number) {
  const hh = hw / 4, rim = [L.black, L.accents[5], L.accents[5]][style % 3];
  g.set(1.1);
  if (style === 0) slab(g, rim, rounded(x, y, hw + 0.1, hh + 0.1, 0.16), back, z);
  else if (style === 1) slab(g, rim, rounded(x, y, hw + 0.16, hh + 0.1, 0.24), back, z);
  else if (style === 2) slab(g, rim, [[x - hw - 0.08, y - hh - 0.08], [x + hw + 0.08, y - hh - 0.08], [x + hw + 0.2, y], [x + hw + 0.08, y + hh + 0.08], [x - hw - 0.08, y + hh + 0.08], [x - hw - 0.2, y]], back, z);
  else g.box(rim, x - hw - 0.05, y - hh - 0.05, back, x + hw + 0.05, y + hh + 0.05, z, 'z');
  g.set(glow); g.rectZ(L.sign, x - hw, x + hw, y - hh, y + hh, z + 0.01, signUV(si));
  g.set(1);
}

/** A menu strip kept near its 8:1 aspect and centred in the opening. */
function strip(g: Geo, L: Look, hw: number, y: number, h: number, z: number, r: UV, glow: number) {
  const w = Math.min(hw - 0.14, h * 4.6);
  lightbox(g, L, -w, w, y, y + h, z, r, glow, 0.08);
  g.set(1);
}

/** Further half menus come from pale boards of other stalls, the same kind first, so no board repeats on one front. */
function spareMenu(si: number, i: number) {
  if (isDrinks(si)) return si;
  const kin = Array.from({ length: N_SIGNS }, (_, k) => (si + k + 1) % N_SIGNS).filter((k) => !isDrinks(k) && paleMenu(k));
  const near = [...kin.filter((k) => stripFor(k) === stripFor(si)), ...kin.filter((k) => stripFor(k) !== stripFor(si))];
  return near[i >> 1];
}

export function shopfront(g: Geo, L: Look, hw: number, zf: number, id: number, F: Front, R: Rand) {
  const si = (id * 5) % N_SIGNS, glow = 0.9 + R() * 0.15, y0 = F.open, y1 = F.top, z = zf + F.out, zb = zf - 0.5;
  const infill = [L.accents[0], L.mansard[0], L.dark, L.mansard[2], L.kioskGreen, L.accents[1]][(id * 5 + Math.floor(id / 4)) % 6];
  const style = (id * 3) % 4, sh = Math.min(0.52, (hw * 2 - 0.3) / 6.4);
  const frame = L.mansard[1];
  g.set(1.1);
  for (const s of [-1, 1]) g.box(frame, s * hw - 0.06, 0, zf - 0.12, s * hw + 0.06, y0, zf + 0.1, 'yY');

  if (F.kind === 'mansard' || F.kind === 'bay') {
    const my = y0 + sh + 0.12, lean = F.kind === 'bay' ? 0.3 : 0.5, hip = F.kind === 'bay' ? 0.25 : 0.5;
    g.box(frame, -hw, y0 - 0.04, zb, hw, my, z + 0.04, 'z');
    strip(g, L, hw, y0 + 0.06, sh, z + 0.1, ownStripUV(si), glow);
    const A: P3 = [-hw, my, z + 0.04], B: P3 = [hw, my, z + 0.04], C: P3 = [hw - hip, y1, z + 0.04 - lean], D: P3 = [-hw + hip, y1, z + 0.04 - lean];
    g.set(1.15);
    g.opoly(frame, [A, B, C, D], [0, 0.4, 1]);
    g.opoly(frame, [D, C, [hw - hip, y1, zb], [-hw + hip, y1, zb]], [0, 1, 0]);
    g.opoly(frame, [B, [hw, my, zb], [hw - hip, y1, zb], C], [1, 0.3, 0]);
    g.opoly(frame, [A, [-hw, my, zb], [-hw + hip, y1, zb], D], [-1, 0.3, 0]);
    // inset trapezoid panel
    const on = (x: number, t: number): P3 => [x, my + (y1 - my) * t, z + 0.06 - lean * t];
    const lo = hw - 0.16 - hip * 0.08, hi = hw - hip - 0.3;
    const P: [P3, P3, P3, P3] = [on(-lo, 0.08), on(lo, 0.08), on(hi, 0.92), on(-hi, 0.92)];
    if (id % 3 === 0) heroSkin(g, L, 'c-mansard', ...P, 0.9, id);
    else { g.set(1.3); g.opoly(infill, P, [0, 0.4, 1]); }
    const bw = Math.min(hw - 0.55, 0.95 + R() * 0.25), cx = (R() - 0.5) * Math.max(0, hw - bw - 0.6);
    board(g, L, cx, my + (y1 - my) * 0.52, bw, z + 0.16, z - lean, si, glow, style);
    return;
  }
  if (F.kind === 'pylon') {
    // a flat framed fascia: one tall menu beside the name board
    g.box(frame, -hw, y0 - 0.04, zb, hw, y1, z, 'z');
    const P: [P3, P3, P3, P3] = [[-hw + 0.12, y0 + 0.06, z + 0.01], [hw - 0.12, y0 + 0.06, z + 0.01], [hw - 0.12, y1 - 0.1, z + 0.01], [-hw + 0.12, y1 - 0.1, z + 0.01]];
    heroSkin(g, L, id % 2 ? 'slats' : 'c-mansard', ...P, id % 2 ? 1.4 : 0.8, id);
    const mh = Math.min(0.85, (hw * 2 - 0.4) / 2.6), s = id % 2 ? -1 : 1, mx = s * (hw - 0.2 - mh);
    lightbox(g, L, mx - mh, mx + mh, y0 + 0.14, y0 + 0.14 + mh, z + 0.1, ownMenuUV(si), glow, 0.1);
    const bw = Math.min(hw - 0.5, 1.1);
    board(g, L, -s * (hw - bw - 0.4), y1 - bw / 4 - 0.2, bw, z + 0.24, z, si, glow, style);
    // a half menu fills the gap beside the tall one
    const gap = hw * 2 - 0.4 - mh * 2 - 0.12;
    const nq = gap > 0.45 ? Math.max(1, Math.round(gap / mh)) : 0, q = Math.min(gap / Math.max(nq, 1) - 0.06, mh) / 2;
    for (let i = 0; i < nq; i++) { const qx = mx - s * (mh + 0.12 + (gap * (i + 0.5)) / nq); lightbox(g, L, qx - q, qx + q, y0 + 0.14, y0 + 0.14 + 2 * q, z + 0.1, ownMenuUV(spareMenu(si, i), i), glow, 0.1); }
    g.set();
    return;
  }
  // soffit: a deeper, flat-topped bulkhead with the strip on its face and the board above
  g.box(L.dark, -hw, y0 - 0.04, zb, hw, y1, z, 'z');
  g.set(1.2); g.box(frame, -hw, y1 - 0.1, z, hw, y1, z + 0.05, 'z');
  heroSkin(g, L, id % 2 ? 'slats' : 'c-chevron', [-hw + 0.1, y0 + sh + 0.18, z + 0.01], [hw - 0.1, y0 + sh + 0.18, z + 0.01], [hw - 0.1, y1 - 0.12, z + 0.01], [-hw + 0.1, y1 - 0.12, z + 0.01], id % 2 ? 1.4 : 0.75, id);
  strip(g, L, hw, y0 + 0.06, sh, z + 0.08, ownStripUV(si), glow);
  const room = y1 - 0.1 - (y0 + sh + 0.12), bw = Math.min(hw - 0.5, 1.15, (room - 0.25) * 2);
  board(g, L, 0, y0 + sh + 0.12 + room / 2, bw, z + 0.14, z, si, glow, style);
  g.set(0.6); g.box(L.strip, -hw + 0.2, y0 - 0.07, z - 0.15, hw - 0.2, y0 - 0.04, z - 0.1, 'Y');
  g.set();
}
