// Former City Hall (1929): eighteen-column Corinthian front, end pavilions and the grand stair.
import type { Surface, Vec2 } from '../_kit/kit';
import { M, PAL_CH, PAL_SIDE, along, back, banner, blk, card, column, detail, down, entablature, facade, farWall, front, horiz, ledge, pal, rail, side, up, usePal, xpanel, type G, type Open } from './geom';
import { CH, CH_L, CH_R, FRONT, REAR, STAIR } from './plan';

const FAR = farWall([4.75, 4.4], [0.36, 0.62], 0xa9a8a4);
const FARS = farWall([4.8, 4.2], [0.4, 0.6], 0xa7a6a2, 0.35);
const H = CH.hw, I = CH.inner, PITCH = CH.bay;

/** Three stacked storeys of windows in one bay. */
const stack = (x: number, w = 1.7, s: Surface = M.glass, room = false): Open[] => [
  { x, y: 4.9, w, h: 3.2, s, n: [3, 3], trim: 'hood', depth: 0.4, kind: 'pair', room },
  { x, y: 9.5, w, h: 3.4, s, n: [3, 3], trim: 'sill', depth: 0.4, kind: 'pair' },
  { x, y: 14.5, w, h: 2.1, s, n: [3, 2], trim: 'sill', depth: 0.4, kind: 'pair' },
];
/** Continuous stone surround binding the stack of one bay. */
function surround(b: G, x: number, w: number, z = 0) {
  if (b.lod === 2) return;
  const P = pal(), a = w / 2;
  if (b.lod === 1) { for (const sx of [-1, 1]) front(b, P.trim, x + sx * (a + 0.15) - 0.15, x + sx * (a + 0.15) + 0.15, 9.3, 16.9, z + 0.08); return; }
  for (const sx of [-1, 1]) {
    const c = x + sx * (a + 0.16);
    blk(b, P.bit, c - 0.16, c + 0.16, 9.2, 16.6, z, z + 0.14, '');
    blk(b, P.bit, c - 0.22, c + 0.22, 8.7, 9.2, z, z + 0.18);
  }
  blk(b, P.bit, x - a - 0.32, x + a + 0.32, 16.6, 16.95, z, z + 0.16);
  blk(b, P.bit, x - a, x + a, 13.2, 14.1, z, z + 0.06);
  blk(b, P.bit, x - a - 0.4, x + a + 0.4, 12.9, 13.1, z, z + 0.2);
}

/** Pierced parapet run in the facade frame. */
function parapet(b: G, xa: number, xb: number, bays: number, z = 0) {
  const P = pal(), y0 = CH.cornice, y1 = CH.parapet;
  front(b, P.wall, xa, xb, y0 - 0.1, y1, z);
  horiz(b, P.trim, xa, xb, z - 0.6, z, y1);
  if (b.lod === 2) return;
  blk(b, P.trim, xa, xb, y1 - 0.1, y1 + 0.2, z - 0.7, z + 0.15);
  back(b, P.wall, xa, xb, y0 - 0.5, y1, z - 0.6);
  const p = (xb - xa) / bays;
  if (b.lod === 1) { card(b, P.cross, xa, xb, y0 + 0.95, y0 + 1.9, z + 0.06, (bays * 3 * 1.1) / (xb - xa), 0.9 / 0.95); return; }
  for (let i = 0; i < bays; i++) for (let k = -1; k <= 1; k++) xpanel(b, xa + (i + 0.5) * p + k * p * 0.27, y0 + 1.0, p * 0.22, 0.85, z);
  blk(b, P.trim, xa, xb, y0, y0 + 0.5, z, z + 0.12, 't');
}

/** Fluted frieze and cornice along the top of the ground storey. */
function plinthBand(b: G, xa: number, xb: number, z: number, top = CH.base) {
  if (b.lod === 2) return;
  const P = pal();
  front(b, P.reed, xa, xb, 3.7, 4.2, z + 0.08);
  if (b.lod === 0) blk(b, P.trim, xa, xb, 3.55, 3.7, z, z + 0.14);
  blk(b, P.trim, xa, xb, 4.2, top, z - 0.1, z + 0.22);
}

