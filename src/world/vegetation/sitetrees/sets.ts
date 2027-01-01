/** Every set of trees modelled for a single stretch. Pure. */
import * as one from './models';
import * as two from '../sitetrees2/models';
import * as hokien from '../hokien/models';
import * as parkb from '../park-b/models';

export interface SiteSet {
  dir: string; track: string; atlases: readonly string[]; forms: readonly string[];
  /** Index of the first model among all site models. */
  base: number;
  wanted(raw: URLSearchParams): boolean;
  /** Multipliers on the distances of the mesh levels. */
  detail?: readonly number[];
  /** Its crowns follow the layout that near leaf clusters replace. */
  sprays?: boolean;
}

export const SETS: SiteSet[] = [
  { dir: one.DIR, track: one.TRACK, atlases: one.ATLASES, forms: one.FORMS, base: 0, wanted: one.sitetreesWanted },
  { dir: two.DIR, track: two.TRACK, atlases: two.ATLASES, forms: two.FORMS, base: two.FIRST - one.FIRST, wanted: two.sitetrees2Wanted, detail: two.DETAIL },
  { dir: hokien.DIR, track: hokien.TRACK, atlases: hokien.ATLASES, forms: hokien.FORMS, base: hokien.FIRST - one.FIRST, wanted: hokien.hokienWanted, detail: hokien.DETAIL },
  { dir: parkb.DIR, track: parkb.TRACK, atlases: parkb.ATLASES, forms: parkb.FORMS, base: parkb.SLOT, wanted: parkb.parkbWanted, detail: parkb.DETAIL, sprays: true },
];

/** Sets a session loads. Behind the menu the race is still unknown. Debug sessions keep the models so they can compare. */
export const setsFor = (track: string | null | undefined, raw: URLSearchParams) => SETS.filter((s) => (!track || track === s.track) && (s.wanted(raw) || raw.has('vegdebug')));

/** Whether an instance draws a site model. */
export const isSited = (sp: number, variant: number, custom: number) => variant >= one.FIRST && sp === one.HOST_INDEX && !!custom;

/** Mesh level distances of site model `v`. */
export function siteRanges(v: number, ranges: number[]) {
  const k = SETS.find((s) => v >= s.base && v < s.base + s.forms.length)?.detail;
  return k ? ranges.map((d, i) => d * (k[i] ?? 1)) : ranges;
}
