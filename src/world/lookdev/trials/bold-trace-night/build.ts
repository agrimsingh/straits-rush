// A run of the floodlit circuit lit by light path-traced offline in Cycles (tools/lookdev/trials/bold-trace-night).
import * as THREE from 'three';
import { assetIO } from '../../../../core/assets-io';
import { extendMaterial } from '../../../../render/lighting/shared';
import { STRIDE, mergeBufs } from '../../stretch/dress/geo';
import { glowMesh } from '../../stretches/causeway/fx';
import { dropAfterUpload } from '../../../../perf/mem/dressing/textures';
import { encodeMask } from '../../stretches/merchant/pack';
import type { Hit, RunBuild, RunHooks } from '../fixtures/hooks';
import { fixturesCore } from '../fixtures/install';
import type { Run } from '../fixtures/plan';
import { Traced } from './dress';
import { HOPS, KARTS, LAMPS, roadShader, solidShader, weatherTrees } from './shade';

const NEAR = 24;

/** What differs from one traced stretch to the next. */
export interface TracedSite {
  /** Asset pack written by the pipeline, e.g. 'lookdev/trials/bold-trace-night.pack.bin'. */
  pack: string;
  /** Metres over which each end eases onto the game's road, which stays beneath; 0 for none. */
  fade: [number, number];
  /** Lay the whole last fade past the end, over a darker neighbouring deck. */
  onto?: boolean;
  gantries?: number[];
  circuit?: typeof Traced;
  /** Extra dressing, and anything the exporter should pass to the bake. */
  hooks?: Partial<RunHooks>;
  bake?: Record<string, unknown>;
}
interface Meta { light: [number, number]; probe: [number, number, number]; half: number; reach: number }

const bitmap = async (path: string) => createImageBitmap(new Blob([await assetIO.read(path)]), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });

function finish<X extends THREE.Texture>(t: X, tile: boolean, aniso: number) {
  t.flipY = false; t.anisotropy = aniso; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  if (tile) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true; return t;
}

/** An image as BC1 where the GPU takes it. Returns the texture and its GPU bytes. */
async function image(path: string, r: THREE.WebGLRenderer, o: { tile?: boolean; aniso?: number; bc?: boolean } = {}): Promise<[THREE.Texture, number]> {
  const bmp = await bitmap(path), aniso = o.aniso ?? 4;
  let w = bmp.width, h = bmp.height;
  if (!o.bc || !r.extensions.has('WEBGL_compressed_texture_s3tc')) {
    const t = new THREE.Texture(bmp); t.generateMipmaps = true;
    return [finish(t, !!o.tile, aniso), w * h * 5.33];
  }
  const cx = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
  cx.drawImage(bmp, 0, 0); bmp.close();
  let px = new Uint8Array(cx.getImageData(0, 0, w, h).data.buffer), bytes = 0;
  const mips: { data: Uint8Array; width: number; height: number }[] = [];
  for (;;) {
    const data = encodeMask(px, w, h); bytes += data.byteLength; mips.push({ data, width: w, height: h });
    if (w <= 4 || h <= 4) break;
    const next = new Uint8Array(w * h), row = w * 4;
    for (let y = 0, i = 0; y < h / 2; y++) for (let x = 0, a = y * 2 * row; x < w / 2; x++, a += 8, i += 4) for (let c = 0; c < 3; c++) next[i + c] = (px[a + c] + px[a + 4 + c] + px[a + row + c] + px[a + row + 4 + c] + 2) >> 2;
    px = next; w >>= 1; h >>= 1;
  }
  const t = new THREE.CompressedTexture(mips as unknown as ImageData[], mips[0].width, mips[0].height, THREE.RGB_S3TC_DXT1_Format as THREE.CompressedPixelFormat);
  t.generateMipmaps = false;
  return [dropAfterUpload(finish(t, !!o.tile, aniso), 'street dressing'), bytes];
}

