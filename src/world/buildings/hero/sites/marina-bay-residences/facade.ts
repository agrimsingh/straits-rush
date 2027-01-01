import { Rng, hashStr } from '../../../core/geom';
import type { Hex, Vec2 } from '../../../core/types';
import { LOCAL, at, frameOn } from '../../api';
import type { HeroFrame, HeroMesh, HeroSurface, HeroWindow } from '../../api';
import { EDGES, H, LEDGE, M, PROJ, REFL, along, coated, face, mitre, rowY, strip, wall, xz } from './kit';
import type { K } from './kit';
import { BAND, FIT, GRID, LOOK, NIGHT, edge, grade, railGrade, tile } from './look';
import { OFF, amenityLight, balconyPattern, bladePattern, lights, sidePattern } from './night';
import type { Lamp } from './night';
import { OCCUPANCY } from './occupancy';

const F = H.floor;
/** LOD1 casts the shadows at LOD0, so its surfaces sit just behind the LOD0 ones. */
export const back = (k: K) => (k.lod === 1 ? -0.3 : 0);
/** Beyond LOD0 the balcony rhythm is drawn flat through the glazing shader, which filters it. */
const flat = (k: K) => k.lod > 0 || LOOK.flat;
const r2 = (v: number) => Math.round(v * 100) / 100;
/** Keeps each pane its own room, so its frame stays on it. */
const OWN: [number, number, number, number] = [0, 0, 1, 1];

// ---------- layout ----------

/**
 * Which balcony panes take the divided layout at LOD1 and a tiled soffit at LOD0, read off 2012 photographs.
 * It shapes the daytime facade only; `night.ts` decides which rooms are lit.
 */
function divided(src: string, row: number, u0: number, u1: number, salt = ''): boolean {
  const map = OCCUPANCY[src], r = new Rng(hashStr(`${src}${salt}:${row}:${u0.toFixed(2)}`));
  const i = Math.min(map.length - 1, Math.max(0, Math.round(((H.last - 1 - row) / (H.last - H.band - 1)) * (map.length - 1))));
  const line = map[i], n = line.length;
  let best = 0;
  for (let c = Math.floor(u0 * n + 0.25); c < Math.max(Math.floor(u0 * n + 0.25) + 1, Math.ceil(u1 * n - 0.25)); c++) {
    const ch = line[Math.min(n - 1, Math.max(0, c))];
    if (ch === '.') continue;
    const l = ch <= '9' ? +ch : ch.charCodeAt(0) - 96;
    if (l > best) best = l;
  }
  if (best) return true;
  const fl = new Rng(hashStr(`${src}${salt}f${row}`)).next();
  const run = new Rng(hashStr(`${src}${salt}x${row}:${Math.floor(u0 * 4 + fl)}`));
  return run.chance(0.25 * (0.5 + fl)) && r.chance(0.85);
}

/** Projecting floor fin with a chamfered nose. */
export function ledge(m: HeroMesh, f: HeroFrame, s0: number, s1: number, y: number, d0: number, d1: number, t = 0.12) {
  const c = t * 0.35, P = (s: number, h: number, d: number) => at(f, s, y + h, d);
  m.use(M.fin);
  m.quad(P(s0, c, d1), P(s1, c, d1), P(s1, t - c, d1), P(s0, t - c, d1));
  m.quad(P(s0, t - c, d1), P(s1, t - c, d1), P(s1, t, d1 - c), P(s0, t, d1 - c));
  m.quad(P(s0, t, d1 - c), P(s1, t, d1 - c), P(s1, t, d0), P(s0, t, d0));
  m.use(M.finUnder);
  m.quad(P(s0, 0, d1 - c), P(s1, 0, d1 - c), P(s1, c, d1), P(s0, c, d1));
  m.quad(P(s0, 0, d0), P(s1, 0, d0), P(s1, 0, d1 - c), P(s0, 0, d1 - c));
}

// ---------- curtain wall ----------

export type Skin = 'live' | 'blind' | 'slots';
const SPAN = 0.9;

