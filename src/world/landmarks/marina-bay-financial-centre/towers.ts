import { offsetRing, type MeshBuilder, type Surface, type Vec2, type Vec3 } from '../_kit/kit';
import { crownFar, facade, M, relief, signPatch, type FacadeOpts } from './facade';
import { CANOPIES, DROPOFF3, F1, F2, F3, T1, T2, T3, rect, routeClear, type Roof, type TowerFrame } from './layout';
import { LOBBY, lobbyRun } from './lobby';
import { along, bar, ccw, coping, fin, gable, hAt, mix2, post, rail, roofCap, sides, slice, taper, volume, wallSide, type Side } from './shape';
import { exposed, exposure, inRing, roomDepth, unburied } from './site';

const BASE = -3;
const west = (d: Side) => d.n[0] < -0.7, east = (d: Side) => d.n[0] > 0.7, north = (d: Side) => d.n[1] < -0.7;

// Towers 1 and 2: blue-green glass with one projecting shade per floor; the Tower 1 annex has two.
const A1: FacadeOpts = { glass: 0x568aa2, shade: 0x5c6c78, floor: T1.floor, cover: 0.03, depth: 0.55, band: 0.24, bandRefl: 0.8, blinds: 0.16, inside: 0.4, lit: 0.25, warm: 0.25, full: 0.03, scatter: 0.3, seed: 11 };
const t1Glass = facade(A1);
const t1Annex = facade({ ...A1, seed: 12, per: 2, cover: 0.025, depth: 0.4, band: 0.22, annex: true });
const t1Louvre = facade({ ...A1, per: 2, cover: 0.035, depth: 0.4, shade: 0x8a98a2, shadeTone: 0.6 });
const t1CrownFar = crownFar(0x4c6c80, 0x5c6c7a);

const A2: FacadeOpts = { glass: 0x52809e, shade: 0x62727e, floor: T2.floor, cover: 0.03, depth: 0.5, band: 0.26, bandRefl: 0.75, bandTone: 0.4, blinds: 0.12, lit: 0.24, warm: 0.2, full: 0.04, scatter: 0.3, seed: 21 };
const t2Glass = facade({ ...A2, crown: T2.crown, crownLines: true, crownGlow: 0.8 });
const t2Louvre = facade({ ...A2, per: 2, cover: 0.035, depth: 0.4, shade: 0x8a98a2, shadeTone: 0.6, crown: T2.crown, crownGlow: 0.05 });
const t2Annex = facade({ ...A2, seed: 22 });
const t2AnnexLouvre = facade({ ...A2, seed: 22, per: 2, cover: 0.035, depth: 0.4, shade: 0x8a98a2, shadeTone: 0.6 });

// Tower 3: a broad pale band at every slab over darker glass; sparser, warmer light on the wings.
const A3: FacadeOpts = { glass: 0x52769e, shade: 0x8094aa, floor: T3.floor, cover: 0.025, at: 0.3, depth: 0.4, band: 0.3, bandRefl: 1.45, bandTone: 0.95, reflect: 0.9, inside: 0.22, blinds: 0.06, lit: 0.21, warm: 0.45, scatter: 0.35, full: 0.01, seed: 31, plant: 182 };
const t3Glass = facade({ ...A3, crown: T3.crown, crownGlow: 0.06 });
const t3GlassB = facade({ ...A3, seed: 32, crown: T3.crown, crownGlow: 0.05 });
const t3Infill = facade({ glass: 0x5a869e, shade: 0x7e94a8, floor: T3.floor, cover: 0, depth: 0, band: 0.2, bandRefl: 0.8, inside: 0.45, reflect: 1.0, contrast: 1.8, blinds: 0.2, lit: 0.26, warm: 0.2, full: 0.03, slots: true, seed: 33 });
// Returns beside the infill show their slab edges.
const t3Return = facade({ ...A3, seed: 34, band: 0.15, bandTone: 1.3, bandRefl: 0.45, inside: 0.4, contrast: 1.6, cover: 0.02, at: 0.16, depth: 0.3, slots: true });

