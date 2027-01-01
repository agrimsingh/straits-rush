import { PROFILES, bevelBox, defineModule, louvres, moulding, revealBox, sillLip, stamp, surround as frameAround } from '../../core/detail';
import type { Module } from '../../core/detail';
import { clamp, mixHex, shadeHex } from '../../core/geom';
import { F_BACK, F_BOTTOM, F_FRONT, F_LEFT, F_NOBACK, F_RIGHT, F_TOP, frameBetween } from '../../core/sink';
import type { Hex, Material, Vec2 } from '../../core/types';
import { LEDGE, SIDES, UNDER } from './draw';
import type { Pen } from './draw';
import { backdrop, backdropPane, lightFor } from './backdrop';
import { foreBay, glaze, kickOf, lineDress, openBay, vestibule } from './line';
import { Kit, lantern } from './props';
import { setback } from './relief';
import { lettering } from './signs';
import { emit, lum } from './style';

/** A pool of light on the pavement in front of lit shops. */
export function spill(P: Pen, lobby: boolean) {
  const f = P.f, L = P.L, far = P.ctx.lod > 0;
  if (!L.on || !L.spill) return;
  // the runtime keeps only the brightest lights of a tile, so narrow units share one at full strength
  if (!lobby && f.index % (far ? (P.w > 8 ? 2 : 3) : P.w > 6 ? 1 : 2)) return;
  const out = lobby ? Math.max(2.2, f.recess * 0.8) : clamp(f.recess * 0.9, 1.8, 5);
  const k = (lobby ? 1 : [1, 0.82, 1.12][L.vary % 3]) * Math.min(1.3, L.spill);
  P.g.spill.push({ pos: P.at(lobby ? (P.da + P.db) / 2 : (P.s0 + P.s1) / 2, lobby ? 2.8 : 2.3, out), dir: [P.fr.nx * 0.45, -1, P.fr.nz * 0.45], color: mixHex(lightFor(L.tenant.warm), '#ffc890', 0.2), intensity: (lobby ? 26 : 18) * k, range: lobby ? 15 : 13 });
}

function opening(P: Pen, depth: number) {
  revealBox(P.g, P.fr, { s0: P.s0, s1: P.s1, h0: P.h0, h1: P.h1 }, depth, { sill: P.h0 > 0.01, ao: 0.55 });
  if (P.h0 <= 0.01 && P.q) { // threshold
    const st = P.g.save(); P.g.surf({ mat: 'concrete', color: '#4e4a45', ao: 0.6, rough: 0.4 });
    P.g.quad(P.at(P.s0, P.h0 + 0.025, 0.02), P.at(P.s1, P.h0 + 0.025, 0.02), P.at(P.s1, P.h0 + 0.025, -depth), P.at(P.s0, P.h0 + 0.025, -depth), [1, 1, 0.8, 0.8]);
    P.g.restore(st);
  }
}

/** Frame around the opening on the wall face; stays when opened. */
function surround(P: Pen, w: number, dep: number) {
  const e = Math.min(w, P.s0, P.f.width - P.s1), o = { s0: P.s0, s1: P.s1, h0: P.h0, h1: P.h1 };
  if (e <= 0.02) { P.box(P.s0, P.h1, 0, P.s1, P.h1 + w * 0.8, dep, F_FRONT | F_BOTTOM); return; }
  const rich = () => frameAround(P.g, P.fr, o, e, dep);
  if (P.rich) rich();
  else P.swap(() => {
    P.box(P.s0 - e, P.h0, 0, P.s0, P.h1, dep, SIDES); P.box(P.s1, P.h0, 0, P.s1 + e, P.h1, dep, SIDES);
    P.box(P.s0 - e, P.h1, 0, P.s1 + e, P.h1 + e, dep, F_FRONT | F_BOTTOM);
  }, rich);
  // plinth blocks at the foot of each pier
  const st = P.g.save();
  P.near(() => { P.g.restore(st); for (const s of [P.s0 - e, P.s1]) bevelBox(P.g, P.fr, s - 0.015, P.h0, 0, s + e + 0.015, P.h0 + 0.35, dep + 0.03, { bevel: 0.015, faces: LEDGE }); });
}
let corbel: Module | null = null;
/** Stepped bracket under a cornice, one unit wide. */
const bracket = () => (corbel ??= defineModule((g, f) => {
  bevelBox(g, f, -0.06, -0.1, 0, 0.06, 0, 0.16, 0.015); bevelBox(g, f, -0.05, -0.22, 0, 0.05, -0.1, 0.1, 0.015);
}, { mat: 'timber', color: '#808080' }));

/** Fixed jambs between door and side lights. */
export function jambs(P: Pen, w = 0.07, dep = 0.08) {
  if (P.da > P.s0 + 0.01) P.post(P.da, P.h0, P.h1, w, dep);
  if (P.db < P.s1 - 0.01) P.post(P.db, P.h0, P.h1, w, dep);
  if (P.dh < P.h1 - 0.01) P.rail(P.da, P.db, P.dh, w, dep);
}
/** Outer frame of a glazing line. */
export function casing(P: Pen, w = 0.07, dep = 0.08) {
  if (!P.q) return;
  const z = P.d - 0.03, f = P.d + dep;
  P.sweepUp([P.s0 + w * 0.7, f, P.s0 + w, z], P.h0, P.h1); P.rect(P.s0, P.h0, P.s0 + w * 0.7, P.h1, f);
  P.sweepUp([P.s1 - w, z, P.s1 - w * 0.7, f], P.h0, P.h1); P.rect(P.s1 - w * 0.7, P.h0, P.s1, P.h1, f);
  P.sweepAcross([P.h1 - w, z, P.h1 - w * 0.7, f, P.h1, f], P.s0, P.s1);
}

