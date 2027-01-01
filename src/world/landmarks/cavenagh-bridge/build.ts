import * as THREE from 'three';
import { defineBuild, extendUber, SignAtlas, surface, type Glow, type MeshBuilder, type Surf, type Vec2 } from '../_kit/kit';
import { bar, bx, chamfer, disc, face, hexa, iSection, mix, plate, place, range, rect, ring, rod, skin, type P2, type P3 } from '../_river-bridges/shape';
import { ANCHOR, BAY, BAYS, BEAM0, BEAM1, BED, deckY, EDGE, END, GIRDER, GX, HALF, RX, SADDLE, STAYS, TOP, TX } from './layout';

const BLUE = 0x1f58ff;
const wash = (intensity: number): Glow => ({ mode: 'flood', color: BLUE, intensity, base: 0, reach: 100, floor: 1 });
// The flat wash above gives 1.1 + 1 times intensity times albedo.
const S = {
  iron: surface({ color: 0xbfb7aa, roughness: 0.55, metalness: 0.0, grime: 0.3, variation: 0.25, glow: wash(0.75) }),
  stay: surface({ color: 0xb9b0a3, roughness: 0.55, metalness: 0.0, grime: 0.3, variation: 0.25, glow: wash(0.5) }),
  rail: surface({ color: 0xaeb0ae, roughness: 0.45, grime: 0.12, variation: 0.1, glow: wash(1.8) }),
  edge: surface({ color: 0x4a4d50, roughness: 0.6, metalness: 0.2, grime: 0.3, variation: 0.25, glow: wash(1.6) }),
  under: surface({ color: 0x3c3d3e, roughness: 0.7, metalness: 0.2, grime: 0.3, variation: 0.3, wet: 0, glow: wash(0.8) }),
  deck: surface({ color: 0x847d74, pattern: 'concrete', roughness: 0.9, variation: 0.8, grime: 0.2, glow: { mode: 'flood', color: 0x9fb4ff, intensity: 0.12, reach: 100, floor: 1 } }),
  walk: surface({ color: 0x7d746a, pattern: 'planks', cell: [2, 0.16], roughness: 0.75, glow: wash(0.3) }),
  granite: surface({ color: 0x9a8c7e, pattern: 'stone', cell: [0.62, 0.52], roughness: 0.85, variation: 0.4, grime: 0.5, relief: 0.6, glow: { mode: 'flood', color: 0x4870ff, intensity: 0.45, base: 0, reach: 6, floor: 0.25 } }),
  quay: surface({ color: 0x8a857c, pattern: 'stone', cell: [1.1, 0.48], roughness: 0.85, variation: 0.6, grime: 0.6 }),
  paving: surface({ color: 0x9d9184, pattern: 'stone', cell: [0.9, 0.6], roughness: 0.75, variation: 0.6, relief: 0.3 }),
  dark: surface({ color: 0x1c1b1a, roughness: 0.9 }),
  frame: surface({ color: 0x22262c, roughness: 0.5 }),
  lamp: surface({ color: 0x8a7d70, roughness: 0.25, metalness: 0.2, glow: { mode: 'emit', color: 0xffc27a, intensity: 2.6 } }),
  bronze: surface({ color: 0x4f6a62, roughness: 0.5, metalness: 0.6 }),
  board: surface({ color: 0xd6d4cc, roughness: 0.6, glow: { mode: 'flood', color: 0xffe8d0, intensity: 0.2, reach: 100, floor: 0.6 } }),
  red: surface({ color: 0xa8282a, roughness: 0.5 }),
};

