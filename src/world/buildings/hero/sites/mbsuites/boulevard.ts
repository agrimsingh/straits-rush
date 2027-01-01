// Central Boulevard front of the Marina Bay Suites podium: grooved west block, five-tier fin screen over a covered
// walkway, and the freestanding sign slab that closes the pergola.
import { Rng, hashStr } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { LOCAL, at, frameOn } from '../../api';
import type { HeroFrame, HeroSurface, HeroWindow } from '../../api';
import { A, FIN, H, KF, LEDGE, M, a, coated, indoors, kf, loc, meet, shell, side, soft, table, xz } from './kit';
import type { K } from './kit';
import { front } from './rooms';

/** Front plane on Central Boulevard, pushed out so the podium passes in front of the tower corner. */
export const FA = 2.5;
/** Depth of the pergola court in the lobby frame. */
export const PD = 8;
/** Outer end of the sign slab, in line with the pergola's outer beam. */
const END = loc(A, meet(A, FA, KF, PD))[0];
const SLAB_W = 12.6, GAP = 0.7, SLAB_T = 1.2;
/** Start of the sign slab, and the two ends of the screen. */
export const W0 = END - SLAB_W, S1 = W0 - GAP;
const S0 = 16.5, X0 = 0.2;
/** Heights: walkway soffit, screen top (level with the deck) and slab top. */
const GF = 5, TOP = H.deck, WALL = H.screen - 0.6;
const REC = -3.2;
/** Dark glazed box behind the slab: its front plane and the corner where its side turns back to the tower base. */
const BD = FA - 0.55, BOX = a(S1 + 4.6, BD);

const TIERS = 5, FW = 0.55, FB = 0.6, FT = 0.5, RV = 0.16;
const I0 = S0 + FW + RV, I1 = S1 - FW - RV, TH = (TOP - GF - FB - FT - 2 * RV) / TIERS;
const MODS = [3, 5, 5, 5, 5, 5, 5, 4], PAIRS = MODS.reduce((t, n) => t + n, 0), PITCH = (I1 - I0) / PAIRS;
const EDGES = MODS.reduce<number[]>((e, n) => [...e, e[e.length - 1] + n * PITCH], [I0]);
const RAIL = 0.24, FIN_D = 0.75, BACK = 1.15;
/** Sideways shift of the blade pairs in each tier, bottom up, as a share of the pitch. Measured from a rectified photo. */
const STAGGER = [0.05, 0.85, 0.4, 0.2, 0];

const o = (k: K) => (k.lod === 1 ? -0.2 : 0);

const panel = (tint: Hex, rough = 0.55, x: Partial<HeroSurface> = {}): HeroSurface => ({ mat: 'panel', tint, rough, metal: 0.1, wear: 0.06, ...x });
const FRAME: HeroSurface = panel('#c4c0ba', 0.5, { fill: 0.06 });
const FRAME_IN: HeroSurface = panel('#6c6a68', 0.5);
const RAILS: HeroSurface = panel('#726d68', 0.5, { metal: 0.2, fill: 0.1 });
/** Faint light from the street keeps the blades readable after dark. */
const DUSK = { glow: 0.006, glowColor: '#dcd6d4' as Hex };
const EDGE: HeroSurface = panel('#d8d0c7', 0.42, { metal: 0.12, fill: 0.1, ...DUSK });
const BLADE: HeroSurface[] = ([['#bfb3a8', 0.5], ['#b8aca1', 0.55], ['#c4b8ac', 0.47]] as [Hex, number][])
  .map(([tint, rough]) => panel(tint, rough, { metal: 0.08, fill: 0.28, ao: 1.15, ...DUSK }));
