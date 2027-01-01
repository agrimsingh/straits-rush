// River cruise ticket kiosk and plant room on the Merlion Park pier.
import { at, defineHero, frameOn, type HeroCtx, type HeroFrame, type HeroSurface, type HeroWindow, SIDES } from '../../api';
import type { Vec2 } from '../../../core/types';
import { dirOf, glow, hash, Kit, UP } from './kit';

const WHITE: HeroSurface = { mat: 'emissive', tint: '#dcddda', glow: 0, rough: 0.55 };
const TRIM: HeroSurface = { mat: 'emissive', tint: '#e8e9e6', glow: 0, rough: 0.5 };
const SHADE: HeroSurface = { mat: 'plaster', tint: '#a8abaa', wear: 0 };
const STEEL: HeroSurface = { mat: 'steel-brushed', tint: '#b4b8ba' };
const RED: HeroSurface = { mat: 'paint', tint: '#b3261e', glow: 0.25, glowColor: '#ff5040' };
const GLASS: HeroSurface = { mat: 'glass-clear', tint: '#b8c8cc' };
const LAMP = '#ffd9a8';

type Kind = 'louvre' | 'door' | 'window' | 'counter' | 'wall';

export const kiosk = defineHero({ id: 'small-kiosk', replaces: ['w1223168029'], build });

