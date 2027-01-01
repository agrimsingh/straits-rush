/** What a track's own data says about where informal onlookers belong. */
import type { TrackRuntime } from '../../../sim/trackTypes';
import { trackOf } from '../../../sim/track/adapter';

export interface RouteHint {
  /** Multiplier on the chance of a cluster; 0 keeps the side empty. */
  share: number;
  /** The track names this stretch as a place for spectators. */
  wanted: boolean;
  /** The track's style asks for no crowd here. */
  hushed: boolean;
  /** Parkland, where people watch in small scattered groups. */
  park?: boolean;
}

/** Places where a cheering crowd would be out of place or has no room. */
const QUIET = /temple|shrine|worship|church|mosque|cathedral|memorial|cemetery|hall|interior|indoor|tunnel|underpass|arcade|concourse|hidden|bare|nocrowd/i;
const PARK = /garden|grove|park|lawn/i;
const off = (l: unknown) => Array.isArray(l) && (l.includes('crowd') || l.includes('all'));
const sideOf = (v: unknown) => (v === 'left' || v === 1 ? 1 : v === 'right' || v === -1 ? -1 : 0);

export type RouteHints = (s: number, side: number) => RouteHint;

/** A branch route that onlookers may line. */
export interface Branch { id: string; index: number; length: number; share: number; main: (s: number) => number; box: [number, number, number, number] }

export function branchesOf(rt: TrackRuntime): Branch[] {
  const out: Branch[] = [];
  try {
    const t: any = trackOf(rt);
    for (const p of t?.data?.paths?.slice(1) ?? []) {
      const b = p.branch;
      // Hidden and airborne routes draw no crowd.
      if (!b || b.kind === 'secret' || (b.traversal !== 'road' && b.traversal !== 'water') || p.length < 50) continue;
      const box: Branch['box'] = [Infinity, Infinity, -Infinity, -Infinity];
      for (const q of p.samples) { box[0] = Math.min(box[0], q.pos.x); box[1] = Math.min(box[1], q.pos.z); box[2] = Math.max(box[2], q.pos.x); box[3] = Math.max(box[3], q.pos.z); }
      out.push({ id: p.id, index: p.index, length: p.length, share: b.kind === 'split' ? 0.9 : 0.6, main: (s) => t.toMain(p.index, s), box });
    }
  } catch { /* no branches known */ }
  return out;
}

export function routeHints(rt: TrackRuntime, authored = false, index = 0): RouteHints {
  const out: RouteHint = { share: 1, wanted: false, hushed: false };
  let t: any;
  try { t = trackOf(rt); } catch { t = undefined; }
  const p = t?.data?.paths?.[index];
  if (!p?.samples?.length) return () => out;
  const meta: any = t.data.meta?.dressing ?? {}, L = p.length as number;
  const loc = (l: any): number => {
    if (l === undefined) return 0;
    if (typeof l === 'number') return l;
    if (typeof l === 'string') return p.anchors?.[l] ?? (Number(l) || 0);
    if (Array.isArray(l)) { let b = Infinity, s = 0; for (const q of p.samples) { const d = (q.pos.x - l[0]) ** 2 + (q.pos.z - l[1]) ** 2; if (d < b) { b = d; s = q.s; } } return s; }
    return (l.frac !== undefined ? l.frac * L : 0) + (l.at !== undefined ? loc(l.at) : 0) + (l.plus ?? 0);
  };
  const spans: { a: number; b: number; side: number; k: number }[] = [];
  const add = (x: any, k: number) => { if (x && (x.path === '*' || x.path === p.id || (!index && (!x.path || x.path === 'main')))) spans.push({ a: loc(x.from), b: loc(x.to), side: sideOf(x.side), k }); };
  try {
    for (const x of meta.suppress ?? []) if (off(x.layers ?? ['all'])) add(x, 0);
    for (const x of meta.spans ?? []) if (off(x.suppress)) add(x, 0); else if (typeof x.density === 'number') add(x, x.density);
  } catch { /* unreadable spans */ }
  for (const w of t.data.wallRides ?? []) if (w.path === index) spans.push({ a: w.s0 - 15, b: w.s1 + 15, side: w.side, k: 0 });
  // Without a kit, the track's own spectator lines say where the crowd should gather.
  const want: { x: number; z: number }[] = [];
  if (authored) for (const l of t.data.spectators ?? []) if (l.path === index) for (let i = 0; i < l.points.length; i += 4) want.push(l.points[i]);
  const inside = (s: number, a: number, b: number) => (p.closed && (b > L || a < 0 || b < a) ? ((((s - a) % L) + L) % L) <= (b < a ? b + L - a : b - a) : s >= a && s <= b);
  const styles = new Map<string, number>();
  const styleShare = (name: string): number => {
    const had = styles.get(name);
    if (had !== undefined) return had;
    const h = meta.styles?.[name] ?? {};
    let k: number = typeof h.density === 'number' ? h.density : 1;
    if (QUIET.test(name)) k = 0;
    // Elsewhere a suppressed kit crowd mostly rules out built stands, so a few people may still watch from real ground.
    else if (off(h.suppress)) k *= 0.45;
    styles.set(name, k);
    return k;
  };
  return (s, side) => {
    const i = Math.max(0, Math.min(p.samples.length - 1, Math.round(s / p.spacing))), q = p.samples[i];
    let k = q.kind === 'interior' || q.kind === 'rail' || q.kind === 'gap' || q.kind === 'scripted' || (side > 0 ? q.rideL : q.rideR) ? 0 : styleShare(q.style ?? '');
    for (const x of spans) if ((!x.side || x.side === side) && inside(s, x.a, x.b)) k *= x.k;
    out.share = k; out.wanted = false; out.hushed = off(meta.styles?.[q.style ?? '']?.suppress); out.park = PARK.test(q.style ?? '');
    if (k > 0) for (const w of want) {
      const rx = w.x - q.pos.x, rz = w.z - q.pos.z;
      if (rx * rx + rz * rz < 1600 && (rx * q.left.x + rz * q.left.z) * side > 0) { out.wanted = true; out.hushed = false; out.share = Math.max(k, 1); break; }
    }
    return out;
  };
}
