/** Entry points for menus and HUD. */
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import type { WorldContext } from '../core/world-types';
import { isPhone } from '../phone/mode';
import { createStage, frameBox, visibleBounds } from './core/stage';
import { envFromCtx } from './core/system';
import type { CreateVehicleOpts, RacerEmote } from './core/types';
import { createVehicle, kartModels, type Vehicle } from './core/vehicle';

export type ArtKind = 'racer' | 'kart' | 'combo' | 'item';
type Manifest = { version: number; updated: string } & Record<ArtKind, string[]>;

let manifest: Manifest | null = null;
let base = '/__cursor/assets/vehicles/ui/';
let loading: Promise<void> | null = null;

export function loadVehicleArt(ctx: WorldContext): Promise<void> {
  base = ctx.assets.url('vehicles/ui/');
  return (loading ??= ctx.assets.tryLoad(ctx.assets.json<Manifest>('vehicles/ui/manifest.json')).then((m) => { manifest = m; }));
}

/** URL of a transparent render, or null when there is none yet. */
export function vehicleArtUrl(kind: ArtKind, id: string): string | null {
  return manifest?.[kind]?.includes(id) ? `${base}${kind}/${id}.webp?v=${encodeURIComponent(manifest.updated)}` : null;
}

export const hasVehicleModels = () => !isPhone() && kartModels.size > 0;

export interface Turntable {
  show(o: CreateVehicleOpts): Promise<void>;
  emote(e: RacerEmote): void;
  rotate(rad: number): void;
  autoSpin: boolean;
  dispose(): void;
}

export function createTurntable(ctx: WorldContext, canvas: HTMLCanvasElement): Turntable {
  // Phones show pre-rendered art; refusing keeps the still image in place.
  if (isPhone()) return { autoSpin: false, show: () => Promise.reject(new Error('live preview is off on phones')), emote() {}, rotate() {}, dispose() {} };
  const r = ctx.renderer, g = canvas.getContext('2d')!;
  const stage = createStage(r);
  const cam = new THREE.PerspectiveCamera(28, 1.5, 0.05, 100);
  let w = 0, h = 0;
  const hdr = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const ldr = new THREE.WebGLRenderTarget(1, 1);
  const quad = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { src: { value: hdr.texture } }, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = vec2(uv.x, 1.0 - uv.y); gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D src; varying vec2 vUv;
      vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }
      void main(){ vec4 c = texture2D(src, vUv); vec3 rgb = aces(c.rgb / max(c.a, 1e-3));
        gl_FragColor = vec4(mix(12.92*rgb, 1.055*pow(rgb, vec3(1.0/2.4))-0.055, step(0.0031308, rgb)), c.a); }`,
  }));
  let img: ImageData | null = null;
  let view: Vehicle | null = null, yaw = 0.6, token = 0, dead = false, busy = false, last = performance.now(), raf = 0;
  const cc = new THREE.Color();

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    if (!view || busy || now - last < 30 || !canvas.isConnected) return;
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (canvas.width !== w || canvas.height !== h) { w = canvas.width; h = canvas.height; hdr.setSize(w, h); ldr.setSize(w, h); img = g.createImageData(w, h);
      cam.aspect = w / h; frameBox(cam, box, 0, 12, 1.05); }
    if (api.autoSpin) yaw += dt * 0.35;
    stage.pivot.rotation.y = yaw;
    view.step(dt);
    const prevT = r.getRenderTarget(), prevA = r.getClearAlpha(), prevAuto = r.autoClear;
    r.getClearColor(cc);
    r.setClearColor(0, 0); r.autoClear = true;
    r.setRenderTarget(hdr); r.render(stage.scene, cam);
    r.setRenderTarget(ldr); quad.render(r);
    const target = img!;
    busy = true;
    r.readRenderTargetPixelsAsync(ldr, 0, 0, w, h, target.data).then(() => { if (!dead && target === img) g.putImageData(target, 0, 0); }).catch(() => {}).finally(() => { busy = false; });
    r.setRenderTarget(prevT); r.setClearColor(cc, prevA); r.autoClear = prevAuto;
  };
  const box = new THREE.Box3(new THREE.Vector3(-0.95, -0.1, -0.95), new THREE.Vector3(0.95, 1.35, 0.95));

  const api: Turntable = {
    autoSpin: true,
    async show(o) {
      const t = ++token;
      const v = await createVehicle(envFromCtx(ctx), o);
      if (dead || t !== token) { v.dispose(); return; }
      view?.dispose();
      view = v; v.setLod(0); v.step(1 / 60);
      stage.pivot.add(v.root);
      const b = visibleBounds(v.root);
      box.max.y = THREE.MathUtils.clamp(b.max.y, 0.9, 1.5);
      if (w) frameBox(cam, box, 0, 12, 1.05);
    },
    emote(e) { view?.trigger(e); },
    rotate(a) { yaw += a; },
    dispose() {
      dead = true; cancelAnimationFrame(raf); view?.dispose(); view = null;
      stage.dispose(); hdr.dispose(); ldr.dispose(); quad.material.dispose(); quad.dispose();
    },
  };
  raf = requestAnimationFrame(frame);
  return api;
}
