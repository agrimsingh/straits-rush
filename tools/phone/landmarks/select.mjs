// Chooses which landmarks each track draws and how much detail each gets.
import fs from 'node:fs';

export const TRACKS = ['marina-night', 'river-run', 'skyline-glide', 'supertree-loop', 'chinatown-sprint'];

/** Landmarks kept on a track even beyond the usual reach. */
const ALWAYS = {
  'chinatown-sprint': ['marina-bay-sands', 'pinnacle-duxton'],
  'river-run': ['marina-bay-sands', 'pinnacle-duxton', 'esplanade'],
  'supertree-loop': ['marina-bay-sands', 'singapore-flyer', 'artscience-museum', 'esplanade', 'helix-bridge'],
  'marina-night': ['guoco-tower'],
  'skyline-glide': ['pinnacle-duxton'],
};

export function trackPoints(track, step = 3) {
  const out = [];
  for (const p of track.paths) for (let i = 0; i < p.samples.length; i += step) out.push(p.samples[i]);
  return out;
}

export function distanceTo(l, pts) {
  const fp = l.footprint.flat();
  if (!fp.length) fp.push([l.bounds.center[0], l.bounds.center[2]]);
  let m = 1e9;
  for (const s of pts) {
    if (Math.hypot(l.bounds.center[0] - s[0], l.bounds.center[2] - s[2]) - l.bounds.radius * 1.5 > m) continue;
    for (const q of fp) { const d = Math.hypot(q[0] - s[0], q[1] - s[2]); if (d < m) m = d; }
  }
  return m;
}

/** Reach in metres within which a landmark of this height is worth drawing. */
export const reach = (l) => Math.min(1300, 280 + l.height * 4.5);

export function select(survey) {
  const out = {};
  for (const t of TRACKS) {
    const pts = trackPoints(survey.tracks[t]);
    out[t] = survey.landmarks
      .map((l) => ({ id: l.id, dist: Math.round(distanceTo(l, pts)), l }))
      .filter((e) => e.dist <= reach(e.l) || ALWAYS[t]?.includes(e.id))
      .sort((a, b) => a.dist - b.dist)
      .map(({ id, dist }) => ({ id, dist }));
  }
  return out;
}

if (process.argv[1]?.endsWith('select.mjs')) {
  const survey = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const sel = select(survey);
  const ids = survey.landmarks.map((l) => l.id).sort();
  const doc = {
    note: 'Desktop landmark ids (src/world/landmarks/<id>) drawn by phone landmarks. `ids` is every id drawn on at least one track. `tracks` is the exact set drawn in each race: keep those footprints clear and fill any other landmark footprint on that track. At runtime `phoneLandmarks.ids` and `phoneLandmarks.clear` hold the current race\'s set.',
    ids,
    omitted: [],
    tracks: Object.fromEntries(TRACKS.map((t) => [t, sel[t].map((e) => e.id).sort()])),
  };
  fs.writeFileSync(process.argv[3], JSON.stringify(doc, null, 1) + '\n');
  for (const t of TRACKS) console.log(t, sel[t].length, sel[t].map((e) => `${e.id}:${e.dist}`).join(' '));
}
