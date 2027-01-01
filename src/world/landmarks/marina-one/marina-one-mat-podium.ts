// Remodelled street-level podium of Marina One, shown by day. It lives in a detail layer so the baked light stays valid.
import type { MeshBuilder } from '../_kit/kit';
import type { Vec2, Vec3 } from '../_kit/meta';
import { CANOPY, LINK_INSET, WALKWAY, type Front } from './fronts';
import { MID, O, OF, R, RF } from './layout';
import { C, mark, remodels, T } from './marina-one-mat-tags';
import { M } from './mats';
import { along, cheek, deck, face, glazed, panel, profile, sheet, side, slabOn, type Side } from './shapes';

const as = (cls: number, fn: () => void) => mark(T.keep, fn, cls);
const layer = (b: MeshBuilder, t: number, fn: (d: MeshBuilder) => void) => { b.detail('medium', (d) => mark(t, () => fn(d)), { light: 'none' }); };

function column(d: MeshBuilder, f: Side, u: number, o: number, r: number, y0: number, y1: number, cls: number, seg = 12) {
  const [x, , z] = f.p(u, 0, o);
  as(cls, () => d.cylinder(M.column, x, y0, z, r, y1 - y0, seg, { top: false }));
}

/** Glazed sheet in a slim frame, with ribs underneath. */
function canopy(d: MeshBuilder, f: Side, a: number, c: number, y: number, o0: number, o1: number, lip = 0.3) {
  as(C.sheet, () => { deck(d, M.soffit, f, a, c, y + 0.16, o0, o1, true); deck(d, M.soffit, f, a, c, y + 0.2, o0, o1); });
  as(C.fascia, () => {
    slabOn(d, M.canopy, f, a, c, y + 0.24 - lip, y + 0.24, o1 - 0.18, o1, '', true);
    for (const u of [a, c - 0.16]) slabOn(d, M.canopy, f, u, u + 0.16, y + 0.24 - lip, y + 0.24, o0, o1 - 0.18, 'f');
    const k = Math.max(1, Math.round((c - a) / 4.7));
    for (let i = 1; i < k; i++) { const u = a + ((c - a) * i) / k; slabOn(d, M.canopy, f, u - 0.07, u + 0.07, y + 0.02, y + 0.16, o0, o1 - 0.18, 'tf'); }
  });
}

/** Tie rods from the canopy edge up to the structure behind. */
function stays(d: MeshBuilder, f: Side, us: number[], y: number, o1: number, o0: number, rise: number) {
  as(C.stay, () => { for (const u of us) d.strut(M.steel, f.p(u, y + 0.22, o1 - 0.1), f.p(u, y + rise, o0), 0.05, 4); });
}

/** Deep sunshade: a slim nose over an open grille of slats carried on tapered arms. */
function blade(d: MeshBuilder, f: Side, e0: number, e1: number, y: number, o0 = -0.8, o1 = 2.0, arms = 0) {
  as(C.fin2, () => {
    profile(d, M.blade, f, e0, e1, [[o0, y + 0.12], [o1 - 0.12, y + 0.08]]);
    profile(d, M.shadeUnder, f, e0, e1, [[o1, y - 0.16], [o0, y - 0.16]]);
    for (const [u, k] of [[e0, -1], [e1, 1]] as const) cheek(d, M.blade, f, u, y - 0.16, y + 0.1, o0, o1, k);
    if (arms) for (let u = Math.max(e0, 0) + arms / 2; u < Math.min(e1, f.len); u += arms) for (const k of [-1, 1])
      face(d, M.darkM, f.p(u + k * 0.07, y - 0.75, o0), f.p(u + k * 0.07, y - 0.3, o1 - 0.3), f.p(u + k * 0.07, y - 0.2, o1 - 0.3), f.p(u + k * 0.07, y - 0.2, o0), along(f, k));
  });
  as(C.nose, () => profile(d, M.blade, f, e0, e1, [[o1 - 0.12, y + 0.08], [o1, y + 0.02], [o1, y - 0.16]]));
}