// Alpha-tested piercings for the distant railing: two circles and a saltire per cell.
const lace = extendUber({
  id: 'cavenagh-lace', pass: 'double',
  code: `
  vec2 q = vec2(fract(vLmUv.x / ${((BAY - 0.1) / 2).toFixed(4)}) - 0.5, vLmUv.y - 0.5);
  float d = length(q);
  float w = max(fwidth(vLmUv.y), 0.004);
  float m = min(min(abs(d - 0.45), abs(d - 0.22)), abs(abs(q.x) - abs(q.y)) * 0.7071 + step(0.47, abs(q.x)) + step(0.47, abs(q.y)));
  float cov = 1.0 - smoothstep(0.03, 0.03 + w, m);
  cov = mix(cov, 0.3, smoothstep(0.08, 0.3, w));
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (cov < mix(0.5, n, smoothstep(0.05, 0.15, w))) discard;`,
});
const laceSurf = surface({ ...S.rail.spec, uber: lace });

const prof = (zs: number[], x: number, dy: number): P3[] => zs.map((z) => [x, deckY(z) + dy, z]);

function deck(b: MeshBuilder, lod: number) {
  const zs = range(-HALF + 0.6, HALF - 0.6, b.pick(30, 14, 6));
  const far = lod === 2;
  const edge = (z: number) => Math.min(1, (HALF - Math.abs(z)) / 3);
  // Slab
  b.shade({ ao: (x) => 0.62 + 0.38 * Math.min(1, (GX - Math.abs(x)) / 1.2) }, () =>
    skin(b, S.deck, zs.map((z) => (lod === 0 ? [-1, -0.7, 0, 0.7, 1] : [-1, 1]).map((k): P3 => [k * GX, deckY(z) + 0.02, z])), { uv: (i, j) => [zs[i], j * (lod === 0 ? GX / 2 : 2 * GX)] }));
  for (const s of [-1, 1]) {
    const X = (x: number) => s * x;
    // Side walk and fascia
    skin(b, far ? S.edge : S.walk, zs.map((z) => [GX, RX + 0.1].map((x): P3 => [X(x), deckY(z), z])), { flip: s < 0 });
    b.shade({ glow: 0.25 }, () => skin(b, S.edge, zs.map((z) => [0.02, -0.45].map((y): P3 => [X(RX + 0.12), deckY(z) + y, z])), { flip: s < 0 }));
    // Main plate girder
    const gh = (z: number) => (lod === 2 ? GIRDER : GIRDER * (0.35 + 0.65 * edge(z + Math.sign(z) * 1.2)));
    const g = zs.map((z): P3[] => {
      const y = deckY(z), h = gh(z);
      const p: Vec2[] = lod === 0 ? iSection(0.34, 1, 0.05, 0.06).map(([a, c]): P2 => [a, c > 0 ? c - 0.5 + h : c + 0.5]) :
        rect(0.26, 1, 0, 0.5).map(([a, c]): P2 => [a, c * h]);
      return p.map(([a, c]): P3 => [X(GX) + a, y - 0.04 + c, z]);
    });
    b.shade({ glow: 0.55 }, () => skin(b, S.iron, g, { closed: true, hard: true }));
    if (!far) {
      b.sweep(S.rail, prof(zs, X(RX), 1.12), lod === 0 ? [[-0.05, -0.03], [0.05, -0.03], [0.04, 0.03], [-0.04, 0.03]] : [[-0.06, -0.04], [0.06, -0.04], [0, 0.05]]);
      if (lod === 0) b.sweep(S.rail, prof(zs, X(RX), 0.1), rect(0.07, 0.06));
      else skin(b, laceSurf, zs.slice(1, -1).map((z) => [[X(RX), deckY(z) + 0.14, z], [X(RX), deckY(z) + 1.08, z]] as P3[]), { uv: (i, j) => [zs[i + 1], j] });
    }
  }
  // Soffit and the deeper cross girders
  b.shade({ ao: 0.45 }, () => skin(b, S.under, zs.map((z) => [[-RX - 0.1, deckY(z) - (far ? 0.45 : 0.2), z], [RX + 0.1, deckY(z) - (far ? 0.45 : 0.2), z]] as P3[]), { flip: true }));
  if (!far) b.shade({ ao: 0.6, glow: 0.35 }, () => {
    for (const x of [-1.6, 1.6]) skin(b, S.under, zs.map((z) => rect(0.3, 0.5, x, deckY(z) - 0.45).map(([a, c]): P3 => [a, c, z])), { closed: true, hard: true });
  });
  if (far) {
    for (const s of [-1, 1]) skin(b, surface({ ...S.rail.spec, color: 0x9a9a98, glow: wash(2.4) }), zs.map((z) => [[s * RX, deckY(z), z], [s * RX, deckY(z) + 1, z]] as P3[]), { flip: s < 0 });
    return;
  }
  for (let i = 1; i < BAYS; i++) {
    const z = -HALF + i * BAY, y = deckY(z);
    b.shade({ ao: 0.7, glow: (x) => 0.3 + Math.max(0, Math.abs(x) - 3.6) * 1.2 }, () => {
      if (lod === 0) {
        b.sweep(S.under, [[-EDGE + 0.1, y - 0.6, z], [EDGE - 0.1, y - 0.6, z]], iSection(0.2, 0.75, 0.04, 0.05));
        for (const s of [-1, 1]) hexa(b, S.edge, [[s * 3.9, y - 1.02, z - 0.06], [s * (EDGE - 0.05), y - 0.62, z - 0.06], [s * (EDGE - 0.05), y - 0.62, z + 0.06], [s * 3.9, y - 1.02, z + 0.06],
          [s * 3.9, y - 0.4, z - 0.06], [s * (EDGE - 0.05), y - 0.4, z - 0.06], [s * (EDGE - 0.05), y - 0.4, z + 0.06], [s * 3.9, y - 0.4, z + 0.06]], 't');
      } else bx(b, S.under, -EDGE + 0.1, y - 0.95, z - 0.08, EDGE - 0.1, y - 0.25, z + 0.08, 't');
    });
    if (lod === 0) for (const s of [-1, 1]) for (const k of [0, 1]) {
      const zz = z + k * BAY / 2, yy = deckY(zz);
      if (Math.abs(zz) > HALF - 3) continue;
      for (const f of [-1, 1]) bx(b, S.iron, s * GX + f * 0.025, yy, zz - 0.03, s * GX + f * 0.16, yy + GIRDER - 0.08, zz + 0.03, 'bt');
    }
  }
}


