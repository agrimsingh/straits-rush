// Runtime side of per-site texture atlases: loading and the shader variant that samples them.
import { releaseAfterUpload } from '../../../core/releaseCopy';
import * as THREE from 'three';
import { KTX2Loader } from '../../../perf/mem/loaders/ktx2';
import { pretrimKtx } from '../../../perf/mem/loaders/trim';
import { assetIO } from '../../../core/assets-io';
import { leanImage } from '../render/texpack';
import type { LeanMode } from '../render/texpack';
import type { TexKind } from '../render/texpack-core';
import { HERO_DIR } from './format';
import type { HeroEntry } from './format';
import { FRAG_MAIN, FRAG_PARS, VERT_MAIN } from './glsl';
import { decodePixels } from './textures';

function patch(src: string, edits: [string, string][]) {
  for (const [a, b] of edits) { if (!src.includes(a)) throw new Error(`hero atlas shader: '${a}' missing`); src = src.replace(a, b); }
  return src;
}

export const ATLAS_VERT_EDITS: [string, string][] = [['vS5 = vec4(0.0);', 'vS5 = vS3.w > 0.5 ? hF(hs, 5) : vec4(0.0);']];
export const ATLAS_VERT = patch(VERT_MAIN, ATLAS_VERT_EDITS);
export const ATLAS_DECL = 'uniform sampler2D hAtA; uniform sampler2D hAtN; uniform sampler2D hAtO;\n';
export const ATLAS_PARS = `${ATLAS_DECL}${FRAG_PARS}`;
export const ATLAS_MAIN_EDITS: [string, string][] = [
  ['if (hBld.z > 0.5 && vHRel.x > 0.0)', 'if (hBld.z > 0.5 && vHRel.x > 0.0 && (vS0.w > 199.5 || vS3.w < 0.5))'],
  ['float sc = vS1.x / m0.w; vec2 uv = vHUv * sc, gx = dx * sc, gy = dy * sc;',
    `int am = int(vS3.w + 0.5);
  // atlas faces carry unique UVs, so their scan is projected in world metres
  vec2 suv = am > 0 ? vec2(dot(vHWorld, T), dot(vHWorld, B)) : vHUv, sdx = am > 0 ? vec2(dot(dpx, T), dot(dpx, B)) : dx, sdy = am > 0 ? vec2(dot(dpy, T), dot(dpy, B)) : dy;
  float sc = vS1.x / m0.w; vec2 uv = suv * sc, gx = sdx * sc, gy = sdy * sc;`],
  ['float foot = max(min(length(dx), length(dy)), 0.25 * max(length(dx), length(dy)));', 'float foot = max(min(length(sdx), length(sdy)), 0.25 * max(length(sdx), length(sdy)));'],
  ['  o.r = mix(1.0, o.r, calm);',
    `vec2 auv = vec2(vHUv.x, 1.0 - vHUv.y), adx = dx * vec2(1.0, -1.0), ady = dy * vec2(1.0, -1.0);
  vec3 ao3 = vec3(1.0, 0.8, 0.0);
  if (am > 0) {
    vec3 at = vS5.w > 0.5 ? pow(vec3(floor(vS5.w / 65536.0), mod(floor(vS5.w / 256.0), 256.0), mod(vS5.w, 256.0)) / 255.0, vec3(2.2)) : vec3(1.0);
    if ((am & 1) != 0) a = mix(a, textureGrad(hAtA, auv, adx, ady).rgb * at, vS5.x);
    if ((am & 12) != 0) ao3 = textureGrad(hAtO, auv, adx, ady).rgb;
  }
  o.r = mix(1.0, o.r, calm);`],
  ['float rough = vS1.w >= 0.0 ? o.g - m1.x + vS1.w : o.g;', 'float rough = vS1.w >= 0.0 ? o.g - m1.x + vS1.w : (am & 4) != 0 ? ao3.g : o.g;'],
  ['ho.metal = vS3.z > 0.5 ? vS3.z - 1.0 : m1.y;', 'ho.metal = vS3.z > 0.5 ? vS3.z - 1.0 : (am & 4) != 0 ? ao3.b : m1.y;'],
  ['  ho.n = normalize(RN + Tu * bn.x + Bv * bn.y);\n  ho.ao *= o.r;',
    `if (am > 0) {
    vec2 an = (am & 2) != 0 ? (textureGrad(hAtN, auv, adx, ady).xy * 2.0 - 1.0) * vS5.y : vec2(0.0);
    ho.n = normalize(RN + (Tu * an.x + Bv * an.y) / max(sqrt(max(1.0 - dot(an, an), 0.0)), 0.3) + T * bn.x + B * bn.y);
    ho.ao *= mix(1.0, ao3.r, vS5.z);
  } else ho.n = normalize(RN + Tu * bn.x + Bv * bn.y);
  ho.ao *= o.r;`],
];
export const ATLAS_MAIN = patch(FRAG_MAIN, ATLAS_MAIN_EDITS);