function inFrame(b: MeshBuilder, F: TowerFrame, fn: () => void) { b.at(F.x, 0, F.z, F.rot, fn); }

const COVERS = [...CANOPIES.map((c) => c.F.ring(c.ring)), F3.ring(DROPOFF3.ring)];

/** Wraps the ground floors, which both tower shells share. */
export const shared = { run: (fn: () => void) => fn() };

/** Ground floor: modelled lobbies on exposed stretches at LOD0. */
function lobby(b: MeshBuilder, F: TowerFrame, d: Side) {
  const lob = slice(d, BASE, LOBBY);
  // Work on a plumb copy of the side.
  const v: Side = { ...lob, a1: lob.a, b1: lob.b };
  // Walls buried between adjoining volumes would cut through the modelled rooms.
  const flat = (a: number, c: number) => {
    if (c - a > 0.01) for (const [p, q] of unburied(F, v, a, c)) wallSide(b, M.lobby, slice(v, BASE, LOBBY, p / v.len, q / v.len));
  };
  if (b.lod !== 0) { wallSide(b, M.lobby, lob); return; }
  if (d.len < 4) { flat(0, v.len); return; }
  const runs = exposed(F, v, 3, 4);
  const A = along(v);
  let u = 0;
  for (const [a, c] of runs) {
    flat(u, a); u = c;
    const space = roomDepth(F, v, a, c, 17) - 0.5;
    if (space < 5) { wallSide(b, M.lobby, slice(v, BASE, LOBBY, a / v.len, c / v.len)); continue; }
    const p = A.at((a + c) / 2, 0, 3), q = F.at(p[0], p[2]);
    const covered = COVERS.some((r) => inRing(q[0], q[1], r));
    const room = Math.min(...[a, c].map((e) => { const w = A.at(e, 0, 0), l = F.at(w[0], w[2]); return routeClear(l[0], l[1]); }));
    lobbyRun(b, v, a, c, { depth: Math.min(space, c - a > 20 ? 10 : c - a > 8 ? 8 : 6), recess: Math.min(5, space - (c - a > 20 ? 10 : 8)), reach: covered ? 0 : Math.min(3.2, room - 2.5), seed: Math.round(q[0] * 7 + q[1] * 13) });
  }
  flat(u, v.len);
}

