/** Sounds for the living city: transit, crowds, traffic and interiors. Pure and deterministic. */
import type { Rng } from '../../core/rng';
import type { AmbienceZone } from '../ambience/types';
import type { Cmd, FullBank, Placement, V3 } from '../mix/commands';
import type { AEvent, AFrame, CityFrame, Mover } from './frame';

export const LIVE_TRANSIT = 1, LIVE_CROWDS = 2, LIVE_ROAD = 4, LIVE_BOATS = 8, LIVE_SIGNALS = 16;
type LoopO = Omit<Extract<Cmd, { c: 'loop' }>, 'c' | 'id' | 'cue'>;
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Static emitters that live systems replace. */
export function replacedBy(cue: string, c: CityFrame | undefined): boolean {
  const h = c?.has ?? 0;
  if (!h) return false;
  if (h & LIVE_TRANSIT && c?.mrt && /^amb\.mrt\.(arrive|doors|depart|chime|gate)/.test(cue)) return true;
  if (h & LIVE_ROAD && /^amb\.traffic\.(pass|bus|airbrake)$/.test(cue)) return true;
  if (h & LIVE_SIGNALS && cue.startsWith('amb.cross.')) return true;
  return !!(h & LIVE_BOATS) && cue === 'amb.water.boat';
}

const MOBILE: Record<string, string> = { car: 'car', taxi: 'car', van: 'car', police: 'car', ambulance: 'car', bus: 'bus', truck: 'bus', lorry: 'bus', rider: 'bike', bike: 'bike', motorbike: 'bike', motorcycle: 'bike', boat: 'boat', train: 'train' };
export const mobileCue = (kind: string) => (MOBILE[kind] ? `amb.mobile.${MOBILE[kind]}` : '');

interface Room { zone: AmbienceZone; cues: string[]; /** Level of the fallback when the dedicated cue is missing. */ alt: number; crowd: number }
const ROOMS: Record<string, Room> = {
  mall: { zone: 'hall', cues: ['amb.room.mall', 'amb.city.hall'], alt: 1, crowd: 1 },
  museum: { zone: 'hall', cues: ['amb.room.museum', 'amb.city.hall'], alt: 0.8, crowd: 0.5 },
  conservatory: { zone: 'hall', cues: ['amb.room.conservatory', 'amb.bird.park', 'amb.bird.canopy', 'amb.city.hall'], alt: 1, crowd: 0.6 },
  waterfall: { zone: 'hall', cues: ['amb.room.waterfall', 'amb.water.fountain', 'amb.water.river'], alt: 1.3, crowd: 0.5 },
  hawker: { zone: 'hawker', cues: ['amb.room.hawker', 'amb.hawker.chatter', 'amb.crowd.murmur'], alt: 1, crowd: 0 },
  worship: { zone: 'hall', cues: ['amb.room.worship', 'amb.city.hall'], alt: 0.35, crowd: 0 },
  cafe: { zone: 'fivefoot', cues: ['amb.room.cafe', 'amb.crowd.murmur', 'amb.hawker.chatter'], alt: 0.6, crowd: 0.4 },
  station: { zone: 'station', cues: ['amb.mrt.concourse', 'amb.mrt.platform', 'amb.city.hall'], alt: 1, crowd: 0.6 },
  arena: { zone: 'hall', cues: ['amb.room.arena', 'amb.crowd.murmur', 'amb.city.hall'], alt: 0.8, crowd: 0.7 },
  shop: { zone: 'fivefoot', cues: ['amb.room.shop', 'amb.city.hall'], alt: 0.6, crowd: 0.5 },
  hall: { zone: 'hall', cues: ['amb.room.hall', 'amb.city.hall'], alt: 1, crowd: 0.6 },
};
export const VENUE_KINDS = Object.keys(ROOMS);

const VENUE_WORDS: [string, RegExp][] = [
  ['worship', /worship|temple|church|cathedral|andrew|buddha|mosque|masjid|surau|shrine|religio|chapel|synagogue|gurdwara|thian|hock|keng|mariamman|sultan|katedral|prayer|monastery/],
  ['waterfall', /waterfall|cloud.?forest|rain.?oculus|cascade/],
  ['conservatory', /conservatory|flower.?dome|glasshouse|greenhouse|garden|botanic|orchid|jewel|atrium.?garden/],
  ['hawker', /hawker|food.?(centre|center|court)|kopitiam|maxwell|chinatown.?complex|lau.?pa.?sat|market|canteen|satay/],
  ['station', /station|\bmrt\b|transit|concourse|terminal|interchange|platform/],
  ['arena', /arena|theat|stadium|concert|auditorium|esplanade|victoria|opera|cinema|sports|performance|durian/],
  ['museum', /museum|gallery|exhibit|library|\barts?\b|artscience|heritage|memorial|rotunda|peranakan|asian.?civil|archive/],
  ['cafe', /cafe|café|coffee|kopi|restaurant|bar\b|pub\b|bakery|bistro|dining|eatery|\btea|food|shophouse|diner/],
  ['mall', /mall|shoppes|shopping|plaza|retail|department|arcade|atrium/],
  ['shop', /shop|store|boutique|convenience|pharmacy|goldsmith|bank|salon|clinic|office/],
];

