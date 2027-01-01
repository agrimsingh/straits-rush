// Fast geometry helpers for tree generation. Pure, worker-safe.
import { clamp01 } from '../../../core/build';
import type { PlantGeometry } from '../../../core/model';

const u8 = (x: number) => Math.round(clamp01(x) * 255);

const CAP = 14000;

export class Mesher {
  pos = new Float32Array(3 * CAP);
  nrm = new Float32Array(3 * CAP);
  uv = new Float32Array(2 * CAP);
  tint = new Uint8Array(4 * CAP);
  wind = new Uint8Array(4 * CAP);
  idx = new Uint32Array(3 * 13000);
  n = 0;
  ni = 0;
  // Current surface state for following vertices.
  tr = 128; tg = 128; tb = 128; ao = 255; bend = 0; phase = 0; osc = 0;

  get tris() { return this.ni / 3; }

  private grow() {
    const f = (a: Float32Array) => { const b = new Float32Array(a.length * 2); b.set(a); return b; };
    const u = (a: Uint8Array) => { const b = new Uint8Array(a.length * 2); b.set(a); return b; };
    this.pos = f(this.pos); this.nrm = f(this.nrm); this.uv = f(this.uv); this.tint = u(this.tint); this.wind = u(this.wind);
  }
  color(r: number, g: number, b: number, ao = 1) { this.tr = u8(r / 2); this.tg = u8(g / 2); this.tb = u8(b / 2); this.ao = u8(ao); }
  motion(bend: number, phase: number, osc: number) { this.bend = u8(bend); this.phase = u8(phase); this.osc = u8(osc); }

  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, flutter = 0): number {
    if (this.n * 3 >= this.pos.length) this.grow();
    const i = this.n++, l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.nrm[i * 3] = nx * l; this.nrm[i * 3 + 1] = ny * l; this.nrm[i * 3 + 2] = nz * l;
    this.uv[i * 2] = u; this.uv[i * 2 + 1] = v;
    const o = i * 4;
    this.tint[o] = this.tr; this.tint[o + 1] = this.tg; this.tint[o + 2] = this.tb; this.tint[o + 3] = this.ao;
    this.wind[o] = this.bend; this.wind[o + 1] = this.phase; this.wind[o + 2] = u8(flutter); this.wind[o + 3] = this.osc;
    return i;
  }
  tri(a: number, b: number, c: number) {
    if (this.ni + 3 > this.idx.length) { const b2 = new Uint32Array(this.idx.length * 2); b2.set(this.idx); this.idx = b2; }
    this.idx[this.ni++] = a; this.idx[this.ni++] = b; this.idx[this.ni++] = c;
  }
  quad(a: number, b: number, c: number, d: number) { this.tri(a, b, c); this.tri(a, c, d); }

  finish(): PlantGeometry {
    const n = this.n, ix = this.idx.subarray(0, this.ni);
    return {
      vertexCount: n, position: this.pos.slice(0, n * 3), normal: this.nrm.slice(0, n * 3), uv: this.uv.slice(0, n * 2),
      tint: this.tint.slice(0, n * 4), wind: this.wind.slice(0, n * 4),
      index: n > 65535 ? ix.slice() : Uint16Array.from(ix),
    };
  }
}
