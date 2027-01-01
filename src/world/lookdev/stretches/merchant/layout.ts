import * as THREE from 'three';
import type { Track } from '../../../../sim/track';

export interface EdgeSpec {
  s: [number, number]; side: number;
  kerb: 'bw' | 'plain' | 'none';
  ground: 'pave' | 'grass' | 'asphalt' | 'brick';
  width: number; path?: 'brick'; fence?: 'green' | 'silver';
  plant?: 'hedge' | 'tall'; tactile?: boolean; island?: boolean;
}

/** Output of tools/lookdev/stretches/merchant/survey.py. Coordinates are (d, s) in route space. */
export interface Survey {
  s0: number; s1: number;
  lines: number[][]; polys: number[][]; lanes: number[][];
  areas: [string, number, ...number[]][];
  edges: EdgeSpec[];
  /** Queued traffic beside the corridor: x, z, heading, class. */
  cars?: number[][];
}

export interface Station { x: number; y: number; z: number; fx: number; fz: number; g: number; hw: number; l: number; r: number; n: [number, number, number] }

export class Run {
  readonly len: number; readonly half: number;
  private f;
  constructor(readonly track: Track, readonly survey: Survey) {
    this.len = survey.s1 - survey.s0;
    this.f = track.frameAt(0, 0);
    let half = 0;
    for (let s = survey.s0; s <= survey.s1; s += 4) { const q = this.at(s); half = Math.max(half, q.l, q.r); }
    this.half = Math.ceil(half + 0.3);
  }
  get s0() { return this.survey.s0; }
  get s1() { return this.survey.s1; }
  at(s: number): Station {
    const f = this.track.frameAt(0, s, this.f), q = this.track.sampleAt(0, s);
    return { x: f.x, y: f.y, z: f.z, fx: f.fx, fz: f.fz, g: f.g, hw: f.hw, l: f.hw + Math.max(0, q.shoulderL), r: f.hw + Math.max(0, q.shoulderR), n: [q.normal.x, q.normal.y, q.normal.z] };
  }
  /** World point at d metres left of the centreline and h above the road. */
  p(s: number, d: number, h = 0): [number, number, number] {
    const f = this.track.frameAt(0, s, this.f);
    return [f.x + f.fz * d, f.y + f.g * d + h, f.z - f.fx * d];
  }
  /** World point e metres outside the corridor edge. */
  out(s: number, side: number, e: number, h = 0) { const q = this.at(s); return this.p(s, side * ((side > 0 ? q.l : q.r) + e), h); }
}

type G = CanvasRenderingContext2D;
const GUARD = 16;

export interface Baked { tex: THREE.Texture; layout: THREE.Vector4; span: THREE.Vector4; bytes: number }
type Shape = { a: number; b: number; draw(g: G): void };

const up = (v: number, m: number) => Math.ceil(v / m) * m;

/** Bakes three route-space channels into one atlas, folded into columns. */
function bake(run: Run, ppm: number, shapes: Shape[], pack: ((px: Uint8Array, w: number, h: number) => { tex: THREE.Texture; bytes: number }) | null, aniso: number): Baked {
  const W = Math.ceil(2 * run.half * ppm), H = Math.ceil(run.len * ppm);
  const rows = Math.min(H, 2048), cols = Math.ceil(H / rows);
  const cw = W + 2 * GUARD, ch = rows + 2 * GUARD;
  const perRow = Math.max(1, Math.min(cols, Math.floor(4096 / cw)));
  const cv = document.createElement('canvas');
  cv.width = up(perRow * cw, 64); cv.height = up(Math.ceil(cols / perRow) * ch, 64);
  const g = cv.getContext('2d', { willReadFrequently: !!pack })!;
  g.fillStyle = '#000'; g.fillRect(0, 0, cv.width, cv.height);
  for (let c = 0; c < cols; c++) {
    const ox = (c % perRow) * cw, oy = Math.floor(c / perRow) * ch;
    const a = run.s0 + (c * rows - GUARD) / ppm - 6, b = run.s0 + ((c + 1) * rows + GUARD) / ppm + 6;
    g.save();
    g.beginPath(); g.rect(ox, oy, cw, ch); g.clip();
    g.setTransform(ppm, 0, 0, ppm, ox + GUARD + run.half * ppm, oy + GUARD - c * rows - run.s0 * ppm);
    g.globalCompositeOperation = 'lighter';
    g.lineCap = 'square'; g.lineJoin = 'miter'; g.miterLimit = 3;
    for (const s of shapes) if (s.b > a && s.a < b) s.draw(g);
    g.restore();
  }
  const span = new THREE.Vector4(run.half, ppm, cv.width, cv.height);
  let tex: THREE.Texture, bytes = cv.width * cv.height * 4 * 1.33;
  if (pack) {
    const img = g.getImageData(0, 0, cv.width, cv.height);
    ({ tex, bytes } = pack(new Uint8Array(img.data.buffer), cv.width, cv.height));
    cv.width = cv.height = 1;
  } else tex = new THREE.CanvasTexture(cv);
  tex.flipY = false; tex.colorSpace = THREE.NoColorSpace; tex.anisotropy = aniso;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return { tex, layout: new THREE.Vector4(W, rows, cols, perRow), span, bytes };
}

