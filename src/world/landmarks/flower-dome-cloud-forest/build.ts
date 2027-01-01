import type * as THREE from 'three';
import { gateOpen } from '../_kit/collision';
import { defineBuild, MeshBuilder, offsetRing, SignAtlas, type Surface, type Vec2 } from '../_kit/kit';
import bake from './bake';
import { buildGeoArches, buildGeoGlass } from './conservatories-geo';
import { geoDomes } from './conservatories-geo-shape';
import { GEO_ON } from './conservatories-geo-site';
import { cmState, loadCmHall } from './conservatories-mat';
import { buildCmHall, cmReset } from './conservatories-mat-hall';
import { buildCloudInterior, buildFlowerContents } from './interior';
import { installLayers } from './layers';
import { M, doorOpen } from './mats';
import { rod, skin, type V3 } from './mesh';
import { buildPassage } from './passage';
import { CANOPY_RING, CF, CF_DOOR, COLUMNS, FD, FD_DOOR, FORECOURT, RIBBONS, RIBBON_LINES, RETAIL_A, RETAIL_B, mix, sat, sstep } from './shape';
import { buildShell, DOOR_TOP } from './shell';

const UP: V3 = [0, 1, 0], DOWN: V3 = [0, -1, 0];
const lines = RIBBON_LINES;

function ribbonAt(k: number, s: number, o: number, dy = 0): V3 {
  const R = RIBBONS[k], L = lines[k], p = L.at(s), d = L.dir(s), f = s / L.length;
  const w = (R.w / 2) * mix(0.55, 1, sstep(0, 0.3, Math.min(f, 1 - f)));
  // Gentle wave with dipping tips and a slight crown.
  const y = R.y + 0.7 * Math.sin(f * 5 + k * 1.7) - 1.0 * (1 - sstep(0, 0.18, Math.min(f, 1 - f))) - Math.abs(o) * 0.25 + o * 0.3;
  let x = p[0] - d[1] * o * w, z = p[1] + d[0] * o * w;
  // Strips over the entrances stop short of the glazing.
  if (R.over) for (let i = 0; i < 24 && Math.max(FD.heightAt(x, z), CF.heightAt(x, z)) > 7; i++) { x += (p[0] - x) * 0.15; z += (p[1] - z) * 0.15; }
  return [x, y + dy, z];
}

function ribbon(b: MeshBuilder, R: (typeof RIBBONS)[number], k: number) {
  const L = lines[k];
  const n = Math.ceil(L.length / b.pick(3.5, 8));
  const top: V3[][] = [], bot: V3[][] = [], ss: number[] = [];
  const at = (s: number, o: number, dy = 0) => ribbonAt(k, s, o, dy);
  const os = b.lod === 0 ? [-1, 0, 1] : [-1, 1];
  for (let i = 0; i <= n; i++) { const s = (L.length * i) / n; ss.push(s); top.push(os.map((o) => at(s, o))); bot.push(os.map((o) => at(s, o, -0.3))); }
  const bandAt = R.band !== undefined ? R.band * L.length : -100;
  const bands: Surface[] = [M.bandY, M.bandR, M.bandP];
  const under: Surface[] = [M.soffitY, M.soffitR, M.soffitP];
  const bandOf = (i: number) => { const q = Math.floor((ss[i] - bandAt) / 3.5); return q >= 0 && q < 3 ? q : -1; };
  const uv = (i: number, j: number): [number, number] => [(j * R.w) / (os.length - 1), ss[i]];
  skin(b, null, top, { outward: () => UP, uv, surfaceAt: (i) => bands[bandOf(i)] ?? M.canopy });
  // Slats run across each ribbon.
  skin(b, null, bot, { outward: () => DOWN, uv, surfaceAt: (i) => under[bandOf(i)] ?? M.soffit });
  for (const [j, sg] of [[0, -1], [os.length - 1, 1]]) {
    skin(b, M.alu, ss.map((_, i) => [top[i][j], bot[i][j]]), { outward: (p) => { const d = L.dir(L.locate(p[0], p[2]).s); return [-d[1] * sg, 0, d[0] * sg]; } });
  }
  if (b.lod !== 0) return;
  // Dark beams under the slats, and downlights set into them.
  for (const o of [-0.55, 0.55]) for (let i = 0; i < n; i++) b.beam(M.dark, at(ss[i], o, -0.4), at(ss[i + 1], o, -0.4), 0.16, 0.2);
  for (let s = 6; s < L.length - 5; s += 7) for (const o of [-0.3, 0.3]) {
    const p = at(s + (o > 0 ? 3.5 : 0), o, -0.36);
    b.shade({ glow: 0.6 }, () => b.cylinder(M.downlight, p[0], p[1], p[2], 0.14, 0.05, 6, { top: false, bottom: true }));
  }
  b.detail('high', (d) => { for (let s = 3; s < L.length - 2; s += 4.5) d.beam(M.dark, at(s, -0.97, -0.38), at(s, 0.97, -0.38), 0.12, 0.14); }, { light: 'none' });
}