/** Flush curtain wall over rows [r0, r1): a spandrel at each floor and a fine grid over the vision glass. */
export function curtain(k: K, f: HeroFrame, key: string, s0: number, s1: number, r0: number, r1: number, d = 0, kind: Skin = 'live') {
  const m = k.m, len = s1 - s0, n = Math.max(1, Math.round(len / 1.5)), w = len / n;
  const Y = (r: number) => k.g + rowY(r), dd = d + back(k);
  const groups = Math.max(1, Math.round(n / 2.5)), g0 = (g: number) => Math.round((g * n) / groups);
  const lit1 = Math.min(r1, H.last);
  const light = kind === 'blind' || lit1 <= r0 ? (): Lamp => OFF : lights(key, groups, r0, lit1, key === 'e' ? bladePattern() : sidePattern());
  const seed0 = hashStr(key) % 999;
  if (k.lod === 2) {
    m.pane(f, s0, Y(r0), s1, Y(r1), d, { ...coated(seed0), bars: [n, r1 - r0], frameColor: GRID });
    for (let r = r0; r < r1; r++) for (let g = 0; g < groups; g++) {
      const l = light(r, g);
      if (l.level) m.pane(f, s0 + g0(g) * w, Y(r) + SPAN, s0 + g0(g + 1) * w, Y(r) + F, d + 0.1, { room: 'hotel', tint: LOOK.glass, lit: r2(l.level * LOOK.lit * FIT.far), kelvin: l.kelvin, reflect: REFL, seed: 10 + ((r + g) % 20) });
    }
    return;
  }
  // One sheet per storey, all alike, so the skin reads as a whole by day.
  for (let r = r0; r < r1; r++) {
    const y = Y(r);
    m.pane(f, s0, y, s1, y + F, dd, { ...coated(seed0), ...(r >= H.last ? { lit: 0.1 } : {}), crop: OWN, frame: [0, 0.1], frameColor: BAND, bars: [n, 2], grade: grade(0.1) });
    for (let g = 0; g < groups; g++) {
      const l = light(r, g);
      if (!l.level) continue;
      // Each pane of the room takes its own share of the light; the glass matches the sheet behind it.
      const room = new Rng(hashStr(`${key}${r}:${g}q`)), drop = room.chance(0.35) ? room.range(0.4, 1.1) : 0;
      for (let c = g0(g); c < g0(g + 1); c++) {
        const rr = new Rng(hashStr(`${key}${r}:${c}p`));
        const top = y + F - 0.2 - drop, e = 0.06;
        m.pane(f, s0 + c * w + e, y + SPAN, s0 + (c + 1) * w - e, top, dd + 0.04, {
          ...coated(100 + rr.int(0, 30)), crop: OWN, lit: r2(l.level * rr.range(0.75, 1.1) * LOOK.lit * FIT.wall), kelvin: l.kelvin,
        });
      }
    }
  }
}

// ---------- balcony blocks ----------

const DEPTH = LOOK.depth, DEEP = 2.0, SLAB = 0.3, RAIL = LOOK.rail;

interface Run { key: string; a: HeroFrame; b: HeroFrame; sa: number; sb: number; bays: number[][]; src: [string, number, number][] }
/** Polyline along the run at depth d, trimmed by `ta` and `tb` at the ends. */
const line = (R: Run, d: number, ta = 0, tb = 0): Vec2[] => [xz(R.a, R.sa + ta, d), mitre(R.a, R.b, d), xz(R.b, R.sb - tb, d)];

/** Relative widths of the bays between party walls. */
export const RUNS: Run[] = [
  { key: 's', a: EDGES[1], b: EDGES[2], sa: 4.2, sb: EDGES[2].len - 4.6, bays: [[1, 1.15, 0.9, 1.1], [1.1, 0.95, 1.05]], src: [['s', 0, 0.55], ['s', 0.55, 1]] },
  { key: 'n', a: EDGES[4], b: EDGES[5], sa: 5, sb: EDGES[5].len - 4.2, bays: [[1.25, 1], [1, 1.1, 1]], src: [['n0', 0, 1], ['n1', 0, 1]] },
];

/** Both amenity floors run over two storeys. */
const amenity = (r: number) => (r === H.spa || r === H.spa + 1 ? H.spa : r === H.lounge || r === H.lounge + 1 ? H.lounge : 0);
const AMEN: Record<number, { color: Hex; kelvin: number }> = { [H.spa]: { color: '#ffe4c4', kelvin: 4000 }, [H.lounge]: { color: '#ffd6ac', kelvin: 3600 } };

