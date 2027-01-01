/** Contact sheets of the baked models. */
import * as THREE from 'three';
import { createEnv } from '../../../src/core/env';
import { KARTS, RACERS, liveryFor } from '../../../src/vehicles/core/catalog';
import { harmonise } from '../../../src/vehicles/karts/breezeblock/livery';
import type { DriverMeta, ItemMeta, KartMeta } from '../../../src/phone/karts/format';
import { defaultLight, makeRig } from '../../../src/phone/karts/light';
import { makeEnvMap } from '../../../src/vehicles/core/envmap';
import { itemMaterial, makeShared, useEnv, type Shared } from '../../../src/phone/karts/material';
import { itemGeometry, models, readPack, type Model } from '../../../src/phone/karts/models';
import { Fx } from '../../../src/phone/karts/fx';
import { PhoneSkip, skipGeometry } from '../../../src/phone/karts/skip';
import type { SkipMeta } from '../../../src/phone/karts/format';
import { PhoneVehicle } from '../../../src/phone/karts/vehicle';
import { main, makeRenderer, saveUrl } from './common';

const load = async (n: string) => models(await readPack(await (await fetch(`/__cursor/assets/phone/karts/${n}.bin`)).arrayBuffer()));
async function image(path: string, srgb: boolean) {
  const t = new THREE.Texture(await createImageBitmap(await (await fetch(path)).blob()));
  t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4; t.needsUpdate = true; return t;
}
async function model<M extends KartMeta | DriverMeta>(n: string) {
  const [a] = await load(n), [b] = await load(n + '-hi');
  const maps = b.lods[0].own ? { col: await image(`/out/tex/own/${n}-col.png`, true), srf: await image(`/out/tex/own/${n}-srf.png`, false) } : undefined;
  return { ...a, hi: { pack: b.pack, lod: b.lods[0], maps } } as Model<M>;
}

