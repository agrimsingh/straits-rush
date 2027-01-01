/** Signage over the fare gates and the furnishing of the hall around them. */
import type { UV } from '../../../kit/atlas';
import { M, type Build, type Group } from '../../../kit/build';
import { bevelBox } from '../../../kit/bevel';
import { FX, aed, alarm, bevelColumn, extinguisher, grille, helpPoint, plate, queuePosts, rodCamera, serviceDoor } from '../../../kit/fixtures';
import { P, type MeshBuf, type Surf } from '../../../kit/mesh';
import { FE, FW, LIGHT, PI, S, exitLampAt, glow, hang, paintF, print, upQuad } from '../common';
import { standMap, wayH, waySign, type Way } from '../signs';
import { F, gfx, plaster, timber } from './finish';
import { At, cavity, front, hangGfx, lamp, lightbox, pierced, shade } from './parts';
import { GFX, boardH } from './sheet';

const satin: Surf = { c: 0xb8babd, r: 0.36, m: 0.75 };
const body: Surf = { c: 0x6e7c88, r: 0.42, m: 0.3 }, faceplate: Surf = { c: 0x9aa4ac, r: 0.38, m: 0.4 };
const bezel: Surf = { c: 0x1c1e22, r: 0.3 }, mouth: Surf = { c: 0x0c0c0d, r: 0.8 };
const clear: Surf = { c: 0x3a4a4a, r: 0.05, e: 0.08 * 8 };

/** Slot with a raised bezel and a dark mouth, standing on a face at depth z. */
function slot(o: MeshBuf, x: number, y: number, z: number, w: number, h: number, lip: Surf = bezel, led?: Surf) {
  const b = 0.018;
  pierced(o, lip, x - w / 2 - b, y - h / 2 - b, x + w / 2 + b, y + h / 2 + b, z, z + 0.022, [[x - w / 2, y - h / 2, x + w / 2, y + h / 2, 0.018]], mouth);
  if (led) o.box(led, x - w / 2, y + h / 2 + 0.004, z + 0.022, x + w / 2, y + h / 2 + 0.012, z + 0.025, 'z');
}
/** Keypad of raised keys on a plate. */
function keypad(o: MeshBuf, x: number, y: number, z: number) {
  o.box(bezel, x - 0.065, y, z - 0.08, x + 0.065, y + 0.012, z + 0.08, 'y');
  for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) o.cbox(satin, x + (i - 1) * 0.036, y + 0.012, z + (j - 1.5) * 0.034, 0.026, 0.008, 0.024);
}

/** One top-up kiosk: a slim pedestal under a head with a recessed screen, card reader and slots. */
function kiosk(o: MeshBuf, c: number, z: number) {
  const w = 0.3, f = z + 0.34;
  o.box(M.skirt, c - w + 0.04, 0, z, c + w - 0.04, 0.1, f - 0.06, 'yz');
  // pedestal with a service door and a receipt pocket
  pierced(o, satin, c - w + 0.02, 0.1, c + w - 0.02, 0.98, z, f - 0.03, [[c - 0.1, 0.8, c + 0.1, 0.88, 0.1]], S.dark, 'yz');
  o.box(S.dark, c - 0.22, 0.18, f - 0.03, c + 0.22, 0.66, f - 0.027, 'z');
  bevelBox(o, satin, c - 0.212, 0.188, f - 0.03, c + 0.212, 0.652, f - 0.022, 0.004, 'z');
  o.box(bezel, c + 0.15, 0.4, f - 0.022, c + 0.17, 0.46, f - 0.012, 'z');
  // head
  const sx0 = c - 0.2, sx1 = c + 0.2, sy0 = 1.27, sy1 = 1.57;
  pierced(o, body, c - w, 0.98, c + w, 1.74, z, f, [[sx0, sy0, sx1, sy1, 0.06]], bezel);
  o.panel(gfx(0.85), c, (sy0 + sy1) / 2, f - 0.056, 0.38, 0.285, 0, GFX.kioskScreen);
  bevelBox(o, body, c - w - 0.01, 1.74, z, c + w + 0.01, 1.79, f + 0.05, 0.015, 'z'); // hood over the screen
  o.floor(lamp(0xe8f2ff, 1.2), c - 0.2, f + 0.01, c + 0.2, f + 0.03, 1.738, true);
  o.panel(gfx(0.25), c, 1.655, f + 0.004, 0.3, 0.09, 0, GFX.topUp);
  // lower control strip: card slot, note slot, speaker
  o.box(faceplate, c - 0.26, 1.06, f, c + 0.26, 1.23, f + 0.008, 'z');
  slot(o, c - 0.13, 1.14, f + 0.008, 0.1, 0.014, bezel, { c: 0x40e080, p: P.glow, e: 1.5 });
  slot(o, c + 0.1, 1.14, f + 0.008, 0.14, 0.02);
  // shelf carrying the contactless reader and keypad
  bevelBox(o, S.dark, c - 0.28, 0.98, f - 0.04, c + 0.28, 1.03, f + 0.2, 0.012, 'z');
  o.tube(bezel, [c - 0.12, 1.03, f + 0.1], [c - 0.12, 1.06, f + 0.1], 0.085, 14, true, 0.075);
  o.disc({ c: 0x3a9ae0, p: P.glow, e: 1.2 }, c - 0.12, 1.063, f + 0.1, 0.06, 14, false, 0.048);
  keypad(o, c + 0.13, 1.03, f + 0.1);
}