/** Broad category of an interior. An explicit tag wins, then `kind`, then the id and name. */
export function venueOf(id: unknown, kind?: unknown, tag?: unknown): string {
  const norm = (v: unknown) => (typeof v === 'string' ? v.toLowerCase().trim() : '');
  const t = norm(tag);
  if (t) return ROOMS[t] ? t : t.startsWith('amb.') ? t : guess(t) ?? 'hall';
  const k = norm(kind);
  return (ROOMS[k] && k !== 'hall' ? k : guess(k)) ?? guess(norm(id)) ?? 'hall';
}
const guess = (s: string) => (s ? VENUE_WORDS.find(([, re]) => re.test(s))?.[0] : undefined);
const roomOf = (v: string): Room => ROOMS[v === 'garden' ? 'conservatory' : v] ?? (v.startsWith('amb.') ? { ...ROOMS.hall, cues: [v, 'amb.city.hall'] } : ROOMS.hall);

/** Ride category from ids and labels. */
export function rideOf(text: string): string {
  const s = text.toLowerCase();
  if (/flyer|ferris|capsule|wheel|gondola|cable.?car|skyride|observation/.test(s)) return 'flyer';
  if (/boat|cruise|ferry|sampan|vessel|taxi.?river|river.?taxi|duck/.test(s)) return 'boat';
  if (/mrt|train|monorail|lrt|transit/.test(s)) return 'train';
  return '';
}

export function cityZone(c: CityFrame | undefined): AmbienceZone | undefined {
  if (!c) return undefined;
  if (c.zone) return c.zone;
  if (c.mrt === 'train') return 'underpass';
  if (c.mrt) return 'station';
  if (c.venue) return roomOf(c.venue).zone;
  if (c.rideKind === 'flyer') return 'fivefoot';
  return c.mode === 'aerial' ? 'sky' : undefined;
}

function stepCues(surface: string, indoor: boolean): string[] {
  const s = surface.toLowerCase();
  const fam = /grass|turf|lawn|dirt|soil|sand|gravel|earth|mud/.test(s) ? 'grass' : /wood|timber|plank|parquet|deck|board/.test(s) ? 'wood' : /metal|steel|grat|iron|alumin/.test(s) ? 'metal' : '';
  const hard = indoor || /tile|marble|stone|granite|terrazzo/.test(s);
  return [`step.${s}`, fam && `step.${fam}`, hard ? 'step.indoor' : '', 'step.default', 'step.indoor'].filter(Boolean);
}

/** How strongly static emitters of each family already cover the listener, 0..1. */
export interface Cover { crowd: number; room: number; flow: number; esc: number }

export class CityDirector {
  private t = 0;
  private cool = new Map<string, number>();
  private crowd = 0;
  private flow = 0;
  private snap: CityFrame | undefined;
  private age = 0;
  private nextShot = 0;
  private held = new Set<string>();

  constructor(private bank: FullBank, private rng: Rng, private race: boolean, private claim: (cue: string, gap: number) => boolean = () => true) {}

  private first(...c: string[]) { return c.find((x) => x && this.bank.cues[x]?.samples?.length) ?? ''; }
  private once(key: string, gap: number) {
    const at = this.cool.get(key);
    if (at !== undefined && this.t - at < gap) return false;
    this.cool.set(key, this.t);
    return true;
  }

