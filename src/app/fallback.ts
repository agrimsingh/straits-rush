/** Placeholder systems. Each owning team replaces its slot; see docs/ARCHITECTURE.md. */
import * as THREE from 'three';
import { GAME_TITLE } from '../core/brand';
import { damp, lerp, lerpAngle } from '../core/math';
import { DefaultMaterials, disposeObject } from '../core/materials';
import { SLOT_ORDER } from '../core/registry';
import type { GameSystem, RaceSession, RenderPipeline, EntityVisual, WorldContext } from '../core/world-types';

const stub = (slot: string, s: Partial<GameSystem>): GameSystem => ({ id: slot, slot, stub: true, priority: -1, order: SLOT_ORDER[slot], ...s });

const skyColor = (ctx: WorldContext, out: THREE.Color) => {
  out.set(0x8fb4d6).lerp(new THREE.Color(0x8a9096), ctx.env.cloud * 0.6).lerp(new THREE.Color(0x0a1020), ctx.env.night);
  return out;
};

export const skyStub = () => stub('sky', {
  init(ctx) { const c = skyColor(ctx, new THREE.Color()); ctx.scene.background = c; ctx.scene.fog = new THREE.FogExp2(c, 0.0003); },
  update(_f, ctx) { const c = skyColor(ctx, ctx.scene.background as THREE.Color); const fog = ctx.scene.fog as THREE.FogExp2; if (fog?.isFogExp2) { fog.color.copy(c); fog.density = 0.0002 + ctx.env.fog * 0.0012; } },
});

export const lightingStub = () => {
  const sun = new THREE.DirectionalLight(0xfff1dc, 3), hemi = new THREE.HemisphereLight(0xcfe0ff, 0x5a5045, 1.4);
  return stub('lighting', {
    init(ctx) {
      sun.castShadow = ctx.quality.shadows;
      sun.shadow.mapSize.setScalar(ctx.quality.shadowMapSize);
      Object.assign(sun.shadow.camera, { left: -80, right: 80, top: 80, bottom: -80, near: 1, far: 600 });
      sun.shadow.bias = -0.0005;
      ctx.scene.add(sun, sun.target, hemi);
    },
    update(f, ctx) {
      const d = ctx.env.sunDir;
      sun.intensity = lerp(3 * (1 - ctx.env.cloud * 0.7), 0.3, ctx.env.night);
      hemi.intensity = lerp(1.6, 0.5, ctx.env.night);
      sun.target.position.copy(f.focus);
      sun.position.set(f.focus.x + d.x * 250, f.focus.y + Math.max(0.25, d.y) * 250, f.focus.z + d.z * 250);
    },
  });
};

export function defaultPipeline(ctx: WorldContext): RenderPipeline {
  const r = ctx.renderer; let W = 1, H = 1;
  return {
    resize(w, h, pr) { W = w; H = h; r.setPixelRatio(pr); r.setSize(w, h, false); },
    render(_dt, views) {
      r.setScissorTest(views.length > 1);
      for (const v of views) {
        const { x, y, w, h } = v.viewport;
        const a = (W * w) / (H * h);
        if (v.camera.aspect !== a) { v.camera.aspect = a; v.camera.updateProjectionMatrix(); }
        r.setViewport(x * W, y * H, w * W, h * H); r.setScissor(x * W, y * H, w * W, h * H);
        r.render(ctx.scene, v.camera);
      }
    },
  };
}
export const postStub = () => stub('post', { init(ctx) { ctx.services.provide('pipeline', defaultPipeline(ctx)); } });
export const materialsStub = () => stub('materials', { init(ctx) { ctx.services.provide('materials', new DefaultMaterials()); } });
export const weatherStub = () => stub('weather', {});
export const emptyStub = (slot: string) => stub(slot, { inSandbox: false });

export const waterStub = () => stub('water', {
  inSandbox: false,
  init(ctx) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(20000, 20000).rotateX(-Math.PI / 2), ctx.materials.get('water'));
    m.position.y = 1; m.receiveShadow = true; m.name = 'water'; ctx.scene.add(m);
  },
});