function canopy(b: MeshBuilder) {
  if (b.lod === 2) { b.extrude(M.canopy, CANOPY_RING.filter((_, i) => i % 2 === 0), 9, 10.2, { smooth: 0 }); return; }
  RIBBONS.forEach((r, k) => ribbon(b, r, k));
  COLUMNS.forEach(({ p: [x, z], k, s, o }, i) => {
    // Plain round columns run straight up into the slatted soffit.
    const head = ribbonAt(k, s, o, -0.2)[1];
    b.shade({ ao: (_x, y) => mix(0.7, 1, sat(y / 1.5)) }, () => b.cylinder(M.column, x, -1, z, 0.42, head + 1, b.pick(12, 6), { top: false }));
    if (b.lod !== 0) return;
    // Wall lights on the shaft.
    for (const sg of [-1, 1]) {
      b.block(M.alu, x + sg * 0.46, 3.6, z, 0.1, 0.9, 0.16, { bottom: true });
      b.block(M.downlight, x + sg * 0.46, 4.5, z, 0.08, 0.03, 0.12);
    }
    if (i % 4 === 1) b.cylinder(M.barrier, x, 1.2, z, 0.44, 2.0, 12, { top: false });
  });
  for (const r of [RETAIL_A, RETAIL_B]) {
    b.extrude(M.shop, r, -2, 6.4, { top: false });
    b.extrude(M.dark, offsetRing(r, 0.3), 6.4, 7.2, { bottom: true });
    if (b.lod === 0) b.extrude(M.plinth, offsetRing(r, 0.06), -1, 0.4, { top: false });
  }
  if (b.lod === 0) b.shade({ glow: (x, _y, z) => 0.7 + 0.3 * sat(1 - Math.hypot(x - FD_DOOR[0], z - FD_DOOR[1]) / 25) }, () => { b.cap(M.cobble, CANOPY_RING, 0.035); b.cap(M.cobble, FORECOURT, 0.045); });
}

const FLOOR = 0.22, HEAD = 2.9, FRONT = 0.6, BACK = -4.5, EAVE = 4.2, FASCIA = 1.15;
/** Height of the lettering on each entrance fascia. */
const SIGN_Y = DOOR_TOP + FASCIA / 2;