  /** `taken` collects cues whose static copy should give way. */
  update(f: AFrame, cover: Cover, hour: number, loop: (id: string, cue: string, o: LoopO) => void, out: Cmd[], taken?: Set<string>) {
    this.t += f.dt;
    const c = f.city;
    if (c !== this.snap) { this.snap = c; this.age = 0; } else this.age = Math.min(1, this.age + f.dt);
    for (const e of f.ev) if (e.e.startsWith('c.')) this.event(e, f, out);
    if (!c || !f.L.length) return;
    const g = this.race ? 0.6 : 1;
    const used = new Map<string, number>();
    const L = (id: string, cue: string, level: number, o: LoopO = {}) => {
      if (!cue || level * g < 0.05) return;
      const n = used.get(cue) ?? 0;
      if (n >= (this.bank.cues[cue].maxVoices || 99)) return;
      used.set(cue, n + 1);
      loop(`city:${id}`, cue, { fade: 1.5, ...o, level: level * g });
    };
    // Outdoors the static bed leads; indoors the live one replaces it.
    const indoors = !!(c.mrt || c.venue);
    const bed = (id: string, cue: string, level: number, cov: number, o: LoopO = {}) => {
      if (!cue || used.has(cue)) return;
      if (indoors) { if (level > 0.05) { L(id, cue, level, o); taken?.add(cue); } return; }
      const on = cov < (this.held.has(id) ? 0.5 : 0.3);
      if (on) { this.held.add(id); L(id, cue, level, o); } else this.held.delete(id);
    };
    const k = 1 - Math.exp(-f.dt * 1.5);
    const room = c.venue ? roomOf(c.venue) : undefined;
    // About 0.5 people per 100 m² is a busy pavement; 6 is a packed hall.
    const want = clamp(Math.sqrt(Math.max(0, (c.crowd ?? 0) - 0.15) / 5), 0, 1);
    this.crowd += (want - this.crowd) * k;
    this.flow += (clamp(((c.flow ?? 0) - 3) / 12, 0, 1) - this.flow) * k;

    if (c.mrt === 'station') bed('room', this.first(...(c.concourse ? ['amb.mrt.concourse'] : []), 'amb.mrt.platform', 'amb.city.hall'), 1, cover.room);
    else if (room && !c.mrt) {
      const cue = this.first(...room.cues);
      bed('room', cue, cue === room.cues[0] ? 1 : room.alt, cover.room);
      if ((c.venue === 'hawker' || c.venue === 'cafe') && this.t >= this.nextShot) {
        if (this.nextShot) this.shot([c.venue === 'cafe' || this.rng.chance(0.5) ? 'amb.hawker.dishes' : this.rng.chance(0.5) ? 'amb.hawker.wok' : 'amb.hawker.cleaver'], undefined, f, out, { pan: this.rng.range(-0.7, 0.7), level: c.venue === 'cafe' ? 0.5 : 0.8 });
        this.nextShot = this.t + this.rng.range(3, c.venue === 'cafe' ? 12 : 8);
      }
    }
    if (c.esc) bed('esc', this.first('amb.mrt.escalator'), 0.8, cover.esc, { fade: 0.6 });

    const night = hour >= 19.5 || hour < 5;
    const crowdCue = c.fans ? this.first('amb.crowd.spectators', 'amb.crowd.murmur')
      : night && !indoors ? this.first('amb.crowd.night', 'amb.crowd.murmur') : this.first('amb.crowd.murmur');
    // Station and room beds already contain people.
    bed('crowd', crowdCue, this.crowd * (c.mrt ? 0.6 : room ? room.crowd : 1), cover.crowd, { fade: 2 });
    if (!indoors) bed('flow', this.first('amb.traffic.flow'), this.flow * 0.8, cover.flow, { fade: 2 });

    if (c.rideKind === 'train') {
      const sp = clamp((c.ride ?? 0) / 22, 0, 1), cab = this.first('amb.mrt.cabin');
      if (cab) L('ride', cab, 0.5 + 0.5 * sp, { rate: 0.92 + 0.12 * sp, fade: 0.8 });
      else L('ride', this.first('amb.mobile.train'), 0.3 + 0.6 * sp, { rate: 0.85 + 0.25 * sp, fade: 0.8, lp: 2500 });
    } else if (c.rideKind === 'flyer') {
      const cue = this.first('amb.ride.flyer');
      if (cue) L('ride', cue, 1, { fade: 1.5 }); else L('ride', this.first('amb.city.sky'), 0.6, { fade: 1.5, lp: 1200 });
    } else if (c.rideKind) {
      const sp = clamp((c.ride ?? 0) / 8, 0, 1);
      L('ride', this.first(`amb.ride.${c.rideKind}`, mobileCue(c.rideKind)), 0.35 + 0.65 * sp, { rate: 0.85 + 0.25 * sp, fade: 0.8 });
      if (c.rideKind === 'boat') L('lap', this.first('amb.water.river'), 0.6);
    }
    for (const m of c.mv ?? []) this.mover(m, L);
    if (c.cross) {
      const [x, y, z, go] = c.cross;
      L(go ? 'walk' : 'wait', this.first(go ? 'amb.cross.walk' : 'amb.cross.wait'), 1, { pos: [x, y, z], dop: 0, fade: 0.1 });
    }
  }

