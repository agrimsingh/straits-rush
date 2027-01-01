// Singapore Flyer capsule ride in free roam. `?mode=freeroam&walk=singapore-flyer[&flyer=<stop>][&flyerpace=real]`.
import type { Vec3 } from '../../../../core/math';
import type { GameSystem, RawInput, WorldContext } from '../../../../core/world-types';
import type { ExploreService } from '../../../../explore/api';
import { worldClock } from '../../../../sim/world';
import type { CrowdHandle, CrowdsService } from '../../../crowds/api';
import { WheelDrive, type WheelInstance } from './drive';
import { HUB, LANDMARK, type GroundProbe } from './ground';
import { RideHud } from './hud';
import { BENCH, type Passenger } from './layout';
import type { BoardMarker } from './marker';
import { FlyerRide, type RideHost } from './ride';
import { phaseOf, stopById, timeLeft } from './route';
import type { CabinView } from './view';

interface Landmarks {
  mover?(id: string, name: string, t: number, i: number): { elements: number[] } | null;
  setHidden?(id: string, part: string, on: boolean): void;
  instances?: Map<string, WheelInstance>;
}
interface Ui { capturing?: boolean; announce?(t: string, sub?: string): void; toast?(t: { text: string; sub?: string; duration?: number }): void }

export default (): GameSystem => {
  let ctx: WorldContext;
  let ride: FlyerRide | null = null, ex: ExploreService | null = null;
  let view: CabinView | null = null, job: Promise<void> | null = null, abort: AbortController | null = null;
  let hud: RideHud | null = null, crowd: CrowdHandle | null = null;
  let idle = 0, grace = 0, litAt = 0, phaseWas = '';
  let wheel: WheelDrive | null = null;
  let marker: BoardMarker | null = null, marking = false, settled = false;
  let aboard: [Passenger[], number] | null = null, people: RideHost['people'] | null = null;

  const svc = <T>(n: string) => ctx.services.get<T>(n);
  const unload = () => { abort?.abort(); abort = null; job = null; view?.dispose(); view = null; };
  const load = () => {
    if (view) return Promise.resolve();
    if (job) return job;
    const a = (abort = new AbortController());
    job = ctx.track(import('./view').then((m) => m.buildView(ctx, a.signal)).then((v) => {
      if (a.signal.aborted) { v.dispose(); throw new Error('aborted'); }
      view = v; job = null;
    }, (e) => { if (abort === a) job = null; throw e; }));
    return job;
  };

  const stop = () => {
    ride?.dispose(); ride = null; ex = null;
    crowd?.release(); crowd = null; aboard = people = null;
    hud?.dispose(); hud = null;
    marker?.dispose(); marker = null; marking = settled = false;
    wheel = null;
    unload();
  };
  const dropMarker = () => { marker?.dispose(); marker = null; marking = false; };
  const showMarker = (time: number) => {
    if (!ride || !ex) return;
    const c = ctx.camera.position, d = Math.hypot(c.x - HUB.x, c.z - HUB.z);
    if (d > 450) { if (marking) dropMarker(); return; }
    if (!marking) {
      marking = true;
      const r = ride;
      void import('./marker').then((m) => {
        if (ride !== r || !marking || marker) return;
        marker = new m.BoardMarker(); marker.mesh.visible = false; ctx.cityRoot.add(marker.mesh);
      }).catch((e) => console.warn('[flyer-ride] marker', e));
    }
    if (!marker) return;
    if (!settled && d < 200) { settled = true; ride.settleHome(); }
    marker.mesh.visible = !ride.riding && ctx.params.hud;
    if (marker.mesh.visible) marker.update(ride.home.pos, time, Math.min(1, (450 - d) / 100));
  };

  return {
    id: 'flyer-ride', order: 5, inSandbox: false,
    init(c) {
      ctx = c;
      c.services.provide('flyerRide', {
        state: () => ride && { riding: ride.riding, busy: ride.busy, index: ride.index, progress: ride.progress, height: ride.height, next: ride.next.id, pos: { x: ride.cabin.frame.x, y: ride.cabin.frame.y, z: ride.cabin.frame.z }, heading: ride.cabin.frame.heading, loaded: !!view, fast: ride.pace.fast, rate: ride.pace.rate, time: ride.time, docked: ride.docked, home: { ...ride.home.pos } },
        board: (s?: string) => ride?.board(s), skip: (s?: string) => ride?.skip(stopById(s)), leave: () => ride?.leave(), pace: () => ride?.togglePace(),
        advance: (s: number) => { if (ride?.riding) { ride.pace.offset += s; ride.pace.wait = 0; } },
        toWorld: (x: number, y: number, z: number) => ride?.cabin.frame.at(x, y, z),
        stats: () => view?.stats() ?? null,
        visible: (on: boolean) => { if (view) view.root.visible = on; crowd?.setVisible?.(on); },
      });
    },
    onRaceStart(race) {
      stop();
      const e = svc<ExploreService>('explore');
      if (!e?.active || typeof e.addSpace !== 'function' || typeof e.addDestination !== 'function') return;
      ex = e;
      const probe: GroundProbe = {
        ground: (x, z) => ctx.world.groundHeight(x, z),
        floorAt: (p, s) => e.floorAt(p, s),
        blocked: (p, r) => {
          if (e.wallAt) return (e.wallAt(p, r)?.depth ?? 0) > 0.01;
          return !!race.track.wallAt(p, r);
        },
      };
      const tier = ctx.quality.tier;
      wheel = new WheelDrive(() => svc<Landmarks>('landmarks')?.instances?.get(LANDMARK), tier === 'ultra' ? 'high' : tier);
      const say = (text: string, sub?: string) => { const ui = svc<Ui>('ui'); if (ui?.toast) ui.toast({ text, sub, duration: 3.5 }); else e.notify(text, 4); hud?.wake(); };
      const host: RideHost = {
        clock: worldClock, probe, load,
        mover: (i, t) => svc<Landmarks>('landmarks')?.mover?.(LANDMARK, 'capsule', t, i)?.elements ?? null,
        hide: (i, on) => svc<Landmarks>('landmarks')?.setHidden?.(LANDMARK, `capsule:${i}`, on),
        canDrive: () => !!wheel?.available(worldClock()),
        release: () => wheel?.release(worldClock()),
        say,
        prepare: (p) => Promise.resolve(e.prepare?.(p)).catch(() => null),
        place: () => { if (ride) view?.place(ride.cabin.frame); },
        show: (on) => {
          if (ride && on) view?.place(ride.cabin.frame);
          view?.show(on);
          if (on) hud ??= new RideHud(ctx.ui); else { hud?.dispose(); hud = null; }
        },
        people: (list: Passenger[] | null, seed) => {
          crowd?.release(); crowd = null;
          aboard = list ? [list, seed] : null; litAt = ctx.env.night;
          const cr = svc<CrowdsService>('crowds');
          if (!list || !cr || !view) return false;
          try {
            crowd = cr.place({
              id: 'interiors:flyer-cabin', owner: 'interiors', count: list.length, fixedCount: true, style: 'tourist', indoor: true, seed: 31 + seed * 7,
              parent: view.root, radius: 400,
              spots: list.map((p) => ({ pos: { x: p.x, y: 0, z: p.z }, heading: p.heading, pose: p.pose, style: p.style, pinned: true, ...(p.seat ? { seatHeight: BENCH.h } : {}) })),
              lighting: view.fill(),
            });
            return true;
          } catch (err) { console.warn('[flyer-ride] crowds', err); return false; }
        },
        arrived: (s, h, first) => {
          const ui = svc<Ui>('ui'), sub = s?.id === 'deck' ? s.view : `${Math.round(h)} m · ${s?.view ?? ''}`;
          hud?.wake(first ? 9 : 5);
          if (first) { if (ui?.announce) ui.announce('Singapore Flyer', sub); else e.notify(`Singapore Flyer · ${Math.round(h)} m`); }
          else if (s) { if (ui?.toast) ui.toast({ text: s.name, sub, duration: 3 }); else e.notify(s.name); }
        },
        cut: () => svc<{ pipeline?: { post?: { resetHistory?(): void } } }>('render')?.pipeline?.post?.resetHistory?.(),
      };
      people = host.people;
      ride = new FlyerRide(e, host, stopById(ctx.params.raw.get('flyer'))?.id ?? null, ctx.params.raw.get('flyerpace') !== 'real');
    },
    update(f) {
      if (!ride || !ex) return;
      ride.update();
      showMarker(f.time);
      if (!ride.riding) {
        // Keep the cabin briefly for a second ride.
        if (view && !ride.busy && (idle += f.dt) > 30) { idle = 0; unload(); }
        return;
      }
      idle = 0;
      const p = ride.progress, h = ride.height, phase = phaseOf(p);
      const left = ride.pace.arrived ? '' : timeLeft(ride.secondsLeft, ride.pace.fast);
      view?.update(ride.index, p, h, phase, left, f.dt);
      if (phase !== phaseWas) { if (phaseWas && ride.pace.fast) hud?.wake(4); phaseWas = phase; }
      if (crowd && aboard && Math.abs(ctx.env.night - litAt) > 0.25) people?.(...aboard);
      if (!hud) return;
      const frozen = ctx.game.paused || !!svc<Ui>('ui')?.capturing;
      grace = frozen ? 0.25 : Math.max(0, grace - f.dt);
      const raw = (ctx.game as { rawOverride?: RawInput | null }).rawOverride;
      const k = hud.poll(raw ? raw.keys : null);
      if (k && grace <= 0 && !ride.busy) {
        if (k === 'leave') void ride.leave();
        else if (k === 'skip') void ride.skip();
        else if (k === 'back') void ride.back();
        else ride.togglePace();
      }
      const on = ctx.params.hud && !frozen;
      hud.show(on);
      if (on) hud.set({ height: h, progress: p, line: left ? `${phase} · ${left} left` : phase, next: ride.next.to, pad: ex.input().gamepad, busy: ride.busy, fast: ride.pace.fast, canPace: ride.canPace }, f.dt);
    },
    lateUpdate() {
      if (ride?.riding && ride.pace.offset !== 0) wheel?.drive(ride.time, ctx.env.night, ctx.env.wetness);
    },
    onRaceEnd: stop,
    dispose: stop,
  };
};