/** Bank of top-up kiosks set in a stainless alcove under a lit header. */
export function ticketMachines(B: Build, x: number, y: number, z: number, rot: number, n: number) {
  const A = new At(B, x, y, z, rot), p = 1.15, w = n * p + 0.7, hw = w / 2, D = 0.62, H = 2.5;
  A.draw((o) => {
    // alcove: back, cheeks and canopy
    cavity(o, satin, [-hw, 0, 0.04], [hw, 0, 0.04], [hw, H, 0.04], [-hw, H, 0.04], [0.6, 0.55, 0.6, 0.55], 0.35, 0.8);
    for (let i = 1; i < n; i++) { const s = (i - n / 2) * p; o.box(S.dark, s - 0.006, 0, 0.04, s + 0.006, H, 0.046, 'yYz'); }
    for (const s of [-1, 1]) {
      bevelBox(o, satin, s * hw, 0.12, 0, s * (hw + 0.14), H + 0.45, D, 0.015, 'yYz');
      o.box(M.skirt, s * hw, 0, 0, s * (hw + 0.14), 0.12, D, 'yYz');
    }
    bevelBox(o, satin, -hw, H, 0, hw, H + 0.45, D, 0.015, 'xXz');
    const sw = Math.min(w - 0.2, 3.4);
    o.box({ c: 0x2a86a8, r: 0.4, e: 0.75 }, -hw + 0.02, H + 0.05, D, hw - 0.02, H + 0.4, D + 0.006, 'z');
    o.panel(gfx(0.9), 0, H + 0.225, D + 0.01, sw, sw / 10, 0, GFX.kioskHead);
    o.floor(lamp(0xf0f6ff, 2.2), -hw + 0.15, D - 0.2, hw - 0.15, D - 0.12, H - 0.005, true);
    for (let i = 0; i < n; i++) kiosk(o, (i - (n - 1) / 2) * p, 0.04);
    o.panel(print, -hw + 0.2, 1.5, 0.048, 0.24, 0.32, 0, plate(B.atlas, 'rules'));
  });
  A.solid(-hw - 0.14, 0, hw + 0.14, 0.6, 2.4, null);
  A.block(-hw, -0.1, -0.2, hw, 1.7, 0.3);
  A.block(-hw - 0.1, H + 0.05, -0.2, hw + 0.1, H + 0.4, D - 0.05);
  A.light(-hw + 0.4, 0.75, hw - 0.4, 0.75, 2.35, 1.3, LIGHT, 4, 0.4);
}

