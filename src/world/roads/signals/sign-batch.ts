// One atlas and one draw for every sign face in view. Faces are painted when their tile arrives.
import * as THREE from 'three';
import type { LayerHost } from '../kit/layer';
import { sharePropProgram } from '../materials/props';
import { outline } from './draw-signs';
import { weather } from './hero/paint';
import { heroOutline } from './hero/parts';
import type { FaceOut } from './lamps';
import { paintFace } from './paint';
import { AtlasPack, type Slot as Cell, type Want } from './atlas-pack';
import { rich } from './stretch';

interface Part { faces: FaceOut[]; k: number; /** measured faces and the scale they were measured at */ wants?: Want[]; at?: number }

export class SignAtlas {
  readonly canvas = document.createElement('canvas');
  readonly tex: THREE.CanvasTexture;
  private c: CanvasRenderingContext2D;
  readonly pack: AtlasPack;
  dirty = false;

  constructor(readonly size: number, aniso: number) {
    this.canvas.width = this.canvas.height = size;
    this.c = this.canvas.getContext('2d', { alpha: false })!;
    this.pack = new AtlasPack(size);
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = aniso; this.tex.generateMipmaps = true;
    this.reset();
  }
  reset() {
    this.pack.clear();
    this.c.setTransform(1, 0, 0, 1, 0, 0); this.c.fillStyle = '#0d6b47'; this.c.fillRect(0, 0, this.size, this.size);
  }
  measure(f: FaceOut, k: number): Want {
    const q = f.hero === 1 ? Math.min(420, 560 / Math.max(f.w, f.t)) : f.hero === 2 ? (f.w > 1.8 ? 130 : 230) : f.g >= 0.5 ? 96 : f.w > 1.8 ? 110 : 180;
    const ppm = q * k * (this.size / 2048);
    const sc = Math.min(1, (this.size * 0.45) / (f.w * ppm));
    const w = Math.max(16, Math.round(f.w * ppm * sc)), h = Math.max(12, Math.round(f.t * ppm * sc));
    const key = `${h | 0}:${w | 0}:${f.hero ?? ''}${JSON.stringify(f.face)}`;
    return { w, h, key };
  }
  paint(f: FaceOut, a: Cell) {
    const { w, h, key } = a, c = this.c;
    const area = this.pack.area(a);
    c.save(); c.beginPath(); c.rect(...area); c.clip();
    // paint edge bleed so mips don't pick up neighbours
    c.fillStyle = f.face.k === 'dir' ? '#0d6b47' : f.face.k === 'vms' ? '#101112' : '#8a8f94'; c.fillRect(...area);
    c.translate(a.x, a.y); c.beginPath(); c.rect(0, 0, w, h); c.clip();
    paintFace(c, f.face, w, h);
    if ((f.hero || this.size > 2048) && f.face.k !== 'vms' && f.face.k !== 'erpLed') weather(c, w, h, key.length * 7 + a.x, f.face.k === 'sym' && f.w < 1.1);
    c.restore();
    this.dirty = true;
  }
}

const SHAPES = { rect: outline('rect'), disc: outline('disc'), oct: outline('oct'), tri: outline('tri'), itri: outline('itri') };
const heroShapes = new Map<string, number[][]>();
function shapeOf(f: FaceOut): number[][] {
  if (!f.hero) return SHAPES[f.s];
  if (f.hero === 2 && f.s !== 'disc') return SHAPES[f.s];
  const k = `${f.s}${f.w}${f.t}`;
  let o = heroShapes.get(k);
  if (!o) heroShapes.set(k, (o = heroOutline(f.s, f.w, f.t).map(([x, y]) => [x / f.w, y / f.t])));
  return o;
}

export class SignBatch {
  private atlas: SignAtlas;
  private parts = new Map<number, Part>();
  private mesh: THREE.Mesh;
  private mat: THREE.Material;
  private u: Record<string, THREE.IUniform>;
  private dirty = false; private id = 0; private scale = 1;
  private engine: boolean;
  private rich: boolean;

  constructor(host: LayerHost) {
    this.engine = !!host.materials;
    const R = (this.rich = rich(host.quality));
    this.atlas = new SignAtlas(host.quality === 'low' ? 1024 : R ? 4096 : 2048, Math.min(R ? 16 : 8, host.renderer?.capabilities.getMaxAnisotropy() ?? 4));
    this.u = { sgnNight: { value: 0 }, sgnGain: { value: 1 } };
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    m.name = 'road-signs';
    sharePropProgram(m, 'sign', host, { night: this.u.sgnNight, atlas: { value: this.atlas.tex }, gain: this.u.sgnGain });
    this.mat = host.shared.adopt(m, { wettable: 0.4 });
    // The placeholder carries normals, or precompiling it would build a flat-shaded program that is never drawn.
    const none = new THREE.BufferGeometry();
    for (const k of ['position', 'normal']) none.setAttribute(k, new THREE.BufferAttribute(new Float32Array(0), 3));
    this.mesh = new THREE.Mesh(none, this.mat);
    this.mesh.name = 'roads:signals:signs'; this.mesh.castShadow = false; this.mesh.receiveShadow = true;
    this.mesh.matrixAutoUpdate = false; this.mesh.frustumCulled = false; this.mesh.visible = false;
    host.root.add(this.mesh);
  }

