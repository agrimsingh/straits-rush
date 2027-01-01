// Downtown frontages: deep lit interiors, marked entrances, signs clear of canopies and dusk glow.
import { Rng, clamp, mixHex, shadeHex } from '../../core/geom';
import { F_BACK, F_BOTTOM, F_FRONT, F_LEFT, F_NOBACK, F_RIGHT, F_TOP } from '../../core/sink';
import type { Frame } from '../../core/sink';
import type { Hex, Material } from '../../core/types';
import { WIDE, estimateAspect } from '../../text/measure';
import type { SignCopy } from './copy';
import { bevelBox } from '../../core/detail';
import { SIDES, UNDER, scanFor } from './draw';
import type { Pen } from './draw';
import { backdrop, backdropPane, lightFor } from './backdrop';
import { casing, doorLeaves, jambs, spill } from './fronts';
import { glaze, kickOf, lineDress, openBay, vestibule } from './line';
import { apron } from './props';
import { setback } from './relief';
import { awning, compose, flag, lettering, rim } from './signs';
import { emit, isOfficeBlock, lum } from './style';

const BOX = F_FRONT | F_LEFT | F_RIGHT | F_TOP;
/** Cladding block, chamfered when the budget allows. */
const block = (P: Pen, a: number, b: number, z0: number, c: number, t: number, z1: number, faces: number) => (P.rich && P.q ? bevelBox(P.g, P.fr, a, b, z0, c, t, z1, { bevel: 0.025, faces }) : P.g.box(P.fr, a, b, z0, c, t, z1, faces));

function flat(P: Pen, a: number, c: number, y: number, z0: number, z1: number, up: boolean) {
  if (up) P.g.quad(P.at(a, y, z1), P.at(c, y, z1), P.at(c, y, z0), P.at(a, y, z0));
  else P.g.quad(P.at(a, y, z0), P.at(c, y, z0), P.at(c, y, z1), P.at(a, y, z1));
}

// ---------------------------------------------------------------- signs

interface Spot { a: number; c: number; b: number; t: number; z: number; hang: number }

const signText = (P: Pen, c: SignCopy) => (P.L.upper ? c.main.toUpperCase() : c.main);
/** Lobby names are set small, in widely spaced capitals. */
function lobbyCopy(P: Pen, c: SignCopy): SignCopy {
  const t = c.main.toUpperCase();
  return { ...c, main: /^[\x20-\x7e]{3,26}$/.test(t) ? WIDE + t : t, sub: undefined };
}
function measure(P: Pen, copy: SignCopy, big: boolean) {
  const asp = estimateAspect(signText(P, copy), copy.sub, P.L.face);
  if (big) { const h = 0.56; return { h, w: clamp(asp * h * 0.85 + 0.4, 2.4, 11) }; }
  const S = P.L.tenant.sign, h = (clamp(0.7 + P.w * 0.05, 0.9, 1.1) + (copy.sub ? 0.3 : 0)) * (0.5 + S.tall / 2);
  const need = asp * h * 0.8 + h * 0.5;
  return { h, w: clamp(Math.max(need, Math.min(P.w, 10) * S.size * (P.L.bare ? 0 : 0.75)), 3, 11) };
}

