// Forks inside a glide: alternative routes through one corridor.
import type { GlideForkDef } from './def';
import { clamp, hermite, lerp, smoothstep } from './math';
import type { Glide, GlideFork, GlideRoute, Vec3 } from './types';

interface Key { s: number; o: number; y: number }
interface Shape { halfWidth: number; above: number; below: number; depth: number }

/** Monotone cubic tangents, flat at both ends. */
function tangents(S: number[], V: number[]): number[] {
  const n = S.length, m = new Array<number>(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    const a = (V[i] - V[i - 1]) / (S[i] - S[i - 1]), b = (V[i + 1] - V[i]) / (S[i + 1] - S[i]);
    if (a * b > 0) m[i] = (2 * a * b) / (a + b);
  }
  return m;
}
function curve(S: number[], V: number[]) {
  const m = tangents(S, V);
  return (s: number) => {
    let i = 0;
    while (i < S.length - 2 && s > S[i + 1]) i++;
    const h = S[i + 1] - S[i];
    return hermite(V[i], V[i + 1], m[i] * h, m[i + 1] * h, clamp((s - S[i]) / h, 0, 1));
  };
}

export function buildFork(d: GlideForkDef, id: string, g0: number, g1: number, G: Shape, point: (s: number, off: number, dy: number) => Vec3, warn: (code: string, msg: string, s: number) => void): GlideFork | undefined {
  const defs = (d.routes ?? []).filter((r) => r.line?.length);
  if (defs.length < 2) { warn('glide-fork', `${id}: a fork needs at least two routes with waypoints`, g0); return; }
  const all = defs.flatMap((r) => r.line.map((k) => k.along)), len = g1 - g0;
  const s0 = g0 + clamp(d.from ?? Math.min(...all) - 60, 0, len), s1 = g0 + clamp(d.to ?? Math.max(...all) + 60, 0, len);
  if (s1 - s0 < 40) { warn('glide-fork', `${id}: the fork is only ${Math.round(s1 - s0)} m long`, s0); return; }
  const n = Math.max(2, Math.ceil((s1 - s0) / 5)), spacing = (s1 - s0) / n;
  const lim = G.halfWidth * 0.8, up = G.above * 0.6, down = Math.max(0, Math.min(G.below * 0.5, G.depth - 4));
  const total = defs.reduce((a, r) => a + Math.max(0, r.share ?? 1), 0);
  const routes = defs.map((r): GlideRoute => {
    const keys: Key[] = [{ s: s0, o: d.fromOffset ?? 0, y: 0 }];
    for (const k of [...r.line].sort((a, b) => a.along - b.along)) {
      const s = g0 + k.along;
      if (s > keys[keys.length - 1].s + 1 && s < s1 - 1) keys.push({ s, o: k.offset, y: k.dy ?? 0 });
    }
    keys.push({ s: s1, o: d.toOffset ?? 0, y: 0 });
    for (const k of keys) {
      if (Math.abs(k.o) > lim + 0.01) { warn('glide-fork', `${id}/${r.id}: offset ${k.o} is too close to the corridor edge; kept within ±${lim.toFixed(1)}`, k.s); k.o = clamp(k.o, -lim, lim); }
      if (k.y > up + 0.01 || k.y < -down - 0.01) { warn('glide-fork', `${id}/${r.id}: dy ${k.y} is outside -${down.toFixed(1)}..${up.toFixed(1)}; clamped`, k.s); k.y = clamp(k.y, -down, up); }
    }
    const S = keys.map((k) => k.s), fo = curve(S, keys.map((k) => k.o)), fy = curve(S, keys.map((k) => k.y));
    const offsets: number[] = [], dys: number[] = [], points: Vec3[] = [];
    let length = 0, steep = 0;
    for (let i = 0; i <= n; i++) {
      const s = s0 + i * spacing, o = fo(s), y = fy(s), p = point(s, o, y);
      if (i) { const q = points[i - 1]; length += Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z); steep = Math.max(steep, Math.abs(o - offsets[i - 1]) / spacing); }
      offsets.push(o); dys.push(y); points.push(p);
    }
    if (steep > 0.6) warn('glide-fork', `${id}/${r.id} turns too sharply to follow (${Math.round((Math.atan(steep) * 180) / Math.PI)}° off the centre line)`, s0);
    if (r.speed !== undefined && !(r.speed >= 0.8 && r.speed <= 1.25)) warn('glide-fork', `${id}/${r.id}: speed ${r.speed} clamped to 0.8..1.25`, s0);
    return { id: r.id, name: r.name ?? r.id, color: r.color ?? '', halfWidth: Math.max(3, r.halfWidth ?? 10), share: total > 0 ? Math.max(0, r.share ?? 1) / total : 0, speed: clamp(r.speed ?? 1, 0.8, 1.25), length, offsets, dys, points };
  });
  const fork: GlideFork = { s0, s1, commit: clamp(d.commit !== undefined ? g0 + d.commit : lerp(s0, s1, 1 / 3), s0, s1 - 10), divided: d.divided ?? true, assist: clamp(d.assist ?? 0, 0, 1), aiFree: clamp(d.aiFree ?? 0, 0, 1), spacing, routes };
  const at = routes.map((r) => glideRouteAt(fork, r, fork.commit).offset).sort((a, b) => a - b);
  if (at.some((o, i) => i && o - at[i - 1] < 6)) warn('glide-fork', `${id}: routes are under 6 m apart where karts commit; move commit later`, fork.commit);
  return fork;
}

/** Lateral offset and relative height of a route at path distance s. */
export function glideRouteAt(f: GlideFork, r: GlideRoute, s: number, out = { offset: 0, dy: 0 }) {
  const u = clamp((s - f.s0) / f.spacing, 0, r.offsets.length - 1), i = Math.min(r.offsets.length - 2, Math.floor(u)), t = u - i;
  out.offset = lerp(r.offsets[i], r.offsets[i + 1], t);
  out.dy = lerp(r.dys[i], r.dys[i + 1], t);
  return out;
}

const tmp = { offset: 0, dy: 0 };
/** Index of the route nearest a lateral offset. */
export function nearestGlideRoute(f: GlideFork, s: number, offset: number): number {
  let best = 0, bd = Infinity;
  f.routes.forEach((r, i) => { const d = Math.abs(glideRouteAt(f, r, s, tmp).offset - offset); if (d < bd) { bd = d; best = i; } });
  return best;
}

/** 0 at the ends of the fork, 1 in its middle. */
export const forkWeight = (f: GlideFork, s: number) => { const e = Math.min(50, (f.s1 - f.s0) / 4); return smoothstep(Math.min(s - f.s0, f.s1 - s) / e); };

/** Lateral range [right, left] a kart committed to route i may use. */
export function laneBounds(g: Glide, i: number, s: number): [number, number] {
  const f = g.fork!, c = glideRouteAt(f, f.routes[i], s, tmp).offset;
  let lo = -g.halfWidth, hi = g.halfWidth;
  f.routes.forEach((r, j) => {
    if (j === i) return;
    const o = glideRouteAt(f, r, s, tmp).offset, gap = Math.abs(o - c);
    if (gap < 4) return;
    // The divider fades in as the routes part.
    const mid = (o + c) / 2, w = smoothstep((gap - 4) / 8);
    if (o > c) hi = Math.min(hi, lerp(g.halfWidth, mid, w)); else lo = Math.max(lo, lerp(-g.halfWidth, mid, w));
  });
  return [lo, hi];
}
