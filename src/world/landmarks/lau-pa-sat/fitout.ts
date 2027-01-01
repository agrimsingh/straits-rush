// Floor, hawker stalls, seating, the central kiosk, lamps and fans.
import { ownMenuUV, KIOSK_SIGN, N_SIGNS, backUV, exitUV, menuUV, signUV, stripFor, stripUV } from './atlas';
import { fascia } from './fascia';
import { frontOf } from './fronts';
import { shopfront } from './shopfront';
import { tableClutter, tableMeal } from './clutter';
import type { Geo, P3 } from './geo';
import { fitUV, heroCounter, heroKiosk, heroLoose, heroStall, heroUV } from './hero';
import type { Look } from './look';
import { ALL_TABLES, seatsOf, tablePose } from './seating';
import { innerG } from './roof';
import { TRACK } from './route';
import { BAYS, DRUM, G, R, roofY, A, COLLINE, CORES, E, FANS, FLOOR, GATES, KIOSK, KIOSK_X, LAMPS, RIDGE, STALLS, T, TABLES, TROUGHS, colU, edgeDist, octDist, faceRot, isRoute, type Stall, type Table } from './plan';
import { awning, counter, jit, lightbox, stallRand } from './stalls';

/** Stall opening and fascia top. */
export const OPEN = 2.4, TOPY = 4.05;