main(async () => {
  const Q = new URLSearchParams(location.search), W = 400, H = 300;
  const r = makeRenderer(W, H); r.toneMapping = THREE.ACESFilmicToneMapping;
  const tex = await image('/out/atlas.png', true);
  const sh: Shared = makeShared(makeRig(), tex);
  if (Q.has('env')) useEnv(sh, makeEnvMap(r, Q.has('night') ? 1 : 0), 1);
  const night = Q.has('night');
  defaultLight(sh, createEnv(night ? 22 : 15));
  sh.uRig.value.z = 0.1 + 0.25 * sh.uRig.value.x;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(night ? 0x0a1020 : 0x8fb4d6);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(50, 50).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: night ? 0x15171c : 0x55575a }));
  scene.add(ground);
  const cam = new THREE.PerspectiveCamera(32, W / H, 0.1, 100);
  const sheet = (cols: number, rows: number) => { const c = document.createElement('canvas'); c.width = cols * W; c.height = rows * H; return c; };
  const shot = (c: HTMLCanvasElement, i: number, cols: number, az: number, el: number, d: number, ty = 0.6) => {
    const a = THREE.MathUtils.degToRad(az), e = THREE.MathUtils.degToRad(el);
    cam.position.set(Math.sin(a) * Math.cos(e) * d, ty + Math.sin(e) * d, -Math.cos(a) * Math.cos(e) * d); cam.lookAt(0, ty, 0);
    r.render(scene, cam);
    c.getContext('2d')!.drawImage(r.domElement, (i % cols) * W, Math.floor(i / cols) * H);
  };
  const what = Q.get('show') ?? 'all', lod = +(Q.get('lod') ?? 0);
  const make = async (rid: string, kid: string) => {
    let l = liveryFor(kid, rid); if (kid === 'breezeblock') l = harmonise(l);
    const v = new PhoneVehicle(0, rid, kid, l, await model<KartMeta>('k-' + kid), await model<DriverMeta>('d-' + rid), sh, [lod]);
    v.state.night = sh.uRig.value.x; v.pose(0); scene.add(v.root); return v;
  };
  if (what === 'all' || what === 'racers') {
    const c = sheet(4, 3), c2 = sheet(4, 3);
    for (const [i, rc] of RACERS.entries()) {
      const v = await make(rc.id, rc.favoredKarts[0]);
      shot(c, i, 4, -38, 14, 4.6); shot(c2, i, 4, 160, 16, 4.6);
      v.dispose();
    }
    await saveUrl(`racers${lod}${night ? 'n' : ''}.jpg`, c.toDataURL('image/jpeg', 0.85));
    await saveUrl(`rear${lod}${night ? 'n' : ''}.jpg`, c2.toDataURL('image/jpeg', 0.85));
  }
  if (what === 'hero') {
    r.setSize(800, 600, false);
    const c = document.createElement('canvas'); c.width = 1600; c.height = 1200;
    const list = (Q.get('who') ?? 'mika,nadia,kilo,vela').split(',');
    for (const [i, rid] of list.entries()) {
      const v = await make(rid, Q.get('kart') ?? RACERS.find((x) => x.id === rid)!.favoredKarts[0]);
      const a = THREE.MathUtils.degToRad(+(Q.get('az') ?? 155)), e = 0.3, d = 3.6;
      cam.position.set(Math.sin(a) * Math.cos(e) * d, 0.6 + Math.sin(e) * d, -Math.cos(a) * Math.cos(e) * d); cam.lookAt(0, 0.6, 0);
      r.render(scene, cam);
      c.getContext('2d')!.drawImage(r.domElement, (i % 2) * 800, Math.floor(i / 2) * 600);
      v.dispose();
    }
    await saveUrl('hero.jpg', c.toDataURL('image/jpeg', 0.88));
  }
  if (what === 'all' || what === 'poses') {
    const c = sheet(4, 3);
    const list: [string, (v: PhoneVehicle) => void][] = [
      ['mika', (v) => { Object.assign(v.drive.input, { speed: 22, steer: 1, yawRate: 0.9, drifting: true, driftDir: 1, driftLevel: 2, slip: 0.4 }); }],
      ['nadia', (v) => { Object.assign(v.drive.input, { speed: 22, steer: -1, yawRate: -0.9 }); }],
      ['kilo', (v) => v.trigger('win')], ['vela', (v) => v.trigger('win')],
      ['mika', (v) => { Object.assign(v.drive.input, { speed: 22, mode: 'glide', airborne: true }); }],
      ['shufen', (v) => { Object.assign(v.drive.input, { speed: 22, mode: 'glide', airborne: true }); }],
      ['brine', (v) => { Object.assign(v.drive.input, { speed: 22, mode: 'water' }); }],
      ['lumi', (v) => v.trigger('cheer', 5)], ['kip', (v) => v.trigger('lose')], ['boro', (v) => v.trigger('win')],
      ['dev', (v) => v.trigger('throw', 5)], ['brine', (v) => v.trigger('win')],
    ];
    for (const [i, [rid, f]] of list.entries()) {
      const rc = RACERS.find((x) => x.id === rid)!, v = await make(rid, i === 5 ? KARTS[1].id : rc.favoredKarts[0]);
      f(v); for (let k = 0; k < 60; k++) v.step(1 / 60);
      shot(c, i, 4, i < 2 || i === 4 ? 150 : -40, 16, i === 4 || i === 5 ? 7 : 4.4, i === 4 || i === 5 ? 1.1 : 0.7);
      v.dispose();
    }
    await saveUrl('poses.jpg', c.toDataURL('image/jpeg', 0.85));
  }
  if (what === 'all' || what === 'skip') {
    const fx = new Fx(sh), [m] = await load('skip'), sk = new PhoneSkip(m.meta as SkipMeta, skipGeometry(m as Model<SkipMeta>), sh, fx), c = sheet(2, 1);
    scene.add(sk.object, fx.mesh); sk.update(0, 1); fx.flush();
    shot(c, 0, 2, -30, 15, 4, 0); shot(c, 1, 2, 150, -10, 4, 0);
    await saveUrl('skip.jpg', c.toDataURL('image/jpeg', 0.85));
    scene.remove(sk.object, fx.mesh);
  }
  if (what === 'all' || what === 'items') {
    const list = (await load('items')) as Model<ItemMeta>[], c = sheet(4, 3);
    ground.visible = false; scene.background = new THREE.Color(0x404448);
    list.forEach((m, i) => {
      const lod0 = m.lods[0], g = itemGeometry({ pack: m.pack, lod: lod0 });
      g.setAttribute('aInst', new THREE.InstancedBufferAttribute(new Float32Array([Q.has('open') ? 1 : 0, 1, 0, 0]), 4));
      const mesh = new THREE.InstancedMesh(g, itemMaterial(sh, lod0.origin, lod0.scale, lod0.morph !== undefined), 1);
      mesh.frustumCulled = false; scene.add(mesh);
      shot(c, i, 4, 30, 18, Math.max(...m.meta.size) * 2.6, 0);
      scene.remove(mesh);
    });
    await saveUrl(`items${Q.has('open') ? 'o' : ''}.jpg`, c.toDataURL('image/jpeg', 0.85));
  }
});
