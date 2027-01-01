// Decodes the module library and merges placements into one mesh per tile. No three.js.
import { STRIDE } from './place';
import type { PlacementData } from './place';

export interface ModuleRec { lo: number[]; hi: number[]; lods: [number, number][]; /** clear glass */ clear?: [number, number] }
export interface Library { pos: Float32Array; nrm: Int8Array; uv: Uint16Array; aux: Uint8Array; idx: Uint32Array; modules: Record<string, ModuleRec> }

export async function inflate(buf: ArrayBuffer): Promise<Uint8Array> {
  const s = new Blob([buf]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

export function unpackLibrary(raw: Uint8Array): Library {
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  if (dv.getUint32(0, true) !== 0x53444f4d) throw new Error('not a module mesh');
  const n = dv.getUint32(4, true), h = JSON.parse(new TextDecoder().decode(raw.subarray(8, 8 + n))) as { nv: number; ni: number; modules: Library['modules'] };
  const pos = new Float32Array(h.nv * 3), nrm = new Int8Array(h.nv * 4), uv = new Uint16Array(h.nv * 2), aux = new Uint8Array(h.nv * 4), idx = new Uint32Array(h.ni);
  let o = 8 + n;
  for (let i = 0; i < h.nv; i++, o += 24) {
    for (let a = 0; a < 3; a++) { pos[i * 3 + a] = dv.getFloat32(o + a * 4, true); nrm[i * 4 + a] = dv.getInt8(o + 12 + a); }
    uv[i * 2] = dv.getUint16(o + 16, true); uv[i * 2 + 1] = dv.getUint16(o + 18, true);
    for (let a = 0; a < 4; a++) aux[i * 4 + a] = dv.getUint8(o + 20 + a);
  }
  for (let i = 0; i < h.ni; i++, o += 4) idx[i] = dv.getUint32(o, true);
  return { pos, nrm, uv, aux, idx, modules: h.modules };
}

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Linear colour of a packed tint, graded as `bTone` grades the shared building material. */
export function toneOf(c: number, graded = true): [number, number, number] {
  let v = [(c >> 16) & 255, (c >> 8) & 255, c & 255].map((x) => Math.pow(x / 255, 2.2));
  if (!graded) return v as [number, number, number];
  const l = v[0] * 0.2126 + v[1] * 0.7152 + v[2] * 0.0722, mx = Math.max(...v), ch = (mx - Math.min(...v)) / Math.max(mx, 1e-3);
  const grey = 1 - smooth(0.3, 0.7, ch), lift = mix(1, mix(1.2, 1.4, grey), smooth(0.05, 0.25, l));
  const k = (l * lift) / (1 + Math.max(lift - 1, 0) * Math.min(l / 0.85, 1)) / Math.max(l, 1e-4);
  v = v.map((x, i) => mix(l, x, mix(1, 0.75, grey)) * mix(1, [0.96, 1, 1.06][i], grey) * k);
  return v as [number, number, number];
}

/** One building's modules inside a merged mesh. */
export interface Span { id: string; key: string; start: number; near: number; far: number; /** indices of clear glass after the far ones */ clear: number; box: number[] }
export interface Merged { pos: Float32Array; nrm: Int8Array; hag: Float32Array; turn: Int8Array; uv: Uint16Array; tint: Uint8Array; aux: Uint8Array; idx: Uint32Array; spans: Span[] }

/** Tints are stored as sqrt(linear / 2). */
const enc = (x: number) => Math.round(Math.sqrt(Math.min(1, Math.max(0, x / 2))) * 255);
const byte = (x: number) => Math.round(Math.min(1, Math.max(0, x)) * 255);

export function mergePlacements(lib: Library, P: PlacementData): Merged {
  const D = P.data, recs = P.ids.map((id) => lib.modules[id]);
  let nv = 0, ni = 0;
  for (let o = 0; o < D.length; o += STRIDE) { const r = recs[D[o]]; if (r) { const c = r.lods[0][1] + r.lods[1][1] + (r.clear?.[1] ?? 0); nv += c; ni += c; } }
  const pos = new Float32Array(nv * 3), hag = new Float32Array(nv), turns = new Int8Array(nv), nrm = new Int8Array(nv * 4), uv = new Uint16Array(nv * 2), tint = new Uint8Array(nv * 4), aux = new Uint8Array(nv * 4), idx = new Uint32Array(ni);
  const remap = new Int32Array(lib.pos.length / 3).fill(-1), touched: number[] = [], spans: Span[] = [];
  let v = 0, w = 0;
  for (const id in P.owners) {
    const [first, count, key] = P.owners[id], sp: Span = { id, key, start: w, near: 0, far: 0, clear: 0, box: [1e9, 1e9, 1e9, -1e9, -1e9, -1e9] };
    for (let lod = 0; lod < 3; lod++) {
      const w0 = w;
      for (let i = first; i < first + count; i++) {
        const o = i * STRIDE, r = recs[D[o]]; if (!r) continue;
        const x = D[o + 1], y = D[o + 2], z = D[o + 3], tx = D[o + 4], tz = D[o + 5], sx = D[o + 6], sy = D[o + 7], sz = D[o + 8];
        // the outward normal is the tangent crossed with up
        const nx = -tz, nz = tx, flip = sx < 0, raw = D[o + 15] > 0.5;
        const A = toneOf(D[o + 9], !raw).map(enc), B = toneOf(D[o + 10], !raw).map(enc);
        const light = byte(D[o + 11] / 2), warm = byte(D[o + 12]), shelter = byte(D[o + 13]), gy = D[o + 14];
        const turn = Math.round((Math.atan2(nz, nx) / Math.PI) * 127); // direction the wall faces
        const [s, c] = lod < 2 ? r.lods[lod] : r.clear ?? [0, 0];
        for (let k = 0; k < c; k++) {
          const src = lib.idx[s + (flip ? k - (k % 3) + [0, 2, 1][k % 3] : k)];
          let q = remap[src];
          if (q < 0) {
            q = remap[src] = v++; touched.push(src);
            const a = lib.pos[src * 3] * sx, b = lib.pos[src * 3 + 1] * sy, d = lib.pos[src * 3 + 2] * sz;
            const px = x + tx * a + nx * d, py = y + b, pz = z + tz * a + nz * d;
            pos[q * 3] = px; pos[q * 3 + 1] = py; pos[q * 3 + 2] = pz;
            const B6 = sp.box;
            if (px < B6[0]) B6[0] = px; if (py < B6[1]) B6[1] = py; if (pz < B6[2]) B6[2] = pz;
            if (px > B6[3]) B6[3] = px; if (py > B6[4]) B6[4] = py; if (pz > B6[5]) B6[5] = pz;
            const na = lib.nrm[src * 4] / sx, nb = lib.nrm[src * 4 + 1] / sy, nd = lib.nrm[src * 4 + 2] / sz, l = 127 / (Math.hypot(na, nb, nd) || 1);
            nrm[q * 4] = Math.round((tx * na + nx * nd) * l); nrm[q * 4 + 1] = Math.round(nb * l); nrm[q * 4 + 2] = Math.round((tz * na + nz * nd) * l);
            turns[q] = turn;
            hag[q] = py - gy;
            uv[q * 2] = lib.uv[src * 2]; uv[q * 2 + 1] = lib.uv[src * 2 + 1];
            const slot = lib.aux[src * 4 + 1], T = slot > 190 ? B : A;
            tint[q * 4] = T[0]; tint[q * 4 + 1] = T[1]; tint[q * 4 + 2] = T[2]; tint[q * 4 + 3] = light;
            aux[q * 4] = lib.aux[src * 4]; aux[q * 4 + 1] = lib.aux[src * 4 + 2]; aux[q * 4 + 2] = warm; // shelter in seven bits; the top bit marks interior surfaces that stay lit by day
            aux[q * 4 + 3] = (shelter >> 1) | (lib.aux[src * 4 + 3] > 0 ? 128 : 0);
          }
          idx[w++] = q;
        }
        for (const t of touched) remap[t] = -1;
        touched.length = 0;
      }
      if (lod === 2) sp.clear = w - w0; else if (lod) sp.far = w - w0; else sp.near = w - w0;
    }
    if (w > sp.start) spans.push(sp);
  }
  return { pos: pos.slice(0, v * 3), nrm: nrm.slice(0, v * 4), hag: hag.slice(0, v), turn: turns.slice(0, v), uv: uv.slice(0, v * 2), tint: tint.slice(0, v * 4), aux: aux.slice(0, v * 4), idx, spans };
}
