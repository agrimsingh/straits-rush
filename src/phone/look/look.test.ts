import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createEnv } from '../../core/env';
import { EventBus } from '../../core/events';
import { parseParams } from '../../core/params';
import { QUALITY_PRESETS } from '../../core/quality';
import type { WorldContext } from '../../core/world-types';
import type { TrackRuntime } from '../../sim/trackTypes';
import { LightField } from './field';
import { SPARK, SpriteBatch } from './fx/batch';
import { GroveGlow } from './grove';
import { Particles } from './fx/particles';
import { getPhoneLook, phoneMaterial } from './index';
import part from './part';
import { TRACK_LOOKS, lookFor, trackAtHour } from './presets';
import { cityLightOf, relightSource, roleOf } from './relight';
import { DynamicResolution, PIXEL_BUDGET, baseRatio } from './resolution';
import type { LookService } from './service';
import { curve, lum, toneMap, uncurve } from './tone';

function fakeCtx() {
  const svc = new Map<string, unknown>();
  const env = createEnv(16.5);
  const events = new EventBus();
  const ctx = {
    env, events, scene: new THREE.Scene(), params: parseParams('?mobile=1'), quality: structuredClone(QUALITY_PRESETS.low),
    renderer: { toneMapping: 0, toneMappingExposure: 1 },
    services: { provide: (k: string, v: unknown) => svc.set(k, v), get: (k: string) => svc.get(k) },
    setEnv(p: object) { Object.assign(env, p); events.emit('env:changed', { timeOfDay: env.timeOfDay, weather: env.weather }); },
    game: { async start(o: { track: string; timeOfDay: number }) { ctx.setEnv({ timeOfDay: o.timeOfDay }); return null; } },
  } as unknown as WorldContext;
  part.setup(ctx);
  return ctx;
}