function build(c: HeroCtx) {
  const b = c.b[0], o = b.parts[b.main].obb, k = new Kit(c), m = c.m, lod = c.lod;
  const y = b.groundY, L = o.hu * 2, W = o.hv * 2, TOP = 2.35, EAVE = 3.0, ROOF = 3.4;
  // u points north, v east
  const u: Vec2 = o.u[1] < 0 ? o.u : [-o.u[0], -o.u[1]], v: Vec2 = [-u[1], u[0]];
  const C = (a: number, e: number): Vec2 => [o.c[0] + u[0] * a + v[0] * e, o.c[1] + u[1] * a + v[1] * e];
  const hl = o.hu, hw = o.hv;
  const west = frameOn(C(hl, -hw), C(-hl, -hw)); // s runs south
  const east = frameOn(C(-hl, hw), C(hl, hw)); // s runs north
  const north = frameOn(C(hl, hw), C(hl, -hw));
  const south = frameOn(C(-hl, -hw), C(-hl, hw));

  // plinth and core
  k.use({ mat: 'granite', tint: '#8a8c8c' }).box(west, -0.05, y - 0.5, -W - 0.05, L + 0.05, y + 0.12, 0.05, SIDES.front | SIDES.back | SIDES.left | SIDES.right | SIDES.top);
  k.use(SHADE).box(west, 0.3, y + 0.1, -W + 0.3, L - 3.2, y + TOP, -0.3, 15);
  k.box(west, L - 3.3, y + 0.1, -W + 0.3, L - 0.3, y + TOP, -3.0, 15);

  const room = (i: number, lit = 0.8): HeroWindow => ({ room: 'shop', lit, kelvin: 4200 + (i % 3) * 500, depth: 2.5, seed: 20 + i, blind: 0.2 + 0.3 * hash(i, 8) });

  const louvre = (f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number) => {
    if (lod > 0) { k.use({ mat: 'louvre', tint: '#c4c7c6' }); m.rect(f, s0, y + h0, s1, y + h1, d); return; }
    k.use({ mat: 'emissive', tint: '#aeb2b2', glow: 0 }); m.rect(f, s0, y + h0, s1, y + h1, d - 0.08);
    k.use(WHITE);
    const n = Math.floor((h1 - h0) / 0.09);
    for (let i = 0; i < n; i++) {
      const h = y + h0 + 0.03 + i * ((h1 - h0 - 0.04) / n);
      k.q(at(f, s0, h, d), at(f, s1, h, d), at(f, s1, h + 0.1, d - 0.06), at(f, s0, h + 0.1, d - 0.06), dirOf(f, 0, 1, 1));
      k.q(at(f, s0, h - 0.015, d), at(f, s1, h - 0.015, d), at(f, s1, h, d), at(f, s0, h, d), dirOf(f, 0, 0, 1));
    }
  };

  const bay = (f: HeroFrame, s0: number, s1: number, kind: Kind, i: number) => {
    const p = 0.12, a = s0 + p, e = s1 - p, h0 = 0.12, h1 = TOP, d = -0.14;
    k.use(TRIM);
    if (lod === 2) {
      if (kind === 'counter') { k.use(RED); m.rect(f, s0, y, s1, y + 1.05, 0); k.use(glow('#e8f0ff', 1, '#9a9ea2')); m.rect(f, s0, y + 1.05, s1, y + TOP, 0); return; }
      k.use(WHITE); m.rect(f, s0, y, s1, y + TOP, 0); return;
    }
    if (lod === 0) { k.box(f, s0, y + h0, -0.3, a, y + h1, 0, 29); k.box(f, e, y + h0, -0.3, s1, y + h1, 0, 29); }
    else { m.rect(f, s0, y + h0, a, y + h1); m.rect(f, e, y + h0, s1, y + h1); }
    k.use(WHITE);
    const sill = (h: number) => { k.use(WHITE).box(f, a, y + h0, -0.3, e, y + h, -0.03, 17); };
    if (kind === 'wall') { k.box(f, a, y + h0, -0.3, e, y + h1, -0.03, 1); return; }
    if (kind === 'louvre' || kind === 'door') {
      const lo = kind === 'door' ? 0.15 : 0.7;
      if (lo > 0.2) sill(lo);
      k.use(WHITE); if (lod === 0) m.reveal(f, a, y + lo, e, y + h1, d - 0.08, -0.03);
      const leaves = e - a > 1.1 ? 2 : 1, lw = (e - a) / leaves;
      for (let j = 0; j < leaves; j++) {
        const l0 = a + j * lw, l1 = l0 + lw, st = 0.09;
        if (lod === 0) {
          k.use(TRIM);
          k.box(f, l0, y + lo, d - 0.08, l0 + st, y + h1, d + 0.01, 29); k.box(f, l1 - st, y + lo, d - 0.08, l1, y + h1, d + 0.01, 29);
          const rails = kind === 'door' ? [lo, 0.95, h1 - 0.12] : [lo, h1 - 0.1];
          for (const r of rails) k.box(f, l0 + st, y + r, d - 0.08, l1 - st, y + r + 0.11, d + 0.01, 49);
          for (let r = 0; r < rails.length - 1; r++) louvre(f, l0 + st, rails[r] + 0.11, l1 - st, rails[r + 1], d);
          k.use(STEEL).box(f, l1 - 0.07, y + 1.0, d, l1 - 0.04, y + 1.15, d + 0.06);
        } else louvre(f, l0, lo, l1, h1, d);
      }
      return;
    }
    if (kind === 'window') {
      sill(0.85);
      k.use(TRIM).box(f, a - 0.04, y + 0.82, -0.3, e + 0.04, y + 0.88, 0.06, lod ? 17 : 61);
      k.use(WHITE); if (lod === 0) m.reveal(f, a, y + 0.88, e, y + h1, d - 0.1, -0.03);
      m.pane(f, a, y + 0.88, e, y + h1, d - 0.1, room(i, 0.35 + 0.5 * hash(i, 4)));
      if (lod === 0) k.use(TRIM).box(f, (a + e) / 2 - 0.03, y + 0.88, d - 0.1, (a + e) / 2 + 0.03, y + h1, d - 0.04, 13);
      return;
    }
    // ticket counter with a modelled booth behind
    if (lod === 1) { m.pane(f, a, y + 1.05, e, y + h1, d, { room: 'shop', lit: 1, kelvin: 5200, depth: 2.5, seed: 5 }); k.use(RED).box(f, a, y + h0, -0.3, e, y + 1.05, -0.1, 17); return; }
    const back = -2.9;
    k.indoor = 0.8;
    k.room(f, a, y + 0.2, e, y + h1 + 0.1, back, 0, { mat: 'timber', tint: '#9a7a58', glow: 0.2, glowColor: '#e8f0ff' }, { mat: 'plaster', tint: '#e4e8ec', glow: 0.55, glowColor: '#e4eeff' }, glow('#eef4ff', 1.2, '#f0f0f0'));
    k.use(TRIM).box(f, a, y + h0, -0.5, e, y + 0.2, 0.02, 17);
    k.use(RED).box(f, a, y + 0.2, -1.0, e, y + 1.05, -0.55, 31);
    k.use({ mat: 'granite-polished' }).bevel(f, a, y + 1.05, -1.05, e, y + 1.1, -0.45, 0.015);
    for (let j = 0; j < 2; j++) {
      const s = a + (e - a) * (0.28 + 0.45 * j);
      k.use('steel-dark').box(f, s - 0.22, y + 1.18, -0.85, s + 0.22, y + 1.48, -0.81); k.box(f, s - 0.03, y + 1.1, -0.86, s + 0.03, y + 1.2, -0.82, 29);
      k.use(glow('#9cc4ff', 1.2, '#304050')); m.rect(f, s - 0.2, y + 1.2, s + 0.2, y + 1.46, -0.805);
    }
    // posters and shelving on the back wall
    for (let j = 0; j < 3; j++) {
      const s = a + 0.25 + j * ((e - a - 0.3) / 3);
      k.use(glow(['#7fb4e8', '#f0c890', '#a8d8c8'][j], 0.9)); m.rect(f, s, y + 1.35, s + 0.6, y + 2.1, back + 0.02);
    }
    k.use(WHITE).box(f, a + 0.1, y + 0.2, back, e - 0.1, y + 1.0, back + 0.45, 17);
    k.use('steel-dark').box(f, e - 0.7, y + 1.0, back + 0.05, e - 0.25, y + 1.3, back + 0.4, 29);
    // life ring on the counter front
    const cx = a + 0.55, cy = y + 0.65;
    for (let j = 0; j < 12; j++) {
      k.use(j % 3 === 0 ? RED : { mat: 'paint', tint: '#f2f2f0' });
      const t0 = (j / 12) * Math.PI * 2, t1 = ((j + 1) / 12) * Math.PI * 2;
      k.bar(at(f, cx + Math.cos(t0) * 0.3, cy + Math.sin(t0) * 0.3, -0.49), at(f, cx + Math.cos(t1) * 0.3, cy + Math.sin(t1) * 0.3, -0.49), 0.1, 0.1, dirOf(f, 0, 0, 1));
    }
    k.indoor = 0;
    m.light({ pos: at(f, (a + e) / 2, y + 2.1, -1.6), color: '#e8f0ff', intensity: 1.6, range: 5 });
    // valance
    k.use({ mat: 'fabric', tint: '#f0eee8', glow: 0.3, glowColor: '#fff0e0' }).box(f, a, y + h1 - 0.22, -0.08, e, y + h1, -0.05, 35);
  };

  const face = (f: HeroFrame, kinds: [Kind, number][], seed: number) => {
    const tot = kinds.reduce((s, q) => s + q[1], 0); let s = 0;
    kinds.forEach(([kd, w], i) => {
      const w2 = (w / tot) * f.len; bay(f, s, s + w2, kd, seed + i);
      if (lod < 2) {
        // fascia lamp
        const mid = s + w2 / 2;
        if (lod === 0) k.use(TRIM).box(f, mid - 0.2, y + 2.52, 0, mid + 0.2, y + 2.74, 0.06, 61);
        k.use(glow(LAMP, 1.8, '#f4f0e6')); m.rect(f, mid - 0.15, y + 2.56, mid + 0.15, y + 2.7, 0.07);
        if (lod === 0) k.use(SHADE).box(f, s - 0.01, y + TOP + 0.1, 0, s + 0.01, y + EAVE, 0.012, 1);
      }
      k.use(WHITE);
      if (lod === 0) {
        // split so the baked occlusion under the canopy stays local
        for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { const hh = (EAVE - TOP) / 3, ww = w2 / 3; m.rect(f, s + i * ww, y + TOP + j * hh, s + (i + 1) * ww, y + TOP + (j + 1) * hh, 0); }
        k.box(f, s, y + TOP, -0.3, s + w2, y + EAVE, 0, 32);
      } else k.box(f, s, y + TOP, -0.3, s + w2, y + EAVE, 0, 33);
      s += w2;
    });
    if (lod === 0) k.use(TRIM).box(f, 0, y + TOP - 0.06, -0.05, f.len, y + TOP, 0.04, 33);
  };

  face(west, [['window', 1.7], ['door', 1.9], ['door', 1.9], ['louvre', 1.0], ['door', 1.9], ['counter', 3.0]], 0);
  face(east, [['window', 1.8], ['door', 1.1], ['louvre', 1.6], ['louvre', 1.6], ['louvre', 1.6], ['louvre', 1.6], ['window', 1.8]], 10);
  face(north, [['louvre', 1], ['window', 1.3], ['louvre', 1]], 20);
  face(south, [['louvre', 1], ['window', 1.3], ['louvre', 1]], 30);

  // roof slab, parapet and plant
  k.use(TRIM).box(west, -0.04, y + EAVE, -W - 0.04, L + 0.04, y + ROOF, 0.04, 15);
  k.use({ mat: 'roof', tint: '#a9aaa6' });
  m.cap([C(-hl, -hw), C(hl, -hw), C(hl, hw), C(-hl, hw)], y + ROOF - 0.15);
  if (lod < 2) {
    k.use(TRIM);
    k.box(west, -0.04, y + ROOF - 0.15, -0.1, L + 0.04, y + ROOF, 0.04, 18); k.box(west, -0.04, y + ROOF - 0.15, -W - 0.04, L + 0.04, y + ROOF, -W + 0.1, 17);
    k.box(west, -0.04, y + ROOF - 0.15, -W + 0.1, 0.1, y + ROOF, -0.1, 24); k.box(west, L - 0.1, y + ROOF - 0.15, -W + 0.1, L + 0.04, y + ROOF, -0.1, 20);
    for (let i = 0; i < 3; i++) {
      const s = 1.2 + i * 2.6;
      k.use({ mat: 'emissive', tint: '#c0c2c0', glow: 0 }).bevel(west, s, y + ROOF - 0.15, -2.6, s + 1.0, y + ROOF + 0.6, -1.9);
      k.use('steel-dark'); m.rect(west, s + 0.15, y + ROOF - 0.02, s + 0.7, y + ROOF + 0.5, -1.89);
    }
    const p = at(west, 9.5, 0, -2.4); k.use(STEEL); m.cyl(p[0], p[2], 0.18, y + ROOF - 0.15, y + ROOF + 0.7, 8);
  } else m.cap([C(-hl, -hw), C(hl, -hw), C(hl, hw), C(-hl, hw)], y + ROOF);

  // bracketed glass canopy on both long sides
  if (lod < 2) for (const [f, dep] of [[west, 1.1], [east, 0.7]] as const) {
    const h = y + EAVE - 0.04;
    k.use(TRIM);
    k.box(f, 0, h - 0.06, dep - 0.06, L, h + 0.04, dep + 0.02, lod ? 17 : 63); if (lod === 0) k.box(f, 0, h - 0.04, 0.0, L, h + 0.03, 0.06, 49);
    const n = lod ? 0 : 8;
    for (let i = 0; n > 0 && i <= n; i++) {
      const s = 0.05 + ((L - 0.1) * i) / n;
      k.box(f, s - 0.03, h - 0.05, 0.05, s + 0.03, h + 0.03, dep, 61);
      if (lod === 0) k.bar(at(f, s, h - 0.4, 0.02), at(f, s, h - 0.04, dep * 0.7), 0.05, 0.05);
    }
    k.use(GLASS);
    k.q(at(f, 0, h, 0.05), at(f, L, h, 0.05), at(f, L, h, dep), at(f, 0, h, dep), UP);
  }

  // signs
  const cs = L - (3.0 / 11.4) * L / 2;
  k.use(TRIM).box(west, cs - 1.5, y + EAVE, 0.0, cs + 1.5, y + EAVE + 1.35, 0.2);
  if (lod < 2) {
    m.sign(west, cs - 1.4, y + EAVE + 0.55, cs + 1.4, y + EAVE + 1.05, 0.22, { text: 'RIVER CRUISE', color: '#1f3f8a', font: 'serif', glow: 1.3, weight: 600 });
    m.sign(west, cs - 0.9, y + EAVE + 0.15, cs + 0.9, y + EAVE + 0.5, 0.22, { text: 'by WaterB', color: '#c0281e', font: 'sans', glow: 1.1 });
    m.sign(west, 0.3, y + EAVE + 0.1, 2.3, y + EAVE + 0.32, 0.1, { text: 'MERLION PARK', color: '#30343a', font: 'condensed', glow: 0.3 });
    m.sign(east, 0.4, y + ROOF + 0.05, 5.2, y + ROOF + 0.5, 0.1, { text: 'SINGAPORE RIVER CRUISE', color: '#c8281e', font: 'condensed', glow: 1.2, weight: 700 });
    m.sign(east, 0.4, y + ROOF + 0.55, 2.6, y + ROOF + 0.85, 0.1, { text: 'MERLION PARK', color: '#c8281e', font: 'condensed', glow: 1.0 });
  }
  k.use(TRIM).box(east, 0.3, y + ROOF, -0.05, 5.3, y + ROOF + 0.92, 0.08);
  m.light({ pos: at(west, cs, y + 2.2, 1.2), color: '#e6eeff', intensity: 0.8, range: 7, live: true });
  m.light({ pos: at(west, 4, y + 2.6, 1.0), color: LAMP, intensity: 0.4, range: 7 });
  m.light({ pos: at(east, 6, y + 2.6, 1.0), color: LAMP, intensity: 0.6, range: 8 });
}
