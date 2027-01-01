// Telok Ayer MRT Station, Exit A, 7 Cross Street: a cream frame with dark louvres over an open, recessed walkway,
// a hanging glass transom and the blue station signs. `s` runs west along Cross Street.
import { defineHero, frameOn } from '../../api';
import type { HeroBuilding, HeroFrame, HeroSurface } from '../../api';
import { across, CLEAR, FRAME, fr, Kit, lamp, paint, photo, S, shop, STEEL, washed } from '../sw-mercure-icon/street';
import type { R4 } from '../sw-mercure-icon/street';

const F = frameOn([-470.5, 119.2], [-495.5, 106.3]);
const L = F.len, D = 16.1, TOP = 11, FL = 0.15, SOF = 5.0, HEAD = 3.7, LV0 = 6.3, LV1 = 10.0, PW = 0.8;
const CREAM = '#e6e0d2', WARM = '#ffe6cc', DUSK = '#f4ece6';
const AMB = 0.04, HALL = 0.6;

const clad = (t: string, g: number, o: Partial<HeroSurface> = {}) => washed(t, CREAM, AMB * g, DUSK, { age: 0.12, weather: 0.15, ...o });
const M = {
  wall: clad('wall', 1.1),
  pier: clad('pier', 1.2, { glowColor: WARM }),
  pierS: clad('pier', 0.9, { glowColor: WARM }),
  beam: clad('wall', 1.6, { glowColor: WARM }),
  back: clad('back', 1.0, { tint: '#dcd4c2', glowColor: WARM }),
  trim: paint('#cfc9bc', { glow: AMB * 0.3, glowColor: WARM }),
  louv: S('paint', '#44484f', { sculpt: 'louv', wear: 0, bounce: 0.4, glow: 0.03, glowColor: '#e4e8f4' }),
  soff: photo('soff', 1.4, '#b8b4aa'),
  floor: photo('floor', 1.3, '#4a4a4c'),
  door: S('paint', '#cfc2a8', { sculpt: 'door', wear: 0, glow: AMB, glowColor: '#ffffff' }),
  kerb: S('granite', '#5a5a5c', { rough: 0.6, glow: 0.04, glowColor: WARM }),
  roof: S('roof', '#8a8882', { wear: 0.3 }),
};

const wall = (k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, holes: R4[] = [], m = M.wall, d = 0) => {
  k.use(m).wall(f, s0, h0, s1, h1, holes, d, (a, b, c, e) => k.run(f, a, b, c, e, d, 0, TOP));
};
const back = (k: Kit, f: HeroFrame, s0: number, s1: number, d: number) => k.use(M.back).run(f, s0, FL, s1, SOF, d);

function pier(k: Kit, f: HeroFrame, c: number, sconce = true) {
  const a = c - PW / 2, b = c + PW / 2;
  if (k.far) { k.use(M.pier).rect(f, a, 0, b, TOP, 0.05); return; }
  k.use(M.pier).pic(f, a, -0.3, b, TOP, 0);
  k.use(M.pierS).pic(across(f, a, -PW, PW, -1), 0, -0.3, PW, TOP).pic(across(f, b, 0, PW, 1), 0, -0.3, PW, TOP);
  k.back(f, a, 0, b, SOF, -PW);
  if (k.near && sconce) {
    k.use(STEEL).box(f, c - 0.1, 3.1, 0, c + 0.1, 3.7, 0.15, 61);
    k.use(lamp(WARM, 1.0)).rect(f, c - 0.06, 3.15, c + 0.06, 3.65, 0.16);
  }
}

function sign(k: Kit, f: HeroFrame, c: number, h: number, d: number, w = 5.2) {
  const ht = w / 8;
  k.use(FRAME).box(f, c - w / 2, h, d - 0.12, c + w / 2, h + ht, d, 62);
  if (k.far) k.use(paint('#1c3a5c', { glow: 0.1, glowColor: '#80a0ff' })).rect(f, c - w / 2, h, c + w / 2, h + ht, d);
  else k.use(photo('sign', 1, '#1c3a5c')).pic(f, c - w / 2, h, c + w / 2, h + ht, d);
}