/** Cash machine in a blue surround, with a recessed screen, keypad shelf and slots. */
export function cashMachine(B: Build, x: number, y: number, z: number, rot: number) {
  const A = new At(B, x, y, z, rot), blue = paintF(0x1e3c80, 0.4, 0.1), f = 0.5;
  A.draw((o) => {
    o.box(M.skirt, -0.52, 0, 0, 0.52, 0.1, f - 0.04, 'yz');
    pierced(o, blue, -0.55, 0.1, 0.55, 2.3, 0, f, [[-0.4, 0.95, 0.4, 1.85, 0.2]], { c: 0x8a8e94, r: 0.4, m: 0.5 }, 'yz');
    o.panel(gfx(0.9), 0, 2.08, f + 0.005, 0.88, 0.22, 0, GFX.atmHead);
    o.floor(lamp(0xe8f0ff, 1.6), -0.3, f - 0.1, 0.3, f - 0.05, 1.845, true);
    const k = f - 0.2;
    pierced(o, satin, -0.38, 0.95, 0.38, 1.8, k, k + 0.06, [[-0.3, 1.25, 0.06, 1.52, 0.04], [-0.28, 1.04, -0.02, 1.12, 0.05]], bezel, 'xXyYz');
    o.panel(gfx(0.9), -0.12, 1.385, k + 0.024, 0.34, 0.255, 0, GFX.atmScreen);
    slot(o, 0.22, 1.42, k + 0.06, 0.1, 0.016, bezel, { c: 0x40e080, p: P.glow, e: 1.5 });
    slot(o, 0.22, 1.28, k + 0.06, 0.1, 0.012);
    bevelBox(o, satin, -0.4, 0.92, k, 0.4, 0.97, f + 0.14, 0.012, 'z');
    keypad(o, -0.12, 0.97, f + 0.03);
  });
  A.solid(-0.55, 0, 0.55, f, 2.3, null);
  A.block(-0.5, -0.1, -0.2, 0.5, 2.25, 0.25);
}

/** Opening the ticket office needs in its wall: [centre x, width, height]. */
export const OFFICE: [number, number, number] = [-14.3, 3.6, 3.0];

