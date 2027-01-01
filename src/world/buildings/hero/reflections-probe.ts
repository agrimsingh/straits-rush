// Gives LOD0 and LOD1 of heroes with `finish` their shader and captures their own probes under a shared budget.
import * as THREE from 'three';
import { extendMaterial, inject } from '../../../render/lighting/shared/shader';
import { ENV_SLOTS, env, setSecondaryPass, sharedUniforms } from '../../../render/lighting/shared/state';
import type { Decoded } from './decode';
import { applyExtra, extraGrid, transmitIndices } from './finish-extra';
import { extendHero, finishFamily, finishId } from './share';
import { hexToRgb } from '../core/geom';
import { MAX_PROBES } from './reflections';
import type { HeroProbe } from './reflections';
import { KeptCaptures } from './probe-keep';
import type { Conditions } from './probe-keep';
import { ENC, FACE_SPAN, finishGlsl } from './reflections-glsl';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** Direction and up of each face; must match `fTap`. */
const FACES: [THREE.Vector3, THREE.Vector3][] = [
  [V(1, 0, 0), V(0, 1, 0)], [V(-1, 0, 0), V(0, 1, 0)], [V(0, 1, 0), V(0, 0, -1)],
  [V(0, -1, 0), V(0, 0, 1)], [V(0, 0, 1), V(0, 1, 0)], [V(0, 0, -1), V(0, 1, 0)],
];
const FAR = 2000;
const MOVING = /^(vehicle|items|fx|traffic|crowd|pedestrian|contactshadow|recovery|weather|veg-grass)/;
const MOVING_LAYERS = new Set(['vehicles', 'fx', 'traffic', 'crowds']);

/** Draws with view-culled content, such as trees, selected all around a camera. */
export type Around = (cam: THREE.Camera, draw: () => void) => void;

/** Holds captures back behind a loading screen and then draws them under a limit on new programs. */
export interface ProbePace {
  readonly loading: boolean;
  readonly room: boolean;
  capturesFrom(cam: THREE.Camera): boolean;
  capture(cam: THREE.Camera, draw: () => void): boolean;
}
/** Most faces one paced frame captures. */
const PACED_FACES = 6;

const lin = (h: string) => hexToRgb(h).map((c) => (c / 255) ** 2.2) as [number, number, number];
/** Most captures held at once per quality level, and most LOD1 heroes drawn on their own. */
const LIVE = [0, 3, 5, 8], MID = [0, 6, 10, 16];
/** MB of finished captures kept for sites that left the live set: three single probes or one site of three. */
const KEEP_MB = [0, 16, 0, 0];
/** `?probecost=0` keeps no captures. */
const lean = () => !(typeof location !== 'undefined' && new URLSearchParams(location.search).get('probecost') === '0');

interface Member { group: THREE.Group; u: Record<string, THREE.IUniform>; lod: number; cap: Capture | null; relief: THREE.Texture | null; row: number; rw: number; rh: number }
/** One set of probes, shared by every LOD and building that asks for the same ones. */
interface Capture {
  key: string; probes: HeroProbe[]; members: Member[]; rt: THREE.WebGLRenderTarget | null;
  ready: boolean; scale: number; pending: number; u: Record<string, THREE.IUniform>;
  next: number; sig: number[] | null; at: THREE.Vector3; again: number; last: number; frames: number; live: boolean; rank: number; cond?: Conditions | null;
}

type Parked = Pick<Capture, 'rt' | 'scale' | 'pending' | 'next' | 'sig' | 'again' | 'last' | 'cond'>;

const signature = () => [env.sunDir.x, env.sunDir.y, env.sunDir.z, env.night * 2, env.overcast, env.cloudCover * 0.5, env.wetness * 0.5];
const conditions = (): Conditions => ({ hours: env.hours, weather: env.weather, quality: env.quality, light: [...signature(), env.rain * 0.5] });
const target = (w: number, h: number) => {
  const rt = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  rt.scissorTest = true; return rt;
};