/** Find where the main sign can be read: clear of host canopies, columns and beams. */
function spot(P: Pen, copy: SignCopy, lobby: boolean, own?: { y: number; th: number; proj: number; a: number; c: number } | null): Spot {
  const f = P.f, H = P.host, R = f.recess;
  const size = measure(P, copy, lobby), w = size.w; let h = size.h;
  const fit = (a: number, c: number, m: number, b: number, z: number, hh = h, hang = 0): Spot => {
    const ww = Math.min(w, c - a), x = clamp(m, a + ww / 2, Math.max(a + ww / 2, c - ww / 2));
    return { a: x - ww / 2, c: x + ww / 2, b, t: b + hh, z, hang };
  };
  const m = lobby ? (P.da + P.db) / 2 : (P.s0 + P.s1) / 2;
  // letters ride on the fascia when it is deep enough, else stand on its edge
  const edge = (a: number, c: number, lo: number, hi: number, front: number): Spot => {
    const th = hi - lo;
    if (th >= 0.55) { const hh = Math.min(h, th - 0.12); return fit(a, c, m, (lo + hi - hh) / 2, front + 0.03, hh); }
    return fit(a, c, m, hi + 0.06, front - 0.12, h);
  };
  if (own) return lobby ? edge(own.a + 0.1, own.c - 0.1, own.y, own.y + own.th, own.proj) : fit(own.a + 0.1, own.c - 0.1, m, own.y, own.proj, own.th);
  const upper = P.part.y1 - f.floorY - (P.p.roofH || 0);
  const above = (y: number, a: number, c: number) => {
    if (y + h > upper - 0.3) return null;
    const s = fit(a, c, m, y, R);
    const z = H ? H.mount(s.a, s.b, s.c, s.t) : R;
    return z === null ? null : { ...s, z: z + 0.04 };
  };
  const C = H?.canopy;
  if (H && C && Math.min(C.c, P.s1) - Math.max(C.a, P.s0) > Math.min(2, P.w * 0.4)) {
    const a = Math.max(C.a, P.s0) + 0.2, c = Math.min(C.c, P.s1) - 0.2;
    if (!C.curved && (lobby || (!C.signed && C.hi - C.lo > 0.6 && C.c - C.a < f.width * 1.6))) {
      const A = Math.max(C.a + 0.2, a - 1.5), B = Math.min(C.c - 0.2, c + 1.5);
      if (lobby) return edge(A, B, C.lo, C.hi, C.front);
      const bh = Math.max(C.hi - C.lo, 0.85), mid = (C.lo + C.hi) / 2;
      return fit(A, B, m, mid - bh / 2, C.front + 0.03, bh);
    }
    // Shops in an arcade under a canopy sign at the arcade mouth; others hang beneath the canopy.
    if (R <= 1.2 || (C.curved && lobby)) {
      const z = C.curved ? R + 1.5 : Math.max(0.1, Math.min(C.front - 0.45, R + 1.2));
      const top = Math.min(C.lo, H.soffit(a, c, z, C.front, true)) - 0.12, room = top - 2.35;
      if (room >= 0.6) { const hh = Math.min(h, room, 1.0); return fit(a, c, m, top - hh, z, hh, C.lo); }
      const up = above(Math.max(C.hi + 0.25, P.head), P.s0, P.s1);
      if (up) return up;
    }
  }
  if (R > 1.2) {
    const a = (H?.a ?? 0.4) + 0.15, c = (H?.c ?? f.width - 0.4) - 0.15;
    const z = R - 0.7;
    const beam = Math.min(H?.beam ?? P.head - 0.55, P.head);
    const roof = H ? H.soffit(a, c, z - 0.05, z + 0.25, true) : P.head;
    const top = Math.min(beam, roof) - 0.08;
    const free = top - 2.4;
    const hh = Math.min(h, free), zz = H && H.blocked(a, top - hh, z - 0.02, c, top - 0.02, z + 0.2) ? clamp(H.back - 0.35, 0.15, z) : z;
    if (c - a > 2 && free >= 0.7) {
      // shallow mall arcades keep the board on the wall, where it is still in view
      if (R >= 2 || P.p.kit !== 'mall') return fit(a, c, m, top - hh, zz, hh, Math.max(top + 0.08, H ? H.soffit(a, c, zz, zz + 0.16, true) : roof));
    } else {
      const up = above(P.head + 0.1, P.s0, P.s1); if (up) return up;
    }
  }
  // freestanding letters on the transom glass when it is tall enough
  if (P.L.bare && P.h1 - P.dh > 1.0) { const hh = Math.min(h, P.h1 - P.dh - 0.2); return fit(P.s0 + 0.1, P.s1 - 0.1, m, P.dh + (P.h1 - P.dh - hh) / 2, P.d + 0.1, hh); }
  // on the wall over the opening
  const ceil = H ? H.soffit(P.s0, P.s1, 0.05, 0.3, true, P.h1 - 0.8) : P.head;
  let b = P.h1 + 0.05, t = Math.min(ceil - 0.08, b + h);
  if (t - b < Math.min(0.75, h)) { t = Math.max(t, P.h1 - 0.2); h = Math.min(h, 0.85); b = Math.max(2.2, t - h); t = Math.max(t, b + 0.5); }
  const s = fit(P.s0, P.s1, m, b, 0, t - b);
  s.z = (H ? H.outmost(s.a, s.b, s.c, s.t, 0, 0.5) : 0) + 0.01;
  // stay in front of the cladding `shop` lays over the opening
  if (H && !lobby && P.L.type === 'glazing') s.z = Math.max(s.z, H.outmost(P.s0, P.h1, P.s1, P.h1 + 1, 0, 0.3) + 0.07);
  return s;
}