function frontispiece(b: G) {
  const P = pal(), zc = CH.colZ - FRONT, zw = CH.wallZ - FRONT;
  b.at(CH.x, 0, FRONT, 0, () => {
    const bays = Array.from({ length: 17 }, (_, i) => (i - 8) * PITCH);
    // Ground storey below the colonnade.
    b.shade({ glow: up(0, 3, 0.8, 0.4) }, () => {
      facade(b, -I, I, -3, CH.base, bays.filter((x) => Math.abs(x) > 5).map((x): Open => ({ x, y: 0.3, w: 2.5, h: 2.9, s: M.grille, n: [3, 3], depth: 0.3, kind: 'grille', trim: 'none' })), { z: zc + 0.7, s: P.base, far: FAR });
      plinthBand(b, -I, I, zc + 0.7);
      if (b.lod < 2) for (const x of bays) if (Math.abs(x) > 5) rail(b, M.railW, x - 1.4, x + 1.4, CH.base, zc + 0.3);
    });
    horiz(b, M.pave, -I, I, zw, zc + 0.7, CH.base);
    // Loggia back wall, lit from the ceiling coves.
    b.shade({ glow: down(CH.colTop, 4, 2.6, 0.6), ao: (_x, y) => 0.85 - 0.2 * ((y - CH.base) / 13) }, () => {
      const opens = bays.flatMap((x, i) => {
        const st = stack(x, 1.9, M.glass, i % 2 === 1);
        if (Math.abs(x) < 5) st[0] = { x, y: CH.base, w: 2.4, h: 3.6, s: M.shop, kind: 'door', room: true, depth: 0.5, trim: 'hood', n: [2, 3] };
        return st;
      });
      facade(b, -I, I, CH.base, CH.colTop, opens, { z: zw, far: FAR, rows: 1.5 });
      for (const x of bays) surround(b, x, 1.9, zw);
    });
    if (b.lod < 2) {
      for (const [a, c] of [[-7 * PITCH, -3 * PITCH], [-PITCH * 1.4, PITCH * 1.4], [3 * PITCH, 7 * PITCH]]) {
        blk(b, M.bronze, a + 1, c - 1, 9.0, 9.3, zw, zw + 1.1);
        rail(b, M.bronze, a + 1, c - 1, 9.3, zw + 1.05);
        if (b.lod === 0) {
          for (let x = a + 1.5; x < c - 1; x += 1.6) { blk(b, M.bronze, x, x + 0.2, 8.75, 9.0, zw, zw + 0.95, 'b'); blk(b, M.bronze, x + 0.03, x + 0.17, 8.5, 8.75, zw, zw + 0.5, 'b'); }
          for (let x = a + 2.3; x < c - 1.5; x += 3.2) horiz(b, M.coveWarm, x - 0.5, x + 0.5, zw + 0.4, zw + 0.6, 8.98, false);
        }
      }
      b.shade({ glow: 2.2 }, () => blk(b, P.trim, -I, I, CH.colTop - 0.35, CH.colTop, zc - 1.0, zc - 0.6, 'bk'));
      b.shade({ glow: 0.6 }, () => back(b, M.coveWarm, -I, I, CH.colTop - 0.3, CH.colTop - 0.1, zc - 1.03));
      if (b.lod === 0) b.shade({ glow: 2.0 }, () => { for (let i = 1; i < 17; i++) { const x = (i - 8.5) * PITCH; blk(b, P.trim, x - 0.4, x + 0.4, CH.colTop - 0.35, CH.colTop, zw, zc - 1.0, 'b'); } });
      for (const i of [-6, -3, 3, 6]) banner(b, i * PITCH, 10.6, 2.8, 6.0, zc - 1.2);
    }
    for (let i = 0; i < 18; i++) column(b, (i - 8.5) * PITCH, CH.base, zc, 12.65, 0.72, 'corinthian', { glow: i % 2 ? 0.6 : 1.4 });

    // End pavilions with a recessed pair of columns each.
    for (const sx of [-1, 1]) {
      const c = (sx * (I + H)) / 2, xa = Math.min(sx * I, sx * H), xb = Math.max(sx * I, sx * H), rec = 3.4, zr = -1.2;
      b.shade({ glow: 0.8, ao: 0.85 }, () => {
        side(b, P.wall, sx * I, CH.base, CH.colTop, zw, 0, -sx);
        side(b, P.base, sx * I, -3, CH.base, zc, 0, -sx);
      });
      b.shade({ glow: up(0, 4, 0.7, 0.4) }, () => {
        facade(b, xa, xb, -3, CH.base, [{ x: c, y: 0.3, w: 2.5, h: 2.9, s: M.grille, n: [3, 3], kind: 'grille', trim: 'none' }], { s: P.base, far: FAR });
        plinthBand(b, xa, xb, 0, CH.base + 0.2);
      });
      b.shade({ glow: up(CH.base, 8, 1.0, 0.45) }, () => {
        front(b, P.wall, xa, c - rec, CH.base, CH.colTop + 0.1, 0, b.lod ? 1 : 3); front(b, P.wall, c + rec, xb, CH.base, CH.colTop + 0.1, 0, b.lod ? 1 : 3);
        if (b.lod < 2) { front(b, P.reed, xa + 0.3, c - rec - 0.3, 15.4, 16.2, 0.05); front(b, P.reed, c + rec + 0.3, xb - 0.3, 15.4, 16.2, 0.05); }
        if (b.lod === 0) for (const e of [c - rec - 0.3, c + rec + 0.3]) blk(b, P.trim, e - 0.3, e + 0.3, CH.base + 0.2, CH.colTop, 0, 0.12, '');
      });
      b.shade({ glow: 1.3, ao: 0.8 }, () => {
        facade(b, c - rec, c + rec, CH.base, CH.colTop + 0.1, stack(c), { z: zr });
        surround(b, c, 1.7, zr);
        side(b, P.wall, c - rec, CH.base, CH.colTop, zr, 0, 1); side(b, P.wall, c + rec, CH.base, CH.colTop, zr, 0, -1);
        horiz(b, P.trim, c - rec, c + rec, zr, 0, CH.base + 0.2);
      });
      for (const d of [-2.5, 2.5]) column(b, c + d, CH.base + 0.2, zr + 0.75, 12.45, 0.7, 'corinthian', { glow: 1.1 });
      // Attic over the pavilion.
      b.shade({ glow: 0.6 }, () => {
        blk(b, P.wall, xa + 0.2, xb - 0.2, CH.cornice, CH.attic, -14, -0.3, 'tk');
        if (b.lod < 2) { blk(b, P.trim, xa, xb, CH.attic - 0.5, CH.attic - 0.2, -14.2, -0.1); blk(b, P.trim, xa + 0.1, xb - 0.1, CH.attic, CH.attic + 0.2, -14.1, -0.2); }
        if (b.lod === 0) for (const y of [20.4, 21.3]) blk(b, P.bit, xa + 0.2, xb - 0.2, y, y + 0.12, -0.3, -0.22);
      });
    }
    b.shade({ glow: 0.7 }, () => parapet(b, -I, I, 17, zc + 0.7));
  });
}

