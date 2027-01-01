// Pure verdict logic shared by the browser stage and unit tests.
import { median, pct, round } from './common.mjs';

/** Summarise RGBA pixels (width w). */
export function frameStats(px, w, h) {
  const n = w * h;
  let sum = 0, sq = 0, black = 0, white = 0, edges = 0, magenta = 0;
  const buckets = new Map();
  const lum = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2];
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    lum[i] = l; sum += l; sq += l * l;
    if (l < 4) black++; else if (l > 251) white++;
    if (r > 230 && b > 230 && g < 30) magenta++;
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    buckets.set(key, (buckets.get(key) ?? 0) + 1);
    if (i % w && Math.abs(l - lum[i - 1]) > 6) edges++;
    else if (i >= w && Math.abs(l - lum[i - w]) > 6) edges++;
  }
  const mean = sum / n;
  return { mean: round(mean), std: round(Math.sqrt(Math.max(0, sq / n - mean * mean)), 2), black: round(black / n, 3), white: round(white / n, 3), dominant: round(Math.max(...buckets.values()) / n, 3), edges: round(edges / n, 4), colors: buckets.size, magenta: round(magenta / n, 4) };
}

export function frameVerdict(s, { night = false, drawCalls } = {}) {
  const out = [];
  if (drawCalls === 0) out.push(['fail', 'no-draw-calls', 'frame made no draw calls']);
  if (s.black > 0.995) out.push(['fail', 'blank-frame', 'frame is black']);
  else if (s.white > 0.98) out.push(['fail', 'blank-frame', 'frame is white']);
  else if (s.std < 1.5 || s.dominant > 0.985 || s.colors <= 2) out.push(['fail', 'uniform-frame', `frame is nearly uniform (std ${s.std}, ${Math.round(s.dominant * 100)}% one colour)`]);
  else {
    if (!night && s.black > 0.6) out.push(['warn', 'dark-frame', `${Math.round(s.black * 100)}% of a daytime frame is black`]);
    if (s.white > 0.4) out.push(['warn', 'blown-frame', `${Math.round(s.white * 100)}% of the frame is clipped white`]);
  }
  if (s.magenta > 0.005) out.push(['warn', 'magenta', 'pure magenta pixels (missing material or NaN marker?)']);
  return out;
}

export function timingStats(ms, longMs = 100) {
  return { frames: ms.length, medianMs: round(median(ms)), p95Ms: round(pct(ms, 0.95)), maxMs: round(Math.max(0, ...ms)), long: ms.filter((m) => m > longMs).length, fps: round(ms.length ? 1000 / median(ms) : 0) };
}
export function timingVerdict(t, { software = false, tier } = {}) {
  if (t.frames < 5) return t.frames === 0 ? [['fail', 'no-frames', 'no animation frames ran']] : [];
  const heavy = tier === 'ultra', out = [];
  const desc = `median ${t.medianMs} ms, p95 ${t.p95Ms} ms, max ${t.maxMs} ms`;
  if (!software && !heavy && t.medianMs > 500) out.push(['fail', 'slow-frames', `under 2 fps: ${desc}`]);
  else if (t.medianMs > (heavy ? 100 : 40)) out.push(['warn', 'slow-frames', desc]);
  else if (t.maxMs > 1000 || (t.long >= 3 && t.long / t.frames > 0.1)) out.push(['warn', 'long-frames', `${t.long} long frames: ${desc}`]);
  return out;
}

/** Leak = every restart after warm-up grows the metric. samples[0] is the warmed-up baseline. */
const LEAK = { geometries: [2, 'fail'], textures: [1, 'fail'], programs: [2, 'warn'], objects: [2, 'fail'], listeners: [0, 'fail'], busListeners: [0, 'fail'], domNodes: [3, 'fail'], heapMB: [8, 'warn'] };
export function leakVerdict(samples) {
  const out = [];
  const n = samples.length - 1;
  if (n < 1) return out;
  for (const [k, [tol, sev]] of Object.entries(LEAK)) {
    const d = samples.slice(1).map((s, i) => (s[k] ?? 0) - (samples[i][k] ?? 0));
    const total = d.reduce((a, b) => a + b, 0);
    if (d.every((x) => x > tol)) out.push([total / n > tol * 3 || tol === 0 ? sev : 'warn', 'leak', `${k} grows on every restart (+${d.map((x) => round(x)).join(', +')})`]);
  }
  return out;
}

/**
 * The UI system that owns the menu, or null. `live` is the running game's system list, which also
 * covers modules the static scan couldn't read and the sim stage didn't resolve.
 */
export function menuSystem(modules, live = []) {
  const systems = modules.filter((m) => m.kind === 'system');
  const known = systems.find((m) => m.slot === 'ui' && !m.stub);
  if (known) return known;
  const s = live.find((x) => x.slot === 'ui' && !x.stub);
  if (!s) return null;
  const m = systems.find((x) => x.id === s.id) ?? systems.find((x) => !x.id && /^src\/ui\//.test(x.file ?? ''));
  return { id: s.id, slot: 'ui', file: m?.file };
}
