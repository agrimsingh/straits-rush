/** The two classical entrance pavilions facing each other across Raffles Place park. */
import { Rng } from '../../../../core/rng';
import { fill, text, type Atlas, type UV } from '../../kit/atlas';
import { bevelBox } from '../../kit/bevel';
import { Build } from '../../kit/build';
import { P, type MeshBuf, type Surf, type V3 } from '../../kit/mesh';
import { drawDest, entranceSign } from '../../kit/signs';
import type { NetStation } from '../../network';
import { F, Q, lit, paper } from './finish';
import { PI, face4, lathe } from './kit';
import { bed, clump, sculpture } from './park';
import { card } from './signage';
import { LAWN_H, LAWNS, PAV, PAVS, PIER_X, PLINTH, SCULPTURE, pavZ, rpFrame } from './site';

const white: Surf = { c: 0xcac8c0, p: Q.plaster, r: 0.7 };
const trim: Surf = { c: 0xe0ded6, p: Q.plaster, r: 0.65 };
const shade: Surf = { c: 0xa6a49c, p: Q.plaster, r: 0.8 };
const roof: Surf = { c: 0x6e7072, p: P.concrete, r: 0.85 };
const step: Surf = { c: 0x2c2c2e, p: Q.pave, r: 0.6 };
const pave: Surf = { c: 0x84827e, p: Q.pave, r: 0.7 };
const kerb: Surf = { c: 0x5e5d5b, p: Q.pave, r: 0.55 };
const grass: Surf = { c: 0x66802e, p: Q.grass, r: 0.95 };
const iron: Surf = { c: 0x2c2e30, r: 0.45, m: 0.5 };
const alu: Surf = { c: 0xb8babc, r: 0.35, m: 0.6 };
const glaze: Surf = { c: 0x6a7c80, r: 0.05, e: 0.22 * 8 };

/** Ring facing +z in the XY plane. */
function ring(o: MeshBuf, f: Surf, x: number, y: number, z: number, r0: number, r1: number, d: number, seg = 16) {
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * PI * 2, b = ((i + 1) / seg) * PI * 2, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
    const p = (c: number, s: number, r: number, k: number): V3 => [x + c * r, y + s * r, z + k];
    o.quad(f, p(ca, sa, r0, d), p(ca, sa, r1, d), p(cb, sb, r1, d), p(cb, sb, r0, d));
    o.quad(f, p(ca, sa, r1, 0), p(cb, sb, r1, 0), p(cb, sb, r1, d), p(ca, sa, r1, d));
    o.quad(f, p(cb, sb, r0, 0), p(ca, sa, r0, 0), p(ca, sa, r0, d), p(cb, sb, r0, d));
  }
}
function discZ(o: MeshBuf, f: Surf, x: number, y: number, z: number, r: number, seg = 14) { o.tube(f, [x, y, z - 0.01], [x, y, z], r, seg, true); }

