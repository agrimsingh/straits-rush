import * as THREE from 'three';
import { landmarkUniforms, patchStandard } from './material';
import { canRepaint } from '../../../perf/mem/loaders/lmpack';
import { isShed } from '../../../perf/mem/loaders/shed';

/**
 * Procedural canvas texture helper. Returns null outside the browser, so callers must handle null.
 * Draw in `draw`; the texture is sRGB by default.
 */
export function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, srgb = true): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (!g) return null;
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export interface SignSpec {
  text: string; color?: string; heightM: number; font?: string; weight?: number; glow?: number; spacing?: number;
  /** Night emission colour (css), defaults to `color`. Set 'black' for unlit lettering. */
  glowColor?: string;
  /** css colour of a soft edge around letters. */
  edge?: string;
}

/** Adjustments to one placed sign. Use these in place of editing the mesh, so worker builds can carry them. */
export interface SignFit {
  /** Horizontal scale about the centre, applied after the width limit. */
  squeeze?: number;
  /** Raise by this many half heights. */
  lift?: number;
}
/** Several signs set side by side on one line. */
export interface SignLine {
  signs: number[];
  at: [number, number, number];
  /** [x, z] directions of reading and of facing. */
  along: [number, number]; face: [number, number];
  /** Widest the line may be, and the gap between signs, in metres. */
  max: number; gap: number;
}

/**
 * Build one atlas material for all lettering on a landmark (a single draw call).
 * Use `atlas.quad(i)` to get the surface and size, then place with the returned helper.
 * Returns null outside the browser.
 */
type SignRect = { u0: number; v0: number; u1: number; v1: number; aspect: number; h: number };
interface SignSheet { map: THREE.Texture; emit: THREE.Texture; glow: number; rects: SignRect[]; edited: Map<string, THREE.Texture>; users: number }
/** Atlases are shared by every LOD that asks for the same lettering. */
const sheets = new Map<string, SignSheet>();

/** Lay cells of equal height out in rows, choosing the sheet width that wastes least. Sizes are multiples of 4. */
export function signLayout(widths: readonly number[], rowH: number) {
  const gap = 16, up = (v: number) => Math.ceil(v / 4) * 4;
  const order = widths.map((_, i) => i).sort((a, b) => widths[b] - widths[a] || a - b);
  const least = up(Math.max(64, ...widths));
  const fill = (limit: number) => {
    const at: [number, number][] = [], ends: number[] = [];
    for (const i of order) {
      let r = ends.findIndex((e) => e + gap + widths[i] <= limit);
      if (r < 0) r = ends.push(-gap) - 1;
      at[i] = [ends[r] + gap, r * rowH];
      ends[r] += gap + widths[i];
    }
    return { at, W: up(Math.max(64, ...ends)), H: up(Math.max(1, ends.length) * rowH) };
  };
  let best = fill(least);
  for (let limit = least + 64; limit <= 2048 + 64; limit += 64) {
    const c = fill(Math.min(limit, 2048));
    if (c.W * c.H < best.W * best.H) best = c;
  }
  return best;
}