/** Ticket office behind an opening in the wall: a staffed window onto a shallow room and a shuttered second counter. */
export function ticketOffice(B: Build, x: number, y: number, z: number, rot: number) {
  const A = new At(B, x, y, z, rot), [, W, H] = OFFICE, hw = W / 2, D = 2.4, R = 2.9, clad = S.wall;
  const wall = plaster(0xcfcac0), top: Surf = { c: 0x2c2d30, r: 0.25 };
  const wins: [number, number, number, number][] = [[-1.55, 1.05, -0.2, 2.4], [0.2, 1.05, 1.55, 2.4]];
  A.shell(-hw - 0.3, hw + 0.3, D, R, S.tiles, wall, plaster(0xc4c2bc));
  A.draw((o) => {
    // cladding around the two windows, with deep reveals
    front(o, clad, -hw, 0, hw, H, 0, wins);
    o.box(M.skirt, -hw, 0, 0, hw, 0.12, 0.015, 'yz');
    o.wall(shade(wall, 0.8), hw + 0.3, -0.2, -hw - 0.3, -0.2, 0, 1.05);
    for (const [a, b] of [[-hw - 0.3, -1.55], [-0.2, 0.2], [1.55, hw + 0.3]]) o.wall(shade(wall, 0.8), b, -0.2, a, -0.2, 1.05, R);
    for (const [a, b, c, d] of wins) {
      o.wall(shade(wall, 0.8), c, -0.2, a, -0.2, d, R);
      cavity(o, satin, [a, b, 0], [a, b, -0.2], [a, d, -0.2], [a, d, 0], [0.7, 1, 0.7, 1], 0.1);
      cavity(o, satin, [c, b, -0.2], [c, b, 0], [c, d, 0], [c, d, -0.2], [0.7, 1, 0.7, 1], 0.1);
      cavity(o, shade(satin, 0.8), [a, d, -0.2], [c, d, -0.2], [c, d, 0], [a, d, 0], [1, 0.7, 1, 0.7], 0.1);
      for (const e of [a - 0.05, c]) bevelBox(o, satin, e, b, 0, e + 0.05, d + 0.05, 0.03, 0.008, 'z');
      bevelBox(o, satin, a, d, 0, c, d + 0.05, 0.03, 0.008, 'z');
      lightbox(o, GFX.officeHead, (a + c) / 2, 2.7, 0, 1.3, 0.26, 0.9, 0.07);
      // counter through the opening
      bevelBox(o, top, a - 0.08, 1.0, -0.75, c + 0.08, 1.05, 0.32, 0.01, '');
    }
    // shuttered counter on the left: modelled slats in side channels
    const [a, b, c, d] = wins[0];
    o.wall(S.dark, a, -0.12, c, -0.12, b, d);
    for (let v = b + 0.02; v < d - 0.03; v += 0.065) {
      o.quad(satin, [a, v, -0.1], [c, v, -0.1], [c, v + 0.03, -0.085], [a, v + 0.03, -0.085]);
      o.quad(shade(satin, 0.7), [a, v + 0.03, -0.085], [c, v + 0.03, -0.085], [c, v + 0.065, -0.105], [a, v + 0.065, -0.105]);
    }
    o.box(S.dark, a, b, -0.12, c, b + 0.05, -0.07);
    // staffed counter on the right
    const [e, , g] = wins[1], m = (e + g) / 2;
    o.box(satin, e, 1.16, -0.13, g, 1.19, -0.1); // lower rail of the glazing
    o.box(satin, m - 0.25, 1.05, -0.3, m + 0.25, 1.065, 0.12, 'y'); // pass-through tray
    o.tube(satin, [m, 1.55, -0.13], [m, 1.55, -0.1], 0.09, 14, true); o.tube(bezel, [m, 1.55, -0.1], [m, 1.55, -0.097], 0.06, 12, true);
    o.panel(print, e + 0.25, 1.6, -0.105, 0.3, 0.4, 0, plate(B.atlas, 'sheet'));
    o.panel(print, g - 0.22, 1.95, -0.105, 0.27, 0.36, 0, plate(B.atlas, 'rules'));
    // monitor, keyboard and papers on the desk
    o.at(g - 0.4, 1.05, -0.5, 0.5, () => {
      o.cbox(bezel, 0, 0, 0, 0.2, 0.015, 0.16); o.cbox(bezel, 0, 0, 0, 0.04, 0.12, 0.03);
      bevelBox(o, bezel, -0.24, 0.1, -0.02, 0.24, 0.4, 0.02, 0.008, '');
      o.panel(gfx(0.8), 0, 0.25, -0.024, 0.44, 0.27, PI, GFX.kioskScreen);
    });
    o.cbox(bezel, m - 0.05, 1.05, -0.55, 0.4, 0.02, 0.14);
    o.cbox(FX.white, e + 0.25, 1.05, -0.5, 0.22, 0.04, 0.3);
    o.cbox({ c: 0x3a5a8a, r: 0.6 }, e + 0.27, 1.09, -0.5, 0.2, 0.03, 0.28);
    // chair
    o.at(m - 0.15, 0, -1.25, 0.4, () => {
      o.cyl(bezel, 0, 0.05, 0, 0.03, 0.4, 6);
      for (let i = 0; i < 5; i++) { const t = i * 1.2566; o.tube(bezel, [0, 0.08, 0], [Math.cos(t) * 0.28, 0.05, Math.sin(t) * 0.28], 0.02, 4); }
      bevelBox(o, { c: 0x2e3440, r: 0.9 }, -0.24, 0.44, -0.23, 0.24, 0.52, 0.23, 0.03, '');
      bevelBox(o, { c: 0x2e3440, r: 0.9 }, -0.22, 0.6, -0.27, 0.22, 1.15, -0.2, 0.03, '');
    });
    // back of the room: cabinets, shelving with binders, a door and a clock
    const bz = -D;
    bevelBox(o, timber(0x9a7a58), -0.2, 0, bz, hw + 0.2, 0.9, bz + 0.45, 0.01, 'yz');
    for (let i = 0; i < 3; i++) o.box(S.dark, 0.5 + i * 0.55, 0.05, bz + 0.45, 0.51 + i * 0.55, 0.85, bz + 0.455, 'z');
    pierced(o, FX.grey, 0.5, 1.15, 1.9, 2.35, bz, bz + 0.32, [[0.54, 1.19, 1.86, 1.73, 0.28], [0.54, 1.77, 1.86, 2.31, 0.28]], { c: 0x8a8a86, r: 0.6 });
    const cols = [0x2a4a7a, 0x7a2a2a, 0xc8c4b8, 0x3a5a4a, 0x2a2c30, 0xb08a3a];
    for (const v of [1.19, 1.77]) for (let i = 0; i < 15; i++) {
      if ((i + (v > 1.5 ? 3 : 0)) % 7 === 5) continue;
      const h = 0.28 + ((i * 7) % 3) * 0.02; o.box({ c: cols[(i * 5 + (v > 1.5 ? 2 : 0)) % 6], r: 0.6 }, 0.58 + i * 0.085, v, bz + 0.06, 0.645 + i * 0.085, v + h, bz + 0.28, 'yz');
    }
    o.box(S.dark, -1.5, 0, bz, -0.5, 2.15, bz + 0.03, 'yz'); o.box(timber(0x8a6a4c), -1.45, 0, bz, -0.55, 2.1, bz + 0.05, 'yz');
    o.box(satin, -0.75, 1.0, bz + 0.05, -0.62, 1.03, bz + 0.1);
    o.panel(gfx(0.2), 0.1, 1.6, bz + 0.01, 0.5, 0.75, 0, GFX.timetable);
    o.tube(bezel, [0.1, 2.4, bz], [0.1, 2.4, bz + 0.04], 0.16, 16, true); o.tube(FX.white, [0.1, 2.4, bz + 0.04], [0.1, 2.4, bz + 0.045], 0.14, 16, true);
    o.box(bezel, 0.095, 2.4, bz + 0.045, 0.105, 2.51, bz + 0.05); o.box(bezel, 0.1, 2.395, bz + 0.045, 0.18, 2.405, bz + 0.05);
    for (const c2 of [-0.9, 0.9]) o.floor(lamp(0xfff2e0, 2.4), c2 - 0.5, -1.5, c2 + 0.5, -1.2, R - 0.01, true);
  });
  A.glass((g) => g.wall(clear, wins[1][0], -0.115, wins[1][2], -0.115, 1.19, 2.4));
  A.solid(-hw, -D, hw, 0.3, 3, null);
  A.block(-hw, -0.1, -0.2, hw, 0.98, -0.02);
  A.block(-hw, 2.42, -0.2, hw, 3.9, 0);
  A.block(-1.55, 1.05, -0.14, -0.2, 2.4, -0.06);
  A.light(-1, -1.3, 1.2, -1.3, 2.6, 2.6, [1, 0.94, 0.86], 4.5, 0.3);
}

