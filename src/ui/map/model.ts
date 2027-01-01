/** Shared state behind the map screen, the roam overlay and the `cityMap` extension. */
import type { GeoData } from '../../world/data';
import type { ExploreView, MapMarker, MapMarkerKind, TransitView } from '../api';
import { prettify, type TrackInfo } from '../core/catalog';
import type { Destination, Ui } from '../core/types';
import { City, loadCity } from './city';
import { cruiseService, ENTRY_RADIUS, errandKind, rivalsNow, type Rival, liveCruise, previewCruise, type Cruise, type CruiseEntry, type CruiseMarker, type DistrictTotal } from './cruise';
import type { Rect2 } from '../../core/geo';
import { arriveInside, edgeOf, insideEdge, lineInside, playArea, withinArea } from './edge';
import { along, bbox, clamp, cumulative, headingOf, project, simplify, type Box } from './geom';
import { hasGlyph } from './icons';
import { Network, type Station, type Train } from './mrt';
import { DISTRICT_IDS, districtAt, LANDMARKS, SPOTS } from './places';

export type LayerId = 'tracks' | 'mrt' | 'landmarks' | 'errands' | 'collectibles';
export const LAYERS: { id: LayerId; label: string; icon: string }[] = [
  { id: 'tracks', label: 'Tracks', icon: 'track' },
  { id: 'mrt', label: 'MRT', icon: 'mrt' },
  { id: 'landmarks', label: 'Landmarks', icon: 'landmark' },
  { id: 'errands', label: 'Places', icon: 'walk' },
  { id: 'collectibles', label: 'Postcards', icon: 'collectible' },
];

export interface Course { info: TrackInfo; line: Float32Array; c: Float32Array; len: number; b: Box; closed: boolean; entry: { x: number; y?: number; z: number; heading: number }; radius: number; n: number; color: string; /** Branches and airborne stretches. */ extra: { l: Float32Array; air: boolean }[]; /** Metres along `line`. */ start: number; finish?: number; /** Entry owned by gameplay's free-roam session. */ gate?: CruiseEntry }

export interface Marker extends MapMarker {
  layer: LayerId;
  glyph: string;
  /** Higher wins label space and shows at lower zoom. */
  pri: number;
  builtIn?: boolean;
  course?: Course;
  station?: Station;
  /** explore destination id. */
  dest?: string;
  destKind?: string;
  facts?: string[];
  /** Gameplay id of an errand, collectible or entry. */
  ref?: string;
  errand?: string;
  /** A roaming rival offering a duel. */
  rival?: Rival;
  /** Search radius in metres for approximate markers. */
  radius?: number;
}

export interface PlayerPose { x: number; y: number; z: number; heading: number; speed: number; mode: string }

const LAYER_OF: Record<MapMarkerKind, LayerId> = { track: 'tracks', mrt: 'mrt', transit: 'mrt', landmark: 'landmarks', errand: 'errands', interior: 'errands', collectible: 'collectibles', custom: 'errands' };
const safe = <T>(fn: () => T, d?: T): T | undefined => { try { return fn(); } catch { return d; } };

function landmarkGlyph(kind: string, name: string) {
  if (kind === 'bridge' || /bridge/i.test(name)) return 'bridge';
  if (kind === 'tower') return 'tower';
  if (/satay|food|hawker|lau pa sat|chinatown complex|market/i.test(name) || /hawker|food/.test(kind)) return 'food';
  if (/temple|cathedral|church|mosque|masjid|gurdwara|synagogue|chapel|shrine/i.test(name) || /worship|relig/.test(kind)) return 'temple';
  if (/\bpark\b|garden|grove|fort canning|\bhill\b(?! street)|flower dome|forest/i.test(name) && !/merlion/i.test(name) || /^(park|garden|nature)/.test(kind)) return 'park';
  if (kind === 'tower' || /tower|republic plaza|uob|capitaspring|financial centre|duxton|oasia|one raffles|parkroyal/i.test(name)) return 'tower';
  return 'landmark';
}

/** True when a subtitle adds nothing to the title above it. */
export function repeats(sub: string | undefined, title: string) {
  if (!sub) return true;
  const n = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const a = n(sub), b = n(title);
  return !a || a === b;
}