const layer = (n: string) => /* glsl */ `
uniform sampler2D st${n}; uniform vec4 st${n}L, st${n}S;
vec3 st${n}At(vec2 p, vec2 dx, vec2 dy) {
  vec2 px = vec2((p.x + st${n}S.x) * st${n}S.y, p.y * st${n}S.y);
  px.x = clamp(px.x, 0.0, st${n}L.x);
  float c = clamp(floor(px.y / st${n}L.y), 0.0, st${n}L.z - 1.0);
  vec2 cell = vec2(mod(c, st${n}L.w), floor(c / st${n}L.w + 0.01));
  vec2 o = cell * (st${n}L.xy + ${(2 * GUARD).toFixed(1)}) + ${GUARD.toFixed(1)};
  vec2 gx = dx * st${n}S.y, gy = dy * st${n}S.y;
  gx *= min(1.0, 8.0 / max(length(gx), 1e-5)); gy *= min(1.0, 8.0 / max(length(gy), 1e-5));
  return textureGrad(st${n}, (o + vec2(px.x, px.y - c * st${n}L.y)) / st${n}S.zw, gx / st${n}S.zw, gy / st${n}S.zw).rgb;
}
`;
export const BAKE_GLSL = layer('Paint') + layer('Wear');

const col = (ch: number, a: number) => { const v = Math.round(Math.max(0, Math.min(1, a)) * 255); return `rgb(${ch === 0 ? v : 0},${ch === 1 ? v : 0},${ch === 2 ? v : 0})`; };

function path(g: G, a: number[], from: number) {
  g.beginPath();
  for (let i = from; i + 1 < a.length; i += 2) (i === from ? g.moveTo(a[i]!, a[i + 1]!) : g.lineTo(a[i]!, a[i + 1]!));
}
function shape(a: number[], from: number, stride: number, draw: (g: G) => void): Shape {
  let lo = Infinity, hi = -Infinity;
  for (let i = from + 1; i < a.length; i += stride) { lo = Math.min(lo, a[i]!); hi = Math.max(hi, a[i]!); }
  return { a: lo, b: hi, draw };
}

/** Arrows: R white, G yellow, B red thermoplastic. */
export function bakePaint(run: Run, ppm: number, pack: Parameters<typeof bake>[3], aniso: number): Baked {
  const sv = run.survey, S: Shape[] = [];
  for (const l of sv.polys) S.push(shape(l, 1, 2, (g) => { g.fillStyle = col(l[0]!, 1); path(g, l, 1); g.closePath(); g.fill(); }));
  return bake(run, ppm, S, pack, aniso);
}

/** R fresh resurfacing, G concrete bus bay (half strength) or flush paving (full), R and G together flush turf, B wheel paths. */
export function bakeWear(run: Run, ppm: number): Baked {
  const sv = run.survey, S: Shape[] = [];
  for (const [k, v, ...pts] of sv.areas) S.push(shape(pts, 0, 2, (g) => { g.fillStyle = k === 'concrete' ? col(1, 0.5) : k === 'pave' ? col(1, 1) : k === 'grass' ? 'rgb(255,255,0)' : col(0, v); path(g, pts, 0); g.closePath(); g.fill(); }));
  for (const l of sv.lanes) S.push(shape(l, 0, 3, (g) => {
    for (const side of [-1, 1]) for (const [w, a] of [[1.1, 0.3], [0.7, 0.35], [0.35, 0.35]] as const) {
      g.lineCap = 'butt'; g.strokeStyle = col(2, a); g.lineWidth = w; g.beginPath();
      for (let i = 0; i + 2 < l.length; i += 3) {
        const x = l[i]! + side * Math.min(1.3, l[i + 2]! * 0.25);
        if (i) g.lineTo(x, l[i + 1]!); else g.moveTo(x, l[i + 1]!);
      }
      g.stroke();
    }
  }));
  return bake(run, ppm, S, null, 2);
}
