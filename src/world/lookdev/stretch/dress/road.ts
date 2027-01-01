import * as THREE from 'three';
import { Buf, STRIDE, type V } from './geo';
import type { RoadMaps } from './material';
import type { LightField, Route, Site } from './site';

const SPAN = 16;

export function roadGeometry(R: Route, lift = 0.015) {
  const b = new Buf(), n = 6; let prev = -1;
  for (let s = R.s0; s <= R.s1 + 0.01; s += 2) {
    const q = R.t.sampleAt(0, s), hw = q.halfWidth, a = R.p(s, 0), c = R.p(s + 1, 0), l = Math.hypot(c[0] - a[0], c[2] - a[2]);
    const line = R.t.lineOffset(0, s), base = b.n;
    for (let i = 0; i <= n; i++) {
      const d = -hw - 0.1 + ((2 * hw + 0.2) * i) / n, p = R.p(s, d, lift); b.grow();
      b.a.set([p[0], p[1], p[2], 0, 1, 0, d, s, 1, 1, 1, 1, hw, (c[0] - a[0]) / l, (c[2] - a[2]) / l, line, 0, 0, 0, 0], b.n * STRIDE); b.n++;
    }
    if (prev >= 0) for (let i = 0; i < n; i++) { b.tri(prev + i, base + i, base + i + 1); b.tri(prev + i, base + i + 1, prev + i + 1); }
    prev = base;
  }
  return b.geometry();
}

function tex(data: Uint8Array, w: number, h: number, mips: boolean) {
  const t = new THREE.DataTexture(data, w, h); t.magFilter = THREE.LinearFilter; t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.generateMipmaps = mips; t.needsUpdate = true; return t;
}

/** Baked lamp light in rgb; alpha marks cover overhead. */
export function bakeRoad(site: Site, field: LightField, end: number, cover: [number, number], gain?: (s: number, d: number, p: V) => number): RoadMaps {
  const R = site.route, L = R.s1 - R.s0, W = 512, H = 64;
  const light = new Uint8Array(W * H * 4), o: V = [0, 0, 0];
  for (let i = 0; i < W; i++) for (let j = 0; j < H; j++) {
    const s = R.s0 + ((i + 0.5) / W) * L, d = (((j + 0.5) / H) * 2 - 1) * SPAN, p = R.p(s, d, 0.05);
    field.eval(p[0], p[1], p[2], 0, 1, 0, o);
    if (gain) { const k = gain(s, d, p); o[0] *= k; o[1] *= k; o[2] *= k; }
    const k = (j * W + i) * 4;
    for (let c = 0; c < 3; c++) light[k + c] = Math.min(255, (o[c] / 4) * 255);
    light[k + 3] = 255 * Math.max(0, Math.min(1, Math.min(s - cover[0], cover[1] - s) / 6));
  }
  return { end, light: tex(light, W, H, false), span: new THREE.Vector4(R.s0, 1 / L, SPAN, 0) };
}

/** Removes triangles of existing merged meshes inside a region; returns an undo. */
export class Cutter {
  private undo: (() => void)[] = [];
  cut(mesh: THREE.Mesh, box: THREE.Box3, inside: (x: number, y: number, z: number) => boolean, any = false) {
    const g = mesh.geometry, P = g.attributes.position, I = g.index;
    if (!P || !I || (mesh as THREE.InstancedMesh).isInstancedMesh) return 0;
    if (!g.boundingBox) g.computeBoundingBox();
    if (!g.boundingBox!.intersectsBox(box)) return 0;
    const src = I.array, keep: number[] = [];
    for (let i = 0; i < src.length; i += 3) {
      const a = src[i], b = src[i + 1], c = src[i + 2];
      const x = (P.getX(a) + P.getX(b) + P.getX(c)) / 3, z = (P.getZ(a) + P.getZ(b) + P.getZ(c)) / 3;
      if (x > box.min.x && x < box.max.x && z > box.min.z && z < box.max.z && inside(x, (P.getY(a) + P.getY(b) + P.getY(c)) / 3, z)) continue;
      if (any && (inside(P.getX(a), P.getY(a), P.getZ(a)) || inside(P.getX(b), P.getY(b), P.getZ(b)) || inside(P.getX(c), P.getY(c), P.getZ(c)))) continue;
      keep.push(a, b, c);
    }
    const n = (src.length - keep.length) / 3;
    if (!n) return 0;
    const range = { ...g.drawRange };
    g.setIndex(new THREE.BufferAttribute(src instanceof Uint16Array ? new Uint16Array(keep) : new Uint32Array(keep), 1));
    g.setDrawRange(0, Infinity);
    this.undo.push(() => { g.setIndex(I); g.setDrawRange(range.start, range.count); });
    return n;
  }
  restore() { for (const u of this.undo.splice(0).reverse()) u(); }
}