/** One bay of the upper frame: beam, recessed louvres and parapet. */
function upper(k: Kit, f: HeroFrame, a: number, b: number) {
  const r = k.far ? 0 : 0.6;
  wall(k, f, a, SOF, b, LV0, [], M.beam, -0.15); wall(k, f, a, LV1, b, TOP, [], M.wall, -0.15);
  k.use(M.louv).pic(f, a, LV0, b, LV1, -0.15 - r);
  if (!k.far) k.use(M.trim).reveal(f, a, LV0, b, LV1, -0.15 - r, -0.15);
}

function transom(k: Kit, f: HeroFrame, a: number, b: number) {
  if (!k.near) return;
  k.use(CLEAR).rect(f, a, HEAD, b, SOF, -0.5);
  k.use(STEEL).rect(f, a, HEAD - 0.04, b, HEAD, -0.48);
  const n = Math.round((b - a) / 1.5);
  for (let i = 1; i < n; i++) { const x = a + ((b - a) * i) / n; k.rect(f, x - 0.015, HEAD, x + 0.015, SOF, -0.48); }
}

function rail(k: Kit, f: HeroFrame, a: number, b: number, d: number, up = 0) {
  if (!k.near) return;
  const FL = 0.15 + up;
  k.use(CLEAR).rect(f, a, FL, b, FL + 1.1, d);
  k.use(STEEL).box(f, a, FL + 1.08, d - 0.03, b, FL + 1.14, d + 0.03, 49);
  for (let x = a; x <= b + 0.01; x += (b - a) / Math.max(1, Math.round((b - a) / 2))) k.box(f, x - 0.03, FL, d - 0.03, x + 0.03, FL + 1.1, d + 0.03, 13);
}

function door(k: Kit, f: HeroFrame, c: number, d = 0) {
  if (k.far) return;
  k.use(M.door).pic(f, c - 0.9, FL, c + 0.9, FL + 2.4, d + 0.02);
}

