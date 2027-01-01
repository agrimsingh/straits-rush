// Shared multilingual text atlas. All layout, shaping and rasterisation run in plain TypeScript
// from a baked glyph pack, so the same output appears in every browser and in Node.
import * as THREE from 'three';
import { AtlasCore, packPainter } from './atlas';
import type { TextPainter } from './atlas';
import { canvasPainter } from './fallback';
import { FontPack } from './glyphs';
import { AtlasUpload } from './upload';
import type { TextAtlas, TextAtlasOptions } from './types';

export const GLYPH_ASSET = 'buildings/text/glyphs.bin';
const SDF = true;

export interface SharedTextAtlas extends TextAtlas {
  readonly core: AtlasCore;
  /** 'baked' once the glyph pack is in use */
  readonly upload: AtlasUpload | null;
  readonly mode: 'pending' | 'baked' | 'fallback' | 'none';
}

export function createTextAtlas(o: TextAtlasOptions): SharedTextAtlas {
  const core = new AtlasCore(o.size);
  const tex = new THREE.DataTexture(core.data, o.size, core.rows, THREE.RedFormat, THREE.UnsignedByteType);
  tex.unpackAlignment = 1; tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.anisotropy = 4;
  tex.needsUpdate = true;
  const upload = Number.isInteger(Math.log2(o.size)) ? new AtlasUpload(core, tex) : null;
  let mode: SharedTextAtlas['mode'] = 'pending', loading: Promise<void> | null = null;
  const use = (p: TextPainter | null, m: SharedTextAtlas['mode']) => { mode = p ? m : 'none'; if (p) core.setPainter(p); };
  const flush = () => { if (upload) upload.flush(); else if (core.dirty) { tex.needsUpdate = true; core.takeDirty(); } };
  return {
    texture: tex, sdf: SDF, core, upload,
    get mode() { return mode; },
    ready() {
      loading ??= Promise.resolve().then(() => o.read(GLYPH_ASSET))
        .then((b) => use(packPainter(new FontPack(b), SDF), 'baked'))
        .catch((e) => { console.warn('[buildings] glyph pack unavailable, using system fonts', e); use(canvasPainter(SDF), 'fallback'); })
        .then(flush);
      return loading;
    },
    acquire(r) {
      if (mode === 'none') return null;
      if (mode === 'pending') void this.ready!();
      try { return core.acquire(r); } catch (e) { console.warn('[buildings] text', e); return null; }
    },
    release(r) { core.release(r); },
    flush,
    dispose() { core.clear(); tex.dispose(); },
  };
}

/** Let an atlas upload only changed rows into the renderer that compiles this material. */
export function bindAtlasMaterial(a: TextAtlas, ...ms: THREE.Material[]) {
  const u = (a as Partial<SharedTextAtlas>).upload;
  if (u) for (const m of ms) u.watch(m);
}
