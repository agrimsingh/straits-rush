import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { WorldContext } from '../../core/world-types';
import { tracks } from '../../sim/registry';
import { trackOf } from '../../sim/track/adapter';
import { provingSpec } from '../../sim/track/fixtures/proving';
import { compileTrack, makeSurfaceHit, type Track } from '../../sim/track/track';
import { buildTrack, siteFor, type Built } from './build';
import { TrackMaterial } from './material';
import { M, STRIDE } from './mesh';
import { LIFT } from './road';
import { kitFor } from './style';
import { FIT, Surround } from './surround';

const IDS = ['marina-night', 'river-run', 'skyline-glide', 'supertree-loop', 'chinatown-sprint'];

function* verts(b: Built) {
  for (const c of b.chunks) {
    const f = new Float32Array(c.data), u = new Uint8Array(c.data);
    for (let i = 0; i < c.verts; i++) yield { x: f[i * 9], y: f[i * 9 + 1], z: f[i * 9 + 2], mode: u[i * STRIDE + 28] };
  }
}

function check(t: Track, b: Built) {
  const d = t.data, n = b.stats.counts;
  expect(b.chunks.length + b.leaves.length + b.movers.length).toBeLessThanOrEqual(40);
  expect(b.stats.tris).toBeLessThan(250_000);
  for (const c of b.chunks) {
    expect(c.index.every((i) => i < c.verts)).toBe(true);
    expect([...c.min, ...c.max].every(Number.isFinite)).toBe(true);
  }
  expect((n.ramps ?? 0) + (n.glideRamps ?? 0)).toBe(d.ramps.length);
  expect(n.rings ?? 0).toBe(d.glides.reduce((a, g) => a + g.rings.length, 0));
  expect(n.rails ?? 0).toBe(d.rails.length);
  expect(n.hazards ?? 0).toBe(d.hazards.length);
  expect(n.launchers ?? 0).toBe(d.transfers.length);
  expect(n.wallRides ?? 0).toBe(d.walls.filter((w) => w.rideable).length);
  expect(n.gantries).toBe(d.closed ? 1 : 2);
}

describe('phone track', () => {
  for (const id of IDS) it(`draws ${id} on the simulated surface`, () => {
    const t = trackOf(tracks.get(id)!)!;
    const before = JSON.stringify([t.data.walls.length, t.data.ramps, t.data.pads, Array.from(t.strips[0].y.slice(0, 50))]);
    const b = buildTrack(t);
    check(t, b);
    expect(b.stats.counts.pads).toBe(t.data.pads.filter((p) => p.kind === 'boostPad').length);
    expect(JSON.stringify([t.data.walls.length, t.data.ramps, t.data.pads, Array.from(t.strips[0].y.slice(0, 50))])).toBe(before);

    const hit = makeSurfaceHit();
    let seen = 0, off = 0, i = 0;
    for (const v of verts(b)) {
      if (v.mode !== M.road || i++ % 7) continue;
      const g = t.ground(v.x, v.y, v.z, 1, hit, { floor: false });
      if (!g || g.ramp) continue;
      seen++;
      if (Math.abs(v.y - LIFT - g.y) > 0.08) off++;
    }
    expect(seen).toBeGreaterThan(200);
    // Only the fills between diverging roads may differ.
    expect(off / seen).toBeLessThan(0.02);
  });

  it('builds the skyway and keeps props out of fitted buildings', () => {
    const t = trackOf(tracks.get('supertree-loop')!)!, b = t.data.bounds, C = 4;
    const fit = Surround.make(b.minX - 60, b.minZ - 60, C, Math.ceil((b.maxX - b.minX + 120) / C), Math.ceil((b.maxZ - b.minZ + 120) / C));
    for (let k = 0; k < fit.w * fit.h; k++) fit.set(k * 3, FIT.land | FIT.solid, 5, 3.8);
    const back = Surround.parse(fit.pack().buffer as ArrayBuffer)!;
    expect(back.ground(b.minX, b.minZ)).toBeCloseTo(3.8);
    const n = buildTrack(t, { ...siteFor(t), fit: back }).stats.counts;
    expect(n.skyway).toBe(1);
    expect(n.hangers).toBeGreaterThan(5);
    expect(n.brackets).toBeGreaterThan(5);
    expect(n.stands ?? 0).toBe(0);
    expect(n.chevrons ?? 0).toBe(0);
  });

  it('keeps the water lane clear where floating shortcuts leave it', () => {
    const t = trackOf(tracks.get('river-run')!)!, b = buildTrack(t, { ...siteFor(t), hostWater: true }), st = t.strips[0];
    let inside = 0, deck = 0;
    for (const v of verts(b)) {
      if (v.mode !== M.road || v.y > 2) continue;
      const l = t.locateOn(0, v.x, v.y, v.z), i = st.seg(l.s);
      if (st.kind[i] !== 'water' || l.s < 1450 || l.s > 1830) continue;
      deck++;
      if (Math.abs(l.offset) < st.hw[i] - 1) inside++;
    }
    expect(deck).toBeGreaterThan(100);
    expect(inside).toBe(0);
  });

  it('hangs lanterns as sprites', () => {
    const b = buildTrack(trackOf(tracks.get('chinatown-sprint')!)!);
    expect(b.sprites!.verts / 4).toBeGreaterThan(200);
  });

  it('darkens garden roads only when the scene light does not', () => {
    const look = kitFor(trackOf(tracks.get('supertree-loop')!)!.data).look;
    const m = new TrackMaterial(look, { atlas: null, wear: null, grain: null, leaves: null });
    const grey = (v: number) => ({ value: new THREE.Color(v, v, v) });
    const u = { ...m.material.uniforms, uNight: { value: 1 }, uSunColor: grey(0.9), uSkyColor: grey(0.3) };
    const ctx = { services: { get: () => ({ uniforms: u }) } } as unknown as WorldContext;
    const dusk = m.material.uniforms.uDusk.value as THREE.Vector3;
    m.update(ctx, 0);
    expect(dusk.x).toBeGreaterThan(0.3);
    expect(m.leaves.uniforms).not.toBe(m.material.uniforms);
    expect(m.leaves.uniforms.uNight).toBe(u.uNight);
    expect(m.lanterns.uniforms.uNight).toBe(u.uNight);
    u.uSunColor.value.setScalar(0.36); u.uSkyColor.value.setScalar(0.1);
    m.update(ctx, 0);
    expect(dusk.x).toBe(0);
    u.uSunColor.value.setScalar(0.9);
    m.material.uniforms.plView = { value: new THREE.Vector4() };
    m.update(ctx, 0);
    expect([dusk.x, dusk.y]).toEqual([0, 0]);
    // The line the light show hooks into.
    expect(m.material.fragmentShader).toContain('vec3 c = alb * lit * dim + emi + alb * retro * night * (0.06 + 0.16 * vP.z);');
    m.dispose();
  });

  it('covers gaps and every feature of the proving ground', () => {
    const t = compileTrack(provingSpec);
    const b = buildTrack(t);
    check(t, b);
    if (t.data.gaps.length) expect(b.stats.counts.gapEdges).toBeGreaterThan(0);
  });
});