export function doorLeaves(P: Pen, stile = 0.08, metalCol = '#b0b2b2', kick = 0.12) {
  const L = P.L, dw = P.db - P.da, two = dw > 1.3, m = (P.da + P.db) / 2, z = P.d, f = z + 0.05, g = P.g;
  P.infill('door', () => {
    P.surf(L.frameMat, L.frame);
    if (!P.q) { if (two) P.post(m, P.h0, P.dh, stile * 1.4, 0.04); return; }
    const leaves: [number, number][] = two ? [[P.da, m - 0.005], [m + 0.005, P.db]] : [[P.da, P.db]];
    for (const [a, c] of leaves) {
      // stiles and rails with real thickness, glazed opening between
      P.sweepUp([a, z - 0.02, a + 0.01, f, a + stile, f, a + stile + 0.015, z - 0.02], P.h0, P.dh);
      P.sweepUp([c - stile - 0.015, z - 0.02, c - stile, f, c - 0.01, f, c, z - 0.02], P.h0, P.dh);
      P.sweepAcross([P.dh - stile - 0.015, z - 0.02, P.dh - stile, f, P.dh, f], a + stile, c - stile);
      P.sweepAcross([P.h0, f, P.h0 + kick, f, P.h0 + kick + 0.02, z - 0.02], a + stile, c - stile);
      if (L.frameMat === 'timber') {
        P.rail(a + stile, c - stile, P.h0 + kick + (P.dh - P.h0 - kick) * 0.62, 0.05, 0.04);
        if (kick > 0.3) { P.surf('timber', mixHex(L.frame, '#c8b89a', 0.15)); P.panel(a + stile + 0.06, P.h0 + 0.08, c - stile - 0.06, P.h0 + kick - 0.08, f, 0.02, 0.03); P.surf(L.frameMat, L.frame); }
      }
    }
    P.surf('metal', metalCol);
    for (const s of two ? [m - 0.14, m + 0.14] : [P.db - 0.18]) {
      g.box(P.fr, s - 0.018, P.h0 + 0.8, f + 0.05, s + 0.018, P.h0 + 1.4, f + 0.085, SIDES | (P.rich ? F_TOP | F_BOTTOM : 0), 1);
      if (P.q > 1) for (const y of [0.9, 1.28]) g.box(P.fr, s - 0.012, P.h0 + y, f - 0.03, s + 0.012, P.h0 + y + 0.025, f + 0.05, F_LEFT | F_RIGHT | F_TOP, 1);
    }
  });
}

/** A glazed leaf swung open about its hinge, drawn as a framed slab. */
function openLeaf(P: Pen, hinge: Vec2, tip: Vec2, top: number, mat: Material, col: Hex, kick: number) {
  const g = P.g, A = P.at(hinge[0], 0, hinge[1]), B = P.at(tip[0], 0, tip[1]), fr = frameBetween([A[0], A[2]], [B[0], B[2]], P.fr.y), w = fr.len, st = 0.08;
  const both = F_FRONT | F_BACK;
  P.surf(mat, col, 0.04);
  g.box(fr, 0, P.h0 + 0.02, -0.025, st, top, 0.025, both | F_RIGHT, 1);
  g.box(fr, w - st, P.h0 + 0.02, -0.025, w, top, 0.025, both | F_RIGHT | F_LEFT, 1);
  g.box(fr, st, top - st, -0.025, w - st, top, 0.025, both | F_BOTTOM, 1);
  g.box(fr, st, P.h0 + 0.02, -0.025, w - st, P.h0 + kick, 0.025, both | F_TOP, 1);
  if (mat === 'timber') { const y = P.h0 + kick + (top - P.h0 - kick) * 0.6; g.box(fr, st, y, -0.02, w - st, y + 0.05, 0.02, both, 1); }
}

function shutterBox(P: Pen, h = 0.28, col = '#7a7c7c') {
  if (P.h < 2.6) return;
  P.surf('metal', col);
  P.infill('door', () => {
    const b = P.h1 - h, z = P.d;
    // housing with a chamfered lower edge
    P.sweepAcross([b, z - 0.2, b, z + 0.02, b + 0.08, z + 0.1, P.h1, z + 0.1], P.s0, P.s1);
    if (P.q) { P.box(P.s0, P.h0, z - 0.05, P.s0 + 0.07, b, z + 0.04); P.box(P.s1 - 0.07, P.h0, z - 0.05, P.s1, b, z + 0.04); }
  });
}

/** Open bay for tenants that trade without glass. Returns its depth, or 0. */
function room(P: Pen) {
  const D = vestibule(P);
  if (D) openBay(P, D);
  return D;
}

// ---------------------------------------------------------------- fronts

