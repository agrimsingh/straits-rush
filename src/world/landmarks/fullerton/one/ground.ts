// Ground storey infill, podium decks, bay terraces and planter walls.
import type { Vec2 } from '../../_kit/kit';
import { AMBER, WHITE, curtain, downlight, glowAt, uplight, type Ctx } from './facade';
import { BEDS, KERB, KERB_O, L, ROOMS, SOUTH_BASE_LINE, SOUTH_WALL, SOUTH_WALL_H, TENANCIES, TERRACE_O, hash, lerp, offsetLine, type Tenancy } from './layout';
import { DOWN, UP, at, face, type P } from './mesh';
import { interior, shopfront } from './rooms';
import { soffitAt } from './centre';

/** Solid infill between shopfronts. */
function infill(c: Ctx, a: Vec2, b: Vec2, h: number = L.ceil) {
  const f = face(a, b);
  c.m.rect(c.M.pier, f, 0, f.L, -1.5, h);
  if (c.m.near) for (let u = 1.5; u < f.L - 0.5; u += 1.5) c.m.rect(c.M.groove, f, u - 0.015, u + 0.015, 0, h, 0.01);
}

/** Wall above the shopfronts flanking the passage, up to the soffit. */
function passageWalls(c: Ctx) {
  const { m, M } = c;
  for (const sg of [-1, 1]) {
    const x = sg * L.pass;
    const f = sg < 0 ? face([x, L.shopE], [x, L.glassW]) : face([x, L.glassW], [x, L.shopE]);
    const O = (u: number) => at(f, u, 0)[2];
    // Break at the steps in the soffit.
    const cuts = [L.glassW, -3.5, 6.5, L.shopE].map((o) => Math.abs(o - f.o[1])).sort((a, b) => a - b);
    m.with({ phase: 0.4 + sg * 0.2 }, () => {
      for (let i = 0; i < 3; i++) {
        const top = (u: number) => soffitAt(x, O(Math.min(cuts[i + 1] - 0.01, Math.max(cuts[i] + 0.01, u)))) + 0.2;
        curtain(c, f, cuts[i], cuts[i + 1], L.ceil, top, { bay: 2.6, row: 1.2, grid: 0, heavy: 3, depth: 0.18, pane: (k, j) => (j === 0 ? M.spandrel : M.glassUp) });
      }
    });
    // Corner piers.
    for (const o of [L.glassW, L.shopE]) m.box(M.pier, x - 0.3, x + 0.3, -1.5, L.slab, o - 0.3, o + 0.3);
  }
}

function podium(c: Ctx) {
  const { m, M } = c, E = L.shopE, G = L.glassE;
  // Bay side: slab edge over the recessed shopfronts.
  for (const [a, b] of [[-94.5, -19], [21, 55]]) {
    m.floor(M.soffit, a, b, E, G, L.ceil, true);
    m.box(M.fascia, a, b, L.ceil, L.slab, G - 0.3, G + 0.15, 'wd');
    for (let s = a + 2, k = 0; s < b - 1; s += 4.5, k++) downlight(c, [s, L.ceil, E + 1.1], { i: 1.7, reach: 2.8, range: 8, cone: 42, halo: 1.2, color: k % 2 ? WHITE : AMBER });
  }
  // Flanks of the passage: podium roofs around the drum.
  for (const [a, b] of [[-19, -L.pass], [L.pass, 21]]) {
    for (const [z0, z1] of [[L.glassW - 0.9, L.glassW], [E, E + 0.9]]) {
      m.box(M.fascia, a, b, L.ceil, L.ceil + 0.3, z0, z1, 'd');
      m.floor(M.soffit, a, b, z0, z1, L.ceil, true);
    }
    m.floor(M.deckTop, a, b, L.glassW, E, L.slab);
    m.box(M.fascia, a, b, L.ceil, L.slab + 0.3, L.glassW - 0.1, L.glassW + 0.2, '');
    m.box(M.fascia, a, b, L.ceil, L.slab + 0.3, E - 0.2, E + 0.1, '');
    for (let s = a + 1.8; s < b - 1; s += 3.2) for (const o of [L.glassW - 0.5, E + 0.5]) downlight(c, [s, L.ceil, o], { i: 1.5, reach: 2.8, range: 8, cone: 42, halo: 1.0 });
    if (m.near) {
      const o = E - 0.05;
      m.quad(M.rail, [a, L.slab, o], [b, L.slab, o], [b, L.slab + 1.05, o], [a, L.slab + 1.05, o], [0, 0, 1]);
      m.box(M.steel, a, b, L.slab + 1.05, L.slab + 1.1, o - 0.03, o + 0.03, '');
    }
  }
  // Infill on the bay side.
  const spans = ROOMS.filter((r) => r.y === undefined && r.o1 === E).map((r) => [r.s0, r.s1]).sort((p, q) => p[0] - q[0]);
  let s = -94.5;
  for (const [a, b] of [...spans, [-L.pass, L.pass], [55, 55]].sort((p, q) => p[0] - q[0])) {
    if (a - s > 0.05) infill(c, [s, E], [a, E]);
    s = b;
  }
  infill(c, [55, E], [55, G], L.slab);
  infill(c, [-94.5, G], [-94.5, E], L.slab);
  infill(c, [-17.5, L.glassW], [-19, L.glassW]);
  infill(c, [21, L.glassW], [19.5, L.glassW]);
  infill(c, [45.6, L.glassW], [45, L.glassW]);
  m.box(M.fascia, 45, 55.5, L.ceil, 3.7, L.glassW - 0.2, L.glassW + 0.2, '');
}