export function officePodium(b: MeshBuilder, f: Side, F: Front) {
  if (!remodels(b) || F.id === 'court') return;
  const n = Math.max(2, Math.round(f.len / 9.4)), w = f.len / n, back = -F.inset;
  const straits = F.id === 'straits';
  // Straits View runs from the core to the gap; the street face runs from the courtyard to the mast.
  const a = 0, c = (straits ? 3 : 4) * w, top = (straits ? 6 : 5) * OF, o = -3.1;
  const at = (i: number) => Math.min(f.len - 1.3, Math.max(1.3, i * w));
  const low = WALKWAY.y, high = 2.5 * OF, out = 3.0;
  const h0 = w * 0.6, h1 = w * 3.4;
  const first = (straits ? 4 : 3) * OF;
  layer(b, T.newA, (d) => {
    // Flush mirror-glass box over the lower storeys. It starts over the canopy, so the lobby stays open below.
    const y0 = low + 0.2;
    as(C.boxGlass, () => {
      glazed(d, M.lobbyGlass, f, y0, top, o, 2, a, c);
      cheek(d, M.lobbyGlass, f, c, y0, top, back, o, 1);
    });
    as(C.edgeSlab, () => { slabOn(d, M.beam, f, a, c + 0.05, top - 0.1, top + 0.5, back, o + 0.05); });
    as(C.under2, () => deck(d, M.soffit, f, a, c, y0 - 0.06, back, o, true));
    // Dark void above and beside the box, with a second row of columns.
    as(C.voidGlass, () => {
      glazed(d, M.lobbyGlass, f, top, O.lobby, back + 0.05, 2, a, c);
      glazed(d, M.lobbyGlass, f, F.top, O.lobby, back + 0.05, 2, c, f.len);
    });
    for (let i = 1; i < n; i++) {
      const u = at(i);
      column(d, f, u, back + 1.1, 0.85, u <= c + 0.1 ? top + 0.4 : F.top, O.lobby - 1, C.innerCol);
    }
    if (straits) {
      // Exposed slab edges over the open drop-off by the gap.
      as(C.edgeSlab, () => { for (let y = 3 * OF; y < O.lobby - 2; y += OF) slabOn(d, M.beam, f, c, f.len, y - 0.5, y + 0.5, back, back + 2.6, 'r'); });
      // Separate sheets between the columns, stepping in height and reach.
      canopy(d, f, 0.6, 1.5 * w, low, back, out + 0.4);
      canopy(d, f, 1.5 * w + 0.5, c, low + 0.7, back, out - 0.2);
      canopy(d, f, c + 0.5, f.len + 2, low + 1.3, back, out + 0.8);
      canopy(d, f, h0, h1, high, o, out - 0.4);
    } else {
      // Bronze wall at the back of the bays beside the mast.
      as(C.backWall, () => { panel(d, M.beam, f, c, f.len, F.top, 7 * OF, back + 0.12); });
      as(C.edgeSlab, () => { for (let y = 3 * OF; y < O.lobby - 2; y += OF) slabOn(d, M.beam, f, c, f.len, y - 0.25, y + 0.25, back, back + 0.6, 'r'); });
      canopy(d, f, 3, 2 * w, low, back, out - 0.4);
      canopy(d, f, 2 * w + 0.6, c + 4, low + 0.7, back, out);
    }
    // One slim blade per floor, running past the ends.
    for (let y = first; y < O.lobby - 1; y += OF) blade(d, f, -2.0, f.len + 2.0, y, -0.8, 1.6, w);
  });
  layer(b, T.newB, (d) => { for (let y = 2 * OF; y < first - 1; y += OF) blade(d, f, -2.0, f.len + 2.0, y, -0.8, 1.6, w); });
  layer(b, T.newC, (d) => {
    // Deeper sunshades whose ends overhang the corners.
    for (let y = O.lobby + OF; y <= O.garden0 + 0.01; y += OF) {
      blade(d, f, -2.0, f.len + 2.0, y, 1.3, 2.8, y < O.lobby + 4 * OF ? w : 0);
      as(C.fin2, () => { for (const [p, q] of [[-2.0, 0], [f.len, f.len + 2.0]]) slabOn(d, M.shade, f, p, q, y - 0.16, y + 0.12, 0.3, 1.3, 'f'); });
    }
  });
  layer(b, T.newD, (d) => {
    const us = Array.from({ length: n + 1 }, (_, i) => at(i));
    if (straits) {
      stays(d, f, us.filter((u) => u > 2 && u < 1.5 * w - 1), low, out + 0.4, -0.6, 2.9);
      stays(d, f, us.filter((u) => u > 1.5 * w && u < c - 1), low + 0.7, out - 0.2, -0.6, 2.9);
      stays(d, f, us.filter((u) => u > h0 && u < h1), high, out - 0.4, -0.6, 2.4);
    } else {
      stays(d, f, us.filter((u) => u > 3 && u < 2 * w - 1), low, out - 0.4, -0.6, 2.9);
      stays(d, f, us.filter((u) => u > 2 * w + 1 && u < c + 3), low + 0.7, out, -0.6, 2.9);
    }
  });
}

