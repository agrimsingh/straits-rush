import * as THREE from 'three';
import { injectChunk, patchMaterial } from '../../core/renderBridge';
import type { BuildOpts, KartInstance, KartModelDef, VehicleEnv } from '../../core/types';
import { heroKart } from '../../hero/heroa/kart';
import { canLoad, parse, type HeroHeader } from '../../hero/heroa/format';
import type { KartSpec } from '../kit/assemble';

type RivalHeader = HeroHeader & { rivalTex?: HeroHeader['tex'] };

/** The same packed file, with its header pointing at the small atlas stored for rivals. */
export function rivalView(buf: ArrayBuffer): ArrayBuffer {
  const f = parse<RivalHeader>(buf);
  if (!f.header.rivalTex) return buf;
  // res 0 decodes the stored textures at their own size.
  const js = new TextEncoder().encode(JSON.stringify({ ...f.header, res: 0, tex: f.header.rivalTex }));
  const n = (js.length + 3) & ~3;
  const out = new Uint8Array(8 + n + f.data.length);
  out.set(new Uint8Array(buf, 0, 4));
  new DataView(out.buffer).setUint32(4, n, true);
  out.fill(32, 8, 8 + n); out.set(js, 8); out.set(f.data, 8 + n);
  return out.buffer;
}

const swap = (src: string, a: string, b: string) => src.replace(a, () => b);

/** Louvre's own finish over the shared hero shader: spin-blurred spokes, amber indicators, darker day lenses. */
export function louvreShader(sh: { vertexShader: string; fragmentShader: string }) {
  let v = injectChunk(sh.vertexShader, 'skinning_pars_vertex', 'varying float vLvSpoke;');
  v = swap(v, 'vHUv = uv; vHSplit = aSplit;', `vHUv = uv; vHSplit = aSplit;
vLvSpoke = abs(aSurf.w * 8.0 - 1.25) < 0.1 ? 1.0 : 0.0;
if (vLvSpoke > 0.5) {
  // aSplit holds how far this spoke edge travels around the axle at full blur.
  vec2 axle = position.z > 0.0 ? vec2(0.235, 0.625) : vec2(0.225, -0.625);
  vec2 rel = position.yz - axle;
  float ang = aSplit / max(length(rel), 0.02) * hD[3].x * 0.8;
  float cs = cos(ang), sn = sin(ang);
  transformed.yz = axle + vec2(rel.x * cs + rel.y * sn, rel.y * cs - rel.x * sn);
  vHSplit = -1.0;
}`);
  sh.vertexShader = v;
  let f = injectChunk(sh.fragmentShader, 'common', 'varying float vLvSpoke;');
  f = swap(f, 'hC = vec3(0.16, 0.005, 0.004) * hA.r;', 'hC = mix(vec3(0.09, 0.001, 0.002), vec3(0.36, 0.09, 0.003), hA.b) * hA.r;');
  f = swap(f, 'diffuseColor.rgb = clamp(hC, 0.02, 0.9);', `float lvBlur = vLvSpoke * vHLit.z;
hC *= mix(1.0, 0.38, lvBlur); hR = mix(hR, 0.5, lvBlur); hCoat *= 1.0 - 0.7 * lvBlur;
diffuseColor.rgb = clamp(hC, 0.02, 0.9);`);
  sh.fragmentShader = f;
}

const finished = new WeakSet<THREE.Material>();
function finish(k: KartInstance): KartInstance {
  const mesh = k.object.getObjectByName('hero-louvre') as THREE.Mesh | undefined;
  if (!mesh) return k;
  const apply = () => {
    for (const m of [mesh.material, ...(mesh.userData.prewarmMaterials ?? [])] as THREE.Material[]) {
      if (finished.has(m)) continue;
      finished.add(m);
      patchMaterial(m, { id: 'louvre-finish', order: -5, apply: louvreShader });
    }
  };
  apply();
  return { ...k, setLod: (l) => { k.setLod(l); apply(); } };
}

/** Hero kart with Louvre's finish, whose rivals share one reduced atlas. */
export function louvreKart(base: KartSpec, asset: string): KartModelDef {
  const lead = heroKart(base, { asset });
  const key = asset + '#rival';
  const rival = heroKart(base, { asset: key });
  const pick = (env: VehicleEnv, o: BuildOpts): [KartModelDef, VehicleEnv] => {
    if (!canLoad(env) || !(o.rival || o.hero === false || o.minLod > 0)) return [lead, env];
    const src = env.assets;
    const assets = Object.create(src, {
      binary: { value: async (p: string) => (p === key ? rivalView(await src.binary(asset)) : src.binary(p)) },
      release: { value: (p: string) => src.release(p === key ? asset : p) },
    }) as VehicleEnv['assets'];
    return [rival, { ...env, assets }];
  };
  return {
    id: base.id,
    build: (env, o) => { const [d, e] = pick(env, o); return Promise.resolve(d.build(e, o)).then(finish); },
    sample: (env, o) => { const [d, e] = pick(env, o); return Promise.resolve(d.sample!(e, o)).then(finish); },
  };
}