function planter(c: Ctx, a: number, b: number, o: number, h = 0.6, w = 0.6) {
  const { m, M } = c;
  m.box(M.granite, a, b, -0.5, h, o - w / 2, o + w / 2, 'dt');
  m.floor(M.soil, a + 0.06, b - 0.06, o - w / 2 + 0.06, o + w / 2 - 0.06, h - 0.05);
  if (m.near) for (const k of [-1, 1]) m.floor(M.granite, a, b, o + k * (w / 2 - 0.06), o + k * (w / 2), h);
}

function terrace(c: Ctx, t: Tenancy, i: number) {
  const { m, M } = c, { s0, s1 } = t, o0 = L.shopE, o1 = TERRACE_O, y = 0.12;
  const cloth = M.awnings[t.tint];
  m.box(M.boards, s0, s1, -0.5, y, o0, o1, 'wd');
  const mid = (s0 + s1) / 2;
  if (m.lod === 2) {
    if (t.cover === 'awning' || t.cover === 'pergola') {
      m.quad(cloth, [s0, 3.4, o0], [s1, 3.4, o0], [s1, 2.8, o1], [s0, 2.8, o1], UP);
      // The cover hides the shopfront from above, so carry its glow out to the terrace edge.
      m.quad(M.glassLow, [s0 + 1.5, 1.0, o1 - 2.5], [s1 - 1.5, 1.0, o1 - 2.5], [s1 - 1.5, 2.5, o1 - 2.5], [s0 + 1.5, 2.5, o1 - 2.5], [0, 0, 1]);
    }
    return;
  }
  for (const [a, b] of [[s0, mid - 1.3], [mid + 1.3, s1]]) {
    planter(c, a, b, o1 - 0.3);
    // Shared with render so the vegetation in the planter catches terrace light. The bake already has that light.
    glowAt(c, [(a + b) / 2, 2.2, o1 + 0.4], 2.0, 2.2, AMBER, { range: 7, shadows: false, share: 'window', only: [M.soil] });
  }
  const n = Math.max(1, Math.round((s1 - s0) / 5)), w = (s1 - s0) / n;
  if (t.cover === 'awning') {
    for (let k = 0; k < n; k++) {
      const a = s0 + k * w + 0.15, b = a + w - 0.3, ya = 3.45, yb = 2.75, oa = L.glassE, ob = o1 - 0.2;
      const q: P[] = [[a, ya, oa], [b, ya, oa], [b, yb, ob], [a, yb, ob]];
      m.poly(cloth, q, UP); m.poly(cloth, q, DOWN);
      const f = face([a, ob], [b, ob]);
      m.rect(cloth, f, 0, f.L, yb - 0.28, yb); m.rect(cloth, f, 0, f.L, yb - 0.28, yb, 0, true);
      if (m.near) {
        m.beam(M.steel, [a, yb - 0.03, ob], [b, yb - 0.03, ob], 0.06);
        for (const x of [a + 0.2, b - 0.2]) m.beam(M.steel, [x, 2.6, oa - 0.1], [x, yb - 0.04, ob], 0.04);
      }
    }
  } else if (t.cover === 'pergola') {
    const yy = 3.1;
    for (let k = 0; k <= n; k++) { const x = lerp(s0 + 0.2, s1 - 0.2, k / n); m.box(M.dark, x - 0.07, x + 0.07, y, yy, o1 - 0.9, o1 - 0.76, 'td'); m.beam(M.dark, [x, yy, L.glassE], [x, yy, o1 - 0.5], 0.1, 0.2); }
    m.beam(M.dark, [s0, yy, o1 - 0.83], [s1, yy, o1 - 0.83], 0.12, 0.22);
    if (m.near) for (let o = L.glassE + 0.3; o < o1 - 0.5; o += 0.4) m.box(M.wood, s0, s1, yy + 0.1, yy + 0.22, o, o + 0.08, '');
    else m.floor(M.wood, s0, s1, L.glassE, o1 - 0.5, yy + 0.2);
  } else if (t.cover === 'festoon') {
    const yy = 3.2, ob = o1 - 0.9;
    for (let k = 0; k <= n; k++) m.post(M.dark, lerp(s0 + 0.3, s1 - 0.3, k / n), ob, y, yy + 0.1, 0.05, 5);
    for (let k = 0; k < n; k++) for (const d of [0, 1]) {
      const xa = lerp(s0 + 0.3, s1 - 0.3, (k + d) / n), xb = lerp(s0 + 0.3, s1 - 0.3, (k + 1 - d) / n);
      festoon(c, [xa, 3.45, L.glassE], [xb, yy, ob], 0.35);
    }
    for (let k = 0; k < n; k++) {
      const xa = lerp(s0 + 0.3, s1 - 0.3, k / n), xb = lerp(s0 + 0.3, s1 - 0.3, (k + 1) / n);
      festoon(c, [xa, yy, ob], [xb, yy, ob], 0.3);
      festoon(c, [(xa + xb) / 2, 3.45, L.glassE], [(xa + xb) / 2, yy - 0.3, ob], 0.25);
    }
  } else {
    for (let x = s0 + 2.2; x < s1 - 1.5; x += 4.2) {
      const o = 17.4, r = 1.7, yy = 2.9;
      m.post(M.wood, x, o, y, yy, 0.04, 5);
      for (let k = 0; k < 8; k++) {
        const e = (j: number): P => [x + Math.cos((j / 8) * Math.PI * 2) * r, yy - 0.5, o + Math.sin((j / 8) * Math.PI * 2) * r];
        m.poly(M.canvas, [[x, yy, o], e(k), e(k + 1)], UP); m.poly(M.canvas, [[x, yy, o], e(k), e(k + 1)], DOWN);
      }
    }
  }
  if (m.near) for (let x = s0 + 1.6; x < s1 - 1.2; x += 2.7) for (const o of [15.0, 17.4]) {
    if (o > 16 && Math.abs(x - mid) < 2.4) continue;
    const set = (i + (o > 16 && hash(x) < 0.4 ? 1 : 0)) % 3;
    m.seat(x + (hash(x * 3 + o) - 0.5) * 0.5, y, o + (hash(x + o * 5) - 0.5) * 0.3, (i % 2) * (Math.PI / 2) + (hash(x + o) - 0.5) * (set ? 1.4 : 0.3), set);
  }
  if (t.cover === 'awning' || t.cover === 'pergola') {
    // Strings of bulbs under the cover, with woven lanterns on some terraces.
    const yy = t.cover === 'awning' ? 2.72 : 2.95, ob = o1 - 0.9;
    for (let k = 0; k < n; k++) {
      const xa = s0 + k * w + 0.3, xb = s0 + (k + 1) * w - 0.3;
      festoon(c, [xa, yy, ob], [xb, yy, ob], 0.2);
      if (m.near) festoon(c, [xa, 3.2, L.glassE + 0.4], [xb, yy, ob], 0.2);
      if (m.near && i % 2 === 0) lantern(c, [lerp(xa, xb, 0.35 + 0.3 * hash(xa)), 2.4 + 0.15 * hash(xb), 16.4 + 0.8 * hash(xa + 3)], 2.95);
    }
  } else if (t.cover === 'parasol' && m.near) {
    for (let x = s0 + 2.2; x < s1 - 1.5; x += 4.2) for (let k = 0; k < 8; k++) {
      const a = ((k + 0.5) / 8) * Math.PI * 2;
      m.bead(M.bulb, [x + Math.cos(a) * 1.4, 2.4, 17.4 + Math.sin(a) * 1.4], 0.05);
    }
  }
  if (m.near) {
    // Tall slatted planter boxes flanking the way in.
    for (const k of [-1, 1]) if (i % 2 === 0 || k > 0) planterBox(c, mid + k * 1.75, o1 - 1.05, y);
  }
  for (let k = 0; k < n; k++) glowAt(c, [s0 + (k + 0.5) * w, 2.5, 17.3], 1.5, 2.7, (k + i) % 2 ? WHITE : AMBER, { share: k === 0 && i % 2 === 0 });
}

