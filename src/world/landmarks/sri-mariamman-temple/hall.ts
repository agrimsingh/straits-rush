import { offsetRing, ringEdges, type MeshBuilder, type Vec2, type Vec3 } from '../_kit/kit';
import { bx, face, front, reveal, run, shape } from './geom';
import { ANNEX, BEDS, CANOPIES, CLERESTORY, DOMES, HALL, KIOSK, SHRINE, SITE, VAULTS, lerp2 } from './layout';
import { M } from './materials';

const EAVE = 5.2;

function arch(x: number, w: number, y0: number, y1: number, n: number): Vec2[] {
  const r: Vec2[] = [[x - w, y0], [x + w, y0]];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI, k = 1 + 0.08 * Math.cos(a * 6);
    r.push([x + Math.cos(a) * w * k, y1 + Math.sin(a) * w * k]);
  }
  return r;
}

const PAR = EAVE + 1.0; // top of the parapet that carries the cows

/** Rounded barrel vault along Z with hipped ends. */
function vault(b: MeshBuilder, x0: number, x1: number, z0: number, z1: number, y: number, rise: number, hip = 3) {
  const cx = (x0 + x1) / 2, w = (x1 - x0) / 2, len = z0 - z1;
  const nu = b.pick(12, 6, 4), nv = b.pick(14, 8, 4);
  b.grid(M.green, nu, nv, (u, v) => {
    // cluster rows at the hipped ends
    const t = v < 0.5 ? (v * 2) ** 1.6 / 2 : 1 - ((1 - v) * 2) ** 1.6 / 2, d = t * len;
    const end = Math.min(1, Math.min(d, len - d) / hip), k = Math.sqrt(1 - (1 - end) ** 2);
    const a = (u - 0.5) * Math.PI;
    return [cx + Math.sin(a) * w, y + Math.cos(a) ** 0.8 * rise * k, z0 - d];
  });
}

/** Prayer hall with cusped arcades, red eaves and green vaulted roofs. */
function mandapam(b: MeshBuilder) {
  if (b.lod === 2) b.extrude(M.wallTall, HALL, -1, PAR, { top: M.green });
  else {
    for (const e of ringEdges(HALL)) b.at(e.mid[0], 0, e.mid[1], e.rotY, () => {
      const h = e.len / 2, n = Math.floor(e.len / 3.6);
      if (e.mid[1] > -2.7 && Math.abs(e.mid[0]) < 1) { // entrance side, open behind the gate
        front(b, M.wallTall, -h, -1, -3.2, EAVE); front(b, M.wallTall, 3.2, -1, h, EAVE); front(b, M.wallTall, -3.2, 4.6, 3.2, EAVE);
        return;
      }
      const holes = n > 0 && e.len > 5 ? Array.from({ length: n }, (_, i) => arch(-h + ((i + 0.5) / n) * e.len, 1.0, 0.6, 2.9, b.pick(12, 4))) : [];
      shape(b, M.wallTall, [[-h, -1], [h, -1], [h, EAVE], [-h, EAVE]], holes);
      for (const o of holes) {
        reveal(b, M.trim, o, 0.5);
        shape(b, M.inside, o, [], -0.5);
      }
      if (b.near && holes.length) for (let i = 0; i <= n; i++) {
        const x = Math.max(-h + 0.3, Math.min(h - 0.3, -h + (i / n) * e.len));
        // red bracket under the eave
        bx(b, M.redFine, x - 0.14, EAVE - 1.1, 0, x + 0.14, EAVE, 0.25, true);
        bx(b, M.redFine, x - 0.2, EAVE - 0.4, 0, x + 0.2, EAVE, 0.6, true);
      }
      run(b, M.red, -h - 0.3, h + 0.3, [[0.8, EAVE - 0.1], [0.8, EAVE + 0.02], [0, EAVE + 0.5], [0, EAVE - 0.1]]);
      if (b.near) for (let x = -h + 0.2; x < h - 0.2; x += 0.4) front(b, M.dark, x, EAVE + 0.58, x + 0.12, EAVE + 0.8, 0.01);
    });
    b.cap(M.green, HALL, EAVE + 0.4);
    b.extrude(M.trim, HALL, EAVE, PAR, { holes: [offsetRing(HALL, -0.35)] });
  }
  // raised clerestory behind the gate under a shallow curved roof
  const { x0, x1, z0, z1, h } = CLERESTORY, y = EAVE + h;
  bx(b, M.wallTall, x0, EAVE, z1, x1, y, z0);
  if (b.lod < 2) {
    for (const s of [-1, 1]) b.at(s > 0 ? x1 : x0, 0, (z0 + z1) / 2, (s * Math.PI) / 2, () => {
      for (let x = -5.5; x <= 5.5; x += 2.75) front(b, M.shutter, x - 0.6, y - 0.9, x + 0.6, y - 0.35, 0.02);
    });
    bx(b, M.red, x0 - 0.5, y - 0.12, z1 - 0.5, x1 + 0.5, y + 0.05, z0 + 0.5, true);
  }
  vault(b, x0 - 0.55, x1 + 0.55, z0 + 0.55, z1 - 0.55, y + 0.03, 1.1, 1.4);
  for (const [a, c, f, g, r] of VAULTS) vault(b, a, c, f, g, EAVE + 0.4, r);
}

