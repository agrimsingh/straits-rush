/**
 * Small station fixtures with softened edges: CCTV, speakers, vents, bins, extinguishers and everyday clutter.
 * Shapes follow fittings seen in Singapore MRT stations, chiefly Bayfront.
 * Wall-mounted items take a point on the wall and the direction they face (0 faces +z). Ceiling items hang from y.
 */
import { fill, rrect, text, type Atlas, type UV } from './atlas';
import { bevelBox } from './bevel';
import { M, lit, paper, type Build } from './build';
import { subSolid } from './furnish';
import { P, type MeshBuf, type Surf, type V3 } from './mesh';

const PI = Math.PI;
/** Finishes used by these fixtures. */
export const FX = {
  steel: { c: 0xa9acae, p: P.brushed, r: 0.48, m: 0.7 },
  white: { c: 0xc4c3be, r: 0.5 },
  grey: { c: 0x8e908f, r: 0.5, m: 0.2 },
  dark: { c: 0x2e3033, r: 0.55, m: 0.3 },
  red: { c: 0x9e2a22, r: 0.45 },
  yellow: { c: 0xcfa21e, r: 0.5 },
} satisfies Record<string, Surf>;

/** Stable pseudo-random value in 0..1 for a position. */
export function jitter(x: number, z: number, k = 0) {
  const v = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453;
  return v - Math.floor(v);
}

/** Column with chamfered corners, skirting, collision and occlusion. Drop-in for `B.column`. */
export function bevelColumn(B: Build, x: number, y: number, z: number, w: number, d: number, h: number, f: Surf = M.granite) {
  bevelBox(B.o, f, x - w / 2, y + 0.15, z - d / 2, x + w / 2, y + h, z + d / 2, 0.035, 'yY');
  const t = B.o.tess; B.o.tess = 0;
  bevelBox(B.o, M.skirt, x - w / 2 - 0.01, y, z - d / 2 - 0.01, x + w / 2 + 0.01, y + 0.15, z + d / 2 + 0.01, 0.04, 'yY');
  B.o.tess = t;
  B.walk.solid(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2); B.bakes.block(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2);
}