export interface AtlasTextures { uniforms: Record<string, THREE.IUniform>; bytes: number; dispose(): void }

/** Loads one hero's atlas, dropping mips above `max`. With `lean`, plain images are capped and compressed too, or only capped with `'cap'`. */
export async function loadAtlas(a: NonNullable<HeroEntry['atlas']>, renderer: THREE.WebGLRenderer | null, max: number, blank: THREE.Texture, lean: LeanMode = false): Promise<AtlasTextures> {
  let k: KTX2Loader | null = null, bytes = 0; const held: THREE.Texture[] = [];
  const aniso = Math.min(8, renderer?.capabilities.getMaxAnisotropy() ?? 4);
  const one = async (f: string | undefined, kind: TexKind): Promise<THREE.Texture> => {
    const srgb = kind === 'color';
    if (!f) return blank;
    const buf = await assetIO.read(HERO_DIR + f); let t: THREE.Texture, packed: Awaited<ReturnType<typeof leanImage>> | null;
    if (f.endsWith('.ktx2')) {
      if (!k) { k = new KTX2Loader(); if (renderer) k.detectSupport(renderer); else (k as any).workerConfig = { astcSupported: false, astcHDRSupported: false, etc1Supported: false, etc2Supported: false, dxtSupported: false, bptcSupported: false, pvrtcSupported: false }; }
      const c = await new Promise<THREE.CompressedTexture>((ok, no) => k!.parse(pretrimKtx(buf, max), (x) => ok(x as THREE.CompressedTexture), no));
      let mips = c.mipmaps as { data: Uint8Array; width: number; height: number }[];
      while (mips.length > 1 && Math.max(mips[0].width, mips[0].height) > max) mips = mips.slice(1);
      c.mipmaps = mips; c.image = { width: mips[0].width, height: mips[0].height };
      bytes += mips.reduce((s, m) => s + m.data.byteLength, 0); t = c;
    } else if (lean && (packed = await leanImage(buf, f.endsWith('.png') ? 'image/png' : 'image/webp', kind, max, renderer, lean !== 'cap', false).catch((e) => { console.warn(`[hero] ${f} left unpacked`, e); return null; }))) {
      t = packed.tex; bytes += packed.bytes;
    } else {
      const im = await decodePixels(buf, f.endsWith('.png') ? 'image/png' : 'image/webp');
      t = new THREE.DataTexture(new Uint8Array(im.data.buffer), im.w, im.h);
      t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; bytes += im.w * im.h * 5.3;
    }
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = aniso; t.needsUpdate = true; held.push(releaseAfterUpload(t, 'hero atlases'));
    return t;
  };
  try {
    const [A, N, O] = await Promise.all([one(a.albedo, 'color'), one(a.normal, 'normal'), one(a.orm, 'data')]);
    return { uniforms: { hAtA: { value: A }, hAtN: { value: N }, hAtO: { value: O } }, bytes, dispose: () => held.forEach((t) => t.dispose()) };
  } catch (e) { held.forEach((t) => t.dispose()); throw e; }
  finally { (k as KTX2Loader | null)?.dispose(); }
}