export class MapModel {
  city = new City();
  net = new Network();
  loaded: Promise<boolean>;
  roadsReady: Promise<void> = Promise.resolve();
  settled = false;
  /** Bumps when geometry or built-in markers change. */
  rev = 0;
  private born = performance.now();
  private cache: Marker[] = [];
  private cacheKey = '';
  private courses = new Map<string, Course>();
  private coursesFor = -1;
  private merged: unknown = null;
  private mergedN = -1;
  private nextMerge = 0;
  private wp: { key: string; line: Float32Array | null; at: number } | null = null;
  colors: string[] = [];
  /** Ignore authored course colours. */
  fixedColors = false;
  listeners = new Set<() => void>();
  /** Pins the fallback timetable clock, in seconds since midnight. */
  fixedClock: number | null = null;
  private clockHour = NaN;

  constructor(readonly ui: Ui) {
    ui.on('feed', (what: string) => { if (what === 'markers') this.feedMarks++; });
    const geo = ui.ctx.params.raw.get('geo') === '0' ? undefined : ui.svc<GeoData>('geo');
    this.loaded = (geo?.loadOverview ? loadCity(this.city, geo) : Promise.resolve(false)).catch((e) => { console.warn('[map] geo', e); return false; }).then((ok) => {
      this.settled = true; this.bump();
      if (ok) this.roadsReady = new Promise<void>((r) => setTimeout(r, 60)).then(() => geo!.loadRoads()).then((g) => { if (g?.edges?.length) { this.city.useRoads(g.edges); this.bump(); } }).catch((e) => console.warn('[map] roads', e));
      return ok;
    });
  }
  bump() { this.rev++; this.wp = null; for (const f of this.listeners) f(); }

  get transit(): TransitView | undefined { const t = this.ui.svc<TransitView>('transit'); return t && typeof t.stations === 'function' ? t : undefined; }
  private seen: unknown; private gen = 0; private feedMarks = 0; private nextDests = 0; private destN = 0; private destLive: unknown = null;
  get roamService() { return cruiseService(this.ui); }
  /** Live gameplay session. */
  get cruise() { return liveCruise(this.ui); }
  private courseSrc: unknown = null;
  private preview: { c?: Cruise } | null = null;
  /** Lets fixtures fill in progress before play. */
  dressPreview?: (c: Cruise) => void;
  /** Live session, else a read-only preview. */
  get cruiseView() { return this.cruise ?? (this.preview ??= { c: previewCruise(this.ui, this.dressPreview) }).c; }
  /** Roaming rivals in the live session. */
  rivals(): Rival[] { const c = this.cruise, b = this.area; return c && !c.active ? (safe(() => rivalsNow(c, this.ui.race?.sim.entities)) ?? []).filter((r) => withinArea(b, r)) : []; }
  /** Keep rival markers on their karts. */
  followRivals() {
    if (!this.cruise?.rivals?.length) return false;
    const now = this.rivals();
    for (const m of this.cache) if (m.rival) { const r = now.find((q) => q.def === m.rival!.def); if (r) { m.rival = r; m.x = r.x; m.z = r.z; m.arrive = { x: r.x, z: r.z, heading: r.heading }; } }
    return now.length > 0;
  }
  totals(): DistrictTotal[] { const live = this.cruise; return safe(() => (live ? this.roamService?.districts?.() ?? live.districts?.() : this.cruiseView?.districts?.())) ?? []; }
  /** The playable edge of the running session. */
  get edge() { const s = safe(() => edgeOf(this.ui.race)?.shape); return s?.rings.length ? s : null; }
  inside<T extends { x: number; z: number }>(w: T): T { return insideEdge(this.ui, w); }
  private areaKey = '';
  /** Playable area of free roam. Markers, arrivals and routes stay inside it. */
  get area(): Rect2 | null {
    const b = safe(() => playArea(this.ui)) ?? null, key = b ? `${b.minX},${b.minZ},${b.maxX},${b.maxZ}` : '';
    if (key !== this.areaKey) { this.areaKey = key; this.city.limit = b ? { x0: b.minX, z0: b.minZ, x1: b.maxX, z1: b.maxZ } : null; this.rev++; this.wp = null; }
    return b;
  }
  /** The current waypoint, inside the playable area. */
  get waypoint() { const w = this.ui.feed.waypoint; return w ? this.inside(w) : w; }
  keepLine<L extends ArrayLike<number>>(l: L | undefined): L | Float32Array | undefined { return l && lineInside(this.area, l); }
  get explore(): ExploreView | undefined { return this.ui.svc<ExploreView>('explore'); }