/** Hanging swag between two points. */
function swag(o: MeshBuf, x0: number, x1: number, y: number, z: number, sag = 0.16) {
  const pts: V3[] = [];
  for (let i = 0; i <= 6; i++) { const t = i / 6; pts.push([x0 + (x1 - x0) * t, y - Math.sin(t * PI) * sag, z + 0.05]); }
  o.pipe(trim, pts, 0.06, 5);
  for (const x of [x0, x1]) o.cbox(trim, x, y - 0.08, z + 0.05, 0.1, 0.14, 0.1, '');
}
/** Recessed panel outlined by mouldings on a +z face. */
function frameP(o: MeshBuf, x0: number, y0: number, x1: number, y1: number, z: number, w = 0.05, d = 0.06, inset = true) {
  if (inset) o.wall(shade, x0 + w, z + 0.006, x1 - w, z + 0.006, y0 + w, y1 - w);
  o.box(trim, x0, y0, z, x1, y0 + w, z + d, 'z'); o.box(trim, x0, y1 - w, z, x1, y1, z + d, 'z');
  o.box(trim, x0, y0 + w, z, x0 + w, y1 - w, z + d, 'zyY'); o.box(trim, x1 - w, y0 + w, z, x1, y1 - w, z + d, 'zyY');
}
function finial(o: MeshBuf, x: number, y: number, z: number, s = 1) {
  lathe(o, trim, x, y, z, ([[0.2, 0], [0.2, 0.1], [0.1, 0.16], [0.2, 0.3], [0.2, 0.42], [0.1, 0.55], [0.03, 0.7], [0.005, 0.8]] as [number, number][]).map(([r, h]) => [r * s, h * s]), 8);
}
/** Sloped coping from a to b. */
function cope(o: MeshBuf, ax: number, ay: number, bx: number, by: number, z0: number, z1: number, t = 0.14) {
  const A: V3 = [ax, ay, z1], B: V3 = [bx, by, z1], C: V3 = [bx, by + t, z1], D: V3 = [ax, ay + t, z1];
  o.quad(trim, A, B, C, D);
  o.quad(trim, D, C, [bx, by + t, z0], [ax, ay + t, z0]);
  o.quad(shade, [ax, ay, z0], [bx, by, z0], B, A);
  o.quad(trim, [bx, by, z0], [ax, ay, z0], [ax, ay + t, z0], [bx, by + t, z0]);
}

function billboard(A: Atlas, i: number): UV {
  return A.add('rpbb' + i, 512, 192, (g, w, h) => {
    const [a, b, t1, t2] = [['#e8642a', '#b8321e', 'Grow with', 'the city'], ['#1f4fb0', '#0e2460', 'Banking for', 'tomorrow']][i];
    const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, a); gr.addColorStop(1, b); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 9; k++) { g.fillStyle = `rgba(255,255,255,${0.08 + (k % 3) * 0.06})`; g.beginPath(); g.moveTo(300 + k * 22, h); g.lineTo(360 + k * 22, 30 + (k % 4) * 25); g.lineTo(380 + k * 22, h); g.fill(); }
    text(g, t1, 30, 70, 44, '#fff'); text(g, t2, 30, 122, 44, '#fff'); fill(g, '#fff', 30, 156, 140, 6);
  });
}
function letters(A: Atlas): UV { return A.add('rplet', 384, 64, (g, w, h) => { fill(g, '#cac8c0', 0, 0, w, h); text(g, 'Raffles Place', w / 2, h / 2, 44, '#3a3c3e', { a: 'center', w: 600 }); }); }