/** Globe lamp standard on the stair cheek. */
function lamp(b: G, x: number, y: number, z: number) {
  if (b.lod === 2) return;
  const heads: [number, number][] = b.lod ? [[0, 0]] : [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]];
  b.lathe(M.clad, [[0.45, 0], [0.42, 0.15], [0.22, 0.5], [0.14, 0.9], [0.1, 2.8], [0, 2.9]], x, y, z, b.pick(10, 5));
  for (const [dx, dz] of heads) {
    const yy = y + (dx || dz ? 2.6 : 3.1);
    if (dx || dz) b.tube(M.clad, [[x, yy - 0.6, z], [x + dx * 0.7, yy - 0.5, z + dz * 0.7], [x + dx, yy - 0.2, z + dz]], 0.04, { radial: 4, caps: false });
    b.ellipsoid(M.bulb, [x + dx, yy, z + dz], b.lod ? 0.45 : 0.22, b.pick(10, 8), b.pick(6, 5));
  }
}

function stair(b: G) {
  const P = pal(), { hw, cheek, cheekOut, mid, out, low } = STAIR;
  b.at(CH.x, 0, STAIR.z0, 0, () => {
    const n = b.pick(14, 6, 0);
    b.shade({ glow: 0.7 }, () => {
      if (!n) {
        b.quad(M.step, [-hw, mid, cheekOut], [hw, mid, cheekOut], [hw, CH.base, 0], [-hw, CH.base, 0]);
        b.quad(M.step, [-low, 0, out], [low, 0, out], [low, mid, cheekOut], [-low, mid, cheekOut]);
      } else {
        // Upper flight between the cheeks, then a wider lower flight with returned ends.
        const r1 = (CH.base - mid) / n, d1 = (cheekOut - 1) / n, r2 = mid / n, d2 = (out - cheekOut) / n;
        for (let i = 0; i < n; i++) {
          const t1 = CH.base - r1 * i, z1 = 1 + d1 * i;
          horiz(b, M.step, -hw, hw, i ? z1 - d1 : 0, z1, t1);
          b.shade({ ao: 0.75, tint: 0.85 }, () => front(b, M.step, -hw, hw, t1 - r1, t1, z1));
          const w = low + d2 * 0.5 * i, y = mid - r2 * i, z = cheekOut + d2 * (i + 1);
          horiz(b, M.step, -w, w, i ? z - d2 : cheekOut, z, y);
          if (i) for (const sx of [-1, 1]) horiz(b, M.step, sx > 0 ? w - d2 * 0.5 : -w, sx > 0 ? w : -w + d2 * 0.5, cheekOut, z - d2, y);
          b.shade({ ao: 0.75, tint: 0.85 }, () => {
            front(b, M.step, -w, w, y - r2, y, z);
            for (const sx of [-1, 1]) side(b, M.step, sx * w, y - r2, y, cheekOut, z, sx);
          });
          if (b.lod === 0) { front(b, M.granite, -hw, hw, t1 - 0.03, t1, z1 + 0.02); front(b, M.granite, -w, w, y - 0.03, y, z + 0.02); }
        }
        horiz(b, M.step, -hw, hw, cheekOut - d1, cheekOut, mid);
      }
      if (b.lod === 0) for (const x of [-hw + 0.3, -2.4, 2.4, hw - 0.3]) {
        b.strut(M.steel, [x, CH.base + 0.95, 0.8], [x, mid + 0.95, cheekOut], 0.03, 5);
        b.strut(M.steel, [x, mid + 0.95, cheekOut], [x, 1.1, out - 0.2], 0.03, 5);
        for (const t of [0.05, 0.5, 0.95]) {
          const y1 = CH.base + (mid - CH.base) * t, z1 = 1 + (cheekOut - 1) * t, y2 = mid * (1 - t), z2 = cheekOut + (out - cheekOut) * t;
          b.strut(M.steel, [x, y1 - 0.1, z1], [x, y1 + 0.95, z1], 0.025, 4); b.strut(M.steel, [x, y2 - 0.1, z2], [x, y2 + 1.0, z2], 0.025, 4);
        }
      }
      // Cheeks, each with a recessed side doorway.
      for (const sx of [-1, 1]) {
        const xa = sx > 0 ? hw : -cheek, xb = sx > 0 ? cheek : -hw, top = CH.base + 0.6;
        front(b, P.base, xa, xb, -1, top, cheekOut);
        side(b, P.base, sx * hw, 0, top, 0, cheekOut, -sx);
        horiz(b, P.trim, xa, xb, 0, cheekOut, top);
        b.at(sx * cheek, 0, cheekOut / 2, (sx * Math.PI) / 2, () => {
          const h = cheekOut / 2;
          facade(b, -h, h, -1, top, [{ x: 0, y: 0.2, w: 2.6, h: 3.1, s: M.grille, n: [3, 3], depth: 1.4, kind: 'grille', trim: 'none' }], { s: P.base });
          if (b.lod < 2) blk(b, P.trim, -h, h, 3.5, 4.0, 0, 0.15);
        });
        if (b.lod === 2) continue;
        blk(b, P.trim, xa - 0.1, xb + 0.1, top, top + 0.2, 0, cheekOut + 0.1);
        if (b.lod === 0) { blk(b, P.trim, xa - 0.05, xb + 0.05, 3.5, 4.0, cheekOut, cheekOut + 0.12); blk(b, P.bit, xa + 0.6, xb - 0.6, 4.3, 4.9, cheekOut, cheekOut + 0.06); }
      }
    });
    for (const sx of [-1, 1]) { lamp(b, sx * (hw + 0.8), CH.base + 0.8, cheekOut - 0.7); lamp(b, sx * (cheek - 0.8), CH.base + 0.8, cheekOut - 0.7); }
  });
}