  private syncTransit(force = false) {
    const t = this.transit, now = performance.now();
    if (!t || (!force && now < this.nextMerge)) return;
    this.nextMerge = now + 2000;
    const n = (safe(() => t.stations().length) ?? 0) + 1000 * (safe(() => t.lines().length) ?? 0);
    if (t !== this.merged || n !== this.mergedN) { this.merged = t; this.mergedN = n; safe(() => this.net.merge(t)); this.rev++; }
  }

  /** Timetable seconds: the transit clock, else the scene's time of day advancing in real time. */
  clock() {
    const now = performance.now();
    const t = safe(() => this.transit?.clock?.()) ?? this.fixedClock;
    if (typeof t === 'number' && Number.isFinite(t)) return t;
    const h = this.ui.ctx.env?.timeOfDay ?? 12;
    if (h !== this.clockHour) { this.clockHour = h; this.born = now; }
    return h * 3600 + (now - this.born) / 1000;
  }
  trains(): Train[] { this.syncTransit(); return this.net.trains(this.clock(), this.transit); }

  player(): PlayerPose | null {
    const r = this.ui.race; if (!r) return null;
    const ex = this.explore;
    if (ex && ex.mode && ex.mode !== 'kart' && ex.active !== false) {
      const p = safe(() => ex.player());
      if (p?.pos) return { x: p.pos.x, y: p.pos.y, z: p.pos.z, heading: p.heading ?? 0, speed: p.vel ? Math.hypot(p.vel.x, p.vel.z) : 0, mode: ex.mode };
    }
    const tr = this.ui.ctx.game.traversal;
    const mode = safe(() => this.roamService?.mode?.()) ?? (tr ? tr.id : 'kart');
    if (tr) { const e = this.ui.ctx.camera.matrixWorld.elements; return { x: tr.focus.x, y: tr.focus.y, z: tr.focus.z, heading: headingOf(-e[8], -e[10]), speed: 0, mode }; }
    const p = r.pose(r.focus), k = r.sim.karts[r.focus];
    return { x: p.pos.x, y: p.pos.y, z: p.pos.z, heading: p.heading, speed: Math.abs(k?.speed ?? 0), mode };
  }