/** Glazed drop-off canopy in front of the link. */
export function dropOff(b: MeshBuilder) {
  if (!remodels(b)) return;
  const { x0, x1, y, z } = CANOPY, xe = x1 + LINK_INSET;
  const f = side(xe, MID - z, xe, MID + z, -1, 0), out = xe - x0;
  layer(b, T.newA, (d) => {
    as(C.sheet, () => { deck(d, M.soffit, f, 0, f.len, y + 0.3, 0, out, true); deck(d, M.soffit, f, 0, f.len, y + 0.4, 0, out); });
    as(C.fascia, () => {
      // The fascia keeps its depth behind the name plate.
      slabOn(d, M.canopy, f, 0, f.len, y, y + 0.6, out - 0.2, out, '', true);
      for (const u of [0, f.len - 0.18]) slabOn(d, M.canopy, f, u, u + 0.18, y + 0.15, y + 0.45, 0, out - 0.2, 'f');
      for (let s = -13.5; s <= 13.5; s += 3) slabOn(d, M.canopy, f, z + s - 0.06, z + s + 0.06, y + 0.18, y + 0.3, 0, out - 0.2, 'tf');
      for (const s of [-13, -4.5, 4.5, 13]) slabOn(d, M.canopy, f, z + s - 0.12, z + s + 0.12, y, y + 0.3, 0, out - 0.2, 'tf');
    });
  });
}

// ---- residences
const HD = -2.6;
/** Whether this residential face is remodelled. */
export const homeRemodelled = (b: MeshBuilder, F: Front) => remodels(b) && (F.id === 'h-court' || F.id === 'h-street');

/** Three-storey balcony box with a thin bronze frame and pale balustrades. */
function homeBox(d: MeshBuilder, f: Side, p: number, q: number, k: number, len: number, o: number) {
  const y0 = k * RF, y1 = (k + len) * RF, t = 0.7, near = k < 16;
  as(C.clad, () => {
    panel(d, M.frame, f, p, q, y0 - 0.35, y0 + 0.35, o); panel(d, M.frame, f, p, q, y1 - 0.35, y1 + 0.35, o);
    panel(d, M.frame, f, p, p + t, y0 + 0.35, y1 - 0.35, o); panel(d, M.frame, f, q - t, q, y0 + 0.35, y1 - 0.35, o);
    cheek(d, M.frame, f, p, y0 - 0.35, y1 + 0.35, HD, o, -1); cheek(d, M.frame, f, q, y0 - 0.35, y1 + 0.35, HD, o, 1);
    if (near) { cheek(d, M.frame, f, p + t, y0 + 0.35, y1 - 0.35, HD, o, 1); cheek(d, M.frame, f, q - t, y0 + 0.35, y1 - 0.35, HD, o, -1); }
  });
  as(C.under2, () => { deck(d, M.soffit, f, p, q, y0 - 0.35, HD, o, true); deck(d, M.soffit, f, p, q, y1 - 0.35, HD, o, true); });
  for (let j = 0; j < len; j++) {
    const y = y0 + j * RF;
    if (j > 0) {
      as(C.pale2, () => panel(d, M.paleSlab, f, p + t, q - t, y - 0.25, y + 0.15, o - 0.25));
      if (near) as(C.under2, () => deck(d, M.soffit, f, p + t, q - t, y - 0.25, HD, o - 0.25, true));
    }
    as(C.balustrade, () => panel(d, M.paleSlab, f, p + t, q - t, y + (j ? 0.15 : 0.35), y + 1.4, o - 0.3));
  }
}

/** One zigzag of wide boxes up a run. */
function zigzag(d: MeshBuilder, f: Side, u0: number, u1: number, k0: number, flip: number, share = 0.64) {
  const w = (u1 - u0) * share;
  for (let k = k0, i = flip; k < 35; k += 3, i++) {
    const p = i % 2 ? u1 - w : u0;
    homeBox(d, f, p, p + w, k, Math.min(3, 35 - k), i % 2 ? 1.8 : 0.9);
  }
}