function railing(b: MeshBuilder) {
  const N: P3 = [1, 0, 0];
  for (const s of [-1, 1]) {
    const x = s * RX;
    for (let i = 1; i < BAYS; i++) {
      const z0 = -HALF + i * BAY;
      bx(b, S.rail, x - 0.05, deckY(z0) - 0.05, z0 - 0.05, x + 0.05, deckY(z0) + 1.17, z0 + 0.05, 'b');
      if (i >= BAYS - 1) continue;
      for (const k of [1, 3]) {
        const z = z0 + (k * BAY) / 4, c: P3 = [x, deckY(z) + 0.61, z];
        const o = c, u: P3 = [0, 0, 1], v: P3 = [0, 1, 0];
        ring(b, S.rail, o, u, v, 0.44, 0.04, 0.04, 14, true);
        ring(b, S.rail, o, u, v, 0.21, 0.035, 0.035, 12, false);
        const plaque = k === 1 && i % 8 === 3;
        if (plaque) disc(b, S.iron, o, 0.22, 0.04, 'x', 12);
        else for (const d of [-1, 1]) bar(b, S.rail, [x, c[1] - 0.31, z - 0.31 * d], [x, c[1] + 0.31, z + 0.31 * d], 0.035, 0.03, N);
        // corner ties
        bar(b, S.rail, [x, c[1] - 0.5, z], [x, c[1] - 0.45, z], 0.04, 0.03, N, 'flat');
      }
      bar(b, S.rail, [x, deckY(z0 + BAY / 2) + 0.1, z0 + BAY / 2], [x, deckY(z0 + BAY / 2) + 1.1, z0 + BAY / 2], 0.04, 0.04, N, 'flat');
    }
  }
}