const BARE: Hex[] = ['#fff0d8', '#f4f4f0', '#ffd9a0', '#ffe4c8'];
function signInks(P: Pen, lobby: boolean) {
  const L = P.L;
  if (lobby) return L.hotel || L.type === 'condo' ? { bg: '#33281f', fg: '#f0d8a8' } : { bg: '#2c2f32', fg: '#f2f0ea' };
  if (L.bare) return { bg: '#2a2a2a', fg: BARE[L.vary % 4] };
  // push board and letters apart for contrast at a distance
  return lum(L.bg) > lum(L.fg) + 0.1 ? { bg: mixHex(L.bg, '#f4f0e8', 0.3), fg: shadeHex(L.fg, 0.7) } : { bg: mixHex(shadeHex(L.bg, 0.85), '#3a3a3a', 0.2), fg: mixHex(L.fg, '#fff6e8', 0.45) };
}

function nameBoard(P: Pen, s: Spot, copy: SignCopy, lobby: boolean) {
  const g = P.g, L = P.L, { bg, fg } = signInks(P, lobby), k = L.glow, h = s.t - s.b;
  if (s.z < 0.6) P.under(s.b - 0.05);
  if (lobby || L.bare) {
    // freestanding channel letters
    const z = s.z + 0.08;
    const py = h * 0.06;
    lettering(P, P.fr, s.a, s.b + py, s.c, s.t - py, z, copy, fg, emit(fg, lobby ? 0.6 : 0.62) * k, L.face, false, 0.08);
    if (P.q > 1 && s.z > P.d + 0.05 && s.z < P.d + 0.2) { // carrier rails behind free letters
      g.surf('metal', '#2a2c2e'); for (const y of [0.35, 0.65]) g.box(P.fr, s.a + 0.2, s.b + h * y, s.z - 0.1, s.c - 0.2, s.b + h * y + 0.03, z, F_FRONT | F_BOTTOM); }
    return;
  }
  const pale = lum(bg) > lum(fg) + 0.1, dep = 0.22, z = s.z + dep, e = P.q ? 0.05 : 0;
  if (s.hang > s.t && P.q) {
    g.surf('metal', '#34363a');
    for (const x of [s.a + (s.c - s.a) * 0.2, s.c - (s.c - s.a) * 0.2]) g.box(P.fr, x - 0.03, s.t, s.z + 0.08, x + 0.03, s.hang, s.z + 0.14, SIDES | F_BACK);
  }
  g.surf({ mat: 'metal', color: L.hotel ? '#8a7048' : '#3a3c3e', ao: 0.9 });
  g.box(P.fr, s.a, s.b, s.z, s.c, s.t, z + 0.03, !P.q ? 0 : (F_NOBACK & ~F_FRONT) | (s.hang ? F_BACK : 0), 0.9);
  if (e) rim(P, P.fr, s.a, s.b, s.c, s.t, z, e);
  g.surf({ mat: 'paint', color: bg, glow: k * (pale ? emit(bg, 0.26) : Math.min(0.8, emit(bg, 0.035))) });
  g.rect(P.fr, s.a + e, s.b + e, s.c - e, s.t - e, z);
  const py = h * (copy.sub ? 0.1 : 0.13), px = h * 0.18;
  compose(P, P.fr, s.a + px, s.b + py, s.c - px, s.t - py, z + 0.012, copy, bg, fg, (pale ? emit(fg, 0.015) : emit(fg, 0.6)) * k, pale ? 0 : 0.04, [s.a + e, s.b + e, s.c - e, s.t - e]);
}

