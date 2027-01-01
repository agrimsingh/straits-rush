// TPI Building on the corner of Cross Street and Cecil Street: five floors of bronze curtain wall with
// alternating spandrel and vision bands, a chamfered entrance corner under a blue sign band, a pale
// stone fascia over a recessed ground floor and a white parapet.
import { frameOn } from '../../../buildings/hero/api';
import { shadeHex } from '../../../buildings/core/geom';
import { S, SIDES, hash, lin, mix3, on, sub } from './kit';
import type { HeroFrame, Kit, Surf, Vec2, Wash, Win } from './kit';
import { look } from './look';
import { tenancy } from './rooms';

/** Cross Street front, left to right seen from the street. */
const F = frameOn([-410.3, 90.3], [-380.1, 109.7]);
// The mapped block is shallower than the real one, so the front stands a little proud of it.
const LEN = F.len, DEP = 11.7, OUT = 2.0, CA = 6.0, CB = 4.6;
const HEAD = 3.9, B0 = 5.8, FH = 3.6, NF = 5, ROOF = B0 + NF * FH, TOP = 26, REC = 2.2;

const NEUTRAL = lin('#eef0f4'), WARM = lin('#ffdcb4');

function mats() {
  const g = look.wash, fill = look.tpiFill * g;
  const body = (k: number): Wash => (_x, h, _z, _nx, ny) => {
    const f = ny > 0.5 ? 0.5 : 1, low = Math.exp(-Math.max(0, h - 4) / 8);
    return mix3(NEUTRAL, fill * k * f * 0.7, WARM, fill * k * f * (0.3 + 1.2 * low));
  };
  const under: Wash = () => mix3(WARM, 0.45 * g);
  const w1 = body(1), w2 = body(0.6);
  const stone = (tint: string, w: Wash, o: Partial<Surf> = {}) => S('limestone', tint, { wear: 0.15, rough: 0.6, detail: 0.6, flood: w, ...o });
  const span = (k: number) => S('paint', shadeHex(look.spandrel, k), { rough: 0.18, metal: 0.35, detail: 0, wear: 0.05, glow: look.spanGlow * look.glow, glowColor: '#ffe0c8' });
  return {
    stone: stone(look.stone, w1, { split: 4 }),
    trim: stone(look.stone, w1),
    inner: stone(shadeHex(look.stone, 0.95), under),
    joint: stone(shadeHex(look.stone, 0.7), w2),
    parapet: S('paint', '#d6d6d2', { rough: 0.5, detail: 0.3, flood: body(1.2) }),
    soffit: S('paint', '#b8b4ac', { rough: 0.7, detail: 0.2, flood: under }),
    span: [span(1), span(0.93), span(1.07)],
    grey: [1, 0.95, 1.05].map((q) => ({ ...span(1), tint: shadeHex('#4c4a4c', q) })),
    mull: S('aluminium', '#8a827c', { rough: 0.45, metal: 0.3, detail: 0.2, flood: body(0.5) }),
    blue: S('paint', look.blue, { rough: 0.4, detail: 0, glow: 0.08 * look.glow, glowColor: '#e0e8ff' }),
    pave: S('paving', '#8a847c', { wear: 0.3, flood: under }),
    step: S('granite', '#7a4a40', { rough: 0.5, flood: under }),
    dark: S('paint', '#2c2a2a', { rough: 0.5, detail: 0 }),
    lamp: S('emissive', '#e8e4dc', { glow: 1.5 * look.glow, glowColor: '#ffe2c0' }),
    roof: S('roof', '#86847e', { wear: 0.4 }),
    plant: S('louvre', '#8e9092', { metal: 0.2, flood: w2 }),
    party: S('concrete', '#a8a6a0', { wear: 0.3, flood: w2 }),
  };
}
type Mats = ReturnType<typeof mats>;

const glass = (o: Partial<Win>): Win => ({ room: 'office-open', tint: look.bronze, reflect: 0.75, depth: 7, lit: 0, ...o });