/** Wall-mounted equipment: control cabinet, help point, defibrillator and a timetable. About 3 m wide. */
export function equipment(B: Build, x: number, y: number, z: number, rot: number) {
  const A = new At(B, x, y, z, rot), at = (d: number) => A.T(d, 0);
  A.draw((o) => {
    pierced(o, satin, -1.5, 0.9, -0.8, 1.9, 0, 0.18, [[-1.42, 1.25, -0.88, 1.8, 0.08]], S.dark);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
      const cx = -1.34 + i * 0.125, cy = 1.38 + j * 0.15;
      o.tube(j === 2 ? lamp([0x40d070, 0xffb030, 0x40d070, 0xe04030][i], 1.2) : FX.white, [cx, cy, 0.1], [cx, cy, 0.13], j === 2 ? 0.018 : 0.03, 8, true);
    }
    o.box(S.dark, -1.44, 0.96, 0.18, -0.86, 1.18, 0.184, 'z'); o.box(satin, -1.43, 0.97, 0.18, -0.87, 1.17, 0.192, 'z');
    bevelBox(o, FX.white, -1.4, 2.3, 0, -1.0, 2.6, 0.2, 0.02, 'z');
    lightbox(o, GFX.timetable, 1.2, 1.5, 0, 0.6, 0.9, 0.6, 0.08);
  });
  A.glass((g) => g.wall(clear, -1.42, 0.17, -0.88, 0.17, 1.25, 1.8));
  let [a, b] = at(-0.4); helpPoint(B, a, y, b, rot);
  [a, b] = at(0.15); aed(B, a, y, b, rot);
  [a, b] = at(0.62); alarm(B, a, y, b, rot);
  [a, b] = at(0.4); grille(B, a, y + 2.9, b, rot, 1.6, 0.4);
}