/** One eye-bar chain with pinned joints; `bars` is the number of parallel plates. */
function chain(b: MeshBuilder, s: Surf, pts: P3[], links: number[], width: number, depth: number, lod: number) {
  const N: P3 = [1, 0, 0];
  if (lod > 0) {
    for (let i = 1; i < pts.length; i++) {
      if (lod === 2) bar(b, s, pts[i - 1], pts[i], depth * 1.5, width, N, 'flat');
      else bar(b, s, pts[i - 1], pts[i], depth * 1.15, width * 0.8, N);
    }
    return;
  }
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], c = pts[i];
    links.forEach((o) => {
      const sh = i % 2 ? 0.022 : -0.022;
      bar(b, s, [a[0] + o + sh, a[1], a[2]], [c[0] + o + sh, c[1], c[2]], depth, links.length > 2 ? 0.035 : 0.045, N);
    });
    if (i < pts.length - 1) { disc(b, s, c, depth * 0.55, width + 0.12, 'x', 8); disc(b, s, c, depth * 0.28, width + 0.22, 'x', 6); }
  }
}
const seg = (a: P3, c: P3, n: number) => range(0, 1, n).map((t) => mix(a, c, t));

function chains(b: MeshBuilder, lod: number) {
  for (const s of [-1, 1]) {
    const x = s * TX;
    const cat = (z: number): P3 => [x, 2.1 + (SADDLE + 0.35 - 2.1) * (z / HALF) ** 2, z];
    const n = b.pick(20, 10, 6);
    const catenary = range(-HALF, HALF, n).map(cat);
    b.shade({ glow: (_x, y) => 1.2 - y * 0.07 }, () => chain(b, S.stay, catenary, [-0.12, 0.12], 0.26, 0.15, lod));
    for (const e of [-1, 1]) {
      const top: P3 = [x, SADDLE, e * (HALF - 0.6)];
      STAYS.forEach((bay, k) => {
        const z = e * (HALF - bay * BAY), foot: P3 = [s * (GX + 0.12), deckY(z) + 0.4, z];
        const start: P3 = [x, SADDLE + (k ? 0.15 : -0.2), top[2]];
        const pts = seg(start, foot, lod === 0 ? (k ? 8 : 4) : 1);
        b.shade({ glow: (_x, y, zz) => 0.7 + 0.6 * Math.max(0, 1 - (y - deckY(zz)) / 4) }, () =>
          chain(b, S.stay, pts, [-0.2, 0, 0.2], 0.42, 0.17, lod));
        if (lod === 0) {
          for (let i = 1; i < pts.length - 1; i++) { const c = cat(pts[i][2]); if (c[1] - pts[i][1] > 0.2) rod(b, S.stay, pts[i], [x, c[1], c[2]], 0.016, 3); }
          // Anchorage shoe straddling the girder
          const y = deckY(z);
          for (const f of [-1, 1]) plate(b, S.stay, [[e * 0.7, 0.05], [-e * 0.5, 0.05], [0, 0.55], [e * 0.2, 0.6]], [], 0.03,
            new THREE.Matrix4().makeRotationY(-Math.PI / 2).setPosition(foot[0] + f * 0.27, y, z));
          disc(b, S.stay, foot, 0.18, 0.64, 'x', 10);
        }
      });
      // Back stay: a broad fan of eye bars down into the paving
      const a: P3 = [x, SADDLE + 0.3, e * (HALF + 0.75)], c: P3 = [x, -0.3, e * (ANCHOR + 0.35)];
      const j = mix(a, c, 0.86);
      if (lod === 0) {
        const j0 = mix(a, c, 0.82), j1 = mix(a, c, 0.9);
        for (let i = 0; i < 10; i++) {
          const u = i / 9 - 0.5;
          bar(b, S.stay, [x + u * 0.5, a[1], a[2]], [x + u * 0.9, j[1], j[2]], 0.2, 0.05, N1);
          bar(b, S.stay, [x + u * 0.9 + 0.05, j[1], j[2]], [x + u * 0.94 + 0.05, c[1], c[2]], 0.2, 0.045, N1);
          bar(b, S.stay, [x + u * 0.9 + 0.025, j0[1], j0[2]], [x + u * 0.9 + 0.025, j1[1], j1[2]], 0.3, 0.09, N1, 'full');
        }
        disc(b, S.stay, j, 0.07, 1.08, 'x', 8);
        b.block(S.frame, x, -0.2, e * (ANCHOR - 0.05), 1.2, 0.25, 0.9);
      } else bar(b, S.stay, a, c, 0.26, 0.7, N1, lod === 2 ? 'flat' : 'open');
      if (lod === 2) bar(b, S.stay, a, c, 0.7, 0.2, [0, 0.77, e * 0.64], 'flat');
    }
  }
}
const N1: P3 = [1, 0, 0];

