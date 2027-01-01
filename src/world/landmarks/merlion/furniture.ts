import { SignAtlas, ringRect, type MeshBuilder, type Vec2, type Vec3 } from '../_kit/kit';
import { bed, face, slab } from './geom';
import { DECK } from './layout';
import { M } from './materials';
import { BINS, BOLLARD_H, BOLLARDS, EDGE_BED_H, EDGE_BEDS, MAST_H, MASTS, PLANTER_H, PLANTERS, POTS, TOTEM, TREES, pad, padRing } from './site';

/** Square tree pit with a flush granite surround and a cast grate. */
function treePits(b: MeshBuilder) {
  for (const t of TREES) {
    const p = pad(t.x, t.z, t.pit, t.pit);
    b.at(t.x, DECK, t.z, p.rot, () => {
      const h = t.pit / 2;
      if (!b.near) { b.cap(M.soil, ringRect(0, 0, t.pit, t.pit), 0.06); return; }
      for (let k = 0; k < 4; k++) b.at(0, 0, 0, (k * Math.PI) / 2, () => b.block(M.coping, 0.1, 0, h - 0.1, t.pit - 0.2, 0.08, 0.2, { bevel: 0.02 }));
      b.cap(M.soil, ringRect(0, 0, t.pit - 0.4, t.pit - 0.4), 0.03);
      for (let x = -h + 0.26; x < h - 0.22; x += 0.12) {
        const gap = Math.abs(x) < 0.42 ? 0.42 : 0, e = h - 0.2;
        for (const [z0, z1] of gap ? [[-e, -gap], [gap, e]] : [[-e, e]]) b.box(M.darkMetal, [x - 0.025, 0.03, z0], [x + 0.025, 0.06, z1]);
      }
    });
  }
}

/** Granite planter with a slatted timber seat along its front. */
function planters(b: MeshBuilder) {
  for (const p of EDGE_BEDS) bed(b, M.kerb, M.soil, padRing(p), DECK, DECK + EDGE_BED_H, 0.16);
  for (const p of PLANTERS) {
    bed(b, M.kerb, M.soil, padRing(p), DECK, DECK + PLANTER_H, 0.18);
    if (!b.near) continue;
    b.at(p.x, DECK, p.z, p.rot, () => {
      const z = p.d / 2, w = p.w - 0.8;
      for (let i = 0; i < 4; i++) b.block(M.timber, 0, 0.4, z + 0.07 + i * 0.11, w, 0.05, 0.09, { bottom: true, bevel: 0.01 });
      for (let x = -w / 2 + 0.3; x <= w / 2 - 0.29; x += (w - 0.6) / Math.round(w / 1.6)) {
        b.block(M.darkMetal, x, 0.34, z + 0.22, 0.05, 0.06, 0.44, { bottom: true });
        b.block(M.darkMetal, x, 0.1, z + 0.02, 0.05, 0.3, 0.04);
      }
    });
  }
}

/** White lighting mast carrying a square canopy of floodlights. */
function mast(b: MeshBuilder, [x, z]: Vec2) {
  b.at(x, DECK, z, 0.343, () => {
    const H = MAST_H;
    if (!b.near) {
      b.cylinder(M.mast, 0, 0, 0, 0.16, H, 4, { top: false });
      b.block(M.mast, 0, H, 0, 1.4, 0.12, 1.4, { bottom: M.spotGlow });
      return;
    }
    b.lathe(M.mast, [[0.26, 0], [0.26, 0.06], [0.17, 0.1], [0.16, 1.2], [0.13, 1.3], [0.09, H]], 0, 0, 0, 12);
    b.block(M.darkMetal, 0, 0.5, 0.165, 0.12, 0.4, 0.02);
    // canopy
    b.block(M.mast, 0, H, 0, 1.4, 0.07, 1.4, { bottom: true, bevel: 0.02 });
    for (let k = 0; k < 4; k++) b.at(0, 0, 0, (k * Math.PI) / 2, () => {
      b.beam(M.mast, [0, H - 0.8, 0.05], [0, H, 0.6], 0.04);
      b.beam(M.mast, [0, H - 0.5, 0], [0, H - 0.5, 0.45], 0.04);
      b.save().translate(0, H - 0.6, 0.48).rotateX(0.6);
      b.block(M.darkMetal, 0, 0, 0, 0.3, 0.1, 0.22, { bottom: M.spotGlow });
      b.restore();
    });
    // loudspeakers and camera
    for (const s of [-1, 1]) {
      b.block(M.darkMetal, s * 0.24, 4.6, 0, 0.16, 0.5, 0.2, { bottom: true });
      b.block(M.mast, s * 0.15, 4.8, 0, 0.12, 0.05, 0.05);
    }
    b.beam(M.mast, [0, 5.6, 0], [0, 5.6, 0.5], 0.04);
    b.ellipsoid(M.darkMetal, [0, 5.5, 0.5], 0.09, 8, 5);
  });
}