/** Sagging string of closely spaced bulbs. */
function festoon(c: Ctx, a: P, b: P, sag: number) {
  const { m, M } = c;
  const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const P_ = (u: number, dy = 0): P => [lerp(a[0], b[0], u), lerp(a[1], b[1], u) - sag * 4 * u * (1 - u) + dy, lerp(a[2], b[2], u)];
  const pts = Array.from({ length: 6 }, (_, j) => P_(j / 5));
  if (!m.near) { m.tube(M.bulb, pts, 0.035, 3); return; }
  m.tube(M.dark, pts, 0.012, 3);
  const n = Math.max(3, Math.round(len / 0.45));
  for (let j = 1; j < n; j++) m.bead(M.bulb, P_(j / n, -0.05), 0.04);
}

/** Woven lantern hanging from height `top`. */
function lantern({ m, M }: Ctx, [x, y, z]: P, top: number) {
  m.tube(M.lantern, [[x, y - 0.24, z], [x, y - 0.17, z], [x, y, z], [x, y + 0.17, z], [x, y + 0.24, z]], (t) => 0.07 + 0.17 * Math.sin(Math.PI * t) ** 0.7, 10, true);
  m.box(M.dark, x - 0.01, x + 0.01, y + 0.24, top, z - 0.01, z + 0.01, 'tdns');
}