function grid(parts: [number[], number, number][]) {
  const P: number[] = [], I: number[] = [];
  for (const [rows, n, near] of parts) {
    const b = P.length / 3;
    for (const s of rows) for (let j = 0; j <= n; j++) P.push((j / n) * 2 - 1, s, near);
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < n; j++) { const v = b + i * (n + 1) + j; I.push(v, v + 1, v + n + 2, v, v + n + 2, v + n + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
  return g;
}
function rows(R: Run, a: number, b: number) {
  const out: number[] = [a, b];
  for (let s = Math.floor(a) + 1; s < b; s++) out.push(s);
  for (const h of R.hops) for (const s of [h.s0, h.s1, h.s1 + 0.01]) if (s > a && s < b) out.push(s);
  return out.sort((x, y) => x - y);
}

/** Kart materials outlive the race, so this hook stays at module scope and keeps none of the race alive. */
function kartLight(sh: { fragmentShader: string }) {
  if (!sh.fragmentShader.includes('#include <aomap_fragment>')) return;
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 trCube[6]; uniform vec4 trK;').replace('#include <aomap_fragment>', `#include <aomap_fragment>
#ifdef SR_LIT
if (trK.x > 0.0) {
  vec3 tn = transpose(mat3(viewMatrix)) * normal, tw = tn * tn;
  vec3 te = tw.x * (tn.x > 0.0 ? trCube[0] : trCube[1]) + tw.y * (tn.y > 0.0 ? trCube[2] : trCube[3]) + tw.z * (tn.z > 0.0 ? trCube[4] : trCube[5]);
  reflectedLight.directDiffuse = reflectedLight.directDiffuse * trK.y + material.diffuseColor * te * trK.x;
  reflectedLight.indirectDiffuse *= trK.y;
  reflectedLight.directSpecular *= trK.w; reflectedLight.indirectSpecular *= trK.w;
}
#endif`);
}

async function built(b: RunBuild, site: TracedSite) {
  const { R, root, race, track: t, ctx } = b, sc = b.sc as Traced, dir = site.pack + '/';
  const meta = await assetIO.tryJson<Meta>(dir + 'meta.json');
  if (ctx.params.raw.get('traceExport') === '1') { Object.assign(window, { __tb: b, __tsite: site }); if (!meta) return; }
  if (!meta) throw new Error(`${site.pack} is missing`);
  const r = ctx.renderer;
  const [imgs, L, Pr] = await Promise.all([
    Promise.all([image(dir + 'paint.webp', r, { bc: true, aniso: 8 }), image(dir + 'wear.png', r), image(dir + 'grain.webp', r, { bc: true, tile: true }), image(dir + 'kart.png', r, { aniso: 1 })]),
    assetIO.read(dir + 'light.bin').then((x) => new Uint16Array(x)), assetIO.read(dir + 'probe.bin').then((x) => new Uint16Array(x)),
  ]);
  const tex = imgs.map((i) => i[0]), [paint, wear, grain, kart] = tex;
  const [ND, NS, NH] = meta.probe;
  const light = new THREE.DataTexture(L, meta.light[0], meta.light[1], THREE.RGBAFormat, THREE.HalfFloatType);
  const probe = new THREE.Data3DTexture(Pr, ND, NS, NH * 6); probe.format = THREE.RGBAFormat; probe.type = THREE.HalfFloatType; probe.unpackAlignment = 1;
  for (const x of [light, probe]) { x.minFilter = x.magFilter = THREE.LinearFilter; x.needsUpdate = true; }
  const len = R.s1 - R.s0, over = site.onto && site.fade[1] > 0 ? R.meet[1] + site.fade[1] : 0, n = Math.ceil(len + over) + 3, tab = new Float32Array(n * 8);
  for (let i = 0; i < n; i++) {
    const s = R.s0 + i, c = t.pointAt(0, s, 0), l = t.pointAt(0, s, 1);
    tab.set([c.x, c.y, c.z, t.sampleAt(0, s).halfWidth, l.x - c.x, l.y - c.y, l.z - c.z, 0], i * 8);
  }
  const route = new THREE.DataTexture(tab, 2, n, THREE.RGBAFormat, THREE.FloatType); route.needsUpdate = true;
  const [f0, f1] = site.fade, e1 = R.s1 + over, a0 = R.s0 + f0, a1 = f1 > 0 ? e1 - f1 : R.s1 + R.meet[1];
  const v4 = (k: number) => ({ value: Array.from({ length: k }, () => new THREE.Vector4()) });
  const U = {
    tLight: { value: light }, tProbe: { value: probe }, tRoute: { value: route }, tPaint: { value: paint }, tWear: { value: wear },
    tGrain: { value: grain }, tKart: { value: kart }, tAtlas: { value: b.atlas }, fTiles: { value: b.tiles },
    tSpan: { value: new THREE.Vector4(R.s0, 1 / len, over, n) }, tNear: { value: new THREE.Vector4(R.s0, NEAR, a0, a1) }, tMap: { value: new THREE.Vector3(meta.half, meta.reach, 0) },
    tHop: { value: Array.from({ length: HOPS }, (_, i) => { const h = R.hops[i]; return h ? new THREE.Vector3(h.s0, h.s1, h.h) : new THREE.Vector3(-9, -8, 0); }) },
    tK: { value: new THREE.Vector4(1, 1.5, 20, 1.8) }, tK2: { value: new THREE.Vector4(3.0, 0.6, 1.5, 0.89) }, tK3: { value: new THREE.Vector4(f0, f1, 0.35, 0.15) }, tK4: { value: ctx.params.raw.get('traceWear') === 'proc' ? new THREE.Vector4(0, 0.45, 0.7, 0) : new THREE.Vector4(0.45, 0, 0.7, 0) },
    tLamp: v4(LAMPS), tKarts: v4(KARTS), tKartF: v4(KARTS),
  };

  // Solids carry their place on the route.
  const buf = mergeBufs([...sc.chunks.values()].map((g) => g.b)), ax = new Float32Array(buf.n * 2), A = buf.a;
  let hint = (R.s0 + R.s1) / 2;
  for (let i = 0; i < buf.n; i++) {
    const o = i * STRIDE, l = t.locateOn(0, A[o], A[o + 1], A[o + 2], hint); hint = l.s;
    const q = t.sampleAt(0, l.s);
    A[o + 16] = l.s; A[o + 17] = l.offset; A[o + 18] = A[o + 1] - l.y; A[o + 19] = l.halfWidth;
    ax[i * 2] = q.left.x; ax[i * 2 + 1] = q.left.z;
  }
  const sg = buf.geometry(); sg.setAttribute('dAx', new THREE.BufferAttribute(ax, 2));
  const rm = roadShader(U), fm = roadShader(U, true), sm = solidShader(U);
  for (const c of [...root.children]) if (c.name !== 'fixtures-fence') { c.removeFromParent(); (c as THREE.Mesh).geometry.dispose(); }
  const near = Array.from({ length: NEAR * 8 + 1 }, (_, i) => i / 8);
  const road = new THREE.Mesh(grid([[rows(R, a0, a1), 16, 0], [near, 128, 1]]), rm); road.frustumCulled = false; road.name = 'trace-road';
  const ends: [number[], number, number][] = [];
  if (f0 > 0) ends.push([rows(R, R.s0, a0), 16, 0]);
  if (f1 > 0) ends.push([rows(R, over > 0 ? a1 - 0.5 : a1, e1), 16, 0]);
  const fade = new THREE.Mesh(grid(ends), fm); fade.frustumCulled = false; fade.name = 'trace-fade'; fade.renderOrder = 2.5; // Over the game's paint and decals.
  const solid = new THREE.Mesh(sg, sm); solid.name = 'trace-solid';
  const env = { value: new THREE.Vector4(1, 0.3, 1, 1) }, glow = glowMesh(sc.halos, env), gm = glow.material as THREE.ShaderMaterial;
  // Glare thins out with distance so far heads don't merge.
  gm.vertexShader = gm.vertexShader.replace('smoothstep(250.0, 500.0, d)', 'smoothstep(30.0, 120.0, d)');
  for (const o of [road, fade, solid, glow]) { o.userData.noReflection = true; o.matrixAutoUpdate = false; root.add(o); }
  root.userData.texMB = +((imgs.reduce((m, i) => m + i[1], 0) + L.byteLength + Pr.byteLength) / 1e6).toFixed(1);

  // One head in three carries the sheen.
  const lamps = (sc.lamps ?? []).filter((_, i) => i % 3 === 0).map((l) => ({ ...l, s: t.locateOn(0, l.p[0], l.p[1], l.p[2], hint).s }));

  // The kart takes its light from the probes around it.
  const cube = Array.from({ length: 6 }, () => new THREE.Vector3()), kU = { trCube: { value: cube }, trK: { value: new THREE.Vector4(0, 0.4, 1.5, 0.4) } };
  const sample = (s: number, d: number, f: number, out: THREE.Vector3) => {
    const i = Math.min(NS - 1, Math.max(0, Math.floor(((s - R.s0) / len) * NS))), j = Math.min(ND - 1, Math.max(0, Math.floor((d / (2 * meta.reach) + 0.5) * ND)));
    const o = (((f * NH + 1) * NS + i) * ND + j) * 4, h = THREE.DataUtils.fromHalfFloat;
    return out.set(h(Pr[o]), h(Pr[o + 1]), h(Pr[o + 2]));
  };
  const seen = new WeakSet<THREE.Material>(), faces = Array.from({ length: 6 }, () => new THREE.Vector3());
  let decal: THREE.InstancedMesh | null = null;
  const adopt = () => {
    if (!decal?.parent) decal = (race.root.getObjectByName('contactshadow') as THREE.InstancedMesh | undefined) ?? null;
    race.root.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (!m || !m.isMeshStandardMaterial || seen.has(m) || !/kart|creature/.test(m.name)) return;
      seen.add(m);
      extendMaterial(m, { id: 'trace-kart', order: 1001, uniforms: kU, apply: kartLight });
    });
  };
  const c0 = R.p((R.s0 + R.s1) / 2, 0), trees = weatherTrees(ctx.scene, c0[0], c0[2], len / 2 + 40);
  const tick = () => { adopt(); trees.scan(); };
  tick(); b.every(tick);

  // The older decals give way to the traced shadow. The vehicles' shared decal carries no instance colour and wins.
  let hid = false;
  const hide = (on: boolean) => {
    if (!decal || on === hid) return;
    hid = on; decal.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m) m.visible = !on; });
  };
  const leave = fixturesCore()?.join({ s0: R.s0, s1: R.s1, frame(_c, w) { if (w <= 0) { hide(false); kU.trK.value.x = 0; } } });

  const fwd = new THREE.Vector3(), W = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  const order: { id: number; d: number }[] = [];
  // Across each fade the game's decal stays under this shadow, so the two crossfade with the road.
  const mine = (s: number) => s > R.s0 && s < e1, covered = (s: number) => s > a0 + (f0 > 0 ? 1.5 : 0) && s < a1 - (f1 > 0 ? 1.5 : 0);
  let at = hint;
  b.frame((cam, w) => {
    const l = t.locateOn(0, cam.position.x, cam.position.y, cam.position.z, at); at = l.s;
    const k = b.rig.uniforms.fK.value.x;
    U.tK.value.x = k; env.value.y = 0.5 * k;
    cam.getWorldDirection(fwd);
    const q = t.sampleAt(0, l.s), dirn = fwd.x * q.tangent.x + fwd.z * q.tangent.z >= 0 ? 1 : -1;
    U.tNear.value.x = dirn > 0 ? Math.floor(l.s) - 4 : Math.floor(l.s) - NEAR + 4;
    const ahead = lamps.map((p) => ({ p, k: (p.s - l.s) * dirn })).filter((x) => x.k > -10 && x.k < 90).sort((x, y) => x.k - y.k);
    U.tLamp.value.forEach((v, i) => { const x = ahead[i]; if (x) v.set(x.p.p[0], x.p.p[1], x.p.p[2], x.p.w * 1.5 * Math.min(1, (90 - x.k) / 40, (x.k + 10) / 10)); else v.set(0, -999, 0, 0); });

    const own = !!decal?.instanceColor;
    order.length = 0;
    for (let id = 0; id < race.sim.karts.length; id++) { const p = race.pose(id).pos; order.push({ id, d: id === race.focus ? -1 : p.distanceToSquared(cam.position) }); }
    order.sort((x, y) => x.d - y.d);
    for (let i = 0; i < KARTS; i++) {
      const K = U.tKarts.value[i], id = order[i]?.id;
      K.w = 0;
      if (id === undefined || order[i].d > 3600) continue;
      const p = race.pose(id), kl = t.locateOn(0, p.pos.x, p.pos.y, p.pos.z, at);
      // Height over this road, which stays steady across the lip of a hop.
      const air = Math.max(0, p.pos.y - kl.y - R.rise(kl.s));
      if (own) {
        K.set(p.pos.x, p.pos.y, p.pos.z, Math.max(0.15, 1 - air / 3.5) * (mine(kl.s) ? 1 : 0));
        U.tKartF.value[i].set(-Math.sin(p.heading), -Math.cos(p.heading), Math.max(-1, Math.min(1, kl.offset / 5)), air);
      }
      if (i === 0) {
        hide(own && covered(kl.s));
        const c = t.sampleAt(0, kl.s);
        faces.forEach((f, j) => sample(kl.s, kl.offset, j, f));
        // Rotate the route-axis cube into world axes.
        W.forEach(([x, y, z], j) => {
          const a = x * c.left.x + z * c.left.z, f = x * c.tangent.x + z * c.tangent.z;
          cube[j].set(0, 0, 0).addScaledVector(faces[a > 0 ? 0 : 1], a * a).addScaledVector(faces[y > 0 ? 2 : 3], y * y).addScaledVector(faces[f > 0 ? 4 : 5], f * f).multiplyScalar(k * kU.trK.value.z);
        });
        kU.trK.value.x = w;
      }
    }
  });
  if (ctx.params.raw.has('traceTune')) Object.assign(window, { __tb: b, __tu: { U, kU, trees } });
  b.undo(() => { hide(false); trees.release(); leave?.(); kU.trK.value.x = 0; for (const x of [...tex, light, probe, route, rm, fm, sm, gm]) x.dispose(); });
}

