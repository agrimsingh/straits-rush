/** Geometry for repeated moving parts. */
import { MeshBuf, P, setLight, type MeshArrays, type Surf } from './mesh';
import { M } from './build';

export function flatLight(m: MeshArrays, v: number) {
  for (let i = 0; i < m.pos.length / 3; i++) { const k = v * (0.85 + 0.15 * m.nrm[i * 3 + 1]); setLight(m, i, k, k * 0.98, k * 0.95, 1); }
  return m;
}

/** One escalator step centred in x, tread along z 0..0.4, riser on the -z side. */
export function stepGeo(): MeshArrays {
  const b = new MeshBuf(), w = 0.5;
  b.quad(M.tread, [-w, 0, 0.4], [w, 0, 0.4], [w, 0, 0], [-w, 0, 0], [0, 0, 1, 0.4]);
  b.floor({ c: 0xd8b020, r: 0.5 }, -w, 0, w, 0.035, 0.004);
  for (const s of [-1, 1]) b.floor({ c: 0xd8b020, r: 0.5 }, s * 0.475 - 0.015, 0, s * 0.475 + 0.015, 0.4, 0.005);
  b.quad({ c: 0x3b3e41, p: P.tread, r: 0.5, m: 0.7 }, [w, -0.26, 0], [-w, -0.26, 0], [-w, 0, 0], [w, 0, 0], [0, 0, 1, 0.3]);
  return flatLight(b.build(), 1.2);
}

/** Half of a platform screen door spanning z 0..1, origin at the outer jamb. */
export function psdLeaf() {
  const o = new MeshBuf(), g = new MeshBuf(), H = 2.25, fr = { c: 0x1d2127, r: 0.35, m: 0.4 };
  o.box(fr, -0.025, 0.02, 0, 0.025, H, 0.07); o.box(fr, -0.025, 0.02, 0.93, 0.025, H, 1); o.box(fr, -0.025, 0.02, 0, 0.025, 0.16, 1); o.box(fr, -0.025, H - 0.08, 0, 0.025, H, 1);
  o.box({ c: 0xc8ccd0, r: 0.5 }, -0.012, 1.13, 0.07, 0.012, 1.17, 0.93);
  o.box({ c: 0x23395f, r: 0.5 }, -0.012, 1.2, 0.07, 0.012, 1.32, 0.93);
  g.wall(M.glass, 0, 0.05, 0, 0.95, 0.14, H - 0.06);
  return { o: flatLight(o.build(), 1.2), g: flatLight(g.build(), 1) };
}

/** Opaque wedge of dark red acrylic extending along +x from its hinge, with a small sticker on each face. */
export function gateFlap(): MeshArrays {
  const b = new MeshBuf(), N = 10, T = 0.014;
  const body: Surf = { c: 0x8e1c22, r: 0.32 }, edge: Surf = { c: 0x6a1418, r: 0.35 };
  // Fan opening upward and outward from a pivot low in the cabinet.
  const hub: [number, number] = [0.06, 0.52], R = 0.435;
  const rim = (i: number): [number, number] => { const a = 0.42 + (i / N) * 1.2; return [hub[0] + Math.cos(a) * R, hub[1] + Math.sin(a) * R]; };
  const prof: [number, number][] = [[0, 0.56], [0.1, 0.5]];
  for (let i = 0; i <= N; i++) prof.push(rim(i));
  prof.push([0, 0.94]);
  b.extrude(edge, prof, -T, T, { closed: true });
  for (const s of [-1, 1]) {
    const z = s * T, rot = s > 0 ? 0 : Math.PI;
    const c = b.vert(body, 0.14, 0.72, z, 0, 0, s, 0.14, 0.72);
    prof.forEach(([x, y]) => b.vert({ ...body, ao: x < 0.02 ? 0.7 : 1 }, x, y, z, 0, 0, s, x, y));
    for (let i = 0; i < prof.length; i++) { const p = c + 1 + i, q = c + 1 + ((i + 1) % prof.length); if (s > 0) b.tri(c, p, q); else b.tri(c, q, p); }
    const at = (f: Surf, x: number, y: number, w: number, h: number, k: number) => b.panel(f, x, y, z + s * 0.002 * k, w, h, rot);
    at({ c: 0xd8d4cc, r: 0.5 }, 0.2, 0.74, 0.075, 0.1, 1);
    at({ c: 0xb02a24, r: 0.5 }, 0.2, 0.775, 0.065, 0.02, 2);
    for (const y of [0.75, 0.73, 0.71]) at({ c: 0x55585c, r: 0.5 }, 0.2, y, 0.05, 0.008, 2);
  }
  return flatLight(b.build(), 1.25);
}

export function leafGlass(): MeshArrays {
  const g = new MeshBuf(); g.wall({ c: 0x1c2a30, r: 0.05, e: 0.2 * 8 }, 0, -0.36, 0, 0.36, 0.7, 1.95);
  return flatLight(g.build(), 1);
}

export function mirrorZ(m: MeshArrays): MeshArrays {
  const pos = m.pos.slice(), nrm = m.nrm.slice(), idx = m.idx.slice();
  for (let i = 2; i < pos.length; i += 3) { pos[i] = -pos[i]; nrm[i] = -nrm[i]; }
  for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
  return { ...m, pos, nrm, idx };
}
