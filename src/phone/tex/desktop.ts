/** What ctx.assets does differently on phones. */
import * as THREE from 'three';
import { assetIO, assetKey, assetUrlRemap } from '../../core/assets-io';
import { phoneAssets, type PhoneAssetHook } from '../../world/engine/assets/phoneHook';
import { extOf } from '../../world/engine/assets/textures';
import { PHONE_BUDGET } from '../budget';
import { flipUv, readTexture } from './cache';
import { ktxHeader } from './formats';
import { guardRenderer } from './guard';
import { decodeFallback } from './image';
import { sharedLoader, texInfo, uploadAndFree, type TexInfo } from './loader';
import { findRemap, hasRemaps } from './remap';

const live = new Map<TexInfo, string>();
export const desktopStats = { loaded: 0, downloaded: 0 };
export const desktopTextures = () => [...live].map(([i, path]) => ({ path, ...i }));

function track(t: THREE.Texture, path: string) {
  const i = texInfo(t);
  if (!i || live.has(i)) return;
  live.set(i, path); desktopStats.loaded++;
  t.addEventListener('dispose', () => live.delete(i));
}

const isOwn = (k: string) => k.startsWith('phone/');
let cap = PHONE_BUDGET.texture.max;
const limit = (k: string, max: number, own?: number) => Math.min(own ?? (Number.isFinite(max) ? max : isOwn(k) ? PHONE_BUDGET.texture.atlas : cap), PHONE_BUDGET.texture.atlas);

const sampler = (t: THREE.Texture) => `${t.colorSpace}|${t.wrapS}|${t.wrapT}|${t.minFilter}|${t.magFilter}|${t.anisotropy}|${t.flipY}`;

export function installDesktopHook(max = PHONE_BUDGET.texture.max) {
  cap = max;
  if (phoneAssets.hook) return;
  const hook: PhoneAssetHook = {
    attach(r) { if (r) guardRenderer(r, sharedLoader(r).choice.caps, cap); },
    path: (p) => findRemap(p)?.to ?? p,
    maxSize: (p, m) => limit(assetKey(p), m),
    ktx: (r, m, path) => sharedLoader(r).adapter(Number.isFinite(m) ? m : cap, path && assetKey(path)),
    texture(r, path, o, max, read, io, anisotropy) {
      const k = assetKey(path), e = extOf(k);
      if (e === 'hdr' || e === 'exr') return null;
      const remap = findRemap(k);
      if (!remap && !isOwn(k) && e !== 'ktx2') return null;
      const src = remap?.to ?? k, size = limit(k, max, remap?.maxSize);
      return (async () => {
        const { file, buf } = remap || isOwn(k) ? await readTexture(src, { index: () => io.index(), read }) : { file: src, buf: await read(path) };
        desktopStats.downloaded += buf.byteLength;
        const wasImage = e !== 'ktx2', flip = o.flipY ?? wasImage;
        let t: THREE.Texture;
        if (ktxHeader(buf)) {
          t = await sharedLoader(r).parse(buf, size);
          if (o.srgb !== undefined) t.colorSpace = o.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
          else if (wasImage) t.colorSpace = THREE.SRGBColorSpace;
          if (flip && (!remap || remap.flip === 'uv')) flipUv(t);
        } else t = await decodeFallback(buf, file, size, flip, o.srgb ?? true);
        if (o.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = Math.min(anisotropy, 4);
        t.name ||= file;
        track(t, file);
        return t;
      })();
    },
    uploaded(r, textures) {
      const groups = new Map<object, THREE.Texture[]>();
      for (const t of textures) {
        if (!texInfo(t)) continue;
        const g = groups.get(t.source);
        if (g) g.push(t); else groups.set(t.source, [t]);
      }
      for (const g of groups.values()) {
        const owner = texInfo(g[0])!.owner ?? g[0].name;
        track(g[0], owner);
        // Clones with other sampler settings need their own upload, so keep the pixels for those.
        if ((g[0] as any).isCompressedTexture && isOwn(owner) && g.every((t) => sampler(t) === sampler(g[0]))) uploadAndFree(r, g[0]);
      }
    },
  };
  phoneAssets.hook = hook;
  const read = assetIO.read;
  assetIO.read = (p) => read(findRemap(p)?.to ?? p);
  const ROOT = '/__cursor/assets/';
  assetUrlRemap.fn = (url) => {
    if (!hasRemaps()) return url;
    const i = url.indexOf(ROOT);
    if (i < 0 || (i > 0 && !/^https?:\/\/[^/]+$/.test(url.slice(0, i)))) return url;
    const to = findRemap(url.slice(i + ROOT.length))?.to;
    // Pages cannot show .ktx2 in an <img>.
    return to && extOf(to) !== 'ktx2' ? url.slice(0, i + ROOT.length) + to : url;
  };
}
