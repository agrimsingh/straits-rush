// Shopfronts along Cross Street: full-width glazing in front of rooms wrapped in interior pictures, with a few modelled fittings.
import { Rng } from '../../../core/geom';
import type { Hex } from '../../../core/types';
import type { HeroFrame, HeroMat, HeroRoom, HeroSurface } from '../../api';
import type { Kit } from './kit';
import * as L from './look';
import { fascia, photoRoom, room, showRoom, tq, trect } from './skin';
import { TUNE } from './tune';

const FL = 0.2, D = 6.0;

interface Look { kind: 'dine' | 'bar' | 'cars' | 'hall'; light: Hex; wood: Hex; seat: Hex; lv: number; /** Where the subject sits across the picture. */ at?: number }
const LOOKS: Record<string, Look> = {
  sushi: { kind: 'bar', light: '#ffd8b0', wood: '#b89a70', seat: '#2a2a30', lv: 1.0 },
  tea3: { kind: 'dine', light: '#ffe0c0', wood: '#9a7a58', seat: '#6a4a30', lv: 1.1 },
  izakaya: { kind: 'dine', light: '#ffd4a8', wood: '#7a5a40', seat: '#7a4a30', lv: 1.05 },
  kitchen: { kind: 'dine', light: '#ffdcb8', wood: '#8a6a4c', seat: '#2a2a2a', lv: 1.05 },
  cafe: { kind: 'bar', light: '#ffe4c8', wood: '#8a6c50', seat: '#6a4a38', lv: 1.05 },
  showroom: { kind: 'cars', light: '#f4f6ff', wood: '#888888', seat: '#555555', lv: 1.15, at: 0.4 },
  lobby2: { kind: 'hall', light: '#fff0e0', wood: '#b0a898', seat: '#555555', lv: 1.0 },
  lobby3: { kind: 'hall', light: '#fff4e8', wood: '#b0a898', seat: '#555555', lv: 1.05 },
  hall: { kind: 'hall', light: '#ffe8d0', wood: '#b0a898', seat: '#555555', lv: 1.0 },
  boba: { kind: 'bar', light: '#ffe8d0', wood: '#8a7058', seat: '#6a3a34', lv: 1.0 },
  jade: { kind: 'dine', light: '#ffdcb8', wood: '#d8d0c4', seat: '#4a5a48', lv: 1.05 },
};

export interface Front { deep?: number; name?: string; room: HeroRoom; look?: string; ink?: Hex; board?: Hex; lit?: number; kelvin?: number }