/** Modelled shades and mullions matching the shader's grid. */
function reliefOn(b: MeshBuilder, F: TowerFrame, d: Side, s: Surface, y0: number, off: number) {
  const R = relief.get(s);
  if (!R || b.lod > 1 || d.len < 4) return 0;
  const T = taper(d), top = Math.max(d.y1a, d.y1b), seen = exposure(F, d);
  // The middle LOD keeps the shades on the faces the tracks see.
  const mid = b.lod === 1;
  if (mid && seen < 0.6) return 0;
  const runs = (y: number) => exposed(F, d, y, 2).map(([a, c]): [number, number] => [a / d.len, c / d.len]);
  const low = runs(12), high = runs(40), upper = runs(170);
  const shadeTop = Math.min(top, seen > 0.4 ? 400 : 120), finTop = Math.min(top, seen > 0.6 ? 160 : 60);
  // Narrow strips keep painted shades, which do not read as teeth from the street.
  const broad = R.depth > 0 && high.some(([a, c]) => (c - a) * d.len >= 14);
  const shades = (m: MeshBuilder, from: number, to: number) => {
    if (!broad) return;
    m.begin(R.shade);
    for (let i = Math.floor(from / R.floor) * R.per; ; i++) {
      const y = ((i / R.per) + R.at) * R.floor;
      if (y > to) break;
      if (y <= from || y < y0 + 0.5) continue;
      const sp = T.span(y + 0.2);
      if (!sp) break;
      for (const [a, c] of y < 20 ? low : y > 130 ? upper : high) {
        const k0 = Math.max(a, sp[0], 0.6 / d.len), k1 = Math.min(c, sp[1], 1 - 0.6 / d.len);
        if ((k1 - k0) * d.len > 0.5) fin(m, T, k0, k1, y - 0.05, mid ? 0.16 : 0.1, 0, R.depth, !mid);
      }
    }
  };
  const fins = (m: MeshBuilder, from: number, to: number, every = 1) => {
    m.begin(R.fin);
    const ua = T.u(T.at(0, from)) + off, ub = T.u(T.at(1, from)) + off;
    for (let i = Math.ceil(ua / R.pane); i * R.pane < ub; i++) {
      if (i % every) continue;
      const u = i * R.pane - off;
      const kAt = (y: number) => { const p = T.u(T.at(0, y)), q = T.u(T.at(1, y)); return (u - p) / (q - p); };
      const k0 = kAt(from);
      if (k0 * d.len < 0.4 || (1 - k0) * d.len < 0.4 || !(from > 130 ? upper : high).some(([a, c]) => k0 > a && k0 < c)) continue;
      let y1 = Math.min(to, T.hi(k0) - 0.1), k1 = kAt(y1);
      // Stop where a leaning edge crosses the mullion.
      for (let j = 0; j < 6 && (k1 < 0 || k1 > 1); j++) { y1 = from + (y1 - from) * 0.7; k1 = kAt(y1); }
      if (y1 - from < 2 || k1 < 0 || k1 > 1) continue;
      post(m, T, k0, k1, from, y1, 0.07, 0, 0.16);
    }
  };
  if (mid) {
    b.shade({ phase: off }, () => shades(b, y0, top));
    return broad ? Math.round(top) : 0;
  }
  // The short return of the Tower 1 annex keeps painted mullions, which do not break into dashes.
  const lowFins = F === F1 && d.n[1] > 0.7 && d.a[0] > 42 && d.b[0] > 42 ? 0 : finTop;
  b.shade({ phase: off }, () => { shades(b, y0, shadeTop); fins(b, y0, lowFins); });
  b.detail('high', (m) => {
    m.shade({ phase: off }, () => { shades(m, shadeTop, top); fins(m, finTop, Math.min(top, 200)); });
    // brackets under the lower shades
    if (broad) for (let y = (Math.ceil(y0 / R.floor) + R.at) * R.floor; y < Math.min(top, 50); y += R.floor) {
      m.begin(R.fin);
      for (const [a, c] of high) for (let k = a + 0.75 / d.len; k < c; k += 3 / d.len) post(m, T, k, k, y - 0.2, y - 0.05, 0.06, 0, R.depth * 0.8);
    }
  }, { light: 'none' });
  b.detail('ultra', (m) => {
    // transoms along the head of each spandrel on the lower floors
    m.begin(R.fin);
    for (let y = (Math.ceil(y0 / R.floor) + R.band) * R.floor; y < Math.min(top, 90); y += R.floor) {
      for (const [a, c] of high) fin(m, T, a, c, y - 0.04, 0.08, 0, 0.08);
    }
  }, { light: 'none' });
  return (broad ? Math.round(shadeTop) : 0) + 1000 * Math.floor(lowFins);
}

/** Lobby below LOBBY, tower skin above. */
function skin(b: MeshBuilder, F: TowerFrame) {
  return (d: Side, s: Surface) => {
    const off = d.i * 15;
    if (b.lod === 2) { wallSide(b, s, d, 1, off); return; }
    const low = Math.min(d.y0a, d.y0b) < LOBBY;
    if (low) shared.run(() => {
      lobby(b, F, d);
      b.begin(M.coping);
      fin(b, taper(d), 0, 1, LOBBY - 0.1, 0.45, -0.5, 0.45);
    });
    const y0 = low ? LOBBY : Math.min(d.y0a, d.y0b);
    const phase = reliefOn(b, F, d, s, y0, off);
    b.shade({ phase }, () => wallSide(b, s, low ? slice(d, LOBBY, 1e4) : d, 1, off));
  };
}

function edgeBlade(b: MeshBuilder, s: Surface, a: Vec2, c: Vec2, top: Roof, w = 0.35) {
  b.beam(s, [a[0], LOBBY, a[1]], [c[0], top(c[0], c[1]), c[1]], w, w);
}