/** Tapered frustum block. */
function frustum(b: MeshBuilder, s: Surf, cx: number, cz: number, y0: number, y1: number, w0: number, d0: number, w1: number, d1: number, dx = 0, dz = 0) {
  const r = (x: number, y: number, z: number, w: number, d: number): P3[] => [[x - w / 2, y, z - d / 2], [x + w / 2, y, z - d / 2], [x + w / 2, y, z + d / 2], [x - w / 2, y, z + d / 2]];
  hexa(b, s, [...r(cx, y0, cz, w0, d0), ...r(cx + dx, y1, cz + dz, w1, d1)], 'b');
}

const oct = (cx: number, cy: number, w: number, h: number, c = 0.1): P2[] => chamfer(w, h, c, cx, cy);

/** Tower in its own frame: +x outward, +z toward the bank. */
function tower(b: MeshBuilder, lod: number) {
  const SH = 6.6;
  if (lod === 2) {
    bx(b, S.granite, -0.7, -0.3, -1.3, 0.7, SH, 1.3, 'bt');
    bx(b, S.iron, -0.75, SH, -1.15, 0.75, TOP, 1.15, 'b');
    return;
  }
  b.shade({ ao: (_x, y) => 0.6 + 0.4 * Math.min(1, Math.max(0, y / 1.5)) * (y > SH - 0.4 && y < SH ? 0.75 : 1) }, () => {
    b.block(S.granite, 0.05, -0.3, 0, 1.5, SH + 0.1, 2.0);
    b.block(S.granite, 0.1, -0.3, 0, 1.85, 0.95, 3.1, { bevel: 0.2 });
    // Buttress pilasters with sloped caps
    for (const e of [-1, 1]) {
      b.block(S.granite, 0.05, 0, e * 1.12, 0.95, 4.75, 0.45);
      frustum(b, S.granite, 0.05, e * 1.22, 4.75, 5.2, 1.03, 0.5, 0.9, 0.2, 0, -e * 0.15);
      b.block(S.granite, 0.05, 5.1, e * 1.06, 0.9, 1.3, 0.2);
      b.block(S.granite, 0.05, 4.6, e * 1.25, 1.03, 0.16, 0.5);
    }
    b.block(S.granite, 0.9, 0, 0, 0.4, 4.85, 1.0);
    if (lod === 0) for (let y = 0.66; y < 4.5; y += 0.66) {
      for (const e of [-1, 1]) for (const f of [-1, 1]) b.shade({ tint: 0.9 + b.rand() * 0.1 }, () => b.block(S.granite, 0.05 + f * 0.245, y, e * 1.3, 0.48, 0.65, 0.16, { bevel: 0.03 }));
    }
    frustum(b, S.granite, 0.92, 0, 4.85, 5.3, 0.44, 1.06, 0.1, 0.95, -0.17, 0);
  });
  // Cast-iron saddle housing
  b.shade({ glow: 0.35 }, () => {
    b.block(S.iron, 0.05, SH - 0.25, 0, 1.6, 0.3, 2.2, { bottom: true });
    b.block(S.iron, 0.05, TOP - 0.18, 0, 1.85, 0.18, 2.55, { bottom: true, bevel: 0.04 });
    frustum(b, S.iron, 0.05, 0, TOP, TOP + 0.3, 1.6, 2.3, 0.6, 1.1);
    if (lod === 0) {
      b.block(S.iron, 0.05, SH - 0.05, 0, 1.4, 0.45, 2.05);
      b.block(S.iron, 0.05, 8.2, 0, 1.4, 0.45, 2.05, { bottom: true });
      for (const f of [-1, 1]) b.block(S.iron, 0.05 + f * 0.57, SH + 0.4, 0, 0.26, 1.2, 2.05, { top: false });
      b.shade({ ao: 0.3 }, () => bx(b, S.dark, -0.4, 7.0, -0.6, 0.5, 8.2, 0.6, 'bt'));
      for (const fx of [-1, 1]) for (const fz of [-1, 1]) {
        const px = 0.05 + fx * 0.72, pz = fz * 1.04;
        b.cylinder(S.iron, px, SH + 0.15, pz, 0.09, 1.7, 6, { top: false });
        bx(b, S.iron, px - 0.17, SH, pz - 0.17, px + 0.17, SH + 0.22, pz + 0.17);
        bx(b, S.iron, px - 0.18, 8.4, pz - 0.18, px + 0.18, TOP - 0.18, pz + 0.18, 't');
        frustum(b, S.iron, px, fz * 1.08, SH - 0.6, SH - 0.25, 0.12, 0.12, 0.3, 0.3);
        b.lathe(S.iron, [[0.14, 0], [0.07, 0.12], [0.12, 0.3], [0, 0.85]], px, TOP, pz * 1.05, 6);
      }
      // Side panel mouldings and floodlight
      for (const f of [-1, 1]) for (const zz of [-0.6, 0.6]) bx(b, S.iron, 0.05 + f * 0.7, 7.1, zz - 0.03, 0.05 + f * 0.75, 8.1, zz + 0.03, 'bt');
    } else {
      b.block(S.iron, 0.05, SH, 0, 1.45, TOP - SH - 0.15, 2.1, { top: false });
      b.begin(S.dark);
      for (const e of [-1, 1]) face(b, [[-0.33, 7.05, e * 1.07], [0.43, 7.05, e * 1.07], [0.43, 8.2, e * 1.07], [-0.33, 8.2, e * 1.07]], [0, 0, e]);
    }
    b.lathe(S.iron, lod === 0 ? [[0.16, 0], [0.07, 0.35], [0.09, 0.7], [0.03, 1.5], [0, 1.75]] : [[0.14, 0], [0, 1.75]], 0.05, TOP + 0.25, 0, b.pick(6, 4));
  });
}