/** Poster on a slim steel stand. */
export function posterStand(B: Build, x: number, y: number, z: number, rot: number, k = 0) {
  B.sub(x, y, z, rot, (o) => {
    const uv = [GFX.notice2, GFX.notice1, GFX.timetable][k % 3], h = 1.0, c = 1.25;
    bevelBox(o, S.dark, -0.25, 0, -0.2, 0.25, 0.03, 0.2, 0.01);
    for (const s of [-0.15, 0.15]) o.cyl(S.steel, s, 0.03, 0, 0.015, c, 6);
    bevelBox(o, S.steel, -0.37, c - h / 2 - 0.03, -0.02, 0.37, c + h / 2 + 0.03, 0.02, 0.01, '');
    o.panel(gfx(0.3), 0, c, 0.024, 0.67, h, 0, uv); o.panel(gfx(0.3), 0, c, -0.024, 0.67, h, PI, uv);
  });
  B.walk.solid(x - 0.3, y, z - 0.2, x + 0.3, y + 1.8, z + 0.2);
}

/** Granite pier carrying a lit direction plate. */
export function pier(B: Build, x: number, y: number, z: number, h: number, rot: number, uv: UV = GFX.liftU, s = 1.2) {
  bevelColumn(B, x, y, z, s, s, h, S.pier);
  B.sub(x, y, z, rot, (o) => {
    lightbox(o, uv, 0, 2.15, s / 2, 1.02, 0.17, 0.9, 0.05, S.dark);
    lightbox(o, GFX.notice2, 0, 1.4, s / 2, 0.5, 0.75, 0.4, 0.05);
  });
}

/** Frosted glass door set in a projecting frame, dimly lit from behind. */
function frostedDoor(o: MeshBuf) {
  const w = 0.62, h = 2.4;
  o.wall(F.frost, -w, 0.03, w, 0.03, 0, h);
  for (const s of [-1, 1]) bevelBox(o, satin, s * w, 0, 0, s * (w + 0.12), h + 0.12, 0.16, 0.012, 'yz');
  bevelBox(o, satin, -w, h, 0, w, h + 0.12, 0.16, 0.012, 'xXz');
  for (const s of [-1, 1]) for (const v of [0.02, h - 0.1]) o.box(satin, s * w, v, 0.03, s * (w - 0.16), v + 0.08, 0.05, 'z');
  o.box(S.dark, -0.2, 1.45, 0.03, 0.2, 1.65, 0.036, 'z'); o.panel(FX.yellow, 0, 1.38, 0.036, 0.4, 0.1, 0);
  o.tube(satin, [0.48, 0.9, 0.1], [0.48, 1.4, 0.1], 0.015, 8, true);
  for (const v of [0.95, 1.35]) o.tube(satin, [0.48, v, 0.03], [0.48, v, 0.1], 0.01, 6);
}

export interface GateLine { z: number; into: 1 | -1; y: number; ceil: number; a: number; b: number; west: number; east: number; back: Way[]; g: Group }

/** Varied, brightly lit signs over a gate line and studded warning strips before it. */
export function gateSigns(B: Build, L: GateLine) {
  const { z, into, y, ceil, a, b } = L, rot = into > 0 ? PI : 0, A = B.atlas;
  // `u` runs left to right as seen from the unpaid side.
  const X = (u: number) => (a + b) / 2 - into * u, front = z - into * 0.9;
  const back = (w: number, h: number) => waySign(A, L.back, Math.round(((L.back.length * 36 + 12) * w) / h));
  const w1 = 2.1, h1 = boardH(3, w1), h2 = boardH(2, w1);
  hangGfx(B, GFX.boardA, X(-3.4), y + 2.45, front, w1, h1, rot, ceil, back(w1, h1), 1.3, glow(1.0));
  hangGfx(B, GFX.boardB, X(3.4), y + 2.6, front, w1, h2, rot, ceil, back(w1, h2), 1.3, glow(1.0));
  hangGfx(B, GFX.arrivals, X(-0.68), y + 2.6, front, 1.2, 0.675, rot, ceil, GFX.infoTv, 1.2);
  hangGfx(B, GFX.promoTv, X(0.68), y + 2.6, front, 1.2, 0.675, rot, ceil, GFX.arrivals, 1.1);
  hangGfx(B, GFX.boardC, X(1.8), y + 2.5, z + into * 5, 1.6, boardH(2, 1.6), rot, ceil, back(1.6, boardH(2, 1.6)), 1.2, glow(1.0));
  // The service centre is on the west side of both gate lines.
  const rows: Way[] = [{ d: into > 0 ? 'r' : 'l', t: 'Passenger Service', i: 'svc' }, { d: 'u', t: 'Lift', i: 'lift' }];
  hang(B, waySign(A, rows), X(-2.2), y + 2.55, z + into * 5, 2.0, wayH(2, 2.0), rot, ceil, waySign(A, L.back), 1.0);
  exitLampAt(B, X(5.3), y + 2.7, z + into * 0.6, rot, ceil);
  for (const s of [-1, 1]) { const c = z + s * 1.6; upQuad(B.o, F.studs, [a, y + 0.008, c + 0.3], [b, y + 0.008, c + 0.3], [b, y + 0.008, c - 0.3], [a, y + 0.008, c - 0.3], undefined, 2.5); }
}