function endCap(k: K, f: HeroFrame, s: number, y0: number, y1: number, d0: number, d1: number, dir: 1 | -1, glazed: boolean) {
  const p = [at(f, s, y0, d0), at(f, s, y0, d1), at(f, s, y1, d1), at(f, s, y1, d0)];
  if (glazed) {
    const [a, b] = dir > 0 ? [d1, d0] : [d0, d1];
    k.m.window(at(f, s, y0, a), at(f, s, y0, b), at(f, s, y1, b), at(f, s, y1, a), { ...coated(Math.round(y0 + s)), grade: grade(0, 0.8) });
  } else face(k.m, p, along(f, dir));
}

/** Flush glass along the front of a run. */
function runSkin(k: K, R: Run, r0: number, r1: number, kind: Skin) {
  const L = line(R, PROJ);
  for (let i = 0; i < 2; i++) { const f = frameOn(L[i], L[i + 1]); curtain(k, f, `${R.key}${i}s`, 0, f.len, r0, r1, 0, kind); }
  for (const [f, s, dir] of [[R.a, R.sa, -1], [R.b, R.sb, 1]] as [HeroFrame, number, 1 | -1][]) endCap(k, f, s + dir * back(k), k.g + rowY(r0), k.g + rowY(r1), -0.3, PROJ + back(k), dir, true);
}

const PARTY: HeroSurface = { mat: 'panel', tint: '#8e98a4', wear: 0, rough: 0.7, detail: 0, fill: 0.3, glow: LOOK.body, glowColor: NIGHT };
const SOFFIT: HeroSurface = { mat: 'panel', tint: '#7c8692', wear: 0, rough: 0.8, detail: 0, fill: 0.25, glow: LOOK.body, glowColor: NIGHT };
function soffit(tiled: boolean, glow: number, color: Hex): HeroSurface {
  const s: HeroSurface = glow > 0 ? { ...SOFFIT, glow: Math.round(glow * 500) / 500, glowColor: color } : SOFFIT;
  return tiled ? { ...s, sculpt: { tile: 'soffit', far: true } } : s;
}

/** Furniture on a few balconies up close. */
function props(k: K, v: number) {
  return k.m.module(`props${v}`, (q) => {
    const y = SLAB;
    if (v === 0) {
      q.use({ mat: 'fabric', tint: '#8a8074' }).box(LOCAL, 0.8, y, -1.2, 2.6, y + 0.45, -0.6, 29);
      q.box(LOCAL, 0.8, y + 0.45, -1.25, 2.6, y + 0.8, -1.05, 29);
    } else if (v === 1) {
      q.use(M.aluDark).box(LOCAL, 0.5, y, -0.9, 1.1, y + 0.6, -0.35, 29);
      q.use(M.leaf).box(LOCAL, 0.45, y + 0.6, -0.95, 1.15, y + 1.9, -0.3, 29);
      q.use(M.timber).box(LOCAL, 2.2, y + 0.72, -1.1, 3.4, y + 0.77, -0.5, 17);
    } else {
      q.use(M.graniteDark).box(LOCAL, 0.3, y, -0.8, 5.7, y + 0.6, -0.3, 29);
      q.use(M.leaf).box(LOCAL, 0.35, y + 0.6, -0.75, 5.65, y + 1.55, -0.35, 29);
    }
  });
}

/** Glazing at the back of a balcony, drawn flat: the frame gives the handrail and the party walls. */
function rear(open: boolean, l: Lamp, h: number, w: number, am: boolean, ht = F - RAIL): HeroWindow {
  const cols = Math.max(1, Math.round(w / 1.5));
  const g = { ...grade(0.08, LOOK.rearGain), chroma: 0.2, steady: 0.8, recess: [0, 0.7] as [number, number] };
  const lit = l.level ? r2(l.level * LOOK.lit) : FIT.dim;
  const base: HeroWindow = { room: 'hotel', tint: '#3c5470', reflect: 0.3, depth: 4, seed: 20 + (h % 60), lit, kelvin: l.level ? l.kelvin : FIT.dimK, frameColor: BAND, grade: g };
  if (open) return { ...base, cell: [w / cols, ht], litShare: !l.level ? 1 : am ? FIT.amenPart : FIT.part, frame: [0.14, 0.14] };
  return { ...base, crop: OWN, blind: !am && h % 6 === 0 ? 0.25 : 0, frame: [am ? 0 : 0.06, 0.14], bars: [cols, 1] };
}