const BLADE_IN: HeroSurface[] = BLADE.map((b) => ({ ...b, ao: 0.85, fill: 0.18 }));
/** Inner blade faces in front of lit offices catch their light. */
const BLADE_LIT: HeroSurface[] = BLADE_IN.map((b) => ({ ...b, glow: 0.025, glowColor: '#ffcc90' }));
const SPANDREL: HeroSurface = panel('#4c4844', 0.45, { metal: 0.15, fill: 0.12, glow: 0.012, glowColor: '#dcd6d4' });
const JOINT: HeroSurface = { mat: 'panel', tint: '#767470', rough: 0.8, ao: 0.85 };
const SOFFIT: HeroSurface = { mat: 'panel', tint: '#6e6b67', rough: 0.7, sculpt: 'soffit', fill: 0.1 };
const DOWN: HeroSurface = { mat: 'emissive', tint: '#a8a49c', glow: 1.1, glowColor: '#ffcf94' };
const STRIP: HeroSurface = { mat: 'emissive', tint: '#8c8880', glow: 1.0, glowColor: '#ffc080' };

/** Honed stone panels in four close tones. */
const STONE: HeroSurface[] = ([['#b0aaa2', 0.62], ['#aca69e', 0.68], ['#b3ada5', 0.58], ['#a9a59e', 0.72]] as [Hex, number][])
  .map(([tint, rough]) => ({ mat: 'limestone', tint, scale: 3, detail: 0.15, wear: 0.06, age: 0.12, rough, fill: 0.06 }));
/** The west block reads a little cooler and darker than the sign slab. */
const WEST: HeroSurface[] = ([['#a6a4a1', 0.6], ['#a2a09d', 0.66], ['#a9a7a4', 0.56], ['#9f9e9c', 0.7]] as [Hex, number][])
  .map(([tint, rough]) => ({ ...STONE[0], tint, rough }));

/**
 * Stone panels on a dark backing. `rows` lists the course heights; `gap` is the half width of the horizontal joints.
 * Outer panels run flush to the ends, so corners between two faces close.
 */
function courses(k: K, f: HeroFrame, s0: number, s1: number, rows: number[], d: number, pw: number, gap: number, dep: number, key: string, tones = STONE) {
  const m = k.m, y0 = rows[0], y1 = rows[rows.length - 1];
  const nx = Math.max(1, Math.round((s1 - s0) / pw)), cw = (s1 - s0) / nx;
  if (k.lod) { m.use({ ...tones[0], joints: [cw, (y1 - y0) / (rows.length - 1), 2 * gap, 0.5] }).rect(f, s0, y0, s1, y1, d); return; }
  m.use(JOINT).rect(f, s0, y0, s1, y1, d - dep);
  for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i < nx; i++) {
    const e0 = i ? 0.025 : 0, e1 = i + 1 < nx ? 0.025 : 0, b0 = j ? gap : 0, b1 = j + 2 < rows.length ? gap : 0;
    m.use(tones[hashStr(`${key}${i}.${j}`) % tones.length]).box(f, s0 + i * cw + e0, rows[j] + b0, d - dep, s0 + (i + 1) * cw - e1, rows[j + 1] - b1, d, 61);
  }
}

// ---------- fin screen ----------