export function buildFitout(g: Geo, L: Look) {
  floor(g, L);
  if (g.lod === 2) { g.set(1); g.band(L.farBand, 29, -3, 29, 8); return; }
  if (g.lod === 1) { far(g, L); return; }
  for (const s of STALLS) stall(g, L, s);
  for (const c of CORES) for (let i = 0; i < c.length; i++) {
    const a = c[i], b = c[(i + 1) % c.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const cx = c.reduce((t, p) => t + p[0], 0) / c.length, cz = c.reduce((t, p) => t + p[1], 0) / c.length;
    const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, nx = (b[1] - a[1]) / len, nz = -(b[0] - a[0]) / len, sg = nx * (mx - cx) + nz * (mz - cz) > 0 ? 1 : -1;
    g.at(mx, mz, Math.atan2(nx * sg, nz * sg), () => {
      g.set(0.8); g.rectZ(L.stallWall, -len / 2, len / 2, 0, 3.5, 0);
      if (i % 2 === 1) clad(g, L, len / 2, 0, i === 1);
    }, FLOOR);
  }
  for (const c of CORES) { g.set(0.6); g.opoly(L.stallRoof, c.map(([x, z]): P3 => [x, FLOOR + 3.5, z]), [0, 1, 0]); }
  ALL_TABLES.forEach((t, i) => table(g, L, t, i));
  kiosk(g, L);
  overhead(g, L);
  rafters(g, L);
}

/** Common rafters and purlins under the roof slopes. */
function rafters(g: Geo, L: Look) {
  for (let k = 0; k < 8; k++) g.at(0, 0, faceRot(k), () => {
    for (const s of [-1, 1]) {
      const gi = innerG(s > 0 ? k : k - 1);
      g.set(1);
      for (let d = 10.0; d < A - 0.5; d += 2.5) {
        if (d < DRUM + 0.5 || BAYS.some((b) => Math.abs(b - d) < 0.3)) continue;
        const q = Math.min(d < R ? gi : G, Math.abs(d - R), d * T) - 0.1;
        if (q > 0.8) g.beam(L.rafter, [0, roofY(0) - 0.22, d], [s * q, roofY(q) - 0.22, d], 0.07, 0.1);
      }
      for (let u = 2.5; u < R * T; u += 2.5) for (const o of [-1, 1]) {
        const q = Math.min(u, o < 0 ? gi : G) - 0.1;
        if (q > 0.8 && (o < 0 || u > G)) g.beam(L.rafter, [s * u, roofY(0) - 0.22, R], [s * u, roofY(q) - 0.22, R + o * q], 0.07, 0.1);
      }
      for (const q of [2.6]) {
        const d0 = Math.max(DRUM + 0.5, q / T);
        if (q < gi) g.beam(L.rafter, [s * q, roofY(q) - 0.34, d0], [s * q, roofY(q) - 0.34, R - q], 0.08, 0.1);
      }
    }
  });
}

function floor(g: Geo, L: Look) {
  const a = A + 0.4;
  g.set(0.3);
  g.band(L.kerb, a, -3, a, FLOOR);
  for (let k = 0; k < 8; k++) g.at(0, 0, faceRot(k), () => {
    const F = (u: number, d: number): P3 => [u, FLOOR, d];
    g.set(1, 1, g.lod === 0 ? -1 : 0);
    g.opoly(g.lod === 2 ? L.grey : L.floor, [F(0, 0), F(a * T, a), F(-a * T, a)], [0, 1, 0], (p) => [p[2] + k * 7, p[0]]);
  });
  g.set();
}

/** Dress a blank wall in the z plane: dado, pilasters, cornice and a poster or door. */
function clad(g: Geo, L: Look, hw: number, z: number, door: boolean) {
  g.set(0.9);
  g.box(L.wood, -hw, 0, z, hw, 1.0, z + 0.04, 'yz');
  g.box(L.woodLight, -hw, 1.0, z, hw, 1.06, z + 0.07, 'z');
  g.box(L.walnut, -hw, 3.3, z, hw, 3.5, z + 0.1, 'z');
  const n = Math.max(1, Math.round(hw / 1.4)), w = (2 * hw) / n;
  for (let i = 0; i <= n; i++) g.blk(L.walnut, -hw + Math.min(2 * hw - 0.1, Math.max(0.1, i * w)), 0, z + 0.05, 0.18, 3.3, 0.1, 'yYz');
  for (let i = 0; i < n; i++) {
    const x = -hw + (i + 0.5) * w;
    if (door && i === (n >> 1)) { g.box(L.steel, x - 0.5, 0, z + 0.04, x + 0.5, 2.15, z + 0.09, 'yz'); g.blk(L.dark, x + 0.35, 1.0, z + 0.12, 0.14, 0.04, 0.06, 'z'); continue; }
    const h = jit(g.wx(x, z) * 3.1 + g.wz(x, z) * 1.7);
    if (w > 1.6 && h < 0.5) { g.set(0.9); g.rectZ(L.print, x - 0.36, x + 0.36, 1.5, 2.22, z + 0.04, ownMenuUV(Math.floor(h * 44) % N_SIGNS, i)); g.set(0.9); g.box(L.dark, x - 0.39, 1.47, z, x + 0.39, 2.25, z + 0.03, 'yz'); }
    else if (w > 1.6 && h < 0.75) { // vent grille and a conduit
      g.box(L.dark, x - 0.4, 2.4, z, x + 0.4, 2.9, z + 0.03, 'z');
      for (let y = 2.45; y < 2.88; y += 0.09) g.opoly(L.alu, [[x - 0.38, y + 0.06, z + 0.03], [x + 0.38, y + 0.06, z + 0.03], [x + 0.38, y, z + 0.07], [x - 0.38, y, z + 0.07]], [0, 0.5, 1]);
      g.blk(L.grey, x + 0.6, 1.06, z + 0.03, 0.04, 2.24, 0.04, 'yYz'); g.lump(L.grey, x + 0.6, 1.3, z + 0.06, 0.3, 0.4, 0.12, 0, 'z');
    } else if (w > 1.6) { // fire extinguisher
      g.lathe(L.red, [[0.08, 0], [0.08, 0.45], [0.03, 0.52], [0.03, 0.6]], x, 0.75, z + 0.14, 7);
      g.rectZ(L.red, x - 0.12, x + 0.12, 1.6, 1.85, z + 0.02);
    }
  }
}

/** Whether no other stall adjoins this side. */
function exposed(s: Stall, sd: number) {
  const c = Math.cos(s.rot), n = Math.sin(s.rot), x = s.x + sd * s.w * c, z = s.z - sd * s.w * n;
  return !STALLS.some((o) => o !== s && Math.hypot(o.x - x, o.z - z) < 0.3);
}

function stall(g: Geo, L: Look, s: Stall) {
  const R = stallRand(s.id), id = s.id;
  const hw = s.w / 2, hd = s.d / 2, zf = hd, zb = -hd, H = 3.55, rich = !!s.near || s.out;
  g.at(s.x, s.z, s.rot, () => {
    g.set(0.85);
    g.box(L.stallWall, -hw, 0, zb, hw, H, zf - 0.1, 'yZY');
    g.at(0, 0, Math.PI, () => clad(g, L, hw, hd, id % 3 === 0));
    for (const sd of [-1, 1]) if (exposed(s, sd)) g.at(sd * hw, 0, (sd * Math.PI) / 2, () => {
      g.set(0.95); g.box(L.walnut, -hd, 0, 0, hd - 0.1, 1.0, 0.04, 'yz'); g.box(L.walnut, -hd, 3.3, 0, hd - 0.1, 3.5, 0.08, 'z');
      for (const x of [-hd + 0.1, 0, hd - 0.2]) g.blk(L.walnut, x, 0, 0.04, 0.14, 3.3, 0.08, 'yYz');
      if (rich) {
        // a printed poster on one panel, louvres on the other
        const px = -hd / 2, lx = hd / 2 - 0.05, pw = Math.min(0.55, hd / 2 - 0.15), qw = Math.min(0.36, pw);
        g.set(1.1); g.rectZ(L.print, px - qw, px + qw, 1.5, 1.5 + 2 * qw, 0.04, ownMenuUV((id * 5) % N_SIGNS, id));
        g.set(0.95); g.box(L.black, px - qw - 0.03, 1.47, 0, px + qw + 0.03, 1.53 + 2 * qw, 0.03, 'z');
        for (let y = 1.4; y < 2.9; y += 0.18) g.opoly(L.wood, [[lx - pw, y + 0.14, 0.01], [lx + pw, y + 0.14, 0.01], [lx + pw, y, 0.07], [lx - pw, y, 0.07]], [0, 0.4, 1]);
      }
    });
    g.set(0.6); g.rectY(L.stallRoof, -hw, hw, zb, zf, H);
    const F = frontOf(id, s.out);
    // which end of the front faces oncoming traffic
    let near = 1;
    for (let i = 1; i < TRACK.length; i++) if (Math.hypot(TRACK[i][0] - s.x, TRACK[i][1] - s.z) < Math.hypot(TRACK[near][0] - s.x, TRACK[near][1] - s.z)) near = i;
    const face = (TRACK[near][0] - TRACK[near - 1][0]) * Math.cos(s.rot) - (TRACK[near][1] - TRACK[near - 1][1]) * Math.sin(s.rot) > 0 ? -1 : 1;
    if (s.out) fascia(g, L, hw, zf, id, F, R, rich, face); else shopfront(g, L, hw, zf, id, F, R);
    // aluminium louvre band screening the services behind the fronts of every run
    if (!s.out) {
      const lz = zf - 0.55;
      g.set(1.2);
      for (let y = TOPY + 0.12; y < TOPY + 0.6; y += 0.12) g.opoly(L.alu, [[-hw, y + 0.08, lz - 0.12], [hw, y + 0.08, lz - 0.12], [hw, y, lz], [-hw, y, lz]], [0, 0.8, 0.6]);
      g.blk(L.alu, hw - 0.03, H, lz - 0.08, 0.05, TOPY + 0.62 - H, 0.08, 'y');
      g.set(0.7); g.rectZ(L.dark, -hw, hw, H, TOPY + 0.62, lz - 0.14);
    }
    heroStall(g, L, hw, zb, zf, F.open, id, rich, F);
    // exhaust duct and cable tray on the roof
    g.set(0.85);
    const dx = (R() - 0.5) * Math.max(0, hw - 0.5);
    g.soft(L.steelDark, dx - 0.4, H, zb + 0.3, dx + 0.4, H + 0.5 + R() * 0.3, zb + 1.0, 'y', 0.15);
    if (rich) g.soft(L.grey, -hw, H, zb + 0.1, hw, H + 0.1, zb + 0.28, 'xXy');
    heroCounter(g, L, hw, zf, id, rich, F);
    if (s.out) awning(g, L, -hw + 0.08, hw - 0.08, OPEN + 0.02, zf + 0.1, 0.75, 0.12, id % 4 === 1 ? L.striped : L.awning);
  }, FLOOR);
}

function stool(g: Geo, L: Look, x: number, z: number, tone: number, turn: number) {
  const m = tone < 0 ? L.wood : L.stools[tone], h = 0.5;
  g.lathe(m, [[0.12, -0.03], [0.18, 0], [0.18, 0.04], [0, 0.05]], x, h, z, 8, turn);
  g.lathe(m, [[0.19, 0.2], [0.185, 0.24]], x, 0, z, 4, turn);
  g.use(m);
  for (let i = 0; i < 4; i++) {
    const a = i * 1.5708 + turn, c = Math.cos(a), s = Math.sin(a), w = 0.04;
    g.q(g.v(x + c * 0.2 + s * w, 0, z + s * 0.2 - c * w, c, 0, s, 0, 0), g.v(x + c * 0.2 - s * w, 0, z + s * 0.2 + c * w, c, 0, s, 0, 0),
      g.v(x + c * 0.11 - s * w, h, z + s * 0.11 + c * w, c, 0, s, 0, 1), g.v(x + c * 0.11 + s * w, h, z + s * 0.11 - c * w, c, 0, s, 0, 1));
  }
}

function table(g: Geo, L: Look, t: Table, i: number) {
  const R = stallRand(2000 + i), [px, pz, rot] = tablePose(t);
  g.at(px, pz, rot, () => {
    g.set(1.25);
    // round terrazzo tables with timber stools in the centre; dark timber tables with pale stools in the aisles
    const round = !t.long && octDist(t.x, t.z) < 17, top = L.walnut;
    g.tint = 0.85 + R() * 0.15;
    if (round) {
      g.lathe(L.terrazzo, [[0.4, 0.73], [0.52, 0.74], [0.52, 0.78], [0, 0.78]], 0, 0, 0, 14);
      g.tint = 1;
      for (let k = 0; k < 3; k++) { const a = k * 2.094; g.blk(L.black, Math.cos(a) * 0.12, 0, Math.sin(a) * 0.12, 0.04, 0.74, 0.04, 'yY'); }
      g.lathe(L.black, [[0.3, 0], [0.3, 0.03], [0, 0.04]], 0, 0, 0, 8);
    } else if (t.long) {
      g.bevel(top, -0.8, 0.72, -0.38, 0.8, 0.78, 0.38, 0.015, true);
      g.tint = 1;
      for (const x of [-0.72, 0.72]) for (const z of [-0.31, 0.31]) g.blk(top, x, 0, z, 0.09, 0.72, 0.09, 'yY');
      g.box(top, -0.72, 0.62, -0.32, 0.72, 0.72, 0.32, 'yY');
    } else {
      g.bevel(top, -0.42, 0.72, -0.42, 0.42, 0.78, 0.42, 0.015, true);
      g.tint = 1;
      for (const x of [-0.35, 0.35]) for (const z of [-0.35, 0.35]) g.blk(top, x, 0, z, 0.08, 0.72, 0.08, 'yY');
    }
    seatsOf(t, i).forEach((s, j) => {
      stool(g, L, s.x, s.z, round ? -1 : t.tone, R() * 1.5);
      if (!s.taken) return;
      const x = s.sx * (t.long ? 1 : 0.33), z = s.sz * (t.long ? 0.3 : 0.33);
      g.at(x, z, Math.atan2(s.sx * (t.long ? 0 : 1), s.sz) + (R() - 0.5) * 0.4, () => tableMeal(g, L, R, L.trays[(i + j) % 4]));
      g.set(1.25);
    });
    tableClutter(g, L, t, seatsOf(t, i), R);
  }, FLOOR);
}

/** Stack of steel kegs. */
function kegs(g: Geo, L: Look, x: number, z: number, n: number, seed: number) {
  for (let i = 0; i < n; i++) {
    const lv = i >= 4 ? 1 : 0, o = lv ? 0.9 : i * 0.42;
    g.lathe(L.keg, [[0.19, 0], [0.2, 0.18], [0.185, 0.2], [0.2, 0.22], [0.2, 0.38], [0.185, 0.4], [0.2, 0.42], [0.2, 0.58], [0.17, 0.6], [0.16, 0.55], [0, 0.55]], x + o + (jit(seed + i) - 0.5) * 0.04, lv * 0.6, z + (jit(seed * 3 + i) - 0.5) * 0.06, 10);
  }
}

/** Low open octagonal drinks kiosk: mosaic and green-tiled counter, dark green fascia with lit lettering, panelled parapet. */
function kiosk(g: Geo, L: Look) {
  const r = KIOSK, hw = r * T, core = 2.2, f = r + 0.2, fw = f * T, y0 = 2.75, y1 = 3.5, y2 = 4.3;
  g.at(KIOSK_X, 0, 0, () => {
    g.set(1.2);
    g.band(L.black, r - 0.06, 0, r - 0.06, 0.95);
    g.band(L.topGrey, r + 0.1, 1.0, r - 0.6, 1.0);
    g.band(L.topGrey, r + 0.1, 0.94, r + 0.1, 1.0);
    g.band(L.kitchen, core, 0, core, y0);
    g.set(1.0); g.opoly(L.kioskGreen, Array.from({ length: 8 }, (_, i): P3 => { const a = ((i + 0.5) * Math.PI) / 4, q = f / Math.cos(Math.PI / 8); return [Math.sin(a) * q, y0, Math.cos(a) * q]; }), [0, -1, 0]);
    g.set(1.2); g.band(L.kioskGreen, f, y0, f, y1);
    g.set(0.5); g.band(L.strip, f + 0.01, y1, f + 0.01, y1 + 0.04);
    g.set(1.3); g.band(L.panel, f - 0.04, y1 + 0.04, f - 0.04, y2);
    g.band(L.wood, f + 0.02, y2, f + 0.02, y2 + 0.08); g.band(L.wood, f + 0.02, y2 + 0.08, f - 0.2, y2 + 0.08); g.band(L.wood, f - 0.2, y2 + 0.08, f - 0.2, y1);
    g.set(0.6); g.ngon(L.stallRoof, f - 0.2, y1 + 0.1);
    for (let k = 0; k < 8; k++) g.at(0, 0, faceRot(k), () => {
      const R = stallRand(7000 + k);
      // counter: fine mosaic between green tiled piers
      g.set(1.3);
      g.set(0.9, 1, 0.5); g.rectZ(L.heroTile, -hw + 0.03, hw - 0.03, 0.12, 0.9, r - 0.04, fitUV('mosaic', (2 * hw) / 0.78, (k % 3) / 2)); g.set(1.3);
      for (const s of [-1, 1]) g.box(L.greenTile, s > 0 ? hw - 0.5 : -hw + 0.02, 0.1, r - 0.05, s > 0 ? hw - 0.02 : -hw + 0.5, 0.94, r - 0.01, 'yz');
      g.box(L.dark, -hw, 0.88, r - 0.05, hw, 0.94, r, 'z');
      g.blk(L.kioskGreen, hw - 0.02, 0, r - 0.06, 0.12, y0, 0.12, 'yY');
      // back bar
      const cw = core * T;
      heroKiosk(g, L, core, cw, r, y0, k);
      // hanging menus
      for (const s of [-1, 1]) {
        const x = s * 0.78;
        lightbox(g, L, x - 0.62, x + 0.62, 2.0, 2.6, r - 0.25, (k + (s > 0 ? 1 : 0)) % 3 === 0 ? ownMenuUV(12) : menuUV((k + (s > 0 ? 1 : 0)) % 3 === 1 ? 7 : 6), 0.95, 0.06);
        g.set(1); g.rectZ(L.black, x - 0.65, x + 0.65, 1.97, 2.63, r - 0.31); g.blk(L.black, x, 2.6, r - 0.28, 0.03, 0.15, 0.03, 'yY');
      }
      // kegs, cartons and drinks shelving on the floor in front, where there is room
      const room = edgeDist(g.wx(0, r + 0.8), g.wz(0, r + 0.8)) > 2.2;
      if (room) {
        g.set(1.25);
        if (k % 3 === 0) kegs(g, L, -1.5, r + 0.4, 5, k);
        else if (k % 3 === 1) {
          g.soft(L.black, 0.1, 0, r + 0.12, 1.4, 0.92, r + 0.45, 'Z', 0.15);
          g.set(0.6);
          g.rectZ(L.heroGlow, 0.16, 0.73, 0.1, 0.86, r + 0.44, heroUV('chiller', 0.1, 0.2, 0.9, 0.7)); g.rectZ(L.heroGlow, 0.77, 1.34, 0.1, 0.86, r + 0.44, heroUV('chiller', 0.1, 0.4, 0.9, 0.9));
          g.set(1.25); g.rectZ(L.black, 0.1, 1.4, 0, 0.92, r + 0.43);
          kegs(g, L, -1.4, r + 0.4, 3, k);
        } else heroLoose(g, L, 'stock', 0.9, 0, r + 0.45, R);
      }
      g.set(0.7); g.box(L.strip, -1.2, y0 - 0.03, r - 0.9, 1.2, y0, r - 0.84, 'Y');
      // lit lettering on the fascia
      if (k % 2 === 0 || k === 1 || k === 5) { g.set(1.1, 1, 1); g.rectZ(L.sign, -1.3, 1.3, y0 + 0.05, y1 - 0.05, f + 0.02, signUV(KIOSK_SIGN + (k % 2))); }
      // parapet panels and bunting
      g.set(1.3);
      const n = 5, pw = (2 * fw) / n;
      for (let i = 0; i <= n; i++) g.blk(L.wood, -fw + Math.min(2 * fw - 0.05, Math.max(0.05, i * pw)), y1 + 0.04, f - 0.02, 0.08, y2 - y1 - 0.04, 0.06, 'yYz');
      for (const y of [y1 + 0.1, y2 - 0.1]) g.box(L.wood, -fw, y, f - 0.05, fw, y + 0.06, f, 'z');
      for (let sw = 0; sw < 2; sw++) {
        const a = -fw + sw * fw, sag = (t: number) => y2 - 0.08 - 0.3 * Math.sin(t * Math.PI);
        g.tube(L.black, [0, 0.25, 0.5, 0.75, 1].map((t): P3 => [a + t * fw, sag(t), f + 0.05]), 0.01, 3);
        for (let i = 0; i < 7; i++) {
          const t0 = (i + 0.1) / 7, t1 = (i + 0.9) / 7, tm = (t0 + t1) / 2;
          const j = jit(k * 31 + sw * 7 + i);
          g.opoly(L.bunting[(i + k) % 4], [[a + t0 * fw, sag(t0), f + 0.06], [a + tm * fw + (j - 0.5) * 0.05, sag(tm) - 0.22 - j * 0.04, f + 0.06 + j * 0.06], [a + t1 * fw, sag(t1), f + 0.06]], [0, 0, 1]);
        }
      }
    });
  }, FLOOR);
}

function pendant(g: Geo, L: Look, x: number, y: number, z: number, top: number) {
  g.set(1);
  g.blk(L.dark, x, y + 0.3, z, 0.025, top - y - 0.3, 0.025, 'yY');
  g.lathe(L.iron, [[0.2, 0.18], [0.08, 0.36]], x, y, z, 8);
  g.set(0.85 + 0.25 * jit(x + z * 3));
  g.lathe(L.bulb, [[0, -0.06], [0.11, -0.02], [0.14, 0.06], [0.12, 0.2]], x, y, z, 8);
}
function fan(g: Geo, L: Look, x: number, y: number, z: number, ph: number) {
  g.set(1);
  g.blk(L.fan, x, y, z, 0.1, RIDGE - 0.3 - y, 0.1, 'yY');
  g.lathe(L.fan, [[0, -0.2], [0.25, -0.1], [0.25, 0.1], [0, 0.15]], x, y, z, 8);
  for (let i = 0; i < 6; i++) g.at(x, z, ph + (i * Math.PI) / 3, () => g.opoly(L.fan, [[0.2, y - 0.02, -0.1], [2.1, y - 0.04, -0.12], [2.1, y + 0.04, 0.12], [0.2, y + 0.02, 0.1]], [0, -1, 0]));
}

function overhead(g: Geo, L: Look) {
  for (const [x, y, z, top] of LAMPS) pendant(g, L, x, y, z, top);
  FANS.forEach(([x, y, z], k) => fan(g, L, x, y, z, k));
  for (const t of TROUGHS) g.at(t.x, t.z, t.rot, () => {
    g.set(1); g.bevel(L.pot, -t.w / 2, -0.1, -t.d / 2, t.w / 2, 0.55, t.d / 2, 0.04);
    g.set(0.6); g.rectY(L.dark, -t.w / 2 + 0.07, t.w / 2 - 0.07, -t.d / 2 + 0.07, t.d / 2 - 0.07, 0.56);
  }, FLOOR);
  for (let k = 0; k < 8; k++) g.at(0, 0, faceRot(k), () => {
    const route = isRoute(k);
    if (!route) g.at(0, COLLINE - 0.3, Math.PI, () => {
      g.set(1); g.rectZ(L.sign, -0.4, 0.4, E - 2.05, E - 1.65, 0.02, exitUV());
      g.box(L.black, -0.42, E - 2.07, -0.04, 0.42, E - 1.63, 0.01, '');
      for (const x of [-0.3, 0.3]) g.blk(L.black, x, E - 1.63, 0, 0.02, 0.6, 0.02, 'yY');
    });
    for (const s of [-1, 1]) {
      // fine louvred screen under the outer tie
      const u0 = route ? Math.abs(GATES[k][s < 0 ? 0 : 1]) + 0.3 : colU(k) + 0.2, u1 = COLLINE * T - 0.2;
      if (u1 - u0 > 1.5) {
        const a = Math.min(s * u0, s * u1), b = Math.max(s * u0, s * u1), y = E - 1.15, h = 0.7;
        g.set(1.2);
        g.box(L.screen, a, y, COLLINE - 0.04, b, y + 0.05, COLLINE + 0.04, ''); g.box(L.screen, a, y + h, COLLINE - 0.04, b, y + h + 0.05, COLLINE + 0.04, '');
        for (let yy = y + 0.1; yy < y + h - 0.05; yy += 0.12) g.opoly(L.screen, [[a, yy, COLLINE + 0.05], [b, yy, COLLINE + 0.05], [b, yy + 0.07, COLLINE - 0.05], [a, yy + 0.07, COLLINE - 0.05]], [0, 0.8, 0.6]);
        const n = Math.max(1, Math.round((b - a) / 2.2));
        for (let i = 0; i <= n; i++) g.blk(L.screen, a + ((b - a) * i) / n, y, COLLINE, 0.04, i % 2 || i === 0 ? h + 1.4 : h, 0.06, 'yY');
      }
      // two strings of festoon lights along each bay
      for (const [d, drop, sag, ph] of [[34.3, 0.6, 0.25, 0], [COLLINE - 0.5, 2.1, 0.35, 1.7]]) {
        g.set(1);
        const fy = (u: number) => E - drop - sag * Math.sin(((u - 6.5 + ph) / 3.5) * Math.PI) ** 2;
        let wire: P3[] = [];
        const hang = () => { if (wire.length > 1) g.tube(L.black, wire, 0.012, 3); wire = []; };
        for (let n = 0; n <= 20; n++) {
          const u = 6.5 + n * 0.35, y = fy(u);
          if (edgeDist(g.wx(s * u, d), g.wz(s * u, d)) < 0.8) { hang(); continue; }
          if (n % 2 === 0 || !wire.length) wire.push([s * u, y + 0.06, d]);
          g.set(0.75 + 0.4 * jit(k * 50 + n + s));
          g.lathe(L.festoon, [[0, -0.08], [0.075, 0], [0, 0.08]], s * u, y, d, 4);
        }
        hang();
      }
    }
  });
}

function far(g: Geo, L: Look) {
  for (const s of STALLS) g.at(s.x, s.z, s.rot, () => {
    const hw = s.w / 2, hd = s.d / 2, id = s.id;
    g.set(0.85); g.box(L.stallWall, -hw, 0, -hd, hw, 3.55, hd - 0.1, 'yZY');
    g.set(0.6); g.rectY(L.stallRoof, -hw, hw, -hd, hd, 3.55);
    g.set(0.8); g.rectY(L.kitchen, -hw, hw, -hd, hd, OPEN);
    g.set(1); g.rectZ(L.back, -hw, hw, 0.9, OPEN, -hd + 0.6, backUV([0, 1, 3][id % 3], (2 * hw) / (OPEN - 0.9)));
    counter(g, L, -hw, hw, hd, id, false);
    g.blk(L.food[id % 4], -hw * 0.4, 0.98, hd - 0.3, 1.0, 0.15, 0.35);
    g.set(1); g.box(L.grey, -hw, OPEN, hd - 0.1, hw, TOPY, hd + 0.05, 'zZ');
    g.set(1); g.rectZ(L.sign, -hw + 0.1, hw - 0.1, OPEN + 0.08, 2.82, hd + 0.08, stripUV(stripFor((id * 5) % N_SIGNS)));
    g.rectZ(L.sign, -1.4, 1.4, 3.1, 3.8, hd + 0.08, signUV((id * 5) % N_SIGNS));
    g.set(1.1); g.rectZ(L.mansard[Math.floor(id / 3) % 3], -hw, hw, OPEN, TOPY, hd + 0.05);
    if (!s.out) g.rectZ(L.alu, -hw, hw, TOPY + 0.1, TOPY + 0.6, hd - 0.3);
    if (s.out) awning(g, L, -hw + 0.08, hw - 0.08, OPEN + 0.02, hd + 0.1, 0.75, 0.12);
  }, FLOOR);
  const r = KIOSK, f = r + 0.2;
  g.push(KIOSK_X, 0, 0);
  g.set(1.3); g.band(L.mosaic, r, 0, r, 1.0); g.band(L.topGrey, r + 0.1, 1.0, r - 0.6, 1.0);
  g.set(1.2); g.band(L.kitchen, 2.2, 0, 2.2, 2.77); g.band(L.kioskGreen, f, 2.77, f, 3.52);
  g.set(0.5); g.band(L.strip, f, 3.52, f, 3.56);
  g.set(1.3); g.band(L.panel, f - 0.04, 3.56, f - 0.04, 4.4); g.ngon(L.stallRoof, f, 4.35);
  for (let k = 0; k < 8; k++) g.at(0, 0, faceRot(k), () => {
    g.set(1.2); g.blk(L.kioskGreen, r * T, 1, r - 0.06, 0.12, 1.8, 0.12, 'yY');
    g.set(1); g.rectZ(L.sign, -1.4, 1.4, 2.02, 2.62, r - 0.25, stripUV(0));
    if (k % 2 === 0 || k === 1 || k === 5) { g.set(1.1, 1, 1); g.rectZ(L.sign, -1.3, 1.3, 2.82, 3.47, f + 0.02, signUV(KIOSK_SIGN + (k % 2))); }
  });
  g.pop();
  for (const c of CORES) {
    g.set(0.6); g.opoly(L.stallRoof, c.map(([x, z]): P3 => [x, FLOOR + 3.5, z]), [0, 1, 0]);
    g.set(0.8);
    c.forEach((a, i) => { const b = c[(i + 1) % c.length]; g.opoly(L.stallWall, [[a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], 3.52, b[1]], [a[0], 3.52, a[1]]], [a[0] + b[0], 0, a[1] + b[1]]); });
  }
  for (const t of TABLES) g.at(t.x, t.z, t.rot, () => {
    const w = t.long ? 0.8 : 0.42;
    g.set(1.25); g.box(!t.long && octDist(t.x, t.z) < 17 ? L.terrazzo : L.walnut, -w, 0.72, -0.4, w, 0.78, 0.4);
    g.blk(L.black, 0, 0, 0, 0.1, 0.72, 0.1, 'yY');
    for (const z of [-0.7, 0.7]) g.blk(L.stools[t.tone], 0, 0, z, t.long ? 1.1 : 0.32, 0.52, 0.32);
  }, FLOOR);
  for (const t of TROUGHS) g.at(t.x, t.z, t.rot, () => { g.set(1); g.box(L.pot, -t.w / 2, 0, -t.d / 2, t.w / 2, 0.55, t.d / 2); });
  for (const [x, y, z] of LAMPS) { g.set(1); g.lathe(L.bulb, [[0, -0.06], [0.16, 0.06], [0, 0.22]], x, y, z, 4); }
}
