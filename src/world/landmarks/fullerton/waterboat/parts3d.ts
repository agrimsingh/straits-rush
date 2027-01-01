// Repeated architectural components.
import type { Surface } from '../../_kit/kit';
import { along3, bx, cb, cheek, even, on, reveal, shelf, skin, slab, type G, type Hole } from './geo';
import type { Path } from './layout';
import { M, pane } from './look';
import type { Lamp, Win } from './schedule';

export function window_(b: G, w: Win, o = 0) {
  const { p, s0, s1, y0, y1 } = w, W = s1 - s0, H = y1 - y0;
  const glassPane = (at: number, flat: boolean) => b.shade({ phase: w.seed, glow: w.lit }, () =>
    skin(b, pane(W, H, w.sill, w.cols, w.rows, flat), p, s0, s1, y0, y1, at, { uv: [s0, y0] }));
  if (b.lod > 0) {
    glassPane(o + 0.03, true);
    if (!w.door) slab(b, M.trim, p, s0 - 0.08, s1 + 0.08, y0 - 0.1, y0, o, o + 0.1, 'ft');
    return;
  }
  const dep = w.depth ?? 0.2, g = o - dep;
  b.shade({ ao: 0.75 }, () => reveal(b, M.trim, p, w, dep + 0.05, o, true));
  if (w.room) { skin(b, M.clear, p, s0, s1, y0, y1, g, { uv: [s0, y0] }); room(b, w, g); }
  else glassPane(g, false);

  // joinery
  const f = 0.065, fz = g + 0.06;
  slab(b, M.frame, p, s0, s1, y0, y0 + f, g, fz, 'ft');
  slab(b, M.frame, p, s0, s1, y1 - f, y1, g, fz, 'fb');
  slab(b, M.frame, p, s0, s0 + f, y0 + f, y1 - f, g, fz, 'fe');
  slab(b, M.frame, p, s1 - f, s1, y0 + f, y1 - f, g, fz, 'fe');
  for (let i = 1; i < w.cols; i++) { const s = s0 + (W * i) / w.cols; slab(b, M.frame, p, s - 0.035, s + 0.035, y0 + f, y1 - f, g, fz, 'fe'); }
  for (let j = 1; j < w.rows; j++) { const y = y0 + (H * j) / w.rows; slab(b, M.frame, p, s0 + f, s1 - f, y - 0.018, y + 0.018, g, g + 0.035, 'ftb'); }
  if (w.door) {
    slab(b, M.frame, p, s0 + f, s1 - f, y0 + f, y0 + 0.3, g, g + 0.04, 'ft');
    on(b, p, (s0 + s1) / 2, y0 + 1.05, fz, () => bx(b, M.brass, 0.06, 0.09, -0.15, 0.15, 0, 0.05));
  } else {
    // projecting sill
    slab(b, M.trim, p, s0 - 0.1, s1 + 0.1, y0 - 0.09, y0 + 0.01, o - 0.02, o + 0.1);
  }
  if (w.surround) {
    const t = 0.13;
    slab(b, M.trim, p, s0 - t, s1 + t, y1, y1 + t, o - 0.02, o + 0.06);
    slab(b, M.trim, p, s0 - t, s0, y0, y1, o - 0.02, o + 0.06, 'fe');
    slab(b, M.trim, p, s1, s1 + t, y0, y1, o - 0.02, o + 0.06, 'fe');
    slab(b, M.trim, p, s0 - t - 0.04, s1 + t + 0.04, y0 - 0.16, y0 - 0.09, o - 0.02, o + 0.07);
  }
}