function timber(P: Pen, slot: number) {
  const L = P.L, kick = kickOf(P) || 0.15;
  P.surf('timber', L.frame); surround(P, 0.16, 0.08);
  if (P.q > 1) { // moulded cornice over the frame, on brackets
    const e = Math.min(0.2, P.s0), y = P.h1 + Math.min(0.16, e);
    P.swap(() => moulding(P.g, P.fr, P.s0 - e, P.s1 + e, y, PROFILES.band(0.14, 0.1), 0, false), () => moulding(P.g, P.fr, P.s0 - e, P.s1 + e, y, PROFILES.cornice(0.18, 0.16)));
    if (e > 0.1) P.near(() => { P.surf('timber', L.frame); for (const s of [P.s0 - 0.08, P.s1 + 0.08]) stamp(P.g, bracket(), P.fr, s, P.h1, 0.06, [1, 1, 0.8], true); });
  }
  const D = room(P);
  if (D) { // folding leaves stacked aside
    P.d = -0.15;
    const fan = P.h1 - P.dh > 0.3 ? P.dh + 0.1 : P.h1 - 0.25;
    P.infill('door', () => {
      P.surf('timber', L.frame, 0.04);
      P.g.box(P.fr, P.s0, fan, -0.22, P.s1, fan + 0.12, -0.08, F_FRONT | F_BOTTOM);
      if (P.h1 - fan > 0.4) {
        const n = clamp(Math.round(P.w / 0.6), 2, P.rich ? 12 : 7);
        for (let i = 1; i < n; i++) P.post(P.s0 + (P.w * i) / n, fan + 0.12, P.h1, 0.05, 0.05);
        if (L.scheme === 'heritage' && P.rich) P.rail(P.s0, P.s1, (fan + P.h1) / 2 + 0.06, 0.04, 0.04);
      }
      // leaves folded back against each jamb
      for (const [s, d] of [[P.s0, 1], [P.s1, -1]]) {
        openLeaf(P, [s + d * 0.06, -0.12], [s + d * 0.16, -0.85], fan, 'timber', L.frame, 0.6);
        if (P.rich) openLeaf(P, [s + d * 0.2, -0.85], [s + d * 0.3, -0.15], fan, 'timber', shadeHex(L.frame, 0.9), 0.6);
      }
    });
    return;
  }
  P.d = -setback(P, 0.22);
  P.surf('plaster', mixHex(P.p.wall, L.frame, 0.3), 0.08); opening(P, -P.d);
  P.back = backdrop(P.ctx, P.part, L, P.s0, P.h0, P.s1, P.h1);
  P.kick = kick;
  foreBay(P, P.back);
  P.glazing(slot, { kick, kickMat: 'timber' });
  P.surf('timber', L.frame, 0.03); jambs(P, 0.12, 0.09); casing(P, 0.1, 0.08);
  if (P.dh < P.h1 - 0.01) {
    P.sides((a, c) => P.rail(a, c, P.dh, 0.1, 0.08));
    if (P.q) { // fanlight mullions
      const n = clamp(Math.round(P.w / 0.7), 2, P.rich ? 10 : 6);
      for (let i = 1; i < n; i++) P.post(P.s0 + (P.w * i) / n, P.dh, P.h1, 0.05, 0.05);
    }
  }
  if (L.tenant.line !== 'riser' && L.tenant.line !== 'grid' && lineDress(P, kick)) { doorLeaves(P, 0.12, '#b08c50', 0.6); return; }
  if (P.q) {
    const top = Math.min(P.dh, P.h1), bot = P.h0 + kick;
    P.infill('glass', () => {
      P.surf('timber', L.frame, 0.03);
      P.sides((a, c) => {
        const n = clamp(Math.round((c - a) / 0.75), 1, 5), w = (c - a) / n;
        for (let i = 1; i < n; i++) P.post(a + w * i, bot, top, 0.07, 0.06);
        P.rail(a, c, bot + (top - bot) * 0.62, 0.05, 0.05);
        // stall riser and projecting sill
        P.rect(a, P.h0, c, bot, P.d + 0.005);
        P.sweepAcross([bot - 0.06, P.d, bot - 0.03, P.d + 0.14, bot + 0.03, P.d + 0.14, bot + 0.04, P.d - 0.05], a, c);
        if (kick > 0.3) {
          P.surf('timber', mixHex(L.frame, '#c8b89a', 0.15));
          for (let i = 0; i < n; i++) P.panel(a + i * w + 0.1, P.h0 + 0.1, a + (i + 1) * w - 0.1, bot - 0.12, P.d + 0.01, 0.03, 0.05);
          P.surf('timber', L.frame, 0.03);
        }
      });
    });
  }
  doorLeaves(P, 0.12, '#b08c50', 0.6);
}

function glazing(P: Pen, slot: number) {
  const L = P.L, r = P.r, modern = L.scheme === 'podium', heart = L.scheme === 'heartland' || L.scheme === 'bazaar';
  P.d = -setback(P, modern ? 0.15 : 0.28);
  const kick = kickOf(P), [cm, cc] = L.tenant.clad;
  const old = P.p.kit === 'shophouse' || P.p.kit === 'colonial';
  // each tenant lines its piers
  if (P.q) { P.surf(cm, cc, 0.03); surround(P, [0.14, 0.22, 0.32][L.tenant.seed % 3], 0.08); }
  const D = room(P);
  if (D) {
    P.d = -0.15;
    if (old && !heart) {
      P.infill('door', () => {
        P.surf('metal', L.frame); P.rail(P.s0, P.s1, Math.min(P.dh + 0.1, P.h1 - 0.1), 0.1, 0.1);
        openLeaf(P, [P.s0 + 0.06, -0.15], [P.s0 + 0.2, -1.0], Math.min(P.dh, P.h1 - 0.15), 'metal', L.frame, 0.15);
        openLeaf(P, [P.s1 - 0.06, -0.15], [P.s1 - 0.2, -1.0], Math.min(P.dh, P.h1 - 0.15), 'metal', L.frame, 0.15);
      });
    } else { shutterBox(P, 0.32); if (heart && P.can(30)) grille(P); }
    return;
  }
  P.surf(cm, shadeHex(cc, 0.9), 0.06); opening(P, -P.d);
  glaze(P, kick);
  P.surf('metal', L.frame);
  jambs(P, modern ? 0.06 : 0.09, 0.1); casing(P, 0.08, 0.09);
  if (!lineDress(P, kick) && P.q) P.infill('glass', () => {
    P.surf('metal', L.frame);
    P.sides((a, c) => {
      P.bays(a, c, modern ? 2.2 : 1.4, P.h0 + kick, P.h1, 0.07, 5);
      if (!modern && P.dh < P.h1 - 0.01) P.rail(a, c, P.dh, 0.08, 0.08);
      P.sweepAcross([P.h0 + kick, P.d + 0.08, P.h0 + kick + 0.08, P.d + 0.08, P.h0 + kick + 0.1, P.d - 0.03], a, c);
    });
  });
  doorLeaves(P, modern ? 0.06 : 0.09);
  if (heart && P.q && r.chance(0.55)) shutterBox(P);
}

/** Collapsible steel gate bunched at one jamb. */
function grille(P: Pen) {
  const left = P.L.vary % 2 === 0, a = left ? P.s0 + 0.08 : P.s1 - 0.36;
  P.infill('door', () => {
    P.surf('metal', '#8a8e90');
    for (let i = 0; i < 4; i++) P.sweepUp([a + i * 0.07, P.d - 0.12, a + i * 0.07 + 0.025, P.d - 0.06, a + i * 0.07 + 0.05, P.d - 0.12], P.h0, P.h1 - 0.3);
    for (const y of [0.6, 1.4, 2.1]) P.rect(a, P.h0 + y, a + 0.27, P.h0 + y + 0.04, P.d - 0.05);
  });
}