/** Hooks for a traced run. */
export function tracedRun(site: TracedSite): RunHooks {
  const f0 = site.fade[0], f1 = site.onto ? 0 : site.fade[1];
  // The game's road and paint stay under the fades, with room for long triangles.
  const open = (h: Hit, R: Run, pad = 0) => h.s > R.s0 + (f0 > 0 ? f0 + pad : -9) && h.s < R.s1 - (f1 > 0 ? f1 + pad : -9);
  return {
    plan(R) { if (site.gantries) { const g = site.gantries; R.gantries = () => g; } },
    circuit: site.circuit ?? Traced,
    dress(sc) { (sc as Traced).extras(); },
    shadows: 'classic',
    offRoad: true,
    // The kit's road under rails would show through the displaced surface.
    cuts: {
      road: (h, _std, R) => h.o < -0.3 && Math.abs(h.h) < 0.3 && open(h, R, 6),
      overlay: (h, std, R) => std && open(h, R),
      paint: (h, std, R) => std && open(h, R),
    },
    ...site.hooks,
    built: (b) => built(b, site),
  };
}

export default tracedRun({
  pack: 'lookdev/trials/bold-trace-night.pack.bin', fade: [24, 24], onto: true, gantries: [1212],
  // Fullerton Road's bus line stays broken past the hop.
  bake: { kartAt: 1125, dash: [{ s0: 1178, s1: 1205, d0: 1.7, d1: 2.6, phase: 1169.97, pitch: 2.5, on: 1.5 }], clear: [{ s0: 1169, s1: 1174, d0: 2.6, d1: 5.3 }] },
});
