// Bake settings per landmark and the detail level each track uses.
import { select, TRACKS } from './select.mjs';

const HERO = {
  'marina-bay-sands': { tris: 40000, texels: 6e6, src: 0, geo: 1 },
  'supertrees': { tris: 40000, texels: 4e6, geo: 1, src: 0 },
  'flower-dome-cloud-forest': { tris: 16000, texels: 4e6 },
  'esplanade': { tris: 24000, texels: 3.0e6 },
  'singapore-flyer': { tris: 18000, texels: 1.6e6 },
  'artscience-museum': { tris: 16000, texels: 1.6e6 },
  'helix-bridge': { tris: 22000, texels: 1.4e6, nightGain: 0.6, nightSat: 1.4, nightCap: 1.4 },
  'fullerton': { tris: 24000, texels: 3.0e6, src: 1 },
  'merlion': { tris: 14000, texels: 1.0e6 },
  'lau-pa-sat': { tris: 60000, texels: 7e6, geo: 0, focus: 1, nightGain: 1.3, nightCap: 2.2 },
  'buddha-tooth-relic-temple': { tris: 55000, texels: 7e6, geo: 0, focus: 1, nightGain: 2.2, nightCap: 2.2, warm: 1 },
  'sri-mariamman-temple': { tris: 45000, texels: 6e6, geo: 0, focus: 1, nightGain: 1.1, nightSat: 1.4, nightCap: 1.2, daySat: 1.25, warm: 1 },
  'pinnacle-duxton': { tris: 10000, texels: 1.2e6 },
  'parkroyal-pickering': { tris: 24000, texels: 3.5e6, geo: 0 },
  'marina-one': { tris: 40000, texels: 7e6, geo: 0, focus: 1, dayGain: 1.3 },
  'marina-bay-financial-centre': { tris: 40000, texels: 7e6, geo: 0, focus: 1 },
  'uob-plaza': { tris: 24000, texels: 4e6, geo: 0, focus: 1 },
  'fullerton-bay-hotel': { tris: 16000, texels: 2.6e6, geo: 0 },
  'old-hill-street-police-station': { tris: 16000, texels: 2.6e6, geo: 0 },
};
const TUNE = {};

export function nearCfg(l) {
  const base = l.tier === 'major' ? { tris: 18000, texels: 2.6e6 } : { tris: 14000, texels: 2.2e6 };
  return { geo: 1, src: 0, ...base, ...HERO[l.id], ...TUNE[l.id] };
}
export function midCfg(l) {
  const n = nearCfg(l);
  return { ...n, focus: 0, geo: 1, src: 1, tris: Math.round(Math.min(n.tris, 24000) * 0.4), texels: Math.min(n.texels, 4e6) * 0.35, width: 1024 };
}
export function farCfg(l) {
  const n = nearCfg(l);
  const big = l.id === 'marina-bay-sands' || l.height > 150 || l.tier === 'hero';
  return { ...n, focus: 0, geo: 2, src: 1, tris: big ? 3000 : 1500, texels: big ? 0.3e6 : 0.14e6, width: 512 };
}
const CFG = { near: nearCfg, mid: midCfg, far: farCfg };
export const LEVELS = ['near', 'mid', 'far'];

const HOME = { 'supertrees': 'supertree-loop', 'flower-dome-cloud-forest': 'supertree-loop', 'lau-pa-sat': 'chinatown-sprint' };
/** Detail level for a landmark at `dist` metres from the track. */
export function levelFor(track, l, dist) {
  const k = l.tier === 'hero' ? 1.8 : l.tier === 'major' ? 1.4 : 1;
  if (HOME[l.id] && HOME[l.id] !== track) return dist < 400 ? 'mid' : 'far';
  if (dist <= Math.max(60, 90 * k)) return 'near';
  if (dist <= 260 * k) return 'mid';
  return 'far';
}

/** Viewpoints along the tracks that use this level: [x, y, z, weight]. */
function eyes(survey, sel, l, level) {
  const [cx, , cz] = l.bounds.center, pts = [];
  for (const t of TRACKS) {
    const e = sel[t].find((x) => x.id === l.id);
    if (!e || levelFor(t, l, e.dist) !== level) continue;
    const gap = Math.max(25, Math.min(150, 25 + e.dist * 0.4));
    for (const p of survey.tracks[t].paths) for (let i = 0; i < p.samples.length; i += 4) {
      const s = p.samples[i], d = Math.hypot(s[0] - cx, s[2] - cz);
      if (d > Math.max(700, e.dist + l.bounds.radius + 400)) continue;
      if (pts.some((q) => Math.hypot(q[0] - s[0], q[1] - s[1], q[2] - s[2]) < gap)) continue;
      pts.push([s[0], s[1] + 3, s[2], 1]);
    }
  }
  pts.sort((a, b) => Math.hypot(a[0] - cx, a[2] - cz) - Math.hypot(b[0] - cx, b[2] - cz));
  const max = level === 'near' ? 64 : 24;
  if (pts.length <= max) return pts;
  const head = pts.slice(0, max / 2), tail = pts.slice(max / 2), st = tail.length / (max / 2);
  return [...head, ...Array.from({ length: max / 2 }, (_, i) => tail[Math.floor(i * st)])];
}

export function jobs(survey) {
  const sel = select(survey), need = new Set();
  const byId = new Map(survey.landmarks.map((l) => [l.id, l]));
  for (const t of TRACKS) for (const e of sel[t]) need.add(e.id + '.' + levelFor(t, byId.get(e.id), e.dist));
  const out = [];
  for (const l of survey.landmarks) for (const level of LEVELS) {
    const name = l.id + '.' + level;
    if (!need.has(name)) continue;
    const cfg = { ...CFG[level](l), level, eyes: eyes(survey, sel, l, level), name };
    if (level === 'near') {
      const road = [];
      for (const t of TRACKS) { const e = sel[t].find((x) => x.id === l.id); if (!e || levelFor(t, l, e.dist) !== 'near') continue;
        for (const p of survey.tracks[t].paths) for (let i = 0; i < p.samples.length; i += 8) { const s = p.samples[i]; if (Math.hypot(s[0] - l.bounds.center[0], s[2] - l.bounds.center[2]) < l.bounds.radius + 150) road.push([s[0], s[1] + 3, s[2]]); } }
      if (road.length) cfg.road = road;
    }
    if (l.id === 'supertrees') cfg.clear = survey.tracks['supertree-loop'].paths.filter((p) => p.id === 'skyway').flatMap((p) => p.samples.map((s) => [s[0], s[1], s[2], Math.max(3.5, s[4] + 1)]));
    out.push({ id: l.id, level, cfg });
  }
  return out;
}

export const BUDGET = { tris: 300000, pages: 8 };

const ICON = new Set(['marina-bay-sands', 'supertrees', 'singapore-flyer', 'artscience-museum', 'esplanade', 'merlion', 'buddha-tooth-relic-temple', 'sri-mariamman-temple', 'lau-pa-sat', 'flower-dome-cloud-forest', 'fullerton']);
/** Relative claim on a track's texture budget. */
export function weightFor(_track, l, dist) {
  return (ICON.has(l.id) ? 1.6 : l.tier === 'standard' ? 1 : 1.2) * (1.3 / (1 + dist / 250)) * (dist < 30 ? 1.6 : 1);
}
