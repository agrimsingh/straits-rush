import { SignAtlas, type MeshBuilder, type SignSpec } from '../_kit/kit';
import { BAYS, bayAt, beamOf, hasRoom, type Bay } from './podium-front';
import { doorAt, ENTRANCES, HALLS } from './podium-plan';

/** Place the shared atlas entry reading 'THE SHOPPES'. */
export function podiumSigns(atlas: SignAtlas, entry: number) {
  for (const d of ENTRANCES) {
    const p = doorAt(d, 0, 1.0);
    atlas.place(entry, p[0], 11, p[1], Math.atan2(-d.out[0], -d.out[1]), Math.min(20, d.pw * 2 - 4));
  }
}

// Only the main entrances carry lettering.
const ALL = ['EXPO & CONVENTION', 'CASINO', 'SANDS THEATRE', 'BOX OFFICE'];
const EXPO = 'SANDS EXPO AND CONVENTION CENTRE';
const SPECS: SignSpec[] = [
  ...ALL.map((text): SignSpec => ({ text, heightM: 0.8, weight: 500, spacing: 0.18, color: '#f0ece4', glow: 1.3 })),
  { text: EXPO, heightM: 1.6, weight: 600, spacing: 0.2, color: '#3a3c3e', glowColor: '#ffe0b8', glow: 1.2 },
];

const nameOf = (q: Bay) => (q.hall === 2 && q.upper !== 'portal' ? 3 : q.hall);

/** Lettering over the Bayfront entrances. */
export function frontSigns(b: MeshBuilder) {
  if (!b.near) return;
  const atlas = SignAtlas.create(SPECS);
  if (!atlas) return;
  const put = (q: Bay, i: number, x: number, y: number, z: number, w: number) => {
    const p = bayAt(q, x, z);
    atlas.place(i, p[0], y, p[1], Math.atan2(-q.n[0], -q.n[1]), w);
  };
  for (const q of BAYS.flat()) {
    if (!hasRoom(q) || q.ground !== 'lobby' || (q.hall === 0 && q.upper === 'corner')) continue;
    const y = q.upper === 'portal' ? 4.9 : q.ground === 'lobby' ? 4.85 : 4.95;
    put(q, nameOf(q), q.ex, y, q.z + 0.3, q.ground === 'lobby' ? q.x1 - q.x0 - 1.5 : Math.min(6, 2 * Math.min(q.ex - q.x0, q.x1 - q.ex) - 0.4));
  }
  const q = BAYS[0][4];
  put(q, ALL.length, q.w / 2 - 3, beamOf(HALLS[0]) + 1.7, 0.9, 26);
  b.add(atlas.mesh());
}