// ---------------------------------------------------------------- entrances

/** Projecting entry portal with lit reveals. */
function portal(P: Pen, mat: Material, col: Hex, light: Hex, th: number, proj: number, top: number, strips: boolean) {
  const a = Math.max(P.s0, P.da - 0.12), c = Math.min(P.s1, P.db + 0.12), g = P.g;
  const l = Math.max(0, a - th), r = Math.min(P.f.width, c + th);
  P.portal = true;
  g.surf({ mat, color: col, scan: scanFor(mat, col), glow: P.L.on ? emit(col, 0.08) : 0 });
  const faces = P.q ? SIDES : F_FRONT;
  block(P, l, P.h0 - 0.3, P.d, a, top, proj, faces); block(P, c, P.h0 - 0.3, P.d, r, top, proj, faces);
  block(P, l, top, P.d, r, top + th * 1.1, proj, P.q ? UNDER | F_TOP : F_FRONT);
  if (P.L.on) {
    g.light(light, 1.1 * P.L.spill);
    if (strips) { P.rect(a - th * 0.6, P.h0 + 0.3, a - th * 0.4, top - 0.3, proj + 0.01); P.rect(c + th * 0.4, P.h0 + 0.3, c + th * 0.6, top - 0.3, proj + 0.01); }
    flat(P, a + 0.1, c - 0.1, top - 0.01, proj * 0.3, proj * 0.7, false);
  }
}

/** Slab canopy with a glowing soffit. */
function slab(P: Pen, a: number, c: number, y: number, th: number, proj: number, mat: Material, col: Hex, light: Hex) {
  const g = P.g; P.covered = true; P.under(y);
  g.surf({ mat, color: col, scan: scanFor(mat, col) }); block(P, a, y, P.d, c, y + th, proj, P.q ? F_FRONT | F_LEFT | F_RIGHT | F_TOP : F_FRONT);
  const under = mixHex('#b8a080', light, 0.3);
  g.surf({ mat: 'plaster', color: under, glow: P.L.on ? emit(under, 0.26 * P.L.spill) : 0 }); g.box(P.fr, a, y, P.d, c, y + th, proj, F_BOTTOM, 1);
  if (P.L.on) {
    g.light(light, 1.2 * P.L.spill);
    for (const q of proj > 2 ? [0.3, 0.7] : [0.55]) flat(P, a + 0.3, c - 0.3, y - 0.01, proj * q - 0.08, proj * q + 0.08, false);
  }
  return { y, th, proj, a, c };
}

/** Warm wash under the walkway. */
function wash(P: Pen) {
  const f = P.f, L = P.L, light = lightFor(L.tenant.warm);
  if (!L.on || !L.spill) return;
  if (f.recess > 1.2) {
    const y = P.head - 0.015, z1 = f.recess - 0.5;
    if (P.p.kit !== 'mall' && z1 > 0.6) {
      // concrete soffits carry no light of their own
      const hi = mixHex('#bdbab2', light, 0.4), lo = mixHex('#a4a098', light, 0.1);
      P.g.surf({ mat: 'plaster', color: hi, glow: emit(hi, 0.2 * L.spill) });
      P.skin([P.at(0, y, 0), P.at(f.width, y, 0), P.at(f.width, y, z1), P.at(0, y, z1)], [0, -1, 0], [1, 1, 1, 1], [hi, hi, lo, lo]);
    }
    if (f.recess > 2 && P.can(10) && P.p.kit !== 'mall') {
      P.g.light(light, 1.1 * L.spill);
      flat(P, P.s0 + 0.3, P.s1 - 0.3, y - 0.02, 0.35, 0.47, false);
    }
  }
}

// ---------------------------------------------------------------- fronts