function signSheet(signs: SignSpec[]): SignSheet {
  const rowH = Math.min(128, Math.floor(2048 / Math.max(1, signs.length)));
  const glow = Math.max(...signs.map((s) => s.glow ?? 1.5));
  const varied = signs.some((s) => s.glowColor || s.edge || (s.glow ?? 1.5) !== glow);
  const font = (g: CanvasRenderingContext2D, s: SignSpec) => {
    g.font = `${s.weight ?? 600} ${Math.round(rowH * 0.7)}px ${s.font ?? '"Helvetica Neue", Arial, "PingFang SC", sans-serif'}`;
    (g as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${(s.spacing ?? 0.08) * rowH * 0.7}px`;
  };
  const probe = document.createElement('canvas').getContext('2d')!;
  const widths = signs.map((s) => { font(probe, s); return Math.min(2032, Math.ceil(probe.measureText(s.text).width) + 16); });
  // The width text was fitted to before cells were packed, so glyphs keep their shape.
  const fit = THREE.MathUtils.ceilPowerOfTwo(Math.max(64, ...widths)) - 16;
  const { at, W, H } = signLayout(widths, rowH);
  const rects = signs.map((s, i) => ({ u0: at[i][0] / W, u1: (at[i][0] + widths[i]) / W, v1: 1 - at[i][1] / H, v0: 1 - (at[i][1] + rowH) / H, aspect: widths[i] / rowH, h: s.heightM }));
  const paint = (emit: boolean) => (g: CanvasRenderingContext2D) => {
    signs.forEach((s, i) => {
      const x = at[i][0] + 8, y = at[i][1] + rowH / 2;
      font(g, s);
      g.textBaseline = 'middle';
      if (emit) { g.globalAlpha = glow > 0 ? (s.glow ?? 1.5) / glow : 0; g.fillStyle = s.glowColor ?? s.color ?? '#f2efe8'; }
      else {
        g.fillStyle = s.color ?? '#f2efe8';
        if (s.edge) { g.strokeStyle = s.edge; g.lineJoin = 'round'; g.lineWidth = rowH * 0.08; g.strokeText(s.text, x, y, fit); }
      }
      g.fillText(s.text, x, y, fit);
    });
  };
  const tex = canvasTexture(W, H, paint(false))!;
  const etex = varied ? canvasTexture(W, H, paint(true))! : tex;
  canRepaint(tex, () => canvasTexture(W, H, paint(false))?.image);
  if (etex !== tex) canRepaint(etex, () => canvasTexture(W, H, paint(true))?.image);
  return { map: tex, emit: etex, glow, rects, edited: new Map(), users: 0 };
}

export class SignAtlas {
  readonly material: THREE.MeshStandardMaterial;
  private rects: SignRect[];
  private sheet: SignSheet;
  private pos: number[] = []; private uv: number[] = []; private nrm: number[] = [];

  static create(signs: SignSpec[]): SignAtlas | null {
    return typeof document === 'undefined' ? null : new SignAtlas(signs);
  }
  private constructor(signs: SignSpec[]) {
    const key = JSON.stringify(signs);
    let sh = sheets.get(key);
    if (!sh) sheets.set(key, (sh = signSheet(signs)));
    this.sheet = sh; this.rects = sh.rects;
    this.material = new THREE.MeshStandardMaterial({ map: sh.map, alphaTest: 0.4, emissive: 0xffffff, emissiveMap: sh.emit, emissiveIntensity: sh.glow, roughness: 0.5, side: THREE.DoubleSide });
    patchStandard(this.material, { wet: false });
    this.material.userData.owned = true;
    const sheet = sh;
    let held = true;
    sheet.users++;
    // The last user gives back the GPU copy; the canvas stays, so a later level uploads it again.
    this.material.addEventListener('dispose', () => {
      if (!held) return;
      held = false;
      if (--sheet.users === 0) for (const t of new Set([sheet.map, sheet.emit, ...sheet.edited.values()])) t.dispose();
    });
  }
  private width(i: number, max: number) { const r = this.rects[i]; return Math.min(max, r.h * r.aspect * 1.4); }
  private quad(i: number, x: number, y: number, z: number, w: number, h: number, rx: number, rz: number, fx: number, fz: number) {
    const r = this.rects[i];
    const c = [[-1, -1, r.u0, r.v0], [1, -1, r.u1, r.v0], [1, 1, r.u1, r.v1], [-1, -1, r.u0, r.v0], [1, 1, r.u1, r.v1], [-1, 1, r.u0, r.v1]];
    for (const [a, b, u, v] of c) { this.pos.push(x + rx * a * w / 2, y + (b * h) / 2, z + rz * a * w / 2); this.uv.push(u, v); this.nrm.push(fx, 0, fz); }
  }
  /** Place sign i centred at (x,y,z), facing heading (0 faces -Z). Optionally limit its width. */
  place(i: number, x: number, y: number, z: number, heading: number, maxWidth = Infinity, fit?: SignFit): this {
    const w = this.width(i, maxWidth), h = w / this.rects[i].aspect;
    const fx = -Math.sin(heading), fz = -Math.cos(heading);
    // viewer's right when looking at the sign
    this.quad(i, x, fit?.lift ? y + (fit.lift * h) / 2 : y, z, fit?.squeeze ? w * fit.squeeze : w, h, fz, -fx, fx, fz);
    return this;
  }
  /** Set signs side by side, centred on one point and shrunk together to fit. */
  line({ signs, at, along, face, max, gap }: SignLine): this {
    const widths = signs.map((i) => this.width(i, Infinity));
    const total = widths.reduce((m, w) => m + w, 0) + (signs.length - 1) * gap, k = Math.min(1, max / total);
    let s = -total / 2;
    signs.forEach((i, n) => {
      const w = widths[n], u = (s + w / 2) * k;
      this.quad(i, at[0] + along[0] * u, at[1], at[2] + along[1] * u, w * k, (w / this.rects[i].aspect) * k, along[0], along[1], face[0], face[1]);
      s += w + gap;
    });
    return this;
  }
  /** Finish; pass the result to b.add(). */
  mesh(): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    // Callers may repaint the maps; reuse an identical repaint from another LOD.
    const sh = this.sheet, mat = this.material;
    const share = (slot: string, t: THREE.Texture | null) => {
      if (!t || t === sh.map || t === sh.emit || !(t as THREE.CanvasTexture).isCanvasTexture) return t;
      if (isShed(t)) return t;
      const key = slot + (t.image as HTMLCanvasElement).toDataURL();
      let hit = sh.edited.get(key);
      if (hit && isShed(hit)) hit = undefined;
      if (hit && hit !== t) { t.dispose(); return hit; }
      sh.edited.set(key, t);
      return t;
    };
    mat.map = share('m', mat.map); mat.emissiveMap = share('e', mat.emissiveMap);
    const m = new THREE.Mesh(g, mat); m.name = 'signs';
    return m;
  }
}

/**
 * Animated falling or jet water. The geometry's uv.y runs 0 at the source to 1 at the end.
 * Built on a lit material so engine haze applies.
 */
export function waterFlowMaterial(o: { color?: number; opacity?: number; speed?: number; glow?: number; stretch?: number } = {}): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ color: o.color ?? 0xe4eef0, transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: o.opacity ?? 0.8 });
  const u = { uFlow: { value: new THREE.Vector3(o.speed ?? 1, o.stretch ?? 6, o.glow ?? 0.4) }, uLmTime: landmarkUniforms.uLmTime, uLmNight: landmarkUniforms.uLmNight, uLmGlow: landmarkUniforms.uLmGlow };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = 'varying vec2 vFlow;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlow = uv;');
    sh.fragmentShader = `varying vec2 vFlow; uniform vec3 uFlow; uniform float uLmTime, uLmNight, uLmGlow;
float fh(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float fn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.)*f; return mix(mix(fh(i),fh(i+vec2(1,0)),f.x),mix(fh(i+vec2(0,1)),fh(i+vec2(1,1)),f.x),f.y); }
` + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{ vec2 q = vec2(vFlow.x * 24.0, vFlow.y * uFlow.y - uLmTime * uFlow.x * 3.0);
float a = fn(q) * 0.6 + fn(q * vec2(2.3, 1.7)) * 0.4;
float fade = smoothstep(0.0, 0.03, vFlow.y) * (1.0 - smoothstep(0.75, 1.0, vFlow.y));
diffuseColor.a *= fade * smoothstep(0.15, 0.8, a + 0.5 * (1.0 - vFlow.y));
totalEmissiveRadiance += diffuseColor.rgb * (0.25 + uFlow.z * uLmNight * uLmGlow) * (0.6 + 0.6 * a); }`);
  };
  m.customProgramCacheKey = () => 'landmark-flow-1';
  return m;
}
