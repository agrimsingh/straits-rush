/** Kart-shaped world entities: the time-trial echo and the errand chase target. */
import * as THREE from 'three';
import type { EntityVisual, WorldContext } from '../../core/world-types';
import { wrapAngle, clamp } from '../../core/math';
import { makeLightInfo, readLightInfo } from '../core/renderBridge';
import { lodForDistance, type Vehicle } from '../core/vehicle';
import { roamTargets } from './roam/session';

const VERT = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>
varying vec3 vN; varying vec3 vV; varying float vY;
void main() {
  #include <skinbase_vertex>
  #include <beginnormal_vertex>
  #include <skinnormal_vertex>
  #include <defaultnormal_vertex>
  #include <begin_vertex>
  vY = position.y;
  #include <skinning_vertex>
  #include <project_vertex>
  vN = transformedNormal; vV = -mvPosition.xyz;
}`;
const FRAG = /* glsl */ `
uniform vec3 tint; uniform float alpha; uniform float gain;
varying vec3 vN; varying vec3 vV; varying float vY;
void main() {
  float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0);
  float band = 0.9 + 0.1 * sin(vY * 40.0);
  gl_FragColor = vec4(tint * gain * (0.5 + rim * 1.4) * band, clamp(alpha * (0.6 + rim * 1.6), 0.0, 0.9));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

interface Holder { v: Vehicle | null; dead: boolean; mats: THREE.Material[]; ghost?: THREE.ShaderMaterial; heading: number; trick: boolean }

const Y = new THREE.Vector3(0, 1, 0), up = new THREE.Vector3(), tilt = new THREE.Quaternion();
const light = makeLightInfo();
let scratch: any = null;

function ghostify(h: Holder, root: THREE.Object3D) {
  const depth = new THREE.MeshBasicMaterial({ colorWrite: false });
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, depthFunc: THREE.LessEqualDepth, fog: false,
    uniforms: { tint: { value: new THREE.Color(0.35, 0.95, 1.0) }, alpha: { value: 0.3 }, gain: { value: 1 } },
  });
  h.mats.push(depth, mat); h.ghost = mat;
  const meshes: THREE.Mesh[] = [];
  root.traverse((o: any) => { if (o.isMesh) meshes.push(o); });
  for (const m of meshes as any[]) {
    m.castShadow = m.receiveShadow = false;
    m.material = depth; m.renderOrder = 5;
    const c = m.clone();
    c.clear(); c.material = mat; c.renderOrder = 6;
    c.position.set(0, 0, 0); c.quaternion.identity(); c.scale.set(1, 1, 1);
    c.frustumCulled = false; m.frustumCulled = false;
    m.add(c);
  }
}

function create(e: Parameters<EntityVisual['create']>[0], ctx: WorldContext): THREE.Object3D {
  const o = new THREE.Group();
  const h: Holder = { v: null, dead: false, mats: [], heading: e.heading, trick: false };
  o.userData.h = h; o.userData.perfLayer = 'vehicles';
  if (e.type === 'errandTarget') { roamTargets.add(e); o.userData.e = e; }
  const svc = ctx.services.get('vehicles');
  if (svc) ctx.track(svc.create({ racerId: e.data.racerId, kartId: e.data.kartId, minLod: 1, seed: 3 }).then((view) => {
    const v = view as Vehicle;
    if (h.dead) { v.dispose(); return; }
    h.v = v; v.setLod(1); v.state.focus = false;
    if (e.type === 'echo') ghostify(h, v.root);
    o.add(v.root);
    v.step(1 / 60);
  }));
  return o;
}

const visual: EntityVisual = {
  types: ['echo', 'errandTarget'],
  create,
  update(o, e, f, ctx) {
    const h = o.userData.h as Holder, d = e.data;
    o.visible = e.active;
    o.rotation.set(0, 0, 0);
    const v = h.v;
    if (!v || !e.active) return;
    const sim: any = ctx.race?.sim, i = v.drive.input;
    let heading = e.heading;
    const cr = e.type === 'echo' ? sim?.services.clockRun : null;
    if (cr && sim.services.race) {
      const t = Math.max(0, sim.services.race.time - (1 - f.alpha) / 120);
      const p = sim.status.phase === 'countdown' ? null : cr.poseAt(t, (scratch ??= { ...cr.poseAt(t), pos: { x: 0, y: 0, z: 0 }, up: { x: 0, y: 1, z: 0 } }));
      if (p) { o.position.set(p.pos.x, p.pos.y, p.pos.z); heading = p.heading; }
    }
    const dist = ctx.camera.position.distanceTo(o.position);
    if (h.ghost) {
      readLightInfo(ctx.env, light);
      h.ghost.uniforms.alpha.value = d.opacity ?? 0.35;
      h.ghost.uniforms.gain.value = light.exposureComp;
      const u = d.up ?? Y;
      v.baseQuat.setFromAxisAngle(Y, heading).premultiply(tilt.setFromUnitVectors(Y, up.set(u.x, u.y, u.z).normalize()));
      i.steer = d.steer ?? 0; i.mode = d.mode ?? 'ground'; i.airborne = i.mode === 'air' || i.mode === 'glide';
      i.drifting = !!d.drift; i.driftDir = d.drift ?? 0; i.driftLevel = d.driftLevel ?? 0; i.slip = (d.drift ?? 0) * 0.35;
      i.boosting = !!d.boost; i.yawRate = i.steer * 0.6;
      if (d.trick && !h.trick) v.drive.trick(1);
      h.trick = !!d.trick;
    } else {
      v.setLod(lodForDistance(dist, v.lod, ctx.quality.distanceScale, 1));
      v.baseQuat.setFromAxisAngle(Y, heading);
      if (f.dt > 0) i.yawRate = clamp(wrapAngle(heading - h.heading) / f.dt, -2, 2);
      i.steer = clamp(i.yawRate * 1.5, -1, 1);
      i.night = ctx.env.night;
      i.boosting = !!d.burst;
    }
    h.heading = heading;
    i.speed = d.speed ?? 0; i.throttle = i.speed > 0.5 ? 1 : 0;
    o.updateMatrixWorld();
    v.step(f.dt, dist < 250);
  },
  dispose(o) {
    const h = o.userData.h as Holder;
    if (o.userData.e) roamTargets.delete(o.userData.e);
    h.dead = true; h.v?.dispose(); h.mats.forEach((m) => m.dispose());
  },
};
export default visual;