function glazingLine(P: Pen, z: number, step: number, full = false, kick = 0) {
  P.d = z;
  P.surf('granite', '#6a665f', 0.1); sides(P, -z); glaze(P, kick);
  if (!P.q) return;
  P.surf('metal', P.L.frame);
  jambs(P, 0.09, 0.12); casing(P, 0.09, 0.1);
  if (!full && lineDress(P, kick)) return;
  P.infill('glass', () => {
    P.surf('metal', P.L.frame);
    P.sides((a, c) => {
      P.bays(a, c, step, P.h0, P.h1, 0.08, 6);
      P.sweepAcross([P.h0, z + 0.1, P.h0 + 0.1, z + 0.1, P.h0 + 0.12, z - 0.03], a, c);
      if (!full && P.h1 - P.dh > 0.6) P.rail(a, c, P.dh, 0.08, 0.1);
    });
  });
  if (full) { P.surf('metal', P.L.frame); P.rail(P.s0, P.s1, P.dh, 0.1, 0.14); }
}
function sides(P: Pen, dep: number) {
  if (P.deep && dep > 0.35 && dep < 1) {
    // a threshold closes the floor of the deeper recess
    const st = P.g.save(); P.g.surf({ mat: 'granite', color: '#55524e', scan: 'granite', ao: 0.7 });
    P.quad([P.s0, P.h0 + 0.02, 0], [P.s1, P.h0 + 0.02, 0], [P.s1, P.h0 + 0.02, -dep], [P.s0, P.h0 + 0.02, -dep], [1, 1, 0.6, 0.6]);
    P.g.restore(st);
  }
 P.g.box(P.fr, P.s0 - 0.05, P.h0, -dep, P.s0, P.h1, 0, F_RIGHT); P.g.box(P.fr, P.s1, P.h0, -dep, P.s1 + 0.05, P.h1, 0, F_LEFT); P.g.box(P.fr, P.s0, P.h1, -dep, P.s1, P.h1 + 0.05, 0, F_BOTTOM); }

const clearance = (P: Pen, want: number) => {
  const e = P.part.edges[P.f.edge];
  return e && e.ctx.roadClass >= 3 ? Math.min(want, e.ctx.road - 0.3) : want;
};

function shop(P: Pen) {
  const L = P.L, f = P.f, r = P.r, T = L.tenant, light = lightFor(T.warm), g = P.g;
  // each tenant clads its bay in its own material
  const clad: [Material, Hex] = L.bare ? ([['metal', '#2c2e30'], ['timber', '#4a3628'], ['granite', '#3a3a3c'], ['paint', mixHex(L.bg, '#24221f', 0.7)]] as [Material, Hex][])[(L.vary + 1) % 4] : L.hotel ? ['stone', mixHex(P.wall, '#c8b498', 0.4)] : T.clad;
  const D = vestibule(P), open = D > 0;
  if (open) {
    P.d = -0.15; openBay(P, D);
    P.surf('metal', L.frame); casing(P, 0.1, 0.1);
    if (P.h1 - P.dh > 0.5) P.infill('door', () => P.rail(P.s0, P.s1, Math.max(P.dh + 0.3, 2.85), 0.1, 0.1));
  } else {
    glazingLine(P, -setback(P, 0.3), L.hotel ? 1.6 : [1.8, 2.6, 3.4, 2.2][L.vary % 4], false, kickOf(P));
    doorLeaves(P, 0.08, L.hotel ? '#c0a070' : '#b0b2b2');
  }

  if (P.q) {
    const e = Math.min(P.s0, f.width - P.s1, 0.3), z = P.host ? P.host.outmost(P.s0, P.h1, P.s1, P.h1 + 1, 0, 0.3) : 0;
    g.surf({ mat: clad[0], color: clad[1], scan: scanFor(clad[0], clad[1]), ao: P.ao, glow: L.on ? emit(clad[1], 0.04 * L.spill) : 0 });
    if (e > 0.05) {
      block(P, P.s0 - e, P.h0, z, P.s0, P.h1, z + 0.08, SIDES); block(P, P.s1, P.h0, z, P.s1 + e, P.h1, z + 0.08, SIDES);
      // plinth and fluting on the piers near the camera
      P.near(() => {
        P.surf('granite', '#3e3c3a');
        for (const x of [P.s0 - e, P.s1]) bevelBox(g, P.fr, x - 0.01, P.h0, z, x + e + 0.01, P.h0 + 0.4, z + 0.11, { bevel: 0.015, faces: BOX });
        if (e > 0.18) { P.surf(clad[0], shadeHex(clad[1], 0.8)); for (const x of [P.s0 - e / 2, P.s1 + e / 2]) g.box(P.fr, x - 0.03, P.h0 + 0.4, z + 0.08, x + 0.03, P.h1, z + 0.12, SIDES); }
      });
    }
    const top = Math.min(P.head - 0.1, P.h1 + 1.4);
    if (f.recess > 1.2 || L.copy) block(P, P.s0 - e, P.h1, z, P.s1 + e, Math.max(top, P.h1 + 0.2), z + 0.06, UNDER);
  }
  if (!open && T.line === 'glass' && P.w > 4.5 && P.can(24) && L.vary % 3 === 0 && (!L.hotel || L.copy)) {
    const [pm, pc] = r.pick<[Material, Hex]>([['metal', '#8a7458'], ['timber', '#7a5a40'], ['metal', '#a0a2a2'], ['stone', '#b8ae9c'], ['paint', mixHex(L.bg, '#3a3836', 0.6)]]);
    portal(P, pm, pc, light, r.range(0.07, 0.11), r.range(0.15, 0.3), Math.min(P.dh, P.h1 - 0.2), false);
  }

  apron(P);
  spill(P, false);
  wash(P);
  dressShop(P, light);
}