/** Rear and end walls: a run of bays between x = xa and xb. */
function run(b: G, xa: number, xb: number, o: { cols?: boolean; doors?: boolean; s?: Surface; w?: number } = {}) {
  const P = pal(), len = xb - xa, n = Math.max(1, Math.round(len / 4.8)), p = len / n, w = o.w ?? (o.cols ? 1.8 : 2.3), s = o.s ?? M.glassDim;
  const xs = Array.from({ length: n }, (_, i) => xa + (i + 0.5) * p);
  b.shade({ glow: up(0, 4, 0.9, 0.5) }, () => {
    facade(b, xa, xb, -3, CH.base, xs.map((x, i): Open => o.doors
      ? (i % 3 === 1 ? { x, y: 0.2, w: 2.6, h: 3.2, s: M.shop, n: [3, 2], kind: 'door', room: true, depth: 0.5 } : { x, y: 0.2, w: 2.6, h: 3.2, s: M.grille, n: [3, 3], kind: 'grille', depth: 0.35 })
      : { x, y: 1.0, w: 2.4, h: 2.2, s: M.louvre }), { s: P.base, far: FARS });
    facade(b, xa, xb, CH.base, CH.colTop + 0.1, xs.flatMap((x) => stack(x, w, s)), { far: FARS });
    if (o.cols) for (const x of xs) surround(b, x, w);
    if (o.cols) for (let i = 0; i <= n; i++) column(b, xa + i * p, CH.base + 0.2, 0, 12.45, 0.66, 'corinthian', { half: true, glow: 1.5 });
    else if (b.lod === 0) for (let i = 0; i <= n; i++) blk(b, P.trim, xa + i * p - 0.6, xa + i * p + 0.6, CH.base, CH.colTop, 0, 0.2, '');
  });
}
function corner(b: G, xa: number, xb: number) {
  const P = pal(), c = (xa + xb) / 2;
  b.shade({ glow: up(0, 6, 0.9, 0.5) }, () => {
    facade(b, xa, xb, -3, CH.base, [{ x: c, y: 0.2, w: 2.4, h: 3.0, s: M.door, kind: 'timber', depth: 0.4 }], { s: P.base, far: FARS });
    const st = stack(c, 1.8, M.glassDim).slice(0, 2);
    facade(b, xa, xb, CH.base, CH.colTop + 0.1, st, { far: FARS });
    if (b.lod === 0) {
      blk(b, P.trim, c - 1.3, c + 1.3, CH.base, CH.base + 0.25, 0, 0.3, 't');
      // Abstract crest over the corner windows.
      blk(b, P.bit, c - 1.1, c + 1.1, 13.8, 15.4, 0, 0.1);
      b.ellipsoid(P.bit, [c, 14.6, 0.12], [0.45, 0.6, 0.15], 8, 5);
      for (const sx of [-1, 1]) b.ellipsoid(P.bit, [c + sx * 0.7, 14.5, 0.12], [0.25, 0.5, 0.12], 6, 4);
    }
  });
}

