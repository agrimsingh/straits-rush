/** Puts the traced daylight on the trees of the Bayfront stretch while the sun stands where it was traced. */
import { ClampToEdgeWrapping, Data3DTexture, LinearFilter, RGBAFormat, UnsignedByteType, Vector3 } from 'three';
import type { Group, Mesh, ShaderMaterial } from 'three';
import { assetIO } from '../../../core/assets-io';
import type { WorldContext } from '../../../core/world-types';
import { brokenShader } from '../dense/stream';
import { LOOKS, SLOTS, pack, patch, type LightHead, type Look } from './light';

export const PACK = 'vegetation/daytrace.pack.bin';
/** The stretch whose trees were traced. */
const RUN = 'baked:bayfront';

export interface Host { update(): void; dispose(): void }

function volume(buf: ArrayBuffer, n: [number, number, number]) {
  const t = new Data3DTexture(new Uint8Array(buf), n[0], n[1], n[2]);
  t.format = RGBAFormat; t.type = UnsignedByteType;
  t.minFilter = t.magFilter = LinearFilter; t.wrapS = t.wrapT = t.wrapR = ClampToEdgeWrapping;
  t.generateMipmaps = false; t.unpackAlignment = 1; t.needsUpdate = true;
  return t;
}

export async function build(ctx: WorldContext, scene: Group, look: string): Promise<Host | null> {
  const foliage = scene.getObjectByName(RUN)?.getObjectByName('baked-foliage');
  if (!foliage) return null;
  const file = await assetIO.pack(PACK, { mode: 'whole' }).catch(() => null);
  if (!file) return null;
  await file.preload();
  const head = JSON.parse(await file.text('light.json')) as LightHead;
  const [A, B] = await Promise.all([file.read('a.bin'), file.read('b.bin')]);
  file.unload();
  const size = head.n[0] * head.n[1] * head.n[2] * 4;
  if (head.v !== 1 || A.byteLength !== size || B.byteLength !== size) return null;

  const tex = [volume(A, head.n), volume(B, head.n)], K = new Float32Array(SLOTS);
  let cur: Look = { ...(LOOKS[look] ?? LOOKS.base) };
  const tune = (l: string | Partial<Look>) => { cur = typeof l === 'string' ? { ...(LOOKS[l] ?? LOOKS.base) } : { ...cur, ...l }; pack(cur, K); };
  tune(cur);
  const made = new Map<ShaderMaterial, ShaderMaterial>(), swaps: [Mesh, ShaderMaterial, ShaderMaterial][] = [];
  let sun: Vector3 | null = null;
  try {
    foliage.traverse((o) => {
      const m = o as Mesh;
      if (m.name !== 'foliage-leaves' && m.name !== 'foliage-bark') return;
      const old = m.material as ShaderMaterial;
      let mat = made.get(old);
      if (!mat) {
        const frag = patch(old.fragmentShader, m.name === 'foliage-bark' ? 'bark' : 'leaf', head);
        mat = old.clone();
        mat.uniforms = { ...old.uniforms, dtA: { value: tex[0] }, dtB: { value: tex[1] }, dtK: { value: K } };
        mat.fragmentShader = frag; mat.name = `${old.name}-daytrace`;
        made.set(old, mat); sun = old.uniforms.fSunDir.value as Vector3;
      }
      swaps.push([m, old, mat]);
    });
  } catch (e) { for (const m of made.values()) m.dispose(); throw e; }
  const traced = new Vector3(...head.sun).normalize(), mats = [...made.values()];
  let on = true, shown = false, frames = 0, dead = false;
  const show = (v: boolean) => { if (v === shown) return; shown = v; for (const [m, a, b] of swaps) m.material = v ? b : a; };
  const update = () => {
    // Another hour or heavy cloud hands the trees back to their own light.
    const e = ctx.env;
    show(on && !dead && !!sun && sun.dot(traced) > 0.985 && e.rain < 0.3 && e.night < 0.3);
    if (shown && ++frames === 60 && brokenShader(ctx.renderer, mats)) { dead = true; show(false); console.warn('[daytrace] shader failed to compile'); }
  };
  const win = window as unknown as { __daytrace?: unknown };
  if (ctx.params.raw.has('vegdebug')) win.__daytrace = { setActive: (v: boolean) => { on = v; update(); }, tune, mats, stats: () => ({ shown, meshes: swaps.length, texMB: (size * 2) / 1048576 }) };
  update();
  return {
    update,
    dispose() { show(false); dead = true; for (const m of mats) m.dispose(); for (const t of tex) t.dispose(); delete win.__daytrace; },
  };
}
