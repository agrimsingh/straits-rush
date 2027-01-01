import * as THREE from 'three';
import type { FrameInfo, RaceSession, WorldContext } from '../../../core/world-types';
import type { DrawnVisitor, TrafficVehicle } from '../api';
import { CLASSES } from '../sim/classes';
import type { Clearance } from '../sim/clearance';
import type { FleetRenderer, LifeFrame, RoadHost, RoadInstance, VehicleView } from '../sim/shared';
import { KartContact } from './collide';
import { DebugLanes, debugFleet } from './debugView';
import { loadNet, loadParking, loadRoutes } from './load';
import { Parking } from './parking';
import { STAGED_ID_BASE, staged } from './staged';
import { DT, angDiff, turnSign, TrafficSim, type Veh } from './sim';

export async function createRoad(ctx: WorldContext, root: THREE.Group, host: RoadHost): Promise<RoadInstance | null> {
  const q = ctx.params.raw, debug = q.get('trafficDebug') === '1';
  if (!host.fleet && !debug) return null;
  const netP = loadNet(ctx.world, q.get('trafficSource') === 'geo');
  const [net, fleet] = await Promise.all([netP.then(async (n) => (n ? { n, routes: await loadRoutes(n) } : null)), host.fleet ? host.fleet.create(ctx, root) : Promise.resolve<FleetRenderer>(debugFleet(root))]);
  if (!net) { fleet.dispose(); return null; }
  const parking = new Parking(q.get('trafficParking') === '0' ? [] : loadParking(net.n, net.routes));
  return new Road(ctx, root, host, new TrafficSim(net.n, host.seed), fleet, net.routes, parking, debug);
}

const pos = (v: Veh) => ({ x: v.x, y: v.y, z: v.z });

class Road implements RoadInstance {
  private views: VehicleView[] = [];
  private live = 0;
  private acc = 0;
  private seeded = false;
  private contact: KartContact;
  private race: RaceSession | null = null;
  private lanes: DebugLanes | null;
  private cap: number;
  private frustum = new THREE.Frustum(); private mat = new THREE.Matrix4(); private sphere = new THREE.Sphere(new THREE.Vector3(), 6);
  private ms = 0;
  private yOff: number;

