// Hand-fitted streetscape beside Cross Street on chinatown-sprint. Free of imports so shared files can read it.

export const SYSTEM = 'roads-cross-fit';
export const TRACK = 'chinatown-sprint';
export const SPAN: [number, number] = [0, 440];
/** Span whose generic edge railing this streetscape replaces. The South Bridge stretch owns the edge beyond it. */
export const EDGE: [number, number] = [22, 392];

const flag = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('roadsit.cross-fit') : null;
/** `?roadsit.cross-fit=0` turns it off. */
export const fitOn = flag !== '0' && typeof document !== 'undefined';
/** Variant under review. */
export const fitVariant = flag === '2' ? 2 : 1;

/** True where the trackside kit leaves the edge railing to this streetscape. */
export const ownsEdge = (track: string, path: number, s: number, kind: string, tier: number) =>
  fitOn && track === TRACK && path === 0 && kind === 'balustrade' && tier > 0 && s >= EDGE[0] && s < EDGE[1];

/** Ground kept free of race-day tents, flags and clutter: [s0, s1, side, e0, e1]. */
const KEEP: [number, number, number, number, number][] = [
  [28, 100, 1, 2.9, 12.4],
  [150, 176, 1, 2.9, 10.5],
  [326, 392, 1, 2.9, 12],
  [176, 200, -1, 2.9, 8],
];
/** How far back race-day tents stand behind the linkways, or 0. */
export const tentBack = (s: number, side: number, rich: boolean) => (fitOn && (rich || fitTier.medium) && s === 60 && side > 0 ? 15 : 0);
/** True where race-day flags and clutter give way to a walkway. */
export const keepsClear = (s: number, side: number, e: number, rich: boolean) =>
  fitOn && (rich || fitTier.medium) && KEEP.some((k) => k[2] === side && s > k[0] && s < k[1] && e > k[3] && e < k[4]);
/** How much further back loose spectators stand to leave room for planted beds. */
export const fanBack = (s: number, rich: boolean) => (fitOn && (rich || fitTier.medium) && s < EDGE[1] ? SETBACK : 0);
export const SETBACK = fitVariant === 2 ? 0.7 : 0.5;
/** Set by the trackside kit, which knows the tier before the event dressing is laid. */
export const fitTier = { medium: false };

// The brown linkway baked into the Telok Ayer hero, beside the gable of No. 110.
const HX = -520, HZ = 100.5, HL = Math.hypot(8.2, 13.5), NX = 8.2 / HL, NZ = -13.5 / HL;
export const HERO = 'sw-telok-ayer-row';
/** Point in the frame of that gable: `s` along the wall, `d` out toward Cross Street. */
export const gablePoint = (s: number, d: number): [number, number] => [HX + NZ * s + NX * d, HZ - NX * s + NZ * d];
const inHeroWalk = (x: number, y: number, z: number) => {
  if (y < 4.05 || y > 7.8) return false;
  const dx = x - HX, dz = z - HZ, s = dx * NZ - dz * NX, d = dx * NX + dz * NZ;
  return s > 0.4 && s < 21.6 && d > 0.28 && d < 3.4;
};

type Cut = (x: number, y: number, z: number) => boolean;
/** Visual-only cut of one hero's triangles, read by the hero runtime. */
export const heroCut = {
  id: '', cut: null as Cut | null, version: 0, seen: 0,
  of(id: string) { return this.cut && id === this.id ? this.cut : null; },
  due() { if (this.seen === this.version) return false; this.seen = this.version; return true; },
  hold() { this.id = HERO; this.cut = inHeroWalk; this.version++; return () => { this.cut = null; this.version++; }; },
};