function walls(b: G) {
  usePal(PAL_SIDE);
  detail(1);
  const P = pal(), K = 10.5;
  for (const [p, q, entrance] of [[[CH_R, FRONT], [CH_R, REAR], true], [[CH_L, REAR], [CH_L, FRONT], false]] as [Vec2, Vec2, boolean][]) {
    along(b, p, q, (l) => {
      const h = l / 2;
      corner(b, -h, -h + K); corner(b, h - K, h);
      run(b, -h + K, h - K, { cols: true, doors: entrance, s: entrance ? M.glassDim : M.glass });
      b.shade({ glow: 0.8 }, () => {
        ledge(b, P.trim, -h, h, 3.9, 0.6, 0.25);
        parapet(b, -h + K, h - K, 8, -0.1);
        front(b, P.wall, -h, -h + K, CH.cornice - 0.1, CH.parapet); front(b, P.wall, h - K, h, CH.cornice - 0.1, CH.parapet);
      });
      // Glass entrance canopy on Coleman Street.
      if (entrance && b.lod < 2) {
        horiz(b, M.clear, -13, 19, 0, 2.6, 3.95);
        blk(b, M.brass, -13, 19, 3.75, 4.05, 2.55, 2.7, 'tbk');
        for (let x = -13; x <= 19; x += 2) blk(b, M.steel, x - 0.06, x + 0.06, 3.7, 3.9, 0, 2.6);
        if (b.lod === 0) for (let x = -12; x < 19; x += 4) horiz(b, M.coveWarm, x - 0.6, x + 0.6, 1.2, 1.4, 3.85, false);
      }
    });
  }
  along(b, [CH_R, REAR], [CH_L, REAR], (l) => {
    const h = l / 2;
    corner(b, -h, -h + K); corner(b, h - K, h);
    run(b, -h + K, h - K, {});
    b.shade({ glow: 0.8 }, () => { ledge(b, P.trim, -h, h, 3.9, 0.6, 0.25); parapet(b, -h + K, h - K, 18, -0.1); front(b, P.wall, -h, -h + K, CH.cornice - 0.1, CH.parapet); front(b, P.wall, h - K, h, CH.cornice - 0.1, CH.parapet); });
    // Car park portal.
    const x = CH.x - 35;
    blk(b, M.void, x - 3.5, x + 3.5, 0, 3.0, 0, 0.35, 't');
    if (b.lod < 2) { blk(b, P.trim, x - 3.9, x + 3.9, 3.0, 3.5, 0, 0.6); for (const d of [-3.7, 3.7]) blk(b, P.trim, x + d - 0.2, x + d + 0.2, 0, 3.0, 0, 0.5, ''); }
  });
  detail(2);
}