/** Furnished room behind one opening. */
function room(b: G, w: Win, g: number) {
  const { p, s0, s1 } = w, fl = w.y0 - w.sill, top = Math.max(w.y1 + 0.5, fl + 3.3), a = s0 - 0.5, c = s1 + 0.5, back = g - (w.deep ?? 3.0);
  const st = even(a, c, 0.8);
  const mid0 = (s0 + s1) / 2, o0 = p.at(mid0, g), nn = p.n(mid0);
  const lost = (x: number, _y: number, z: number) => 0.75 * Math.min(1, Math.max(0, -((x - o0[0]) * nn[0] + (z - o0[1]) * nn[1]) / (g - back)));
  b.shade({ ao: 0.6, glow: 0.8, phase: lost }, () => {
    skin(b, M.inWall, p, a, c, fl, top, back, { st, inward: false });
    shelf(b, M.inFloor, p, a, c, fl, back, g, true, 0.8);
    shelf(b, M.inCeil, p, a, c, top, back, g, false, 0.8);
    cheek(b, M.inWall, p, a, fl, top, back, g, 1);
    cheek(b, M.inWall, p, c, fl, top, back, g, -1);
    // inner face of the front wall
    const k = { inward: true, step: 0.8 };
    skin(b, M.inWall, p, a, c, fl, w.y0, g - 0.06, k); skin(b, M.inWall, p, a, c, w.y1, top, g - 0.06, k);
    skin(b, M.inWall, p, a, s0, w.y0, w.y1, g - 0.06, k); skin(b, M.inWall, p, s1, c, w.y0, w.y1, g - 0.06, k);
    slab(b, M.inWood, p, a, c, fl, fl + 0.95, back, back + 0.05, 'ft');
    const mid = (s0 + s1) / 2;
    b.shade({ phase: 0.6 }, () => on(b, p, mid, fl, back, () => {
      bx(b, M.inWood, -0.7, 0.7, 1.4, 2.4, 0, 0.05, 'flrt'); bx(b, M.inArt, -0.62, 0.62, 1.48, 2.32, 0.05, 0.06, 'f');
    }));
    b.shade({ phase: 0.25 }, () => {
      if (!w.deep) on(b, p, mid, fl, g - 1.3, () => dining(b));
      else on(b, p, mid, fl, back, () => cb(b, M.inWood, 0, 0, 0.3, 1.6, 1.0, 0.5));
    });
    // curtains at the jambs
    if (w.seed > 0.5) for (const [x0, x1] of [[s0 - 0.1, s0 + 0.2], [s1 - 0.2, s1 + 0.1]]) skin(b, M.inBlind, p, x0, x1, w.y0 - 0.3, w.y1 + 0.2, (s) => g - 0.15 + 0.03 * Math.sin(s * 45), { step: 0.06 });
  });
}

export function dining(b: G, lampY = 2.3) {
  cb(b, M.inCloth, 0, 0.72, 0, 0.9, 0.05, 0.9, 'flrktb');
  cb(b, M.inWood, 0, 0, 0, 0.08, 0.72, 0.08, 'flrk');
  for (const k of [-1, 1]) {
    cb(b, M.inSeat, k * 0.72, 0.42, 0, 0.44, 0.07, 0.44, 'flrktb');
    cb(b, M.inSeat, k * 0.92, 0.45, 0, 0.06, 0.5, 0.44);
    for (const z of [-0.18, 0.18]) cb(b, M.inWood, k * 0.72, 0, z, 0.36, 0.42, 0.04, 'fk');
  }
  b.cylinder(M.pendant, 0, lampY, 0, 0.16, 0.2, 8, { rTop: 0.08, bottom: true, top: false });
  b.strut(M.inDark, [0, lampY + 0.2, 0], [0, lampY > 2.5 ? 4.3 : 3.4, 0], 0.01, 3);
}

/** Half-moon wall fitting. */
export function lamp(b: G, l: Lamp) {
  if (b.lod > 0) return;
  on(b, l.p, l.s, l.y, 0, () => {
    b.save().scale(1, 1, 0.6);
    b.lathe(M.fitting, [[0.17, -0.02], [0.2, 0], [0.19, 0.05], [0.13, 0.1], [0, 0.12]], 0, 0, 0, 8, { from: Math.PI, to: Math.PI * 2 });
    b.lathe(M.bulb, [[0, -0.07], [0.12, -0.06], [0.16, -0.02]], 0, 0, 0, 8, { from: Math.PI, to: Math.PI * 2 });
    b.restore();
  });
}