export function buildExterior(A: Atlas, st: NetStation, ground: number) {
  const B = new Build(rpFrame(ground), A, 0);
  B.chunk('exterior');
  const o = B.o, g = B.g, lamps: V3[] = [], rng = new Rng(77);
  const zone = B.bakes.zone(-20, -2, -40, 12, 14, 70, [0.12, 0.12, 0.11]); B.bakes.zones[zone].corners = false; B.zone = zone;
  B.bakes.enclosure = (x, y, z) => (PAVS.some((p) => { const v = (z - p.front) * p.dir; return Math.abs(x - p.x) < PAV.hw - 0.3 && v > 0.5 && v < PAV.lip + 0.1 && y < 4.6; }) ? (PAVS.some((p) => (z - p.front) * p.dir > 4 && (z - p.front) * p.dir < 15) ? 0.8 : 0.6) : 0);
  const led = A.add('rpled', 384, 40, (c, w, h) => drawDest(c, w, h, 'Welcome to Raffles Place'));

  PAVS.forEach((p, pi) => {
    const rot = p.dir > 0 ? PI : 0;
    o.push(p.x, 0, p.front, rot); g.push(p.x, 0, p.front, rot);
    pavilion(B, A, st, p.id, pi, led, rng);
    o.pop(); g.pop();
    for (const s of [-2.5, 2.5]) { B.bakes.light(zone, [p.x + s, 4.0, pavZ(p, 3)], null, 3, [1, 0.95, 0.88], 6); B.bakes.light(zone, [p.x + s * 0.6, 4.0, pavZ(p, 9)], null, 1.2, [1, 0.95, 0.88], 6); }
    lamps.push([p.x, 3.6, pavZ(p, 2.5)], [p.x, 3.6, pavZ(p, 9)]);
  });

  // Paved square between the pavilions, with granite-edged lawns either side of the path.
  const z0 = PAVS[1].front, z1 = PAVS[0].front, cx = PAVS[0].x;
  const apron = (a: number, b: number, c: number, d: number) => o.box(pave, a, -0.3, b, c, 0.08, d, 'y');
  apron(cx - 11.5, z0, cx + 11.5, z1);
  for (const p of PAVS) for (const s of [-1, 1]) {
    const a = cx + s * PAV.hw, b = cx + s * 11.5, c = pavZ(p, PAV.len + 2);
    apron(Math.min(a, b), Math.min(p.front, c), Math.max(a, b), Math.max(p.front, c));
  }
  for (const p of PAVS) { const c = pavZ(p, PAV.len), d = pavZ(p, PAV.len + 2); apron(cx - PAV.hw, Math.min(c, d), cx + PAV.hw, Math.max(c, d)); }
  LAWNS.forEach(([a, b, c, d], i) => {
    const k = 0.5, east = a > cx, near = i < 2 ? d : b, sg = i < 2 ? -1 : 1, edge = east ? a : c, out = east ? 1 : -1;
    bevelBox(o, kerb, a, -0.2, b, c, LAWN_H, b + k, 0.03); bevelBox(o, kerb, a, -0.2, d - k, c, LAWN_H, d, 0.03);
    o.box(kerb, a, -0.2, b + k, a + k, LAWN_H, d - k, 'yzZ'); o.box(kerb, c - k, -0.2, b + k, c, LAWN_H, d - k, 'yzZ');
    // Gently crowned turf.
    const gy = (u: number, v: number) => LAWN_H - 0.08 + 0.1 * Math.sin(u * PI) * Math.sin(v * PI) + 0.025 * Math.sin(u * 9 + i) * Math.sin(v * 13 + i * 2);
    o.grid(grass, 10, 16, (u, v) => [a + k + u * (c - a - 2 * k), gy(u, v), b + k + v * (d - b - 2 * k)], [c - a, d - b], true);
    lampPost(o, edge + out * 0.8, LAWN_H - 0.1, near + sg * 1.0);
    // planting on the side the photographs show it: east of both exits
    if (east) {
      const za = near + sg * 0.8, zb = near + sg * 9.5;
      bed(o, rng, edge + 1.4, Math.min(za, zb), edge + 7.6, Math.max(za, zb), LAWN_H - 0.08, 1.35, 7);
      for (let j = 0; j < 5; j++) clump(o, rng, edge + 2.7 + (j % 2) * 2.2 + (j === 4 ? 0.6 : 0), LAWN_H - 0.1, near + sg * (2.0 + j * 1.6), 4, [0.75, 1.0, 0.9, 1.05, 0.65][j]);
    }
  });
  sculpture(o, SCULPTURE[0], LAWN_H - 0.02, SCULPTURE[1], -1.75);
  return { B, lamps };
}

function lampPost(o: MeshBuf, x: number, y: number, z: number) {
  lathe(o, iron, x, y, z, [[0.16, 0], [0.16, 0.3], [0.1, 0.5], [0.07, 1.2], [0.05, 3.4], [0.09, 3.5], [0.005, 3.52]], 8);
  lathe(o, { c: 0x8a8478, r: 0.15, e: 0.15 }, x, y + 3.5, z, [[0.1, 0], [0.2, 0.45]], 6);
  lathe(o, iron, x, y + 3.95, z, [[0.25, 0], [0.05, 0.22], [0.005, 0.35]], 6);
}

