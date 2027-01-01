/** What the cabin shader needs to know about one train: its lamp rows, read from the geometry, and its reflections. */
import * as THREE from 'three';
import { setSecondaryPass } from '../../../render/lighting/shared';
import type { Shared } from '../kit/material';
import { LIGHT_MAX, P, type MeshArrays } from '../kit/mesh';
import { lookTier } from '../kit/realism';
import type { Frame } from '../walk';
import { FloorMirror } from './mirror';

export interface CabinLayout {
  /** Lamp rows: distance from the centre line, height, half width. */
  lx: number; ly: number; lw: number;
  /** Lamp pitch along the car, lit share of the pitch, and where a lit run starts. */
  pitch: number; duty: number; phase: number;
  /** Top of the lining. */
  top: number;
  /** Mean baked irradiance on the floor. */
  level: number;
}

/** Reads the lamp rows and ceiling height from a car body. */
export function cabinLayout(m: MeshArrays): CabinLayout {
  const n = m.pos.length / 3, BIN = 0.02, HALF = 12, bins = new Uint8Array(Math.round((2 * HALF) / BIN));
  let x0 = 9, x1 = 0, ly = 0, cnt = 0, top = 0, lvl = 0, fl = 0;
  for (let t = 0; t < m.idx.length; t += 3) {
    const i = m.idx[t], y = m.pos[i * 3 + 1], x = m.pos[i * 3];
    if (m.surf[i * 4] !== P.glow || m.surf[i * 4 + 3] < 60 || y < 1.9 || x < 0.4 || x > 1.3 || m.nrm[i * 3 + 1] > -0.5) continue;
    let a = 99, b = -99;
    for (let k = 0; k < 3; k++) {
      const j = m.idx[t + k] * 3;
      x0 = Math.min(x0, m.pos[j]); x1 = Math.max(x1, m.pos[j]); a = Math.min(a, m.pos[j + 2]); b = Math.max(b, m.pos[j + 2]);
      ly += m.pos[j + 1]; cnt++;
    }
    for (let q = Math.max(0, Math.round((a + HALF) / BIN)); q < Math.min(bins.length, Math.round((b + HALF) / BIN)); q++) bins[q] = 1;
  }
  for (let i = 0; i < n; i++) {
    const x = Math.abs(m.pos[i * 3]), y = m.pos[i * 3 + 1], z = m.pos[i * 3 + 2], ny = m.nrm[i * 3 + 1];
    if (Math.abs(z) > 8) continue;
    if (x < 0.3 && ny < -0.7 && y > 1.9 && y <= 2.5) top = Math.max(top, y);
    if (x < 0.6 && Math.abs(y) < 0.01 && ny > 0.9) { lvl += ((m.light[i * 4] + m.light[i * 4 + 1] + m.light[i * 4 + 2]) / 765) * LIGHT_MAX; fl++; }
  }
  const out: CabinLayout = { lx: 0.88, ly: 2.24, lw: 0.1, pitch: 1.5, duty: 1, phase: 0, top: top || 2.26, level: fl ? lvl / fl : 1.8 };
  if (!cnt) return out;
  out.lx = (x0 + x1) / 2; out.lw = (x1 - x0) / 2; out.ly = ly / cnt;
  const starts: number[] = [], lens: number[] = [];
  for (let q = 1; q < bins.length; q++) if (bins[q] && !bins[q - 1]) {
    let e = q; while (e < bins.length && bins[e]) e++;
    starts.push(q * BIN - HALF); lens.push((e - q) * BIN);
  }
  if (starts.length > 3) {
    const mid = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1];
    out.pitch = mid(starts.slice(1).map((s, i) => s - starts[i]));
    out.duty = Math.min(1, mid(lens) / out.pitch);
    out.phase = starts[starts.length >> 1];
  }
  return out;
}

/** Stock whose ceiling panels mirror the cabin. */
const GLOSS_CEILING: Record<string, number> = { c751a: 1, c830: 0.4 };
/** Sheen of a stock's vinyl floor, from nearly matte (0) to polished (1, the default). */
const GLOSS_FLOOR: Record<string, number> = { c751a: 0.7, c151b: 0.1 };
/** Stock whose mirror-like ceiling gets a planar reflection of the car. */
const MIRROR_CEILING = new Set(['c751a']);

/** Per-train inputs for the car shader. */
export class CarEnv {
  /** xyz train origin, w heading. */
  readonly pose = new THREE.Vector4();
  /** x: 1 in the station, 0 in the tunnel. y: door side. z: door opening. w: half length of the train. */
  readonly state = new THREE.Vector4(1, 1, 0, 40);
  /** Lamp x, y, half width, ceiling. */
  readonly lamp = new THREE.Vector4(0.88, 2.24, 0.1, 2.26);
  /** Lamp pitch, duty, phase, floor irradiance. */
  readonly rows = new THREE.Vector4(1.5, 1, 0, 1.8);
  /** Probe position in train space, w enabled. */
  readonly probeAt = new THREE.Vector4();
  /** xy heading of the train when the probe was captured, z gloss of the ceiling, w gloss of the floor. */
  readonly probeTurn = new THREE.Vector4(1, 0, 0, 1);
  mirrorCeiling = false;
  readonly probe: THREE.IUniform = { value: null };
  readonly refl: THREE.IUniform = { value: null };
  readonly reflM = new THREE.Matrix4();
  readonly mirror = new THREE.Vector4();

