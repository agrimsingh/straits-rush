/** Baked landmarks for the current track. `?phonelm=0` turns them off. */
import * as THREE from 'three';
import { canRelease } from '../../core/releaseCopy';
import type { GameSystem, RaceSession, WorldContext } from '../../core/world-types';
import { PHONE_ORDER } from '../core/services';
import { phoneTexture, releasePhoneTexture, type PhoneTexOptions } from '../tex';
import { directMeshes, freeAfterUpload } from './direct';
import { inflate, NSTRIDE, parseLandmarks, STRIDE, wantedMaps, type DecodedChunk } from './format';
import { LandmarkLight, landmarkMaterial, wireMesh } from './material';
import { landmarksFor, landmarksOff, provideLandmarks } from './service';

interface Loaded { group: THREE.Group; light: LandmarkLight; textures: string[]; tris: number; draws: number }

function chunkGeometry(c: DecodedChunk): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const buf = new THREE.InterleavedBuffer(c.vertices, STRIDE / 2);
  const nbuf = new THREE.InterleavedBuffer(c.normals, NSTRIDE);
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(buf, 3, 0, true));
  g.setAttribute('uv', new THREE.InterleavedBufferAttribute(buf, 2, 3, true));
  g.setAttribute('aKind', new THREE.InterleavedBufferAttribute(buf, 1, 5, false));
  g.setAttribute('normal', new THREE.InterleavedBufferAttribute(nbuf, 3, 0, true));
  const index = new THREE.BufferAttribute(c.indices, 1);
  g.setIndex(index);
  const all: (THREE.InterleavedBuffer | THREE.BufferAttribute)[] = [buf, nbuf, index];
  if (c.detail) { const d = new THREE.BufferAttribute(c.detail, 2, false); g.setAttribute('aM', d); all.push(d); }
  g.boundingBox = new THREE.Box3(new THREE.Vector3(...c.info.min), new THREE.Vector3(...c.info.max));
  g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
  if (canRelease()) for (const b of all) b.onUpload(freeAfterUpload);
  return g;
}

export default (): GameSystem => {
  let cur: Loaded | null = null, gen = 0;

  const drop = (ctx: WorldContext) => {
    gen++;
    if (!cur) return;
    cur.group.removeFromParent();
    for (const o of cur.group.children) { const m = o as THREE.Mesh; m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
    for (const t of cur.textures) releasePhoneTexture(ctx, t);
    cur.light.dispose();
    cur = null;
  };

  return {
    id: 'phone-landmarks',
    order: PHONE_ORDER.landmarks,
    inSandbox: false,
    init(ctx) {
      provideLandmarks(ctx);
      (window as unknown as { __phoneLandmarks?: unknown }).__phoneLandmarks = {
        stats: () => (cur ? { tris: cur.tris, draws: cur.draws, textures: cur.textures.length, night: cur.light.night } : null),
      };
    },
    async onRaceStart(race: RaceSession, ctx: WorldContext) {
      drop(ctx);
      const id = race.track.def.id;
      if (landmarksOff(ctx) || !landmarksFor(id).ids.length) return;
      const mine = gen, path = `phone/landmarks/${id}.bin`;
      const textures: string[] = [];
      const light = new LandmarkLight(ctx);
      const abandon = () => { for (const t of textures) releasePhoneTexture(ctx, t); light.dispose(); };
      try {
        const raw = await ctx.assets.binary(path);
        ctx.assets.release(path);
        const { file, chunks, wires, direct } = await parseLandmarks(await inflate(raw));
        const want = wantedMaps(light.night);
        const tex = (p: string, repeat = false) => { textures.push(p); return phoneTexture(ctx, p, { srgb: true, repeat, anisotropy: 4 } as PhoneTexOptions); };
        const [maps, sets] = await Promise.all([
          Promise.all(file.pages.map((p) => Promise.all([want.day ? tex(p.day) : null, want.night ? tex(p.night) : null]))),
          Promise.all(direct.map((d) => Promise.all(d.set.textures.map((t) => tex(t.path, t.repeat))))),
        ]);
        if (mine !== gen) { abandon(); return; }
        const group = new THREE.Group();
        group.name = 'phone-landmarks';
        group.userData.surface = true;
        for (const c of chunks) {
          const [day, glow] = maps[c.info.page];
          const mesh = new THREE.Mesh(chunkGeometry(c), landmarkMaterial(light, day, glow, c.info));
          mesh.matrixAutoUpdate = false;
          group.add(mesh);
        }
        direct.forEach((d, i) => { for (const m of directMeshes(light, d, sets[i])) group.add(m); });
        if (wires) group.add(wireMesh(light, wires));
        for (const o of group.children) o.raycast = () => {};
        ctx.cityRoot.add(group);
        cur = { group, light, textures, tris: file.tris, draws: group.children.length };
      } catch (err) {
        abandon();
        console.warn('[phone-landmarks] unavailable', err);
      }
    },
    update(f) { cur?.light.update(f.time); },
    onRaceEnd(_r, ctx) { drop(ctx); },
    dispose(ctx) { drop(ctx); },
  };
};