/** Entrance portal: a deep dark fascia carrying the name, over a lit recess with glazed doors. */
function door(b: MeshBuilder, leaves: MeshBuilder, p: Vec2, nx: number, nz: number, w: number, open: boolean) {
  const rot = Math.atan2(nx, nz), h = w / 2, depth = EAVE - BACK, zc = (EAVE + BACK) / 2, fw = w + 1.2;
  b.at(p[0], 0, p[1], rot, () => {
    b.block(M.fascia, 0, DOOR_TOP, zc, fw, FASCIA, depth, { bottom: M.ceiling, bevel: b.lod ? 0 : 0.03 });
    if (b.lod !== 0) { b.block(M.shop, 0, -1, (FRONT + BACK) / 2, w, DOOR_TOP + 1, FRONT - BACK, { top: false }); return; }
    const len = FRONT - BACK, zm = (FRONT + BACK) / 2;
    b.shade({ glow: 0.9, ao: (_x, _y, z) => mix(0.7, 1, sat((z - FRONT) / 2.5)) }, () => b.block(M.cobble, 0, -0.6, zc, fw, FLOOR + 0.6, depth));
    b.block(M.mat, 0, FLOOR, zm, 5.6, 0.015, len - 1);
    for (const z of [BACK + 1.2, -0.8, 1.8, 3.3]) b.block(M.downlight, 0, DOOR_TOP - 0.05, z, w - 2, 0.03, 0.1, { bottom: true, top: false });

    // One glazed screen between two plan points, with mullions, a transom and a sill.
    const screen = (a: Vec2, c: Vec2, bays: number, y0 = FLOOR) => {
      const P = (t: number, y: number): V3 => [mix(a[0], c[0], t), y, mix(a[1], c[1], t)], L = Math.hypot(c[0] - a[0], c[1] - a[1]);
      skin(b, M.pane, [[P(0, y0), P(1, y0)], [P(0, DOOR_TOP), P(1, DOOR_TOP)]], { uv: (i, j) => [j * L + a[0] * 3, i * (DOOR_TOP - y0)] });
      for (let i = 0; i <= bays; i++) { const q = P(i / bays, 0); b.block(M.dark, q[0], y0, q[2], 0.1, DOOR_TOP - y0, 0.14, { top: false }); }
      b.beam(M.dark, P(0, HEAD + 0.06), P(1, HEAD + 0.06), 0.12, 0.12);
      b.beam(M.dark, P(0, y0 + 0.06), P(1, y0 + 0.06), 0.12, 0.12);
    };
    // Clad cheek walls close the sides of the portal.
    for (const sg of [-1, 1]) b.shade({ glow: 0.9, ao: (_x, y) => mix(0.7, 1, sat(y / 0.8)) }, () => b.block(M.cladding, sg * (h + 0.25), -0.5, (BACK + 2.2) / 2, 0.6, DOOR_TOP + 0.5, 2.2 - BACK, { top: false, rows: 2 }));
    for (const sg of [-1, 1]) {
      screen([sg * 3, FRONT], [sg * h, FRONT], 1);
      // The Flower Dome recess is lined in warm amber.
      if (open) b.block(M.lining, sg * (h - 0.07), FLOOR, (BACK + 2.2) / 2, 0.04, DOOR_TOP - FLOOR, 2.0 - BACK, { top: false });
    }
    if (open) b.block(M.lining, 0, DOOR_TOP - 0.02, (FRONT + BACK) / 2, w - 0.2, 0.02, len - 0.2, { bottom: true, top: false });
    skin(b, M.pane, [[[-3, HEAD + 0.3, FRONT], [3, HEAD + 0.3, FRONT]], [[-3, DOOR_TOP, FRONT], [3, DOOR_TOP, FRONT]]], { uv: (i, j) => [j * 6, 1 + i] });
    b.block(M.alu, 0, HEAD, FRONT, 6, 0.3, 0.22, { bottom: true });
    b.block(M.dark, 0, HEAD + 0.08, FRONT + 0.14, 0.4, 0.1, 0.08, { bottom: true });
    for (const x of [-1, 1]) b.block(M.dark, x, HEAD + 0.3, FRONT, 0.08, DOOR_TOP - HEAD - 0.3, 0.1, { top: false });

    // Four sliding leaves. The frames of opening doors live in the foliage mesh, which is outside the bake.
    const leaf = (to: MeshBuilder, x: number, z: number, glass: Surface, frame: Surface) => {
      const lw = 1.5, y0 = FLOOR + 0.02, lh = HEAD - y0;
      skin(b, glass, [[[x - lw / 2, y0, z], [x + lw / 2, y0, z]], [[x - lw / 2, HEAD, z], [x + lw / 2, HEAD, z]]], { uv: (i, j) => [x + j * lw, i * lh] });
      for (const e of [-1, 1]) to.block(frame, x + e * (lw / 2 - 0.04), y0, z, 0.08, lh, 0.06, { top: false });
      to.block(frame, x, y0, z, lw, 0.16, 0.06);
      to.block(frame, x, HEAD - 0.1, z, lw, 0.1, 0.06, { bottom: true });
      to.block(frame, x, 1.15, z, lw, 0.05, 0.02);
    };
    for (const sg of [-1, 1]) leaf(b, sg * 2.25, FRONT + 0.02, M.pane, M.alu);
    if (open) leaves.group('door:closed', [0, 0, 0], () => leaves.at(p[0], 0, p[1], rot, () => { for (const sg of [-1, 1]) leaf(leaves, sg * 0.75, FRONT - 0.1, M.doorPane, M.alu); }));
    else for (const sg of [-1, 1]) leaf(b, sg * 0.75, FRONT - 0.1, M.pane, M.alu);

    if (!open) b.block(M.shop, 0, FLOOR, BACK, w, DOOR_TOP - FLOOR, 0.2, { top: false });
    else b.block(M.dark, 0, DOOR_TOP - 0.25, BACK, w, 0.2, 0.2, { bottom: true });

    // Turnstiles either side of the clear middle lane, then purple queue barriers.
    for (const sg of [-1, 1]) {
      for (const x of [1.9, 3.1]) {
        b.block(M.steel, sg * x, FLOOR, 2.8, 0.3, 1.0, 1.2, { bevel: 0.04 });
        b.block(M.dark, sg * x, FLOOR + 1.0, 3.2, 0.24, 0.04, 0.3);
      }
      b.block(M.barrier, sg * (h - 0.6), FLOOR, 3.2, 1.1, 1.0, 0.05);
      // Queue barriers run across the front, leaving the middle lane open.
      for (const [z, x0] of [[6.4, 2.2], [8.6, 3.4]]) for (let i = 0; i < 2; i++) {
        const x = sg * (x0 + 1.1 + i * 2.3);
        b.block(M.barrier, x, 0.3, z, 2.1, 0.85, 0.04, { bottom: true });
        b.block(M.steel, x, 1.15, z, 2.2, 0.04, 0.05, { bottom: true });
        for (const e of [-1, 1]) { b.block(M.steel, x + e * 1.08, 0, z, 0.05, 1.18, 0.05); b.block(M.steel, x + e * 0.8, 0, z, 0.06, 0.05, 0.6); }
      }
    }
    b.block(M.barrier, -2.6, 0, 8.8, 0.7, 2.0, 0.08, { bottom: true });
    b.cylinder(M.steel, -2.6, 0, 8.8, 0.3, 0.04, 8);
    b.detail('high', (d) => {
      // Stainless stanchions with belts, and a bank of bins.
      for (let i = 0; i < 4; i++) {
        const x = -2.4 - i * 1.6, z = 10.6;
        d.cylinder(M.steel, x, 0, z, 0.03, 0.95, 6); d.cylinder(M.steel, x, 0, z, 0.17, 0.03, 8);
        if (i) rod(d, M.dark, [x + 1.6, 0.88, z], [x, 0.88, z], 0.025);
      }
      for (const i of [0, 1, 2]) { d.block(M.steel, h + 1.4 + i * 0.55, 0, 3.2, 0.5, 1.0, 0.5, { bevel: 0.03 }); d.block(M.dark, h + 1.4 + i * 0.55, 0.75, 3.46, 0.25, 0.12, 0.02); }
    }, { light: 'none' });
  });
}