function curtain(k: Kit, M: Mats, f: HeroFrame, salt: number, plan?: Record<number, [number, number, number][]>, grey = false) {
  const span = grey ? M.grey : M.span, tint = grey ? '#4a4a50' : look.bronze;
  const L = f.len, n = Math.max(2, Math.round(L / 1.25)), p = L / n, per = n % 3 === 0 || n > 12 ? 3 : 2;
  const SP = 1.75;
  if (k.far) {
    k.pane(f, 0, B0, L, ROOF, 0, glass({ lit: look.win * 1.1, kelvin: 4200, cell: [p * 3, FH], litShare: look.tpiLit, frame: [0, 0.48], frameColor: grey ? '#4c4a4c' : look.spandrel, seed: salt, tint }));
    k.use(span[0]); for (let i = 0; i < NF; i++) k.rect(f, 0, B0 + i * FH, L, B0 + i * FH + SP, 0.12);
    return;
  }
  const runs: [number, number][] = [];
  for (let i = 0; i < n; i += per) runs.push([i, n - i - per < 2 ? n : i + per]);
  if (runs.length > 1 && runs[runs.length - 1][0] < runs[runs.length - 2][1]) runs.pop();
  for (let fl = 0; fl < NF; fl++) {
    const y = B0 + fl * FH;
    runs.forEach(([a, b], r) => {
      const t = tenancy(salt, fl, r, runs.length, look.tpiLit, plan);
      k.pane(f, a * p, y + SP, b * p, y + FH, -0.04, glass({ ...t, tint, lit: +(t.lit * 1.25).toFixed(2), ...(k.near ? {} : { bars: [b - a, 1] as [number, number], frameColor: '#8a8078' }) }));
      if (k.near) for (let i = a; i < b; i++) k.use(span[Math.floor(hash(i, fl, salt) * 3)]).rect(f, i * p, y, (i + 1) * p, y + SP);
    });
    if (!k.near) k.use(span[0]).rect(f, 0, y, L, y + SP);
    k.use(M.mull);
    for (const h of [y, y + SP]) k.box(f, 0, h - 0.04, -0.04, L, h + 0.04, 0.04, k.near ? SIDES.front | SIDES.bottom : SIDES.front);
  }
  k.use(M.mull);
  for (let i = 0; i <= n; i++) k.box(f, i * p - 0.04, B0, -0.04, i * p + 0.04, ROOF, 0.05, k.near ? SIDES.front | SIDES.left | SIDES.right : SIDES.front);
}

function ground(k: Kit, M: Mats, f: HeroFrame, kind: 'front' | 'corner' | 'side' | 'back') {
  const L = f.len;
  const lobby = (o: Partial<Win>): Win => ({ room: 'lobby', tint: '#5a4a44', lit: look.lobby, kelvin: 3600, depth: 7, reflect: 0.25, frameColor: '#4a403a', ...o });
  if (k.far) { k.pane(f, 0, 0, L, HEAD, 0, lobby({ cell: [6, HEAD], litShare: 0.7, frame: [0.25, 0.15], frameColor: look.stone, seed: 5 })); return; }
  const d = -REC;
  if (kind === 'back') {
    k.use(M.inner).rect(f, 0, -0.5, L, HEAD, d);
    k.use(M.dark).rect(f, 3, 0, 6, 3, d + 0.03);
    return;
  }
  k.use(M.inner).rect(f, 0, -0.5, L, HEAD, d - 0.05);
  if (kind === 'corner') {
    const c = L / 2;
    k.pane(f, c - 2.3, 0.6, c + 2.3, HEAD - 0.2, d, lobby({ seed: 12, lit: look.lobby * 1.3, kelvin: 3400, bars: [4, 1] }));
    k.use(M.step);
    const n = k.near ? 4 : 1;
    for (let i = 0; i < n; i++) k.box(f, c - 2.1, 0, d, c + 2.1, (0.6 * (i + 1)) / n, d + 1.5 - i * 0.35, SIDES.front | SIDES.top | SIDES.left | SIDES.right);
    k.light(f, c, 3, -0.8, '#ffdcb8', 0.6 * look.lobby, 12, true);
  } else {
    const n = Math.max(1, Math.round(L / 5.5)), p = L / n;
    for (let i = 0; i < n; i++) {
      const a = i * p + 0.7, b = (i + 1) * p - 0.7, r = hash(i, kind.length, 3);
      k.pane(f, a, 0.7, b, HEAD - 0.35, d, lobby({ seed: 20 + i * 3 + kind.length, room: r < 0.3 ? 'office' : 'lobby', lit: +(look.lobby * (0.55 + 0.6 * r)).toFixed(2), kelvin: r < 0.5 ? 3400 : 4200, bars: [3, 1] }));
    }
    k.use(M.inner);
    for (let i = 0; i <= n; i++) if (i < n || kind === 'front') { const s = Math.min(L - 0.5, Math.max(0.5, i * p)); k.box(f, s - 0.4, 0, -0.9, s + 0.4, HEAD, -0.1, SIDES.front | SIDES.left | SIDES.right | SIDES.back); }
    if (kind === 'front') k.light(f, L * 0.6, 3, -0.8, '#ffdcb8', 0.5 * look.lobby, 12, true);
  }
  if (k.near) { k.use(M.lamp); for (let s = 1.5; s < L - 1; s += 3) k.ceil(f, s - 0.15, -1.5, s + 0.15, -1.2, HEAD - 0.02); }
}

