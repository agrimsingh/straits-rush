/** Derives a course's mood and ambience from its track data, for tracks nobody has scored or dressed by hand. */
import { Rng } from '../../core/rng';
import type { AmbienceBed, AmbienceEmitter, AmbienceMap, AmbienceZone } from '../ambience/types';
import { resolveMusic, trackAlias, type FullBank } from '../mix/commands';

type Any = any;
export type Mood = 'night' | 'garden' | 'river' | 'heritage' | 'skyline';

/** Optional authoring hints: `TrackDef.params.audio` or spec `meta.audio`. */
export interface TrackAudioTags {
  mood?: Mood | string;
  /** Music id to borrow. `TrackDef.music` works too. */
  music?: string;
  /** Default acoustic zone. */
  zone?: AmbienceZone;
  /** Force generated ambience on or off. */
  generate?: boolean;
  district?: string;
}

/** Compact course summary carried in the scene, so recordings replay it. */
export interface Course {
  mood: Mood;
  hour: number;
  /** Share of the lap on or beside water, 0..1. */
  water: number;
  music?: string;
  zone?: AmbienceZone;
  gen?: boolean;
  /** [x, y, z, halfWidth, kind] every ~20 m; kind indexes KINDS. */
  pts: [number, number, number, number, number][];
  /** Authored spectator spots. */
  stands?: [number, number, number][];
  /** Authored zones: [x, y, z, radius, zone]. */
  zones?: [number, number, number, number, AmbienceZone][];
  loop?: boolean;
}

const KINDS = ['road', 'water', 'shore', 'bridge', 'tunnel', 'underpass', 'hall', 'hawker', 'station', 'fivefoot', 'sky', 'park'] as const;
type Kind = (typeof KINDS)[number];
const ZONES: readonly string[] = ['open', 'street', 'tunnel', 'underpass', 'station', 'hawker', 'hall', 'fivefoot', 'water', 'sky'];
const r = Math.round;

const WORDS: [Mood, RegExp][] = [
  ['river', /river|quay|canal|kallang|bumboat|jetty|harbour|harbor|keppel|waterfront|creek|boat/],
  ['garden', /garden|park|supertree|canopy|forest|botanic|jungle|grove|nature|reservoir|macritchie|sentosa|beach|coast/],
  ['heritage', /chinatown|heritage|shophouse|five.?foot|kampong|kampung|glam|little.?india|serangoon|joo.?chiat|katong|tiong|hawker|market|temple|ann.?siang|telok|bugis|old.?town/],
  ['skyline', /skyline|rooftop|roof|tower|skyway|sky|cbd|downtown|raffles|shenton|glide|high.?rise/],
  ['night', /night|floodlit|marina|bay|esplanade|promenade|civic|city.?hall|grand.?prix/],
];
const THEMES: Record<string, Mood> = { 'night-circuit': 'night', night: 'night', garden: 'garden', river: 'river', heritage: 'heritage', skyline: 'skyline' };

/** Rough districts of the central city in world metres. */
function districtAt(x: number, z: number): Mood | undefined {
  if (x > 950 && x < 2000 && z > -250 && z < 900) return 'garden';
  if (x > -1000 && x < -450 && z > -1600 && z < -1000) return 'garden';
  if (x > -1600 && x < -150 && z > -950 && z < -480) return 'river';
  if (x > -1500 && x < -450 && z >= -480 && z < 800) return 'heritage';
  if (x >= -450 && x < 150 && z > -400 && z < 800) return 'skyline';
  if (x >= -200 && x < 1300 && z > -1300 && z < 1000) return 'night';
  return undefined;
}

function kindOf(text: string): Kind | undefined {
  const t = text.toLowerCase();
  if (/tunnel|undergr/.test(t)) return 'tunnel';
  if (/underpass|under.?bridge|underbridge|subway/.test(t)) return 'underpass';
  if (/station|concourse|mrt/.test(t)) return 'station';
  if (/market|hawker|food.?court/.test(t)) return 'hawker';
  if (/five.?foot|arcade|covered|shelter/.test(t)) return 'fivefoot';
  if (/\bhall\b|atrium|mall|interior|indoor/.test(t)) return 'hall';
  if (/rooftop|skyway/.test(t)) return 'sky';
  if (/\bpark\b|garden/.test(t)) return 'park';
  if (/quay|boardwalk|pontoon|promenade|shore|waterfront/.test(t)) return 'shore';
  return undefined;
}

export interface CourseEnv { isWater?(x: number, z: number): boolean; district?(x: number, z: number): string | null | undefined }