/** One tier of a screen module: staggered pairs of deep blades between dark rails, closed by a post. */
function finMod(k: K, n: number, t: number, lit: boolean) {
  return k.m.module(`blades${n}.${t}.${lit ? 1 : 0}`, (q) => {
    const w = n * PITCH, inner = lit ? BLADE_LIT : BLADE_IN;
    for (let i = -1; i < n; i++) for (const c of [0.31, 0.69]) {
      const s = (i + c + STAGGER[t]) * PITCH, hw = 0.09, lean = 0.12;
      if (s < 0.22 || s > w - 0.22) continue;
      // Blades turn slightly, so their broad faces close the screen when seen from the south-east.
      const P = (ds: number, y: number, d: number): Vec3 => [s + ds - (lean * -d) / FIN_D, y, d];
      q.use(EDGE).quad(P(-hw, RAIL, 0), P(hw, RAIL, 0), P(hw, TH, 0), P(-hw, TH, 0));
      const j = (i + 3 + t + (c > 0.5 ? 1 : 0)) % 3, mid = -0.45 * FIN_D;
      q.use(BLADE[j]);
      q.quad(P(hw, RAIL, 0), P(hw, RAIL, mid), P(hw, TH, mid), P(hw, TH, 0));
      q.quad(P(-hw, RAIL, mid), P(-hw, RAIL, 0), P(-hw, TH, 0), P(-hw, TH, mid));
      // The inner part of each blade sits in the shade of its neighbour.
      q.use(inner[j]);
      q.quad(P(hw, RAIL, mid), P(hw, RAIL, -FIN_D), P(hw, TH, -FIN_D), P(hw, TH, mid));
      q.quad(P(-hw, RAIL, -FIN_D), P(-hw, RAIL, mid), P(-hw, TH, mid), P(-hw, TH, -FIN_D));
    }
    q.use(RAILS).box(LOCAL, w - 0.07, RAIL, -BACK, w + 0.07, TH, -0.12, FIN);
    q.box(LOCAL, 0, 0, -BACK, w, RAIL, 0.04, LEDGE);
  });
}

/** Light behind the fins: offices over the middle bays, as photographed at dusk in 2026. */
function office(t: number, i: number): HeroWindow {
  const on = i >= 1 && i <= 4;
  const lit = !on ? 0.015 : t === 4 ? (i >= 3 ? 0.06 : 0.015) : [0.12, 0.16, 0.13, 0.18][(t + i) % 4];
  return { room: 'office-open', tint: '#4a4743', lit, kelvin: 3400 + ((t * 3 + i) % 3) * 250, reflect: 0.35, depth: 8, seed: 400 + t * 2 + (i > 2 ? 1 : 0), grade: { gain: 0.85, steady: 0.6, recess: [0.3, 1.0] } };
}

function screen(k: K) {
  const m = k.m, g = k.g, y0 = g + GF, y1 = g + TOP, f = A, d = FA, fr = d + 0.15 + o(k), back = d - BACK + o(k);
  const b0 = y0 + FB + RV, b1 = y1 - FT - RV;
  // Outer frame with a stepped inner reveal.
  m.use(FRAME);
  m.box(f, S0, y0, back, S1, y0 + FB, fr, 61);
  m.box(f, S0, y1 - FT, back, S1, y1, fr, 61);
  m.box(f, S0, y0 + FB, back, S0 + FW, y1 - FT, fr, 13);
  m.box(f, S1 - FW, y0 + FB, back, S1, y1 - FT, fr, 13);
  m.use(FRAME_IN);
  m.box(f, S0 + FW, y0 + FB, back, S1 - FW, b0, d - 0.12 + o(k), 17);
  m.box(f, S0 + FW, b1, back, S1 - FW, y1 - FT, d - 0.12 + o(k), 33);
  m.box(f, S0 + FW, b0, back, I0, b1, d - 0.12 + o(k), 9);
  m.box(f, I1, b0, back, S1 - FW, b1, d - 0.12 + o(k), 5);
  if (!k.lod) {
    // Joints in the frame cladding.
    m.use(JOINT);
    for (const s of EDGES.slice(1, -1)) { m.rect(f, s - 0.012, y0, s + 0.012, y0 + FB, fr + 0.005); m.rect(f, s - 0.012, y1 - FT, s + 0.012, y1, fr + 0.005); }
    for (let t = 1; t < TIERS; t++) for (const s of [S0, S1 - FW]) m.rect(f, s, b0 + t * TH, s + FW, b0 + t * TH + 0.025, fr + 0.005);
  }
  for (let t = 0; t < TIERS; t++) {
    const y = b0 + t * TH;
    if (k.lod) {
      m.use(RAILS).rect(f, I0, y, I1, y + RAIL, d - 0.1 + o(k));
      for (let i = 0; i < MODS.length; i++) {
        const w = office(t, i);
        m.pane(f, EDGES[i], y + RAIL, EDGES[i + 1], y + TH, d - 0.3 + o(k), { ...w, lit: w.lit * 0.9, cell: [PITCH / 2, TH - RAIL], litShare: 1, frame: [0.5, 0.2], frameColor: '#a89c90', grade: { gain: 0.85 } });
      }
      continue;
    }
    m.use(SPANDREL).rect(f, I0, y + RAIL, I1, y + RAIL + 0.7, back);
    MODS.forEach((n, i) => {
      const w = office(t, i);
      m.pane(f, EDGES[i], y + RAIL + 0.7, EDGES[i + 1], y + TH, back, w);
      m.place(finMod(k, n, t, w.lit > 0.1), f, EDGES[i], y, d - 0.2);
    });
  }
}