function dressShop(P: Pen, light: Hex = '#ffd8a8') {
  const L = P.L, f = P.f, H = P.host;
  const free = f.recess < 0.6 && !H?.canopy;
  let own: ReturnType<typeof slab> | null = null;
  // Exposed hotel fronts and some podium fronts share one continuous canopy per building.
  const br = new Rng(P.ctx.b.seed ^ 0x3c1);
  const run = f.recess < 0.6 && (L.hotel || (L.scheme === 'podium' && br.chance(0.5))) && !P.p.x?.shopAwning;
  const proj = clearance(P, 1.6);
  if (run) {
    const fixed = new Rng(P.ctx.b.seed ^ 0x99).pick<[Material, Hex]>([['metal', '#34322f'], ['metal', '#54473a'], ['metal', '#3e4244']]);
    const y = Math.min(P.h1 - 0.3, 2.9);
    if (free && proj > 0.8 && y > 2.4 && !(H && H.blocked(P.s0, y - 0.1, 0.35, P.s1, y + 0.8, proj))) own = slab(P, 0, f.width, y, 0.8, proj, fixed[0], fixed[1], light);
  }
  let awned = false;
  if (!run && free && L.awning && proj > 0.8 && P.can(70) && P.dh > 2.2) {
    const top = Math.max(P.dh + 0.5, Math.min(P.h1, 3.1));
    if (top - 0.38 * 1.2 > 2.4 && !(H && H.blocked(P.s0, 2.4, 0.35, P.s1, top, 1.2))) { awning(P, P.s0, P.s1, top, 0.05, Math.min(1.2, proj), L.awning); awned = true; }
  }
  if (!L.copy) return;
  const s = spot(P, L.copy, false, own);
  nameBoard(P, s, L.copy, false);
  if (!own) flag(P, s.hang ? s.z : 0, awned, clamp(s.z + 0.3, 0.3, 0.7));
}

/** Slim lit bollard flanking an entrance. */
function bollard(P: Pen, s: number, col: Hex, light: Hex) {
  const q = P.at(s, P.h0, 0.8), g = P.g;
  g.surf('metal', col); g.cyl(q[0], q[1] - 0.3, q[2], 0.16, 1.05, 8, 0.14, false);
  if (P.L.on && P.L.spill) g.light(light, 1.3 * P.L.spill); else g.surf('glass', '#8a8478');
  g.cyl(q[0], q[1] + 0.75, q[2], 0.12, 0.35, 8, 0.12, false);
  g.surf('metal', col); g.cyl(q[0], q[1] + 1.1, q[2], 0.17, 0.06, 8);
}