  // ---------- courses
  courseList(): Course[] {
    const cv = this.cruiseView, area = this.area;
    if (this.coursesFor !== this.rev || cv !== this.courseSrc) {
      this.coursesFor = this.rev; this.courseSrc = cv; this.courses.clear();
      let n = 0;
      for (const t of this.ui.catalog.tracks) {
        if (!t.inCity || t.outline.length < 2) continue;
        const pts: number[] = [];
        const src = t.def.main?.points?.length > t.outline.length ? t.def.main.points : t.outline;
        for (const p of src) pts.push(p.x, p.z);
        const closed = t.layout === 'circuit';
        if (closed) pts.push(src[0].x, src[0].z);
        const line = simplify(pts, 2.5), c = cumulative(line), len = c[c.length - 1];
        const P = t.def.params ?? {}, data = safe(() => P.track);
        const given = P.entry ?? P.entryZone ?? P.roamEntry ?? data?.entry;
        let entry: Course['entry'], start = 0;
        const extra: Course['extra'] = [];
        const main = data?.paths?.[0];
        let finish: number | undefined;
        if (main?.samples?.length) {
          const S = main.samples, sp = main.spacing || 2.5;
          const q = S[Math.min(S.length - 1, Math.max(0, Math.round((data.startS ?? 0) / sp)))].pos;
          start = project(line, c, q.x, q.z).s;
          if (!closed && Number.isFinite(data.finishS)) { const e = S[Math.min(S.length - 1, Math.max(0, Math.round(data.finishS / sp)))].pos; finish = project(line, c, e.x, e.z).s; }
          // Mark stretches flown or carried off the road.
          let run: number[] = [];
          const flush = () => { if (run.length * 1.25 * sp > 30) extra.push({ l: simplify(run, 3), air: true }); run = []; };
          for (let i = 0; i < S.length; i += 5) {
            const sm = S[i];
            if (sm.mode === 'glide' || sm.mode === 'scripted') run.push(sm.pos.x, sm.pos.z); else flush();
          }
          flush();
          for (const br of data.paths.slice(1)) {
            if (br.branch?.hidden || br.branch?.kind === 'secret' || !(br.samples?.length > 1)) continue;
            const o: number[] = [];
            for (let i = 0; i < br.samples.length; i += 3) o.push(br.samples[i].pos.x, br.samples[i].pos.z);
            const e = br.samples[br.samples.length - 1].pos; o.push(e.x, e.z);
            extra.push({ l: simplify(o, 3), air: false });
          }
        }
        const gate = safe(() => cv?.entryFor(t.id) ?? cv?.entryFor(t.artId));
        if (gate) {
          const ex = safe(() => cv!.exitOf?.(gate)) ?? gate.exit;
          entry = { x: gate.x, y: gate.y, z: gate.z, heading: ex ? headingOf(ex.x - gate.x, ex.z - gate.z) : t.start.heading };
        } else if (given && Number.isFinite(given.x ?? given.pos?.x)) {
          const q = given.pos ?? given, h = given.heading ?? t.start.heading;
          const near = this.city.arrival(q.x, q.z, h);
          if (given !== data?.entry || (q.y === undefined && !near)) entry = { x: q.x, y: q.y, z: q.z, heading: h };
          else {
            // Compiled tracks default their entry to the start line, which may be airborne or off the streets.
            const authored = !!P.spec?.entry, gy = safe(() => this.ui.ctx.world.groundHeight(q.x, q.z)) ?? 0, off = !this.city.onLand(q.x, q.z) || Math.abs((q.y ?? gy) - gy) > 4;
            if (authored && !off) entry = { x: q.x, z: q.z, heading: near && Math.hypot(near.x - q.x, near.z - q.z) < 15 ? near.heading : h };
            else entry = near && Math.hypot(near.x - q.x, near.z - q.z) < (off ? 1500 : 250) ? { x: near.x, z: near.z, heading: near.heading } : { x: q.x, z: q.z, heading: h };
          }
        } else {
          const a = along(line, c, closed ? len - 30 : 0);
          const h = closed || !t.def.spawn ? headingOf(a.dx, a.dz) : t.def.spawn[0]?.heading ?? t.start.heading;
          const near = this.city.arrival(a.x, a.z, h);
          entry = near && Math.hypot(near.x - a.x, near.z - a.z) < 120 ? { x: near.x, z: near.z, heading: near.heading } : { x: a.x, z: a.z, heading: h };
        }
        if (!withinArea(area, entry)) continue;
        const own = !this.fixedColors && (P.color ?? (P.spec?.accent ? P.accent : undefined));
        const color = typeof own === 'string' && /^#[0-9a-f]{6}$/i.test(own) ? own : this.colors[n % (this.colors.length || 1)] ?? '';
        const kept = lineInside(area, line) as Float32Array;
        for (const e of extra) e.l = lineInside(area, e.l) as Float32Array;
        this.courses.set(t.id, { info: t, line: kept, c, len, b: bbox(kept), closed, entry, radius: gate ? gate.radius ?? ENTRY_RADIUS : clamp(Math.max(given?.radius ?? 0, 24), 16, 40), n, color, extra, start, finish, gate });
        n++;
      }
    }
    return [...this.courses.values()];
  }
  courseOf(ref: string) { return this.courseList().find((c) => c.gate?.trackId === ref); }
  course(id?: string) { if (!id) return undefined; this.courseList(); return this.courses.get(id) ?? this.courses.get(this.ui.catalog.track(id)?.id ?? ''); }

  // ---------- markers
  refresh() { this.cacheKey = ''; if (!this.cruise) this.preview = null; this.syncTransit(true); return this.markers(); }