// ---------- west block ----------

function west(k: K) {
  const m = k.m, g = k.g, y0 = g + GF, y1 = g + TOP, d = FA - 0.1 + o(k), b0 = y0 + FB + RV;
  const rows = [y0, ...[1, 2, 3, 4].map((t) => b0 + t * TH + RAIL / 2), y1];
  courses(k, A, X0, S0 - 0.3, rows, d, 3.2, 0.05, 0.1, 'w', WEST);
  // Shadow gap against the screen frame.
  m.use(M.shadow).rect(A, S0 - 0.3, y0, S0, y1, d - 0.4);
  m.cap([a(S0 - 0.3, d), a(S0, d), a(S0, FA - BACK), a(S0 - 0.3, FA - BACK)], y1 - 0.02);
  m.use(WEST[1]).box(A, S0 - 0.4, y0, d - 0.4, S0 - 0.3, y1, d, 8);
  m.use(M.concrete); side(m, a(X0, -12), a(X0, d), g, y1);
  m.use(SOFFIT).box(A, X0, y0, REC, S0, y0 + 0.01, d - 0.08, 32);
  if (!k.lod) {
    m.use(FRAME).box(A, X0, y1 - 0.12, d - 0.3, S0 - 0.3, y1, d + 0.03, 49);
    // Metal edge trim at the far corner.
    m.box(A, X0, y0, d - 0.3, X0 + 0.15, y1 - 0.12, d + 0.04, 9);
  }
}

// ---------- walkway ----------

type Bay = 'dark' | 'slats' | 'warm' | 'cafe';
const BAYS: Bay[] = ['slats', 'cafe', 'warm', 'cafe', 'warm', 'cafe', 'dark'];

/** Stone-lined hall behind the walkway glazing, washed from a cove under the ceiling. */
function hall(k: K, s0: number, s1: number, y0: number, y1: number, kind: Bay, seed: number) {
  const m = k.m, f = A, d1 = REC, d0 = REC - 4.5, r = new Rng(seed);
  const lvl = kind === 'dark' ? 0.35 : kind === 'slats' ? 0.7 : 1;
  const wall: HeroSurface = { mat: 'limestone', tint: kind === 'dark' ? '#6e6458' : '#a09070', scale: 2, glow: 0.17 * lvl, glowColor: '#ffbc60', wash: [y1, 6] };
  indoors(k, () => {
    shell(m, f, s0, s1, y0, y1, d0, d1, { mat: 'granite-polished', tint: '#6a645c' }, wall, { mat: 'plaster', tint: '#8a8074' });
    m.use({ ...M.lamp, glow: 0.9 * lvl, glowColor: '#ffc88c' }).box(f, s0 + 0.3, y1 - 0.35, d0 + 0.25, s1 - 0.3, y1 - 0.3, d0 + 0.45, 33);
    // Pilasters and a bench.
    m.use({ mat: 'limestone', tint: '#8e8064', scale: 2, glow: 0.11 * lvl, glowColor: '#ffbc60', wash: [y1, 5] });
    for (const u of [0.2, 0.8]) { const s = s0 + u * (s1 - s0); m.box(f, s - 0.5, y0, d0, s + 0.5, y1, d0 + 0.5, 13); }
    m.use(M.graniteDark).box(f, s0 + 2.5, y0, d0 + 1.2, s1 - 2.5, y0 + 0.45, d0 + 1.8, 29);
    if (kind === 'cafe') {
      for (let s = s0 + 1.8; s < s1 - 1.2; s += 2.6) {
        const c = xz(f, s, d1 - 1.5);
        table(k, c[0], y0, c[1], 2);
        m.use(M.dark).cyl(c[0], c[1], 0.012, y0 + 2.5, y1, 3, 0.012, false);
        m.use({ ...M.lamp, glow: 1 }).cyl(c[0], c[1], 0.22, y0 + 2.25, y0 + 2.5, 8, 0.1, false);
      }
    } else if (kind === 'warm') {
      // Lit clerestory cells over the doors, just behind the glass so the canopy beam leaves them in view.
      m.use({ ...M.lamp, glow: 0.7, glowColor: '#ffcf98' });
      for (let s = s0 + 0.4; s < s1 - 0.6; s += 0.9) if (r.chance(0.8)) m.rect(f, s, y1 - 0.85, s + 0.5, y1 - 0.45, d1 - 0.1);
    }
    m.light({ pos: at(f, (s0 + s1) / 2, y1 - 0.8, d0 + 2), color: '#ffcf98', intensity: 0.35 * lvl, range: 8, spill: false });
  }, 0.12);
}

