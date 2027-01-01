/** Fits boat loops into whatever open water a race course leaves free. Pure. */
import type { Clearance } from '../sim/clearance';
import { OPEN_WATER as G } from './extraData';
import { circuit, type Circuit, type Lanes, type P2 } from './routes';

let base: Uint8Array | null = null;
function openCells(): Uint8Array {
  if (base) return base;
  const raw = atob(G.bits), out = new Uint8Array(G.nx * G.nz);
  for (let i = 0; i < out.length; i++) out[i] = (raw.charCodeAt(i >> 3) >> (7 - (i & 7))) & 1;
  return (base = out);
}
const cx = (i: number) => G.x0 + (i + 0.5) * G.cell, cz = (j: number) => G.z0 + (j + 0.5) * G.cell;
const cellOf = (x: number, z: number) => {
  const i = Math.floor((x - G.x0) / G.cell), j = Math.floor((z - G.z0) / G.cell);
  return i < 0 || j < 0 || i >= G.nx || j >= G.nz ? -1 : j * G.nx + i;
};
export const isOpenWater = (x: number, z: number) => { const k = cellOf(x, z); return k >= 0 && openCells()[k] === 1; };

/** Chamfer distance in cells to the nearest zero cell. */
function distance(free: Uint8Array): Float32Array {
  const { nx, nz } = G, d = new Float32Array(free.length);
  for (let k = 0; k < d.length; k++) d[k] = free[k] ? 1e4 : 0;
  const at = (i: number, j: number) => (i < 0 || j < 0 || i >= nx || j >= nz ? 0 : d[j * nx + i]);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i; if (!d[k]) continue;
    d[k] = Math.min(d[k], at(i - 1, j) + 1, at(i, j - 1) + 1, at(i - 1, j - 1) + 1.41, at(i + 1, j - 1) + 1.41);
  }
  for (let j = nz - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) {
    const k = j * nx + i; if (!d[k]) continue;
    d[k] = Math.min(d[k], at(i + 1, j) + 1, at(i, j + 1) + 1, at(i + 1, j + 1) + 1.41, at(i - 1, j + 1) + 1.41);
  }
  return d;
}

function occupy(free: Uint8Array, c: Circuit, r: number) {
  const R = Math.ceil(r / G.cell);
  for (let q = 0; q < c.n; q += 3) {
    const k = cellOf(c.x[q], c.z[q]); if (k < 0) continue;
    const i = k % G.nx, j = (k - i) / G.nx;
    for (let b = Math.max(0, j - R); b <= Math.min(G.nz - 1, j + R); b++) for (let a = Math.max(0, i - R); a <= Math.min(G.nx - 1, i + R); a++) {
      if ((a - i) ** 2 + (b - j) ** 2 <= R * R) free[b * G.nx + a] = 0;
    }
  }
}

/** A racetrack oval around (x, z): half length of the straight and turn radius. */
function oval(x: number, z: number, ang: number, half: number, r: number): P2[] {
  const ux = Math.cos(ang), uz = Math.sin(ang), pts: P2[] = [];
  const put = (a: number, b: number) => pts.push([x + ux * a - uz * b, z + uz * a + ux * b]);
  const ns = Math.max(1, Math.round((2 * half) / 12)), na = Math.max(6, Math.round((Math.PI * r) / 8));
  for (let i = 0; i < ns; i++) put(-half + (2 * half * i) / ns, -r);
  for (let i = 0; i < na; i++) { const t = -Math.PI / 2 + (Math.PI * i) / na; put(half + Math.cos(t) * r, Math.sin(t) * r); }
  for (let i = 0; i < ns; i++) put(half - (2 * half * i) / ns, r);
  for (let i = 0; i < na; i++) { const t = Math.PI / 2 + (Math.PI * i) / na; put(-half + Math.cos(t) * r, Math.sin(t) * r); }
  return pts;
}

/**
 * Up to `max` loops in free open water within `reach` metres of the course, preferring water close to it.
 * `margin` is the gap kept from the corridor edge.
 */
