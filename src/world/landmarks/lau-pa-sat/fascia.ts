// Stall fronts in several shapes, built in a frame whose front faces +z.
import type { Surface, Vec2 } from '../_kit/kit';
import { N_BLADES, N_SIGNS, bladeUV, menuFor, menuUV, ownMenuUV, ownStripUV, signUV, type UV } from './atlas';
import type { Front } from './fronts';
import type { Geo, P3 } from './geo';
import { heroSkin } from './hero';
import type { Look } from './look';
import { awning, lightbox, nameBoard, type Rand } from './stalls';

/** Convex outline in the z plane, extruded from z0 to z1. */
function slab(g: Geo, m: Surface, pts: readonly Vec2[], z0: number, z1: number) {
  const cx = pts.reduce((t, p) => t + p[0], 0) / pts.length, cy = pts.reduce((t, p) => t + p[1], 0) / pts.length;
  g.opoly(m, pts.map(([x, y]): P3 => [x, y, z1]), [0, 0, 1]);
  g.opoly(m, pts.map(([x, y]): P3 => [x, y, z0]), [0, 0, -1]);
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length];
    g.opoly(m, [[p[0], p[1], z0], [q[0], q[1], z0], [q[0], q[1], z1], [p[0], p[1], z1]], [(p[0] + q[0]) / 2 - cx, (p[1] + q[1]) / 2 - cy, 0]);
  });
}
const oval = (x: number, y: number, rx: number, ry: number, n = 16, from = 0, to = Math.PI * 2): Vec2[] =>
  Array.from({ length: to - from > 6 ? n : n + 1 }, (_, i): Vec2 => { const a = from + ((to - from) * i) / n; return [x + Math.cos(a) * rx, y + Math.sin(a) * ry]; });
const clipped = (x: number, y: number, w: number, h: number, c: number): Vec2[] =>
  [[x - w + c, y - h], [x + w - c, y - h], [x + w, y - h + c], [x + w, y + h - c], [x + w - c, y + h], [x - w + c, y + h], [x - w, y + h - c], [x - w, y - h + c]];

/** Name board on a shaped backing that stands off the front. */
function plaque(g: Geo, L: Look, x: number, y: number, hw: number, z: number, back: number, si: number, glow: number, m: Surface, round: boolean) {
  const hh = hw / 4;
  g.set(1.1);
  slab(g, m, round ? oval(x, y, hw * 1.3, hh * 1.75) : clipped(x, y, hw + 0.14, hh + 0.12, 0.18), back, z);
  g.set(glow); g.rectZ(L.sign, x - hw, x + hw, y - hh, y + hh, z + 0.01, signUV(si));
  g.set(1);
}
/** Round lit medallion. */
function medal(g: Geo, L: Look, x: number, y: number, r: number, z: number, id: number, glow: number) {
  g.set(1); slab(g, L.black, oval(x, y, r + 0.05, r + 0.05, 14), z - 0.12, z);
  g.set(glow); g.disc(L.sign, x, y, z + 0.01, r, 14, bladeUV(id % N_BLADES));
  g.set(1);
}
/** Lit board between two plan points, facing outward to the right of travel. */
function wing(g: Geo, L: Look, a: Vec2, b: Vec2, y0: number, y1: number, r: UV, glow: number) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  g.at((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, -Math.atan2(b[1] - a[1], b[0] - a[0]), () => lightbox(g, L, -len / 2 + 0.08, len / 2 - 0.08, y0, y1, 0.05, r, glow, 0.06));
  g.set(1);
}