/** Bronze slats in front of the glazing. */
function slats(k: K, s0: number, s1: number, y0: number, y1: number) {
  const mod = k.m.module('slat', (q) => { q.use(panel('#5a4c40', 0.45, { metal: 0.3 })).box(LOCAL, -0.05, 0, 0, 0.05, 1, 0.22, FIN); });
  for (let s = s0 + 0.3; s < s1 - 0.2; s += 0.55) k.m.place(mod, A, s, y0, REC + 0.12, { scale: [1, y1 - y0, 1] });
}

const PIER: HeroSurface = { mat: 'granite', tint: '#6c6a67', detail: 0.4, rough: 0.6, age: 0.15, fill: 0.06 };
const CANOPY: HeroSurface = panel('#8e8c88', 0.5, { fill: 0.06 });

function walkway(k: K) {
  const m = k.m, g = k.g, y1 = g + GF, fl = g + 0.12, cy = g + 3.75, pd = FA - 0.45;
  m.use(SOFFIT).box(A, S0, y1 - 0.01, REC, S1, y1, FA - BACK, 32);
  m.use(M.paving).box(A, X0, g, REC, S1 + GAP, fl, FA + 0.6, 17);
  // Piers stand under the screen posts, and the walkway runs on under the west block.
  const posts = [X0 + 0.5, 8.6, ...EDGES.slice(1, -1), S1 - 0.45];
  const kinds: Bay[] = ['dark', 'warm', ...BAYS];
  posts.forEach((s, i) => {
    m.use(PIER); soft(k, A, s - 0.45, fl, pd - 0.9, s + 0.45, y1, pd, 0.04, 15);
    if (!k.lod) m.use(M.graniteDark).box(A, s - 0.47, fl, pd - 0.92, s + 0.47, fl + 0.25, pd + 0.02, 15);
    if (i + 1 === posts.length) return;
    const e = posts[i + 1] - 0.45, p0 = s + 0.45, kind = kinds[i];
    // Canopy beam spanning between the piers, with a warm strip beneath.
    m.use(CANOPY).box(A, p0, cy, pd - 1.6, e, cy + 0.35, pd - 0.1, 57);
    if (k.lod < 2 && kind !== 'dark') m.use(STRIP).box(A, p0 + 0.2, cy - 0.02, pd - 1.0, e - 0.2, cy, pd - 0.9, 33);
    const q0 = i ? s : X0, q1 = i + 2 < posts.length ? posts[i + 1] : S1;
    m.use(M.wallDark).rect(A, q0, cy + 0.35, q1, y1, REC);
    const lit = kind === 'dark' ? 0.1 : kind === 'slats' ? 0.2 : 0.35;
    if (front(k, A, q0 + 0.1, q1 - 0.1, fl, cy + 0.35, REC, kind === 'cafe' ? 'cafe' : 'lobby', 3000, kind === 'cafe' || kind === 'warm' ? [(q0 + q1) / 2] : [], 20 + i, lit)) {
      m.use(M.wallDark).rect(A, q0, fl, q0 + 0.1, cy + 0.35, REC); m.rect(A, q1 - 0.1, fl, q1, cy + 0.35, REC);
      hall(k, q0 + 0.1, q1 - 0.1, fl, cy + 0.35, kind, 30 + i);
      if (kind === 'slats') slats(k, q0 + 0.1, q1 - 0.1, fl, cy + 0.35);
      m.use(DOWN);
      for (let x = q0 + 1; x < q1 - 0.5; x += 1.8) m.box(A, x, y1 - 0.04, REC + 1.6, x + 0.2, y1 - 0.01, REC + 1.8, 32);
    }
  });
  // End of the walkway beside the slab.
  m.use(M.wallDark); side(m, a(S1, FA - BACK), a(S1, REC), g, y1);
  if (!k.lod) for (const s of [40, 58]) m.light({ pos: at(A, s, cy - 0.4, -0.8), color: '#ffcf98', intensity: 0.35, range: 10, dir: [0, -1, 0], cone: 1.2, live: s === 58, spill: s === 58 });
}