  markers(): Marker[] {
    this.syncTransit();
    const area = this.area, live = this.cruise, view = this.cruiseView;
    if (view !== this.seen) { this.seen = view; this.gen++; }
    // Explore has no change event, so look for new destinations now and then.
    const now = performance.now();
    if (now >= this.nextDests || this.cacheKey === '' || live !== this.destLive) {
      this.nextDests = now + 1000; this.destLive = live;
      this.destN = safe(() => this.explore?.destinations?.().length) ?? 0;
    }
    const key = `${this.rev}|${this.gen}.${view?.revision ?? 0}|${this.feedMarks}|${this.destN}`;
    if (key === this.cacheKey) return this.cache;
    this.cacheKey = key;
    const out = new Map<string, Marker>(), C = this.city;
    const put = (m: Marker) => { if (!withinArea(area, m)) return; if (m.arrive) m.arrive = arriveInside(area, m.arrive); if (!m.district) m.district = districtAt(m.x, m.z)?.name; out.set(m.id, m); };

    for (const c of this.courseList()) {
      const t = c.info;
      put({ id: `track:${t.id}`, kind: 'track', layer: 'tracks', glyph: 'track', pri: 100, name: t.name, x: c.entry.x, z: c.entry.z, description: t.tagline || t.description, district: t.area, trackId: t.id, difficulty: clamp(Math.round(Number(t.def.params?.spec ? t.def.params.spec.difficulty : t.def.params?.difficulty)) || 0, 0, 3) || undefined, travel: true, arrive: { ...c.entry }, course: c, color: c.color, builtIn: true });
    }
    for (const s of this.net.stations) {
      let inside = C.contains(s.x, s.z, -20), at: { x: number; z: number } = s;
      if (!withinArea(area, s)) {
        // A station beyond the edge stays when it has an entrance inside or a walkable interior.
        const deep = (p: { x: number; z: number }) => Math.min(p.x - area!.minX, area!.maxX - p.x, p.z - area!.minZ, area!.maxZ - p.z);
        const door = [...s.exits].sort((a, b) => deep(b) - deep(a))[0];
        if (door && withinArea(area, door)) { at = door; inside = true; }
        else if (s.interior && s.liveId) { at = this.inside({ x: (door ?? s).x, z: (door ?? s).z }); inside = true; }
        else continue;
      }
      if (!inside && !s.liveId) continue;
      put({ id: `mrt:${s.id}`, kind: 'mrt', layer: 'mrt', glyph: 'mrt', pri: s.codes.length > 1 ? 60 + s.codes.length : 45, name: s.name, x: at.x, z: at.z, travel: inside, station: s, color: this.net.line(s.lines[0]).color, builtIn: true });
    }
    const notes = new Map(LANDMARKS.map((l) => [l[0], l]));
    const seen = new Set<string>();
    const lm = (id: string, name: string, x: number, z: number, tier: number, kind: string, district: string | undefined, year: number | undefined, note: string | undefined, height?: number) => {
      seen.add(id);
      const glyph = landmarkGlyph(kind, name);
      const facts = [year ? String(year) : '', height && height > 60 ? `${Math.round(height)} m` : ''].filter(Boolean);
      put({ id: `landmark:${id}`, kind: 'landmark', layer: 'landmarks', glyph, pri: 80 - tier * 15 - (glyph === 'tower' ? 8 : glyph === 'bridge' ? 5 : 0), name, x, z, description: note, district, travel: true, builtIn: true, facts });
    };
    const dests = safe(() => this.explore?.destinations?.()) as { id: string; name: string; kind: string; pos: { x: number; y: number; z: number }; heading?: number; description?: string }[] | undefined;
    for (const l of C.landmarks) {
      const n = notes.get(l.id), name = n?.[1] ?? l.name;
      let at: { x: number; z: number } = l;
      if (!withinArea(area, l)) {
        // Anchor a landmark centred outside at its entrance inside.
        const door = dests?.find((d) => d?.pos && (d.id === l.id || d.name?.toLowerCase() === name.toLowerCase()) && withinArea(area, d.pos))?.pos;
        if (!door) { seen.add(l.id); continue; }
        at = door;
      }
      lm(l.id, name, at.x, at.z, n?.[4] ?? l.tier, l.kind, districtAt(l.x, l.z)?.name ?? (l.district ? DISTRICT_IDS[l.district] ?? prettify(l.district) : undefined), n ? n[5] || undefined : l.year, n?.[6], l.height);
    }
    for (const [id, name, x, z, tier, year, note] of LANDMARKS) if (!seen.has(id) && C.contains(x, z)) lm(id, name, x, z, tier, 'landmark', undefined, year || undefined, note);
    for (const [id, name, x, z, glyph, note] of SPOTS) if (C.contains(x, z)) put({ id: `place:${id}`, kind: 'custom', layer: 'errands', glyph, pri: 20, name, x, z, description: note, travel: true, builtIn: true });

    const svc = this.roamService;
    const ext: CruiseMarker[] = [...(safe(() => (!live && view && !(svc as any)?.session ? view.markers?.() : svc?.markers?.() ?? live?.markers?.())) ?? []), ...this.ui.feed.markers.values()];
    const byTrack = (id?: string) => (id ? out.get(`track:${id}`) : undefined);
    for (const m of ext) {
      if (!m || !Number.isFinite(m.x) || !Number.isFinite(m.z)) continue;
      if (m.hidden) { out.delete(m.id); continue; }
      const owned = m.kind === 'track' && m.ref !== undefined ? this.courseOf(m.ref) ?? this.course(m.trackId) : undefined;
      // Entries for tracks that are not in the game yet.
      if (m.kind === 'track' && m.ref !== undefined && view && !owned && !this.ui.catalog.track(m.trackId ?? '')) continue;
      const prev = (owned && byTrack(owned.info.id)) || out.get(m.id) || (m.kind === 'track' ? byTrack(m.trackId) : undefined);
      if (prev && prev.id !== m.id) out.delete(prev.id);
      const kind = m.kind in LAYER_OF ? m.kind : 'custom';
      const course = owned ?? (kind === 'track' ? this.course(m.trackId ?? prev?.trackId) : undefined);
      if (owned && prev) {
        // Arrive inside the entry so its choices are offered straight away.
        out.set(prev.id, { ...prev, ref: m.ref, description: m.description ?? prev.description, district: m.district ?? prev.district }); continue;
      }
      const station = kind === 'mrt' ? this.net.station(m.id.replace(/^mrt:/, '')) ?? this.net.station(m.name) : undefined;
      if (station) out.delete(`mrt:${station.id}`);
      put({ ...prev, ...m, kind, layer: LAYER_OF[kind], glyph: hasGlyph(m.icon) ? m.icon! : prev?.glyph ?? (m.errand && errandKind(m.errand, m.ref ? view?.errand?.(m.ref)?.theme : undefined)?.[1]) ?? kind, pri: prev?.pri ?? (kind === 'errand' ? 70 : kind === 'track' ? 100 : 50), course, station, builtIn: false,
        description: m.description ?? prev?.description, district: m.district ?? prev?.district, arrive: m.arrive ?? prev?.arrive, color: m.color ?? prev?.color, trackId: m.trackId ?? prev?.trackId,
        travel: m.travel ?? (kind !== 'collectible' && kind !== 'custom') });
    }
    if (live) {
      const names = new Map(this.totals().map((t) => [t.id, t.name]));
      for (const r of this.rivals()) {
        const d = r.def.duel, g = safe(() => live.status?.(d.id)?.grade);
        put({ id: `rival:${r.def.id}`, kind: 'errand', layer: 'errands', glyph: 'duel', pri: 85, name: d.name, x: r.x, z: r.z, description: d.description, district: names.get(r.def.district ?? '') ?? r.def.district, difficulty: d.difficulty,
          done: g === 'gold' ? 'gold' : g ? true : undefined, travel: true, ref: d.id, errand: d.objective.type, rival: r, arrive: { x: r.x, z: r.z, heading: r.heading } });
      }
    }
    for (const d of dests ?? []) {
      if (!d?.pos || d.kind === 'debug' || d.kind === 'test') continue;
      const beyond = !withinArea(area, d.pos);
      if (beyond && d.kind !== 'station') continue;
      let station = d.kind === 'station' ? this.net.station(d.id) ?? this.net.station(d.name) : undefined;
      if (!station && d.kind === 'station') {
        // Exits and platforms named after their station, e.g. 'bayfront-A' or 'Bayfront MRT (Exit A)'.
        station = this.net.station(d.name?.replace(/\s*\(.*\)$/, '').replace(/\s+(mrt|station|exit|platforms?)\b.*$/i, '')) ?? this.net.station(d.id.replace(/[-_:][^-_:]+$/, ''));
        if (!station) { let bd = 350; for (const s of this.net.stations) { const v = Math.hypot(s.x - d.pos.x, s.z - d.pos.z); if (v < bd) { bd = v; station = s; } } }
      }
      const match = station ? [...out.values()].find((m) => m.station === station) : [...out.values()].find((m) => !m.dest && m.layer !== 'mrt' && m.layer !== 'tracks' && (m.id.endsWith(`:${d.id}`) || m.name.toLowerCase() === d.name?.toLowerCase()));
      if (match) { if (!match.dest || !station || this.net.station(d.id)) { match.dest = d.id; match.destKind = d.kind; } continue; }
      if (beyond) continue;
      const kind: MapMarkerKind = d.kind === 'ride' || d.kind === 'boat' ? 'transit' : d.kind === 'viewpoint' || d.kind === 'landmark' ? 'landmark' : d.kind === 'station' ? 'mrt' : 'interior';
      put({ id: `dest:${d.id}`, kind, layer: LAYER_OF[kind], glyph: d.kind === 'viewpoint' ? 'aerial' : d.kind === 'ride' && !/boat|bum|cruise/i.test(`${d.id} ${d.name}`) ? 'go' : kind, pri: 72, name: d.name || prettify(d.id), x: d.pos.x, z: d.pos.z, description: d.description, travel: true, dest: d.id, destKind: d.kind });
    }
    return (this.cache = [...out.values()]);
  }