/** Reverse a side so it faces inward. */
const inward = (d: Side): Side => ({ ...d, a: d.b, b: d.a, a1: d.b1, b1: d.a1, y0a: d.y0b, y0b: d.y0a, y1a: d.y1b, y1b: d.y1a, n: [-d.n[0], -d.n[1]] });

/** Hollow parapet screen with a recessed flat roof deck, open to the sky for gliders overhead. */
function crownTop(b: MeshBuilder, plan: readonly Vec2[], roof: Roof, inner: Surface, drop = 2.5) {
  const lo = Math.min(...plan.map((p) => roof(p[0], p[1])));
  const deck = lo - drop;
  if (b.lod === 2) { roofCap(b, M.roof, plan, roof); return deck; }
  const ins = offsetRing(plan, -0.6), outer = ccw(plan);
  for (const d of sides(ins, ins, deck, roof)) wallSide(b, inner, inward(d));
  for (let i = 0; i < ins.length; i++) {
    const j = (i + 1) % ins.length, P = (p: Vec2): Vec3 => [p[0], hAt(roof, p), p[1]];
    b.quad(M.coping, P(outer[i]), P(outer[j]), P(ins[j]), P(ins[i]));
  }
  roofCap(b, M.roof, ins, deck);
  return deck;
}

function beacon(b: MeshBuilder, p: Vec2, roof: Roof) {
  if (b.lod < 2) b.block(M.beacon, p[0], roof(p[0], p[1]), p[1], 0.8, 0.8, 0.8);
}

function plantBoxes(b: MeshBuilder, y: number, list: [number, number, number, number, number][]) {
  if (b.lod === 2) return;
  for (const [x, z, w, d, h] of list) {
    b.block(M.plant, x, y, z, w, h, d, { top: M.unit });
    if (b.lod === 0) for (let i = -1; i <= 1; i += 2) b.cylinder(M.unit, x + (i * w) / 4, y + h, z, Math.min(1.2, d / 4), 0.8, 10);
  }
}

// ---------------- Tower 1 ----------------
/** Open crown: glass, mullions and louvres around a braced steel frame. */
function openCrown(b: MeshBuilder, d: Side) {
  const y0 = T1.soffit, s = along(d), near = b.lod === 0;
  wallSide(b, M.crownGlass, d);
  // mullions
  const n = Math.max(1, Math.round(d.len / (near ? 1.5 : 4.5)));
  for (let i = 0; i <= n; i++) {
    const u = (i / n) * d.len, t = s.top(u);
    if (t > y0 + 0.3) bar(b, M.crownBar, d, u, y0, t, near ? 0.08 : 0.14, -0.1, 0.08);
  }
  // One shade per storey, as on the shaft below; the west face carries two.
  const step = west(d) ? 2.15 : T1.floor;
  for (let y = y0 + step * 0.75; y < Math.max(d.y1a, d.y1b) - 0.3; y += step) {
    const cross = ((y - d.y1a) / (d.y1b - d.y1a)) * d.len;
    const u0 = d.y1a > d.y1b ? 0 : Math.max(0, cross), u1 = d.y1a > d.y1b ? Math.min(d.len, cross) : d.len;
    rail(b, M.crownBar, d, u0, u1, y - 0.08, near ? 0.14 : 0.22, 0, near ? 0.6 : 0.7);
  }
  // primary steel set back inside the glass
  const bays = Math.max(1, Math.round(d.len / 8)), W = d.len / bays, o = -1.5, w = near ? 0.25 : 0.35;
  for (let i = 0; i < bays; i++) {
    const ua = i * W + 0.5, ub = (i + 1) * W - 0.5;
    if (s.top(ua) > y0 + 1) b.beam(M.crownSteel, s.at(ua, y0, o), s.at(ua, s.top(ua) - 0.4, o), w);
    for (let y = y0; ; y += 8.6) {
      const ya = Math.min(y + 8.6, s.top(ua) - 0.5), yb = Math.min(y + 8.6, s.top(ub) - 0.5);
      if (Math.min(ya, yb) < y + 1.5) break;
      b.beam(M.crownSteel, s.at(ua, ya, o), s.at(ub, yb, o), w);
      if (i % 2 === 0) b.beam(M.crownSteel, s.at(ua, y, o), s.at(ub, yb, o), w * 0.7);
      else if (near) b.beam(M.crownSteel, s.at(ub, y, o), s.at(ua, ya, o), w * 0.7);
    }
  }
}