/** Waist-high slatted box with a tuft of planting. */
function planterBox({ m, M }: Ctx, x: number, z: number, y: number) {
  const r = 0.32, h = 1.0;
  m.box(M.slats, x - r, x + r, y, y + h, z - r, z + r, 'd');
  for (let k = 1; k < 5; k++) m.box(M.dark, x - r - 0.006, x + r + 0.006, y + k * 0.2, y + k * 0.2 + 0.02, z - r - 0.006, z + r + 0.006, 'td');
  for (let k = 0; k < 12; k++) {
    const a = k * 2.4, cx = Math.cos(a), cz = Math.sin(a), l = 0.25 + 0.2 * hash(k + x), up = 0.35 + 0.3 * hash(k * 3 + z);
    const b: P = [x + cx * 0.1, y + h, z + cz * 0.1], tip: P = [x + cx * l, y + h + up, z + cz * l];
    const q: P[] = [b, [x + cx * l * 0.5 - cz * 0.08, y + h + up * 0.7, z + cz * l * 0.5 + cx * 0.08], tip, [x + cx * l * 0.5 + cz * 0.08, y + h + up * 0.7, z + cz * l * 0.5 - cx * 0.08]];
    m.poly(M.hedge, q, UP); m.poly(M.hedge, q, DOWN);
  }
}

function walls(c: Ctx) {
  const { m, M } = c;
  // Low curved wall at the south end.
  const path = m.lod === 0 ? SOUTH_WALL : m.lod === 1 ? SOUTH_WALL.filter((_, i) => i % 3 === 0) : SOUTH_WALL.filter((_, i) => i % 10 === 0);
  const H = SOUTH_WALL_H;
  m.sweep(M.stone, path.map((p): P => [p[0], 0, p[1]]), [[0, -0.6], [0, H - 0.08]]);
  m.sweep(M.granite, path.map((p): P => [p[0], 0, p[1]]), [[0.04, H - 0.1], [0.04, H], [-0.35, H], [-0.35, H - 0.2]]);
  const last = SOUTH_WALL[SOUTH_WALL.length - 1];
  const bed: Vec2[] = [...offsetLine(path, -0.3), [last[0] + 6, last[1]], ...[...SOUTH_BASE_LINE].reverse(), [KERB[0][0], L.clad]];
  m.cap(M.soil, bed, H - 0.15);
  const e = face(last, [last[0] + 6, last[1]]);
  m.rect(M.stone, e, 0, e.L, -0.6, H);
  if (m.lod < 2) for (let i = 6; i < SOUTH_WALL.length; i += 8) {
    const p = offsetLine(SOUTH_WALL, -0.7)[i];
    uplight(c, [p[0], H, p[1]], [p[0] + 0.8, H + 2, p[1] + 0.8], 0.8, 1.5, 40, AMBER);
  }
  if (m.lod === 2) return;
  for (const [a, b] of KERB) {
    m.box(M.stone, a, b, -0.6, 0.5, KERB_O, KERB_O + 0.25, 'dt');
    m.box(M.granite, a, b, 0.5, 0.58, KERB_O - 0.03, KERB_O + 0.28, '');
    m.floor(M.soil, a, b, KERB_O + 0.25, L.clad, 0.42);
    for (const x of [a, b]) if (x !== KERB[0][0]) m.box(M.stone, x - 0.12, x + 0.12, -0.6, 0.5, KERB_O, L.clad);
  }
  // Planters beside the passage mouths.
  for (const [a, b, o] of BEDS) {
    m.box(M.granite, a, b, -0.5, 0.55, o - 0.7, o + 0.7, 'dt');
    m.floor(M.soil, a, b, o - 0.7, o + 0.7, 0.55);
  }
}

export function ground(c: Ctx) {
  ROOMS.forEach((r, i) => { if (r.y === undefined) shopfront(c, r, i); else if (c.m.near) interior(c, r, i); });
  passageWalls(c); podium(c); walls(c);
  TENANCIES.forEach((t, i) => terrace(c, t, i));
}