// ---------- sign slab ----------

function slab(k: K) {
  const m = k.m, g = k.g, top = g + WALL, pl = g + 0.3, n = 7, ch = (top - pl) / n, d = FA;
  const rows = Array.from({ length: n + 1 }, (_, i) => pl + i * ch);
  courses(k, A, W0, END, rows, d, 1.3, 0.022, 0.06, 's');
  const endF = frameOn(a(END, d), a(END, d - SLAB_T)), inF = frameOn(a(END, d - SLAB_T), a(W0, d - SLAB_T)), gapF = frameOn(a(W0, d - SLAB_T), a(W0, d));
  courses(k, endF, 0, SLAB_T, rows, 0, SLAB_T, 0.022, 0.06, 'e');
  courses(k, inF, 0, SLAB_W, rows, 0, 2.6, 0.022, 0.06, 'i');
  m.use({ ...STONE[3], ao: 0.75 }).rect(gapF, 0, pl, SLAB_T, top, 0);
  // Metal coping over the top course.
  m.use(FRAME).box(A, W0 - 0.03, top - 0.04, d - SLAB_T - 0.03, END + 0.03, top + 0.06, d + 0.03, 63);
  // Recessed plinth.
  m.use({ mat: 'granite', tint: '#7c7a76', detail: 0.5, ao: 0.8 }).box(A, W0 + 0.06, g, d - SLAB_T + 0.06, END - 0.06, pl, d - 0.06, 15);
  m.use(STONE[3]).box(A, W0, pl, d - SLAB_T, END, pl + 0.01, d, 32);
  // Standoff letters in the second course, layered for thickness.
  const c = (W0 + END) / 2, hw = SLAB_W * 0.34, y = top - 1.5 * ch, h = 0.5;
  const txt = { text: 'MARINA BAY SUITES', font: 'sans' as const, weight: 600 };
  if (!k.lod) {
    m.sign(A, c - hw + 0.03, y - h - 0.06, c + hw + 0.03, y + h - 0.06, d + 0.015, { ...txt, color: '#5a5854', glow: 0 });
    for (const z of [0.05, 0.065, 0.08, 0.09]) m.sign(A, c - hw, y - h, c + hw, y + h, d + z, { ...txt, color: '#343638', glow: 0.08 });
    // Small camera bracket and a service plate low on the wall.
    m.use(M.dark).box(A, W0 + 0.5, g + 4.2, d, W0 + 0.62, g + 4.3, d + 0.25, 61);
    m.use(M.alu).box(A, W0 + 0.46, g + 4.25, d + 0.2, W0 + 0.66, g + 4.42, d + 0.5, 63);
    m.use(M.steel).box(A, W0 + 2.0, g + 0.6, d, W0 + 2.5, g + 1.0, d + 0.03, 29);
  }
  m.sign(A, c - hw, y - h, c + hw, y + h, d + (k.lod ? 0.06 : 0.1), { ...txt, color: '#525558', glow: 4.2 });
}