export function tower1(b: MeshBuilder) {
  inFrame(b, F1, () => {
    const { core, roof, deck, soffit, terrace, terraceBack } = T1;
    volume(b, core, BASE, deck, (d) => (west(d) ? t1Louvre : t1Glass), { each: skin(b, F1), roof: M.terrace });

    // Recessed terrace of the top-floor bar behind slim pale frames on the north and east.
    if (b.lod < 2) {
      for (const d of sides(terraceBack, terraceBack, deck, soffit)) {
        const mid = mix2(d.a, d.b, 0.5);
        if ([Math.abs(mid[1] - 8.5), Math.abs(mid[0] - 38.5), Math.abs(mid[0] - 9), Math.abs(mid[1] - 31)].some((v) => v < 0.01)) wallSide(b, M.lantern, d, 1, d.i * 13);
      }
      roofCap(b, M.terraceSoffit, terrace, soffit, true);
    }
    for (const d of sides(core, core, deck, roof)) {
      const open = north(d) || east(d), s = along(d);
      // Faces run left to right from outside: the north face starts at the north-east corner.
      const u0 = open && !north(d) ? d.len - 26.5 : 0, u1 = north(d) ? 33.5 : d.len;
      const low = (a: number, c: number) => {
        if (c - a <= 0.1) return;
        const q = slice(d, deck, soffit, a / d.len, c / d.len), sf = west(d) ? t1Louvre : t1Glass;
        b.shade({ phase: reliefOn(b, F1, q, sf, deck, d.i * 15) }, () => wallSide(b, sf, q, 1, d.i * 15));
      };
      if (!open) low(0, d.len);
      else {
        low(0, u0); low(u1, d.len);
        const nb = Math.round((u1 - u0) / 6.7);
        if (b.lod === 2) wallSide(b, M.lantern, slice(d, deck, soffit, u0 / d.len, u1 / d.len));
        else {
          rail(b, M.column, d, u0, u1, soffit - 0.6, 0.6, -0.8, 0.05);
          rail(b, M.dark, d, u0, u1, deck + 1.05, 0.06, -0.1, 0);
          if (b.lod === 0) b.quad(M.canopyGlass, s.at(u0, deck, -0.05), s.at(u1, deck, -0.05), s.at(u1, deck + 1.05, -0.05), s.at(u0, deck + 1.05, -0.05));
        }
        for (let i = 0; i <= nb; i++) {
          const u = Math.min(d.len - 0.3, Math.max(0.3, u0 + ((u1 - u0) * i) / nb));
          if (b.lod === 2) b.quad(M.column, s.at(u - 0.4, deck, 0.1), s.at(u + 0.4, deck, 0.1), s.at(u + 0.4, soffit, 0.1), s.at(u - 0.4, soffit, 0.1));
          else bar(b, M.column, d, u, deck, soffit - 0.6, 0.85, -1.0, -0.05, true);
        }
      }
      const g = gable(d, soffit, 0, d.len);
      if (!g) continue;
      if (b.lod === 2) wallSide(b, t1CrownFar, g, 1, d.i * 15);
      else openCrown(b, g);
    }
    if (b.lod === 2) roofCap(b, M.roof, core, roof);
    else {
      roofCap(b, M.roof, T1.crownFloor, soffit);
      coping(b, M.crownBar, core, roof, 0.4);
      // Roof trusses across the opening.
      const w = b.pick(0.3, 0.45);
      for (let x = 8; x < 40; x += 8) {
        // stop where the roof meets the soffit
        const tEnd = Math.min(x > 33 ? 80 - x : 50, 4.5 + (186.1 - 0.48 * x - soffit - 0.5) / 0.37);
        b.beam(M.crownSteel, [x, roof(x, 4.5) - 0.4, 5], [x, roof(x, tEnd) - 0.4, tEnd], w, w * 1.4);
      }
      for (let t = 12.5; t < 45; t += 8) {
        const sEnd = Math.min(42, (186.1 - 0.37 * (t - 4.5) - soffit - 0.5) / 0.48);
        b.beam(M.crownSteel, [0.5, roof(0.5, t) - 1, t], [sEnd, roof(sEnd, t) - 1, t], w, w * 1.4);
      }
      // Lift overrun and plant deep inside the frame.
      b.box(M.crownCore, [9, soffit, 14], [19, 167, 27], { top: M.roof });
      b.box(M.plant, [21, soffit, 14], [28, 160, 24], { top: M.unit });
      for (let i = 0; i < 4; i++) b.beam(M.crownSteel, [19, soffit, 14 + i * 4.3], [19, roof(19, 14 + i * 4.3) - 0.8, 14 + i * 4.3], w);
    }
    beacon(b, [0.6, 5], roof);

    const lo = T1.annex(0), hi = T1.annex(1);
    volume(b, lo, BASE, T1.annexRoof, (d) => ((Math.abs(d.a[0] - 42.3) < 0.01 && Math.abs(d.b[0] - 42.3) < 0.01) || (Math.abs(d.a[1] - 4.7) < 0.01 && Math.abs(d.b[1] - 4.7) < 0.01) ? null : t1Annex),
      { top: hi, roof: M.roof, each: skin(b, F1) });
    if (b.lod < 2) { coping(b, M.coping, hi, T1.annexRoof, 0.35); edgeBlade(b, M.trim, lo[0], hi[0], T1.annexRoof); edgeBlade(b, M.trim, lo[2], hi[2], T1.annexRoof); }
  });
}