/**
 * Leaf cards would cast and occlude as solid squares, and add little to water reflections. Named groups bypass the
 * capped shadow caster, so this runs at build time, before any caster is chosen.
 */
function interiorOnly(o: THREE.Object3D, mirror: boolean) {
  o.traverse((c) => {
    c.castShadow = false; c.userData.lmNoShadow = true; c.userData.bake = { exclude: true };
    if (!mirror) c.userData.noReflection = true;
  });
}

export default defineBuild({
  bake,
  async build(b, lod, ctx) {
    const night = lod < 2 && (await loadCmHall());
    cmReset();
    buildShell(b, FD);
    buildShell(b, GEO_ON ? geoDomes().cf : CF);
    if (night && GEO_ON) buildGeoGlass(b);
    canopy(b);
    if (lod === 2) return;
    b.shade({ ao: 0.85, glow: 0.3 }, () => b.cap(M.floor, FD.ring.filter((_, i) => i % 2 === 0), 0.2));
    // Neither the foliage nor the contents group is part of the bake, so both may follow the tier directly.
    const leaves = new MeshBuilder(lod, 'fdcf-leaves', ctx.tier);
    if (lod === 0) {
      const inside = new MeshBuilder(lod, 'fdcf-contents', ctx.tier);
      buildFlowerContents(inside);
      if (night) buildCmHall(inside, FD);
      b.group('contents:flower-dome', [0, 0, 0], () => { for (const o of [...inside.finish().children]) { interiorOnly(o, b.atLeast('high')); b.add(o); } });
    } else buildFlowerContents(leaves);
    buildCloudInterior(b, leaves);
    if (night) { buildCmHall(leaves, CF); if (lod) buildCmHall(leaves, FD); if (GEO_ON) buildGeoArches(leaves); }
    door(b, leaves, FD_DOOR, 0.45, 0.89, 10, true);
    door(b, leaves, CF_DOOR, -1, 0, 8, false);
    buildPassage(b);
    if (lod === 0) {
      const signs = SignAtlas.create([{ text: 'Flower Dome', heightM: 0.6, glow: 1.2, spacing: 0.02, weight: 500 }, { text: 'Cloud Forest', heightM: 0.6, glow: 1.2, spacing: 0.02, weight: 500 }]);
      if (signs) {
        // The name runs along the front and both returns of the fascia.
        for (const [i, d, nx, nz, w] of [[0, FD_DOOR, 0.45, 0.89, 10], [1, CF_DOOR, -1, 0, 8]] as const) {
          const l = Math.hypot(nx, nz), ux = nx / l, uz = nz / l;
          const put = (x: number, z: number, fx: number, fz: number, max: number) => {
            const ox = uz * fx + ux * fz, oz = -ux * fx + uz * fz;
            signs.place(i, d[0] + uz * x + ux * z, SIGN_Y, d[1] - ux * x + uz * z, Math.atan2(-ox, -oz), max);
          };
          // The Flower Dome carries its name twice across the front.
          if (i === 0) for (const x of [-2.8, 2.8]) put(x, EAVE + 0.04, 0, 1, 4.8);
          else put(0, EAVE + 0.04, 0, 1, w - 1);
          for (const sg of [-1, 1]) put(sg * (w / 2 + 0.64), 1.4, sg, 0, 5);
        }
        b.add(signs.mesh());
      }
    }
    const g = leaves.finish();
    g.name = 'foliage';
    interiorOnly(g, b.atLeast('high'));
    return g;
  },
  update(root, lod, env) {
    const open = gateOpen('flower-dome-cloud-forest', 'flower-dome') || !!env.hidden?.has('contents:flower-dome');
    doorOpen.value = open ? 1 : 0;
    cmState.value.y = doorOpen.value;
    root.userData.fdcf ??= { shut: root.getObjectByName('door:closed') };
    if (lod < 2 && !root.userData.fdcf.layers) root.userData.fdcf.layers = installLayers(root);
    const shut = root.userData.fdcf.shut as THREE.Object3D | undefined;
    if (shut) shut.visible = !open;
  },
});