const cladWall = (d: MeshBuilder, f: Side, a: number, c: number, y0: number, y1: number, o = 0.4, skip = 'tb') => as(C.clad, () => slabOn(d, M.frame, f, a, c, y0, y1, HD, o, skip));
const flush = (d: MeshBuilder, f: Side, a: number, c: number, y0: number, y1: number, o = -0.6) => as(C.homeGlass, () => glazed(d, M.homeFront, f, y0, y1, o, 5.4, a, c));

/** Solid bronze mass cantilevered over the colonnade, with a dark soffit. */
function mass(d: MeshBuilder, f: Side, a: number, c: number, y0: number, y1: number, o: number, back: number, skip = '') {
  as(C.clad, () => slabOn(d, M.frame, f, a, c, y0, y1, back, o, 'tb' + skip));
  as(C.under2, () => deck(d, M.soffit, f, a, c, y0, back, o, true));
}

/** Heavy square pier that widens toward its head. */
function pier(d: MeshBuilder, f: Side, u: number, o: number, w: number, t: number, y1: number) {
  const ring = (y: number, k: number): Vec3[] => [f.p(u - w * k, y, o + t * k), f.p(u + w * k, y, o + t * k), f.p(u + w * k, y, o - t * k), f.p(u - w * k, y, o - t * k)];
  const A = ring(0, 0.85), B = ring(y1, 1.15);
  const outs: Vec3[] = [f.out, along(f, 1), [-f.out[0], 0, -f.out[2]], along(f, -1)];
  as(C.drum, () => { for (let i = 0; i < 4; i++) face(d, M.column, A[i], A[(i + 1) % 4], B[(i + 1) % 4], B[i], outs[i], [0, 0, 2 * w, y1]); });
}

/** Canopy following a curve in plan, from an inner to an outer edge. */
function curvedCanopy(d: MeshBuilder, inner: Vec2[], outer: Vec2[], y: number) {
  const row = (e: Vec2[], dy: number) => e.map((p): Vec3 => [p[0], y + dy, p[1]]);
  const hint = (i: number): Vec3 => [outer[i][0] - inner[i][0], 0, outer[i][1] - inner[i][1]];
  as(C.sheet, () => { sheet(d, M.soffit, row(inner, 0.16), row(outer, 0.16), () => [0, -1, 0]); sheet(d, M.soffit, row(inner, 0.2), row(outer, 0.2), () => [0, 1, 0]); });
  as(C.fascia, () => {
    sheet(d, M.canopy, row(outer, -0.15), row(outer, 0.3), hint, true);
    for (const i of [0, inner.length - 1]) {
      const j = i ? i - 1 : 1, out: Vec3 = [outer[i][0] - outer[j][0], 0, outer[i][1] - outer[j][1]];
      face(d, M.canopy, [inner[i][0], y - 0.08, inner[i][1]], [outer[i][0], y - 0.08, outer[i][1]], [outer[i][0], y + 0.26, outer[i][1]], [inner[i][0], y + 0.26, inner[i][1]], out);
    }
  });
}