/** Summarise a TrackDef. `compiled` is the optional track engine (`runtime.track`). */
export function courseOf(def: Any, compiled?: Any, env: CourseEnv = {}): Course | undefined {
  if (!def || def.layout === 'open' || !(def.main?.points?.length > 2)) return undefined;
  const data = compiled?.data, spec = def.params?.spec ?? {}, meta = data?.meta ?? spec.meta ?? {};
  const tags: TrackAudioTags = { ...(meta.audio ?? {}), ...(def.params?.audio ?? {}) };
  const loop = def.layout === 'circuit';

  // Raw samples along the main route.
  type S = { x: number; y: number; z: number; w: number; s: number; k: Kind };
  const raw: S[] = [];
  const path = data?.paths?.[0];
  if (path?.samples?.length) {
    const secs = (data.sections ?? []).filter((q: Any) => q.path === 0).map((q: Any) => ({ a: q.s0, b: q.s1, k: kindOf(`${q.tag ?? ''}`) ?? (q.s1 - q.s0 < 250 && /tunnel|underpass|market hall|hawker cent/i.test(q.name ?? '') ? kindOf(q.name) : undefined) }));
    for (const q of path.samples) {
      const st = kindOf(String(q.style ?? '')), sec = secs.find((o: Any) => q.s >= o.a && q.s < o.b)?.k as Kind | undefined;
      let k: Kind = q.kind === 'water' || q.surface === 'water' ? 'water' : q.kind === 'bridge' ? 'bridge' : q.kind === 'glide' ? 'sky' : q.kind === 'interior' ? 'hall' : 'road';
      if (k === 'water') { if (st === 'tunnel' || sec === 'tunnel') k = 'tunnel'; else if (st === 'underpass' || sec === 'underpass') k = 'underpass'; }
      else k = st ?? (k === 'hall' || k === 'road' ? sec ?? k : k);
      raw.push({ x: q.pos.x, y: q.pos.y, z: q.pos.z, w: q.halfWidth, s: q.s, k });
    }
  } else {
    let s = 0;
    const P = def.main.points;
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[i + 1] ?? (loop ? P[0] : a);
      const t = (a.tags ?? []).join(' ');
      const k: Kind = a.surface === 'water' || /\bwater\b/.test(t) ? 'water' : kindOf(t) ?? (/bridge/.test(t) ? 'bridge' : /glide/.test(t) ? 'sky' : 'road');
      const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.min(50, Math.ceil(d / 10)));
      for (let j = 0; j < n; j++) {
        const u = j / n;
        let kk = k;
        for (const w of def.water ?? []) if (w.shape?.sStart !== undefined && (!w.shape.route || w.shape.route === def.main.id) && s + d * u >= w.shape.sStart && s + d * u < w.shape.sEnd) kk = 'water';
        for (const g of def.glideZones ?? []) if (g.shape?.sStart !== undefined && s + d * u >= g.shape.sStart && s + d * u < g.shape.sEnd) kk = 'sky';
        raw.push({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: a.z + (b.z - a.z) * u, w: (a.width ?? 16) / 2, s: s + d * u, k: kk });
      }
      s += d;
    }
  }
  const len = raw[raw.length - 1].s || 1, step = Math.max(20, len / 160);
  const pts: S[] = [];
  let next = 0;
  for (const q of raw) if (q.s >= next || (pts.length && q.k !== pts[pts.length - 1].k && q.s - pts[pts.length - 1].s > 6)) { pts.push({ ...q }); next = q.s + step; }

  const city = !!def.inCity;
  let wet = 0, high = 0, cx = 0, cz = 0;
  const base = spec.baseY ?? 4;
  pts.forEach((q, i) => {
    cx += q.x / pts.length; cz += q.z / pts.length;
    if (city && q.y - base > 45 && q.k === 'road') q.k = 'sky';
    if (city && env.isWater && (q.k === 'road' || q.k === 'bridge')) {
      const o = pts[i + 1] ?? pts[i - 1] ?? q, dx = o.x - q.x, dz = o.z - q.z, l = Math.hypot(dx, dz) || 1, off = q.w + 30;
      try { if (env.isWater(q.x, q.z) || env.isWater(q.x - (dz / l) * off, q.z + (dx / l) * off) || env.isWater(q.x + (dz / l) * off, q.z - (dx / l) * off)) q.k = 'shore'; } catch { /* optional */ }
    }
    if (q.k === 'water') wet += 1; else if (q.k === 'shore') wet += 0.5; else if (q.k === 'bridge') wet += 0.4;
    if (q.k === 'sky') high += 1;
  });
  const water = wet / pts.length, hour = def.env?.timeOfDay ?? 16.5;

  let district = tags.district ?? '';
  if (!district && city && env.district) try { district = env.district(pts[0].x, pts[0].z) ?? ''; } catch { /* optional */ }
  const mood = pickMood(tags.mood ?? meta.dressing?.theme ?? spec.dressing?.theme, `${def.id} ${def.name ?? ''} ${def.params?.area ?? ''} ${district}`, `${def.description ?? ''} ${def.params?.tagline ?? ''}`, hour, water, high / pts.length, city ? districtAt(cx, cz) : undefined);

  const c: Course = { mood, hour, water: Math.round(water * 100) / 100, loop, pts: pts.map((q) => [r(q.x), r(q.y), r(q.z), r(q.w), KINDS.indexOf(q.k)]) };
  const music = tags.music ?? def.music;
  if (typeof music === 'string' && music) c.music = music;
  if (tags.zone && ZONES.includes(tags.zone)) c.zone = tags.zone;
  if (typeof tags.generate === 'boolean') c.gen = tags.generate;

  const stands: [number, number, number][] = [];
  for (const sp of data?.spectators ?? []) {
    const p = sp.points?.[sp.points.length >> 1];
    if (p && stands.length < 12 && !stands.some((o) => Math.hypot(o[0] - p.x, o[2] - p.z) < 150)) stands.push([r(p.x), r(p.y), r(p.z)]);
  }
  if (stands.length) c.stands = stands;
  const zones: NonNullable<Course['zones']> = [];
  for (const m of data?.markers ?? []) {
    const z = m.data?.audioZone ?? (m.kind === 'audio' ? m.data?.zone : undefined) ?? (/bridge/i.test(`${m.id} ${m.label}`) && nearWater(pts, m.pos) ? 'underpass' : undefined);
    if (ZONES.includes(z)) zones.push([r(m.pos.x), r(m.pos.y), r(m.pos.z), r(Math.max(12, m.radius || 20)), z]);
  }
  for (const b of meta.river?.bridges ?? []) if (Array.isArray(b.c) && !zones.some((z) => Math.hypot(z[0] - b.c[0], z[2] - b.c[1]) < 40)) zones.push([r(b.c[0]), r(spec.waterY ?? 1), r(b.c[1]), 20, 'underpass']);
  if (zones.length) c.zones = zones.slice(0, 16);
  return c;
}
const nearWater = (pts: { x: number; z: number; k: Kind }[], p: Any) => pts.some((q) => q.k === 'water' && Math.hypot(q.x - p.x, q.z - p.z) < 40);