/** Authored with the facade on z=0 facing +z and the body running toward -z. */
function pavilion(B: Build, A: Atlas, st: NetStation, id: string, pi: number, led: UV, rng: Rng) {
  const o = B.o, g = B.g, { hw, len, porch, eave, lip, shaft, mouth } = PAV, F0 = PLINTH, OPEN = 3.35, SOFF = 4.5;
  // plinth and steps
  o.floor(step, -hw, -mouth, hw, -1.05, F0);
  o.box(step, -shaft, -0.3, -mouth, shaft, F0 - 0.01, -mouth + 0.05, 'yZ');
  for (let i = 0; i < 3; i++) o.box(step, -hw, -0.3, -1.05, hw, (F0 * (i + 1)) / 3, -i * 0.35, 'yz');
  for (const s of [-1, 1]) {
    o.box(step, s * shaft, -0.3, -lip, s * hw, F0, -mouth, 'yz');
    o.box(white, s * shaft, -0.3, -len, s * hw, F0, -lip, 'yY');
  }
  // piers
  const pier = (x: number, z: number, w: number) => {
    const h = w / 2;
    o.cbox(white, x, -0.3, z, w + 0.12, 1.4, w + 0.12); o.cbox(trim, x, 1.1, z, w + 0.16, 0.08, w + 0.16, '');
    o.cbox(white, x, 1.18, z, w, eave - 1.18, w, 'yY');
    o.cbox(trim, x, eave - 0.35, z, w + 0.1, 0.12, w + 0.1, ''); o.cbox(trim, x, eave - 0.15, z, w + 0.2, 0.15, w + 0.2, '');
    for (let k = 0; k < 4; k++) o.at(x, 0, z, (k * PI) / 2, () => {
      if (k === 2) return;
      frameP(o, -h + 0.12, 1.5, h - 0.12, 3.9, h);
      ring(o, trim, 0, 4.3, h, 0.17, 0.26, 0.06, 14); discZ(o, iron, 0, 4.3, h + 0.05, 0.08, 8);
    });
  };
  for (const x of PIER_X) pier(x, -0.42, 0.8);
  for (const s of [-1, 1]) pier(s * 5.3, -porch - 0.4, 0.8);
  for (const x of [-2.05, 2.05]) o.panel(paper, x, 2.0, 0.0, 0.42, 0.14, 0, card(A, 'caution'));

  // glazed transoms
  const transom = (a: number, b: number) => {
    g.wall(glaze, a, -0.4, b, -0.4, OPEN, eave);
    o.box(alu, a, OPEN - 0.08, -0.46, b, OPEN, -0.34); o.box(alu, a, eave - 0.08, -0.46, b, eave, -0.34);
    const n = Math.round((b - a) / 1.1); for (let i = 1; i < n; i++) o.cbox(alu, a + ((b - a) * i) / n, OPEN, -0.4, 0.03, eave - OPEN, 0.05, 'yY');
  };
  transom(-4.9, -2.45); transom(-1.65, 1.65); transom(2.45, 4.9);
  for (const s of [-1, 1]) o.at(s * 5.3, 0, -0.4 - 0.4, (s * PI) / 2, () => {
    const a = s > 0 ? 0 : -(porch - 0.8), b = s > 0 ? porch - 0.8 : 0;
    o.box(alu, a, OPEN - 0.08, 0.34, b, OPEN, 0.46); o.box(alu, a, eave - 0.08, 0.34, b, eave, 0.46);
  });
  for (const s of [-1, 1]) g.wall(glaze, s * 5.7, -0.8, s * 5.7, -porch, OPEN, eave);

  // side and rear walls
  const T = eave + 0.9;
  for (const s of [-1, 1]) {
    o.box(white, s * (hw - 0.6), -0.3, -len, s * (hw - 0.1), eave, -porch - 0.8, 'yY');
    o.at(s * (hw - 0.1), 0, 0, (s * PI) / 2, () => {
      // local x runs along the wall
      const X = (v: number) => s * v, seg = (a: number, b: number): [number, number] => [Math.min(X(a), X(b)), Math.max(X(a), X(b))];
      const [a, b] = seg(porch + 0.8, len);
      o.box(trim, a, 1.1, 0, b, 1.22, 0.08, 'z'); o.box(white, a, -0.3, 0, b, 1.1, 0.05, 'yz');
      for (const v of [11.5, 17, len - 0.3]) { o.cbox(trim, X(v), 1.2, 0.05, 0.5, eave - 1.2, 0.1, 'yYz'); frameP(o, X(v) - 0.15, 1.6, X(v) + 0.15, 4.3, 0.1); }
      for (const y of [2.2, 3.2, 4.1]) o.box(shade, a, y, 0, b, y + 0.03, 0.012, 'z');
      const c = X(8.3);
      o.box(alu, c - 2.7, 1.7, 0, c + 2.7, 3.9, 0.1, 'z'); o.panel({ ...paper, e: 0.12 }, c, 2.8, 0.11, 5.2, 1.95, 0, billboard(A, pi));
      o.panel(paper, X(14.2), 3.4, 0.02, 3.0, 0.5, 0, letters(A));
      for (let k = 0; k < 3; k++) { const v = X(18.2 + k * 1.1); o.box(iron, v - 0.4, 1.8, 0, v + 0.4, 3.8, 0.03, 'z'); for (let j = 0; j < 10; j++) o.box(shade, v - 0.38, 1.85 + j * 0.2, 0.03, v + 0.38, 1.93 + j * 0.2, 0.08, 'z'); }
    });
  }
  o.box(white, -hw + 0.6, -0.3, -len, hw - 0.6, eave, -lip, 'yY');
  o.at(0, 0, -len, PI, () => {
    o.box(trim, -hw, 1.1, 0, hw, 1.22, 0.08, 'z'); o.box(white, -hw, -0.3, 0, hw, 1.1, 0.05, 'yz');
    for (const x of [-5.3, -2.05, 2.05, 5.3]) { o.cbox(trim, x, 1.2, 0.06, 0.7, eave - 1.2, 0.12, 'yYz'); ring(o, trim, x, 4.3, 0.12, 0.15, 0.23, 0.05, 12); }
    for (const [a, b] of [[-4.8, -2.6], [-1.5, 1.5], [2.6, 4.8]]) { o.box(iron, a, 1.8, 0, b, 4.0, 0.03, 'z'); for (let j = 0; j < 11; j++) o.box(shade, a, 1.85 + j * 0.2, 0.03, b, 1.93 + j * 0.2, 0.09, 'z'); frameP(o, a - 0.12, 1.68, b + 0.12, 4.12, 0, 0.1, 0.1, false); }
    o.box(white, -hw, eave, -0.4, hw, T + 0.3, 0.1);
  });

  // entablature and roof
  o.box(white, -hw - 0.05, eave, -len - 0.05, hw + 0.05, T, 0.05, 'yY');
  o.box(trim, -hw - 0.15, eave, -len - 0.15, hw + 0.15, eave + 0.14, 0.15, 'y');
  bevelBox(o, trim, -hw - 0.22, T, -len - 0.22, hw + 0.22, T + 0.18, 0.22, 0.04, '');
  o.box(trim, -hw - 0.13, T - 0.12, -len - 0.13, hw + 0.13, T, 0.13, 'Y');
  o.box(white, -hw, T + 0.18, -len, hw, T + 0.55, -0.3, 'y');
  o.floor(roof, -hw + 0.3, -len + 0.3, hw - 0.3, -0.6, T + 0.56);
  for (const v of [9, 15]) { o.cbox(alu, 0, T + 0.56, -v, 3, 0.9, 2.2); o.cbox(iron, 0, T + 1.46, -v, 2.4, 0.05, 1.6); }
  for (let x = -5; x <= 5; x += 2.5) o.cbox(trim, x, eave + 0.4, 0.08, 0.22, 0.22, 0.08, '');

  // gable: sloping wings and a stepped attic over the inner piers, under a steep pediment
  const G0 = T + 0.18, gz = -0.1, gb = -0.5, PX = 2.35, TOP = 2.3, PEAK = 3.45;
  const half: [number, number][] = [[hw, 0.45], [5.2, 0.45], [PX + 0.2, 1.8], [PX + 0.2, TOP], [PX - 0.2, TOP], [1.3, TOP + 0.42], [0.6, TOP + 0.8], [0, PEAK]];
  const outline: [number, number][] = [[-hw, G0], ...half.map(([x, y]): [number, number] => [-x, G0 + y]), ...half.slice(0, -1).reverse().map(([x, y]): [number, number] => [x, G0 + y]), [hw, G0]];
  for (let i = 0; i < outline.length - 1; i++) {
    const [ax, ay] = outline[i], [bx, by] = outline[i + 1];
    if (bx - ax < 0.01) { face4(o, white, [ax, ay, gb], [ax, ay, gz], [ax, by, gz], [ax, by, gb], [ax < 0 ? -1 : 1, 0, 0]); continue; }
    o.quad(white, [ax, G0, gz], [bx, G0, gz], [bx, by, gz], [ax, ay, gz]);
    o.quad(white, [bx, G0, gb], [ax, G0, gb], [ax, ay, gb], [bx, by, gb]);
    cope(o, ax, ay, bx, by, gb - 0.08, gz + 0.1);
    cope(o, ax, ay - 0.1, bx, by - 0.1, gz, gz + 0.05, 0.1);
  }
  const ledge = (w: number, y: number, d = 0.1) => bevelBox(o, trim, -w, G0 + y, gz, w, G0 + y + 0.1, gz + d, 0.02, 'z');
  ledge(5.3, 0.15); ledge(4.0, 0.95); ledge(PX - 0.1, 1.85, 0.14);
  for (const s of [-1, 1]) {
    const x = s * PX;
    bevelBox(o, trim, x - 0.2, T, gz - 0.07, x + 0.2, G0 + TOP + 0.25, gz + 0.23, 0.03);
    for (const y of [G0 + 0.18, G0 + 0.98, G0 + 1.87, G0 + TOP + 0.17]) bevelBox(o, trim, x - 0.27, y, gz - 0.13, x + 0.27, y + 0.14, gz + 0.29, 0.03, '');
    finial(o, x, G0 + TOP + 0.29, gz, 0.8);
    o.cbox(trim, s * 5.45, T, gz, 0.45, 0.9, 0.5); finial(o, s * 5.45, T + 0.9, gz, 0.8);
    o.cbox(trim, s * 4.15, G0, gz + 0.05, 0.25, 1.15, 0.15); finial(o, s * 4.15, G0 + 1.15, gz, 0.55);
    swag(o, s > 0 ? 2.7 : -3.25, s > 0 ? 3.25 : -2.7, G0 + 0.78, gz, 0.13);
    swag(o, s > 0 ? 3.4 : -3.95, s > 0 ? 3.95 : -3.4, G0 + 0.78, gz, 0.13);
  }
  // five bays of the central attic
  const bw = 0.8;
  for (let i = 0; i <= 5; i++) { const x = (i - 2.5) * bw; o.cbox(trim, x, G0 + 0.2, gz + 0.08, 0.13, 1.9, 0.16); finial(o, x, G0 + 2.1, gz + 0.05, 0.4); }
  for (let i = 0; i < 5; i++) {
    const x = (i - 2) * bw;
    swag(o, x - 0.26, x + 0.26, G0 + 0.78, gz, 0.14);
    if (i % 4 === 0) frameP(o, x - 0.21, G0 + 1.22, x + 0.21, G0 + 1.68, gz, 0.06, 0.06);
    else { ring(o, trim, x, G0 + 1.45, gz, 0.14, 0.22, 0.08, 14); discZ(o, shade, x, G0 + 1.45, gz + 0.02, 0.15); o.box(trim, x - 0.02, G0 + 1.33, gz, x + 0.02, G0 + 1.58, gz + 0.05); o.box(trim, x - 0.14, G0 + 1.44, gz, x + 0.14, G0 + 1.47, gz + 0.05); }
  }
  for (let i = 0; i < 21; i++) lathe(o, trim, -2.0 + i * 0.2, T + 0.3 - 0.75, 0.1, [[0.05, 0], [0.07, 0.15], [0.035, 0.35], [0.05, 0.45]], 5);
  for (const s of [-1, 1]) o.cbox(trim, s * 0.4, G0 + 1.95, gz + 0.06, 0.14, 1.1, 0.14);
  swag(o, -0.3, 0.3, G0 + 2.5, gz, 0.15);
  o.cbox(trim, 0, G0 + 2.6, gz + 0.06, 0.13, PEAK - 2.6, 0.14);
  o.cbox(trim, 0, G0 + PEAK - 0.08, -0.3, 0.45, 0.4, 0.5, '');
  finial(o, 0, G0 + PEAK + 0.26, -0.3, 1.5);

  // interior of the porch
  const dim: Surf = { ...F.enamel, c: 0x8a857a }, deep: Surf = { ...F.enamel, c: 0x55524e }, dado: Surf = { ...F.red, c: 0x4a3028 };
  o.floor({ c: 0x9a9892, p: Q.plaster, r: 0.6 }, -hw + 0.1, -lip, hw - 0.1, -0.5, eave - 0.01, true);
  o.box({ ...white, c: 0x8e8c86 }, -hw + 0.6, SOFF, -lip, hw - 0.6, eave, -porch, 'Y');
  for (const v of [2.5, 6, 9.5, 12.5]) for (const x of v < 6.6 ? [-3, 0, 3] : [-1.5, 1.5]) o.disc({ c: 0xfff0dc, p: P.glow, e: 3 }, x, (v < porch ? eave : SOFF) - 0.03, -v, 0.14, 10, true);
  for (const s of [-1, 1]) {
    face4(o, dim, [s * (hw - 0.62), F0, -porch - 0.8], [s * (hw - 0.62), F0, -lip], [s * (hw - 0.62), SOFF, -lip], [s * (hw - 0.62), SOFF, -porch - 0.8], [-s, 0, 0]);
    o.box(dim, s * (shaft + 0.03), F0, -lip, s * (hw - 0.6), SOFF, -6.6, 'yY');
    // Kept clear of the flank cladding inside the shaft.
    o.box(dado, s * (shaft + 0.012), F0, -lip, s * (hw - 0.6), F0 + 0.8, -6.58, 'y');
    o.box(F.dark, s * (shaft + 0.03), -0.2, -lip, s * (shaft + 0.08), F0, -mouth, 'yY');
  }
  o.wall(deep, -hw + 0.6, -lip + 0.02, hw - 0.6, -lip + 0.02, F0, SOFF);
  o.box(F.dark, -shaft, -0.2, -lip - 0.1, shaft, F0, -lip + 0.04, 'yY');
  o.box(F.black, -2.2, 2.9, -lip, 2.2, 3.4, -lip + 0.08); o.panel(lit(1.3), 0, 3.15, -lip + 0.09, 4.2, 0.44, 0, led);
  const sign = entranceSign(A, st, id);
  o.box(F.black, -1.62, 3.75, -porch - 0.06, 1.62, 4.25, -porch + 0.02); o.panel(lit(), 0, 4.0, -porch + 0.03, 3.2, 0.45, 0, sign);
  o.box(F.black, -1.5, 2.2, -lip, 1.5, 2.66, -lip + 0.06); o.panel(lit(), 0, 2.43, -lip + 0.07, 2.9, 0.41, 0, sign);
  o.panel(lit(0.3), -4.25, 2.3, -6.58, 1.2, 0.96, 0, card(A, 'local'));
  o.panel(lit(0.3), 4.25, 2.3, -6.58, 1.4, 0.7, 0, card(A, 'exits'));

  // planting beside the porch, on the east side of both pavilions
  const side = pi ? 1 : -1;
  const [b0, b1] = [side * (hw + 1.0), side * (hw + 4.6)].sort((p, q) => p - q);
  o.box(kerb, b0 - 0.2, 0, -9.2, b1 + 0.2, 0.35, -4.8, 'y');
  bed(o, rng, b0, -9, b1, -5, 0.33, 0.9, 4);
  for (let i = 0; i < 2; i++) clump(o, rng, side * (hw + 2.4 + (i % 2)), 0.3, -6 - i * 2, 3, 0.9);
}