/** Residential base and the faces seen from Commerce Street. */
export function homePodium(b: MeshBuilder, f: Side, F: Front, slots: number[]) {
  if (!homeRemodelled(b, F)) return;
  const back = -F.inset, court = F.id === 'h-court', base = R.base, under = base - 1.3, drop = 14.6, out = 1.4;
  layer(b, T.newA, (d) => {
    // Bronze edge and a clean soffit over the colonnade.
    as(C.clad, () => {
      panel(d, M.frame, f, court ? 0 : -0.4, court ? f.len + 0.4 : f.len, under, base + 0.3, 0.4);
      if (court) cheek(d, M.frame, f, 0, under, base + 0.3, back, 0.4, -1);
      else cheek(d, M.frame, f, f.len, under, base + 0.3, back, 0.4, 1);
    });
    as(C.under2, () => deck(d, M.soffit, f, court ? 0 : -back, court ? f.len + 0.4 : f.len, under, back, 0.4, true));

    if (court) {
      const L = f.len;
      // Bronze end wall: a projecting corner mass, a narrow glazed slot, then a bay of balconies.
      mass(d, f, L - 5.5, L + out, drop, R.roof, out, back, 'r');
      flush(d, f, L - 8.5, L - 5.5, base, R.roof, -0.8);
      mass(d, f, L - 11.5, L - 8.5, drop + 1.6, R.roof, 0.8, back);
      cladWall(d, f, 0, 3, base, R.roof, 0.2);
      flush(d, f, 3, L - 11.5, base, R.roof, -1.6);
      zigzag(d, f, 3, L - 11.5, 5, 1, 0.7);
      pier(d, f, L - 10, -1.4, 1.0, 0.8, drop + 1.7);
      column(d, f, 5, -1.5, 1.05, 0, under + 0.1, C.pier, 18);
      return;
    }
    const s0 = slots[0], s1 = slots[1];
    // The corner mass wraps a short way onto the street face, then gives way to balconies.
    mass(d, f, -out, 4.5, drop, R.roof, out, back, 'l');
    flush(d, f, 4.5, 7, base, R.roof, -0.8);
    cladWall(d, f, 7, 8.6, base, R.roof, 0.8, 't');
    zigzag(d, f, 8.6, s0 - 1.3, 5, 0, 0.62);
    pier(d, f, 0.6, -0.6, 1.1, 1.1, drop + 0.1);
    for (const u of [13.5, 24, 34, 43, 50.5]) column(d, f, u, -1.5, 1.05, 0, under + 0.1, C.pier, 18);
    // Two flush storeys, then one zigzag per run.
    for (const [p, q, i] of [[s0 + 1.3, s1 - 1.3, 0], [s1 + 1.3, f.len, 1]]) {
      flush(d, f, p, q, base, base + 2 * RF, -0.3);
      as(C.homeGlass, () => { cheek(d, M.homeFront, f, p, base, base + 2 * RF, HD, -0.3, -1); cheek(d, M.homeFront, f, q, base, base + 2 * RF, HD, -0.3, 1); });
      zigzag(d, f, p, q, 7, i);
    }
    // Canopy sweeping round the corner and along the entrance.
    const P = (u: number, o: number): Vec2 => { const v = f.p(u, 0, o); return [v[0], v[2]]; };
    const inner: Vec2[] = [P(5, -18)], outer: Vec2[] = [P(-2.6, -18)];
    for (let i = 0; i <= 8; i++) {
      const t = (i / 8) * Math.PI / 2;
      inner.push(P(5.6 - Math.cos(t) * 0.6, -5.6 + Math.sin(t) * 0.6));
      outer.push(P(5.6 - Math.cos(t) * 8.2, -5.6 + Math.sin(t) * 8.2));
    }
    for (let i = 1; i <= 10; i++) {
      const u = 5.6 + (i / 10) * 26, bulge = 1.8 * Math.exp(-(((u - s0) / 6) ** 2));
      inner.push(P(u, back)); outer.push(P(u, 2.6 + bulge));
    }
    curvedCanopy(d, inner, outer, 6.4);
  });
  if (court) return;
  // Rounded grey drum in the first slot.
  layer(b, T.newE, (d) => {
    const [x, , z] = f.p(slots[0], 0, -2.8);
    as(C.barrel, () => d.cylinder(M.column, x, 0, z, 3.2, base + 0.4, 28, { top: false }));
  });
}

/** Glazed canopy wrapping the foot of the glass core, on posts and tie rods. */
export function corePodium(b: MeshBuilder, w: Side, s: Side) {
  if (!remodels(b)) return;
  const y = 4.4, out = 4.6;
  layer(b, T.newE, (d) => {
    canopy(d, w, 1, w.len + out, y, 0, out, 0.34);
    canopy(d, s, 0, s.len - 1, y, 0, out, 0.34);
    as(C.fascia, () => {
      // Beam along the glass and the corner post.
      slabOn(d, M.canopy, w, 1, w.len, y - 0.15, y + 0.3, 0, 0.3, 't');
      slabOn(d, M.canopy, s, 0, s.len - 1, y - 0.15, y + 0.3, 0, 0.3, 't');
      for (const [f, u] of [[w, w.len + out - 0.6], [s, s.len - 1.8]] as const) { const [x, , z] = f.p(u, 0, 3.6); d.cylinder(M.darkM, x, 0, z, 0.16, y + 0.1, 10, { top: false }); }
      slabOn(d, M.canopy, w, 3, w.len + 3.7, y - 0.2, y + 0.05, 3.5, 3.7, 't');
      slabOn(d, M.canopy, s, 0, s.len - 1.5, y - 0.2, y + 0.05, 3.5, 3.7, 't');
    });
    stays(d, w, [2.5, w.len / 2, w.len - 1.5], y, out, 0, 3.6);
    stays(d, s, [2, s.len - 3], y, out, 0, 3.6);
  });
}