export function front(k: Kit, f: HeroFrame, s0: number, s1: number, top: number, d: number, o: Front, seed: number) {
  const look = o.look ?? 'cafe', K = LOOKS[look], surf = room(look, K.lv * (o.lit ?? 1), K.light);
  if (k.far) { k.pane(f, s0, 0, s1, top, -0.5, L.shopGlass(seed, 0.5, { room: o.room, bars: [4, 1], frameColor: '#2f3233' })); return; }
  if (!k.near) { k.use(surf); trect(k, f, s0, 0, s1, top, d); return; }
  const r = new Rng(seed * 31 + 7);
  const head = o.name ? top - 0.5 : top, g = d - 0.1, w = s1 - s0, c = (s0 + s1) / 2;
  const inn = (mat: HeroMat, tint: Hex, gl = 0.5, x: Partial<HeroSurface> = {}): HeroSurface => ({ mat, tint, indoor: 0.6, rough: 0.6, glow: gl * TUNE.shop, glowColor: K.light, ...x });
  const lamp = (gl: number): HeroSurface => ({ mat: 'emissive', tint: '#efe6d6', glow: gl, glowColor: K.light, indoor: 1 });

  const at = K.at ?? 0.4 + 0.2 * (((seed * 3) % 5) / 4);
  if (K.kind === 'cars') showRoom(k, f, [s0, FL, s1, head], g, surf);
  else photoRoom(k, f, [s0, FL, s1, head], g, o.deep ?? D, surf, seed % 2 === 0, at);
  k.use(L.FRAME).reveal(f, s0, FL, s1, head, g, d);
  // a slim dark post where two units meet
  k.box(f, s0 - 0.05, 0, g, s0 + 0.05, top, d + 0.05, 13); k.box(f, s1 - 0.05, 0, g, s1 + 0.05, top, d + 0.05, 13);

  const n = Math.max(2, Math.floor(w / 2.4));
  const leg = inn('steel-dark', '#2a2826', 0.3);
  if (K.kind === 'bar') {
    // a counter close behind the glass gives the room parallax
    const x0 = s0 + 1.0, x1 = s1 - 1.6;
    k.use(inn('timber', K.wood, 0.6)).box(f, x0, 1.0, g - 0.75, x1, 1.05, g - 0.35, 63);
    k.use(leg);
    for (let x = x0 + 0.2; x < x1; x += 2.2) k.box(f, x - 0.03, FL, g - 0.58, x + 0.03, 1.0, g - 0.52, 15);
    for (let x = x0 + 0.5; x < x1 - 0.2; x += 0.9) {
      const P = k.p(f, x, 0, g - 1.1);
      k.use(inn('fabric', K.seat, 0.6)).cyl(P[0], P[2], 0.18, 0.85, 0.92, 8);
      k.use(leg).cyl(P[0], P[2], 0.025, FL, 0.85, 4, 0.025, false);
    }
  } else if (K.kind === 'dine' && (o.deep ?? D) > 2.5) {
    for (let i = 0; i < n; i++) {
      const x = s0 + ((i + 0.5) * w) / n + r.range(-0.2, 0.2), q = g - 1.2 - (i % 2) * 0.4, P = k.p(f, x, 0, q);
      k.use(inn('timber', K.wood, 0.6)).cyl(P[0], P[2], 0.45, 0.92, 0.96, 10);
      k.use(leg).cyl(P[0], P[2], 0.04, FL, 0.92, 5, 0.04, false);
      k.use(inn('fabric', K.seat, 0.6));
      for (const sd of [-1, 1]) {
        const cx = x + sd * 0.7;
        k.box(f, cx - 0.22, 0.6, q - 0.22, cx + 0.22, 0.68, q + 0.22, 31);
        k.box(f, cx + sd * 0.2 - 0.03, 0.6, q - 0.22, cx + sd * 0.2 + 0.03, 1.1, q + 0.22, 31);
      }
    }
  } else if (K.kind === 'cars') {
    // a slim cool light box beside the entrance, as in the showroom photos
    const x = s1 - 0.9;
    k.use(inn('paint', '#2a2c30', 0.2)).box(f, x - 0.3, FL, g - 0.7, x + 0.3, 3.0, g - 0.5, 31);
    k.use({ mat: 'emissive', tint: '#dfe8f4', glow: 0.5, glowColor: '#cfe0ff', indoor: 1 }).rect(f, x - 0.24, 0.7, x + 0.24, 2.9, g - 0.49);
    k.jamb(f, x + 0.31, 0.7, 2.9, g - 0.68, g - 0.52, 1);
  } else if (K.kind === 'hall' && (o.deep ?? D) > 3) {
    // a column inside gives the hall depth
    k.use(inn('timber', K.wood, 0.35)).box(f, c + 1.2, FL, g - 3.2, c + 1.8, head, g - 2.6, 15);
  }
  if (K.kind === 'bar' || K.kind === 'dine') {
    for (let i = 0; i < n; i++) {
      const P = k.p(f, s0 + ((i + 0.5) * w) / n, 0, g - 1.2);
      k.use(inn('paint', '#222222', 0.1)).cyl(P[0], P[2], 0.01, 2.7, head, 4, 0.01, false);
      k.use(lamp(0.8)).cyl(P[0], P[2], 0.15, 2.5, 2.7, 8, 0.07);
    }
  } else {
    k.use(lamp(0.8)); for (const q of (o.deep ?? D) < 3 || K.kind === 'cars' ? [g - 0.6] : [g - 0.8, g - 2.4, g - 4.0]) k.flat(f, s0 + 0.8, s1 - 0.8, q - 0.05, q + 0.05, head - 0.03, true);
  }

  // glazing
  k.use(L.CLEAR).rect(f, s0, FL, s1, head, g);
  const m = Math.max(3, Math.round(w / 2.3)), pw = w / m, door = 1 + (seed % Math.max(1, m - 2));
  k.use(L.FRAME);
  for (let i = 0; i <= m; i++) { const x = s0 + i * pw; k.box(f, x - 0.025, FL, g - 0.04, x + 0.025, head, g + 0.06, 13); }
  k.box(f, s0, 3.2, g - 0.04, s1, 3.25, g + 0.06, 49);
  k.box(f, s0, FL, g - 0.04, s1, FL + 0.1, g + 0.07, 17);
  const dx = s0 + (door + 0.5) * pw;
  k.box(f, dx - 0.02, FL, g - 0.04, dx + 0.02, 3.2, g + 0.06, 13);
  k.use(L.STEEL); for (const x of [dx - 0.12, dx + 0.12]) k.box(f, x - 0.02, 0.9, g + 0.06, x + 0.02, 1.9, g + 0.12, 13);
  if (o.name) {
    k.use(L.paint('#161514', { rough: 0.6, bounce: 0.1 })).box(f, s0, head, g, s1, top, d + 0.05, 33);
    // set toward the far end, where the nearer pier leaves it in view
    fascia(k, f, o.name, c - w * 0.12, head + 0.07, top - 0.07, d + 0.07, 3.4);
  }
  // light on the walkway
  const y = FL + 0.008, e = Math.min(d + 3.6, 0.25);
  k.use({ ...L.SPILL, glowColor: K.light });
  tq(k, [k.p(f, s0, y, d), k.p(f, s1, y, d), k.p(f, s1, y, e), k.p(f, s0, y, e)], [[0, 0], [1, 0], [1, 1], [0, 1]], [0, 1, 0]);
  k.light(k.p(f, c, 2.8, d + 0.8), K.light, 0.6, 7);
}