export function pickMood(given: unknown, name: string, desc: string, hour: number, water: number, high: number, place?: Mood): Mood {
  if (typeof given === 'string' && THEMES[given]) return THEMES[given];
  const sc: Record<Mood, number> = { night: 0, garden: 0, river: 0, heritage: 0, skyline: 0 };
  const n = name.toLowerCase(), d = desc.toLowerCase();
  for (const [m, re] of WORDS) { if (re.test(n)) sc[m] += 3; if (re.test(d)) sc[m] += 1; }
  if (place) sc[place] += 2;
  if (hour >= 19.5 || hour < 6) { sc.night += 2.5; sc.garden -= 1; } else if (hour < 18) { sc.night -= 1.5; sc.garden += 0.5; sc.river += 0.5; }
  sc.river += water * 6;
  sc.skyline += high * 8;
  let best: Mood = 'night', top = -Infinity;
  for (const m of Object.keys(sc) as Mood[]) if (sc[m] > top) { top = sc[m]; best = m; }
  return best;
}

const MOOD_MUSIC: Record<Mood, string[]> = {
  night: ['marina-night', 'skyline-glide'], garden: ['supertree-loop', 'river-run'], river: ['river-run', 'supertree-loop'],
  heritage: ['chinatown-sprint', 'river-run'], skyline: ['skyline-glide', 'marina-night'],
};

/** Own music, an authored borrow, music tagged with the same mood, then the closest built-in theme. */
export function courseMusic(b: FullBank, track: string, c?: Course): string | null {
  const has = (k?: string) => !!k && !!b.music[k]?.main;
  if (has(track) || has(trackAlias(track)) || !c) return resolveMusic(b, track);
  if (has(c.music)) return c.music!;
  if (c.music && has(trackAlias(c.music))) return trackAlias(c.music);
  const tagged = Object.keys(b.music).sort().filter((k) => has(k) && b.music[k].mood === c.mood);
  if (tagged.length) return tagged[new Rng(track).int(0, tagged.length)];
  return MOOD_MUSIC[c.mood]?.find(has) ?? resolveMusic(b, track);
}

