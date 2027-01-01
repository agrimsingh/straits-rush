import { defineHero } from '../../api';
import type { HeroBuilding, HeroCtx } from '../../api';
import { hotel, hotelOutline, Ht } from './hotel';
import { ROUND } from '../sw-havelock-2/kit';
import { se, beds, block, BOX, flat, front, lotus, M, OUT, P3, outline, rear, rectRing, slabY, spill } from './kit';
import type { K } from './kit';
import { O, office, officeOutline } from './office';
import { band, farRoom, front as glassOf, frontage, glaze } from './rooms';

const A0 = Ht.x1, A1 = O.s0, AF = 29.6, AB = 14.8, AH = 11.5;

/** White-framed glass atrium linking the hotel to 21 Merchant Road. */
function atrium(k: K) {
  const { m, lod, g } = k, f = front(A0, A1, AF), L = f.len, top = g + AH, D = AF - AB;
  // Planter, hedge and sign.
  m.use(M.creamFoot); m.box(f, -0.3, g - 0.5, 0.6, L + 0.3, g + 0.3, 2.4, OUT);
  m.use(M.cream); m.box(f, -0.3, g + 0.3, 0.6, L + 0.3, g + 0.8, 2.4, 31);
  m.use(M.leaf3); m.box(f, 0.2, g + 0.8, 1.1, L - 0.2, g + 1.7, 1.7, 31);
  m.use(M.signDark); m.box(f, 2.2, g + 0.85, 2.3, L - 2.2, g + 2.2, 2.42, BOX);
  if (lod < 2) {
    lotus(m, f, 2.85, g + 1.5, 2.44, 0.8, { mat: 'paint', tint: '#f0f0ec', glow: 0.5 });
    m.sign(f, 3.4, g + 1.45, L - 2.4, g + 2.0, 2.45, { text: 'PARK REGIS', color: '#f0f0ec', glow: 0.6, weight: 600 });
    m.sign(f, L - 4.3, g + 1.05, L - 2.4, g + 1.35, 2.45, { text: 'BY PRINCE', color: '#f0f0ec', glow: 0.5, weight: 600 });
  }
  // Glazed side of the atrium, closing the far end of the drive.
  const sf = se(A1, O.core, AF);
  if (lod > 0) m.pane(sf, 0, g, sf.len, g + 6, 0, farRoom('lobby', 8));
  else {
    frontage(k, sf, 0, sf.len, g + 0.2, g + 6, 0, 'lobby', 8, 3.2);
    glaze(m, sf, 0, sf.len, g + 0.2, g + 6, 0, sf.len / 2, 3.2, M.whiteSteel, 1.6);
    m.use(M.granite); m.box(sf, 0, g - 0.3, -0.2, sf.len, g + 0.2, 0.8, 1 | 16);
  }
  // Link behind the atrium.
  m.use({ ...M.wall2, joints: [1.5, 1.5, 0.015, 0.4], bounce: 0.2 }); block(m, Ht.s1, A1, 10, AB, g - 0.5, g + 6, 31);
  // Service doors and louvres on the end of the link, seen down the drive.
  const lk = se(A1, 10, AB);
  m.use(M.louvreTex); m.box(lk, 0.6, g + 3.2, 0, lk.len - 0.6, g + 5.2, 0.06, OUT);
  m.use(M.black); m.box(lk, 1.4, g, 0, lk.len - 1.4, g + 2.5, 0.06, OUT);
  m.use(M.wall2); m.rect(rear(A0, A1, AB), 0, g + 6, L, top);

  if (lod > 0) {
    m.pane(f, 0, g, L, top, 0, { ...farRoom('lobby', 9), tint: '#a8b4b0', cell: [L / 2, AH / 2], bars: [3, 2], frameColor: '#c8c8c4' });
    m.use(M.spandrelG); slabY(m, A0, A1, AB, AF, top);
    return;
  }
  frontage(k, f, 0, L, g + 0.2, g + 3.4, -0.1, 'lobby', 40, 0);
  glaze(m, f, 0, L, g + 0.2, g + 3.4, -0.1, L / 2, 9, M.whiteSteel, 1.57);
  band(k, f, 0, L, g + 3.4, top, -0.1, 41, glassOf('lobby', { tint: '#3e5452', reflect: 0.3, bar: '#c8c8c4', barW: 0.05 }), 2);
  m.use(M.whiteSteel);
  for (let i = 0; i <= 6; i++) {
    const s = (i * L) / 6;
    m.box(f, s - 0.07, g, -0.5, s + 0.07, top, 0.05, 15);
  }
  for (const y of [3.4, 6.1, 8.8, AH - 0.1]) m.box(f, 0, g + y - 0.06, -0.4, L, g + y + 0.06, 0.04, 1 | 2 | 16 | 32);
  m.use(M.spandrelG); flat(m, f, 0, L, -D, 0, top + 0.02);
  m.use(M.paving); flat(m, f, 0, L, -0.1, 0.6, g + 0.1);
  spill(k, f, L / 2, g + 4, 2.8);
}

/** Park Regis hotel and the office block at 21 Merchant Road. */
export const SITE: HeroBuilding[] = [defineHero({
  id: 'sw-park-regis',
  replaces: ['w699163968', 'w172021054'],
  finish: {
    preset: 'new', combine: true,
    probes: [{ pos: P3(122, 40, 12), reach: 60, near: 1, upright: true }],
    glass: { gain: 0.65, hue: 0.85, coat: 1, see: 0.3, falloff: 0.8, blinds: 0, grime: 0.1, vary: 0.1, distort: 0.3, sat: 0.75 },
    clear: 0.6, weather: 0.5,
  },
  sculpt: `${ROUND}/sculpt.json`,
  shadowInset: 0.15,
  build: ({ lod, m, b }: HeroCtx) => { const k: K = { m, lod, g: b[0]?.groundY ?? 4 }; office(k); hotel(k); atrium(k); beds(k); },
  collision: (b) => {
    const g = b[0]?.groundY ?? 4;
    return [outline(hotelOutline), outline(officeOutline), rectRing(A0, A1, 10, AF)].map((ring) => ({ ring, y0: g - 3, y1: g + 30 }));
  },
})];