/** Fascia and posts of one stall. `face` is the side (-1 or +1 in x) that approaching drivers see. */
export function fascia(g: Geo, L: Look, hw: number, zf: number, id: number, F: Front, R: Rand, rich: boolean, face: number) {
  const si = (id * 5) % N_SIGNS, glow = 0.8 + R() * 0.3, strip = ownStripUV(si);
  const acc = [L.accents[0], L.accents[1], L.accents[3], L.accents[4], L.kioskGreen][(id * 3) % 5], y0 = F.open, y1 = F.top, z = zf + F.out, zb = zf - 0.5;
  const flip = id % 2 ? -1 : 1, serve = flip; // the serving end lies toward +x when unflipped
  const skinK = [0.9, 0.65, 1.2][Math.floor(id / 3) % 3];
  const sh = Math.min(0.6, (hw * 2) / 6.5);
  const posts = (m: Surface, w: number, d: number) => { g.set(1); for (const s of [-1, 1]) g.soft(m, s * hw - w, 0, zf - 0.12, s * hw + w, y0 + 0.05, zf + d, 'y', 0.25); };
  g.set(1);
  switch (F.kind) {
    case 'mansard': { // the hall's standard front: menu strip under a hipped mansard
      posts(L.grey, 0.06, 0.12);
      const my = y0 + sh + 0.1, lean = 0.5, hip = 0.5;
      g.box(L.grey, -hw, y0 - 0.05, zb, hw, my, z + 0.05, 'z');
      g.box(L.grey, -hw, my - 0.04, z, hw, my + 0.05, z + 0.12, 'z');
      lightbox(g, L, -hw + 0.12, hw - 0.12, y0 + 0.05, y0 + sh, z + 0.11, strip, glow, 0.06);
      const A: P3 = [-hw, my, z + 0.06], B: P3 = [hw, my, z + 0.06], C: P3 = [hw - hip, y1, z + 0.06 - lean], D: P3 = [-hw + hip, y1, z + 0.06 - lean];
      heroSkin(g, L, 'c-mansard', A, B, C, D, skinK, id);
      g.set(1.1);
      g.opoly(L.grey, [D, C, [hw - hip, y1, zb], [-hw + hip, y1, zb]], [0, 1, 0]);
      g.opoly(L.grey, [B, [hw, my, zb], [hw - hip, y1, zb], C], [1, 0.3, 0]);
      g.opoly(L.grey, [A, [-hw, my, zb], [-hw + hip, y1, zb], D], [-1, 0.3, 0]);
      // pale trim frames a trapezoid panel on the slope
      const on = (x: number, t: number): P3 => [x, my + (y1 - my) * t, z + 0.1 - lean * t];
      const fr = [on(-hw + 0.1, 0.03), on(hw - 0.1, 0.03), on(hw - hip - 0.35, 0.95), on(-hw + hip + 0.35, 0.95)];
      fr.forEach((p, i) => g.beam(L.grey, p, fr[(i + 1) % 4], 0.1));
      const bw = Math.min(hw - 0.5, 1.05 + R() * 0.25), cx = (R() - 0.5) * (hw - bw - 0.5);
      plaque(g, L, cx, my + 0.62, bw, z + 0.2, z - 0.3, si, glow, id % 2 ? acc : L.black, id % 3 === 0);
      break;
    }
    case 'bay': { // deep fascia with angled cheeks that turn a menu toward the driver
      posts(L.walnut, 0.09, 0.1);
      const ch = 0.65, a: Vec2 = [-hw, zf], b: Vec2 = [-hw + ch, z], c: Vec2 = [hw - ch, z], d: Vec2 = [hw, zf];
      const ring: Vec2[] = [[-hw, zb], a, b, c, d, [hw, zb]];
      g.set(1.1);
      g.opoly(L.stallRoof, ring.map(([x, q]): P3 => [x, y1, q]), [0, 1, 0]);
      g.opoly(L.walnut, ring.map(([x, q]): P3 => [x, y0, q]), [0, -1, 0]);
      for (let i = 0; i < 5; i++) {
        const p = ring[i], q = ring[i + 1];
        heroSkin(g, L, 'slats', [p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]], 1.6, id + i);
        g.set(1.1); g.beam(L.walnut, [p[0], y1, p[1]], [q[0], y1, q[1]], 0.1, 0.12); g.beam(L.walnut, [p[0], y0, p[1]], [q[0], y0, q[1]], 0.1, 0.1);
      }
      const mh = Math.min(0.95, (hw - ch) * 0.9);
      lightbox(g, L, -hw + ch + 0.1, hw - ch - 0.1, y0 + 0.12, y0 + 0.12 + mh, z + 0.06, ownMenuUV(si), glow, 0.06);
      wing(g, L, a, b, y0 + 0.12, y0 + 0.12 + mh, ownMenuUV(si, 0), glow);
      wing(g, L, c, d, y0 + 0.12, y0 + 0.12 + mh, ownMenuUV(si, 1), glow);
      const bw = Math.min(hw - 0.3, 1.3);
      g.set(1); for (const s of [-0.6, 0.6]) g.blk(L.black, s * bw, y1, z - 0.3, 0.05, 0.3, 0.05, 'yY');
      g.box(L.black, -bw - 0.04, y1 + 0.16, z - 0.36, bw + 0.04, y1 + 0.24 + bw / 2, z - 0.24, '');
      g.set(glow); g.rectZ(L.sign, -bw, bw, y1 + 0.2, y1 + 0.2 + bw / 2, z - 0.23, signUV(si));
      g.set(0.8); g.box(L.strip, -hw + ch, y0 - 0.03, z - 0.2, hw - ch, y0, z - 0.15, 'Y');
      break;
    }
    case 'soffit': { // a deep, rounded bulkhead with a sign hung beneath it
      posts(L.steel, 0.05, 0.05);
      const prof: Vec2[] = [[zb, y0], [z - 0.25, y0], [z - 0.1, y0 + 0.04], [z - 0.02, y0 + 0.14], [z, y0 + 0.28], [z, y1], [zb, y1]];
      g.set(1.1);
      for (let i = 0; i < prof.length - 1; i++) {
        const p = prof[i], q = prof[i + 1];
        g.opoly(i === 0 ? L.grey : L.dark, [[-hw, p[1], p[0]], [hw, p[1], p[0]], [hw, q[1], q[0]], [-hw, q[1], q[0]]], [0, -(q[0] - p[0]), q[1] - p[1]]);
      }
      for (const s of [-1, 1]) g.opoly(L.dark, prof.map(([q, y]): P3 => [s * hw, y, q]), [s, 0, 0]);
      heroSkin(g, L, 'c-mansard', [-hw, y0 + 0.28, z + 0.01], [hw, y0 + 0.28, z + 0.01], [hw, y1, z + 0.01], [-hw, y1, z + 0.01], skinK, id);
      const bw = Math.min(hw - 0.35, 1.35), cx = -serve * (hw - bw - 0.25), by = y0 - 0.12 - bw / 2;
      g.at(cx, z - 0.35, face * 0.25, () => {
        g.set(1); g.box(L.black, -bw - 0.04, by - 0.04, -0.06, bw + 0.04, by + bw / 2 + 0.04, 0.06, '');
        for (const s of [-0.7, 0.7]) g.blk(L.steel, s * bw, by + bw / 2, 0, 0.02, 0.2, 0.02, 'yY');
        g.set(glow); g.rectZ(L.sign, -bw, bw, by, by + bw / 2, 0.07, signUV(si));
      });
      // pendant over the serving end
      const lx = serve * (hw - 0.45);
      g.set(1); g.blk(L.black, lx, y0 - 0.35, z - 0.4, 0.015, 0.35, 0.015, 'yY');
      g.lathe(L.black, [[0.16, 0], [0.05, 0.12]], lx, y0 - 0.47, z - 0.4, 10);
      g.set(0.5); g.lathe(L.bulb, [[0, -0.06], [0.06, 0.02]], lx, y0 - 0.46, z - 0.4, 8);
      break;
    }
    case 'pylon': { // a tall pier at one end beside a low fascia
      const px0 = serve > 0 ? hw - F.cut : -hw, px1 = px0 + F.cut, x0 = serve > 0 ? -hw : px1, x1 = serve > 0 ? px0 : hw, cx = (x0 + x1) / 2, pz = zf + 0.35, pt = 4.45;
      g.set(1);
      const o = -serve * hw; g.soft(L.grey, o - 0.06, 0, zf - 0.12, o + 0.06, y0 + 0.05, zf + 0.1, 'y', 0.25);
      g.box(L.walnut, px0, 0, zb, px1, pt, pz, 'y');
      heroSkin(g, L, 'c-mansard', [px0, 1.1, pz + 0.01], [px1, 1.1, pz + 0.01], [px1, pt, pz + 0.01], [px0, pt, pz + 0.01], skinK, id);
      heroSkin(g, L, 'c-mansard', [px1 + 0.01, 0.1, pz], [px1 + 0.01, 0.1, zb], [px1 + 0.01, pt, zb], [px1 + 0.01, pt, pz], skinK, id);
      heroSkin(g, L, 'c-mansard', [px0 - 0.01, 0.1, zb], [px0 - 0.01, 0.1, pz], [px0 - 0.01, pt, pz], [px0 - 0.01, pt, zb], skinK, id);
      heroSkin(g, L, 'c-metal', [px0, 0.1, pz + 0.01], [px1, 0.1, pz + 0.01], [px1, 1.1, pz + 0.01], [px0, 1.1, pz + 0.01], 0.8, id);
      lightbox(g, L, px0 + 0.08, px1 - 0.08, 1.25, 1.89, pz + 0.06, ownMenuUV(si, 0), glow, 0.06);
      lightbox(g, L, px0 + 0.08, px1 - 0.08, 2.0, 2.64, pz + 0.06, ownMenuUV(si, 1), glow, 0.06);
      medal(g, L, (px0 + px1) / 2, pt - 0.5, 0.32, pz + 0.12, id, glow);
      // the pier's outer cheek faces along the aisle
      const sx = face > 0 ? px1 : px0;
      g.at(sx, (zb + pz) / 2, (face * Math.PI) / 2, () => {
        if (face === serve) lightbox(g, L, -0.32, 0.32, 2.6, 3.24, 0.06, ownMenuUV(si, 1), glow, 0.06);
        medal(g, L, 0, pt - 0.5, 0.32, 0.12, id, glow);
      });
      g.set(1); g.box(L.grey, x0, y0 - 0.05, zb, x1, y1, z, 'z');
      heroSkin(g, L, 'c-chevron', [x0, y0, z + 0.01], [x1, y0, z + 0.01], [x1, y1, z + 0.01], [x0, y1, z + 0.01], 0.8, id);
      const mh = 0.62;
      lightbox(g, L, x0 + 0.12, x1 - 0.12, y0 + 0.08, y0 + 0.08 + mh, z + 0.1, strip, glow, 0.1);
      plaque(g, L, cx, y1 + 0.05, Math.min((x1 - x0) / 2 - 0.25, 1.2), z + 0.25, z - 0.1, si, glow, acc, false);
      break;
    }
    case 'marquee': { // bulb-framed menu under an arched crown
      posts(L.black, 0.07, 0.15);
      const mh = y1 - y0 - 0.2, rx = hw - 0.25;
      g.box(L.black, -hw, y0 - 0.05, zb, hw, y1, z, 'z');
      const nb = Math.max(1, Math.round((hw * 2) / (mh * 2.2))), w = (hw * 2 - 0.3) / nb;
      for (let i = 0; i < nb; i++) lightbox(g, L, -hw + 0.18 + i * w, -hw + 0.12 + (i + 1) * w, y0 + 0.1, y0 + 0.1 + mh, z + 0.08, i % 2 ? menuUV(menuFor(si, id + i)) : ownMenuUV(si), glow, 0.08);
      g.set(1.1); slab(g, acc, oval(0, y1, rx, 1.0, 12, 0, Math.PI), z - 0.2, z);
      g.arc(L.black, 0, y1, z, rx - 0.08, rx, 0.06, 12, 1.0 / rx, 0, Math.PI);
      nameBoard(g, L, -rx * 0.75, rx * 0.75, y1 + 0.05, y1 + 0.65, z + 0.1, si, glow, 0.1);
      g.set(0.6);
      const bulb = (x: number, y: number, q: number) => g.rectZ(L.bulb, x - 0.03, x + 0.03, y - 0.03, y + 0.03, q);
      for (let x = -hw + 0.08; x < hw - 0.05; x += rich ? 0.22 : 0.4) for (const y of [y0 + 0.02, y1 - 0.03]) bulb(x, y, z + 0.1);
      if (rich) for (const [x, y] of oval(0, y1, rx - 0.04, 0.97, 12, 0.15, Math.PI - 0.15)) bulb(x, y, z + 0.05);
      break;
    }
    case 'canopy': { // recessed fascia behind a projecting awning, with a raised sign
      posts(L.steel, 0.05, 0.05);
      g.box(L.walnut, -hw, y0 - 0.05, zb, hw, y1, z, 'z');
      heroSkin(g, L, 'c-mosaic', [-hw, y0, z + 0.01], [hw, y0, z + 0.01], [hw, y1, z + 0.01], [-hw, y1, z + 0.01], 0.7, id);
      awning(g, L, -hw + 0.05, hw - 0.05, y0 + 0.3, z, 0.75, 0.25, id % 2 ? L.striped : L.awning);
      nameBoard(g, L, -hw + 0.2, hw - 0.2, y0 + 0.45, y1 - 0.1, z + 0.14, si, glow, 0.14);
      // a menu raised over the fascia, turned toward oncoming drivers
      g.at(face * (hw - 0.9), z - 0.1, face * 0.6, () => {
        g.set(1); g.box(L.black, -0.74, y1 + 0.1, -0.05, 0.74, y1 + 0.88, 0.05, '');
        for (const s of [-0.5, 0.5]) g.blk(L.black, s, y1 - 0.3, 0, 0.04, 0.45, 0.04, 'yY');
        g.set(glow); g.rectZ(L.sign, -0.7, 0.7, y1 + 0.14, y1 + 0.84, 0.06, ownMenuUV(si));
      });
      break;
    }
    default: { const n: never = F.kind; throw new Error(n); }
  }
  g.set();
}