/** Balcony rooms of a run, two per bay, counted across both segments. */
function runLights(R: Run) {
  const cols = 2 * (R.bays[0].length + R.bays[1].length);
  return lights(`run${R.key}`, cols, H.band, H.last, balconyPattern(R.key === 'n' ? FIT.north : FIT.south));
}

/** Part [u0, u1] of a bay tile, so each room of the bay takes its own light. */
function part(m: HeroMesh, f: HeroFrame, a: number, e: number, y0: number, y1: number, u0: number, u1: number, s: HeroSurface, name: string, width: number) {
  const w = e - a, k = Math.round((w / width) * 1000) / 1000, span = width * k;
  m.use({ ...s, sculpt: { tile: name, far: true, repeat: 'u', scale: k } });
  m.quad(at(f, a + w * u0, y0), at(f, a + w * u1, y0), at(f, a + w * u1, y1), at(f, a + w * u0, y1), [0.002 * span + u0 * 0.996 * span, y0]);
  const n = m.uv.length;
  m.uv[n - 6] = m.uv[n - 4] = 0.002 * span + u1 * 0.996 * span;
}

function slot(k: K, R: Run, r: number, ta: number, tb: number) {
  const m = k.m, y = k.g + rowY(r), am = amenity(r), D = am ? DEEP : DEPTH, o = back(k);
  const front = line(R, PROJ + o, ta, tb), back_ = line(R, PROJ - D + o, ta, tb);
  const rail = am ? 1.35 : RAIL, light = runLights(R);
  const segs = [0, 1].map((i) => {
    const f = frameOn(front[i], front[i + 1]), b = frameOn(back_[i], back_[i + 1]);
    const off = (back_[i][0] - front[i][0]) * f.t[0] + (back_[i][1] - front[i][1]) * f.t[1];
    const ws = am ? [1, 1, 1].slice(0, f.len > 22 ? 3 : 2) : R.bays[i], tot = ws.reduce((s, v) => s + v, 0);
    const [src, u0, u1] = R.src[i];
    let acc = 0;
    const bays = ws.map((v, j) => {
      const p0 = acc / tot; acc += v; const p1 = acc / tot;
      const h = hashStr(`${R.key}${i}:${r}:${j}`);
      const U = (p: number) => u0 + (u1 - u0) * p;
      const l = !!am || divided(src, r, U(p0), U(p1));
      // Two rooms share each bay.
      const pm = (p0 + p1) / 2, c = 2 * (j + (i ? R.bays[0].length : 0));
      const halves: [number, number, boolean, Lamp][] = am ? [[p0, p1, true, amenityLight(`${R.key}${i}`, r, j, AMEN[am].color, AMEN[am].kelvin)]]
        : [[p0, pm, divided(src, r, U(p0), U(pm)), light(r, c)], [pm, p1, divided(src, r, U(pm), U(p1)), light(r, c + 1)]];
      const on = halves.map((q) => q[3]).filter((q) => q.level);
      const all: Lamp = on.length ? { ...on[0], level: on.reduce((s, q) => s + q.level, 0) / halves.length } : OFF;
      return { p0, p1, l, h, j, halves, all };
    });
    return { f, b, off, i, bays };
  });

  if (k.lod === 2) {
    for (const { f, bays } of segs) for (const { p0, p1, all: l, h } of bays) {
      m.pane(f, p0 * f.len, y, p1 * f.len, y + F, 0, {
        room: 'hotel', tint: '#4a5560', crop: OWN, lit: r2(l.level ? Math.max(FIT.dim, l.level * LOOK.lit * FIT.far * 1.3) : FIT.dim), kelvin: l.level ? l.kelvin : FIT.dimK, reflect: 0.3, seed: 20 + (h % 50),
        frame: [0.06, +(rail / F).toFixed(2)], frameColor: '#6a8aa8',
      });
    }
  } else if (flat(k)) {
    for (const { f, i, bays } of segs) {
      for (const { halves, h } of bays) halves.forEach(([p0, p1, open, l], t) => {
        m.pane(f, p0 * f.len, y + rail, p1 * f.len, y + F, 0, rear(open, l, h + t * 7, (p1 - p0) * f.len, !!am, F - rail));
      });
      const cols = Math.max(1, Math.round(f.len / 1.5));
      m.pane(f, 0, y, f.len, y + rail, 0, { ...coated(r * 2 + i), lit: FIT.railFar, kelvin: FIT.dimK, crop: OWN, bars: [cols, 1], frame: [0, 0.18], frameColor: BAND, grade: railGrade(0.07) });
    }
  } else {
    for (const { f, b, off, i, bays } of segs) {
      // Rear wall: one run of sliding doors per bay.
      for (const { p0, p1, l, h, j, halves, all } of bays) {
        const a = p0 * b.len, e = p1 * b.len, glow = all.level * LOOK.glow;
        const name = am ? `amen${(j + r) % 2}` : `bay${h % 12}`;
        const surf = (q: Lamp) => (q.level ? tile(name, q.level * LOOK.glow, q.color) : tile(name, LOOK.body, NIGHT));
        if (halves.length === 2 && (!!halves[0][3].level !== !!halves[1][3].level || halves[0][3].color !== halves[1][3].color)) {
          part(m, b, a, e, y + SLAB, y + F, 0, 0.5, surf(halves[0][3]), name, 6.4);
          part(m, b, a, e, y + SLAB, y + F, 0.5, 1, surf(halves[1][3]), name, 6.4);
        } else m.use(surf(all)).rect(b, a, y + SLAB, e, y + F, 0);
        // Ceiling over this bay, catching its light.
        const s0 = Math.max(0, off + a), s1 = Math.min(f.len, off + e);
        const c0 = j ? s0 : 0, c1 = j < bays.length - 1 ? s1 : f.len;
        const P = (s: number, d: number) => at(f, s, y + F, d);
        m.use(soffit(l, glow * 0.4, all.color)).quad(P(c0, -D), P(c1, -D), P(c1, 0), P(c0, 0));
        if (j && !am) {
          const s = off + a;
          m.use(PARTY).box(f, s - 0.12, y + SLAB, -D, s + 0.12, y + F, -0.15, 13);
        }
        const v = am ? 2 : h % 9;
        if (v < 3) m.place(props(k, v), f, s0 + 0.2, y, 0, { scale: [Math.min(1, (s1 - s0 - 0.4) / 6), 1, 0.8] });
      }
      // Balustrade. The shader draws the bright slab line along the foot, so it holds together at distance.
      const cols = Math.max(1, Math.round(f.len / 1.5));
      m.pane(f, 0, y, f.len, y + rail, 0, { ...coated(r * 2 + i), lit: FIT.rail, kelvin: FIT.dimK, crop: OWN, bars: [cols, 1], frame: [0, 0.18], frameColor: BAND, grade: railGrade(0.07) });
      m.use(edge()).rect(f, 0, y + rail - 0.12, f.len, y + rail + 0.1, 0.04);
    }
    strip(m.use(M.slab), front, back_, y + SLAB);
    if (amenity(r - 1) && !am) strip(m.use(M.slab), back_, line(R, PROJ - DEEP + o, ta, tb), y + SLAB);
    if (am && !amenity(r - 1)) strip(m.use(M.slab), line(R, PROJ - DEPTH + o, ta, tb), back_, y + SLAB);
  }
  // Closed ends of the slot.
  const inner = flat(k) ? PROJ + o : PROJ - D + o;
  for (const [f, s, dir] of [[R.a, R.sa + ta, -1], [R.b, R.sb - tb, 1]] as [HeroFrame, number, 1 | -1][]) {
    if (k.lod === 0 || ta || tb) endCap(k, f, s + dir * o, y, y + F, Math.min(inner, -0.3), PROJ + o, dir, true);
    if (!flat(k)) { m.use(PARTY); endCap(k, f, s - dir * 0.05, y + SLAB, y + F, inner, PROJ + o, dir > 0 ? -1 : 1, false); }
  }
}