/** Onion dome over a shrine: painted scales, a lotus crown and a gilded finial. */
function vimana(b: MeshBuilder, x: number, y: number, z: number, r: number, k: number) {
  const seg = b.pick(24, 10, 6), top = y + 1.0 + r * 1.05;
  b.block(M.trim, x, y, z, r * 2.3, 0.25, r * 2.3);
  b.cylinder(M.dome, x, y + 0.25, z, r * 0.82, 0.8, b.pick(8, 8, 6), { flat: true, top: false });
  if (b.lod < 2) b.cylinder(M.accent[(k + 2) % 4], x, y + 0.85, z, r * 0.9, 0.2, 8, { flat: true, bottom: true });
  const p: Vec2[] = [[0.8, 0], [1.0, 0.2], [1.02, 0.4], [0.9, 0.62], [0.62, 0.82], [0.3, 0.95], [0.12, 1.05]];
  const prof = (b.lod === 2 ? [p[1], p[3], p[6]] : p).map(([a, c]): Vec2 => [a * r * 0.85, y + 1.0 + c * r]);
  if (b.lod === 2) { b.lathe(M.dome, prof, x, 0, z, seg); b.cylinder(M.gold, x, top - 0.1, z, 0.3, 1, 4, { rTop: 0 }); return; }
  b.lathe(M.dome, prof.slice(0, 5), x, 0, z, seg);
  b.lathe(M.accent[k % 2 ? 1 : 2], prof.slice(4), x, 0, z, seg);
  if (b.near) for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2, q = prof[4][0];
    b.ellipsoid(M.jasmine, [x + Math.cos(a) * q, prof[4][1] + 0.1, z + Math.sin(a) * q], [0.16 * r * 0.6, 0.2 * r * 0.6, 0.16 * r * 0.6], 6, 3);
  }
}

function sanctum(b: MeshBuilder, x: number, z: number, r: number, h: number, rot = 0, n = 0) {
  b.at(x, 0, z, rot, () => {
    const w = r * 1.15;
    b.block(M.plinth, 0, -1, 0, w * 2 + 0.5, 2.1, w * 2 + 0.5, { bevel: 0.08 });
    b.block(M.wallTall, 0, 1.1, 0, w * 2, h - 1.5, w * 2, { top: false });
    b.block(M.trim, 0, h - 0.4, 0, w * 2 + 0.6, 0.4, w * 2 + 0.6, { bottom: true, bevel: 0.1 });
    if (b.lod < 2) for (let k = 0; k < 4; k++) b.at(0, 0, 0, (k * Math.PI) / 2, () => {
      front(b, k ? M.shutter : M.door, -0.6, 1.3, 0.6, 3.3, w + 0.02);
      for (const s of [-1, 1]) bx(b, M.redFine, s * 0.6, 1.2, w, s * 0.85, 3.4, w + 0.15);
      bx(b, M.redFine, -1.1, 3.4, w, 1.1, 3.7, w + 0.3, true);
      if (b.near) for (const s of [-1, 1]) bx(b, M.redFine, s * (w - 0.3), 1.1, w, s * w, h - 0.4, w + 0.1);
    });
  });
  vimana(b, x, h, z, r, n);
}

function shed(b: MeshBuilder, r: Vec2[], h: number) {
  b.extrude(M.wallTall, r, -1, h, { top: false });
  b.extrude(M.red, offsetRing(r, 0.25), h, h + 0.3, { top: M.roof, bottom: b.lod < 2 });
  if (b.lod === 2) return;
  for (const e of ringEdges(r)) b.at(e.mid[0], 0, e.mid[1], e.rotY, () => {
    for (let x = -e.len / 2 + 1.8; x < e.len / 2 - 1.2; x += 3) {
      bx(b, M.redFine, x - 0.7, 1, 0, x + 0.7, 2.7, 0.05);
      front(b, M.shutter, x - 0.55, 1.15, x + 0.55, 2.55, 0.06);
    }
  });
}

/** White tensile canopy stretched between four corners over the south court. */
function canopy(b: MeshBuilder, [p, q, r, o]: Vec2[], y: number) {
  const n = b.pick(8, 4, 2);
  const f = (dy: number) => (u: number, v: number): Vec3 => {
    const s = u * 2 - 1, t = v * 2 - 1, [x, z] = lerp2(lerp2(p, q, u), lerp2(o, r, u), v);
    // peaked at the middle, sagging between the corner posts
    return [x, y + dy + 1.8 * (1 - Math.max(Math.abs(s), Math.abs(t))) ** 1.3 - 0.5 * Math.min(1 - t * t + 1 - s * s, 1), z];
  };
  const up = (q[1] - p[1]) * (o[0] - p[0]) - (q[0] - p[0]) * (o[1] - p[1]) > 0;
  b.grid(M.cloth, n, n, f(0), { flip: !up });
  b.grid(M.cloth, n, n, f(-0.08), { flip: up });
  if (b.near) for (const [x, z] of [p, q, r, o]) b.strut(M.pipe, [x, 0, z], [x, y, z], 0.06, 5);
}

export function compound(b: MeshBuilder) {
  b.cap(M.court, SITE, 0.03);
  mandapam(b);
  DOMES.forEach(([x, z, r], i) => sanctum(b, x, z, r, 5.0, 0, i));
  sanctum(b, SHRINE.x, SHRINE.z, 2.0, 4.2, SHRINE.rot, 2);
  for (const c of CANOPIES) canopy(b, ...c);
  shed(b, ANNEX, 4.2);
  shed(b, KIOSK, 3.6);
  // planter beds in the north court
  for (const [x, z] of BEDS) {
    b.block(M.trim, x, 0, z, 2.2, 0.45, 2.2, { top: M.soil, bevel: 0.04 });
  }
}