export type Plate = 'ext' | 'aed' | 'help' | 'wet' | 'rules' | 'staff' | 'recycle' | 'waste' | 'evac' | 'cctv' | 'sheet' | 'exit';
/** Small printed notices and labels, aspect 3:4. */
export function plate(A: Atlas, kind: Plate): UV {
  return A.add('fx' + kind, 96, 128, (g, w, h) => {
    const c = (s: string, y: number, px: number, col = '#fff') => text(g, s, w / 2, y, px, col, { a: 'center', max: w - 10 });
    const lines = (y: number, n: number, col = '#8c8c8c') => { for (let i = 0; i < n; i++) fill(g, col, 10, y + i * 8, w - 20 - ((i * 5) % 4) * 9, 3); };
    const ring = (x: number, y: number, r: number, col: string, lw = 4) => { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); };
    switch (kind) {
      case 'ext': fill(g, '#b02a22', 0, 0, w, h); rrect(g, '#fff', 30, 40, 30, 66, 10); fill(g, '#fff', 38, 24, 14, 18); fill(g, '#fff', 38, 20, 32, 7); g.strokeStyle = '#fff'; g.lineWidth = 5; g.beginPath(); g.moveTo(38, 30); g.quadraticCurveTo(14, 30, 16, 80); g.stroke(); break;
      case 'aed': fill(g, '#23784a', 0, 0, w, h); c('AED', 30, 30); g.fillStyle = '#fff'; g.beginPath(); g.arc(38, 70, 13, 0, 7); g.arc(58, 70, 13, 0, 7); g.fill(); g.beginPath(); g.moveTo(26, 76); g.lineTo(70, 76); g.lineTo(48, 102); g.fill(); break;
      case 'help': fill(g, '#24508a', 0, 0, w, h); c('HELP', 28, 22); c('POINT', 52, 18); ring(48, 92, 18, '#fff', 5); break;
      case 'wet': fill(g, '#dcb020', 0, 0, w, h); c('CAUTION', 18, 16, '#111'); g.strokeStyle = '#111'; g.lineWidth = 5; g.beginPath(); g.moveTo(48, 34); g.lineTo(78, 84); g.lineTo(18, 84); g.closePath(); g.stroke(); c('!', 68, 30, '#111'); c('WET FLOOR', 106, 14, '#111'); break;
      case 'rules': fill(g, '#eeece6', 0, 0, w, h); fill(g, '#b02a22', 0, 0, w, 10);
        for (let i = 0; i < 4; i++) { const x = 28 + (i % 2) * 40, y = 34 + Math.floor(i / 2) * 38; fill(g, '#333', x - 6, y - 6, 12, 12); ring(x, y, 14, '#b02a22'); g.beginPath(); g.moveTo(x - 10, y - 10); g.lineTo(x + 10, y + 10); g.stroke(); }
        lines(100, 3); break;
      case 'staff': fill(g, '#2c3036', 0, 0, w, h); c('STAFF', 52, 20); c('ONLY', 78, 20); break;
      case 'recycle': fill(g, '#2f6684', 0, 0, w, h); c('RECYCLE', 30, 16); ring(48, 80, 22, '#fff', 6); break;
      case 'waste': fill(g, '#4a4c4e', 0, 0, w, h); c('GENERAL', 30, 15); c('WASTE', 48, 15); fill(g, '#fff', 34, 70, 28, 36); fill(g, '#fff', 30, 62, 36, 5); break;
      case 'evac': fill(g, '#eeece6', 0, 0, w, h); fill(g, '#23784a', 0, 0, w, 22); c('EVACUATION', 12, 12); g.strokeStyle = '#555'; g.lineWidth = 2; g.strokeRect(12, 34, 72, 50); g.strokeRect(30, 46, 36, 24); fill(g, '#b02a22', 44, 54, 8, 8); lines(96, 3); break;
      case 'cctv': fill(g, '#eeece6', 0, 0, w, h); g.save(); g.translate(48, 50); g.rotate(-0.35); rrect(g, '#24508a', -26, -11, 50, 22, 4); g.restore(); fill(g, '#24508a', 44, 22, 8, 22); fill(g, '#24508a', 6, 88, 84, 30); c('CCTV', 104, 20); break;
      case 'sheet': fill(g, '#f0efe9', 0, 0, w, h); fill(g, '#444', 18, 14, 60, 6); lines(34, 10, '#a0a0a0'); break;
      case 'exit': fill(g, '#1c9a62', 0, 0, w, h); c('EXIT', 64, 34); break;
    }
  });
}

// ---------- ceiling ----------
/** Dome camera hanging from a ceiling. */
export function cctv(B: Build, x: number, y: number, z: number, drop = 0.12) {
  const o = B.o;
  if (drop > 0) { o.cyl(FX.white, x, y - drop, z, 0.022, drop, 6); o.disc(FX.white, x, y - 0.006, z, 0.07, 8, true); }
  o.tube(FX.white, [x, y - drop, z], [x, y - drop - 0.09, z], 0.1, 10, true, 0.11);
  o.tube({ c: 0x16171a, r: 0.25 }, [x, y - drop - 0.09, z], [x, y - drop - 0.19, z], 0.09, 10, true, 0.04);
}
/** Cylindrical camera on a drop rod, aimed along `rot`. The usual fitting on newer MRT platforms. */
export function rodCamera(B: Build, x: number, y: number, z: number, rot: number, drop = 0.45) {
  B.sub(x, y, z, rot, (o) => {
    o.cyl(FX.steel, 0, -drop, 0, 0.018, drop, 6); o.disc(FX.steel, 0, -0.008, 0, 0.06, 8, true);
    const a: V3 = [0, -drop, -0.14], b: V3 = [0, -drop - 0.1, 0.16];
    o.tube(FX.grey, a, b, 0.05, 10, true);
    o.tube({ c: 0x16171a, r: 0.3 }, b, [0, -drop - 0.104, 0.172], 0.036, 8, true);
  });
}
/** Flush ceiling speaker. */
export function speaker(B: Build, x: number, y: number, z: number) {
  B.o.disc(FX.white, x, y - 0.008, z, 0.13, 12, true);
  B.o.disc({ c: 0x6a6a68, r: 0.75 }, x, y - 0.012, z, 0.1, 12, true);
}
/** Round supply diffuser with stepped cones. */
export function vent(B: Build, x: number, y: number, z: number, r = 0.3) {
  const o = B.o;
  o.disc(M.black, x, y - 0.006, z, r * 0.95, 16, true);
  for (let i = 0; i < 4; i++) { const q = r * (1 - i * 0.24); o.disc(FX.white, x, y - 0.012 - i * 0.006, z, q, 16, true, i === 3 ? 0 : q - r * 0.13); }
}
/** Smoke detector. */
export function detector(B: Build, x: number, y: number, z: number) {
  B.o.tube(FX.white, [x, y, z], [x, y - 0.05, z], 0.06, 8, true, 0.045);
  B.o.disc(M.redLamp, x + 0.02, y - 0.053, z, 0.008, 4, true);
}
/** Sprinkler head. */
export function sprinkler(B: Build, x: number, y: number, z: number) {
  B.o.disc(FX.steel, x, y - 0.006, z, 0.04, 6, true);
  B.o.cyl(FX.steel, x, y - 0.05, z, 0.012, 0.05, 4);
  B.o.disc(FX.steel, x, y - 0.05, z, 0.025, 6, true);
}
/** Flush access hatch in a ceiling. */
export function hatch(B: Build, x: number, y: number, z: number, f: Surf = FX.grey, s = 0.3) {
  B.o.floor(M.darkMetal, x - s - 0.006, z - s - 0.006, x + s + 0.006, z + s + 0.006, y - 0.004, true);
  B.o.floor(f, x - s, z - s, x + s, z + s, y - 0.008, true);
  B.o.disc(M.darkMetal, x, y - 0.011, z + s * 0.8, 0.018, 6, true);
}