/** The top two rows stop short on one side, as on the real tower. */
const trim = (R: Run, r: number): [number, number] => (r === H.last - 1 ? (R.key === 's' ? [8, 0] : [6, 0]) : r === H.last - 2 ? (R.key === 's' ? [4, 0] : [0, 0]) : [0, 0]);

function patch(k: K, R: Run, r: number, ta: number, tb: number) {
  const y = k.g + rowY(r), o = back(k);
  const fill = (f: HeroFrame, s0: number, s1: number, dir: 1 | -1) => {
    curtain(k, f, `${R.key}p`, s0, s1, r, r + 1, PROJ, 'blind');
    endCap(k, f, (dir < 0 ? s0 : s1) + dir * o, y, y + F, -0.3, PROJ + o, dir, true);
    k.m.use(M.slab).box(f, s0, y, PROJ - DEPTH + o, s1, y + F, PROJ + o, 16);
  };
  if (ta) fill(R.a, R.sa, R.sa + ta, -1);
  if (tb) fill(R.b, R.sb - tb, R.sb, 1);
}

export function balconies(k: K) {
  const m = k.m;
  for (const R of RUNS) {
    curtain(k, R.a, `${R.key}ma`, 0, R.sa, 0, H.rows, 0, 'slots');
    curtain(k, R.b, `${R.key}mb`, R.sb, R.b.len, 0, H.rows, 0, 'slots');
    runSkin(k, R, 0, H.band, 'blind');
    for (let r = H.band; r < H.last; r++) {
      const [ta, tb] = trim(R, r);
      slot(k, R, r, ta, tb);
      if (ta || tb) patch(k, R, r, ta, tb);
    }
    const o = back(k);
    if (k.lod) {
      // One glazed return per end over the untrimmed rows.
      endCap(k, R.a, R.sa - o, k.g + rowY(H.band), k.g + rowY(H.last - 2), -0.3, PROJ + o, -1, true);
      if (R.key === 'n') endCap(k, R.a, R.sa - o, k.g + rowY(H.last - 2), k.g + rowY(H.last - 1), -0.3, PROJ + o, -1, true);
      endCap(k, R.b, R.sb + o, k.g + rowY(H.band), k.g + rowY(H.last), -0.3, PROJ + o, 1, true);
    }
    runSkin(k, R, H.last, H.rows, 'slots');
    const front = line(R, PROJ + o), rear = line(R, -0.4);
    const top = k.g + rowY(H.rows), bot = k.g + rowY(0);
    strip(m.use(M.alu), front, rear, top);
    strip(m.use(M.aluDark), front, rear, bot, true);
    if (k.lod < 2) {
      wall(m.use(M.aluGrey), rear, top - 3, top, -1);
      if (!k.lod) for (let i = 0; i < 2; i++) { const f = frameOn(front[i], front[i + 1]); ledge(m, f, 0, f.len, top - 0.14, 0, 0.3, 0.16); }
    }
  }
}