function lobby(P: Pen) {
  const L = P.L, f = P.f, H = P.host, light = lightFor(L.tenant.warm), g = P.g;
  const warm = L.tenant.warm > 0.65 || L.type !== 'office', bronze = warm ? '#6a5640' : '#3e4042', office = L.type === 'office' && !L.hotel && isOfficeBlock(P.ctx, P.part);
  // office entrances sit back in a recess lined with stone
  const z = office && f.maxDepth > 3 ? -1.4 : -0.3;
  glazingLine(P, z, 1.8, true);
  doorLeaves(P, 0.09, warm ? '#c8a870' : '#c0c2c2', 0.2);
  const copy = L.copy && !/^[\d\s/-]+$/.test(L.copy.main) ? lobbyCopy(P, L.copy) : null;
  const m = (P.da + P.db) / 2;
  const top = Math.min(Math.max(P.dh, 2.6), P.h1);
  if (!office) portal(P, 'metal', bronze, light, 0.12, 0.2, top, false);
  // carry the transom across the host glazing either side
  const run = H?.canopy && H.canopy.a < P.s0 - 5 && H.canopy.c > P.s1 + 5 && f.recess < 0.6 && P.h1 - P.dh > 0.3 ? H.glassRun(P.dh) : null;
  if (run) {
    const C = H!.canopy!, lo = Math.max(run[0], C.a), hi = Math.min(run[1], C.c);
    P.surf('metal', L.frame);
    if (lo < P.s0 - 0.5) P.rect(lo, P.dh - 0.05, P.s0, P.dh + 0.05, run[2] + 0.03);
    if (hi > P.s1 + 0.5) P.rect(P.s1, P.dh - 0.05, hi, P.dh + 0.05, run[2] + 0.03);
  }

  let own: ReturnType<typeof slab> | null = null;
  if (f.recess < 1.2) {
    const w = Math.min(Math.max(P.w, 4), 10), a = clamp(m - w / 2, 0, f.width), c = clamp(m + w / 2, 0, f.width);
    const proj = clearance(P, L.hotel || office ? 3.5 : P.w > 5 ? 2.4 : 1.4), y = Math.max(top + 0.3, Math.min(3.4, P.h1));
    const th = copy ? 0.7 : 0.35;
    const hostSet = P.p.x?.canopy;
    const clear = H ? !H.canopy && !H.blocked(a, y - 0.3, 0.35, c, y + th + 0.3, proj) : !(hostSet && hostSet !== 'none') && P.p.kit !== 'mall';
    if (clear && proj > 0.8) own = slab(P, a, c, y, th, proj + f.recess, 'metal', warm ? '#4e4034' : '#3c3e40', light);
  } else if (P.head > 3.4 && P.h1 > 2.6) {
    // a deep lit porch reaching out through the arcade
    const proj = Math.min(office ? 3 : 1.6, (H?.back ?? f.recess) - 0.2), y = Math.min(Math.max(top + 0.3, 3.1), (H?.beam ?? P.head) - 0.4);
    if (proj > 0.6 && y > 2.5) {
      const a = office ? P.s0 : Math.max(P.s0, m - 3.5), c = office ? P.s1 : Math.min(P.s1, m + 3.5);
      slab(P, a, c, y, 0.3, proj, 'metal', bronze, light);
      if (office && P.da - a > 0.5 && c - P.db > 0.5) { // stone cheeks frame the porch
        g.surf({ mat: 'granite', color: '#8a847a', scan: 'granite-polished', glow: L.on ? 0.08 : 0 });
        g.box(P.fr, a, P.h0 - 0.2, z, a + 0.35, y, proj, SIDES); g.box(P.fr, c - 0.35, P.h0 - 0.2, z, c, y, proj, SIDES);
      }
    }
  }
  if (P.q && P.can(110) && !office) for (const sd of [-1, 1]) {
    const s = m + sd * ((P.db - P.da) / 2 + 0.9);
    if (s > P.s0 + 0.4 && s < P.s1 - 0.4) bollard(P, s, bronze, light);
  }
  // lit lintel
  if (L.on && L.spill) {
    g.light(light, 1.0 * L.spill);
    g.box(P.fr, P.s0, P.h1 - 0.08, 0, P.s1, P.h1 - 0.02, 0.05, F_FRONT | F_BOTTOM);
  }
  if (f.recess > 1.2) wash(P);
  spill(P, true);
  if (copy && !(H?.canopy?.signed)) nameBoard(P, spot(P, copy, true, own), copy, true);
}