describe('phone look', () => {
  it('gives each track its time of day', () => {
    const at = (id: string) => lookFor(TRACK_LOOKS[id].hours, 'clear', id);
    expect(at('river-run').phase).toBe('day');
    expect(at('river-run').night).toBe(0);
    expect(at('chinatown-sprint').phase).toBe('dusk');
    expect(at('marina-night').phase).toBe('night');
    expect(at('marina-night').night).toBe(1);
    expect(lookFor(18.3).phase).toBe('golden');
    expect(trackAtHour(19.6)).toBe('supertree-loop');
    for (const id in TRACK_LOOKS) {
      const L = at(id);
      expect(L.lightDir[1]).toBeGreaterThan(0.2);
      // Facades stay readable at every hour.
      expect(lum(L.sky) + lum(L.sun) * 0.5).toBeGreaterThan(0.25);
      expect(L.fogFar).toBeGreaterThan(L.fogNear);
    }
    expect(lookFor(12, 'rain').fogFar).toBeLessThan(lookFor(12).fogFar);
  });

  it('keeps night light dark and directional, and day water cool', () => {
    const at = (id: string) => lookFor(TRACK_LOOKS[id].hours, 'clear', id);
    const grove = at('supertree-loop');
    expect(lum(grove.sun)).toBeLessThan(0.4);
    expect(lum(grove.sky)).toBeLessThan(0.16);
    expect(grove.sun[2]).toBeGreaterThan(grove.sun[0]);
    for (const id of ['chinatown-sprint', 'marina-night']) expect(lum(at(id).sun) / lum(at(id).sky)).toBeGreaterThan(4);
    for (const id of ['river-run', 'skyline-glide']) expect(at(id).water.body[2]).toBeGreaterThan(at(id).water.body[0]);
    const lm = relightSource('uniform vec3 uSunColor;\nvarying vec3 vW, vN;\nvoid main() {\nvec3 col = uSunColor;\ngl_FragColor = vec4(lmFog(col, vDepth), 1.0);\n#include <tonemapping_fragment>\n}', 'baked')!;
    expect(lm).toContain('col = plLive(col);');
  });

  it('keeps the tone curve monotonic and invertible', () => {
    let prev = 0;
    for (let x = 0.01; x < 7; x *= 1.3) { const y = curve(x); expect(y).toBeGreaterThan(prev); prev = y; }
    expect(curve(uncurve(0.4))).toBeCloseTo(0.4, 3);
    for (const c of toneMap([20, 2, 0.1])) expect(c).toBeLessThanOrEqual(1.0001);
  });

  it('provides the service at setup and keeps lights and fog in step', async () => {
    const ctx = fakeCtx();
    const look = getPhoneLook(ctx) as LookService;
    expect(look).toBeDefined();
    let changes = 0;
    look.onChange(() => changes++);
    await ctx.game.start({ track: 'marina-night', timeOfDay: 20 });
    expect(changes).toBe(1);
    expect(look.track).toBe('marina-night');
    expect(look.night).toBe(1);
    expect(ctx.env.night).toBe(1);
    const u = look.uniforms, fog = ctx.scene.fog as THREE.Fog;
    expect(fog.color.equals(u.uFogColor.value)).toBe(true);
    expect([fog.near, fog.far]).toEqual([u.uFogRange.value.x, u.uFogRange.value.y]);
    expect(look.sun.color.equals(u.uSunColor.value)).toBe(true);
    expect(look.sun.position.clone().normalize().distanceTo(u.uSunDir.value)).toBeLessThan(1e-6);
  });

  it('lights materials from the shared uniforms through the stock UV path', () => {
    const ctx = fakeCtx(), look = getPhoneLook(ctx)!;
    const map = new THREE.Texture();
    const m = phoneMaterial(ctx, { map, emissiveMap: map, nightEmissive: true }) as THREE.MeshLambertMaterial;
    expect(m.map).toBe(map);
    const sh = { uniforms: {} as Record<string, unknown>, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
    m.onBeforeCompile(sh as never, null as never);
    expect(sh.uniforms.uSunColor).toBe(look.uniforms.uSunColor);
    expect(sh.vertexShader).toContain('#include <uv_vertex>');
    expect(sh.fragmentShader).toContain('uPhoneMat.y');
    expect(sh.fragmentShader).not.toContain('lights_fragment_begin');
    expect((phoneMaterial(ctx, { unlit: true }) as THREE.MeshBasicMaterial).isMeshBasicMaterial).toBe(true);
  });

  it('lowers resolution under load and restores it', () => {
    expect(844 * 390 * baseRatio(844, 390, 3) ** 2).toBeLessThanOrEqual(PIXEL_BUDGET + 1);
    const d = new DynamicResolution();
    const run = (dt: number, s: number) => { for (let t = 0; t < s; t += dt) d.frame(dt); };
    run(1 / 60, 10); expect(d.scale).toBe(1);
    run(1 / 40, 8); expect(d.scale).toBeLessThan(1);
    run(1 / 60, 60); expect(d.scale).toBe(1);
    const capped = new DynamicResolution();
    for (let t = 0; t < 30; t += 1 / 30) capped.frame(1 / 30);
    expect(capped.scale).toBe(1);
    expect(capped.target).toBeCloseTo(1 / 30);
  });

  it('adds spatial light to custom shaders', () => {
    const src = 'uniform vec3 uSunDir, uSunColor, uSkyColor, uGroundColor;\nvarying vec3 vW; varying vec3 vN;\nvoid main() { gl_FragColor = vec4(uSunColor, 1.0);\n#include <tonemapping_fragment>\n}';
    const out = relightSource(src, 'solid')!;
    expect(out).toContain('#define uSunColor (uSunColor * plKey)');
    expect(out).toContain('plSetup(vW, vN);');
    expect(out.indexOf('plFinish(gl_FragColor.rgb)')).toBeLessThan(out.indexOf('#include <tonemapping_fragment>'));
    expect(relightSource('void main() { gl_FragColor = vec4(1.0); }', 'solid')).toBeNull();
    expect(roleOf('phone-city-trees')).toBe('foliage');
    expect(roleOf('phone-landmark')).toBe('baked');
    const m = new THREE.ShaderMaterial({ fragmentShader: 'float c = enc * enc * 160.0;', uniforms: { uLight: { value: new THREE.Texture() }, uNearRect: { value: new THREE.Vector4(0, 0, 10, 10) }, uShadows: { value: 1 } } });
    expect(cityLightOf(m)?.scale).toBe(160);
  });

  it('lights the road after dark and leaves the distance dim', () => {
    const track = { length: 400, def: {}, sampleAt: (s: number) => ({ center: { x: s, y: 5, z: 0 }, tangent: { x: 1, y: 0, z: 0 }, halfWidth: 6 }) } as unknown as TrackRuntime;
    const f = new LightField(track, lookFor(20, 'clear', 'marina-night').light);
    const { data, width } = f.texture.image as { data: Uint8Array; width: number };
    const at = (x: number, z: number, c: number) => data[(Math.floor((z - f.rect.y) * f.rect.w * width) * width + Math.floor((x - f.rect.x) * f.rect.z * width)) * 4 + c];
    let lit = 0;
    for (let x = 0; x < 400; x += 5) lit = Math.max(lit, at(x, 0, 0));
    expect(lit).toBeGreaterThan(100);
    expect(at(200, 0, 2)).toBeGreaterThan(200);
    expect(at(200, 150, 2)).toBe(0);
    const g = new GroveGlow({ value: 0 }, { value: 0 }, 1);
    expect(g.mesh.geometry.instanceCount).toBeGreaterThan(18);
    g.dispose(); f.dispose();
  });

  it('recycles pooled particles', () => {
    const b = new SpriteBatch(8, new THREE.Texture(), { value: 0 }), p = new Particles(4);
    for (let i = 0; i < 6; i++) p.add(SPARK, 0, 0, 0, 1, 0, 0, 0.5, 0.1, 0.1).color(1, 0, 0).phys(0, 0, 0.1);
    expect(p.n).toBe(4);
    p.step(0.1, b, 0, 0, 0); b.flush();
    expect(b.count).toBe(4);
    b.count = 0; p.step(1, b, 0, 0, 0); b.flush();
    expect(p.n).toBe(0);
    expect(b.mesh.visible).toBe(false);
  });
});
