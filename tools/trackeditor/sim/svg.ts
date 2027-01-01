import type { XZ } from '../../../src/sim/track/def';
import { exportMinimap, minimapTransform, pathPolyline } from '../../../src/sim/track/minimap';
import type { TrackData } from '../../../src/sim/track/types';
import type { BatchReport } from './batch';

const MODE: Record<string, string> = { road: '#8a94a3', water: '#2f8fd8', glide: '#b48cf2', scripted: '#f2c14e', rail: '#e0e0e0' };
const LINES = ['#3ddc97', '#7fb3ff', '#ffb86b', '#f78fb3', '#c3e88d', '#ffffff'];

export function reportSvg(d: TrackData, r: BatchReport, size = 1400): string {
  const m = exportMinimap(d, { includeHidden: true });
  const T = minimapTransform(m, size, 70);
  const px = (p: XZ) => T(p[0], p[1]).map((v) => v.toFixed(1)).join(',');
  const scale = (size - 140) / Math.max(m.bounds.maxX - m.bounds.minX, m.bounds.maxZ - m.bounds.minZ);
  const main = d.paths[0];
  const w = Math.max(6, main.samples[0].halfWidth * 2 * scale);
  const o: string[] = [`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" font-family="sans-serif"><rect width="100%" height="100%" fill="#14171c"/>`];
  o.push(`<path d="M${pathPolyline(main, undefined, undefined, 1).map(px).join('L')}${main.closed ? 'Z' : ''}" fill="none" stroke="#343a44" stroke-width="${w}" stroke-linejoin="round"/>`);
  for (const l of m.lines) if (l.kind !== 'main' || l.mode !== 'road')
    o.push(`<path d="M${l.points.map(px).join('L')}" fill="none" stroke="${l.kind !== 'main' ? '#c9a227' : MODE[l.mode] ?? '#888'}" stroke-width="${Math.max(3, w * (l.kind === 'main' ? 0.8 : 0.5))}" ${l.mode === 'glide' || l.mode === 'scripted' ? 'stroke-dasharray="10 7"' : ''}/>`);
  const heat = (b: BatchReport['heatmap'][0]) => (b.respawn + b.fall + b.stuck) * 5 + b.wall;
  const max = Math.max(5, ...r.heatmap.map(heat));
  for (const b of r.heatmap) {
    const v = heat(b);
    if (!v) continue;
    const i0 = Math.floor(b.s0 / main.spacing), i1 = Math.min(main.closed ? main.samples.length : main.samples.length - 1, Math.ceil(b.s1 / main.spacing));
    o.push(`<path d="M${pathPolyline(main, i0, i1, 1).map(px).join('L')}" fill="none" stroke="rgb(255,${Math.round(180 - 160 * (v / max))},40)" stroke-opacity="${(0.35 + 0.65 * (v / max)).toFixed(2)}" stroke-width="${w * 1.4}"/>`);
  }
  d.lines.filter((l) => l.path === 0).forEach((l, i) => o.push(`<path d="M${l.points.filter((_, k) => k % 3 === 0).map((p) => px([p.x, p.z])).join('L')}" fill="none" stroke="${LINES[i % 6]}" stroke-width="0.8" stroke-opacity="0.6"/>`));
  const dot = (p: { x: number; z: number }, c: string, rad = 3) => { const [x, y] = T(p.x, p.z); o.push(`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${rad}" fill="${c}"/>`); };
  d.coins.forEach((c) => dot(c, '#e8c547', 1.5));
  d.itemRows.forEach((row) => row.boxes.forEach((b) => dot(b, '#ff5fa2', 2.5)));
  d.pads.forEach((p) => dot(p, '#ff8a00', 4));
  d.ramps.forEach((p) => dot(p.lip, '#ffffff', 4));
  d.respawns.forEach((p) => dot(p, '#3ddc97', 2));
  dot({ x: m.start[0], z: m.start[1] }, '#fff', 9);
  for (let s = 0; s < d.length; s += 250) { const p = main.samples[Math.round(s / main.spacing) % main.samples.length].pos; const [x, y] = T(p.x, p.z); o.push(`<text x="${x + 10}" y="${y - 8}" fill="#aab" font-size="14">${s}</text>`); }
  const txt = `${d.id}  ${Math.round(d.length)} m  laps ${r.completed}/${r.laps}  median ${r.lapTime?.median ?? '-'} s  respawns ${r.totals.respawns}  falls ${r.totals.falls}  stuck ${r.totals.stuck}  walls ${r.totals.walls}`;
  o.push(`<text x="24" y="36" fill="#eee" font-size="20">${txt.replace(/&/g, '&amp;').replace(/</g, '')}</text></svg>`);
  return o.join('\n');
}
