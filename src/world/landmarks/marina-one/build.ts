import { defineBuild, SignAtlas, type MeshBuilder } from '../_kit/kit';
import type { Vec3 } from '../_kit/meta';
import { CANOPY, LINK_INSET } from './fronts';
import { garden } from './garden';
import { homeTower } from './homes';
import { BRIDGE, DECK, GROUND, LINK, MID, O, OF, R, RIBBON0, ribbonCurve } from './layout';
import { lobby } from './lobby';
import { louvre, louvreFar } from './louvre';
import { useMat } from './marina-one-mat-classes';
import { dropOff } from './marina-one-mat-podium';
import { mark, remodels, T } from './marina-one-mat-tags';
import { CW, M } from './mats';
import { officeTower, sunshade } from './office';
import { band, deck, face, flat, glazed, normals, panel, sheet, sides, slabOn } from './shapes';

/** Free louvre ribbons looping across the gap over the drive path. */
function ribbons(b: MeshBuilder) {
  const n = b.pick(12, 6, 3);
  // Uneven spacing, in loose pairs.
  const steps = b.pick([0, 2, 3, 5, 7, 8, 10, 12, 13, 15, 17, 18], [0, 3, 6, 9, 12, 15, 18], [0, 5, 10, 15]);
  for (const [j, st] of steps.entries()) {
    const y = RIBBON0 + st * OF;
    const k = Math.sin(j * 1.3), s = Math.sin(y * 0.11 + 1);
    const inner = ribbonCurve(n, 0, k, s), outer = ribbonCurve(n, 3.4 + 0.6 * s, k, s);
    const Y = (i: number) => y + 1.2 * Math.sin((i / n) * Math.PI) * Math.max(-0.5, Math.sin(y * 0.07 + (i / n) * 2.5));
    if (b.lod === 2) band(b, M.ribbon, inner, outer, y - 0.5, 3, 1, true);
    else if (b.lod === 1) louvreFar(b, inner, outer, Y, 1, 1.6, true);
    else {
      // A walkable deck between two louvred edges, with a handrail on posts.
      louvre(b, { inner, outer, y: Y, hand: 1, blades: 2, rise: 0.5, every: 3, both: true, chord: 0.42 });
      for (const [e, h] of [[outer, 1], [inner, -1]] as const) {
        const N = normals(e, h);
        const row = (dy: number) => e.map((p, i): Vec3 => [p[0], Y(i) + dy, p[1]]);
        sheet(b, M.ribbon, row(-0.35), row(0.25), (i) => N[i], true);
        if (h < 0) continue;
        sheet(b, M.rib, row(1.35), row(1.47), (i) => N[i], true);
        for (let i = 1; i < n; i++) {
          const [x, z] = e[i], [x1, z1] = e[i + 1], l = Math.hypot(x1 - x, z1 - z), dx = ((x1 - x) / l) * 0.06, dz = ((z1 - z) / l) * 0.06;
          for (const q of [1, -1]) face(b, M.rib, [x - dx, Y(i) + 0.3, z - dz], [x + dx, Y(i) + 0.3, z + dz], [x + dx, Y(i) + 1.4, z + dz], [x - dx, Y(i) + 1.4, z - dz], [N[i][0] * q, 0, N[i][2] * q]);
        }
      }
      b.detail('high', (d) => {
        for (let i = 2; i < n - 1; i += 2) d.beam(M.rib, [inner[i][0], Y(i) - 0.5, inner[i][1]], [outer[i][0], Y(i) - 0.5, outer[i][1]], 0.12, 0.3);
      });
    }
  }
}