export function hall(b: G) {
  usePal(PAL_CH);
  const P = pal();
  frontispiece(b);
  stair(b);
  const zf = CH.colZ + 0.7;
  const ring: Vec2[] = [[CH_L, REAR], [CH_R, REAR], [CH_R, FRONT], [CH.x + I, FRONT], [CH.x + I, zf], [CH.x - I, zf], [CH.x - I, FRONT], [CH_L, FRONT]];
  b.shade({ glow: 1.0 }, () => {
    entablature(b, ring, CH.colTop, CH.cornice, 1.35, { cap: M.deck, blocks: 0.9, base: P.soffit });
  });
  // Roof deck behind the parapet.
  b.extrude(P.wall, [[CH_L + 0.5, REAR + 0.5], [CH_R - 0.5, REAR + 0.5], [CH_R - 0.5, CH.colZ - 0.2], [CH_L + 0.5, CH.colZ - 0.2]], CH.cornice, CH.deck, { top: M.deck, smooth: 0 });
  for (const sx of [-1, 1]) {
    const a = CH.x + sx * I, c = CH.x + sx * H, x = (a + c) / 2;
    // Lift overruns behind the rear corners.
    b.shade({ glow: 0.5 }, () => b.block(P.wall, x, CH.cornice, REAR + 6, H - I - 1.5, CH.attic - CH.cornice - 0.3, 11, { bevel: 0.15 }));
    if (b.lod < 2) for (const d of [-3, 3]) {
      b.block(M.plant, x + d, CH.attic - 0.3, REAR + 6, 3.5, 1.3, 2.4, { bevel: 0.08 });
      if (b.lod === 0) { b.block(M.louvre, x + d, CH.attic, REAR + 6, 3.55, 0.8, 2.0, { top: false }); b.cylinder(M.dark, x + d, CH.attic + 1.0, REAR + 6, 0.8, 0.12, 10); }
    }
  }
  walls(b);
  usePal(PAL_CH);
}
