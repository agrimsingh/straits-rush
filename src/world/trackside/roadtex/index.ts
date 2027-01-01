// Applies the baked asphalt and worn-paint texture to every road material in the scene.
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import { roadGlsl, roadUniforms, UNIFORMS, type RoadLook } from './glsl';
import { sharedWith } from '../share';
import { hostOf, sharedHostOf, KIT_LOOK, patchRoadTex, type Host, type Look } from './patches';

export const ROADTEX_FILE = 'tracks/roadtex/roadtex-r4.jpg';

/** Pack the three stacked tiles of the file into two RGBA layers. */
export function packLayers(px: Uint8Array, n: number): Uint8Array {
  const L = n * n * 4, out = px.slice(0, 2 * L);
  for (let i = 0; i < L; i += 4) { out[i + 3] = px[2 * L + i]!; out[L + i + 3] = px[2 * L + i + 1]!; }
  return out;
}

export async function loadRoadTex(aniso: number): Promise<THREE.DataArrayTexture | null> {
  if (!(await assetIO.has(ROADTEX_FILE).catch(() => false))) return null;
  const buf = await assetIO.read(ROADTEX_FILE);
  const bmp = await createImageBitmap(new Blob([buf], { type: 'image/jpeg' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const n = bmp.width, cv = document.createElement('canvas');
  cv.width = n; cv.height = bmp.height;
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(bmp, 0, 0);
  const px = new Uint8Array(g.getImageData(0, 0, n, bmp.height).data.buffer);
  bmp.close();
  const t = new THREE.DataArrayTexture(packLayers(px, n), n, n, 2);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true;
  return t;
}

type Compile = THREE.Material['onBeforeCompile'];
type Key = THREE.Material['customProgramCacheKey'];
interface Layer { m: THREE.Material; host: Host; prev: Compile; prevKey: Key; mine: Compile; key: Key; u: { value: Float32Array }; look: RoadLook; line?: THREE.Color; env?: THREE.Vector4; night: number }

const KIT = 'trackside-scan-road';
/** Uniforms through which stretch shaders receive their own night level. */
const HOST_ENV = ['eEnv', 'cEnv', 'rEnv', 'dEnv'];

export const resolveLook = (l: Look): RoadLook => ({
  tar: l.tar ?? 1, ink: l.ink ?? 1, grain: l.grain ?? 1, scale: l.scale ?? 1, sat: l.sat ?? 1,
  lanes: l.lanes ?? 1, lanesNight: l.lanesNight ?? 0.8, red: l.red ?? 1, yellowNight: l.yellowNight ?? 1, tone: l.tone ?? 1, covers: l.covers ?? 0, inkNight: l.inkNight ?? l.ink ?? 1, far: l.far ?? 0.4,
});

export class RoadTex {
  readonly u = { rtTex: { value: null as THREE.Texture | null } };
  /** Substitutions applied per material, for inspection. */
  readonly stats: Record<string, number> = {};
  private layers = new Map<THREE.Material, Layer>();
  private on = true;
  private track = '';
  private night = 0;

  /** `rich` is for high quality and up. */
  constructor(tex: THREE.Texture, private rich = false) { this.u.rtTex.value = tex; }

  private lookFor(m: THREE.Material, host: Host) { return resolveLook((m.name === KIT && KIT_LOOK[this.track]) || host); }
  private solve(l: Layer) {
    l.night = l.env ? l.env.x : this.night;
    roadUniforms(l.u.value, l.look, l.night, l.line && [l.line.r, l.line.g, l.line.b]);
  }

  /** Follow the time of day. */
  setNight(n: number) {
    this.night = n;
    for (const l of this.layers.values()) {
      const v = l.env ? l.env.x : n;
      if (v !== l.night && (Math.abs(v - l.night) >= 0.01 || v <= 0 || v >= 1)) this.solve(l);
    }
  }

  /** Tune the kit road for the track being raced. */
  forTrack(id: string) {
    if (id === this.track) return;
    this.track = id;
    for (const l of this.layers.values()) if (l.m.name === KIT) { l.look = this.lookFor(l.m, l.host); this.solve(l); l.m.needsUpdate = true; }
  }

  private wrap(m: THREE.Material, host: Host) {
    const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey.bind(m), old = this.layers.get(m);
    const l: Layer = old ?? { m, host, prev, prevKey, mine: prev, key: prevKey, u: { value: new Float32Array(UNIFORMS * 4) }, look: this.lookFor(m, host), night: 0 };
    l.prev = prev; l.prevKey = prevKey;
    this.solve(l);
    l.mine = (s, r) => {
      prev.call(m, s, r);
      // Bound even when off, since three.js keeps one uniform set per material across cached programs.
      Object.assign(s.uniforms, this.u, { rtU: l.u });
      if (!this.on) return;
      const line = s.uniforms.uLine?.value as THREE.Color | undefined;
      if (line?.isColor) l.line = line;
      for (const e of HOST_ENV) if (s.uniforms[e]?.value?.isVector4) l.env = s.uniforms[e].value;
      this.solve(l);
      const out = patchRoadTex(s.fragmentShader, host, (early, placed) => roadGlsl(l.look, early, placed, this.rich));
      if (!out.hits) return;
      this.stats[m.name] = out.hits;
      s.fragmentShader = out.src;
    };
    l.key = () => `${prevKey()}${this.on ? `|roadtex${m.name === KIT ? this.track : ''}` : ''}`;
    m.onBeforeCompile = l.mine; m.customProgramCacheKey = l.key; m.needsUpdate = true;
    this.layers.set(m, l);
  }

  /** Find new road materials and stay outermost when another layer wraps one later. */
  scan(root: THREE.Object3D) {
    root.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (!m || Array.isArray(m) || !m.name) return;
      const l = this.layers.get(m);
      if (l) { if (m.onBeforeCompile !== l.mine) this.wrap(m, l.host); return; }
      const group = sharedWith(m), host = group ? sharedHostOf(group) : hostOf(m.name);
      if (host) { this.wrap(m, host); m.addEventListener('dispose', () => this.layers.delete(m)); }
    });
  }

  /** Switch the treatment on or off in place. */
  set(on: boolean) { this.on = on; for (const l of this.layers.values()) l.m.needsUpdate = true; }

  dispose() {
    for (const l of this.layers.values()) {
      if (l.m.onBeforeCompile === l.mine) { l.m.onBeforeCompile = l.prev; l.m.customProgramCacheKey = l.prevKey; }
      l.m.needsUpdate = true;
    }
    this.on = false;
    this.layers.clear();
    this.u.rtTex.value?.dispose();
  }
}
