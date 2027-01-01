import type { FrameInfo, Traversal, WorldContext } from '../../../core/world-types';
import { sharedGeoData, type GeoData } from '../../data';
import { City } from './city';
import { CrowdHost } from './host';
import { HOTSPOTS, type Hotspot } from './hotspots';
import type { Overlay } from './overlay';
import { flattenDecks, loadCitySource } from './sources';
import { CityStream } from './stream';
import { headingOf } from './geom';

const roadViews = import.meta.glob('../../roads/**/*.{layer,system}.ts');
const roadsDrawn = Object.keys(roadViews).length > 0;

export interface CrowdBoot { host: CrowdHost; prepare(r: NonNullable<WorldContext['race']>): Promise<void>; update(f: FrameInfo): void; city(on: boolean): void; dispose(): void }

export function bootCrowds(ctx: WorldContext): CrowdBoot {
  const host = new CrowdHost(ctx), sim = host.sim, raw = ctx.params.raw;
  const ground = (x: number, z: number) => ctx.world.groundHeight(x, z);
  const at = raw.get('crowdAt');
  let overlay: Overlay | null = null;
  let pendingCam = !!at && !ctx.params.cam, armed = false;

  const viewOf = (h: Hotspot) => {
    // Hotspots without authored layout snap to their nearest footpath, bridged ones to the landmark's deck.
    let [x, z, tx, tz] = h.view, y = sim.city ? sim.city.floor(x, z) : ground(x, z);
    const onDeck = h.pockets.some((p) => p.deck);
    if (onDeck && sim.city) {
      let best = 400;
      for (const e of sim.city.edges) if (e?.deck && e.len > 20) for (let i = 0; i < e.n; i++) {
        const d = (e.x[i] - h.view[0]) ** 2 + (e.z[i] - h.view[1]) ** 2;
        if (d < best) { best = d; y = e.y[i]; if (e.authored) { x = e.x[i] + e.tz[i]; z = e.z[i] - e.tx[i]; } }
      }
    }
    if (!h.spread && !h.pockets.length && sim.city) {
      let best = Infinity;
      for (const e of sim.city.edges) if (e && !e.cross && e.len > 15) {
        const d = Math.hypot(e.x[0] - h.x, e.z[0] - h.z) / (0.5 + e.density * 20);
        if (d < best) { best = d; x = e.x[0]; z = e.z[0]; y = e.y[0]; tx = e.x[e.n - 1]; tz = e.z[e.n - 1]; }
      }
    }
    return { x, z, tx, tz, y };
  };
  const install = (h: Hotspot) => {
    const v = viewOf(h), y = v.y;
    const t: Traversal = {
      id: 'crowds-cam', focus: { x: v.x, y, z: v.z },
      update(f, inp, cam) {
        const sp = (inp.keys.has('ShiftLeft') ? 12 : 3) * f.dt, k = inp.keys;
        const fw = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
        yaw += ((k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) - (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0)) * f.dt * 1.2;
        pitch += ((k.has('KeyR') ? 1 : 0) - (k.has('KeyF') ? 1 : 0)) * f.dt;
        t.focus.x -= Math.sin(yaw) * fw * sp; t.focus.z -= Math.cos(yaw) * fw * sp;
        t.focus.y = ground(t.focus.x, t.focus.z) + lift;
        cam.position.set(t.focus.x, t.focus.y + eye, t.focus.z);
        cam.rotation.set(pitch, yaw, 0, 'YXZ');
        cam.updateMatrixWorld();
      },
    };
    let yaw = headingOf(v.tx - v.x, v.tz - v.z), pitch = h.pitch ?? -0.06, eye = h.eye ?? 1.65;
    const lift = y - ground(v.x, v.z);
    if (ctx.camera.fov !== 55) { ctx.camera.fov = ctx.params.fov ?? 55; ctx.camera.updateProjectionMatrix(); }
    ctx.camera.position.set(v.x, y + eye, v.z); ctx.camera.rotation.set(pitch, yaw, 0, 'YXZ'); ctx.camera.updateMatrixWorld();
    ctx.game.setTraversal(t);
    return t.focus;
  };
  host.goto = async (id: string) => {
    const h = HOTSPOTS.find((q) => q.id === id);
    if (!h) return false;
    await loaded;
    await host.stream?.ensure(h.x, h.z, 170);
    const p = install(h);
    sim.setFocus(p.x, p.y, p.z);
    await host.warmAt(p.x, p.z);
    host.syncEye(); sim.rewarm(); sim.update(0); host.draw(host.time, 0);
    return true;
  };
  host.expose({ hotspots: () => HOTSPOTS.map((h) => ({ id: h.id, name: h.name, x: h.x, z: h.z, peak: h.peak, view: h.view })) });
  sim.ambientOn = ctx.inCity;

  const loaded = ctx.track((async () => {
    try {
      const geo = (ctx.world.services.get('geo') as GeoData | undefined) ?? (await sharedGeoData().catch(() => null));
      const src = await loadCitySource(geo, (n) => ctx.world.services.get(n) ?? ctx.services.get(n));
      if (!src || host.disposed) return;
      const drawn = roadsDrawn && !!ctx.world.services.get('roads');
      if (!drawn && raw.get('crowdDecks') !== '1') flattenDecks(src);
      const city = new City(src, ground), st = (host.stream = new CityStream(city));
      const wantMap = raw.get('crowdMap') === '1' || (raw.get('crowdMap') !== '0' && !!at && !drawn);
      if (wantMap) { overlay = new (await import('./overlay')).Overlay(city, !ctx.world.services.get('buildings')); ctx.cityRoot.add(overlay.root); }
      st.onTile = (t) => { overlay?.add(t); sim.tilesChanged(); };
      st.onDrop = (t) => overlay?.drop(t);
      sim.setCity(city);
      const h = HOTSPOTS.find((q) => q.id === at);
      if (h) await st.ensure(h.x, h.z, 180);
      armed = true;
      if (h) {
        if (pendingCam && !ctx.race) { pendingCam = false; const p = install(h); sim.setFocus(p.x, p.y, p.z); host.syncEye(); sim.rewarm(); sim.update(0); }
      } else if (ctx.inCity) await host.warmAt(sim.fx, sim.fz);
    } catch (err) { console.warn('[crowds] city data unavailable', err); }
  })());

  return {
    host,
    async prepare(r) { await loaded; await host.prepareRace(r); },
    city(on) { sim.ambientOn = on; if (!on) sim.clearAmbient(); else sim.rewarm(); host.place(on); },
    update(f) {
      if (pendingCam && armed && !ctx.race && ctx.inCity) {
        pendingCam = false;
        const h = HOTSPOTS.find((q) => q.id === at); if (h) install(h);
      } else if (pendingCam && ctx.race) { pendingCam = false; console.info('[crowds] crowdAt needs mode=spectate'); }
      host.update(f);
    },
    dispose() { if (ctx.game.traversal?.id === 'crowds-cam') ctx.game.setTraversal(null); host.dispose(); overlay?.root.removeFromParent(); },
  };
}