// ---------------- Tower 2 ----------------
export function tower2(b: MeshBuilder) {
  inFrame(b, F2, () => {
    const { core, roof } = T2;
    volume(b, core, BASE, roof, (d) => (west(d) || d.n[1] > 0.9 ? t2Louvre : t2Glass), { each: skin(b, F2) });
    const y = crownTop(b, core, roof, M.plant, 3);
    plantBoxes(b, y, [[20, 20, 18, 12, 4], [38, 22, 10, 10, 4.5]]);
    beacon(b, [52.2, 4], roof);
    if (b.lod < 2) {
      // Building maintenance crane.
      b.beam(M.steel, [44, y, 18], [44, roof(44, 18) + 9, 18], 0.9);
      b.beam(M.steel, [36, roof(44, 18) + 8.5, 18], [56, roof(44, 18) + 8.5, 18], 0.6);
    }
    const inside = (p: Vec2) => p[0] > 0.1 && p[1] > 0.1;
    const u0 = T2.upper(0), u1 = T2.upper(1);
    volume(b, u0, BASE, T2.upperRoof, (d) => (inside(d.a) && inside(d.b) ? null : west(d) ? t2AnnexLouvre : t2Annex), { top: u1, roof: M.roof, each: skin(b, F2) });
    const l0 = T2.lower(0), l1 = T2.lower(1);
    const outerL = (d: Side) => west(d) || d.n[1] > 0.7 || east(d) || (north(d) && d.b[0] < -5);
    volume(b, l0, BASE, T2.lowerRoof, (d) => (!outerL(d) ? null : west(d) || d.n[1] > 0.7 ? t2AnnexLouvre : t2Annex), { top: l1, roof: M.roof, each: skin(b, F2) });
    if (b.lod < 2) {
      coping(b, M.coping, u1, T2.upperRoof, 0.35); coping(b, M.coping, l1, T2.lowerRoof, 0.35);
      edgeBlade(b, M.trim, u0[1], u1[1], T2.upperRoof);
      edgeBlade(b, M.trim, l0[0], l1[0], T2.lowerRoof); edgeBlade(b, M.trim, l0[7], l1[7], T2.lowerRoof);
      b.block(M.plant, -5.5, 162, 30, 4, 3, 14, { top: M.unit });
    }
  });
}

