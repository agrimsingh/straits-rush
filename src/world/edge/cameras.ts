// Camera poses for reviewing the edge, derived from a layout.
import type { Track } from '../../sim/track/track';
import type { Layout, Spot } from './layout';
import { flatSite, floorAt, type Site } from './site';

export interface Shot { name: string; time: number; cam: number[] }

const r1 = (v: number) => Math.round(v * 10) / 10;
/** Pose relative to a spot: `d` metres in front, `s` to the viewer's right, `h` up. */
export function pose(p: Spot, d: number, s: number, h: number, ts = 0, th = 1.2, fov = 55): number[] {
  const rx = p.fz, rz = -p.fx;
  return [p.x + p.fx * d + rx * s, p.y + h, p.z + p.fz * d + rz * s, p.x + rx * ts, p.y + th, p.z + rz * ts, fov].map(r1);
}

export function roamShots(L: Layout, site?: Site): Shot[] {
  const open = (p: Spot) => {
    if (!site) return true;
    for (let d = 2; d <= 24; d += 4) for (const s of [-12, 0, 8]) {
      const x = p.x + p.fx * d + p.fz * s, z = p.z + p.fz * d - p.fx * s;
      if (p.kind === 'water' ? site.water(x, z) === null : site.solid(x, p.y, z) || site.water(x, z) !== null || Math.abs(site.ground(x, z, p.y) - p.y) > 1) return false;
    }
    return true;
  };
  // Prefer a main road that meets the edge squarely.
  const approach = (p: Spot) => {
    if (!site) return true;
    const ax = p.ax ?? p.fx, az = p.az ?? p.fz, r = site.roadDir?.(p.x, p.y, p.z);
    if (r && (r.grade !== 'ground' || r.kind === 'service')) return false;
    return ax * p.fx + az * p.fz > 0.95 && Math.abs(site.ground(p.x, p.z, -100) - p.y) < 1 && (!site.roadDir || [8, 14, 20].every((d) => site.surface(p.x + ax * d, p.z + az * d) === 'road'));
  };
  const pick = (k: Spot['kind'], want: number) => L.spots.filter((s) => s.kind === k && !s.deck && (k !== 'closure' || approach(s)))
    .sort((a, b) => Math.abs(a.width - want) - Math.abs(b.width - want)).find(open);
  const out: Shot[] = [];
  const c = pick('closure', 18), h = pick('hoarding', 60), f = pick('fence', 60), w = pick('water', 240);
  const both = (name: string, cam: number[]) => out.push({ name, time: 14, cam }, { name: `${name}-night`, time: 21.5, cam });
  if (c) {
    const ax = c.ax ?? c.fx, az = c.az ?? c.fz;
    both('closure', [c.x + ax * 20, c.y + 1.8, c.z + az * 20, c.x, c.y + 1.3, c.z, 55].map(r1));
    out.push({ name: 'closure-close', time: 14, cam: pose(c, 7, -4, 1.6, 1, 1) });
  }
  if (h) both('hoarding', pose(h, 6, -10, 1.7, 4, 1.4));
  if (f) out.push({ name: 'fence', time: 14, cam: pose(f, 5, -10, 1.7, 6, 1.1) });
  if (w) both('water', pose(w, 14, -14, 3, 8, 0.8));
  // The narrowest deck closure seen along its deck, and obliquely from outside and above it.
  const decks = L.spots.filter((s) => s.deck).sort((a, b) => a.width - b.width);
  const d = decks.find((s) => s.width > 5) ?? decks[0];
  if (d) {
    const ax = d.ax ?? d.fx, az = d.az ?? d.fz;
    out.push({ name: 'deck', time: 14, cam: [d.x + ax * 16, d.y + 4, d.z + az * 16, d.x, d.y + 1, d.z, 60].map(r1) });
    for (const o of [12, -12, 18, -18]) {
      const x = d.x + ax * 14 - az * o, z = d.z + az * 14 + ax * o, g = floorAt(site ?? flatSite(d.y - 8), x, z, d.y + 20);
      if ((g && g.y > d.y - 2) || site?.solid(x, d.y, z)) continue;
      out.push({ name: 'deck-side', time: 14, cam: [x, d.y + 3.5, z, d.x, d.y + 0.8, d.z, 55].map(r1) });
      break;
    }
  }
  const wide = decks[decks.length - 1];
  if (wide && wide !== d) { const ax = wide.ax ?? wide.fx, az = wide.az ?? wide.fz; out.push({ name: 'deck-wide', time: 14, cam: [wide.x + ax * 28, wide.y + 7, wide.z + az * 28, wide.x, wide.y + 1, wide.z, 60].map(r1) }); }
  return out;
}

/** Chase-height views of the widest closures on a course. */
export function raceShots(L: Layout, t: Track, time: number, n = 2): Shot[] {
  return L.spots.filter((s) => s.kind === 'closure' && s.path === 0).slice(0, n).map((s, i) => {
    const a = t.pointAt(0, s.s! - 16, 0, 2.6);
    return { name: `closure-${i + 1}`, time, cam: [a.x, a.y, a.z, s.x, s.y + 1.3, s.z, 60].map(r1) };
  });
}
