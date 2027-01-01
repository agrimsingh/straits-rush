import * as THREE from 'three';
import type { GameSystem } from '../../../core/world-types';
import type { TimedSimEvent } from '../../../sim/events';
import { defaultAnchors } from '../../../vehicles/core/proxies';
import { liveryFor } from '../../../vehicles/core/catalog';
import { Drive, inputFromKart } from '../../../vehicles/core/drive';
import type { V3, } from '../../../vehicles/core/fit';
import type { VehicleView } from '../../../vehicles/core/types';
import { makeLightInfo, readLightInfo, setRenderLive } from '../../../vehicles/core/renderBridge';
import { itemFeed } from '../../../vehicles/core/items';
import { installRichLights } from '../rich/lights';
import { fxService, type FxInstance, type FxPlugin, type FxWorld } from './types';

export const fxPlugins: FxPlugin[] = Object.values(import.meta.glob<{ default: FxPlugin }>('../*/**/*.fx.ts', { eager: true }))
  .map((m) => m.default).filter(Boolean).sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.id.localeCompare(b.id));

export function seeded(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export class FxHost {
  private list: { id: string; i: FxInstance }[] = [];
  readonly listeners: ((e: TimedSimEvent) => void)[] = [];
  readonly world: FxWorld;
  constructor(w: Omit<FxWorld, 'on' | 'random' | 'light'>, only?: string[]) {
    this.world = { ...w, on: (fn) => this.listeners.push(fn), random: seeded(1234), light: readLightInfo(w.env, makeLightInfo()) };
    for (const p of fxPlugins) {
      if (only && !only.includes(p.id) && p.id !== 'fx-lib') continue;
      try { this.list.push({ id: p.id, i: p.create(this.world) }); } catch (err) { console.error(`[fx] ${p.id}`, err); }
    }
  }
  emit = (e: TimedSimEvent) => { for (const l of this.listeners) { try { l(e); } catch (err) { console.error('[fx]', err); } } };
  private each(fn: (i: FxInstance) => void) {
    for (let k = 0; k < this.list.length; k++) {
      try { fn(this.list[k].i); } catch (err) { console.error(`[fx] ${this.list[k].id} disabled`, err); this.list[k].i.dispose?.(); this.list.splice(k--, 1); }
    }
  }
  update(dt: number, t: number) { readLightInfo(this.world.env, this.world.light); if (this.world.race) this.world.focus = this.world.race.focus; this.each((i) => i.update(dt, t)); }
  lateUpdate(dt: number, t: number) { this.each((i) => i.lateUpdate?.(dt, t)); }
  dispose() { this.each((i) => i.dispose()); this.list = []; this.listeners.length = 0; this.world.root.removeFromParent(); }
}

/** Invisible stand-in so effects still run without the vehicle system. */
function bareView(id: number): VehicleView & { drive: Drive } {
  const drive = new Drive(id), root = new THREE.Group();
  return {
    id, racerId: '', kartId: '', root, state: drive.s, drive, anchors: defaultAnchors(), livery: liveryFor('quayside', null), lod: 0,
    carry: { active: false, lift: 0, sway: 0 },
    toWorld(p: V3 | THREE.Vector3Like, out) { if ('x' in p) out.set(p.x, p.y, p.z); else out.set(p[0], p[1], p[2]); return out.applyMatrix4(root.matrixWorld); },
    trigger() {}, setLod() {}, dispose() {},
  };
}

export function fxSystem(): GameSystem {
  let host: FxHost | null = null;
  let bare: ReturnType<typeof bareView>[] = [];
  return {
    id: 'fx', slot: 'fx', inSandbox: false,
    init(ctx) {
      setRenderLive(!!ctx.services.get('render'));
      if (ctx.services.get('render') && ctx.quality.level >= 2 && ctx.params?.raw.get('fxrich') !== '0') installRichLights();
      ctx.services.provide('fx', fxService);
    },
    onRaceStart(r, ctx) {
      host?.dispose();
      const svc = ctx.services.get('vehicles');
      bare = svc?.views.length ? [] : r.sim.karts.map((k) => bareView(k.id));
      const root = new THREE.Group(); root.name = 'fx'; root.userData.perfLayer = 'fx'; root.userData.noReflection = true; r.root.add(root);
      host = new FxHost({
        root, camera: ctx.camera, renderer: ctx.renderer, env: ctx.env, quality: ctx.quality, density: ctx.quality.density.fx,
        vehicles: bare.length ? bare : svc!.views, focus: r.focus, race: r, items: itemFeed(r), services: ctx.services,
        groundAt: (p) => r.track.groundAt({ x: p.x, y: p.y + 1, z: p.z })?.y ?? null,
      });
      r.on(host.emit);
    },
    update(f, ctx) {
      const r = ctx.race;
      if (!host || !r) return;
      for (const v of bare) {
        const pose = r.pose(v.id), k = r.sim.karts[v.id];
        inputFromKart(k, v.drive.input); v.state.kart = k; v.state.focus = v.id === r.focus;
        v.drive.step(f.dt);
        v.root.position.copy(pose.pos); v.root.quaternion.copy(pose.quat); v.root.rotateY(v.drive.yaw); v.root.updateMatrixWorld();
      }
      host.update(f.dt, f.time);
    },
    lateUpdate(f) { host?.lateUpdate(f.dt, f.time); },
    onRaceEnd() { host?.dispose(); host = null; bare = []; },
  };
}