/** Surface inside an open shop, self-lit when the shop trades. */
function lit(P: Pen, mat: Material, color: Hex, k = 0.16, ao = 0.85) {
  P.g.surf({ mat, color, ao, glow: P.L.on ? Math.min(1.2, emit(color, k * 0.75 * P.L.spill)) : 0 });
}
function flatFront(P: Pen) {
  P.d = -0.3; P.surf('plaster', '#b8b0a0', 0.1); opening(P, 0.3);
  const B = (P.back = backdrop(P.ctx, P.part, P.L, P.s0, P.h0, P.s1, P.h1, true));
  foreBay(P, B);
  P.infill('door', () => backdropPane(P.g, P.fr, B, P.s0, P.h0, P.s1, P.h1, P.d));
}

function kopitiam(P: Pen) {
  const L = P.L, food = !/market|florist/.test(L.cat);
  const D = room(P);
  if (!D) { flatFront(P); return; }
  P.d = -0.15;
  if (L.scheme !== 'podium') shutterBox(P, 0.28);
  if (food && L.tenant.line !== 'counter' && P.can(40) && P.r.chance(0.5)) P.infill('door', () => {
    // cloth valance under the shutter
    const col = lum(L.bg) > 0.6 ? L.fg : L.bg, n = clamp(Math.round(P.w / 1.2), 2, 6), t = P.h1 - 0.28;
    for (let i = 0; i < n; i++) { lit(P, 'fabric', i % 2 ? '#d8d0c0' : col, 0.12); P.rect(P.s0 + (P.w * i) / n + 0.01, t - 0.35, P.s0 + (P.w * (i + 1)) / n - 0.01, t, P.d - 0.1); }
  });
}

/** Lanterns hung in the walkway. */
export function lanterns(P: Pen) {
  const col = P.L.tenant.lanterns;
  if (!col || P.f.recess < 1.2 || P.q < 2) return;
  const K = new Kit(P), y = Math.max(2.5, P.h1 - 0.25) - P.h0, n = P.w > 5 ? 3 : 2;
  P.infill('door', () => { for (let i = 0; i < n; i++) lantern(K, P.s0 + (P.w * (i + 0.5)) / n, y, 0.6, P.head - P.h0, col); });
}

function minimart(P: Pen) {
  const L = P.L, r = P.r;
  const goods = ['#b84a3a', '#d0a43a', '#3a6aa8', '#4a8a50', '#c86a8a', '#d8d0c0', '#d07a30', '#6a4a8a'];
  const stripe = r.pick(goods);
  P.g.surf({ mat: 'paint', color: mixHex(stripe, L.bg, 0.3), glow: L.on ? 0.4 * L.glow : 0 });
  P.box(P.s0 - 0.05, P.h1 - 0.02, 0, P.s1 + 0.05, P.h1 + 0.06, 0.16, UNDER);
  P.d = -0.15;
  if (room(P)) { shutterBox(P, 0.28); return; }
  P.d = -setback(P, 0.15);
  P.surf('metal', '#9a9c9c', 0.1); opening(P, -P.d);
  glaze(P, 0);
  P.surf('metal', '#a8acae'); jambs(P, 0.08); casing(P, 0.08); P.sides((a, c) => P.bays(a, c, 1.6, P.h0, P.h1, 0.07, 4));
  doorLeaves(P, 0.08);
  if (P.q) P.infill('glass', () => { // window posters
    P.sides((a, c) => { const w = Math.min(0.8, c - a - 0.3); if (w < 0.3 || !r.chance(0.8)) return; const col = r.pick(goods); P.g.surf({ mat: 'paint', color: mixHex(col, '#d8d0c0', 0.5), glow: L.on ? 0.25 : 0 }); P.rect(a + 0.15, P.h0 + 0.4, a + 0.15 + w, P.h0 + 1.3, P.d + 0.01);
      P.g.surf({ mat: 'paint', color: shadeHex(col, 0.7), glow: L.on ? 0.25 : 0 }); P.rect(a + 0.15, P.h0 + 1.1, a + 0.15 + w, P.h0 + 1.3, P.d + 0.016); P.rect(a + 0.25, P.h0 + 0.6, a + 0.05 + w, P.h0 + 0.9, P.d + 0.016); });
  });
}

function goldsmith(P: Pen) {
  const L = P.L, red = '#7e1e20', gold = '#b8964e';
  P.d = -setback(P, 0.3); P.kick = 0.8;
  P.surf('granite', '#3a3230', 0.05); opening(P, -P.d);
  P.surf('paint', lum(L.bg) > 0.55 ? red : L.bg, 0.02);
  surround(P, 0.35, 0.1);
  P.back = backdrop(P.ctx, P.part, L, P.s0, P.h0, P.s1, P.h1);
  foreBay(P, P.back);
  P.glazing(P.back.slot, { kick: 0.8, kickMat: 'paint', kickCol: red });
  P.surf('metal', gold); jambs(P, 0.1, 0.1); casing(P, 0.08, 0.09);
  P.sides((a, c) => P.rail(a, c, P.h0 + 0.8, 0.07, 0.1));
  P.infill('glass', () => P.sides((a, c) => {
    // illuminated display case: red velvet under rows of fine gold chains
    const k0 = P.h0 + 0.83, k1 = P.h0 + 1.6;
    P.g.surf({ mat: 'fabric', color: '#7a1c22', glow: L.on ? 0.7 : 0 }); P.rect(a, k0, c, k1, P.d + 0.005);
    P.g.light('#ffd890', L.on ? 0.9 : 0.35, true); P.rect(a, k1, c, k1 + 0.04, P.d + 0.012);
    if (!P.q) return;
    P.g.surf({ mat: 'metal', color: '#e0b458', glow: L.on ? 0.8 : 0.25 });
    const n = clamp(Math.floor((c - a) / 0.26), 1, P.q > 1 ? 7 : 4);
    for (let i = 0; i < n; i++) {
      const x = a + ((c - a) * (i + 0.5)) / n, y = k0 + (i % 2 ? 0.42 : 0.1), z = P.d + 0.012, w = 0.07, h = 0.24, t = 0.022;
      P.g.quad(P.at(x - w, y + h, z), P.at(x, y, z), P.at(x, y + t * 1.5, z), P.at(x - w + t, y + h, z));
      P.g.quad(P.at(x, y, z), P.at(x + w, y + h, z), P.at(x + w - t, y + h, z), P.at(x, y + t * 1.5, z));
    }
    if (P.q > 1 && L.cat === 'pawnshop') { P.surf('metal', '#a08a60'); P.bays(a, c, 0.4, k1 + 0.04, P.h1, 0.03, 6); }
  }));
  if (P.q > 1 && P.can(30)) { P.g.light('#ffd890', L.on ? 0.8 : 0.3, true); P.infill('door', () => P.box(P.s0, P.h1 - 0.04, -0.2, P.s1, P.h1, -0.1, F_BOTTOM)); }
  doorLeaves(P, 0.09, '#d0b060');
}