function portal(b: MeshBuilder, lod: number) {
  for (const s of [-1, 1]) {
    b.save().translate(s * TX, 0, 0).scale(s, 1, 1);
    tower(b, lod);
    b.restore();
  }
  const w = TX - 0.65;
  b.shade({ glow: 0.5 }, () => {
    const y0 = BEAM0, y1 = BEAM0 + 0.72;
    if (lod === 2) {
      bx(b, S.iron, -w, y0, -0.1, w, BEAM1, 0.1);
      bx(b, S.iron, -0.6, BEAM1, -0.05, 0.6, BEAM1 + 0.7, 0.05, 'b');
      return;
    }
    // Pierced web: three octagons each side of the name plate
    const holes: P2[][] = [];
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) holes.push(oct(s * (1.12 + i * 0.64), 0.36, 0.5, 0.5, 0.1));
    if (lod === 0) {
      plate(b, S.iron, rect(2 * w, 0.74, 0, 0.36), holes, 0.08, place(0, y0, 0));
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) plate(b, S.iron, oct(s * (1.12 + i * 0.64), 0.36, 0.6, 0.6, 0.13), [holes[(s > 0 ? 3 : 0) + i]], 0.14, place(0, y0, 0));
    } else plate(b, S.iron, rect(2 * w, 0.74, 0, 0.36), holes, 0.1, place(0, y0, 0), false);
    bx(b, S.iron, -w, y0 - 0.05, -0.13, w, y0 + 0.04, 0.13);
    b.block(S.iron, 0, y1, 0, 2 * w, 0.22, 0.24, { bottom: true });
    b.block(S.iron, 0, BEAM1 - 0.07, 0, 2 * w, 0.09, 0.36, { bottom: true });
    plate(b, S.frame, oct(0, 0.36, 1.36, 0.6, 0.08), [], 0.12, place(0, y0, 0));
    plate(b, S.board, oct(0, 0.36, 1.24, 0.5, 0.06), [], 0.14, place(0, y0, 0), false);
    // Knee brackets
    for (const s of [-1, 1]) {
      const tri: P2[] = [[s * (w + 0.05), 0.05], [s * (w - 1.0), 0.05], [s * (w + 0.05), -1.0]];
      plate(b, S.iron, tri, [[[s * (w - 0.1), -0.1], [s * (w - 0.62), -0.1], [s * (w - 0.1), -0.62]]], 0.1, place(0, y0, 0), lod === 0);
    }
    // Crest (simplified cartouche)
    const half: P2[] = [[0.9, 0], [0.9, 0.12], [0.74, 0.2], [0.68, 0.34], [0.55, 0.4], [0.6, 0.56], [0.46, 0.66], [0.44, 0.82], [0.3, 0.86], [0.12, 0.92], [0.1, 1.05], [0, 1.08]];
    const crest: P2[] = [...half, ...half.slice(0, -1).reverse().map(([x, y]): P2 => [-x, y])];
    plate(b, S.iron, crest, [], 0.08, place(0, BEAM1, 0), lod === 0);
    if (lod === 0) {
      plate(b, S.iron, [[0, 0.25], [0.27, 0.45], [0.28, 0.82], [-0.28, 0.82], [-0.27, 0.45]], [], 0.14, place(0, BEAM1, 0));
      b.ellipsoid(S.iron, [0, BEAM1 + 1.12, 0], [0.09, 0.11, 0.09], 8, 5);
      bx(b, S.iron, -0.93, BEAM1, -0.09, 0.93, BEAM1 + 0.1, 0.09);
      for (const s of [-1, 1]) for (const f of [-1, 1]) { disc(b, S.iron, [s * 0.45, BEAM1 + 0.52, f * 0.05], 0.1, 0.05, 'z', 10); disc(b, S.iron, [s * 0.52, BEAM1 + 0.27, f * 0.05], 0.13, 0.04, 'z', 10); }
    }
  });
  // Hanging lantern
  const ly = 4.55;
  rod(b, S.frame, [0, ly + 0.8, 0], [0, BEAM0, 0], lod ? 0.03 : 0.018, 3);
  b.lathe(S.lamp, lod === 0 ? [[0.03, 0], [0.12, 0.08], [0.18, 0.55], [0.17, 0.6]] : [[0.05, 0], [0.24, 0.6]], 0, ly, 0, b.pick(6, 4));
  if (lod < 2) b.lathe(S.bronze, lod ? [[0.27, 0.56], [0, 0.9]] : [[0.21, 0.56], [0.12, 0.72], [0.04, 0.86], [0, 0.88]], 0, ly, 0, b.pick(6, 4), { crease: true });
  if (lod === 0) for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2, c = Math.cos(a), d = -Math.sin(a);
    rod(b, S.frame, [c * 0.125, ly + 0.08, d * 0.125], [c * 0.185, ly + 0.56, d * 0.185], 0.015, 3);
  }
}