  add(faces: FaceOut[], lod: number): () => void {
    const id = this.id++;
    this.parts.set(id, { faces, k: lod === 0 ? 1 : lod === 1 ? 0.4 : 0.15 }); this.dirty = true;
    return () => { this.parts.delete(id); this.dirty = true; };
  }

  private wants(scale: number): Want[] {
    const all: Want[] = [];
    for (const p of this.parts.values()) {
      if (p.at !== scale) { p.wants = p.faces.map((f) => this.atlas.measure(f, p.k * scale)); p.at = scale; }
      for (const w of p.wants!) all.push(w);
    }
    return all;
  }

  private layout(): Map<FaceOut, Cell> {
    const pack = this.atlas.pack;
    let wants = this.wants(this.scale), fresh = pack.place(wants);
    if (!fresh) {
      // Repaint everything once, at the largest scale that fits.
      for (let tries = 0; tries < 3 && !pack.fits(wants); tries++) { this.scale *= 0.7; wants = this.wants(this.scale); }
      this.atlas.reset();
      fresh = pack.place(wants, true)!;
    }
    if (fresh.length) {
      const face = new Map<string, FaceOut>();
      for (const p of this.parts.values()) p.faces.forEach((f, i) => { if (!face.has(p.wants![i].key)) face.set(p.wants![i].key, f); });
      for (const c of fresh) this.atlas.paint(face.get(c.key)!, c);
    }
    const res = new Map<FaceOut, Cell>();
    for (const p of this.parts.values()) p.faces.forEach((f, i) => { const c = pack.slots.get(p.wants![i].key); if (c) res.set(f, c); });
    return res;
  }

  private rebuild() {
    this.dirty = false;
    const cells = this.layout(), S = this.atlas.size;
    let nv = 0, ni = 0;
    for (const f of cells.keys()) { const n = shapeOf(f).length; nv += n; ni += (n - 2) * 3; }
    const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), T = new Float32Array(nv * 2), G = new Float32Array(nv), L = new Float32Array(nv * 4), I = new Uint32Array(ni);
    let v = 0, i = 0;
    for (const [f, c] of cells) {
      const co = Math.cos(f.h), si = Math.sin(f.h), o = shapeOf(f), base = v;
      const [spill, side] = f.lit ?? [0.25, 0];
      // outline is CCW seen from +Z; mirror x so it winds CCW seen from the front
      for (const [a, b] of o) {
        P[v * 3] = f.x - a * f.w * co; P[v * 3 + 1] = f.y + b * f.t; P[v * 3 + 2] = f.z + a * f.w * si;
        N[v * 3] = -si; N[v * 3 + 2] = -co;
        T[v * 2] = (c.x + (a + 0.5) * c.w) / S; T[v * 2 + 1] = 1 - (c.y + (0.5 - b) * c.h) / S;
        L[v * 4] = a + 0.5; L[v * 4 + 1] = b + 0.5; L[v * 4 + 2] = f.hero ? 2 : 0;
        // brighter toward the lamp and toward the top, where the lamp hangs
        L[v * 4 + 3] = spill * Math.max(0.3, 1 - a * 1.6 * side) * (0.85 + (b + 0.5) * 0.3);
        G[v++] = f.g;
      }
      for (let k = 1; k < o.length - 1; k++) { I[i++] = base; I[i++] = base + k; I[i++] = base + k + 1; }
    }
    const g = new THREE.BufferGeometry();
    if (this.rich) {
      const M = new Float32Array(nv * 4);
      let w = 0;
      for (const f of cells.keys()) for (const [a, b] of shapeOf(f)) M.set([(a + 0.5) * f.w, (b + 0.5) * f.t, f.w, f.t], 4 * w++);
      g.setAttribute('sgnM', new THREE.BufferAttribute(M, 4));
    }
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(T, 2)); g.setAttribute('sgnG', new THREE.BufferAttribute(G, 1)); g.setAttribute('sgnL', new THREE.BufferAttribute(L, 4));
    g.setIndex(new THREE.BufferAttribute(I, 1));
    this.mesh.geometry.dispose(); this.mesh.geometry = g; this.mesh.visible = nv > 0;
    if (this.atlas.dirty) { this.atlas.tex.needsUpdate = true; this.atlas.dirty = false; }
  }

  update(night: number) {
    if (this.dirty) this.rebuild();
    this.u.sgnNight.value = night;
    this.u.sgnGain.value = this.engine ? 0.3 : 0.8;
  }
}
