// Expands a baked LOD into render-ready vertex arrays.
import { MeshoptDecoder } from 'meshoptimizer';
import { LSTRIDE, SLOT_TEXELS, VSTRIDE, XSTRIDE, unpackContainer } from './format';
import type { HeroLodHeader } from './format';
import './reflections';

export async function inflate(buf: ArrayBuffer): Promise<Uint8Array> {
  const s = new Blob([buf]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

export interface Decoded {
  header: HeroLodHeader; origin: [number, number, number];
  pos: Float32Array; nrm: Int8Array; uv: Float32Array; light: Uint8Array; misc: Uint16Array;
  idx: Uint32Array; clear: Uint32Array; table: Float32Array; relief: Uint8Array | null;
  faces?: Uint16Array;
}

const span = (b: Uint8Array, s: [number, number]) => b.subarray(s[0], s[0] + s[1]);
const copy = (b: Uint8Array, s: [number, number]) => b.slice(s[0], s[0] + s[1]).buffer;

export async function decodeLod(buf: ArrayBuffer, origin: [number, number, number]): Promise<Decoded> {
  const [raw] = await Promise.all([inflate(buf), MeshoptDecoder.ready]);
  const { header, body } = unpackContainer(raw);
  let nv = 0, no = 0, nc = 0;
  for (const c of header.chunks) { const k = c.inst ?? 1; nv += c.nv * k; no += c.opaque * k; nc += (c.ni - c.opaque) * k; }
  const pos = new Float32Array(nv * 3), nrm = new Int8Array(nv * 4), uv = new Float32Array(nv * 2), light = new Uint8Array(nv * 4), misc = new Uint16Array(nv * 4);
  const idx = new Uint32Array(no), clear = new Uint32Array(nc);
  const faces = header.finish ? new Uint16Array(nv * 4) : undefined;
  let v = 0, io = 0, ic = 0;
  for (const c of header.chunks) {
    const k = c.inst ?? 1, V = new Uint8Array(c.nv * VSTRIDE), I = new Uint32Array(c.ni), L = new Uint8Array(c.nv * k * LSTRIDE);
    MeshoptDecoder.decodeVertexBuffer(V, c.nv, VSTRIDE, span(body, c.v));
    MeshoptDecoder.decodeIndexBuffer(new Uint8Array(I.buffer), c.ni, 4, span(body, c.i));
    MeshoptDecoder.decodeVertexBuffer(L, c.nv * k, LSTRIDE, span(body, c.light));
    const dv = new DataView(V.buffer), P = new Float32Array(c.nv * 3), Nn = new Float32Array(c.nv * 3), U = new Float32Array(c.nv * 2), S = new Uint16Array(c.nv * 3);
    for (let i = 0; i < c.nv; i++) {
      const o = i * VSTRIDE;
      for (let a = 0; a < 3; a++) { P[i * 3 + a] = c.lo[a] + (dv.getUint16(o + a * 2, true) / 65535) * c.ext[a]; Nn[i * 3 + a] = dv.getInt8(o + 8 + a) / 127; }
      U[i * 2] = dv.getFloat32(o + 12, true); U[i * 2 + 1] = dv.getFloat32(o + 16, true);
      for (let a = 0; a < 3; a++) S[i * 3 + a] = dv.getUint16(o + 20 + a * 2, true);
    }
    const X = c.xf ? new Float32Array(copy(body, c.xf)) : Float32Array.of(0, 0, 0, 1, 0, 1, 1, 1);
    const RM = c.remap ? new Uint16Array(copy(body, c.remap)) : null, ns = c.slots ?? 0;
    if (faces && c.faces) {
      const F = new Uint16Array(c.nv * 4); MeshoptDecoder.decodeVertexBuffer(new Uint8Array(F.buffer), c.nv, 8, span(body, c.faces));
      for (let n = 0; n < k; n++) faces.set(F, (v + n * c.nv) * 4);
    }
    for (let n = 0; n < k; n++, v += c.nv) {
      const x = n * XSTRIDE, ox = X[x] - origin[0], oy = X[x + 1] - origin[1], oz = X[x + 2] - origin[2], tx = X[x + 3], tz = X[x + 4], sx = X[x + 5], sy = X[x + 6], sz = X[x + 7];
      const flip = sx * sy * sz < 0;
      for (let i = 0; i < c.nv; i++) {
        const w = v + i, a = P[i * 3] * sx, b = P[i * 3 + 2] * sz;
        pos[w * 3] = ox + tx * a - tz * b; pos[w * 3 + 1] = oy + P[i * 3 + 1] * sy; pos[w * 3 + 2] = oz + tz * a + tx * b;
        let na = Nn[i * 3] / sx, nb = Nn[i * 3 + 1] / sy, nd = Nn[i * 3 + 2] / sz; const l = 127 / (Math.hypot(na, nb, nd) || 1); na *= l; nb *= l; nd *= l;
        nrm[w * 4] = Math.round(tx * na - tz * nd); nrm[w * 4 + 1] = Math.round(nb); nrm[w * 4 + 2] = Math.round(tz * na + tx * nd);
        uv[w * 2] = U[i * 2]; uv[w * 2 + 1] = U[i * 2 + 1];
        const q = (n * c.nv + i) * LSTRIDE;
        light[w * 4] = L[q + 2]; light[w * 4 + 1] = L[q + 3]; light[w * 4 + 2] = L[q + 4]; light[w * 4 + 3] = L[q];
        misc[w * 4] = RM ? RM[n * ns + S[i * 3]] : S[i * 3]; misc[w * 4 + 1] = S[i * 3 + 1]; misc[w * 4 + 2] = S[i * 3 + 2]; misc[w * 4 + 3] = (L[q + 1] >> 1) | ((L[q + 5] >> 3) << 7) | (L[q + 6] << 12);
      }
      for (let i = 0; i < c.ni; i += 3) {
        const A = v + I[i], B = v + I[i + (flip ? 2 : 1)], C = v + I[i + (flip ? 1 : 2)];
        if (i < c.opaque) { idx[io++] = A; idx[io++] = B; idx[io++] = C; } else { clear[ic++] = A; clear[ic++] = B; clear[ic++] = C; }
      }
    }
  }
  const table = new Float32Array(copy(body, header.table));
  if (table.length !== header.nslots * SLOT_TEXELS * 4) throw new Error('corrupt hero table');
  return { header, origin, pos, nrm, uv, light, misc, idx, clear, table, relief: header.relief ? span(body, header.relief) : null, ...(faces ? { faces } : {}) };
}

export async function decodeShadow(buf: ArrayBuffer) {
  const [raw] = await Promise.all([inflate(buf), MeshoptDecoder.ready]);
  const { header, body } = unpackContainer(raw), c = header.chunks[0];
  const pos = new Float32Array(c.nv * 3), idx = new Uint32Array(c.ni);
  MeshoptDecoder.decodeVertexBuffer(new Uint8Array(pos.buffer), c.nv, 12, span(body, c.v));
  MeshoptDecoder.decodeIndexBuffer(new Uint8Array(idx.buffer), c.ni, 4, span(body, c.i));
  return { pos, idx };
}
