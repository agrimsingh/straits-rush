import * as THREE from 'three';
import { defineBuild, MeshBuilder, type LandmarkEnv } from '../_kit/kit';
import { fgCapsule, fgRim } from './flyer-geo';
import { fgCables } from './flyer-geo-cables';
import { frontDrive, frontSkin } from './flyer-light-skin';
import { loadPhotos } from './photo';
import { addStays, buildSupports } from './supports';
import { buildTerminal } from './terminal';
import { CAPSULE_COUNT, CAPSULE_FLOOR, capsuleLocal, HUB_Y, PERIOD_S, RIDE_YAW, wheelAngle } from './wheel';

const KEYS = Array.from({ length: CAPSULE_COUNT }, (_, i) => `capsule:${i}`);
const tmp = new THREE.Matrix4();

/** Animate rim and capsules inside one merged mesh, used by the far LOD. */
function mergedMotion(b: MeshBuilder) {
  const build = (fn: (m: MeshBuilder) => void) => {
    const m = new MeshBuilder(2, 'singapore-flyer'); fn(m);
    return (m.finish().children[0] as THREE.Mesh).geometry;
  };
  const still = (b.finish().children[0] as THREE.Mesh);
  const parts = [still.geometry, build(fgRim)];
  const cab = build(fgCapsule);
  for (let i = 0; i < CAPSULE_COUNT; i++) parts.push(cab);

  const total = parts.reduce((s, g) => s + g.attributes.position.count, 0);
  const pos = new Float32Array(total * 3), nrm = new Float32Array(total * 3), uv = new Float32Array(total * 2);
  const col = new Uint16Array(total * 4), info = new Float32Array(total * 3), idx: number[] = [];
  const start: number[] = [];
  let o = 0;
  for (const g of parts) {
    start.push(o);
    const A = g.attributes, P = A.position, N = A.normal;
    for (let i = 0; i < P.count; i++) {
      pos.set([P.getX(i), P.getY(i), P.getZ(i)], (o + i) * 3);
      nrm.set([N.getX(i), N.getY(i), N.getZ(i)], (o + i) * 3);
    }
    uv.set(A.lmUv.array, o * 2); col.set(A.lmColor.array, o * 4); info.set(A.lmInfo.array, o * 3);
    const I = g.index!;
    for (let i = 0; i < I.count; i++) idx.push(I.getX(i) + o);
    o += P.count;
  }
  start.push(total);
  const rest = pos.slice(), restN = nrm.slice();
  const g = new THREE.BufferGeometry();
  const pa = new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage);
  const na = new THREE.BufferAttribute(nrm, 3).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position', pa); g.setAttribute('normal', na);
  g.setAttribute('lmUv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('lmColor', new THREE.BufferAttribute(col, 4, true));
  g.setAttribute('lmInfo', new THREE.BufferAttribute(info, 3));
  g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 80, 8), 110);
  g.boundingBox = new THREE.Box3(new THREE.Vector3(-76, -4, -45), new THREE.Vector3(76, 166, 66));
  const mesh = new THREE.Mesh(g, still.material);
  mesh.name = 'far'; mesh.receiveShadow = true;

  let last = NaN;
  const hidden: boolean[] = KEYS.map(() => false);
  const animate = (env: LandmarkEnv) => {
    const a = wheelAngle(env.t), c = Math.cos(a), s = Math.sin(a);
    // Below a centimetre of capsule travel there is nothing to redraw.
    const moved = !(Math.abs(a - last) < 2e-4);
    let dirty = moved;
    if (moved) {
      last = a;
      for (let v = start[1] * 3; v < start[2] * 3; v += 3) {
        pos[v] = rest[v] * c - rest[v + 1] * s; pos[v + 1] = HUB_Y + rest[v] * s + rest[v + 1] * c;
        nrm[v] = restN[v] * c - restN[v + 1] * s; nrm[v + 1] = restN[v] * s + restN[v + 1] * c;
      }
      na.needsUpdate = true;
    }
    for (let i = 0; i < CAPSULE_COUNT; i++) {
      const hide = !!env.hidden?.has(KEYS[i]), k = start[i + 2] * 3;
      if (!moved && hide === hidden[i]) continue;
      dirty = true; hidden[i] = hide;
      const p = capsuleLocal(i, (last / (Math.PI * 2)) * PERIOD_S);
      for (let v = k; v < start[i + 3] * 3; v += 3) {
        pos[v] = hide ? p[0] : rest[v] + p[0]; pos[v + 1] = hide ? HUB_Y : rest[v + 1] + p[1]; pos[v + 2] = hide ? 0 : rest[v + 2];
      }
    }
    if (dirty) pa.needsUpdate = true;
  };
  return { mesh, animate };
}

function animateNear(root: THREE.Object3D) {
  const rim = root.getObjectByName('rim')!;
  const caps = root.children.filter((c) => c.name === 'capsules') as THREE.InstancedMesh[];
  // The capped shadow proxy is frozen, so moving cabins stay out of it.
  for (const c of caps) { c.frustumCulled = false; c.userData.lmNoShadow = true; }
  return (env: LandmarkEnv) => {
    rim.rotation.z = wheelAngle(env.t);
    for (let i = 0; i < CAPSULE_COUNT; i++) {
      const p = capsuleLocal(i, env.t);
      tmp.makeTranslation(p[0], p[1], p[2]);
      if (env.hidden?.has(KEYS[i])) tmp.makeScale(0, 0, 0);
      for (const c of caps) c.setMatrixAt(i, tmp);
    }
    for (const c of caps) c.instanceMatrix.needsUpdate = true;
  };
}

const still: LandmarkEnv = { t: 0, night: 0, wet: 0, quality: 'high' };

export default defineBuild({
  async build(host, lod) {
    await loadPhotos();
    const b = lod === 2 ? new MeshBuilder(lod, 'singapore-flyer') : host;
    buildTerminal(b);
    frontSkin(b);
    buildSupports(b);
    const cables = fgCables(lod, addStays);

    let animate: ((env: LandmarkEnv) => void) | null = null;
    if (lod === 2) {
      const m = mergedMotion(b);
      animate = m.animate; host.add(m.mesh);
    } else {
      b.group('rim', [0, HUB_Y, 0], () => b.at(0, HUB_Y, 0, 0, () => fgRim(b)));
      const mats = KEYS.map((_, i) => new THREE.Matrix4().makeTranslation(...capsuleLocal(i, 0)));
      b.instances(mats, fgCapsule, 'capsules');
    }
    // The host's meshes exist only after build returns, so the near animator binds on first use.
    const drive = (env: LandmarkEnv) => {
      cables.uAngle.value = wheelAngle(env.t);
      const root = cables.mesh.parent;
      if (!animate && root) {
        animate = animateNear(root);
      }
      animate?.(env);
    };
    drive(still);
    cables.mesh.userData.drive = drive;
    host.add(cables.mesh);
  },
  update(root, _lod, env) {
    (root.getObjectByName('cables')?.userData.drive as ((e: LandmarkEnv) => void) | undefined)?.(env);
    if (_lod < 2) frontDrive(root);
  },
  movers: {
    // Origin on the cabin floor centre, +Y up, -Z fixed toward bearing 52° (travel direction at boarding).
    capsule: (t, i, out) => {
      const p = capsuleLocal(i, t);
      return out.makeRotationY(RIDE_YAW).setPosition(p[0], p[1] + CAPSULE_FLOOR, p[2]);
    },
  },
});
