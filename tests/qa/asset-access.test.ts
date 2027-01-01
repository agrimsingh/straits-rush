import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

/**
 * Runtime code that touches asset URLs or calls fetch itself. New code should use assetIO, ctx.assets,
 * fetchAssetUrl(), assetImageUrl(url, img) or setImageSrc() from src/core/assets-io.ts.
 */
const ALLOWED: Record<string, string | null> = {
  'src/core/assets-io.ts': null,
  'src/phone/menus/art.ts': null, // phone version
  'src/phone/menus/backdrop.ts': null, // phone version
  'src/phone/tex/desktop.ts': null, // phone version
  'src/phone/tex/index.ts': null, // phone version
  'src/phone/tex/loader.ts': null, // phone version
  'src/phone/tex/pool.ts': null, // phone version
  'src/safeguards/staleBuild.ts': null, // build.json, fetched uncached with a timeout
  'src/world/engine/assets.ts': null,
  'src/world/engine/assets/textures.ts': null, // blob URLs and glTF side files
  'src/generated/cityData.ts': null,
  'src/audio/live/runtime.ts': null, // fetched by loader.ts through fetchAssetUrl
  'src/render/materials/textures.ts': null,
  'src/render/sky/hdri/index.ts': null,
  'src/ui/redesign/plates.ts': null,
  'src/world/transit/kit/baked/manifest.ts': null, // read through ctx.assets
  'src/world/vegetation/core/env.ts': null, // host.url has no callers
  'src/world/vegetation/core/model.ts': null,
  'src/characters/preview/stage.ts': null,
  'src/debug/replay/view/storage.ts': null,
  'src/world/landmarks/_kit/preview/main.ts': null,
  'src/ui/brand/courseArt.ts': null, // shown through setImageSrc and assetImageUrl
  'src/ui/brand/vehicleArt.ts': null, // readyAssetUrl
  'src/vehicles/ui.ts': null, // only vehicleArt.ts hands these URLs out
  'src/characters/kit/preview.ts': null,
  'src/world/data/loader.ts': null,
  'src/world/interiors/venues/chinatown-complex/build.ts': null,
  'src/world/interiors/venues/flower-dome/bake.ts': null,
  'src/world/interiors/venues/flower-dome/build.ts': null,
  'src/world/interiors/venues/maxwell/build.ts': null,
  'src/world/interiors/venues/national-gallery/art.ts': null,
  'src/world/interiors/venues/national-gallery/build.ts': null,
  'src/world/landmarks/_kit/runtime.ts': null,
  'src/world/roads/furniture/obstacles-load.ts': null, // passes the asset root to its worker
  'src/world/roads/furniture/obstacles.worker.ts': null, // setWorkerReader
  'src/world/roads/runtime/roads.builder.ts': null, // setWorkerReader
};

const DIRECT = [
  /(?<![\w$.]|private |async )fetch\s*\(/,
  /\b(?:window|self|globalThis)\.fetch\b/,
  /(?<![\w$.])fetchAsset\s*\(/,
  /(?<!public\/)__cursor\/assets/,
  /\bassets\??\.url\s*\(/,
  /\bhost\.url\s*\(/,
  /\bASSET_ROOT\b/,
  /new XMLHttpRequest|importScripts\s*\(/,
  /new (?:THREE\.)?(?:Texture|Image|ImageBitmap|File|Audio|CubeTexture|Object)Loader\s*\(/,
  /\bsetAssetReader\s*\(/,
];
const SKIP = /(?:^|\/)(?:tools|tool|dev|node_modules)(?:\/|$)|\.test\.ts$|\.d\.ts$/;
const OFFLINE = /from ['"](?:node:)?fs(?:\/promises)?['"]/;

function* sources(dir: string): Generator<string> {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name).split('\\').join('/');
    if (SKIP.test(p)) continue;
    if (e.isDirectory()) yield* sources(p);
    else if (/\.(?:ts|tsx|js|css)$/.test(p)) yield p;
  }
}

function directAccess(text: string): string[] {
  const code = text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' ')).replace(/(^|\s)\/\/.*$/gm, '$1');
  return code.split('\n').flatMap((l, i) => (DIRECT.some((r) => r.test(l)) ? [`${i + 1}: ${l.trim().slice(0, 120)}`] : []));
}

it('recognises direct asset access', () => {
  for (const s of ['await fetch(u)', "const b = '/__cursor/assets/x/'", 'img.src = ctx.assets.url(p)', 'new THREE.TextureLoader()']) expect(directAccess(s)).toHaveLength(1);
  for (const s of ['// fetch(u)', '/** /__cursor/assets/x */', 'await fetchAssetUrl(u)', 'prefetch(u)', 'this.fetch(u)', "read('public/__cursor/assets/x')"]) expect(directAccess(s)).toHaveLength(0);
});

it('loads assets through assetIO', () => {
  const found: string[] = [];
  for (const f of [...sources('src'), 'index.html']) {
    if (f in ALLOWED) continue;
    const text = readFileSync(f, 'utf8');
    if (OFFLINE.test(text)) continue;
    for (const hit of directAccess(text)) found.push(`${f}:${hit}`);
  }
  expect(found, 'Use assetIO, ctx.assets or fetchAssetUrl(). If a file must read assets directly, list it here.').toEqual([]);
});