const ZONE_CUE: Partial<Record<Kind, [AmbienceZone, string]>> = {
  tunnel: ['tunnel', 'amb.city.tunnel'], underpass: ['underpass', 'amb.city.underpass'], hall: ['hall', 'amb.city.hall'], hawker: ['hawker', 'amb.hawker.chatter'],
  station: ['station', 'amb.mrt.platform'], fivefoot: ['fivefoot', 'amb.crowd.murmur'], sky: ['sky', 'amb.city.sky'],
};

/** Whether the hand-made map covers this course. */
export function covered(map: AmbienceMap, track: string, c: Course): boolean {
  const keys = [track, trackAlias(track)];
  const own = (map.emitters ?? []).filter((e) => e.tracks?.length === 1 && keys.includes(trackAlias(e.tracks[0])));
  if (!own.length) return false;
  const hit = own.filter((e) => c.pts.some((p) => Math.hypot(p[0] - e.x, p[2] - e.z) < e.radius + e.fade)).length;
  return hit >= own.length * 0.5;
}

/** The map to use for a course: unchanged when dressed by hand, otherwise with generated placement. */
export function courseMap(map: AmbienceMap | undefined, track: string, c: Course | undefined): AmbienceMap | undefined {
  if (!map || !c?.pts?.length || c.gen === false || (c.gen !== true && covered(map, track, c))) return map;
  const rng = new Rng(`${track}:course`), P = c.pts, n = P.length;
  const K = (i: number) => KINDS[P[i][4]] ?? 'road';
  const d2 = (a: ArrayLike<any>, b: ArrayLike<any>) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  const out: AmbienceEmitter[] = [];
  const add = (cue: string, p: number[], radius: number, fade: number, o: Partial<AmbienceEmitter> = {}) =>
    out.push({ id: `gen:${out.length}`, cue, x: r(p[0]), y: r(p[1]) + 1, z: r(p[2]), radius, fade, tracks: [track], ...o });
  const shot = { onEnter: true, every: [20, 20] as [number, number] };
  const side = (i: number, off: number) => {
    const a = P[i], b = i + 1 >= n ? P[Math.max(0, i - 1)] : P[i + 1];
    const sg = i + 1 >= n ? -1 : 1, dx = (b[0] - a[0]) * sg, dz = (b[2] - a[2]) * sg, l = Math.hypot(dx, dz) || 1, o = Math.sign(off) * (a[3] + Math.abs(off));
    return [a[0] - (dz / l) * o, a[1], a[2] + (dx / l) * o];
  };
  const ground = (i: number) => K(i) === 'road' || K(i) === 'park' || K(i) === 'shore';
  const nearestGround = (i: number) => { for (let j = 0; j < n; j++) { const q = (i + j) % n; if (ground(q)) return q; } return i; };
  let len = 0;
  for (let i = 1; i < n; i++) len += d2(P[i - 1], P[i]);

  // Spectator stands: the start, authored spots, then spread around the lap.
  const want = Math.max(2, Math.min(6, r(len / 700)));
  const stands: number[][] = [side(nearestGround(Math.min(1, n - 1)), 12)];
  for (const s of c.stands ?? []) if (stands.length < want && !stands.some((o) => d2(o, s) < 300)) stands.push(s);
  if (!c.loop) stands.push(side(n - 1, -12));
  for (let j = 1; stands.length < want && j < want * 2; j++) {
    const s = side(nearestGround(Math.floor(((j * 0.618) % 1) * n)), j % 2 ? -12 : 12);
    if (!stands.some((o) => d2(o, s) < 250)) stands.push(s);
  }
  for (const s of stands) {
    add('amb.crowd.spectators', s, 40, 100, { gain: -2, rainDuck: 0.4 });
    add('amb.crowd.cheer', s, 50, 70, { ...shot, rainDuck: 0.4 });
  }

  // Runs of water and covered stretches.
  const wetCue = c.mood === 'river' || c.mood === 'garden' || c.mood === 'heritage' ? 'amb.water.river' : 'amb.water.bay';
  const last = new Map<string, number[]>();
  const spaced = (key: string, p: number[], gap: number) => { const l = last.get(key); if (l && d2(l, p) < gap) return false; last.set(key, p); return true; };
  for (const z of c.zones ?? []) add(ZONE_CUE[z[4] as Kind]?.[1] ?? "", [z[0], z[1], z[2]], z[3], 25, { zone: z[4], gain: -3 });
  for (let i = 0; i < n; i++) {
    const k = K(i), p = P[i], zc = ZONE_CUE[k];
    if (zc && k !== 'sky' && (c.zones ?? []).some((z) => d2(z, p) < 40)) continue;
    if ((k === 'water' || k === 'shore' || k === 'bridge') && spaced('wet', p, 110)) {
      add(wetCue, p, 45, 70, k === 'water' ? { zone: 'water', gain: -2 } : { gain: -3 });
      if (spaced('boat', p, 600)) add('amb.water.boat', p, 50, 80, { ...shot, hours: [8, 23] });
    } else if (zc && spaced(k, p, k === 'sky' ? 250 : 35)) {
      if (k === 'sky') add(zc[1], p, 120, 100, { zone: 'sky' });
      else add(zc[1], p, Math.max(18, p[3] + 10), 25, { zone: zc[0], gain: -3 });
    } else if (k === 'park' && spaced('park', p, 300)) {
      add('amb.bird.park', p, 50, 80, { hours: [6.5, 19.5], rainDuck: 0.9 });
      add('amb.nature.insects', p, 50, 80, { hours: [19, 7], rainDuck: 0.8 });
    }
  }

  // Local colour between the stands.
  const fill: [string, Partial<AmbienceEmitter>][] = c.mood === 'garden'
    ? [['amb.bird.koel', { hours: [6, 19.5], rainDuck: 1 }], ['amb.bird.bulbul', { hours: [6.3, 19.5], rainDuck: 1 }], ['amb.nature.insects', { hours: [19, 7], every: undefined, onEnter: undefined }], ['amb.bird.sunbird', { hours: [6.3, 19.5], rainDuck: 1 }]]
    : c.mood === 'heritage'
      ? [['amb.hawker.wok', { hours: [7, 23.5] }], ['amb.crowd.murmur', { every: undefined, onEnter: undefined, gain: -4 }], ['amb.hawker.dishes', { hours: [8, 23] }], ['amb.bird.myna', { hours: [6, 19.5], rainDuck: 1 }]]
      : [['amb.crowd.murmur', { every: undefined, onEnter: undefined, gain: -4, hours: [7, 19.5] }], ['amb.crowd.night', { every: undefined, onEnter: undefined, gain: -4, hours: [19, 2] }], ['amb.traffic.pass', { gain: -3 }], ['amb.bird.myna', { hours: [6, 19.5], rainDuck: 1, gain: -3 }], ['amb.nature.insects', { hours: [19, 7], every: undefined, onEnter: undefined }]];
  const count = Math.max(3, Math.min(10, r(len / 300)));
  for (let j = 0; j < count; j++) {
    const i = nearestGround(Math.floor(((j + 0.5) / count) * n)), [cue, o] = fill[j % fill.length];
    const e: Partial<AmbienceEmitter> = { ...shot, ...o };
    add(cue, side(i, rng.chance(0.5) ? 20 : -20), 40, 70, e);
  }

  const keys = [track, trackAlias(track)];
  const mine = (t?: string[]) => !!t?.some((x) => keys.includes(trackAlias(x)));
  let beds = (map.beds ?? []).filter((b) => !b.tracks || mine(b.tracks));
  if (!beds.length) {
    const T = [track];
    beds = c.mood === 'garden'
      ? [{ cue: 'amb.bird.canopy', hours: [6, 19.8], rainDuck: 0.9, tracks: T }, { cue: 'amb.nature.night', hours: [19.3, 6.5], rainDuck: 0.8, tracks: T }]
      : [{ cue: 'amb.city.day', hours: [6.5, 19.5], rainDuck: 0.4, tracks: T }, { cue: 'amb.city.night', hours: [19, 7], rainDuck: 0.4, tracks: T }] as AmbienceBed[];
  }
  const zone: AmbienceZone = c.zone ?? map.defaults?.[keys[1]]?.zone ?? (c.mood === 'heritage' || c.mood === 'river' || c.mood === 'skyline' ? 'street' : 'open');
  return {
    ...map, beds,
    // City-wide landmarks stay; stale per-track placement goes.
    emitters: [...(map.emitters ?? []).filter((e) => !e.tracks || (e.tracks.length > 1 && mine(e.tracks))), ...out],
    defaults: { ...map.defaults, [track]: { hour: c.hour, zone } },
  };
}