function build(k: Kit) {
  const n = 4, w = (L - PW) / n, X = (i: number) => PW / 2 + i * w;
  const E = fr(F, 0, -D, 0, 0), Wf = fr(F, L, 0, L, -D), B = fr(F, L, -D, 0, -D);
  const HALLD = -4.2, CORE = X(3);

  for (let i = 0; i <= n; i++) pier(k, F, X(i), i > 0);
  for (let i = 0; i < n; i++) {
    const a = X(i) + PW / 2, b = X(i + 1) - PW / 2;
    upper(k, F, a, b); transom(k, F, a, b);
    if (k.far) {
      k.pane(F, a, 0, b, SOF, -0.2, { room: 'lobby', tint: '#5a5c60', lit: 0.3, kelvin: 4200, seed: 4, bars: [3, 1] });
    }
  }
  sign(k, F, (X(3) + X(4)) / 2, HEAD - 0.1, -0.4);
  if (k.far) {
    for (const f of [E, Wf, B]) k.use(M.wall).rect(f, 0, 0, f.len, TOP);
    k.use(M.roof).floor(F, 0, -D, L, 0, TOP); return;
  }

  // Open walkway with the escalator hall behind it.
  k.use(M.floor).pave(F, 0, HALLD, L, 0.3, FL);
  k.use(M.soff).pave(F, 0, HALLD, L, -0.15, SOF, true);
  k.use(M.kerb).rect(F, 0, -0.4, L, FL, 0.3);
  const h0 = X(0) + 2, h1 = CORE - 0.5;
  back(k, F, PW, h0, HALLD);
  shop(k, F, h0, h1, FL, SOF, HALLD, { tile: 'iMrt', gain: HALL, recess: 0, depth: 1.6, open: true, approach: 1, light: '#fff0dc', room: 'lobby' });
  shop(k, F, h1, L - 0.8, FL, SOF, HALLD, { tile: 'iMrt', gain: HALL * 0.9, flip: true, recess: 0, depth: 1.6, open: true, approach: 1, light: '#fff0dc', room: 'lobby' });
  k.use(M.trim).box(F, h1 - 0.2, FL, HALLD - 1.6, h1 + 0.2, SOF, HALLD + 0.1, 13);
  rail(k, F, h0 + 0.3, h0 + 5, HALLD + 0.85, 0.45); rail(k, F, h1 - 5, h1 - 0.3, HALLD + 0.85, 0.45);
  if (k.near) {
    // Fare-gate posts and a yellow tactile strip.
    for (let i = 0; i < 6; i++) { const x = (h0 + h1) / 2 - 3 + i * 1.2; k.use(STEEL).box(F, x - 0.12, FL, HALLD - 1.2, x + 0.12, FL + 1, HALLD - 0.3, 31); }
    k.use(paint('#b8942c', { glow: 0.05, glowColor: WARM })).floor(F, 1, -1.6, L - 1, -1.3, FL + 0.01);
    // Raised landing with steps and a ramp along the front of the hall.
    k.use(M.kerb).box(F, h0, FL, HALLD, h1, FL + 0.45, HALLD + 0.9, 29);
    for (let i = 0; i < 2; i++) k.box(F, (h0 + h1) / 2 - 3, FL, HALLD + 0.9, (h0 + h1) / 2 + 3, FL + 0.3 - i * 0.15, HALLD + 1.25 + i * 0.35, 29);
    k.use(STEEL);
    for (const x of [-3, 0, 3]) { const c = (h0 + h1) / 2 + x; k.rod(F, [c, FL + 1.4, HALLD + 0.9], [c, FL + 1.0, HALLD + 1.7], 0.03); k.rod(F, [c, FL, HALLD + 1.7], [c, FL + 1.0, HALLD + 1.7], 0.03); }
    for (const i of [1, 2]) k.use(M.trim).box(F, X(i) - 0.3, FL, HALLD - 0.6, X(i) + 0.3, SOF, HALLD + 0.1, 13);
  }
  // Core wall closing the west end, carrying the side sign.
  back(k, across(F, L - 0.8, HALLD, -HALLD, -1), 0, -HALLD, 0);
  const innerW = across(F, L - 0.4, 0, D, 1);
  back(k, innerW, 0, innerW.len, 0);
  sign(k, innerW, 4.2, 3.2, 0.05, 4.4); door(k, innerW, 11.5);
  for (const i of [0, 2]) k.light(F, X(i) + w / 2, SOF - 0.6, -2, WARM, 0.8, 9);

  // West arcade on Telok Ayer Street.
  k.use(M.kerb).rect(Wf, 0, -0.4, D, FL, 0);
  const w2 = (D - PW) / 2;
  for (let i = 1; i <= 2; i++) pier(k, Wf, PW / 2 + i * w2);
  for (let i = 0; i < 2; i++) { const a = PW + i * w2, b = (i + 1) * w2; upper(k, Wf, a, b); }

  // East end: solid cladding with the lift entrance beside the front corner.
  const o: R4 = [D - 4.6, FL, D - 1.2, 4.4];
  wall(k, E, 0, -0.4, D, TOP, [o]);
  k.use(M.trim).box(E, o[0] - 0.3, o[3], 0, o[2] + 0.3, o[3] + 0.35, 0.2, 61);
  shop(k, E, o[0], o[2], o[1], o[3], 0, { tile: 'iMrt', aspect: 1.0, gain: HALL * 0.9, recess: 0.6, depth: 0.3, bay: 1.7, transom: 2.8, door: 0.5, jamb: M.trim, light: '#fff0dc', room: 'lobby' });
  back(k, across(F, PW, 0, -HALLD, 1), 0, -HALLD, 0);
  k.use(M.kerb).rect(E, 0, -0.4, D, FL, 0.02);

  // Rear wall with louvres and service doors.
  wall(k, B, 0, -0.4, L, TOP);
  for (let i = 0; i < 3; i++) k.use(M.louv).pic(B, 5 + i * 7.5, LV0, 11 + i * 7.5, LV1, 0.03);
  door(k, B, 8); door(k, B, 20);
  k.use(M.roof).floor(F, 0, -D, L, 0, TOP);
}

export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-telok-ayer-mrt',
  replaces: ['w493590187'],
  sculpt: 'st-cross-b-r1/sculpt.json',
  atlas: { fallback: '#ddd6c4' },
  finish: { preset: 'kept', combine: true, weather: 0.25, clear: 0.5, clearShade: 0.1 },
  shadowInset: 0.3,
  build(c) { build(new Kit(c)); },
})];