/** South-west end with its tall recessed slot. */
export function endWall(k: K) {
  const m = k.m, f = EDGES[0], a = f.len - 9.5, b = a + 3, r0 = H.band, r1 = H.rows - 1, D = -2.2;
  curtain(k, f, 'w0', 0, f.len, 0, r0, 0, 'blind');
  curtain(k, f, 'w1', 0, a, r0, r1, 0, 'live');
  curtain(k, f, 'w2', b, f.len, r0, r1, 0, 'live');
  curtain(k, f, 'w3', 0, f.len, r1, H.rows, 0, 'blind');
  const y0 = k.g + rowY(r0), y1 = k.g + rowY(r1);
  if (k.lod === 2) { m.use(M.shadow).rect(f, a, y0, b, y1, 0); return; }
  m.use(M.aluDark).reveal(f, a, y0, b, y1, D + back(k), back(k));
  const light = lights('wslot', 1, r0, H.last, sidePattern());
  for (let r = r0; r < r1; r++) {
    const y = k.g + rowY(r), l = light(r, 0);
    if (flat(k)) m.pane(f, a, y, b, y + F, D + back(k), rear(r < H.last && divided('e', r, 0.4, 0.6, 'wslot'), l, r, 3, false, F));
    else {
      m.use(tile(`bay${r % 12}`, l.level ? l.level * LOOK.glow * 0.7 : LOOK.body, l.color, LOOK.fill * 0.5)).rect(f, a, y, b, y + F, D);
      m.use(M.aluDark).box(f, a, y, D, b, y + 0.3, -1.2, LEDGE);
    }
  }
}