  setup(L: CabinLayout, length: number, stock = '') {
    this.probeTurn.z = GLOSS_CEILING[stock] ?? 0;
    this.probeTurn.w = GLOSS_FLOOR[stock] ?? 1;
    this.mirrorCeiling = MIRROR_CEILING.has(stock);
    this.lamp.set(L.lx, L.ly, L.lw, Math.max(L.top, L.ly));
    this.rows.set(L.pitch, L.duty, L.phase, L.level);
    this.state.w = length / 2;
  }
}

/** Reflections inside the one train the camera rides in: a captured probe, and on high one planar reflection, of the floor or of a mirror ceiling. */
export class CabinReflections {
  private rt: THREE.WebGLCubeRenderTarget | null = null;
  private src: THREE.WebGLCubeRenderTarget | null = null;
  private filter: THREE.PMREMGenerator | null = null;
  private cc = new THREE.Color();
  private owner: CarEnv | null = null;
  private held: CarEnv | null = null;
  private was = -1; private open = -1; private wait = 0;
  private floor: FloorMirror | null;
  private ceiling: FloorMirror | null = null;
  private tier = lookTier();

  constructor(private sh: Shared) {
    this.floor = this.tier >= 2 ? new FloorMirror(this.own(), this.tier >= 3 ? 1024 : 800, this.tier >= 3 ? 576 : 450) : null;
  }

  private own(): Shared { return { ...this.sh, uRefl: { value: null }, uReflM: { value: new THREE.Matrix4() }, uMirror: { value: new THREE.Vector4() } }; }

  /** The planar reflection this train uses. Nearly matte floors skip theirs. */
  private planar(env: CarEnv) {
    if (!this.floor) return null;
    if (env.mirrorCeiling) return (this.ceiling ??= new FloorMirror(this.own(), 800, 450, true));
    return env.probeTurn.w >= 0.3 ? this.floor : null;
  }

  /** Detaches the floor target from a train, so no train samples it while it is being drawn. */
  private unbind(env: CarEnv) {
    env.mirror.y = 0;
    if (!this.floor) return;
    this.floor.off();
    env.refl.value = this.floor.target.uRefl.value;
  }

  private release() {
    if (this.owner) { this.owner.probeAt.w = 0; this.unbind(this.owner); }
    this.owner = null;
  }

  /** `env` is null when the camera is not aboard. `z` is the camera's position along the train. */
  update(r: THREE.WebGLRenderer, scene: THREE.Object3D, cam: THREE.PerspectiveCamera, env: CarEnv | null, f: Frame | null, z: number, carZ: number, dt: number) {
    if (env !== this.owner) this.release();
    if (!env || !f) return;
    this.owner = env;
    const outside = env.state.x > 0.5 ? 1 : 0, open = env.state.z > 0.5 ? 1 : 0;
    this.wait -= dt;
    const stale = this.held !== env || outside !== this.was || (open !== this.open && this.wait <= 0) || Math.abs(z - env.probeAt.z) > 30;
    if (stale) {
      this.capture(r, scene, env, f, carZ);
      this.held = env; this.was = outside; this.open = open; this.wait = 1;
    }
    env.probe.value = this.rt!.texture; env.probeAt.w = 1;
    const planar = this.planar(env);
    if (planar) {
      const m = planar.target, up = planar === this.ceiling;
      this.unbind(env);
      env.mirror.z = 1;
      if (up) {
        // Only the car itself; the probe fills in what lies outside the windows.
        env.mirror.x = f.y + env.lamp.w; env.mirror.w = 2;
        planar.render(r, scene.children.find((o) => o.visible && Math.abs(o.position.x - f.x) < 0.2 && Math.abs(o.position.z - f.z) < 0.2 && Math.abs(o.position.y - f.y) < 0.2) ?? scene, cam, env.mirror.x);
      } else planar.render(r, scene, cam, f.y);
      env.mirror.copy(m.uMirror.value as THREE.Vector4);
      if (up) env.mirror.w = 2;
      env.reflM.copy(m.uReflM.value as THREE.Matrix4);
      env.refl.value = m.uRefl.value;
    }
  }

  private capture(r: THREE.WebGLRenderer, scene: THREE.Object3D, env: CarEnv, f: Frame, carZ: number) {
    const size = this.tier >= 2 ? 256 : 128;
    const src = (this.src ??= new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType }));
    this.filter ??= new THREE.PMREMGenerator(r);
    const cam = new THREE.CubeCamera(0.05, 120, src);
    const p = f.w(0, 1.35, carZ); cam.position.set(p.x, p.y, p.z); cam.updateMatrixWorld(true);
    const sm = r.shadowMap, sa = sm.autoUpdate, ac = r.autoClear, ca = r.getClearAlpha(), prev = r.getRenderTarget();
    r.getClearColor(this.cc);
    env.mirror.set(0, 0, 0.75, 0); env.probeAt.w = 0;
    sm.autoUpdate = false; r.autoClear = true; r.setClearColor(0x101010, 1); setSecondaryPass(true);
    cam.update(r, scene as THREE.Scene);
    env.mirror.z = 0;
    setSecondaryPass(false); r.setClearColor(this.cc, ca); r.autoClear = ac; sm.autoUpdate = sa;
    this.rt = this.filter.fromCubemap(src.texture, this.rt);
    r.setRenderTarget(prev);
    env.probeAt.set(0, 1.35, carZ, 1);
    env.probeTurn.x = f.c; env.probeTurn.y = f.s;
  }

  dispose() {
    this.release(); this.held = null;
    this.rt?.dispose(); this.src?.dispose(); this.filter?.dispose(); this.floor?.dispose(); this.ceiling?.dispose();
  }
}