  private mover([id, kind, x, y, z, h, s]: Mover, L: (id: string, cue: string, level: number, o?: LoopO) => void) {
    const cue = this.first(mobileCue(kind));
    if (!cue) return;
    const v: V3 = [-Math.sin(h) * s, 0, -Math.cos(h) * s];
    const train = kind === 'train', sp = clamp(Math.abs(s) / (train ? 20 : kind === 'boat' ? 8 : 16), 0, 1);
    const level = train ? clamp(sp * 2.5, 0, 1) : 0.3 + 0.7 * sp;
    L(id, cue, level, { pos: [x + v[0] * this.age, y, z + v[2] * this.age], vel: v, rate: 0.88 + 0.24 * sp, fade: 0.5, dop: 0.6 });
  }

  private shot(cues: string[], p: V3 | undefined, f: AFrame, out: Cmd[], o: Placement & { delay?: number; len?: number } = {}, gap?: number) {
    const cue = this.first(...cues);
    if (!cue) return;
    const def = this.bank.cues[cue];
    if (p && !f.L.some((l) => dist(l.pos, p) < (o.radius ?? 0) + (o.range ?? def.range ?? 80))) return;
    if (!this.once(cue, gap ?? def.cooldown ?? 1)) return;
    if (cue === 'amb.crowd.cheer' && !this.claim(cue, 6)) return;
    out.push({ c: 'play', cue, ...(p ? { pos: p, dop: 0 } : {}), ...o, level: (o.level ?? 1) * (this.race ? 0.7 : 1) });
  }

  private event(e: AEvent, f: AFrame, out: Cmd[]) {
    const c = f.city, aboard = c?.mrt === 'train' && (!!e.v || (!!e.p && !!f.L[0] && dist(e.p, f.L[0].pos) < 80));
    if (c?.mrt === 'train' && !aboard && /^c\.(approach|arrive|doors|depart|gate)$/.test(e.e)) return;
    // A train is long, so its centre may be far from a listener on the same platform.
    const p = aboard ? undefined : e.p, wide = aboard ? {} : { radius: 25, range: 70 };
    switch (e.e) {
      case 'c.approach': this.shot(['amb.mrt.arrive'], p, f, out, wide); break;
      case 'c.arrive':
        if (!e.o && !aboard) this.shot(['amb.mrt.arrive'], p, f, out, wide);
        this.shot(['amb.mrt.chime'], undefined, f, out, { level: 0.8 });
        break;
      case 'c.doors': this.shot([e.l ? 'amb.mrt.doors.open' : 'amb.mrt.doors.close', 'amb.mrt.doors'], p, f, out, wide); break;
      case 'c.depart': if (!aboard) this.shot(['amb.mrt.depart'], p, f, out, wide); break;
      case 'c.gate': this.shot(['amb.mrt.gate'], e.p, f, out, { radius: 3, range: 25 }, 0.8); break;
      case 'c.cheer': if (!c?.mrt) this.shot(['amb.crowd.cheer'], e.p, f, out, { radius: 20, range: 80, level: clamp(0.5 + (e.v ?? 10) / 40, 0.5, 1) }, 6); break;
      case 'c.avoid': this.shot(['amb.crowd.avoid', 'amb.crowd.gasp'], e.p, f, out, { range: 40 }, 3); break;
      // Only the opening sweep; the walk loop carries the rest.
      case 'c.cross': this.shot(['amb.cross.go'], e.p, f, out, { range: 40, len: 0.8 }, 10); break;
      case 'c.honk': this.shot([e.s === 'bus' ? 'amb.traffic.honk.bus' : '', 'amb.traffic.honk', 'amb.traffic.horn'], e.p, f, out, { range: 80 }, 2); break;
      case 'c.busstop': this.shot(['amb.traffic.airbrake', 'amb.traffic.bus'], e.p, f, out, { radius: 10, range: 60 }, 6); break;
      case 'c.collide': {
        const v = clamp(e.v ?? 0.5, 0, 1);
        if (v > 0.05) this.shot([v > 0.5 ? 'hit.bump.heavy' : 'hit.bump.light'], undefined, f, out, { level: 0.6 + 0.4 * v }, 0.4);
        break;
      }
      case 'c.step': this.shot(stepCues(e.s ?? '', !!e.l), undefined, f, out, { level: clamp(0.5 + (e.v ?? 2) / 8, 0.5, 1) }, 0.15); break;
      case 'c.land': if ((e.v ?? 0) > 3) this.shot(['step.land', ...stepCues(e.s ?? '', !!f.city?.venue || !!f.city?.mrt)], undefined, f, out, { level: 1.3 }, 0.3); break;
      case 'c.interact': {
        const own = this.first('ui.interact');
        this.shot([own || 'ui.select'], undefined, f, out, { level: own ? 1 : 0.6 }, 0.2);
        break;
      }
    }
  }
}