  marker(id: string) { const l = this.markers(); return l.find((m) => m.id === id) ?? l.find((m) => m.id.endsWith(`:${id}`) || m.trackId === id || m.station?.liveId === id || m.dest === id) ?? l.find((m) => m.name.toLowerCase() === id.toLowerCase()); }

  /** Public, plain copy. */
  publicMarkers(): MapMarker[] {
    return this.markers().map(({ id, kind, name, x, z, description, district, icon, color, travel, arrive, trackId, difficulty, done }) => ({ id, kind, name, x, z, description, district, icon, color, travel, arrive, trackId, difficulty, done }));
  }

  // ---------- travel
  arrivalFor(m: MapMarker & { station?: Station }): Destination { return arriveInside(this.area, this.rawArrival(m)); }
  private rawArrival(m: MapMarker & { station?: Station }): Destination {
    const label = m.name, marker = m.id;
    if (m.arrive) { const h = m.arrive.heading ?? this.city.arrival(m.arrive.x, m.arrive.z)?.heading; return { x: m.arrive.x, y: m.arrive.y, z: m.arrive.z, heading: h, label, marker }; }
    let best = m.station?.exits.length ? null : this.city.arrival(m.x, m.z);
    if (m.station?.exits.length) {
      let bd = Infinity;
      for (const e of m.station.exits.slice(0, 12)) { if (!withinArea(this.area, e)) continue; const a = this.city.arrival(e.x, e.z); if (!a) continue; const d = Math.hypot(a.x - e.x, a.z - e.z) + 0.15 * Math.hypot(a.x - m.x, a.z - m.z); if (d < bd) { bd = d; best = a; } }
      best ??= this.city.arrival(m.x, m.z);
    }
    return best ? { x: best.x, z: best.z, heading: best.heading, label, marker } : { x: m.x, z: m.z, heading: 0, label, marker };
  }

