import { Frame } from '../walk';
import { bayfrontSite } from './bayfront-site';
import { chinatownSite } from './chinatown/site';
import { dhobyGhautSite } from './dhoby-ghaut/site';
import { rafflesPlaceSite } from './raffles-place/site';
import type { Part, Site } from './site';

export const SITES: Site[] = [bayfrontSite, rafflesPlaceSite, chinatownSite, dhobyGhautSite].filter((s) => s.parts.length);
export const siteOf = (id: string) => SITES.find((s) => s.id === id);
/** Every part of a site shares the datum of its main part. */
export function partFrame(p: Part, ground: (x: number, z: number) => number) {
  const m = siteOf(p.station)?.parts[0] ?? p;
  return new Frame(p.x, ground(m.x, m.z), p.z, p.h);
}
export function nearestSite(x: number, z: number) {
  let site = SITES[0], d = Infinity;
  for (const s of SITES) for (const p of s.parts) { const q = Math.hypot(x - p.x, z - p.z); if (q < d) { d = q; site = s; } }
  return { site, d };
}
