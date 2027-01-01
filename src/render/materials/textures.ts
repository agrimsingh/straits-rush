import * as THREE from 'three';
import { fetchAssetUrl } from '../../core/assets-io';
import { BAKED } from './baked';
import { CATALOG, type MaterialDef } from './catalog';
import { generateMaps } from './procedural';

export const ASSET_BASE = '/__cursor/assets/render/materials/';

export interface TextureSet {
  name: string;
  uniforms: { srmAlbedo: { value: THREE.Texture }; srmNormal: { value: THREE.Texture }; srmData: { value: THREE.Texture } };
  state: 'pending' | 'scan' | 'procedural';
  ready: Promise<void> | null;
}

const sets = new Map<string, TextureSet>();
let anisotropy = 8;
/** Set once the first bundle comes back missing, so the remaining sets skip the network. */
let probe: Promise<ArrayBuffer | null> | null = null;
let assetsMissing = false;
const queue: (() => void)[] = [];
let pumping = false;

const browser = () => typeof document !== 'undefined' && typeof fetch === 'function' && typeof createImageBitmap === 'function';

function setup(t: THREE.Texture, srgb: boolean, mips = true): THREE.Texture {
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.generateMipmaps = mips;
  t.anisotropy = mips ? anisotropy : 1;
  t.needsUpdate = true;
  return t;
}

function pixel(r: number, g: number, b: number, srgb: boolean): THREE.Texture {
  const enc = (c: number) => Math.round(255 * (srgb ? (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055) : c));
  return setup(new THREE.DataTexture(new Uint8Array([enc(r), enc(g), enc(b), 255]), 1, 1), srgb, false);
}

function install(s: TextureSet, a: THREE.Texture, n: THREE.Texture, d: THREE.Texture, state: TextureSet['state']) {
  const u = s.uniforms;
  for (const k of [u.srmAlbedo, u.srmNormal, u.srmData]) k.value.dispose();
  u.srmAlbedo.value = a; u.srmNormal.value = n; u.srmData.value = d;
  s.state = state;
}

async function download(name: string): Promise<ArrayBuffer | null> {
  try {
    const res = await fetchAssetUrl(`${ASSET_BASE}${BAKED[name]?.file ?? name}.bin`);
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    // Dev servers often answer missing files with index.html.
    return buf.byteLength > 16 && new DataView(buf).getUint32(0) === 0x53524d54 ? buf : null;
  } catch {
    return null;
  }
}

async function decode(s: TextureSet, buf: ArrayBuffer) {
  const dv = new DataView(buf);
  let off = 16;
  const jobs = [4, 8, 12].map((o) => {
    const len = dv.getUint32(o, true);
    const blob = new Blob([new Uint8Array(buf, off, len)], { type: 'image/webp' });
    off += len;
    return createImageBitmap(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  });
  const [a, n, d] = (await Promise.all(jobs)).map((bmp, i) => {
    const t = new THREE.Texture(bmp);
    t.flipY = false;
    return setup(t, i === 0);
  });
  install(s, a!, n!, d!, 'scan');
}

function generate(s: TextureSet) {
  const b = BAKED[s.name]!;
  const d: MaterialDef = CATALOG.find((c) => c.set === s.name)!;
  const g = generateMaps(d, b.albedo, b.roughness);
  const mk = (px: Uint8Array, srgb: boolean) => setup(new THREE.DataTexture(px, g.size, g.size), srgb);
  install(s, mk(g.albedo, true), mk(g.normal, false), mk(g.data, false), 'procedural');
}

/** Spread procedural generation over several tasks so the page keeps responding. */
function later(fn: () => void): Promise<void> {
  return new Promise((resolve) => {
    queue.push(() => { fn(); resolve(); });
    if (pumping) return;
    pumping = true;
    const pump = () => {
      queue.shift()!();
      if (queue.length) setTimeout(pump, 0); else pumping = false;
    };
    setTimeout(pump, 0);
  });
}

async function load(s: TextureSet) {
  let buf: ArrayBuffer | null = null;
  if (!probe) {
    probe = download(s.name).then((b) => { assetsMissing = !b; return b; });
    buf = await probe;
  } else {
    await probe;
    if (!assetsMissing) buf = await download(s.name);
  }
  if (buf) {
    try { await decode(s, buf); return; } catch (e) { console.warn(`[materials] cannot decode ${s.name}`, e); }
  }
  await later(() => generate(s));
}

export function textureSet(name: string): TextureSet {
  let s = sets.get(name);
  if (s) return s;
  const b = BAKED[name]!;
  s = {
    name, state: 'pending', ready: null,
    uniforms: {
      srmAlbedo: { value: pixel(b.albedo[0], b.albedo[1], b.albedo[2], true) },
      srmNormal: { value: pixel(0.5, 0.5, 1, false) },
      srmData: { value: pixel(1, b.roughness, 0.5, false) },
    },
  };
  sets.set(name, s);
  s.ready = browser() ? load(s) : Promise.resolve();
  return s;
}

export function setAnisotropy(a: number) {
  if (a === anisotropy) return;
  anisotropy = a;
  for (const s of sets.values()) {
    if (s.state === 'pending') continue;
    for (const u of Object.values(s.uniforms)) { u.value.anisotropy = a; u.value.needsUpdate = true; }
  }
}

export function loadedSets(): TextureSet[] { return [...sets.values()]; }

export function disposeSets() {
  for (const s of sets.values()) for (const u of Object.values(s.uniforms)) u.value.dispose();
}