// ---------- glazed box behind the slab ----------

const GLASSBOX = (seed: number, bars: [number, number]): HeroWindow => ({ ...coated(seed, '#2e3338', 0.5), bars, frameColor: '#6e7276', grade: { gain: 0.8, steady: 0.5 } });

function corner(k: K, base: Vec2) {
  const m = k.m, g = k.g, yt = g + TOP, yb = g + WALL, [bs] = loc(A, BOX), ledge = yt - 2.9;
  // Face toward the boulevard, seen above the slab and in the gap.
  m.pane(A, S1, ledge + 0.4, bs, yt, BD, GLASSBOX(61, [3, 1]));
  m.use(FRAME).box(A, S1 + 0.3, ledge, BD, bs + 0.15, ledge + 0.4, BD + 0.2, 57);
  m.use(M.alu).box(A, S1, yt - 0.1, BD, bs + 0.05, yt, BD + 0.06, 49);
  m.use({ mat: 'panel', tint: '#34373b', rough: 0.5, ao: 0.8 }).rect(A, S1, g, bs, ledge, BD);
  // Side toward Marina View: dark glazing above the pergola, louvred bays below.
  const f = frameOn(BOX, base), L = f.len, cy = g + 5.65;
  m.pane(f, 0, yb, L, yt, 0, GLASSBOX(62, [Math.round(L / 1.6), 1]));
  m.use(FRAME).box(f, -0.15, yb - 0.1, 0, L, yb + 0.3, 0.2, 53);
  const r0 = 1.0, r1 = L - 1.6, dep = 0.45;
  m.use(STONE[1]);
  m.rect(f, 0, cy, r0, yb, 0); m.rect(f, r1, cy, L, yb, 0); m.rect(f, r0, cy, r1, cy + 0.8, 0);
  m.use(M.shadow).rect(f, r0, cy + 0.8, r1, yb, -dep);
  if (k.lod === 2) m.use(M.louvre).rect(f, r0, cy + 0.8, r1, yb, -0.2);
  else {
    m.use(STONE[1]).reveal(f, r0, cy + 0.8, r1, yb, -dep, 0);
    m.use(panel('#55585c', 0.5, { metal: 0.2, fill: 0.08 }));
    for (let s = r0 + 0.2; s < r1 - 0.1; s += k.lod ? 0.9 : 0.45) m.box(f, s, cy + 0.8, -dep, s + 0.14, yb, -0.1, FIN);
    for (let y = cy + 3.6; y < yb - 1; y += 2.8) m.box(f, r0, y, -dep, r1, y + 0.22, -0.05, LEDGE);
  }
  // Ground storey under the canopy.
  m.pane(f, 0, g, L, cy, -0.3, { room: 'lobby', tint: '#30363c', lit: 0.15, kelvin: 3200, reflect: 0.4, depth: 5, seed: 63, bars: [Math.round(L / 1.8), 1], frameColor: '#3a3e42' });
  m.use(M.wallDark); side(m, kf(7, 0), base, g, cy);
}

/** Outline of the deck along the boulevard, ending at the tower base. */
export const DECK_FRONT: Vec2[] = [a(X0, FA - 0.15), a(S0, FA - 0.15), a(S0, FA - BACK), a(S1, FA - BACK), a(S1, BD), BOX];

export function boulevard(k: K, base: Vec2) {
  west(k); screen(k); walkway(k); slab(k); corner(k, base);
}