function bins(b: MeshBuilder) {
  for (const [x, z] of BINS) b.at(x, DECK, z, 0.343, () => {
    b.block(M.steel, 0, 0, 0, 0.55, 0.9, 0.5, { bevel: 0.03 });
    b.block(M.darkMetal, 0, 0, 0, 0.57, 0.08, 0.52, { top: false });
    b.block(M.panel, 0, 0.62, 0.25, 0.34, 0.14, 0.02);
    b.block(M.darkMetal, 0, 0.9, 0, 0.3, 0.03, 0.3);
  });
}

/** Wayfinding totem: red head, name band, map and a round grille in the steel foot. */
function totem(b: MeshBuilder) {
  const { x, z, rot } = TOTEM;
  b.at(x, DECK, z, rot, () => {
    b.block(M.steel, 0, 0, 0, 0.6, 2.4, 0.14, { bevel: 0.015 });
    b.block(M.darkMetal, 0, 0, 0, 0.62, 0.1, 0.16);
    for (const s of [-1, 1]) {
      b.block(M.signRed, 0, 2.08, s * 0.07, 0.58, 0.3, 0.012);
      b.block(M.pale, 0, 1.94, s * 0.07, 0.58, 0.14, 0.012);
      b.block(M.panel, 0, 0.72, s * 0.07, 0.58, 1.22, 0.012);
      b.block(M.pale, 0, 0.98, s * 0.076, 0.46, 0.62, 0.01);
      b.save().translate(0, 0.45, s * 0.07).rotateX((s * Math.PI) / 2);
      b.cylinder(M.darkMetal, 0, 0, 0, 0.13, 0.008, 16);
      b.restore();
    }
  });
}

/** Information plaque on a post beside the planter. */
export const PLAQUE: Vec3 = [-5.0, DECK, 3.4];
const PLAQUE_ROT = -0.9;
function plaque(b: MeshBuilder) {
  b.at(PLAQUE[0], PLAQUE[1], PLAQUE[2], PLAQUE_ROT, () => {
    b.strut(M.steel, [0, 0, 0], [0, 1.05, 0], 0.03, 8);
    b.cylinder(M.steel, 0, 0, 0, 0.1, 0.02, 10);
    b.save().translate(0, 1.08, 0).rotateX(-0.7);
    b.block(M.steel, 0, -0.02, 0, 0.6, 0.03, 0.42, { bottom: true });
    b.block(M.panel, 0, 0.01, 0, 0.54, 0.005, 0.36);
    for (let i = 0; i < 6; i++) face(b, M.pale, [[-0.22, 0.018, -0.12 + i * 0.045], [i % 3 === 2 ? 0.05 : 0.22, 0.018, -0.12 + i * 0.045], [i % 3 === 2 ? 0.05 : 0.22, 0.018, -0.105 + i * 0.045], [-0.22, 0.018, -0.105 + i * 0.045]], [0, 1, 0]);
    b.restore();
  });
}

function pots(b: MeshBuilder) {
  for (const [x, z] of POTS) {
    b.lathe(M.clay, [[0.16, 0], [0.22, 0.36], [0.25, 0.37], [0.25, 0.43], [0.21, 0.43], [0.2, 0.38]], x, DECK, z, 10);
    b.cylinder(M.soil, x, DECK + 0.38, z, 0.21, 0.01, 10);
  }
}

export function furniture(b: MeshBuilder) {
  if (b.lod === 2) return;
  treePits(b);
  planters(b);
  for (const m of MASTS) mast(b, m);
  for (const [x, z] of BOLLARDS) {
    const seg = b.pick(12, 5);
    b.cylinder(M.darkMetal, x, DECK, z, 0.1, BOLLARD_H - 0.2, seg, { top: false });
    b.cylinder(M.led, x, DECK + BOLLARD_H - 0.2, z, 0.085, 0.14, seg, { top: false });
    b.cylinder(M.darkMetal, x, DECK + BOLLARD_H - 0.06, z, 0.11, 0.06, seg, { bottom: b.near });
  }
  if (!b.near) return;
  bins(b);
  totem(b);
  plaque(b);
  pots(b);
  const signs = SignAtlas.create([{ text: 'MERLION PARK', heightM: 0.06, glow: 0.6 }]);
  if (signs) {
    const fx = Math.sin(TOTEM.rot), fz = Math.cos(TOTEM.rot);
    signs.place(0, TOTEM.x + fx * 0.085, DECK + 1.85, TOTEM.z + fz * 0.085, TOTEM.rot + Math.PI, 0.48);
    b.add(signs.mesh());
  }
}