// ---------------- Tower 3 ----------------
/** Compact lit patch where the crown signs hang. `corner` is the plan corner it sits beside. */
function crownPatch(b: MeshBuilder, d: Side, corner: Vec2, y: number, w = 20, h = 6.6) {
  const nearA = Math.hypot(d.a1[0] - corner[0], d.a1[1] - corner[1]) < 1;
  const c = mix2(d.a1, d.b1, 0), e = mix2(d.a1, d.b1, 1), L = Math.hypot(e[0] - c[0], e[1] - c[1]);
  const mid = nearA ? 6 + w / 2 : L - 6 - w / 2;
  const P = (u: number, v: number): Vec3 => { const p = mix2(c, e, u / L); return [p[0] + d.n[0] * 0.6, v, p[1] + d.n[1] * 0.6]; };
  b.quad(signPatch, P(mid - w / 2, y), P(mid + w / 2, y), P(mid + w / 2, y + h), P(mid - w / 2, y + h), [-1, -1, 1, 1]);
}

export function tower3(b: MeshBuilder) {
  inFrame(b, F3, () => {
    const a0 = T3.wingA(0), a1 = T3.wingA(1), b0 = T3.wingB(0), b1 = T3.wingB(1);
    const fill = skin(b, F3);
    const wing = (outer: (d: Side) => boolean, s: Surface, corner: Vec2, y: number) => {
      return {
        pick: (d: Side) => (outer(d) ? s : t3Return),
        each: (d: Side, sf: Surface) => { fill(d, sf); if (outer(d)) crownPatch(b, d, corner, y); },
      };
    };
    // Shaded glazing on the outer faces of each wing, flush glass on the recessed returns.
    const A = wing((d) => north(d) || west(d), t3Glass, [0, 0], 226.5);
    const B = wing((d) => east(d) || d.n[1] > 0.9, t3GlassB, [T3.size, T3.size], 218.8);
    volume(b, a0, BASE, T3.roofA, A.pick, { top: a1, each: A.each });
    volume(b, b0, BASE, T3.roofB, B.pick, { top: b1, each: B.each });
    const ya = crownTop(b, a1, T3.roofA, M.plant, 2.5), yb = crownTop(b, b1, T3.roofB, M.plant, 2);
    plantBoxes(b, ya, [[18, 20, 16, 14, 4]]);
    plantBoxes(b, yb, [[50, 40, 8, 16, 3]]);
    beacon(b, [0.6, 0.6], T3.roofA); beacon(b, [59.6, 59.6], T3.roofB);
    volume(b, T3.infillNE, BASE, T3.launchY, t3Infill, { roof: M.deck, each: fill });
    volume(b, T3.infillSW, BASE, T3.infillSWRoof, t3Infill, { roof: M.roof, each: fill });
    if (b.lod < 2) {
      edgeBlade(b, M.blade, a0[1], a1[1], T3.roofA, 0.45); edgeBlade(b, M.blade, a0[5], a1[5], T3.roofA, 0.45);
      edgeBlade(b, M.blade, b0[1], b1[1], T3.roofB, 0.45); edgeBlade(b, M.blade, b0[5], b1[5], T3.roofB, 0.45);
      // Chevrons on the launch deck, pointing east off the north-east terrace.
      for (let i = 0; i < 3; i++) {
        const c = mix2([47, 8], [55, 8], i / 2), h = T3.launchY + 0.05;
        for (const sg of [-1, 1]) {
          const p: Vec2 = [c[0] + 1.7, c[1]], q: Vec2 = [c[0] - 1.7, c[1] + sg * 3.1];
          roofCap(b, M.mark, [p, q, [q[0] - 1, q[1]], [p[0] - 1, p[1]]], h);
        }
      }
      b.extrude(M.coping, rect(41.5, 1.8, 58.4, 2.3), T3.launchY, T3.launchY + 0.4);
    }
  });
}