function shutter(P: Pen) {
  const r = P.r, col = r.pick(['#8e9294', '#7e8286', '#9a968c', '#6e7a80', '#8a8478', '#5e6e66']);
  P.d = -0.12;
  P.surf('concrete', mixHex(P.p.wall, '#77736c', 0.5)); opening(P, 0.12);
  const partly = P.f.kind !== 'service' && r.chance(0.15), low = partly ? P.h0 + r.range(0.8, 1.6) : P.h0;
  P.infill('door', () => {
    P.surf('louvre', mixHex(col, '#8a7a6a', P.p.wear * 0.3));
    P.g.rect(P.fr, P.s0, low, P.s1, P.h1, P.d, undefined, 0.75, 0.85);
    if (partly) { P.surf('rubber', '#2e2c2a'); P.rect(P.s0, P.h0, P.s1, low, P.d - 0.01); }
    P.surf('metal', shadeHex(col, 0.75));
    P.box(P.s0, low, P.d, P.s1, low + 0.08, P.d + 0.04, F_FRONT | F_TOP);
    if (P.route && P.q) {
      // beside a route: a painted band, notices and a lamp, so a closed front still reads as a shop
      const ink = lum(P.L.bg) > 0.6 ? P.L.fg : P.L.bg, y = Math.max(low + 0.2, P.h0 + 1.1);
      P.surf('louvre', mixHex(col, ink, 0.55)); P.rect(P.s0 + 0.1, y, P.s1 - 0.1, y + 0.45, P.d + 0.03);
      P.surf('paint', '#d8d2c4'); P.rect(P.s0 + P.w * 0.5 - 0.3, y + 0.6, P.s0 + P.w * 0.5 + 0.3, y + 1.0, P.d + 0.035);
      P.g.light('#ffe0b8', 1.2); P.g.box(P.fr, P.s0 + P.w * 0.5 - 0.4, P.h1 - 0.4, P.d, P.s0 + P.w * 0.5 + 0.4, P.h1 - 0.34, P.d + 0.2, F_FRONT | F_BOTTOM);
    }
    if (P.q > 1 || (P.route && P.q)) {
      for (const k of [0.3, 0.7]) { const x = P.s0 + P.w * k; P.g.box(P.fr, x - 0.15, low + 0.03, P.d + 0.04, x + 0.15, low + 0.1, P.d + 0.09, LEDGE); }
      if (P.w > 6) P.bays(P.s0, P.s1, 5, P.h0, P.h1, 0.12);
      // a few raised slats give the curtain relief at grazing angles
      P.surf('louvre', shadeHex(col, 0.92));
      for (let y = low + 0.4; y < P.h1 - 0.4; y += 0.45) P.sweepAcross([y, P.d, y + 0.04, P.d + 0.025, y + 0.08, P.d], P.s0 + 0.07, P.s1 - 0.07);
    }
  });
  shutterBox(P, 0.32);
}

function service(P: Pen) {
  if (P.w > 3.2) { shutter(P); return; }
  P.d = -0.1;
  P.surf('concrete', mixHex(P.p.wall, '#77736c', 0.5)); opening(P, 0.1);
  P.infill('door', () => {
    P.surf('paint', P.r.pick(['#6e7478', '#5e6a60', '#8a8478'])); P.rect(P.s0, P.h0, P.s1, P.h1);
    const m = (P.s0 + P.s1) / 2; P.surf('rubber', '#2a2a2a'); P.rect(m - 0.01, P.h0, m + 0.01, P.h1, P.d + 0.01);
    P.surf('louvre', '#55585a'); P.sides((a, c) => { P.rect(a + 0.2, P.h0 + 0.2, c - 0.2, P.h0 + 0.7, P.d + 0.01); if (P.q > 1 && c - a > 0.6) louvres(P.g, P.fr, { s0: a + 0.2, s1: c - 0.2, h0: P.h0 + 0.2, h1: P.h0 + 0.7 }, P.d + 0.06, 0.1, 0.05); });
    if (P.route && P.q) {
      const t = Math.min(P.h1 - 0.1, P.h0 + 2.3);
      if (P.h1 - t > 0.3) P.rect(P.s0 + 0.1, t + 0.1, P.s1 - 0.1, P.h1 - 0.05, P.d + 0.01);
      P.surf('metal', '#3a3c3e');
      for (const x of [P.s0, P.s1 - 0.08]) P.g.box(P.fr, x, P.h0, P.d, x + 0.08, P.h1, P.d + 0.1, SIDES);
      P.g.box(P.fr, P.s0, t, P.d, P.s1, t + 0.08, P.d + 0.1, F_FRONT | F_BOTTOM);
      P.surf('metal', '#b0b0aa'); for (const o of [-0.12, 0.12]) P.g.box(P.fr, m + o - 0.02, P.h0 + 0.95, P.d, m + o + 0.02, P.h0 + 1.2, P.d + 0.06, SIDES);
      P.g.light('#ffe0b8', 1.2); P.g.box(P.fr, m - 0.2, P.h1 - 0.12, P.d, m + 0.2, P.h1 - 0.04, P.d + 0.2, F_FRONT | F_BOTTOM);
    }
  });
}