/** Ship-style tubular railing. */
export function railing(b: G, p: Path, s0: number, s1: number, y: number, o = -0.08, h = 1.05, bars = 5, m: Surface = M.rail) {
  if (b.lod === 2) return;
  if (b.lod === 1) {
    for (const t of [1, 0.55]) skin(b, m, p, s0, s1, y + h * t - 0.05, y + h * t, o, { step: 1.5 });
    for (const t of [1]) skin(b, m, p, s0, s1, y + h * t - 0.05, y + h * t, o, { step: 1.5, inward: true });
    return;
  }
  const st = even(s0, s1, 1.4);
  for (const s of st) { const [x, z] = p.at(s, o); b.strut(m, [x, y, z], [x, y + h, z], 0.025, 5); }
  for (let i = 0; i < bars; i++) {
    const t = i === 0 ? 1 : 0.12 + ((i - 1) / Math.max(1, bars - 1)) * 0.95;
    b.tube(m, along3(p, s0, s1, y + h * Math.min(1, t), o, 0.6), i === 0 ? 0.03 : 0.016, { radial: i === 0 ? 6 : 4, caps: false });
  }
}

/** Row of vent slots in the parapet. */
export function vents(b: G, p: Path, c: number, y: number, w = 1.7) {
  if (b.lod === 0) {
    skin(b, M.dark, p, c - w / 2, c + w / 2, y - 0.02, y + 0.12, 0.008);
    for (let i = 0; i < 5; i++) { const s = c - w / 2 + 0.06 + (i * (w - 0.12)) / 5; skin(b, M.vent, p, s, s + (w - 0.12) / 5 - 0.1, y, y + 0.1, 0.016); }
    slab(b, M.trim, p, c - w / 2 - 0.03, c + w / 2 + 0.03, y + 0.12, y + 0.17, 0, 0.05, 'ftbe');
  } else if (b.lod === 1) skin(b, M.dark, p, c - w / 2, c + w / 2, y, y + 0.1, 0.02);
}

/** Rainwater pipe with hopper head and brackets. */
export function downpipe(b: G, p: Path, s: number, top: number) {
  if (b.lod > 0) return;
  on(b, p, s, 0, 0, () => {
    b.cylinder(M.pipe, 0, 0, 0.14, 0.065, top - 0.4, 8, { top: false });
    bx(b, M.fitting, -0.2, 0.2, top - 0.4, top, 0.02, 0.34, 'flrtb');
    for (let y = 0.8; y < top - 0.5; y += 1.8) bx(b, M.pipe, -0.09, 0.09, y, y + 0.06, 0, 0.22, 'flrt');
  });
}

export function louvreDoor(b: G, p: Path, h: Hole, leaves = 4) {
  if (b.lod > 0) { skin(b, M.louvre, p, h.s0, h.s1, h.y0, h.y1, 0.03); return; }
  reveal(b, M.trim, p, h, 0.15);
  skin(b, M.louvre, p, h.s0, h.s1, h.y0, h.y1, -0.12);
  const w = (h.s1 - h.s0) / leaves;
  for (let i = 0; i <= leaves; i++) { const s = Math.min(h.s1 - 0.05, Math.max(h.s0 + 0.05, h.s0 + i * w)); slab(b, M.frame, p, s - 0.05, s + 0.05, h.y0, h.y1, -0.12, -0.08, 'fe'); }
  for (const y of [h.y0, (h.y0 + h.y1) / 2, h.y1 - 0.1]) slab(b, M.frame, p, h.s0, h.s1, y, y + 0.1, -0.12, -0.085, 'ftb');
}
