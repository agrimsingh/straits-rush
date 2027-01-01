// Which collision edges the trackside kit covers with something visible.
// Reads only the parts of the kit's style rules that decide whether a barrier or water marker is drawn.
// Every kit theme draws barriers on solid ground and markers on water
import type { Loc, TrackKind } from '../../track/def';
import type { TrackData, TrackPath, TrackSample } from '../../track/types';

interface StyleHints { surface?: string; barrier?: string; barrierLeft?: string; barrierRight?: string; water?: string; suppress?: string[] }
interface SpanIn { path?: string; from: Loc; to: Loc; side?: 'left' | 'right' }
interface DressingMeta { styles?: Record<string, StyleHints>; spans?: (SpanIn & StyleHints)[]; suppress?: (SpanIn & { layers?: string[] })[] }

const ON = 'on', NONE = 'none';
const group = (names: string, h: StyleHints) => names.split(' ').map((n) => [n, h] as const);
const PRESETS: Record<string, StyleHints> = Object.fromEntries([
  ['hidden', { suppress: ['all'] }],
  ...group('bare quiet circuit pit straight festival night-street start-straight narrow', {}),
  ...group('scenic vista stadium flyover viaduct shophouse city-bridge causeway park', { barrier: ON }),
  ...group('city asphalt-night', { surface: ON }),
  ...group('event-deck plaza rooftop skyway boardwalk pontoon tunnel concourse plaza-deck landing-deck', { surface: ON, barrier: ON }),
  ...group('market-hall hall five-foot existing', { surface: ON, barrier: NONE }),
]);

function token(t: string): StyleHints | null {
  if (/^(night|fenced?|catch|quay|hedge|wall|hoarding|foam|tyres?|tires|glass|balustrade)$/.test(t)) return { barrier: ON };
  if (/^(nobarriers?|nowalls?|open)$/.test(t)) return { barrier: NONE };
  if (/^(nosurface|invisible)$/.test(t)) return { surface: NONE };
  if (/^(wood|wooden|plank|asphalt|worn|steel|markings|paving|brick|stone|resin)$/.test(t)) return { surface: ON };
  if (t === 'timber') return { surface: ON, barrier: ON };
  if (t === 'buoy' || t === 'lane') return { water: t };
  return null;
}

/** Same grammar as the kit's style parser: presets, named sets, `key:value` pairs and tokens. */
function styleHints(style: string, custom: Record<string, StyleHints> = {}): StyleHints {
  if (!style) return {};
  const named = (n: string) => custom[n] ?? (Object.hasOwn(PRESETS, n) ? PRESETS[n] : undefined);
  const s = style.toLowerCase().trim(), whole = custom[style] ?? named(s);
  if (whole) return { ...whole };
  const out: StyleHints & Record<string, unknown> = {};
  const merge = (h: StyleHints) => {
    const sup = [...(out.suppress ?? []), ...(h.suppress ?? [])];
    Object.assign(out, h);
    if (sup.length) out.suppress = sup;
  };
  for (const part of s.split(/[\s,;+|]+/).filter(Boolean)) {
    const n = named(part);
    if (n) { merge(n); continue; }
    const kv = /^(\w+)[:=]([\w-]+)$/.exec(part);
    if (kv) { out[kv[1] === 'barrierleft' ? 'barrierLeft' : kv[1] === 'barrierright' ? 'barrierRight' : kv[1]] = kv[2]; continue; }
    for (const t of part.split(/[-_.]/)) { const h = named(t) ?? token(t); if (h) merge(h); }
  }
  return out;
}

function defaultBarrier(kind: TrackKind): string {
  switch (kind) {
    case 'road': case 'deck': case 'bridge': case 'interior': return ON;
    case 'water': case 'glide': case 'gap': case 'rail': case 'scripted': return NONE;
    default: { const never: never = kind; return never; }
  }
}

export interface Dressing {
  /** Per path and sample: bit 1 left, bit 2 right side is covered. */
  sides: Uint8Array[];
}

