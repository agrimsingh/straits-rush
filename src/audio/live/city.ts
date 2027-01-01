/** Samples the optional transit, crowds, traffic, interiors and explore services for the audio driver. */
import { q3, v3 } from '../drive/adapt';
import { LIVE_BOATS, LIVE_CROWDS, LIVE_ROAD, LIVE_SIGNALS, LIVE_TRANSIT, mobileCue, rideOf, venueOf } from '../drive/city';
import type { AEvent, CityFrame, Mover } from '../drive/frame';
import type { V3 } from '../mix/commands';
import type { Loose } from './ui';

const r1 = (x: number) => (Number.isFinite(x) ? Math.round(x * 10) / 10 : 0);
const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const safe = <T>(fn: () => T, d: T): T => { try { return fn() ?? d; } catch { return d; } };

export class CityBridge {
  private offs: (() => void)[] = [];
  private snap: CityFrame | undefined;
  private wait = 0;
  private slow = 0;
  private has = 0;
  private venue: any = null;
  private venues = new Map<string, any>();
  private label = '';
  private plat = new Map<string, boolean>();
  private train: string | null = null;
  private coming = new Set<string>();
  private clock = 0;
  private approached = -99;
  private kept = new Set<string>();
  private rideHint = '';
  private fans = 0;
  private cross: CityFrame['cross'];
  private crossId = -1;
  /** Velocity of the listener when off the kart. */
  vel: V3 | null = null;

  constructor(private io: Loose, private emit: (e: AEvent) => void, steps = true) {
    const on = (t: string, f: (e: any) => void) => this.offs.push(io.on(t, (e) => { try { f(e ?? {}); } catch { /* isolate */ } }));
    const tr = (e: string, x: any, more: Partial<AEvent> = {}) => this.emit({ e, p: q3(v3(x.pos)), ...(x.train && x.train === this.train ? { v: 1 } : {}), ...more });
    on('transit:arrive', (x) => { tr('c.arrive', x, this.clock - this.approached < 15 ? { o: 1 } : {}); });
    on('transit:doors', (x) => tr('c.doors', x, { l: x.open ? 1 : 0 }));
    on('transit:depart', (x) => tr('c.depart', x));
    on('transit:gate', (x) => tr('c.gate', x));
    on('transit:location', () => { this.wait = 0; });
    on('crowds:cheer', (x) => this.emit({ e: 'c.cheer', p: q3(v3(x.pos)), v: x.count }));
    on('crowds:avoid', (x) => this.emit({ e: 'c.avoid', p: q3(v3(x.pos)), v: x.strength }));
    on('traffic:honk', (x) => this.emit({ e: 'c.honk', p: q3(v3(x.pos)), s: String(x.kind ?? '') }));
    on('traffic:busStop', (x) => this.emit({ e: 'c.busstop', p: q3(v3(x.pos)) }));
    on('traffic:collide', (x) => this.emit({ e: 'c.collide', v: x.strength }));
    on('interiors:enter', (x) => { this.venue = { ...x, id: String(x.id) }; this.venues.delete(String(x.id)); this.wait = 0; });
    on('interiors:leave', (x) => { if (this.venue?.id === String(x.id)) this.venue = null; this.wait = 0; });
    on('explore:mode', () => { this.wait = 0; });
    if (steps) on('explore:step', (x) => this.emit({ e: 'c.step', s: String(x.surface ?? ''), v: r1(x.speed), l: x.indoor > 0.5 ? 1 : 0 }));
    on('explore:land', (x) => this.emit({ e: 'c.land', v: r1(x.impact), s: String(x.surface ?? '') }));
    on('explore:interact', (x) => { this.rideHint = String(x.id ?? ''); this.emit({ e: 'c.interact' }); });
  }

  reset() { this.snap = undefined; this.wait = this.slow = 0; this.has = 0; this.venue = null; this.train = null; this.coming.clear(); this.approached = -99; this.kept.clear(); this.vel = null; this.rideHint = ''; this.label = ''; this.venues.clear(); this.plat.clear(); this.cross = undefined; this.crossId = -1; }

