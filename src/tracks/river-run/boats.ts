// Moored Singapore River bumboats, drawn with the marine traffic model:
// long timber cabin, pale roof, red and yellow band, green bow with painted eyes and tyre fenders.
import * as THREE from 'three';
import type { WorldContext } from '../../core/world-types';
import { env } from '../../render/lighting/shared';
import { boatGeometry } from '../../world/traffic/marine/boat';
import { Batch, makeUniforms, marineMaterial, setUniforms } from '../../world/traffic/marine/material';
import type { Detail } from './tier';

export interface Mooring { x: number; z: number; heading: number }

export function buildBoats(ctx: WorldContext, moorings: Mooring[], water: number, detail: Detail) {
  const u = makeUniforms(), mat = marineMaterial(u), group = new THREE.Group();
  group.name = 'river-run-boats';
  const heavy = detail.heavy, low = detail.tier === 'low';
  const nNear = heavy ? 2 : low ? 0 : 1, nMid = heavy ? 5 : low ? 1 : 2;
  const near = new Batch(heavy ? boatGeometry(0, true) : boatGeometry(1, false), mat, Math.max(1, nNear), 'river-boats-near');
  const mid = new Batch(boatGeometry(1, heavy), mat, nMid, 'river-boats-mid');
  const far = new Batch(boatGeometry(2, false), mat, Math.max(1, moorings.length), 'river-boats-far');
  const all = [near, mid, far];
  for (const b of all) { b.mesh.receiveShadow = true; group.add(b.mesh); }
  near.mesh.castShadow = ctx.quality.shadows && heavy;
  far.mesh.userData.noReflection = true;
  if (!heavy) mid.mesh.userData.noReflection = true;

  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), P = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1);
  const place = (x: number, y: number, z: number, yaw: number, t: number, seed: number) =>
    M4.compose(P.set(x, y + 0.04 * Math.sin(t * 1.2 + seed * 30), z), Q.setFromEuler(E.set(0.006 * Math.sin(t + seed * 9), yaw, 0.015 * Math.sin(t * 1.1 + seed * 20))), S);
  // Seeds that keep the green bow.
  const seedOf = (i: number) => { let s = (i * 0.618 + 0.11) % 1; while ((s * 7.31) % 1 > 0.7) s = (s + 0.05) % 1; return s; };
  const seeds = moorings.map((_, i) => seedOf(i));
  const order = moorings.map((_, i) => i), dist = moorings.map(() => 0);

  const update = (t: number, cam: THREE.Vector3) => {
    setUniforms(u, ctx.env?.night ?? 0, t);
    u.uGlow.value = Math.min(1.6, 4.2 / Math.max(1, env.baseExposure || 1));
    for (let i = 0; i < moorings.length; i++) dist[i] = Math.hypot(moorings[i].x - cam.x, moorings[i].z - cam.z);
    order.sort((a, b) => dist[a] - dist[b]);
    for (const i of order) {
      const d = dist[i], m = moorings[i];
      if (d > 700) continue;
      const b = d < 70 && near.n < nNear ? near : d < (heavy ? 220 : 130) && !mid.full ? mid : far;
      b.push(place(m.x, water, m.z, m.heading, t, seeds[i]), seeds[i], i % 6, 1, 1, i % 3 ? 0 : 0.5, 0);
    }
    for (const b of all) b.flush();
  };
  update(0, ctx.camera.position);
  return {
    group, update,
    triangles: nNear * near.tris + nMid * mid.tris + far.tris * moorings.length,
    dispose() { for (const b of all) b.dispose(); mat.dispose(); },
  };
}