export function stubKart(ctx: WorldContext, i = 0): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.45, 2), ctx.materials.get('paint', { color: `#${new THREE.Color().setHSL((i * 0.137) % 1, 0.7, 0.45).getHexString()}` }));
  body.position.y = 0.45;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 12), ctx.materials.get('plastic', { color: 0xeeeeee }));
  head.position.set(0, 1.05, 0.2);
  g.add(body, head);
  const wg = new THREE.CylinderGeometry(0.3, 0.3, 0.3, 14).rotateZ(Math.PI / 2);
  for (const [x, z] of [[-0.75, -0.65], [0.75, -0.65], [-0.75, 0.65], [0.75, 0.65]]) { const w = new THREE.Mesh(wg, ctx.materials.get('rubber')); w.position.set(x, 0.3, z); g.add(w); }
  g.traverse((o) => (o.castShadow = true));
  return g;
}
export const vehiclesStub = () => {
  let list: THREE.Group[] = [];
  return stub('vehicles', {
    inSandbox: false,
    onRaceStart(r, ctx) { list = r.sim.karts.map((k) => { const o = stubKart(ctx, k.id); r.root.add(o); return o; }); },
    update(_f, ctx) { const r = ctx.race; if (r) list.forEach((o, i) => { const p = r.pose(i); o.position.copy(p.pos); o.quaternion.copy(p.quat); o.rotateY(r.sim.karts[i].drift.angle); }); },
    onRaceEnd() { list.forEach(disposeObject); list = []; },
  });
};

export const cameraStub = () => {
  let yaw = 0, init = true;
  return stub('camera', {
    inSandbox: false,
    onRaceStart() { init = true; },
    update(f, ctx) {
      const r = ctx.race; if (!r) return;
      const p = r.pose(r.focus), k = r.sim.karts[r.focus], c = ctx.camera;
      yaw = init ? p.heading : lerpAngle(yaw, p.heading, 1 - Math.exp(-6 * f.dt));
      init = false;
      c.position.set(p.pos.x + Math.sin(yaw) * 6.5, p.pos.y + 2.6, p.pos.z + Math.cos(yaw) * 6.5);
      c.lookAt(p.pos.x - Math.sin(yaw) * 4, p.pos.y + 1.2, p.pos.z - Math.cos(yaw) * 4);
      const fov = damp(c.fov, 62 + (k.boost.time > 0 ? 10 : 0), 5, f.dt);
      if (Math.abs(fov - c.fov) > 0.01) { c.fov = fov; c.updateProjectionMatrix(); }
    },
  });
};

export const uiStub = () => {
  let hud: HTMLDivElement, race: RaceSession | null = null;
  return stub('ui', {
    inSandbox: false,
    init(ctx) {
      hud = document.createElement('div');
      hud.style.cssText = 'position:absolute;left:24px;top:20px;font:600 20px system-ui;text-shadow:0 1px 4px #000;white-space:pre';
      hud.textContent = GAME_TITLE; ctx.ui.appendChild(hud);
    },
    onRaceStart(r) { race = r; }, onRaceEnd() { race = null; },
    update(_f, ctx) {
      hud.style.display = ctx.params.hud ? '' : 'none';
      if (!race) return;
      const s = race.sim.status, k = race.sim.karts[race.focus];
      if (race.sim.config.mode === 'freeroam') { hud.textContent = `${Math.round(k.speed * 3.6)} km/h`; return; }
      hud.textContent = (s.phase === 'countdown' ? `${Math.ceil(s.countdown)}\n` : '') +
        `${k.progress.place}/${race.sim.karts.length}   Lap ${Math.min(k.progress.lap + 1, s.laps)}/${s.laps}\n${Math.round(k.speed * 3.6)} km/h   Coins ${k.coins}   ${k.items[0]?.id ?? ''}` + (s.phase === 'finished' ? '\nFinished' : '');
    },
  });
};

export const entityStub: EntityVisual = {
  types: ['*'], stub: true,
  create(e, ctx) {
    const coin = e.type === 'coin';
    const m = new THREE.Mesh(coin ? new THREE.CylinderGeometry(0.6, 0.6, 0.15, 16).rotateX(Math.PI / 2) : new THREE.BoxGeometry(1.4, 1.4, 1.4),
      ctx.materials.get('metal', coin ? { color: 0xffc531, emissive: 0x553300 } : { color: 0x66ccff, emissive: 0x114466 }));
    m.castShadow = true; return m;
  },
  update(o, e, f) { o.visible = e.active; o.position.y += 1.1; o.rotation.y = f.time * 2; },
};

export const FALLBACK_SYSTEMS = () => [materialsStub(), weatherStub(), skyStub(), lightingStub(), waterStub(), vehiclesStub(), cameraStub(), postStub(), uiStub()];