  async travel(m: Marker) {
    await this.roadsReady;
    if (this.isWaypoint(m)) this.ui.service.setWaypoint(null);
    if (m.dest && m.id.startsWith('dest:')) return this.enter(m);
    const loose = !m.arrive || (!!m.builtIn && !m.course?.gate);
    const to = this.arrivalFor(m);
    if (m.course?.gate) {
      // Stop a little short of the centre, still inside the zone.
      const h = to.heading ?? 0, back = m.course.radius * 0.6;
      return this.ui.flow.travel(arriveInside(this.area, { ...to, x: to.x + Math.sin(h) * back, z: to.z + Math.cos(h) * back }));
    }
    return this.ui.flow.travel(loose ? this.onLane(to) : to);
  }
  /** Centre a street arrival in a real driving lane when the road network is loaded. */
  private onLane(to: Destination): Destination {
    const hit = safe(() => {
      const g = this.ui.svc<any>('roads')?.laneGraph; if (!g?.nearest) return null;
      const ok = (l: any) => l.grade === 'ground' && !l.restricted && l.length > 12 && l.roadKind !== 'service' && l.next?.length > 0;
      const n = g.nearest(to.x, to.z, { maxDist: 40, heading: to.heading, filter: ok }) ?? g.nearest(to.x, to.z, { maxDist: 150, heading: to.heading, filter: ok });
      if (!n) return null;
      const l = g.lane(n.lane), m = Math.min(10, l.length / 2);
      return g.sample(n.lane, clamp(n.s, m, l.length - m));
    });
    return hit && Number.isFinite(hit.x) && withinArea(this.area, hit, 5) ? { ...to, x: hit.x, y: hit.y + 0.1, z: hit.z, heading: hit.heading } : to;
  }
  canVisit(m: Marker) { const s = m.station; return !!(s?.liveId && typeof this.transit?.visit === 'function' && (s.interior || (this.city.contains(s.x, s.z, -20) && s.exits.some((e) => e.heading !== undefined)))); }
  departures(s: Station) { return this.net.departures(s, this.clock(), this.transit); }
  visit(m: Marker) { return this.via(m, () => this.transit?.visit?.(m.station!.liveId!)); }
  enter(m: Marker) { return this.via(m, () => this.explore?.goTo?.(m.dest!, false)); }
  private async via(m: Marker, fn: () => unknown) {
    const to = this.arrivalFor(m);
    if (this.ui.flow.roaming) return this.ui.flow.travel({ ...to, via: async () => { await fn(); } });
    await this.ui.flow.travel(to);
    if (this.ui.flow.roaming) try { await fn(); } catch (e) { console.warn('[map] arrival', e); }
  }
  canStart(m: Marker) { return m.kind === 'errand' && !!m.ref && !!m.errand && typeof this.roamService?.start === 'function' && !!safe(() => this.cruiseView?.errand?.(m.ref!)); }
  /** Travel to an errand and begin it, launching free roam first when needed. */
  async startErrand(m: Marker) {
    const flow = this.ui.flow as typeof this.ui.flow & { once?: Record<string, unknown> }, id = m.ref!;
    const run = () => { if (!this.roamService?.start?.(id)) this.ui.toast({ text: 'That errand could not start', tone: 'bad' }); };
    if (!flow.roaming) {
      flow.once = { errand: id };
      try { await flow.launch({ mode: 'freeroam' }); } finally { flow.once = {}; }
      // Restart the countdown that ran behind the loading screen.
      const a = this.cruise?.active;
      if (flow.roaming && a?.status === 'countdown' && a.countdown < 2.9) this.roamService?.retry?.();
      else if (flow.roaming && !a) run();
      return;
    }
    const to = this.arrivalFor(m), r = this.ui.race;
    await flow.travel({ ...to, via: async () => {
      const ctx = this.ui.ctx, ex = this.explore, at = { pos: { x: to.x, y: to.y ?? ctx.world.groundHeight(to.x, to.z) + 0.1, z: to.z }, heading: to.heading ?? 0 };
      if (ex?.mode && ex.mode !== 'kart') await (ex as any).drive(at, { fade: false });
      else { if (ctx.game.traversal) ctx.game.setTraversal(null); if (r) ctx.game.teleport(r.focus, at); }
    } });
    // Begin after the fade so the whole countdown is visible.
    run();
  }
  race(trackId: string, mode: 'race' | 'timetrial') {
    const live = this.cruise, svc = this.roamService, c = this.course(trackId);
    if (live?.entry && c?.gate === live.entry && svc?.enter && svc.launcher) return svc.enter(mode);
    const sel = { mode, trackId };
    return this.ui.flow.roaming ? this.ui.flow.launchFromRoam(sel) : this.ui.flow.launch(sel);
  }
  toggleWaypoint(m: { x: number; z: number; name?: string }) {
    const same = this.isWaypoint(m);
    const next = same ? null : this.inside({ x: m.x, z: m.z, label: m.name });
    this.ui.service.setWaypoint(next);
    return !same;
  }
  isWaypoint(m: { x: number; z: number }) { const w = this.ui.feed.waypoint; if (!w) return false; const q = this.inside({ x: m.x, z: m.z }); return Math.hypot(w.x - q.x, w.z - q.z) < 5; }

  /** Guidance line from the player to the waypoint. Recomputed sparingly. */
  guidance(from: { x: number; z: number } | null): Float32Array | null {
    const area = this.area, w = this.ui.feed.waypoint && this.inside(this.ui.feed.waypoint);
    if (!w || !from) return null;
    const key = `${w.x},${w.z}`, now = performance.now();
    if (this.wp?.key === key) {
      if (!this.wp.line) return null;
      if (now - this.wp.at < 2500) return this.wp.line;
      this.wp.at = now;
      const l = this.wp.line;
      let best = 0, bd = Infinity;
      for (let i = 0; i < l.length; i += 2) { const d = (l[i] - from.x) ** 2 + (l[i + 1] - from.z) ** 2; if (d < bd) { bd = d; best = i; } }
      if (bd < 80 * 80) { if (best > 0) this.wp.line = l.subarray(best); return this.wp.line; }
    }
    const found = Math.hypot(w.x - from.x, w.z - from.z) < 120 ? null : this.city.path(from.x, from.z, w.x, w.z);
    const line = found && (lineInside(area, found) as Float32Array);
    this.wp = { key, line, at: now };
    return line;
  }
}