/** Closed residential or institutional front: central door between shuttered windows. */
function house(P: Pen, slot: number) {
  const L = P.L, wall = P.wall, shop = P.p.kit === 'shophouse', pint = shop && P.r.chance(0.7), g = P.g;
  const m = (P.da + P.db) / 2, hw = Math.min(0.7, (P.db - P.da) / 2), a = m - hw, c = m + hw;
  const tiles = P.r.pick(['#5e8a86', '#a8607a', '#c0a050', '#6a7aa0', '#7a9a6a']);
  P.d = -0.12;
  P.surf('plaster', wall); opening(P, 0.12);
  const dado = P.h0 + 0.85;
  P.infill('glass', () => {
    P.sides((l, rr) => {
      const n = clamp(Math.round((rr - l) / 2.6), 1, 6), w = (rr - l) / n;
      P.surf('plaster', wall); P.rect(l, P.h0, rr, P.h1);
      if (P.route && !shop) { P.surf('stone', mixHex(wall, '#5a5650', 0.5)); P.g.box(P.fr, l, P.h0, P.d, rr, P.h0 + 0.55, P.d + 0.05, F_FRONT | F_TOP); }
      for (let i = 0; i < n && w > 0.9; i++) {
        const u = l + i * w + w * 0.14, v = l + (i + 1) * w - w * 0.14, b = dado, t = Math.min(P.h1 - 0.25, b + 1.7), mid = (u + v) / 2;
        if (L.on) {
          P.pane(slot, u, b, v, t, P.d + 0.01, false, i);
          // timber bars over the glass
          P.surf('timber', shadeHex(L.frame, 0.8));
          const k = clamp(Math.round((v - u) / 0.22), 3, P.rich ? 8 : 5);
          for (let j = 1; j < k; j++) { const x = u + ((v - u) * j) / k; P.sweepUp([x - 0.025, P.d + 0.03, x, P.d + 0.06, x + 0.025, P.d + 0.03], b, t); }
          P.rail(u, v, b + (t - b) * 0.5, 0.05, 0.07);
        } else {
          P.surf('shutter', L.frame); P.rect(u, b, v, t, P.d + 0.01);
          if (P.rich && P.can(160)) { P.surf('timber', L.frame); louvres(P.g, P.fr, { s0: u, s1: v, h0: b, h1: t }, P.d + 0.06, 0.16, 0.05); }
          P.surf('timber', shadeHex(L.frame, 0.85)); P.post(mid, b, t, 0.08, 0.05); P.rail(u, v, b + (t - b) * 0.45, 0.08, 0.05);
        }
        P.surf('timber', shadeHex(L.frame, 0.85));
        if (P.q > 1) sillLip(P.g, P.fr, u, v, b, P.d, 0.16, 0.08, 0.1); else P.box(u - 0.1, b - 0.08, P.d, v + 0.1, b, P.d + 0.16, LEDGE);
        P.box(u - 0.1, t, P.d, v + 0.1, t + 0.1, P.d + 0.12, UNDER);
        if (P.q) { P.box(u - 0.08, b, P.d, u, t, P.d + 0.1); P.box(v, b, P.d, v + 0.08, t, P.d + 0.1); }
        if (P.q && shop) {
          P.surf('tile', tiles); P.rect(u, P.h0 + 0.15, v, b - 0.16, P.d + 0.01);
          if (P.rich) { P.surf('tile', '#d8d0bc'); const k = clamp(Math.round((v - u) / 0.3), 2, 6); for (let j = 0; j < k; j++) { const x = u + ((v - u) * (j + 0.5)) / k, y = (P.h0 + 0.15 + b - 0.16) / 2, e = 0.09; P.quad([x, y - e, P.d + 0.015], [x + e, y, P.d + 0.015], [x, y + e, P.d + 0.015], [x - e, y, P.d + 0.015]); } }
        }
      }
    });
    P.surf('plaster', wall); P.rect(P.da, P.dh, P.db, P.h1);
    if (P.q && P.h1 - P.dh > 0.35) { // ventilation grille over the door
      P.surf('timber', '#3a2c24'); P.rect(a, P.dh + 0.12, c, P.h1 - 0.1, P.d + 0.01);
      P.surf('timber', '#a88a50'); for (let x = a + 0.12; x < c - 0.05; x += 0.2) P.rect(x - 0.03, P.dh + 0.12, x + 0.03, P.h1 - 0.1, P.d + 0.03);
    }
  });
  P.infill('door', () => {
    P.surf('plaster', wall); P.rect(P.da, P.h0, a, P.dh); P.rect(c, P.h0, P.db, P.dh);
    const z = P.d - 0.15;
    P.surf('timber', shadeHex(L.frame, 0.7));
    g.box(P.fr, a - 0.05, P.h0, z, a, P.dh, P.d, F_RIGHT); g.box(P.fr, c, P.h0, z, c + 0.05, P.dh, P.d, F_LEFT); g.box(P.fr, a, P.dh, z, c, P.dh + 0.05, P.d, F_BOTTOM);
    P.rect(a, P.h0, c, P.dh, z);
    if (P.q) { P.surf('timber', shadeHex(L.frame, 0.9)); for (const [u, v] of [[a, m], [m, c]]) { P.panel(u + 0.1, P.h0 + 1.3, v - 0.1, P.dh - 0.15, z, 0.03); P.panel(u + 0.1, P.h0 + 0.15, v - 0.1, P.h0 + 1.1, z, 0.03); } }
    if (pint) { // pintu pagar half doors, louvred above a solid panel
      const col = mixHex(L.frame, '#a88a60', 0.4);
      for (const [u, v] of [[a + 0.03, m - 0.02], [m + 0.02, c - 0.03]]) {
        P.surf('timber', col); g.box(P.fr, u, P.h0 + 0.35, P.d, v, P.h0 + 1.75, P.d + 0.06, LEDGE);
        P.surf('shutter', shadeHex(col, 0.8)); P.rect(u + 0.08, P.h0 + 1.05, v - 0.08, P.h0 + 1.65, P.d + 0.065);
        P.surf('timber', shadeHex(col, 1.15)); P.panel(u + 0.1, P.h0 + 0.45, v - 0.1, P.h0 + 0.95, P.d + 0.06, 0.02, 0.03);
      }
    } else { P.surf('timber', '#2e2420'); P.rect(m - 0.015, P.h0, m + 0.015, P.dh, z + 0.01); P.surf('metal', '#b08c50'); for (const o of [-0.1, 0.1]) g.box(P.fr, m + o - 0.03, P.h0 + 1.05, z, m + o + 0.03, P.h0 + 1.15, z + 0.06, LEDGE); }
    P.surf('timber', L.frame); P.post(a, P.h0, P.dh, 0.12, 0.1); P.post(c, P.h0, P.dh, 0.12, 0.1); P.rail(a - 0.06, c + 0.06, P.dh, 0.12, 0.1);
    if (shop && P.q && P.r.chance(0.4)) { // red couplets
      P.surf('paint', '#a82a24', 0.05); for (const x of [a - 0.2, c + 0.2]) if (x > P.s0 + 0.1 && x < P.s1 - 0.1) P.rect(x - 0.09, P.h0 + 0.9, x + 0.09, P.h0 + 2.1, P.d + 0.17);
    }
  });
  if (shop && P.q > 1 && P.can(80) && P.r.chance(0.6)) P.infill('glass', () => P.sides((l, rr, side) => {
    if (rr - l < 0.8 || !P.can(40)) return;
    const x = side < 0 ? l + 0.35 : rr - 0.35, q = P.at(x, P.h0, 0.3);
    P.surf('clay', '#9a5a40'); g.cyl(q[0], q[1], q[2], 0.16, 0.4, 7, 0.22, false);
    P.leaves(x, P.h0 + 0.38, 0.3, 0.36, 0.7, P.tier > 1 ? 14 : 9, '#4a6a32');
  }));
}