/** Granite abutment and landing apron; +z toward the bank. */
function landing(b: MeshBuilder, lod: number) {
  const zf = HALF - 1.9;
  b.shade({ ao: (_x, y) => (y < -2 ? 0.7 : 1), tint: (_x, y) => (y < -2.4 ? 0.55 : 1) }, () => {
    if (lod === 2) bx(b, S.quay, -5.6, BED, zf, 5.6, -0.05, HALF + 2, 'bZ');
    else {
      b.box(S.quay, [-5.6, BED, zf], [5.6, -0.4, HALF + 2.4], { top: false, rows: b.pick(6, 3) });
      b.block(S.quay, 0, -0.4, (zf + HALF + 2.4) / 2, 11.5, 0.36, HALF + 2.4 - zf + 0.3, { bottom: true, bevel: 0.05 });
    }
  });
  if (lod < 2) {
    b.cap(S.paving, [[-5.6, zf + 2.2], [5.6, zf + 2.2], [5.6, END], [-5.6, END]], 0.06);
    b.cap(S.edge, [[-5.5, zf + 0.1], [5.5, zf + 0.1], [5.5, zf + 2.2], [-5.5, zf + 2.2]], 0.04);
  }
  // Railing returns beside the towers
  if (lod === 0) for (const s of [-1, 1]) {
    b.sweep(S.rail, [[s * RX, 1.12, HALF - 0.6], [s * 5.5, 1.05, HALF - 0.4]], rect(0.08, 0.06));
    for (let i = 0; i < 7; i++) bx(b, S.rail, s * (RX + 0.15 * i) - 0.02, 0, HALF - 0.62 + i * 0.03, s * (RX + 0.15 * i) + 0.02, 1.08, HALF - 0.58 + i * 0.03, 'bt');
  }
}