  constructor(private ctx: WorldContext, root: THREE.Group, host: RoadHost, readonly sim: TrafficSim, private fleet: FleetRenderer, routes: TrafficSim['routes'], private parking: Parking, debug: boolean) {
    const q = ctx.params.raw;
    sim.routes = routes;
    sim.density = Number(q.get('trafficDensity') ?? 1) || 1;
    this.cap = Number(q.get('trafficMax') ?? 220) || 220;
    this.yOff = Number(q.get('trafficY') ?? 0);
    if (q.get('trafficBuses') === '0') sim.routes = [];
    fleet.setDestinations?.(routes.map((r) => ({ route: r.no, destination: r.dest, operator: r.op })));
    this.lanes = debug ? new DebugLanes(sim.net, root) : null;
    sim.events = {
      honk: (v) => host.emit('traffic:honk', { pos: pos(v), kind: v.C.kind, id: v.id }),
      busStop: (v, c) => host.emit('traffic:busStop', { pos: pos(v), route: v.route!.no, stop: c.stop.code, name: c.stop.name, id: v.id }),
    };
    sim.visible = (x, z) => { this.sphere.center.set(x, this.sphere.center.y, z); return this.frustum.intersectsSphere(this.sphere); };
    this.contact = new KartContact(sim, (v, strength, x, y, z) => {
      host.emit('traffic:collide', { pos: { x, y, z }, kind: v.C.kind, strength, id: v.id });
      if (v.honk <= 0) { v.honk = 6; host.emit('traffic:honk', { pos: pos(v), kind: v.C.kind, id: v.id }); }
    });
    this.contact.parking = parking;
  }
  private clear: Clearance | null = null;
  setClearance(c: Clearance) {
    if (this.clear && this.clear.empty && c.empty) return;
    if (!this.clear || !this.clear.sameBase(c)) this.seeded = false;
    this.clear = c; this.sim.setClearance(c); this.parking.reset();
  }
  setRace(r: RaceSession | null) {
    if (this.race) delete this.race.sim.services.traffic;
    this.race = r && r.sim.config.mode === 'freeroam' ? r : null;
    if (this.race) this.race.sim.services.traffic = this.contact;
  }
  update(f: FrameInfo, life: LifeFrame) {
    let t0 = performance.now();
    const sim = this.sim, cam = this.ctx.camera;
    const k = life.scale * (life.racing ? 0.75 : 1), sk = Math.min(1.5, Math.max(0.8, Math.sqrt(life.scale)));
    sim.cap = Math.min(600, Math.round(this.cap * k));
    // Races and raised viewpoints see further, so trade nearby side streets for distant main roads.
    const wide = life.racing || cam.position.y > 45;
    sim.radius = (wide ? 300 : 380) * sk;
    sim.reach = life.scale < 0.8 ? 0 : (wide ? 750 : 560) * Math.min(1.1, sk);
    cam.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.mat.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    this.sphere.center.y = life.focus.y;
    const jumped = Math.hypot(life.focus.x - sim.fx, life.focus.z - sim.fz) > 250;
    const dc = Math.abs(life.clock - sim.clock), clockJump = Math.min(dc, 86400 - dc) > 900;
    sim.clock = life.clock; sim.player = life.player;
    this.contact.enabled = !this.ctx.game.traversal;
    if (!this.seeded || jumped || clockJump) {
      // Warm-up ends aligned with the world clock.
      sim.sigOff = life.time - (sim.t + 10);
      const ev = sim.events; sim.events = {};
      sim.populate(life.focus.x, life.focus.z, 10);
      sim.events = ev; sim.sigOff = life.time - sim.t;
      this.seeded = true; this.acc = 0; this.parking.reset(); t0 = performance.now();
    } else {
      sim.fx = life.focus.x; sim.fz = life.focus.z;
      this.acc = Math.min(this.acc + f.dt, 0.25);
      while (this.acc >= DT) { sim.step(); this.acc -= DT; sim.sigOff = life.time - this.acc - sim.t; }
    }
    const al = this.acc / DT;
    this.contact.alpha = al;
    this.contact.veil = life.veil ?? null;
    this.lanes?.update(sim.fx, sim.fz, life.time);
    let n = 0;
    const V = this.views;
    for (let i = 0; i < sim.cars.length; i++) {
      const v = sim.cars[i];
      if (!v.alive) continue;
      const o = V[n] ?? (V[n] = {} as VehicleView); n++;
      o.id = v.id; o.cls = v.cls; o.seed = v.seed;
      o.x = v.px + (v.x - v.px) * al; o.y = v.py + (v.y - v.py) * al + this.yOff; o.z = v.pz + (v.z - v.pz) * al;
      o.heading = v.ph + angDiff(v.h - v.ph) * al; o.pitch = v.pitch;
      o.odometer = v.podo + (v.odo - v.podo) * al;
      const lat = v.v * v.v * v.curv, two = v.C.kind === 'rider';
      o.roll = two ? -Math.max(-0.45, Math.min(0.45, Math.atan(lat / 9.8))) : Math.max(-0.05, Math.min(0.05, lat * 0.012));
      o.dive = two ? 0 : v.dive * (v.route ? 0.006 : 0.012);
      o.steer = Math.max(-0.6, Math.min(0.6, Math.atan(v.curv * v.C.wheelbase)));
      o.speed = v.v; o.brake = v.brake; o.fade = v.fade; o.parked = false;
      if (life.veil) { o.fade *= life.veil(o.x, o.y, o.z, v.C.length); if (o.fade <= 0) { n--; continue; } }
      let ind = v.signal;
      if (!ind) {
        if (v.stun > 0) ind = 2;
        else if (v.link.mv) ind = v.link.mv.j.minor ? 0 : turnSign(v.link.mv);
        else if (v.plan[0] && v.link.len - v.s < 40 + v.v * 2) ind = turnSign(v.plan[0].mv!);
      }
      o.indicator = ind;
      if (v.shown) {
        o.route = v.shown.no; o.destination = v.shown.dest; o.operator = v.shown.op;
        o.doors = v.dwell > 0 ? Math.max(0, Math.min(1, (v.dwellMax - v.dwell) / 1, (v.dwell - 0.3) / 1)) : 0;
        if (v.dwell > 0 && v.dwell < 2.5) o.indicator = -1;
      } else if (o.route !== undefined) { o.route = o.destination = o.operator = undefined; o.doors = undefined; }
    }
    this.live = n;
    this.parking.update(sim.fx, sim.fz, 260, Math.min(600 - n, Math.round(70 * k)), life.clock, this.clear);
    for (const b of this.parking.live) {
      if (life.veil && life.veil(b.x, b.y, b.z, CLASSES[b.cls]?.length ?? 5) < 1) continue;
      const o = V[n] ?? (V[n] = {} as VehicleView); n++;
      o.id = b.id; o.cls = b.cls; o.seed = b.seed; o.x = b.x; o.y = b.y + this.yOff; o.z = b.z; o.heading = b.h; o.pitch = b.pitch;
      o.odometer = o.roll = o.dive = o.steer = o.speed = o.brake = o.indicator = 0; o.fade = 1; o.parked = true;
      o.route = o.destination = o.operator = o.doors = undefined;
    }
    let sid = STAGED_ID_BASE;
    for (const list of staged) for (const b of list) {
      const id = sid++;
      if (n >= 600 || (b.x - sim.fx) ** 2 + (b.z - sim.fz) ** 2 > 260 * 260) continue;
      // Give way to live traffic passing through the same spot.
      let busy = false;
      for (const v of sim.cars) if (v.alive && (v.x - b.x) ** 2 + (v.z - b.z) ** 2 < 36) { busy = true; break; }
      if (busy) continue;
      const o = V[n] ?? (V[n] = {} as VehicleView); n++;
      o.id = id; o.cls = b.cls; o.seed = b.seed; o.x = b.x; o.y = b.y + this.yOff; o.z = b.z; o.heading = b.h; o.pitch = 0;
      o.odometer = o.roll = o.dive = o.steer = o.speed = o.indicator = 0; o.fade = 1; o.parked = !b.waiting; o.brake = b.waiting ? 1 : 0;
      o.route = o.destination = o.operator = o.doors = undefined;
    }
    this.ms += (performance.now() - t0 - this.ms) * 0.05;
    this.fleet.draw(V, n, f, life);
  }
  near(x: number, z: number, r: number, kind?: string): TrafficVehicle[] {
    const out: TrafficVehicle[] = [];
    for (const v of this.sim.cars) {
      if (!v.alive || (kind && v.C.kind !== kind) || (v.x - x) ** 2 + (v.z - z) ** 2 > r * r) continue;
      const t: TrafficVehicle = { id: v.id, kind: v.C.kind, pos: pos(v), heading: v.h, speed: v.v, length: v.C.length, width: v.C.width, height: v.C.height, braking: v.brake > 0.5, variant: v.C.id };
      if (v.route) { t.route = v.route.no; t.nextStop = v.route.calls[v.ci]?.stop.code; }
      out.push(t);
    }
    return out;
  }
  forEachDrawn(x: number, z: number, r: number, visit: DrawnVisitor) {
    for (let i = 0; i < this.live; i++) {
      const o = this.views[i], c = CLASSES[o.cls];
      if (!c || o.fade <= 0 || (o.x - x) ** 2 + (o.z - z) ** 2 > r * r) continue;
      visit(o.id, o.x, o.y, o.z, o.heading, o.pitch || 0, c.length, c.width, c.height, o.speed);
    }
  }
  occupied(a: THREE.Vector3Like, b: THREE.Vector3Like, h: number, s: number) { return this.sim.occupied(a, b, h, s); }
  yieldTo(_id: string, a: THREE.Vector3Like, b: THREE.Vector3Like) { return this.sim.yieldTo(a, b); }
  stats() {
    let buses = 0; for (const v of this.sim.cars) if (v.route) buses++;
    return { source: this.sim.net.src.name, cars: this.sim.cars.length, buses, parked: this.parking.live.length, routes: this.sim.routes.length, cpuMs: +this.ms.toFixed(3), ...this.sim.stats, ...this.fleet.stats?.() };
  }
  dispose() { this.setRace(null); this.fleet.dispose(); this.sim.clear(); }
}