function entrance(P: Pen) {
  P.d = -0.4;
  const hdb = P.p.kit === 'hdb';
  P.surf(hdb ? 'tile' : 'concrete', mixHex(P.p.wall, '#8a8884', 0.4), 0.15); opening(P, 0.4);
  glaze(P, 0);
  P.surf('metal', '#7a7e80'); jambs(P, 0.08); casing(P, 0.08);
  doorLeaves(P, 0.1);
  if (P.q) P.sides((a, c) => P.bays(a, c, 1.4, P.h0, P.h1, 0.08, 4));
  const num = P.L.copy?.main.trim() ?? '';
  if (hdb && /^[\d\s/-]+[A-Za-z]?$/.test(num)) {
    // block number on a plate beside or over the door
    const y = P.h1 + 0.12, m = (P.da + P.db) / 2;
    P.surf('paint', '#2e4a6a'); P.g.box(P.fr, m - 0.6, y, 0, m + 0.6, y + 0.55, 0.06, F_NOBACK);
    P.g.sign(P.fr, m - 0.5, y + 0.08, m + 0.5, y + 0.47, 0.075, { text: num, face: 'bold', fg: '#e8e8e4', glow: 0.5, cutout: true });
  }
  lobbyName(P, canopy(P, 1.4, Math.min(P.w + 0.4, 6), '#9a9890', 'concrete'), true);
}

/** Cantilevered canopy over the door, with downlights. Returns [height, depth, a, c] or null. */
function canopy(P: Pen, proj: number, width: number, col: string, mat: Material, y = P.dh + 0.15, th = 0.3): [number, number, number, number, number] | null {
  if (P.L.copy && /^[a-z]/i.test(P.L.copy.main.trim())) th = P.L.copy.sub ? 1.05 : clamp(width * 0.12, 0.7, 0.95);
  const host = P.p.x?.canopy;
  if (P.f.recess > 1.5 || (host && host !== 'none') || (P.p.kit === 'mall' && P.p.x?.portal !== undefined)) return null;
  const edge = P.part.edges[P.f.edge];
  if (edge && edge.ctx.roadClass >= 3) proj = Math.min(proj, Math.max(0.8, edge.ctx.road - 0.3));
  const m = (P.da + P.db) / 2, a = m - width / 2, c = m + width / 2;
  if (y + th > P.h1 + 0.6) y = P.h1;
  P.covered = true; P.under(y);
  P.surf(mat, col); bevelBox(P.g, P.fr, a, y, P.d, c, y + th, proj, { bevel: 0.04 });
  if (P.q) {
    P.g.light('#ffe4c0', P.L.on ? 2 : 0.2);
    const n = clamp(Math.round(width / 1.6), 1, 6);
    for (let i = 0; i < n; i++) { const s = a + (width * (i + 0.5)) / n, z = proj * 0.6; P.g.box(P.fr, s - 0.12, y - 0.01, z - 0.12, s + 0.12, y, z + 0.12, F_BOTTOM); }
  }
  return [y, proj, a, c, th];
}