export default defineBuild({
  build(b, lod) {
    deck(b, lod);
    if (lod === 0) railing(b);
    chains(b, lod);
    const signs = lod === 0 ? SignAtlas.create([
      { text: 'CAVENAGH BRIDGE', color: '#1e2430', heightM: 0.1, font: 'Georgia, serif', weight: 700, glow: 0.05, glowColor: 'black' },
      { text: 'MAJOR GENERAL ORFEUR CAVENAGH', color: '#1e2430', heightM: 0.06, font: 'Arial Narrow, Arial', weight: 700, glow: 0.05, glowColor: 'black' },
      { text: 'FROM 1859 TO 1867.', color: '#1e2430', heightM: 0.06, font: 'Arial Narrow, Arial', weight: 700, glow: 0.05, glowColor: 'black' },
      ...['POLICE NOTICE', 'NO VEHICLES EXCEEDING', '3 CWT ALLOWED'].map((text) => ({ text, color: '#1b1b1b', heightM: 0.09, weight: 700, glow: 0.05, glowColor: 'black' })),
    ]) : null;
    for (const e of [-1, 1]) {
      b.at(0, 0, e * HALF, e > 0 ? 0 : Math.PI, () => portal(b, lod));
      b.at(0, 0, 0, e > 0 ? 0 : Math.PI, () => landing(b, lod));
      if (signs) for (const f of [-1, 1]) {
        const z = e * HALF + f * 0.085, h = f > 0 ? Math.PI : 0;
        signs.place(0, 0, BEAM0 + 0.47, z, h, 1.08).place(1, 0, BEAM0 + 0.34, z, h, 1.08).place(2, 0, BEAM0 + 0.25, z, h, 0.8);
      }
    }
    if (signs) {
      // Historic notice board, set beside the south portal.
      const x = -5.2, z = HALF + 1.5;
      rod(b, S.frame, [x, 0, z], [x, 3.1, z], 0.035, 6);
      bx(b, S.board, x - 0.36, 1.7, z - 0.02, x + 0.36, 2.5, z + 0.02);
      disc(b, S.red, [x, 2.95, z], 0.3, 0.03, 'z', 16);
      for (const f of [-1, 1]) for (let i = 0; i < 3; i++) signs.place(3 + i, x, 2.32 - i * 0.2, z + f * 0.03, f > 0 ? Math.PI : 0, 0.64);
      b.add(signs.mesh());
    }
  },
});