export class HeroReflections {
  readonly stats = { sites: 0, live: 0, faces: 0, ms: 0, mb: 0, reused: 0, keptMB: 0 };
  private kept: KeptCaptures<Parked>;
  pace: ProbePace | null = null;
  private caps = new Map<string, Capture>();
  private members: Member[] = [];
  private size: number;
  private scratch: THREE.WebGLRenderTarget;
  private cam = new THREE.PerspectiveCamera((2 * Math.atan(1 / FACE_SPAN) * 180) / Math.PI, 1, 0.5, FAR);
  private copy: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private blit: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private ortho = new THREE.Camera();
  private scene: THREE.Scene | null = null;
  private unhook: (() => void) | null = null;
  private busy = false;
  private debug = typeof location !== 'undefined' ? Number(new URLSearchParams(location.search).get('herorefl') ?? 0) : 0;
  private view = new THREE.Vector2();
  private pixel = { value: 0.0012 };
  private tick = 0;
  /** Weak, because the next scan may never come and these objects can belong to a finished race. */
  private hidden: WeakRef<THREE.Object3D>[] = [];

  constructor(private r: THREE.WebGLRenderer, private root: THREE.Object3D, private level: number, private extend?: (m: THREE.MeshStandardMaterial) => void, private around?: Around) {
    this.size = [256, 384, 512, 512][level] ?? 384;
    this.kept = new KeptCaptures<Parked>(lean() ? KEEP_MB[level] ?? 0 : 0, (k) => k.rt?.dispose());
    this.scratch = new THREE.WebGLRenderTarget(this.size, this.size, { type: THREE.HalfFloatType, depthBuffer: true, generateMipmaps: false });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const vertexShader = 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
    this.copy = new THREE.Mesh(g, new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, vertexShader,
      uniforms: { tC: { value: this.scratch.texture }, uScale: { value: 1 } },
      fragmentShader: `varying vec2 vUv; uniform sampler2D tC; uniform float uScale;
${ENC}
void main() {
  vec3 c = texture2D(tC, vUv).rgb;
  if (!(c.r >= 0.0 && c.g >= 0.0 && c.b >= 0.0)) c = vec3(0.0);
  c /= uScale;
  float l = max(c.r, max(c.g, c.b));
  if (l > 12.0) c *= 12.0 / l;
  gl_FragColor = vec4(fEnc(c), 1.0);
}`,
    }));
    this.blit = new THREE.Mesh(g, new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, vertexShader,
      uniforms: { tC: { value: null }, uK: { value: 1 } },
      fragmentShader: 'varying vec2 vUv; uniform sampler2D tC; uniform float uK; void main() { gl_FragColor = vec4(textureLod(tC, vUv * vec2(1.0, uK), 0.0).rgb, 1.0); }',
    }));
    this.copy.frustumCulled = this.blit.frustumCulled = false;
  }

  /** Whether a LOD with `finish` takes the shader. LOD1 leaves the merged batches, so only so many do. */
  accepts(lod: number) { return lod === 0 || this.members.filter((m) => m.lod > 0).length < (MID[this.level] ?? 0); }

  /** Swap in the `finish` shader on a freshly assembled LOD. Returns the extra GPU bytes. */
  attach(group: THREE.Group, d: Decoded, trash: { dispose(): void }[], base: Record<string, THREE.IUniform>, lod = 0, extraBase = 0) {
    const f = d.header.finish!;
    const probes = this.level < 1 ? [] : (f.probes ?? []).slice(0, MAX_PROBES);
    const attr = new THREE.BufferAttribute(d.faces!, 4, false);
    const G = f.glass ?? {}, M = f.mullions === true ? {} : f.mullions || null;
    if (d.header.mullions) {
      const t = base.hTable.value as THREE.DataTexture, a = t.image.data as Float32Array;
      for (const s of d.header.mullions) a[s * 24 + 16] += 1024;
      t.needsUpdate = true;
    }
    const X = d.header.finishExtra;
    if (X) {
      const t = base.hTable.value as THREE.DataTexture;
      applyExtra(t.image.data as Float32Array, X, extraBase); t.needsUpdate = true;
    }
    const relief = base.hBld.value.z > 0.5 ? (base.hRelief.value as THREE.Texture) : null;
    const u: Record<string, THREE.IUniform> = {
      ...base,
      hRelief: { value: base.hRelief.value }, fHide: { value: 0 }, fRel: { value: new THREE.Vector4() },
      fCfg: { value: new THREE.Vector4(0, f.weather ?? 1, f.clear ?? 1, 2) },
      fGlass: { value: new THREE.Vector4(G.gain ?? 1, G.hue ?? 0.6, G.distort ?? 1, G.see ?? 1) },
      fGlass2: { value: new THREE.Vector4(G.grime ?? 0.5, G.blinds ?? 0, 2 / (this.size * FACE_SPAN), this.debug) },
      fCfg2: { value: new THREE.Vector4(1, 0, M ? M.width ?? 0.06 : 0, this.pixel.value) },
      fGlass3: { value: new THREE.Vector4(G.sat ?? 1, G.vary ?? 0, G.contrast ?? 1, G.coat ?? 0) },
      fGlass4: { value: new THREE.Vector4(G.falloff ?? 0, f.clearShade ?? 0, 0, 0) },
      fBar: { value: new THREE.Vector4(...lin(M?.color ?? '#a8adb3'), 0) },
      fBarGlow: { value: new THREE.Vector4(...lin(M?.glowColor ?? '#dfe8ff'), M?.glow ?? 0) },
    };
    const cap = probes.length ? this.capture(probes) : null;
    Object.assign(u, cap ? cap.u : blankProbes());
    let grid = false;
    if (M) for (let i = 0; i < d.table.length; i += 24) if (d.table[i + 3] < 199.5 && d.table[i + 15] < 0.5 && d.table[i + 23] % 8 === 1) { grid = true; break; }
    if (M && extraGrid(X)) grid = true;
    for (const c of [...group.children] as THREE.Mesh[]) {
      const clear = c.name === 'hero-clear';
      c.geometry.setAttribute('hFace', attr);
      c.material = this.material(u, clear, grid);
      trash.push(c.material);
      if (clear && X?.transmit) {
        const idx = transmitIndices(c.geometry.index!.array, d.misc, X);
        if (idx.length) {
          const g = new THREE.BufferGeometry();
          for (const k in c.geometry.attributes) g.setAttribute(k, c.geometry.attributes[k]);
          g.setIndex(new THREE.BufferAttribute(idx, 1)); g.boundingBox = c.geometry.boundingBox; g.boundingSphere = c.geometry.boundingSphere;
          const v = u.fGlass4.value as THREE.Vector4, mat = this.material({ ...u, fGlass4: { value: new THREE.Vector4(v.x, v.y, 1, v.w) } }, true, false);
          mat.blendSrc = THREE.ZeroFactor; mat.blendDst = THREE.SrcColorFactor; mat.blendSrcAlpha = THREE.ZeroFactor; mat.blendDstAlpha = THREE.OneFactor;
          mat.forceSinglePass = true;
          const t = new THREE.Mesh(g, mat); t.name = 'hero-transmit'; t.userData = { ...c.userData }; t.matrixAutoUpdate = false;
          t.renderOrder = c.renderOrder - 1; // under the reflections of the same panes
          group.add(t);
          trash.push(mat, { dispose: () => { for (const k of Object.keys(g.attributes)) g.deleteAttribute(k); g.dispose(); } });
        }
      }
    }
    const m: Member = { group, u, lod, cap, relief, row: 0, rw: 0, rh: 0 };
    this.members.push(m);
    if (cap) { cap.members.push(m); if (cap.rt) this.layout(cap); }
    const bytes = d.faces!.byteLength;
    trash.push({ dispose: () => {
      this.members.splice(this.members.indexOf(m), 1);
      if (!cap) return;
      cap.members.splice(cap.members.indexOf(m), 1);
      if (!cap.members.length) { this.park(cap); this.caps.delete(cap.key); this.stats.sites--; }
    } });
    return bytes;
  }

  private capture(probes: HeroProbe[]) {
    const key = JSON.stringify(probes), had = this.caps.get(key); if (had) return had;
    const u = blankProbes(), A = u.fProbe.value, B = u.fProbeB.value, X = u.fBox.value, Y = u.fBoxB.value, K = u.fCanopy.value;
    probes.forEach((p, i) => {
      const b = p.box;
      if (b) {
        const l = Math.hypot(b.axis[0], b.axis[1]) || 1;
        X[i].set(b.axis[0] / l, b.axis[1] / l, b.front, b.back); Y[i].set(b.side, b.down, b.up, 0); K[i].set(b.canopy?.[0] ?? 0, b.canopy?.[1] ?? 0, 0, 0);
      }
      K[i].z = p.gain ?? 1; K[i].w = p.contrast ?? -1; u.fFar.value[i].x = p.farGain ?? p.gain ?? 1;
      if (p.upright && !b) Y[i].w = 1;
      A[i].set(p.pos[0], p.pos[1], p.pos[2], p.reach ?? 80);
      const l = p.facing ? Math.hypot(p.facing[0], p.facing[1]) || 1 : 1;
      B[i].set(p.heights?.[0] ?? -1e4, p.heights?.[1] ?? 1e4, (p.facing?.[0] ?? 0) / l, (p.facing?.[1] ?? 0) / l);
    });
    const c: Capture = { key, probes, members: [], rt: null, ready: false, scale: 1, pending: 1, u, next: 0, sig: null, at: new THREE.Vector3(), again: 0, last: 0, frames: 0, live: false, rank: 0 };
    this.caps.set(key, c); this.stats.sites++;
    return c;
  }

  private mb(rt: THREE.WebGLRenderTarget) { return (rt.width * rt.height * 4 * 1.33) / 1048576; }
  private pass(rt: THREE.WebGLRenderTarget, src: THREE.Texture, k: number, x: number, y: number, w: number, h: number, mips: boolean) {
    this.blit.material.uniforms.tC.value = src; this.blit.material.uniforms.uK.value = k;
    rt.viewport.set(x, y, w, h); rt.scissor.set(x, y, w, h); rt.texture.generateMipmaps = mips;
    this.r.autoClear = false; this.r.setRenderTarget(rt); this.r.render(this.blit, this.ortho);
  }

  /** (Re)build a capture's atlas: probe faces at the bottom, the relief maps of its LOD1 members above. */
  private layout(c: Capture) {
    const W = this.size * 3, base = this.size * 2 * c.probes.length, old = c.rt;
    if (old && !c.members.some((m) => m.relief && !m.rw)) { this.bind(c); return; }
    let H = base;
    const rel = c.members.filter((m) => m.relief);
    for (const m of rel) {
      const im = m.relief!.image as { width: number; height: number }, k = Math.min(1, W / im.width);
      m.rw = Math.max(1, Math.floor(im.width * k)); m.rh = Math.max(1, Math.floor(im.height * k)); m.row = H + 8; H = m.row + m.rh;
    }
    H = Math.ceil(H / 8) * 8;
    const rt = (c.rt = target(W, H)), r = this.r, prev = r.getRenderTarget(), ac = r.autoClear, was = this.busy;
    this.busy = true;
    const filled = !!old && c.ready;
    if (filled) this.pass(rt, old!.texture, base / old!.height, 0, 0, W, base, !rel.length);
    rel.forEach((m, i) => this.pass(rt, m.relief!, 1, 0, m.row, m.rw, m.rh, i === rel.length - 1));
    r.setRenderTarget(prev); r.autoClear = ac; this.busy = was;
    if (old) { this.stats.mb -= this.mb(old); old.dispose(); }
    if (!filled) { c.sig = null; c.next = 0; }
    this.stats.mb += this.mb(rt);
    this.bind(c);
  }
  private bind(c: Capture) {
    const rt = c.rt;
    for (const m of c.members) {
      const u = m.u;
      if (rt) {
        u.hRelief.value = rt.texture;
        if (m.relief) u.fRel.value.set(0, m.row / rt.height, m.rw / rt.width, m.rh / rt.height);
        u.fCfg.value.x = c.ready ? c.probes.length : 0; u.fCfg.value.w = rt.height / this.size; u.fCfg2.value.x = c.scale;
      } else {
        if (m.relief) u.hRelief.value = m.relief;
        u.fRel.value.set(0, 0, 0, 0); u.fCfg.value.x = 0;
      }
    }
  }
  private release(c: Capture) {
    if (c.rt) { this.stats.mb -= this.mb(c.rt); c.rt.dispose(); c.rt = null; this.stats.live--; }
    c.live = false; c.ready = false; c.sig = null; c.next = 0; c.cond = null;
    for (const m of c.members) m.rw = 0;
    this.bind(c);
  }

  /** Release a capture, keeping its faces when they are complete. */
  private park(c: Capture) {
    const { rt, scale, pending, next, sig, again, last, cond } = c;
    if (rt && c.ready && sig && cond && next >= c.probes.length * 6 && this.kept.park(c.key, this.mb(rt), { rt, scale, pending, next, sig, again, last, cond }, cond)) {
      this.stats.mb -= this.mb(rt); this.stats.live--; c.rt = null;
    }
    this.stats.keptMB = this.kept.mb;
    this.release(c);
  }
  private unpark(c: Capture) {
    const k = this.kept.take(c.key, conditions()); this.stats.keptMB = this.kept.mb; if (!k?.rt) return;
    Object.assign(c, k, { ready: true });
    this.stats.mb += this.mb(k.rt); this.stats.reused++; this.stats.keptMB = this.kept.mb;
  }

  /** Forget kept captures, and keep none of those live now, after a change of race, tier, time or weather. */
  forget() {
    this.kept.clear(); this.stats.keptMB = 0;
    for (const c of this.caps.values()) c.cond = null;
  }

  /** Keep the nearest captures live, LOD0 first. */
  private choose(eye: THREE.Vector3) {
    if (this.kept.size) { this.kept.prune(conditions()); this.stats.keptMB = this.kept.mb; }
    const list = [...this.caps.values()];
    for (const c of list) {
      let best = Infinity;
      for (const m of c.members) if (m.group.parent) {
        const p = c.probes[0].pos;
        best = Math.min(best, Math.hypot(p[0] - eye.x, p[2] - eye.z) * (m.lod ? 1.5 : 1) * (c.live ? 0.8 : 1));
      }
      c.rank = best;
    }
    list.sort((a, b) => a.rank - b.rank);
    const n = LIVE[this.level] ?? 3;
    list.forEach((c, i) => {
      const want = i < n && c.rank < Infinity;
      if (want && !c.live) { c.live = true; this.stats.live++; this.unpark(c); this.layout(c); } else if (!want && c.live && (i >= n || list.length > n)) this.park(c);
    });
  }

  private material(uniforms: Record<string, THREE.IUniform>, clear: boolean, grid: boolean) {
    const m = clear
      ? new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor })
      : new THREE.MeshStandardMaterial({ roughness: 0.8 });
    m.name = clear ? 'hero-clear-finish' : 'hero-finish'; m.userData.pbr = 'own';
    if (!clear) m.shadowSide = THREE.FrontSide;
    const atlas = !clear && !!uniforms.hAtA, S = finishGlsl(atlas, grid && !clear);
    const build = (S: ReturnType<typeof finishGlsl>) => (s: THREE.WebGLProgramParametersWithUniforms) => {
      s.vertexShader = inject(inject(s.vertexShader, 'common', S.vertPars), 'begin_vertex', S.vertMain);
      let f = inject(s.fragmentShader, 'clipping_planes_pars_fragment', S.pars, 'before');
      if (clear) {
        f = inject(inject(f, 'emissivemap_fragment', S.clearMain), 'opaque_fragment', S.clearOut);
        const fogT = THREE.ShaderChunk.fog_pars_fragment.includes('srFogTransmittance') ? '#define F_FOG_T\n' : '';
        f = inject(f, 'dithering_fragment', fogT + S.clearLate);
      }
      else f = inject(inject(inject(f, 'emissivemap_fragment', S.main), 'lights_physical_fragment', S.phys), 'aomap_fragment', S.ao);
      s.fragmentShader = f;
    };
    if (clear) {
      extendMaterial(m, { id: 'hero-clear-finish-1', order: -10, uniforms, apply: build(S) });
      this.extend?.(m);
      return m;
    }
    const limit = extendHero(m, { id: finishId(atlas, grid), family: finishFamily(), uniforms, own: build(S) });
    this.extend?.(m);
    limit();
    return m;
  }

  /** Hook the scene once the hero root is in it. */
  update() {
    if (this.scene || !this.members.length) return;
    let o: THREE.Object3D = this.root; while (o.parent) o = o.parent;
    if (!(o as THREE.Scene).isScene) return;
    const scene = (this.scene = o as THREE.Scene), prev = scene.onBeforeRender;
    const hook = (...a: Parameters<THREE.Object3D['onBeforeRender']>) => {
      if (!this.busy) this.step(a[2]);
      prev.apply(scene, a);
    };
    scene.onBeforeRender = hook;
    this.unhook = () => { if (scene.onBeforeRender === hook) scene.onBeforeRender = prev; };
  }

  /** Picks the captures for `eye` and tells whether any still owes its first faces. */
  owes(eye: THREE.Vector3): boolean {
    if (!this.scene || !this.members.length) return false;
    this.choose(eye);
    for (const s of this.caps.values()) if (this.owesFirst(s)) return true;
    return false;
  }
  private owesFirst(s: Capture) { return s.live && !!s.rt && (!s.sig || s.next < s.probes.length * 6) && s.members.some((m) => m.group.parent); }

  private paced(cam: THREE.Camera, pace: ProbePace) {
    let left = PACED_FACES;
    for (const s of this.caps.values()) {
      if (!this.owesFirst(s)) continue;
      if (!s.sig) { s.again = 1; s.sig = signature(); s.cond = conditions(); s.at.copy(cam.position); s.next = 0; s.last = performance.now(); }
      const total = s.probes.length * 6;
      while (s.next < total) {
        if (left-- <= 0 || !pace.room) return;
        if (!this.run(s, s.next, s.next + 1, cam, pace)) return;
      }
      // The repeat after 5 s still happens in play, counted from release.
      s.last = performance.now();
    }
  }

  private step(cam: THREE.Camera) {
    if (!this.members.length || !(cam as THREE.PerspectiveCamera).isPerspectiveCamera || cam.projectionMatrix.elements[8] < -0.5 || cam.name === 'sr-probe-camera' || env.indoor > 0.5) return;
    if ((sharedUniforms.srEnv.value as Float32Array)[ENV_SLOTS.camera * 4 + 3] > 0.5 || this.scene?.overrideMaterial) return;
    const now = performance.now(), sig = signature(), eye = cam.position;
    this.tick++;
    const rt0 = this.r.getRenderTarget(), px = 2 / (cam.projectionMatrix.elements[5] * (rt0 ? rt0.height : this.r.getDrawingBufferSize(this.view).y));
    for (const m of this.members) m.u.fCfg2.value.w = px;
    if (this.pace?.loading) { if (!env.capture && this.pace.capturesFrom(cam)) this.paced(cam, this.pace); return; }
    if (this.tick % 20 === 1 || env.capture) this.choose(eye);
    for (const s of this.caps.values()) {
      const total = s.probes.length * 6;
      if (!s.live || !s.members.some((m) => m.group.parent)) continue;
      let diff = s.sig ? 0 : 9;
      if (s.sig) for (let i = 0; i < sig.length; i++) diff = Math.max(diff, Math.abs(sig[i] - s.sig[i]));
      // Capturing every face inside one frame overloaded manual captures and lost the WebGL context.
      if (env.capture) return;
      if (s.next >= total || !s.sig) {
        const stale = diff > 0.4 || (diff > 0.1 && now - s.last > 10000) || (s.again > 0 && now - s.last > 5000);
        if (!stale) continue;
        s.again = s.sig ? 0 : 1;
        s.sig = sig; s.cond = conditions(); s.at.copy(eye); s.next = 0; s.last = now;
      }
      // Two faces every few frames while playing.
      if (this.tick % (this.level >= 2 ? 3 : 6) === 0) this.run(s, s.next, Math.min(total, s.next + 2), cam);
      return;
    }
  }

  private scan() {
    this.hidden = [];
    const visit = (o: THREE.Object3D, depth: number) => {
      if (!o.visible) return;
      const u = o.userData, m = o as THREE.Mesh & { isPoints?: boolean; isLine?: boolean; isSprite?: boolean };
      if (u.probe === false || u.bake?.exclude || MOVING.test(o.name) || MOVING_LAYERS.has(u.perfLayer) || m.isPoints || m.isLine || m.isSprite) { this.hidden.push(new WeakRef(o)); return; }
      if (depth < 3) for (const c of o.children) visit(c, depth + 1);
    };
    for (const c of this.scene!.children) visit(c, 0);
  }

  /** Returns false, leaving `s.next` on that face, when `pace` held draws back. */
  private run(s: Capture, from: number, to: number, main: THREE.Camera, pace?: ProbePace): boolean {
    const r = this.r, scene = this.scene!, t0 = performance.now(), total = s.probes.length * 6;
    const prev = r.getRenderTarget(), pf = r.getActiveCubeFace(), pm = r.getActiveMipmapLevel();
    const sm = r.shadowMap, sa = sm.autoUpdate, sn = sm.needsUpdate, ac = r.autoClear, xr = r.xr.enabled, vis = s.members.map((m) => m.group.visible), rt = s.rt!, auto = scene.matrixWorldAutoUpdate;
    if (from === 0) { this.scan(); s.pending = 1 / Math.max(env.baseExposure, 0.05); }
    const hide: THREE.Object3D[] = [];
    for (const w of this.hidden) { const o = w.deref(); if (o?.visible) hide.push(o); }
    for (const o of hide) o.visible = false;
    this.busy = true;
    sm.autoUpdate = false; sm.needsUpdate = false; r.xr.enabled = false;
    setSecondaryPass(true); for (const m of s.members) m.u.fHide.value = 1;
    this.copy.material.uniforms.uScale.value = s.pending;
    const face = (k: number) => {
      const i = Math.floor(k / 6), f = k % 6, p = s.probes[i], c = this.cam, [D, U] = FACES[f];
      c.position.set(p.pos[0], p.pos[1], p.pos[2]); c.up.copy(U); c.lookAt(p.pos[0] + D.x, p.pos[1] + D.y, p.pos[2] + D.z);
      c.near = p.near ?? 0.5; c.layers.mask = main.layers.mask; c.updateProjectionMatrix(); c.updateMatrixWorld();
      s.members.forEach((m, j) => { m.group.visible = !!p.self && vis[j]; });
      r.autoClear = true; r.setRenderTarget(this.scratch); r.state.buffers.depth.setMask(true);
      if (!pace) r.render(scene, c);
      else if (!pace.capture(c, () => r.render(scene, c))) return false;
      scene.matrixWorldAutoUpdate = false;
      const x = (f % 3) * this.size, y = (Math.floor(f / 3) + 2 * i) * this.size;
      rt.viewport.set(x, y, this.size, this.size); rt.scissor.set(x, y, this.size, this.size);
      rt.texture.generateMipmaps = k === total - 1;
      r.autoClear = false; r.setRenderTarget(rt); r.render(this.copy, this.ortho);
      this.stats.faces++;
      return true;
    };
    let cut = -1;
    try {
      for (let k = from; k < to;) {
        const end = Math.min(to, (Math.floor(k / 6) + 1) * 6), p = s.probes[Math.floor(k / 6)], a = k;
        const draw = () => { for (let j = a; j < end; j++) if (!face(j)) { cut = j; return; } };
        if (this.around) { this.cam.position.set(p.pos[0], p.pos[1], p.pos[2]); this.cam.updateMatrixWorld(); this.around(this.cam, draw); } else draw();
        if (cut >= 0) { s.next = cut; return false; }
        k = end;
      }
      s.next = to;
      if (to >= total) { s.ready = true; s.scale = s.pending; this.bind(s); }
      return true;
    } finally {
      scene.matrixWorldAutoUpdate = auto;
      for (const o of hide) o.visible = true;
      s.members.forEach((m, j) => { m.group.visible = vis[j]; m.u.fHide.value = 0; }); setSecondaryPass(false);
      sm.autoUpdate = sa; sm.needsUpdate = sn; r.autoClear = ac; r.xr.enabled = xr;
      r.setRenderTarget(prev, pf, pm);
      this.busy = false;
      this.stats.ms += performance.now() - t0;
    }
  }

  dispose() { this.kept.clear(); this.unhook?.(); for (const c of this.caps.values()) this.release(c); this.caps.clear(); this.members = []; this.blit.material.dispose(); this.scratch.dispose(); this.copy.geometry.dispose(); this.copy.material.dispose(); }
}

function blankProbes(): Record<string, THREE.IUniform<THREE.Vector4[]>> {
  const u: Record<string, THREE.IUniform<THREE.Vector4[]>> = {};
  for (const k of ['fProbe', 'fProbeB', 'fBox', 'fBoxB', 'fCanopy', 'fFar']) u[k] = { value: Array.from({ length: MAX_PROBES }, () => new THREE.Vector4()) };
  return u;
}