function locOf(p: TrackPath, l: Loc | undefined): number {
  if (l === undefined) return 0;
  if (typeof l === 'number') return l;
  if (typeof l === 'string') return p.anchors?.[l] ?? (Number.isFinite(Number(l)) ? Number(l) : 0);
  if (Array.isArray(l)) {
    let best = Infinity, s = 0;
    for (const q of p.samples) { const d = (q.pos.x - l[0]) ** 2 + (q.pos.z - l[1]) ** 2; if (d < best) { best = d; s = q.s; } }
    return s;
  }
  return (l.frac !== undefined ? l.frac * p.length : 0) + (l.at !== undefined ? locOf(p, l.at) : 0) + (l.plus ?? 0);
}

function inSpan(p: TrackPath, s: number, a: number, b: number) {
  const L = p.length;
  if (b - a >= L) return true;
  if (p.closed && (b > L || a < 0 || b < a)) return ((((s - a) % L) + L) % L) <= (b < a ? b + L - a : b - a);
  return s >= a && s <= b;
}

const MARKERS = ['buoy', 'lane', 'lantern', 'none'];
const hides = (list: readonly string[], layer: string) => list.includes(layer) || list.includes('all');

export function dressingOf(d: TrackData): Dressing {
  const meta = (d.meta?.dressing ?? {}) as DressingMeta;
  const parsed = new Map<string, StyleHints>();
  const sides = d.paths.map((p) => {
    const mine = (id?: string) => id === '*' || (id ? id === p.id || (id === 'main' && p.index === 0) : p.index === 0);
    const spans = (meta.spans ?? []).filter((x) => mine(x.path)).map((x) => ({ ...x, a: locOf(p, x.from), b: locOf(p, x.to) }));
    const sups = (meta.suppress ?? []).filter((x) => mine(x.path)).map((x) => ({ ...x, a: locOf(p, x.from), b: locOf(p, x.to) }));
    const water = (d.water ?? []).filter((w) => w.path === p.index);
    const cache = new Map<string, number>();
    const out = new Uint8Array(p.samples.length);
    const resolve = (q: TrackSample, h: StyleHints, offL: string[], offR: string[], mk: string | undefined) => {
      const off = h.suppress ?? [], b = h.barrier ?? defaultBarrier(q.kind);
      const marked = q.kind === 'water' && !hides(off, 'markers') && (mk && MARKERS.includes(mk) ? mk : h.water) !== 'none';
      // A stretch that switches off both surface and barriers is built by the course's own set pieces.
      const authored = q.solid && q.kind !== 'water' && h.surface === 'none' && b === 'none';
      const side = (own: string | undefined, o: string[]) => marked || authored || (q.solid && (own ?? b) !== 'none' && !hides(off, 'barriers') && !hides(o, 'barriers'));
      return (side(h.barrierLeft, offL) ? 1 : 0) | (side(h.barrierRight, offR) ? 2 : 0);
    };
    p.samples.forEach((q, i) => {
      const key = q.style ?? '';
      let h = parsed.get(key);
      if (!h) parsed.set(key, (h = styleHints(key, meta.styles)));
      const act = spans.filter((x) => inSpan(p, q.s, x.a, x.b)), sup = sups.filter((x) => inSpan(p, q.s, x.a, x.b));
      const mk = q.kind === 'water' ? water.find((w) => q.s >= w.s0 && q.s <= w.s1)?.marker?.replace(/s$/, '') : undefined;
      const ck = `${q.kind}|${q.solid}|${key}|${mk}|${act.map((x) => spans.indexOf(x))}|${sup.map((x) => sups.indexOf(x))}`;
      let v = cache.get(ck);
      if (v === undefined) {
        const m: StyleHints = { ...h, suppress: [...(h.suppress ?? [])] }, offL: string[] = [], offR: string[] = [];
        for (const { side, suppress, ...rest } of act) {
          if (side) { if (rest.barrier) m[side === 'left' ? 'barrierLeft' : 'barrierRight'] = rest.barrier; (side === 'left' ? offL : offR).push(...(suppress ?? [])); }
          else { Object.assign(m, rest); m.suppress!.push(...(suppress ?? [])); }
        }
        for (const x of sup) (x.side ? (x.side === 'left' ? offL : offR) : m.suppress!).push(...(x.layers ?? ['all']));
        cache.set(ck, (v = resolve(q, m, offL, offR, mk)));
      }
      out[i] = v | (q.rideL ? 1 : 0) | (q.rideR ? 2 : 0);
    });
    return out;
  });
  return { sides };
}
