// Choices read from photographs of particular places. They correct older authored styles and pick
// surfaces from the street under the route. `auto.places: false` turns them off.
import type { TrackSample } from './contract';
import { Ctx, type PathInfo, type Style } from './ctx';
import type { DressingMeta, StyleHints, SurfaceStyle } from './types';

interface Walkway { to: SurfaceStyle; pts: number[] }
/** Pedestrian streets, their centrelines in world [x, z, ...] and the ground their photographs show. */
const WALKS: Walkway[] = [
  // Smith Street
  { to: 'alley', pts: [-1049.4, 38.1, -1013.4, 58.8, -966.7, 85.5, -919.4, 112.5, -896.4, 125.9, -883.4, 132.7] },
  // Pagoda Street
  { to: 'brick', pts: [-827.5, 33, -873.6, 6.2, -919.3, -19.9, -932.4, -27.4] },
];
const GUESSED = new Set<SurfaceStyle>(['paving', 'brick', 'stone', 'asphalt', 'worn']);

/** Routes whose own builders supply wall boards, debris fencing and overhead trusses. */
export const OWN_HARDWARE = new Set(['marina-night']);

/** Corrections to authored styles of shipped routes. Each applies only while the style holds its old value. */
export function placeMeta(track: string, meta: DressingMeta): DressingMeta {
  if (!meta.styles || meta.auto?.places === false || track !== 'supertree-loop') return meta;
  return { ...meta, styles: Object.fromEntries(Object.entries(meta.styles).map(([k, h]) => [k, placeHints(k, h)])) };
}

function placeHints(style: string, h: StyleHints): StyleHints {
  const o = { ...h };
  // Slim metal railings edge the paths of Gardens by the Bay.
  for (const k of ['barrier', 'barrierLeft', 'barrierRight'] as const) if (o[k] === 'timber') o[k] = 'railing';
  // Grey concrete through the Heritage Gardens.
  if (style === 'heritage' && o.theme === 'heritage' && o.surface === 'brick') { delete o.theme; o.surface = 'concrete'; o.shoulder = 'concrete'; }
  return o;
}

function walkDist(w: Walkway, q: TrackSample) {
  const p = w.pts, fx = -Math.sin(q.heading), fz = -Math.cos(q.heading);
  let best = Infinity;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const ex = p[i + 2]! - p[i]!, ez = p[i + 3]! - p[i + 1]!, L = Math.hypot(ex, ez);
    if (L < 0.5 || Math.abs((ex * fx + ez * fz) / L) < 0.8) continue;
    const t = Math.max(0, Math.min(1, ((q.pos.x - p[i]!) * ex + (q.pos.z - p[i + 1]!) * ez) / (L * L)));
    best = Math.min(best, Math.hypot(q.pos.x - p[i]! - ex * t, q.pos.z - p[i + 1]! - ez * t));
  }
  return best;
}

export function matchPlaces(ctx: Ctx, pi: PathInfo) {
  const site = ctx.opts.site;
  if (!site || !ctx.auto('places')) return;
  const S = pi.p.samples, n = S.length, src = pi.styles.slice();
  const twins = new Map<Style, Map<string, Style>>();
  const swap = (i: number, key: string, f: (s: Style) => Style) => {
    const st = pi.styles[i]!;
    let m = twins.get(st); if (!m) twins.set(st, (m = new Map()));
    let tw = m.get(key); if (!tw) m.set(key, (tw = f(st)));
    pi.styles[i] = tw;
  };

  const walks = WALKS.filter((w) => S.some((q, i) => i % 20 === 0 && Math.hypot(q.pos.x - w.pts[0]!, q.pos.z - w.pts[1]!) < 300));
  if (walks.length && ctx.theme.id !== 'night-circuit') {
    const raw = S.map((q, i): SurfaceStyle | null => {
      if (!q.solid || q.kind !== 'road' || !GUESSED.has(src[i]!.surface)) return null;
      let best = 9, s: SurfaceStyle | null = null;
      for (const w of walks) { const d = walkDist(w, q); if (d < best) { best = d; s = w.to; } }
      return s;
    });
    // Carry each match over the bend that leads into it.
    const lead = Math.ceil(40 / pi.p.spacing), want = raw.slice();
    for (let i = 0; i < n; i++) if (raw[i]) for (const dir of [-1, 1]) for (let k = 1; k <= lead; k++) {
      const j = i + dir * k;
      if (j < 0 || j >= n || raw[j] || !S[i]!.style || S[j]!.style !== S[i]!.style || src[j]!.surface !== src[i]!.surface) break;
      want[j] = raw[i]!;
    }
    want.forEach((s, i) => { if (s) swap(i, s, (st) => ({ ...st, surface: s })); });
  }
}