// ---------- walls ----------
/** Extinguisher in a niche at floor level with a red sign above. */
export function extinguisher(B: Build, x: number, y: number, z: number, rot: number) {
  B.sub(x, y, z, rot, (o) => {
    o.panel({ c: 0x55565a, r: 0.7 }, 0, 0.45, 0.006, 0.3, 0.72, 0);
    for (const s of [-1, 1]) o.box(FX.steel, s * 0.16 - 0.012, 0.08, 0, s * 0.16 + 0.012, 0.82, 0.13, 'z');
    o.box(FX.steel, -0.172, 0.8, 0, 0.172, 0.825, 0.13, 'z'); o.box(FX.steel, -0.172, 0.08, 0, 0.172, 0.1, 0.13, 'z');
    o.cyl(FX.red, 0, 0.1, 0.07, 0.06, 0.42, 10); o.tube(FX.red, [0, 0.52, 0.07], [0, 0.58, 0.07], 0.06, 10, false, 0.022);
    o.box(M.black, -0.02, 0.58, 0.05, 0.02, 0.64, 0.09); o.box(M.black, -0.02, 0.63, 0.06, 0.09, 0.65, 0.08);
    o.cyl(FX.white, 0, 0.25, 0.07, 0.062, 0.12, 10);
    o.panel(paper, 0, 1.05, 0.006, 0.24, 0.32, 0, plate(B.atlas, 'ext'));
  });
}
/** Defibrillator cabinet. */
export function aed(B: Build, x: number, y: number, z: number, rot: number) {
  B.sub(x, y, z, rot, (o) => {
    bevelBox(o, { c: 0x2c7448, r: 0.45 }, -0.21, 1.05, 0, 0.21, 1.5, 0.18, 0.02);
    o.panel(paper, 0, 1.27, 0.184, 0.24, 0.32, 0, plate(B.atlas, 'aed'));
  });
}
/** Passenger help point. */
export function helpPoint(B: Build, x: number, y: number, z: number, rot: number) {
  B.sub(x, y, z, rot, (o) => {
    bevelBox(o, FX.steel, -0.16, 0.95, 0, 0.16, 1.6, 0.07, 0.015);
    o.panel(lit(0.25), 0, 1.38, 0.074, 0.2, 0.27, 0, plate(B.atlas, 'help'));
    o.box(M.black, -0.08, 1.05, 0.07, 0.08, 1.18, 0.075); o.box(M.greenLamp, -0.03, 1.09, 0.075, 0.03, 1.14, 0.09);
  });
}
/** Fire alarm call point with a bell above. */
export function alarm(B: Build, x: number, y: number, z: number, rot: number) {
  B.sub(x, y, z, rot, (o) => {
    o.box(FX.red, -0.06, 1.35, 0, 0.06, 1.47, 0.05, 'z'); o.panel(FX.white, 0, 1.41, 0.053, 0.06, 0.06, 0);
    o.tube(FX.red, [0, 2.35, 0], [0, 2.35, 0.07], 0.08, 10, true, 0.06);
  });
}
/** Printed notice on a wall; `y` is its centre. */
export function notice(B: Build, kind: Plate, x: number, y: number, z: number, rot: number, w = 0.36) {
  B.o.panel(paper, x + Math.sin(rot) * 0.006, y, z + Math.cos(rot) * 0.006, w, (w * 4) / 3, rot, plate(B.atlas, kind));
}
/** Louvred return-air grille; `y` is its centre. */
export function grille(B: Build, x: number, y: number, z: number, rot: number, w = 1.2, h = 0.6) {
  B.sub(x, y, z, rot, (o) => {
    o.box(FX.grey, -w / 2 - 0.04, -h / 2 - 0.04, 0, w / 2 + 0.04, h / 2 + 0.04, 0.02, 'z');
    o.panel(M.black, 0, 0, 0.022, w, h, 0);
    for (let v = -h / 2 + 0.03; v < h / 2 - 0.03; v += 0.07) o.quad(FX.grey, [-w / 2, v, 0.05], [w / 2, v, 0.05], [w / 2, v + 0.05, 0.024], [-w / 2, v + 0.05, 0.024], undefined, 0);
  });
}
/** Single service door with frame, lever and kick plate. */
export function serviceDoor(B: Build, x: number, y: number, z: number, rot: number, f: Surf = FX.grey) {
  B.sub(x, y, z, rot, (o) => {
    o.panel(M.black, 0, 1.1, 0.006, 1.06, 2.2, 0);
    for (const s of [-1, 1]) o.box(FX.steel, s * 0.55 - 0.03, 0, 0, s * 0.55 + 0.03, 2.25, 0.03, 'yz');
    o.box(FX.steel, -0.58, 2.2, 0, 0.58, 2.26, 0.03, 'z');
    o.box(f, -0.5, 0.01, 0, 0.5, 2.18, 0.016, 'yz');
    o.box(FX.steel, 0.3, 1.0, 0.016, 0.44, 1.03, 0.06); o.box(FX.steel, -0.48, 0.03, 0.016, 0.48, 0.25, 0.02, 'z');
    o.panel(paper, 0, 1.6, 0.02, 0.18, 0.24, 0, plate(B.atlas, 'staff'));
  });
}
/** A cluster of wall services about 1.8 m wide. `kind` varies the mix. */
export function wallServices(B: Build, x: number, y: number, z: number, rot: number, kind = 0) {
  const at = (d: number): [number, number] => [x + Math.cos(rot) * d, z - Math.sin(rot) * d];
  const [ax, az] = at(-0.6), [bx, bz] = at(0), [cx, cz] = at(0.55);
  [extinguisher, aed, helpPoint][kind % 3](B, ax, y, az, rot);
  alarm(B, bx, y, bz, rot);
  notice(B, (['rules', 'evac', 'cctv'] as Plate[])[kind % 3], cx, y + 1.55, cz, rot, 0.4);
}