/** Draw an urban front; false hands it back to the shared fronts. */
export function drawCity(P: Pen) {
  switch (P.L.type) {
    case 'glazing': shop(P); return true;
    case 'office': case 'entrance': case 'condo': lobby(P); return true;
    default: return false;
  }
}
export function dressCity(P: Pen) { apron(P); wash(P); spill(P, false); dressShop(P, lightFor(P.L.tenant.warm)); }

/** LOD1 in at most six triangles: a lit, divided pane and a line of lettering. */
export function farCity(P: Pen, fr: Frame) {
  const { g, f, L } = P, o = f.opening, H = P.host, z = (H?.shell ?? 0) + 0.08;
  const isLobby = L.type === 'office' || L.type === 'entrance' || L.type === 'condo';
  const top = Math.max(o.top, Math.min(P.head - 1.3, o.top + 0.6));
  backdropPane(g, fr, backdrop(P.ctx, P.part, L, o.from, o.sill, o.to, top + 0.5), o.from, o.sill, o.to, top, z, true);
  spill(P, isLobby);
  const raw = L.copy && /glazing|kopitiam|goldsmith|minimart|office|entrance|condo/.test(L.type) && !/^[\d\s/-]+$/.test(L.copy.main) ? L.copy : null;
  const C = H?.canopy;
  if (!raw || (isLobby && C?.signed)) {
    if (L.on) { // a lit lintel keeps unsigned bays structured
      g.surf({ mat: 'paint', color: '#6a6258', glow: 0.6 * L.spill }); g.rect(fr, o.from, top, o.to, top + 0.3, z + 0.1);
    }
    return;
  }
  const copy = isLobby ? lobbyCopy(P, raw) : raw;
  const { bg, fg } = signInks(P, isLobby), pale = lum(bg) > lum(fg) + 0.1, bare = isLobby || L.bare;
  const h = isLobby ? 0.9 : 1.25, w = Math.min(o.to - o.from, clamp(estimateAspect(signText(P, copy), undefined, L.face) * h + 0.6, 3.5, 12));
  const m = (o.from + o.to) / 2;
  let b = top - 0.1, d = z + 0.15;
  const arcade = f.recess > 1.2 && !H?.shell;
  if (C && !C.curved && Math.min(C.c, o.to) - Math.max(C.a, o.from) > 1.5 && (isLobby || !arcade)) {
    if (isLobby) { b = C.hi - C.lo >= 0.55 ? (C.lo + C.hi - h) / 2 : C.hi + 0.05; d = C.front + 0.1; }
    else if (C.lo - 2.4 < 1) { b = C.lo; d = C.front + 0.1; }
    else { b = C.lo - h - 0.1; d = Math.min(C.front - 0.5, f.recess + 1); }
  } else if (arcade) {
    d = f.recess + 0.08; b = C ? Math.max(2.2, Math.min(C.lo, P.head) - h - 0.7) : clamp((H?.beam ?? P.head) - h * 0.6, 2.4, Math.max(2.4, P.head - 0.6));
  } else b = Math.min(b, Math.max(2.3, P.head - h));
  const a = clamp(m - w / 2, 0, Math.max(0, f.width - w));
  const k = L.glow;
  if (!bare) {
    g.surf({ mat: 'paint', color: bg, glow: k * (pale ? emit(bg, 0.26) : emit(bg, 0.03)) });
    g.rect(fr, a, b, a + w, b + h, d);
  }
  const py = bare ? 0.04 : 0.12;
  lettering(P, fr, a + w * 0.04, b + h * py, a + w * 0.96, b + h * (1 - py), d + 0.1, { main: copy.main }, fg, (pale ? 0.03 : emit(fg, 0.7)) * k, L.face, true);
}