export function fitLoops(c: Clearance, y: number, taken: Circuit[], id: string, max: number, ok: (k: Circuit) => boolean, reach = 320, margin = 14): Circuit[] {
  const out: Circuit[] = [];
  if (!c.segs.length || max <= 0) return out;
  const free = openCells().slice(), near = new Uint8Array(free.length).fill(1);
  for (const s of c.segs) {
    const k = cellOf(s.ax, s.az);
    if (k >= 0) near[k] = 0;
    else { const i = Math.min(G.nx - 1, Math.max(0, Math.floor((s.ax - G.x0) / G.cell))), j = Math.min(G.nz - 1, Math.max(0, Math.floor((s.az - G.z0) / G.cell))); if (Math.hypot(cx(i) - s.ax, cz(j) - s.az) < 150) near[j * G.nx + i] = 0; }
  }
  // Distance to the course, without the border acting as a source.
  const toCourse = new Float32Array(free.length).fill(1e4);
  for (let k = 0; k < free.length; k++) if (!near[k]) toCourse[k] = 0;
  const { nx, nz } = G;
  for (let j = 1; j < nz; j++) for (let i = 1; i < nx - 1; i++) { const k = j * nx + i; toCourse[k] = Math.min(toCourse[k], toCourse[k - 1] + 1, toCourse[k - nx] + 1, toCourse[k - nx - 1] + 1.41, toCourse[k - nx + 1] + 1.41); }
  for (let j = nz - 2; j >= 0; j--) for (let i = nx - 2; i > 0; i--) { const k = j * nx + i; toCourse[k] = Math.min(toCourse[k], toCourse[k + 1] + 1, toCourse[k + nx] + 1, toCourse[k + nx + 1] + 1.41, toCourse[k + nx - 1] + 1.41); }
  const lim = reach / G.cell;
  let any = false;
  for (let k = 0; k < free.length; k++) {
    if (!free[k]) continue;
    if (toCourse[k] > lim + 20) { free[k] = 0; continue; }
    const i = k % nx, j = (k - i) / nx, x = cx(i), z = cz(j);
    if (c.has(x, y + 1, z, margin) || c.has(x + 8, y + 1, z) || c.has(x - 8, y + 1, z) || c.has(x, y + 1, z + 8) || c.has(x, y + 1, z - 8)) free[k] = 0;
    else if (toCourse[k] <= lim) any = true;
  }
  if (!any) return out;
  for (const k of taken) occupy(free, k, 18);
  // Only fill water that has no boats of its own nearby.
  const served = new Uint8Array(free.length).fill(1);
  for (const k of taken) for (let q = 0; q < k.n; q += 4) { const c0 = cellOf(k.x[q], k.z[q]); if (c0 >= 0) served[c0] = 0; }
  const gap = distance(served);
  const room = (x: number, z: number) => { const k = cellOf(x, z); return k >= 0 && free[k] === 1; };
  for (let tries = 0; tries < max + 6 && out.length < max; tries++) {
    const d = distance(free);
    let best = -1, score = 0;
    for (let k = 0; k < d.length; k++) {
      if (d[k] < 3 || toCourse[k] > lim || gap[k] * G.cell < 90) continue;
      const s = Math.min(d[k], 7) - toCourse[k] * 0.12;
      if (s > score) { score = s; best = k; }
    }
    if (best < 0) break;
    const bi = best % nx, bj = (best - bi) / nx, x = cx(bi), z = cz(bj);
    const r = Math.min(45, Math.max(14, (d[best] - 1.5) * G.cell * 0.75));
    let pick: P2[] | null = null, len = 0;
    for (let q = 0; q < 12; q++) {
      const ang = (q / 12) * Math.PI, ux = Math.cos(ang), uz = Math.sin(ang);
      const ext = (sg: number) => {
        let e = 0;
        for (; e < 160; e += 6) {
          const px = x + ux * sg * (e + 6), pz = z + uz * sg * (e + 6);
          if (!room(px - uz * r, pz + ux * r) || !room(px + uz * r, pz - ux * r) || !room(px + ux * sg * r, pz + uz * sg * r) || !room(px + (ux * sg - uz) * r * 0.7, pz + (uz * sg + ux) * r * 0.7) || !room(px + (ux * sg + uz) * r * 0.7, pz + (uz * sg - ux) * r * 0.7)) break;
        }
        return e;
      };
      const f = ext(1), b = ext(-1), l = f + b;
      if (l >= len && (l > len || !pick)) { len = l; const o = (f - b) / 2; pick = oval(x + ux * o, z + uz * o, ang, l / 2 + 1, r); }
    }
    const L: Lanes = { def: { id, name: `open-${out.length}`, ring: true, speed: 3.6, boats: 1, a: '', b: '', t: '', stops: [], kind: 'race' }, a: pick!, b: pick!, n: pick!.length, turns: new Uint8Array(pick!.length), ambient: true };
    const k = circuit(L);
    L.def.boats = Math.max(1, Math.min(3, Math.floor(k.length / 180)));
    occupy(free, k, 30);
    for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) { const q = cellOf(x + a * G.cell, z + b * G.cell); if (q >= 0) free[q] = 0; }
    if (k.length >= 140 && k.x.every((px, i) => isOpenWater(px, k.z[i])) && ok(k)) out.push(k);
  }
  return out;
}