/** Building name over a lobby door. */
function lobbyName(P: Pen, can: [number, number, number, number, number] | null, dark: boolean) {
  const L = P.L, copy = L.copy;
  if (!copy || /^[\d\s/-]+$/.test(copy.main)) return;
  const m = (P.da + P.db) / 2, fg = '#d8d2c4', glow = emit(fg, 0.5) * Math.max(L.glow, 0.6);
  const sub = copy.sub;
  if (can) {
    const [y, proj, a, c, th] = can, pad = th * 0.2;
    P.g.surf({ mat: 'paint', color: dark ? '#2e3032' : '#3a2e26' }); P.rect(a + 0.06, y + 0.06, c - 0.06, y + th - 0.06, proj + 0.005);
    lettering(P, P.fr, a + 0.4, y + pad, c - 0.4, y + th - pad, proj + 0.02, copy, dark ? fg : '#dcc49a', glow);
    return;
  }
  if (P.dh < P.h1 - 0.6) {
    // fascia plate on the transom
    const h = clamp(P.w * 0.09, 0.55, 0.9) + (sub ? 0.25 : 0), w = Math.min(P.w - 0.2, clamp(copy.main.length * h * 0.75 + 1, 3, 10));
    const y = P.dh + 0.2;
    if (y + h <= P.h1) {
      P.under(y - 0.05);
      P.g.surf({ mat: 'metal', color: dark ? '#2e3032' : '#4a4038' });
      P.g.box(P.fr, m - w / 2, y, P.d, m + w / 2, y + h, P.d + 0.12, P.q ? F_NOBACK : F_FRONT);
      lettering(P, P.fr, m - w / 2 + 0.25, y + h * 0.17, m + w / 2 - 0.25, y + h * 0.83, P.d + 0.135, copy, dark ? fg : '#dcc49a', glow);
      return;
    }
  }
  const f = P.f, band = clamp(f.sign.top - f.opening.top, 0.45, 0.8), w = Math.min(Math.max(P.w, 2.5), 8);
  const y0 = f.opening.top + 0.05;
  P.g.surf({ mat: 'paint', color: '#33302c' }); P.g.box(P.fr, m - w / 2, y0, 0, m + w / 2, y0 + band, 0.06, P.q ? F_NOBACK : F_FRONT);
  lettering(P, P.fr, m - w / 2 + 0.15, y0 + band * 0.16, m + w / 2 - 0.15, y0 + band * 0.84, 0.075, copy, fg, glow);
}

function office(P: Pen) {
  const r = P.r, stone = P.p.mat === 'granite' || P.p.mat === 'stone' ? P.p.wall : r.pick(['#6e6c68', '#8c867c', '#4a4a4a']);
  P.d = -0.5;
  P.surf('granite', stone, 0.06); opening(P, 0.5);
  glaze(P, 0);
  P.surf('metal', mixHex(P.p.frame, '#8a8c8e', 0.3));
  jambs(P, 0.1, 0.12); casing(P, 0.1, 0.1);
  if (P.q) {
    P.sides((a, c) => { P.bays(a, c, 1.8, P.h0, P.h1, 0.08, 6); P.rail(a, c, P.dh, 0.1, 0.1); });
    for (let y = P.dh + 3.2; y < P.h1 - 1; y += 3.2) P.rail(P.s0, P.s1, y, 0.1, 0.1);
  }
  doorLeaves(P, 0.1, '#c0c2c2');
  const can = P.w > 5 ? canopy(P, 2.6, Math.min(P.w - 0.6, 8), mixHex(stone, '#b0b2b2', 0.5), 'metal', P.dh + 0.1, 0.35) : null;
  if (can) P.infill('glass', () => { P.surf('granite', shadeHex(stone, 0.8)); for (const s of [can[2], can[3] - 0.3]) if (s + 0.3 <= P.da + 0.01 || s >= P.db - 0.01) P.box(s, P.h0, P.d, s + 0.3, can[0], P.d + 0.3); });
  lobbyName(P, can, true);
}

function condo(P: Pen) {
  const r = P.r, wood = r.pick(['#7a5a40', '#6a4c38', '#8a6a4c']), stone = r.pick(['#a89e8e', '#6e6a66', '#b8b0a2']);
  P.d = -0.6;
  P.surf('stone', stone, 0.1); opening(P, 0.6);
  // wide lobbies: keep a glazed core flanked by timber screens
  const m = (P.da + P.db) / 2, half = Math.max((P.db - P.da) / 2 + 0.6, 4.5);
  const ga = Math.max(P.s0, m - half), gc = Math.min(P.s1, m + half);
  const [s0, s1] = [P.s0, P.s1];
  P.s0 = ga; P.s1 = gc; glaze(P, 0); P.s0 = s0; P.s1 = s1;
  P.surf('timber', wood); jambs(P, 0.1);
  if (P.q) {
    P.bays(ga, P.da, 1.5, P.h0, P.h1, 0.07, 3); P.bays(P.db, gc, 1.5, P.h0, P.h1, 0.07, 3);
    if (P.dh < P.h1 - 0.01) { P.rail(ga, P.da, P.dh, 0.08); P.rail(P.db, gc, P.dh, 0.08); }
  }
  doorLeaves(P, 0.1, '#c0a070');
  if (ga > s0 || gc < s1) P.infill('glass', () => {
    for (const [a, c] of [[s0, ga], [gc, s1]]) {
      if (c - a < 0.05) continue;
      P.surf('timber', wood, 0.05); P.rect(a, P.h0, c, P.h1);
      if (P.q) { P.surf('timber', shadeHex(wood, 0.6)); P.bays(a, c, P.q > 1 ? 0.6 : 1, P.h0, P.h1, 0.1, 8); }
      if (P.L.on) { P.g.light('#ffc890', 1.2); P.rect(a, P.h0 + 0.02, c, P.h0 + 0.07, P.d + 0.12); }
    }
  });
  const can = P.w > 4 ? canopy(P, 3, Math.min(P.w, 9), wood, 'timber', P.dh + 0.15, 0.4) : null;
  if (can && P.q > 1) P.infill('glass', () => {
    for (const s of [can[2] + 0.6, can[3] - 0.6]) {
      if (s > P.da - 0.5 && s < P.db + 0.5) continue;
      const q = P.at(s, P.h0, 0.9);
      P.surf('stone', stone); P.g.cyl(q[0], q[1] - 0.3, q[2], 0.4, 0.9, 8, 0.45);
      P.leaves(s, P.h0 + 0.6, 0.9, 0.6, 1.0, P.tier > 1 ? 18 : 12, '#46622e');
    }
  });
  lobbyName(P, can, false);
}

export function drawFront(P: Pen, slot: number) {
  const t = P.L.type;
  switch (t) {
    case 'timber': return timber(P, slot);
    case 'glazing': return glazing(P, slot);
    case 'kopitiam': return kopitiam(P);
    case 'minimart': return minimart(P);
    case 'goldsmith': return goldsmith(P);
    case 'shutter': return shutter(P);
    case 'service': return service(P);
    case 'house': house(P, slot); return lobbyName(P, null, false);
    case 'entrance': return entrance(P);
    case 'office': return office(P);
    case 'condo': return condo(P);
    default: { const never: never = t; return never; }
  }
}
