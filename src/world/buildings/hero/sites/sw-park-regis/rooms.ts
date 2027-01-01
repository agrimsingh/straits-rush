// Ground-floor glazing of Park Regis and 21 Merchant Road, drawn with the stretch's shared kit.
import type { HeroFrame, HeroMesh, HeroRoom, HeroSurface, HeroWindow } from '../../api';
import { curtainGlass, glazing, Kit, shopfront, shopGlass } from '../sw-havelock-2/kit';
import type { Glazing } from '../sw-havelock-2/kit';
import { at, M, OUT, tube } from './kit';
import type { K } from './kit';

export type Kind = 'chinese' | 'cafe' | 'bar' | 'lobby' | 'office' | 'function';
const ROOM: Record<Kind, HeroRoom> = { chinese: 'restaurant', cafe: 'cafe', bar: 'restaurant', lobby: 'lobby', office: 'office-open', function: 'meeting' };

export const kit = (k: K) => new Kit({ m: k.m, lod: k.lod, g: k.g });

/** Ground-floor glass for one kind of tenancy. */
export const front = (kind: Kind, o: Partial<Glazing> = {}): Glazing =>
  shopGlass(ROOM[kind], { tint: '#3c4a48', reflect: 0.2, grade: { gain: 0.8, chroma: 0.05, steady: 0.5 }, kelvin: kind === 'office' ? 4000 : 3000, see: 1.0, depth: 7, ...o });
/** Upper band of point-fixed glass over the tenancies. */
export const BAND = curtainGlass('#34484a', '#2c3436', 0.7, { chroma: 0.1, steady: 0.6, see: 0.5, reflect: 0.3, room: 'lobby', barW: 0.04 });

export function farRoom(kind: Kind, seed: number, share = 0.8): HeroWindow {
  return { room: ROOM[kind], tint: '#56645f', lit: 0.55, kelvin: kind === 'office' ? 4000 : 3000, depth: 7, reflect: 0.25, cell: [5, 5.6], litShare: share, bars: [3, 1], frameColor: '#2c3032', seed };
}

/** Recessed glazed front between world heights h0 and h1. */
export function frontage(k: K, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, kind: Kind, seed: number, transom = 2.8) {
  shopfront(kit(k), f, s0, h0 - k.g, s1, h1 - k.g, front(kind), seed, { d, rec: 0, pitch: 4.5, transom });
}

/** Glazed band between world heights h0 and h1. */
export function band(k: K, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, seed: number, G: Glazing = BAND, rows = 1) {
  glazing(kit(k), f, s0, h0 - k.g, s1, h1 - k.g, d, G, seed, 4.5, 3, rows);
}

/** Slim mullions and an optional pair of doors over a glazed front. */
export function glaze(m: HeroMesh, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, d: number, door?: number, tr = 3.0, frame: HeroSurface = M.black, pw = 2.2) {
  m.use(frame);
  const n = Math.max(1, Math.round((s1 - s0) / pw)), w = (s1 - s0) / n, t = Math.min(h0 + tr, h1);
  for (let i = 0; i <= n; i++) { const s = s0 + i * w; if (door === undefined || Math.abs(s - door) > 1.3) m.box(f, s - 0.03, h0, d, s + 0.03, h1, d + 0.05, OUT); }
  m.box(f, s0, h1 - 0.1, d, s1, h1, d + 0.06, 1 | 32);
  if (door === undefined) return;
  for (const o of [-1.15, 0, 1.15]) m.box(f, door + o - 0.04, h0, d, door + o + 0.04, t, d + 0.07, OUT);
  m.box(f, door - 1.15, t - 0.08, d, door + 1.15, t, d + 0.07, 49);
  m.use(M.steel);
  for (const o of [-0.15, 0.15]) tube(m, at(f, door + o, h0 + 0.7, d + 0.14), at(f, door + o, h0 + 1.9, d + 0.14), 0.022, 6);
}
