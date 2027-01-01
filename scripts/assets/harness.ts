// Dev-only GPU check for the asset pipeline. Run by verify.mjs.
import * as THREE from 'three';
import { Assets } from '../../src/world/engine/assets';
import { assetIO } from '../../src/core/assets-io';
import { createCityData } from '../../src/generated/cityData';

const F = 'fixtures/';
const r = new THREE.WebGLRenderer({ antialias: true });
r.setSize(innerWidth, innerHeight); r.shadowMap.enabled = true; r.toneMapping = THREE.ACESFilmicToneMapping;
document.body.appendChild(r.domElement);
const gl = r.getContext(), dbg = gl.getExtension('WEBGL_debug_renderer_info');
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 200);
cam.position.set(0, 5, 13); cam.lookAt(0, 1.5, 0);
const sun = new THREE.DirectionalLight(0xfff1dd, 2.5); sun.position.set(5, 10, 6); sun.castShadow = true; scene.add(sun, new THREE.HemisphereLight(0xcfe0ff, 0x403830, 1.2));
const a = new Assets(r, { quality: 'medium' });
const res: Record<string, any> = { gpu: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '?', checks: {} };
const check = (k: string, ok: boolean, info?: unknown) => { res.checks[k] = { ok, info }; };
const w = (t: THREE.Texture) => (t.image as any).width;
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

try {
  const progress: number[] = [];
  a.onProgress((p) => progress.push(+p.ratio.toFixed(2)));
  check('missing tolerated', !(await a.has(F + 'none.glb')) && (await a.tryLoad(a.gltf(F + 'none.glb'))) === null);
  const files = await a.list(F);
  const models = ['raw', 'meshopt', 'ktx', 'webp'].map((n) => `${F}${n}.glb`).filter((f) => files.includes(f));
  const t0 = performance.now();
  const loaded = await Promise.all(models.map((m) => a.acquire<THREE.Object3D>(m, { kind: 'model', priority: 50 })));
  res.loadMs = Math.round(performance.now() - t0);
  check('pre-uploaded', r.info.memory.textures > 0 && r.info.memory.geometries > 0, { ...r.info.memory, slices: a.uploads.stats.slices });
  loaded.forEach((ref, i) => {
    let ok = true;
    ref.value.traverse((o: any) => { if (o.material && !o.material.map) ok = false; o.castShadow = true; });
    check(models[i], ok);
    ref.value.position.set(-3 + i * 2, 0, 2); scene.add(ref.value);
  });
  const texs = ['tex.png', 'tex.webp', 'bc.ktx2', 'basis.ktx2'].map((n) => F + n).filter((f) => files.includes(f));
  check('default keeps size', w(await a.texture(F + 'tex.png')) === 2048);
  for (const [i, f] of texs.entries()) {
    const t = await a.texture(f, { maxSize: 1024 });
    check(f, w(t) === 1024, { w: w(t), compressed: !!(t as any).isCompressedTexture });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.2), new THREE.MeshBasicMaterial({ map: t }));
    m.position.set(-4.5 + i * 3, 4.2, -3); scene.add(m);
  }
  const px0 = (t: any) => Array.from(t.image.data?.slice(0, 4) ?? []).join() === '200,100,50,0' && w(t) === 8;
  const g8 = await a.load(F + 'clear.glb', { maxSize: 8 });
  await a.upload(g8.scene);
  check('straight alpha kept', px0(await a.texture(F + 'clear.png', { maxSize: 8 })) && px0(g8.scene.getObjectByName('pillar').material.map));
  const small = await a.texture(F + 'bc.ktx2', { maxSize: 256 });
  check('mip trim', w(small) === 256, w(small));
  const sky = await a.texture(F + 'sky.hdr'); scene.background = sky; scene.environment = sky;
  if (files.includes(F + 'sky.exr')) check('exr', w(await a.texture(F + 'sky.exr')) === 512);
  if (files.includes(F + 'draco.glb')) check('draco', !!(await a.model(F + 'draco.glb')).children.length);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x77736c }));
  ground.receiveShadow = true; scene.add(ground);
  const pl = Array.from({ length: 60 }, (_, i) => ({ x: -14 + (i % 30), z: -6 - ((i / 30) | 0) * 2, scale: 0.7, color: i % 2 ? 0xc08060 : 0x8090a0 }));
  const inst = await a.instanced(F + 'tiles.pack.bin/pillar.glb', pl, { cellSize: 8 });
  scene.add(inst);
  check('packed instances', inst.meshes.length > 2, inst.meshes.length);
  check('worker', (await new Promise<any>((ok) => { const wk = new Worker(new URL('./harness.worker.ts', import.meta.url), { type: 'module' }); wk.onmessage = (e) => { ok(e.data); wk.terminate(); }; setTimeout(() => ok({}), 10000); })).tile === 19);
  check('progress', progress.length > 3 && progress.at(-1) === 1, progress.length);

  const before = r.info.memory.textures;
  a.setMemoryBudget(0.001); loaded.forEach((l) => { if (l.path.endsWith('raw.glb')) { l.value.removeFromParent(); l.release(); } });
  a.setMemoryBudget(384);
  check('evicted', r.info.memory.textures < before && a.stats().evicted === 1, { before, after: r.info.memory.textures });

  // Longest main-thread block for 12 textures of 1024 px: one burst versus the upload queue (median of 3).
  await a.compile(scene, cam);
  const measure = async (queued: boolean) => {
    const ts = Array.from({ length: 12 }, (_, i) => { const t = new THREE.DataTexture(new Uint8Array(1024 * 1024 * 4).fill(i * 20), 1024, 1024); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; return t; });
    let worst = 0, start = 0, inSlice = false;
    const up = () => { if (!queued) { const s0 = performance.now(); for (const t of ts) r.initTexture(t); worst = performance.now() - s0; return; }
      return Promise.all(ts.map((t) => a.uploads.push(() => {
        if (!inSlice) { inSlice = true; start = performance.now(); queueMicrotask(() => { worst = Math.max(worst, performance.now() - start); inSlice = false; }); }
        r.initTexture(t);
      }, 5.3e6))); };
    await up(); await Promise.resolve();
    ts.forEach((t) => t.dispose());
    return worst;
  };
  await measure(false);
  const med = async (q: boolean) => [await measure(q), await measure(q), await measure(q)].sort((x, y) => x - y)[1];
  res.upload = { burstMs: +(await med(false)).toFixed(1), queuedSliceMs: +(await med(true)).toFixed(1) };

  const city = await createCityData(a);
  if (city.manifest) {
    const id = Object.keys(city.manifest.tiles ?? {})[0];
    const tile = id ? await city.tile(id, 'land') : null;
    check('city data', !!id && !!tile, { release: city.release, layers: city.layers().length });
  }
  r.render(scene, cam); await wait(50); r.render(scene, cam);
  check('gl clean', gl.getError() === 0);
  res.stats = a.stats();
} catch (e: any) { res.error = String(e?.stack ?? e); }
(window as any).result = res;