// ---- links between the halves, in the landmark frame
function links(b: MeshBuilder) {
  const z = O.z0;
  const B = sides(BRIDGE.x0, MID - z, BRIDGE.x1, MID + z);
  glazed(b, M.bridgeGlass, B.w, O.bridge0, O.bridge1); glazed(b, M.bridgeGlass, B.e, O.bridge0, O.bridge1, 0, CW, 0, B.e.len, 60);
  flat(b, M.roof, BRIDGE.x0, MID - z, BRIDGE.x1, MID + z, O.bridge1);
  flat(b, M.soffitHi, BRIDGE.x0, MID - z, BRIDGE.x1, MID + z, O.bridge0, true);
  if (b.lod < 2) for (const f of [B.w, B.e]) for (let y = O.bridge0; y <= O.bridge1 + 0.01; y += OF) sunshade(b, f, y, 0.9);

  const L = sides(LINK.x0, MID - z, LINK.x1, MID + z);
  for (const [f, id, doors] of [[L.w, 'link-w', [11, 24.6]], [L.e, 'link-e', [17.8]]] as const) {
    const o = b.near ? -LINK_INSET : 0;
    lobby(b, f, { u0: 0, u1: f.len, o, depth: 14, top: LINK.top, mezz: 5.2, doors: [...doors], kind: 'office', far: M.groundGlass, seed: id, bay: 2.2 });
    panel(b, M.stone, f, 0, f.len, -3, 0);
    if (b.lod < 2) slabOn(b, M.darkClad, f, 0, f.len, LINK.top - 0.4, LINK.top + 0.9, -0.4, 0.3, 'lr', true);
    if (b.near) {
      deck(b, M.soffit, f, 0, f.len, LINK.top, o, 0, true);
      deck(b, M.forecourt, f, 0, f.len, GROUND + 0.03, o, 0);
    }
  }
  flat(b, M.soil, LINK.x0, MID - z, LINK.x1, MID + z, LINK.top);
  if (b.lod < 2) {
    // Drop-off canopy on slim posts, with a lit fascia.
    const { x0, x1, y } = CANOPY, cz = CANOPY.z;
    const swap = remodels(b) ? T.oldA : T.keep;
    mark(swap, () => { b.box(M.canopy, [x0, y, MID - cz], [x1 + LINK_INSET, y + 0.6, MID + cz], { bottom: M.soffit }); });
    dropOff(b);
    if (b.near) mark(swap, () => { for (let s = -15; s <= 15; s += 1.5) b.box(M.beam, [x0 + 0.6, y - 0.22, MID + s - 0.06], [x1 + LINK_INSET, y, MID + s + 0.06], { top: false, bottom: true }); });
    if (b.near) {
      mark(swap, () => {
        b.box(M.darkM, [x0 - 0.08, y + 0.6, MID - cz - 0.08], [x1, y + 0.72, MID + cz + 0.08], { top: M.roof });
        flat(b, M.lampSoft, x0 + 0.3, MID - cz + 0.5, x0 + 0.45, MID + cz - 0.5, y - 0.02, true);
      });
      for (const s of [-13, -4.5, 4.5, 13]) {
        b.cylinder(M.darkM, x0 + 1, 0, MID + s, 0.15, y, 10, { top: false });
        mark(swap, () => { b.box(M.darkM, [x0 + 0.6, y - 0.18, MID + s - 0.08], [x1 + LINK_INSET, y, MID + s + 0.08], { top: false, bottom: true }); });
      }
      for (let s = -15; s <= 15; s += 2.5) if (Math.abs(s) > 4) b.cylinder(M.steel, x0 + 0.4, GROUND, MID + s, 0.1, 0.9, 8);
    }
  }

  const hz = R.z0 + 4;
  b.box(M.frameDark, [DECK.x0, DECK.y0, MID - hz], [DECK.x1, DECK.top, MID + hz], { top: M.deckWood, bottom: M.soffit });
  flat(b, M.pool, DECK.x0 + 4, MID - R.z0, DECK.x0 + 11, MID + R.z0, DECK.top + 0.1);
  if (b.lod < 2) {
    const D = sides(DECK.x0, MID - R.z0, DECK.x1, MID + R.z0);
    for (const f of [D.w, D.e]) {
      glazed(b, M.deckGlass, f, DECK.y0 + 0.6, DECK.top - 0.6, 0.1, 2);
      if (b.near) {
        for (let u = 0; u <= f.len + 0.01; u += f.len / 11) slabOn(b, M.frame, f, u - 0.08, u + 0.08, DECK.y0 + 0.6, DECK.top - 0.6, 0.1, 0.45, 'tb');
        panel(b, M.railGlass, f, 0, f.len, DECK.top, DECK.top + 1.2, -0.1);
        slabOn(b, M.steel, f, 0, f.len, DECK.top + 1.2, DECK.top + 1.28, -0.15, -0.05, 'lr');
      } else panel(b, M.paleSlab, f, 0, f.len, DECK.top, DECK.top + 1.0);
    }
    for (const x of [DECK.x0 + 1.5, DECK.x1 - 1.5]) for (const s of [-6, 6]) b.cylinder(M.homeColumn, x, -3, MID + s, 0.7, DECK.y0 + 3, b.pick(12, 6), { top: false });
    // Glazed canopy on a steel grid over the residences' drop-off.
    const y = 6.2, x0 = DECK.x1 - 0.5, x1 = 84.5, w = R.z0;
    if (b.near) {
      flat(b, M.clearUp, x0, MID - w, x1, MID + w, y + 0.35); flat(b, M.clearUp, x0, MID - w, x1, MID + w, y + 0.35, true);
      for (let i = 0; i <= 14; i++) { const s = -w + (2 * w * i) / 14; b.box(M.darkM, [x0, y, MID + s - 0.08], [x1, y + 0.4, MID + s + 0.08], { bottom: true }); }
      for (let i = 0; i <= 4; i++) { const x = x0 + ((x1 - x0) * i) / 4; b.box(M.darkM, [x - 0.08, y + 0.1, MID - w], [x + 0.08, y + 0.4, MID + w], { bottom: true }); }
      for (const s of [-8, -2.7, 2.7, 8]) flat(b, M.lampSoft, x0 + 0.5, MID + s - 0.06, x1 - 0.5, MID + s + 0.06, y - 0.02, true);
    } else b.box(M.canopy, [x0, y, MID - w], [x1, y + 0.35, MID + w], { bottom: true });
    for (const s of [-9, 9]) b.cylinder(M.homeColumn, x1 - 1.2, 0, MID + s, 0.6, y, b.pick(12, 6), { top: false });
  }
}

export default defineBuild({
  async build(b, lod) {
    await useMat(b);
    garden(b);
    links(b);
    for (const s of [1, -1]) {
      b.save().translate(0, 0, MID).scale(1, 1, s);
      b.shade({ phase: s > 0 ? 0 : 13 }, () => { officeTower(b, String(s)); homeTower(b, s > 0 ? 'park' : 'garden'); ribbons(b); });
      b.restore();
    }
    if (lod === 0) {
      const signs = SignAtlas.create([{ text: 'MARINA ONE', color: '#c8c4ba', heightM: 0.4, glow: 0.6, weight: 500 }]);
      if (signs) {
        signs.place(0, CANOPY.x0 - 0.05, CANOPY.y + 0.3, MID, Math.PI / 2, 8);
        b.add(signs.mesh());
      }
    }
  },
});