/** Furnishes the walls flanking a gate line. `x0`..`x1` bound the unpaid hall. */
export function gateHall(B: Build, L: GateLine, x0: number, x1: number) {
  const { z, into, y, ceil, west, east, g } = L, out = into > 0 ? PI : 0, H = ceil - y;
  const U = (d: number) => z - into * d, I = (d: number) => z + into * d;
  const mid = (east + x1) / 2, span = x1 - east;
  if (span > 6) {
    // Beside the north gates: kiosks to the east and the ticket office to the west.
    const c = OFFICE[0];
    ticketOffice(B, c, y, z, out);
    extinguisher(B, west - 0.45, y, z, out);
    queuePosts(B, c - 1.6, U(1.7), c + 0.2, U(1.7), y, 3);
    g.spots.push({ p: [c - 0.9, y, U(0.85)], h: out + PI, pose: 'talk' });
    ticketMachines(B, mid, y, z, out, 4);
    g.spots.push({ p: [mid - 0.6, y, U(1.2)], h: out + PI, pose: 'wait' });
    B.sub(x0, y, U(1.6), FE, frostedDoor);
    new At(B, x0, y, U(4.2), FE).draw((o) => lightbox(o, GFX.sysMap, 0, 1.6, 0, 1.6, 1.2, 0.7));
    ticketMachines(B, x0, y, U(8), FE, 3);
    equipment(B, x0, y, U(12.5), FE);
    posterStand(B, x0 + 3.2, y, U(9.2), out + 0.5, 1);
    g.spots.push({ p: [x1 - 1.2, y, U(3.85)], h: FW, pose: 'phone' });
  } else {
    new At(B, mid, y, z, out).draw((o) => { lightbox(o, GFX.sysMap, -0.5, 1.6, 0, 1.4, 1.05, 0.7); lightbox(o, GFX.timetable, 0.85, 1.6, 0, 0.7, 1.05, 0.6); });
    equipment(B, (x0 + west) / 2, y, z, out);
  }
  ticketMachines(B, x1, y, U(5), FW, 3);
  g.spots.push({ p: [x1 - 1.2, y, U(6.15)], h: FW, pose: 'wait' });
  posterStand(B, L.b + 1.0, y, U(2.4), out - 0.3, 0);
  // paid side
  pier(B, 5.6, y, I(8), H, out, into > 0 ? GFX.liftR : GFX.liftU);
  pier(B, -5.2, y, I(8.5), H, out);
  equipment(B, east, y, I(4), FW);
  new At(B, west, y, I(7), FE).draw((o) => { lightbox(o, GFX.sysMap, -0.6, 1.6, 0, 1.6, 1.2, 0.7); lightbox(o, GFX.timetable, 0.9, 1.6, 0, 0.8, 1.2, 0.6); });
  B.onWall(standMap(B.atlas, 1), east, y + 1.55, I(7), 0.8, 1.45, FW, glow(0.7), 0.06);
  serviceDoor(B, west, y, I(10), FE);
  posterStand(B, 6.6, y, I(11), out + 0.2, 2);
  rodCamera(B, -3, ceil, I(3), out, 0.5);
}