// ---------- floor ----------
/** Twin recycling and litter bins. MRT stations keep bins at the entrances, away from platforms and concourses. */
export function bins(B: Build, x: number, y: number, z: number, rot = 0) {
  B.sub(x, y, z, rot + (jitter(x, z) - 0.5) * 0.08, (o) => {
    for (const s of [-1, 1]) {
      const c = s * 0.24;
      bevelBox(o, M.skirt, c - 0.2, 0, -0.18, c + 0.2, 0.06, 0.18, 0.03, 'yY');
      bevelBox(o, FX.steel, c - 0.22, 0.06, -0.2, c + 0.22, 0.95, 0.2, 0.04);
      o.panel(M.black, c, 0.78, 0.203, 0.3, 0.14, 0);
      o.panel(paper, c, 0.45, 0.204, 0.18, 0.24, 0, plate(B.atlas, s < 0 ? 'recycle' : 'waste'));
    }
  });
  subSolid(B, x, y, z, rot, -0.45, -0.2, 0.45, 0.2, 1.1);
}
/** Folding wet-floor sign. Visual only. */
export function wetFloor(B: Build, x: number, y: number, z: number, rot = 0) {
  B.sub(x, y, z, rot, (o) => {
    for (const e of [0, PI]) o.at(0, 0, 0, e, () => {
      o.quad(FX.yellow, [-0.16, 0, 0.15], [0.16, 0, 0.15], [0.14, 0.62, 0.01], [-0.14, 0.62, 0.01], undefined, 0);
      o.quad(FX.yellow, [0.16, 0, 0.14], [-0.16, 0, 0.14], [-0.14, 0.62, 0], [0.14, 0.62, 0], undefined, 0);
      const at = (v: number) => 0.15 - (0.14 * v) / 0.62 + 0.004;
      o.quad(paper, [-0.11, 0.22, at(0.22)], [0.11, 0.22, at(0.22)], [0.11, 0.52, at(0.52)], [-0.11, 0.52, at(0.52)], plate(B.atlas, 'wet'), 0);
    });
  });
}
/** Retractable belt posts along an axis-aligned line. */
export function queuePosts(B: Build, ax: number, az: number, bx: number, bz: number, y: number, n = 4, belt: Surf = FX.red) {
  const o = B.o, t = o.tess; o.tess = 0;
  for (let i = 0; i < n; i++) {
    const k = i / (n - 1), x = ax + (bx - ax) * k, z = az + (bz - az) * k;
    o.tube(M.black, [x, y, z], [x, y + 0.04, z], 0.16, 10, true, 0.1); o.cyl(FX.steel, x, y + 0.04, z, 0.03, 0.9, 8); o.cyl(M.black, x, y + 0.86, z, 0.04, 0.1, 8, true);
  }
  o.wall(belt, ax, az, bx, bz, y + 0.88, y + 0.93); o.wall(belt, bx, bz, ax, az, y + 0.88, y + 0.93);
  o.tess = t;
  B.walk.solid(Math.min(ax, bx) - 0.05, y, Math.min(az, bz) - 0.05, Math.max(ax, bx) + 0.05, y + 1.2, Math.max(az, bz) + 0.05);
}
/** Steel crowd barriers along an axis-aligned line, each section a little out of true. */
export function barriers(B: Build, ax: number, az: number, bx: number, bz: number, y: number, f: Surf = FX.steel) {
  const l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(l / 2)), rot = Math.atan2(-(bz - az), bx - ax), seg = l / n, h = seg / 2 - 0.05;
  for (let i = 0; i < n; i++) B.sub(ax + ((bx - ax) * (i + 0.5)) / n, y, az + ((bz - az) * (i + 0.5)) / n, rot + (jitter(ax + i, az) - 0.5) * 0.05, (o) => {
    o.pipe(f, [[-h, 0.1, 0], [-h, 1.0, 0], [-h + 0.08, 1.08, 0], [h - 0.08, 1.08, 0], [h, 1.0, 0], [h, 0.1, 0]], 0.02, 5);
    o.box(f, -h, 0.25, -0.015, h, 0.28, 0.015);
    for (let k = -h + 0.15; k < h - 0.1; k += 0.15) o.box(f, k - 0.008, 0.28, -0.008, k + 0.008, 1.07, 0.008, 'yY');
    for (const e of [-h + 0.2, h - 0.2]) o.box(f, e - 0.02, 0, -0.3, e + 0.02, 0.04, 0.3, 'y');
  });
  B.walk.solid(Math.min(ax, bx) - 0.05, y, Math.min(az, bz) - 0.05, Math.max(ax, bx) + 0.05, y + 1.5, Math.max(az, bz) + 0.05);
}
/** Umbrella bag dispenser on a post, as seen inside entrances. */
export function umbrellaBags(B: Build, x: number, y: number, z: number, rot = 0) {
  B.sub(x, y, z, rot, (o) => {
    bevelBox(o, FX.dark, -0.16, 0, -0.12, 0.16, 0.03, 0.12, 0.01);
    o.cbox(FX.steel, 0, 0.03, -0.06, 0.05, 1.0, 0.05);
    bevelBox(o, FX.dark, -0.13, 0.75, -0.04, 0.13, 1.2, 0.1, 0.015);
    o.box({ c: 0xc8ccd0, r: 0.5 }, -0.1, 0.25, 0.0, 0.1, 0.75, 0.04);
  });
  B.walk.solid(x - 0.15, y, z - 0.12, x + 0.15, y + 1.2, z + 0.12);
}