  /** `traversal` is the id of whatever currently carries the camera. */
  sample(ear: V3, dt: number, race: boolean, traversal = ''): CityFrame | undefined {
    this.clock += dt;
    if ((this.wait -= dt) > 0) return this.snap;
    const step = 0.2;
    this.wait = step; this.slow -= step;
    const c: CityFrame = {};
    const [x, y, z] = ear;
    const cand: [number, Mover][] = [];
    const add = (id: string, kind: string, o: any, reach: number) => {
      if (!mobileCue(kind)) return;
      const p = v3(o.pos), d = dist(p, ear);
      if (d > reach) return;
      cand.push([d - (this.kept.has(id) ? 10 : 0), [id, kind, r1(p[0]), r1(p[1]), r1(p[2]), Math.round((o.heading || 0) * 100) / 100, r1(o.speed || 0)]]);
    };

    this.vel = null;
    let feet = y - 1.2, space = '', pvel = 0;
    const ex = this.io.get('explore');
    if (ex?.active && (ex.mode === 'kart' || ex.mode === 'foot')) { const pr = safe<any>(() => ex.prompt?.(), null); if (pr) this.label = `${pr.id} ${pr.label ?? ''}`; }
    if (ex?.active && ex.mode && ex.mode !== 'kart') safe(() => {
      const pl = ex.player();
      c.mode = ex.mode; feet = pl.pos.y; this.vel = q3(v3(pl.vel)); space = String(pl.space ?? '');
      pvel = r1(Math.hypot(pl.vel.x, pl.vel.y ?? 0, pl.vel.z));
      if (ex.mode === 'foot' && ex.floorAt?.(pl.pos, 0.5)?.flow) c.esc = 1;
      if (ex.mode === 'ride' || pl.carrier) {
        // The explorer keeps the ride's own traversal private.
        const own = ex.rideT ?? ex.currentRide ?? {};
        const hint = ex.mode === 'ride' ? `${this.rideHint} ${this.label} ${ex.rideO?.leaveLabel ?? ''}` : '';
        let kind = own.audio ?? ex.rideO?.audio ?? (rideOf(`${own.id ?? ''} ${pl.carrier ?? ''} ${traversal}`) || rideOf(hint));
        if (!kind && ex.mode === 'ride' && feet < 12 && safe(() => this.io.get('roads')?.isWater?.(pl.pos.x, pl.pos.z), false)) kind = 'boat';
        if (kind) { c.rideKind = String(kind); c.ride = pvel; }
      }
    }, undefined);

    const ins = this.io.get('interiors');
    if (!race) {
      const cur = safe<any>(() => ins?.current?.(), null);
      const id = cur && typeof cur === 'object' ? cur.id : cur ?? (ins?.current ? null : this.venue?.id);
      if (id) {
        const key = String(id);
        let v = this.venues.get(key);
        if (!v) {
          const info = { ...(safe<any>(() => ins.list().find((q: any) => q.id === id), null) ?? {}), ...(this.venue?.id === key ? this.venue : {}), ...(typeof cur === 'object' ? cur : {}) };
          const tag = info.audio && typeof info.audio === 'object' ? info.audio : { kind: info.audio ?? info.audioKind };
          v = { kind: venueOf(`${key} ${info.name ?? ''}`, info.kind, tag.kind ?? tag.cue), zone: tag.zone ?? info.audioZone };
          this.venues.set(key, v);
        }
        c.venue = v.kind;
        if (typeof v.zone === 'string') c.zone = v.zone;
      } else {
        // Walk spaces can be tagged `audio:<kind>:<name>`.
        const m = /(?:^|[:/])audio:([a-z.]+)/.exec(space);
        if (m) c.venue = venueOf('', '', m[1]);
      }
    }

    const ts = this.io.get('transit');
    if (ts && typeof ts.trains === 'function') safe(() => {
      const w = race ? null : ts.where?.();
      this.train = w?.train ?? null;
      if (w && (w.train || w.level === 'train')) c.mrt = 'train';
      else if (w?.station && w.level) c.mrt = 'station';
      if (c.mrt) this.has |= LIVE_TRANSIT; else this.has &= ~LIVE_TRANSIT;
      if (c.mrt === 'train') { c.rideKind = 'train'; c.ride = pvel; }
      const trains: any[] = ts.trains();
      if (c.mrt === 'station') {
        // A level is a concourse until a train is seen running at its height.
        const key = `${w.station}/${w.level}`;
        let plat = this.plat.get(key);
        if (!plat) {
          plat = /plat/i.test(w.level) || trains.some((t) => Math.abs((t.pos?.y ?? -1e9) - feet) < 3.5 && Math.hypot(t.pos.x - x, t.pos.z - z) < 400);
          if (plat || trains.length) this.plat.set(key, plat);
        }
        if (w.area === 'concourse' || /concourse|ticket/i.test(w.level) || (plat === false && w.area !== 'platform')) c.concourse = 1;
      }
      for (const t of trains) {
        if (this.train && t.id === this.train) { c.ride = r1(t.speed || 0); continue; }
        if (c.mrt === 'train') continue;
        // Underground trains stay inaudible from the street, and the reverse.
        const dy = Math.abs((t.pos?.y ?? 0) - y);
        if (dy < (c.mrt ? 5 : 10)) add(`t${t.id}`, 'train', t, 160);
        // `transit:arrive` fires once the train has stopped, so start the approach early.
        const id = String(t.id);
        if (c.mrt === 'station' && dy < 5 && t.speed > 2 && !t.dwelling && t.next === w.station && !this.coming.has(id)) {
          const dx = x - t.pos.x, dz = z - t.pos.z, d = Math.hypot(dx, dz);
          if (d < Math.max(60, t.speed * 7) && -Math.sin(t.heading) * dx - Math.cos(t.heading) * dz > 0) {
            if (this.coming.size > 32) this.coming.clear();
            this.coming.add(id); this.approached = this.clock;
            this.emit({ e: 'c.approach' });
          }
        }
      }
    }, undefined);

    const cr = this.io.get('crowds');
    if (cr && typeof cr.densityAt === 'function') safe(() => {
      const R = race ? 40 : 20;
      const d = cr.densityIn ? cr.densityIn(x, feet, z, R, race ? 8 : 3) : cr.densityAt(x, z, R);
      this.has |= LIVE_CROWDS;
      if (d > 0.05) {
        c.crowd = r1(d);
        if (this.slow <= 0 && cr.near) {
          const ppl: any[] = cr.near(x, feet, z, R, 8);
          if (ppl.some((p) => p.pose === 'pray' || p.pose === 'kneel')) this.fans = -1;
          else this.fans = ppl.filter((p) => p.pose === 'cheer' || p.pose === 'clap').length > ppl.length / 3 ? 1 : 0;
        }
        if (this.fans < 0) delete c.crowd; else if (this.fans) c.fans = 1;
      }
    }, undefined);

    const tf = this.io.get('traffic');
    if (tf && typeof tf.near === 'function' && !c.mrt && !c.venue) safe(() => {
      let n = 0;
      for (const v of tf.near(x, z, 110)) {
        const water = v.kind === 'boat' || v.kind === 'ship';
        this.has |= water ? LIVE_BOATS : LIVE_ROAD;
        if (!water) n++;
        if (v.kind !== 'ship') add(`v${v.id}`, v.kind, v, water ? 110 : 70);
      }
      if (n) c.flow = n;
    }, undefined);

    const roads = !race && !c.mrt && !c.venue ? this.io.get('roads') : null;
    if (roads?.walksIn && roads.walkSignal) {
      if (this.slow <= 0) safe(() => {
        const R = 35;
        let best = R, pick: CityFrame['cross'], id = -1;
        for (const w of roads.walksIn({ minX: x - R, minZ: z - R, maxX: x + R, maxZ: z + R })) {
          if (w.crossing === undefined || w.pts.length < 6) continue;
          for (const i of [0, w.pts.length - 3]) {
            const q: V3 = [w.pts[i], w.pts[i + 1] + 2, w.pts[i + 2]], d = dist(q, ear);
            if (d >= best) continue;
            const st = roads.walkSignal(w.id);
            if (!st) break;
            best = d; id = w.id; pick = [r1(q[0]), r1(q[1]), r1(q[2]), st.state === 'red' ? 0 : 1];
          }
        }
        if (pick) {
          this.has |= LIVE_SIGNALS;
          if (pick[3] && id === this.crossId && this.cross && !this.cross[3]) this.emit({ e: 'c.cross', p: [pick[0], pick[1], pick[2]] });
        }
        this.cross = pick; this.crossId = id;
      }, undefined);
      if (this.cross) c.cross = this.cross;
    }

    if (this.slow <= 0) this.slow = 1;
    if (this.has) c.has = this.has;
    cand.sort((a, b) => a[0] - b[0]);
    const mv = cand.slice(0, race ? 2 : 4).map((q) => q[1]);
    this.kept = new Set(mv.map((m) => m[0]));
    if (mv.length) c.mv = mv;
    return (this.snap = Object.keys(c).length ? c : undefined);
  }
  dispose() { for (const o of this.offs.splice(0)) o(); }
}