export function tpi(k: Kit) {
  const M = mats();
  const P: Vec2[] = [on(F, 0, OUT), on(F, LEN - CA, OUT), on(F, LEN, OUT - CB), on(F, LEN, -DEP), on(F, 0, -DEP)];
  const front = sub(F, 0, OUT, LEN - CA, OUT), corner = sub(F, LEN - CA, OUT, LEN, OUT - CB), side = sub(F, LEN, OUT - CB, LEN, -DEP), party = sub(F, LEN, -DEP, 0, -DEP), back = sub(F, 0, -DEP, 0, OUT);
  const faces: [HeroFrame, 'front' | 'corner' | 'side' | 'back'][] = [[front, 'front'], [corner, 'corner'], [side, 'side'], [back, 'back']];
  const plans: Record<string, Record<number, [number, number, number][]>> = {
    corner: { 0: [[0, 1, 0.7]], 1: [], 2: [[0, 1, 0.95]], 3: [[1, 1, 0.6]], 4: [[0, 0, 0.7]] },
    side: { 0: [[0, 1, 0.7]], 1: [], 2: [[0, 1, 0.95]], 3: [[0, 0, 0.6], [2, 3, 0.75]], 4: [[1, 2, 0.7]] },
    front: { 0: [[3, 5, 0.8]], 1: [[0, 1, 0.6]], 2: [[3, 5, 0.95]], 3: [[1, 2, 0.6]], 4: [] },
  };
  faces.forEach(([f, kind], i) => {
    ground(k, M, f, kind);
    if (kind === 'corner') {
      k.use(M.blue).rect(f, 0, HEAD, f.len, B0, 0.04);
      k.label(f, f.len / 2, HEAD + 0.9, 4.2, 0.8, 0.08, { text: 'CROSS', color: '#f4f4f0', glow: 1.0 * look.glow, font: 'serif', weight: 700 });
      k.label(f, f.len / 2, HEAD + 0.25, 4.4, 0.55, 0.08, { text: 'HOUSE', color: '#f4f4f0', glow: 1.0 * look.glow, font: 'serif', weight: 700 });
    } else {
      k.use(M.stone).rect(f, 0, HEAD, f.len, B0);
      if (k.near) { k.use(M.joint); for (let s = 1.5; s < f.len; s += 1.5) k.rect(f, s - 0.015, HEAD, s + 0.015, B0, 0.01); k.rect(f, 0, HEAD + 0.94, f.len, HEAD + 0.97, 0.01); }
      if (kind === 'front') k.label(f, f.len - 8, HEAD + 0.7, 7, 0.5, 0.04, { text: 'CROSS HOUSE', color: '#3a6ab0', glow: 0.8 * look.glow, weight: 600 });
    }
    if (kind === 'front') {
      // the western bays are plain grey glazing, split by a recessed slot
      const w = 11.5;
      curtain(k, M, sub(f, 0, 0, 5.2, 0), 90, undefined, true);
      k.use(M.dark).rect(f, 5.2, B0, 6.2, ROOF, k.far ? 0 : -0.6);
      if (!k.far) { k.side(f, 5.2, -0.6, 0, B0, ROOF, 1); k.side(f, 6.2, -0.6, 0, B0, ROOF, -1); }
      curtain(k, M, sub(f, 6.2, 0, w, 0), 91, undefined, true);
      curtain(k, M, sub(f, w, 0, f.len, 0), 50 + i * 7, plans[kind]);
    } else curtain(k, M, f, 50 + i * 7, plans[kind], kind === 'back');
    k.use(M.parapet).rect(f, 0, ROOF, f.len, TOP);
    if (!k.far) k.box(f, 0, TOP - 0.2, 0, f.len, TOP, 0.15, SIDES.front | SIDES.bottom);
  });
  k.use(M.party).rect(party, 0, -0.5, party.len, TOP);
  if (!k.far) {
    k.use(M.soffit).cap(P, HEAD, true);
    k.use(M.pave).cap(P, 0.08);
    // close the gaps between the recessed walls and against the neighbour
    k.use(M.inner).prism([on(F, REC + 0.1, OUT - REC - 0.1), on(F, LEN - CA - 1.2, OUT - REC - 0.1), on(F, LEN - REC - 0.1, OUT - CB - 1.0), on(F, LEN - REC - 0.1, -DEP + 0.1), on(F, REC + 0.1, -DEP + 0.1)], 0, HEAD, false);
    k.use(M.inner).rect(sub(F, 0, -DEP + 0.05, LEN, -DEP + 0.05), 0, 0, LEN, HEAD);
  }
  k.use(M.roof).cap(P, TOP);
  if (!k.far) {
    k.use(M.plant).slab(F, 8, -DEP + 1.5, 18, -DEP + 7, TOP, TOP + 2.4);
    k.slab(F, 21, -DEP + 2, 25, -DEP + 5, TOP, TOP + 1.5);
  }
}
