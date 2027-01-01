import { defineBuild, ringEdges, rng, SignAtlas, type MeshBuilder, type Surf } from '../_kit/kit';
import type { Ring, Vec3 } from '../_kit/meta';
import { curtain, hall, lantern, lit, louvres, own as surf, ownOf, paving, screen } from './facade';
import { ANNEX_H, ANNEX_S, ANNEX_W, BEDS, CLEAR, FLOOR, LINK, LINK_H, LINK_LOUVRE, LINK_PIER, LINK_PIERS, LINK_RIBBON, NORTH as N, PIERS, PIER_Z, PLAZA, SOUTH as S, SOUTH_STEPS, WING_E, WING_E_H } from './layout';
import { orqTag } from './orq-mat';
import { face, ledge, panel, side, sides, type Side } from './shapes';

const CW = 1.5;
const UP: Vec3 = [0, 1, 0], DOWN: Vec3 = [0, -1, 0];

const office = { glass: 0x4a6e7a, frame: 0x6d7c80, reflect: 0.82, lit: 0.4, zone: 8, panes: 2, glow: 1.0, bay: 0.95 };
const frontGlass = curtain({ ...office, spandrel: 0.24, ledge: 1, mullion: 0.035, seed: 11 });
const sideGlass = curtain({ ...office, glass: 0x466a74, frame: 0x76868a, spandrel: 0.2, mullion: 0.06, major: 4, seed: 23 });
const southGlass = curtain({ ...office, glass: 0x45686e, frame: 0x5c6e72, spandrel: 0.22, mullion: 0.03, reflect: 0.85, seed: 31, zone: 8 });
const southScreen = curtain({ ...office, glass: 0x4a6e72, frame: 0x66787a, spandrel: 0.2, mullion: 0.04, reflect: 0.85, seed: 37, zone: 8 });
const stepGlass = curtain({ ...office, glass: 0x45686e, frame: 0x64767a, spandrel: 0.22, lit: 0.15, bay: 0.5, seed: 41 });
const reveal = surf({ color: 0x5d6e74, color2: 0x66757a, pattern: 'curtain', cell: [1.5, FLOOR], fill: [0.96, 0.9], coated: true, reflect: 0.6, variation: 0.1 });
const slot = orqTag(reveal, 2);
const crownN = lantern(N.top - 0.4 - N.crown, 3);
const crownS = lantern(S.top - S.crown, 2);

const lobbyGlass = { glass: 0x4c6266, frame: 0x4a5256, reflect: 0.55, always: true, lit: 1, depth: 9, spandrel: 0.2, glow: 0.6, day: 0.04, warm: 0xffc88c, cool: 0xffeed6, zone: 4, panes: 4, mullion: 0.04, bay: 1 };
const ground = curtain({ ...lobbyGlass, cell: [2.25, CLEAR], transom: 2.8, seed: 7 });
const arcade = curtain({ ...lobbyGlass, cell: [2.4, S.base], spandrel: 0.12, transom: 2.6, depth: 11, seed: 9, glow: 0.65 });
const shop = curtain({ ...lobbyGlass, cell: [2, CLEAR], spandrel: 0.3, transom: 3.2, seed: 13, glow: 0.5 });
const linkTop = curtain({ ...office, glass: 0x45686e, frame: 0x7a8688, cell: [1.8, LINK_H - LINK_LOUVRE], spandrel: 0.1, mullion: 0.04, lit: 0.6, zone: 5, panes: 3, glow: 0.9, seed: 17 });
const ribbon = curtain({ ...lobbyGlass, cell: [2.4, LINK_RIBBON - CLEAR], spandrel: 0.06, mullion: 0.025, glow: 1.1, depth: 12, seed: 19 });

const trim = surf({ color: 0x7c8a8e, metalness: 0.55, roughness: 0.4 });
const softTrim = surf({ color: 0x5e7074, metalness: 0.5, roughness: 0.45 });
const darkTrim = surf({ color: 0x3a4246, metalness: 0.5, roughness: 0.45 });
const spine = orqTag(surf({ color: 0x8a9294, pattern: 'panels', cell: [1.5, FLOOR], metalness: 0.5, roughness: 0.45, variation: 0.15 }), 3);
const roof = surf({ color: 0x66686b, pattern: 'concrete', grime: 0.5, variation: 0.5 });
const plant = ownOf(louvres(0x8a9092, 0x3a4042, { pitch: 0.4, cover: 0.55, metal: 0.5 }));
const parapet = surf({ color: 0x7a8688, pattern: 'panels', cell: [1.5, 3], metalness: 0.5, grime: 0.3 });
const cladding = { color: 0x8e8f8b, pattern: 'panels', cell: [3, 1.2], metalness: 0.2, roughness: 0.58, variation: 0.3, grime: 0.35 } as const;
const frame = lit(cladding, { mode: 'pools', spacing: 9, at: 0.5, reach: 4, k: 0.3, weather: 1, top: WING_E_H });
const plainFrame = lit(cladding, { mode: 'wash', k: 0, weather: 1, top: WING_E_H });
const vent = louvres(0x6e7274, 0x26292b, { pitch: 0.9, len: 5, cover: 0.35, jitter: 0.2, gaps: 0.15, vary: 0.4, seed: 4 });
const linkVent = screen(0xc4c6c4, 0x85888a);
const blade = surf({ color: 0x9a9c9c, metalness: 0.3, roughness: 0.5 });
const linkStone = lit({ color: 0xb0aa9e, pattern: 'stone', cell: [1.5, 0.9], roughness: 0.55, variation: 0.2, relief: 0.3, grime: 0.15 }, { mode: 'wash', at: CLEAR, reach: 2.5, k: 0.15 });
const finGlass = lit({ color: 0x8fb0a8, roughness: 0.12, metalness: 0.4, variation: 0.05 }, { mode: 'wash', at: CLEAR, reach: 1.5, k: 0.5, color: 0xd8f0e4 });
const glassSoffit = lit({ color: 0x9aa8a4, pattern: 'panels', cell: [1.5, 2.4], roughness: 0.3, wet: 0, variation: 0.1 }, { mode: 'grid', spacing: 3, k: 0.6, day: 0.1, color: 0xf2ead8 });
const shadeBand = orqTag(ownOf(louvres(0x333e45, 0x252d32, { pitch: 0.25, len: 6, cover: 0.6, metal: 0.15, vary: 0.1 })), 1);
const pier = lit({ color: 0x9a9a96, pattern: 'panels', cell: [1.2, 2.1], roughness: 0.4, metalness: 0.2, variation: 0.08, relief: 0.3, grime: 0.1, wet: 0.3 }, { mode: 'wash', at: S.base, reach: 3, k: 0.4 });
const stone = surf({ color: 0x86847f, pattern: 'tiles', cell: [1.5, 0.75], roughness: 0.6, variation: 0.15, relief: 0.4 });
const plaza = paving(0x8c8983, 0x5f5e5c);
const soffit = lit({ color: 0xa8a69e, pattern: 'panels', cell: [2, 2], wet: 0, variation: 0.1 }, { mode: 'grid', spacing: 4, k: 0.8, day: 0.12 });
const canopyTop = surf({ color: 0x6a7c80, color2: 0x7a8284, pattern: 'curtain', cell: [2, 2.5], fill: [0.96, 0.97], coated: true, reflect: 0.6 });
const soil = surf({ color: 0x3f5228, pattern: 'foliage', cell: [0.15, 0.15], relief: 0.6 });

const sidesOf = (r: Ring): Side[] => ringEdges(r).map((e) => side(e.a[0], e.a[1], e.b[0], e.b[1], e.n[0], e.n[1]));
const inward = (f: Side): Vec3 => [-f.out[0], 0, -f.out[2]];
const along = (f: Side, k = 1): Vec3 => { const a = f.p(0, 0), c = f.p(1, 0); return [(c[0] - a[0]) * k, 0, (c[2] - a[2]) * k]; };

/** Face with u scaled so whole cells fit. `v0` shifts v. */
function glazed(b: MeshBuilder, s: Surf, f: Side, y0: number, y1: number, o = 0, cw = CW, seed = 0, v0 = 0, u0 = 0, u1 = f.len) {
  const w = Math.max(1, Math.round((u1 - u0) / cw)) * cw;
  face(b, s, f.p(u0, y0, o), f.p(u1, y0, o), f.p(u1, y1, o), f.p(u0, y1, o), f.out, [seed, y0 - v0, seed + w, y1 - v0]);
}
const flat = (b: MeshBuilder, s: Surf, x0: number, z0: number, x1: number, z1: number, y: number, down = false) =>
  face(b, s, [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], down ? DOWN : UP, [x0, z0, x1, z1]);

/** Wall with one recessed opening. */
function framed(b: MeshBuilder, f: Side, skin: Surf, fill: Surf, y0: number, y1: number, u0: number, u1: number, a: number, c: number, depth: number) {
  panel(b, skin, f, 0, u0, y0, y1); panel(b, skin, f, u1, f.len, y0, y1);
  panel(b, skin, f, u0, u1, c, y1);
  if (a > y0) panel(b, skin, f, u0, u1, y0, a);
  const d = b.lod < 2 ? -depth : 0;
  b.shade({ ao: 0.85 }, () => panel(b, fill, f, u0, u1, a, c, d));
  if (d === 0) return;
  b.shade({ ao: 0.7 }, () => {
    face(b, plainFrame, f.p(u0, a, 0), f.p(u0, a, d), f.p(u0, c, d), f.p(u0, c, 0), along(f));
    face(b, plainFrame, f.p(u1, a, 0), f.p(u1, a, d), f.p(u1, c, d), f.p(u1, c, 0), along(f, -1));
    face(b, plainFrame, f.p(u0, c, 0), f.p(u1, c, 0), f.p(u1, c, d), f.p(u0, c, d), DOWN);
    face(b, plainFrame, f.p(u0, a, 0), f.p(u1, a, 0), f.p(u1, a, d), f.p(u0, a, d), UP);
  });
}

function canopy(b: MeshBuilder, f: Side, u0: number, u1: number, y: number, depth: number, h = 0.22) {
  face(b, canopyTop, f.p(u0, y + h, 0), f.p(u1, y + h, 0), f.p(u1, y + h, depth), f.p(u0, y + h, depth), UP);
  face(b, soffit, f.p(u0, y, 0), f.p(u1, y, 0), f.p(u1, y, depth), f.p(u0, y, depth), DOWN, [u0, 2 - depth / 2, u1, 2 + depth / 2]);
  panel(b, darkTrim, f, u0, u1, y, y + h, depth);
  face(b, darkTrim, f.p(u0, y, 0), f.p(u0, y, depth), f.p(u0, y + h, depth), f.p(u0, y + h, 0), along(f, -1));
  face(b, darkTrim, f.p(u1, y, 0), f.p(u1, y, depth), f.p(u1, y + h, depth), f.p(u1, y + h, 0), along(f));
  if (b.near) {
    const n = Math.max(1, Math.round((u1 - u0) / 4));
    for (let i = 1; i < n; i++) { const u = u0 + ((u1 - u0) * i) / n; b.beam(darkTrim, f.p(u, y - 0.06, 0), f.p(u, y - 0.06, depth), 0.08, 0.14); }
  }
}

/** Slim vertical fins standing off a face. */
function fins(b: MeshBuilder, s: Surf, f: Side, y0: number, y1: number, step: number, w: number, d: number) {
  const n = Math.max(1, Math.round(f.len / step));
  for (let i = 1; i < n; i++) { const u = (f.len * i) / n; ledge(b, s, f, u - w / 2, u + w / 2, y0, y1 - y0, d, true); }
}

function northTower(b: MeshBuilder) {
  const { hw } = N;
  const sh = sides(-hw, N.front, hw, N.slot);
  const ao = (_x: number, y: number) => Math.min(1, 0.8 + y / 200);
  b.shade({ ao }, () => {
    glazed(b, frontGlass, sh.n, N.lobby, N.crown);
    glazed(b, sideGlass, sh.w, N.lobby, N.crown, 0, CW, 30); glazed(b, sideGlass, sh.e, N.lobby, N.crown, 0, CW, 60);
  });
  for (const f of [sh.n, sh.e, sh.w]) {
    glazed(b, crownN, f, N.crown, N.top - 0.4, 0, CW, 0, N.crown);
    panel(b, trim, f, 0, f.len, N.top - 0.4, N.top);
  }
  panel(b, parapet, sh.s, 0, sh.s.len, N.roof - 4, N.top);
  flat(b, roof, -hw, N.front, hw, N.slot, N.top);
  // Inner returns of the screen above the lobby.
  for (const sx of [-1, 1]) face(b, reveal, [sx * hw, N.lobby, N.slot], [sx * (hw - 2.5), N.lobby, N.slot], [sx * (hw - 2.5), N.roof - 4, N.slot], [sx * hw, N.roof - 4, N.slot], [0, 0, 1], [0, N.lobby, 3, N.roof - 4]);

  // Reveal between screen and body, with a pale spine.
  b.shade({ ao: 0.85 }, () => b.box(slot, [-hw + 2.5, N.lobby, N.slot], [hw - 2.5, N.roof - 4, N.body], { top: roof, fit: true }));
  if (b.lod < 2) for (const sx of [-1, 1]) b.box(spine, [sx > 0 ? hw - 2.7 : -hw + 2, -3, N.slot + 1], [sx > 0 ? hw - 2 : -hw + 2.7, N.roof - 2, N.body - 1]);

  // Lobby: the hall is traced behind a single glazed skin.
  const cols = b.lod === 0;
  face(b, hall(0, cols), [hw, 0, N.front], [-hw, 0, N.front], [-hw, N.lobby, N.front], [hw, N.lobby, N.front], [0, 0, -1], [hw, 0, -hw, N.lobby]);
  for (const sx of [1, -1]) face(b, hall(sx > 0 ? 1 : 2, cols), [sx * hw, 0, N.front], [sx * hw, 0, N.body], [sx * hw, N.lobby, N.body], [sx * hw, N.lobby, N.front], [sx, 0, 0], [0, 0, N.body - N.front, N.lobby]);
  b.box(stone, [-hw, -3, N.front], [hw, 0, N.body], { top: false });
  if (b.near) {
    for (let x = -hw; x <= hw; x += 2) b.box(darkTrim, [x - 0.035, 0, N.front - 0.2], [x + 0.035, N.lobby, N.front], { top: false });
    for (let y = FLOOR; y < N.lobby - 1; y += FLOOR) ledge(b, darkTrim, sh.n, 0, sh.n.len, y - 0.05, 0.1, 0.1);
    // Entrance portals.
    for (const x of [-12, 0, 12]) {
      b.box(darkTrim, [x - 2, 0, N.front - 0.5], [x - 1.8, 3.4, N.front]); b.box(darkTrim, [x + 1.8, 0, N.front - 0.5], [x + 2, 3.4, N.front]);
      b.box(darkTrim, [x - 2, 3.4, N.front - 0.5], [x + 2, 3.7, N.front], { bottom: true });
    }
  }
  if (b.lod < 2) canopy(b, sh.n, 1, sh.n.len - 1, 6.2, 2.6, 0.35);

  // Shading ledges on every floor of the front screen.
  if (b.lod === 0) for (let y = N.lobby; y <= N.crown + 0.01; y += FLOOR) ledge(b, trim, sh.n, 0, sh.n.len, y - 0.08, 0.14, 0.45);

  // Main body.
  const bd = sides(-hw, N.body, hw, N.back);
  for (const [i, f] of [bd.s, bd.w, bd.e].entries()) {
    b.shade({ phase: 3 + i * 5, ao }, () => glazed(b, sideGlass, f, b.lod < 2 && i < 2 ? CLEAR : -3, N.roof));
    if (b.lod === 0) fins(b, trim, f, i < 2 ? CLEAR : WING_E_H, N.roof, 6, 0.1, 0.18);
  }
  panel(b, parapet, bd.n, 0, bd.n.len, N.roof - 4, N.roof);
  flat(b, roof, -hw, N.body, hw, N.back, N.roof);
  if (b.lod < 2) {
    b.box(plant, [-16, N.roof, -8], [16, N.roof + 2.5, 6], { top: roof });
    b.box(trim, [-hw, N.roof, N.body], [hw, N.roof + 0.3, N.body + 0.3]);
    b.box(trim, [-hw, N.roof, N.back - 0.3], [hw, N.roof + 0.3, N.back]);
    if (b.near) {
      const r = rng('orq-roof');
      for (let i = 0; i < 8; i++) b.block(plainFrame, -13 + i * 3.7, N.roof + 2.5, -4 + r() * 7, 2.6, 1.2, 2.6, { bevel: 0.1 });
    }
    for (const f of [bd.s, bd.w]) {
      panel(b, stone, f, 0, f.len, -3, 0);
      glazed(b, ground, f, 0, CLEAR, 0, 2.25, 18);
      if (b.near) {
        const n = Math.round(f.len / 9);
        for (let i = 0; i <= n; i++) { const u = Math.min(f.len - 0.4, Math.max(0.4, (f.len * i) / n)); ledge(b, pier, f, u - 0.4, u + 0.4, 0, CLEAR, 0.35, true); }
        ledge(b, darkTrim, f, 0, f.len, CLEAR - 0.3, 0.5, 0.4);
      }
    }
  }
}

function southTower(b: MeshBuilder) {
  const { hw, hd } = S, z0 = -hd, z1 = z0 + S.screen, z2 = z1 + S.slot;
  const sc = sides(-hw, z0, hw, z1);
  const ao = (_x: number, y: number) => Math.min(1, 0.8 + y / 100);
  b.shade({ ao }, () => {
    glazed(b, southScreen, sc.n, S.base, S.crown);
    glazed(b, southScreen, sc.w, S.base, S.crown, 0, CW, 90); glazed(b, southScreen, sc.e, S.base, S.crown, 0, CW, 45);
  });
  for (const f of [sc.n, sc.w, sc.e]) glazed(b, crownS, f, S.crown, S.top, 0, CW, 0, S.crown);
  b.shade({ glow: 0.6 }, () => glazed(b, crownS, sc.s, S.crown, S.top, 0, CW, 0, S.crown));
  panel(b, parapet, sc.s, 0, sc.s.len, S.roof - 1, S.crown);
  flat(b, roof, -hw, z0, hw, z1, S.top);
  flat(b, soffit, -hw, z0, hw, z1, S.base, true);
  if (b.lod === 0) fins(b, softTrim, sc.n, S.base, S.crown, 3, 0.05, 0.12);

  // Recessed colonnade under the screen.
  const recess = side(hw, z1, -hw, z1, 0, -1);
  glazed(b, arcade, recess, 0, S.base, 0, 2.4);
  panel(b, stone, recess, 0, recess.len, -3, 0);
  if (b.lod < 2) for (const x of PIERS) {
    b.block(pier, x, -3, PIER_Z, 0.8, S.base + 3, 0.8);
    if (b.near) b.block(darkTrim, x, 0, PIER_Z, 0.86, 0.3, 0.86);
  }
  if (b.lod < 2) canopy(b, sc.n, 29, 41, 5.4, 2.6);
  if (b.near) {
    // Mullions and a door-head transom on the recessed glazing.
    const n = Math.round(recess.len / 2.4);
    for (let i = 1; i < n; i++) { const u = (recess.len * i) / n; ledge(b, darkTrim, recess, u - 0.035, u + 0.035, 0.5, S.base - 1, 0.08, true); }
    ledge(b, darkTrim, recess, 0, recess.len, 2.55, 0.12, 0.12);
    for (const x of [-9.6, 9.6]) {
      b.box(darkTrim, [x - 1.3, 0.4, z1 - 0.3], [x - 1.15, 3, z1]); b.box(darkTrim, [x + 1.15, 0.4, z1 - 0.3], [x + 1.3, 3, z1]);
      b.box(darkTrim, [x - 1.3, 3, z1 - 0.3], [x + 1.3, 3.25, z1], { bottom: true });
    }
  }

  b.shade({ ao: 0.9 }, () => b.box(slot, [-hw + 0.5, -3, z1], [hw - 0.5, S.roof, z2], { top: roof }));

  // Body.
  const bd = sides(-hw, z2, hw, hd);
  for (const [i, f] of [bd.w, bd.e, bd.s].entries()) b.shade({ phase: 2 + i * 7, ao }, () => glazed(b, southGlass, f, -3, S.roof));
  // Broad shading bands on the lower floors.
  for (let k = 5; k < 12; k++) {
    const y = k * FLOOR + 2.2;
    for (const [f, u0] of [[bd.w, 14], [bd.s, 0.3]] as const) {
      if (b.near) ledge(b, shadeBand, f, u0, f.len - 0.3, y, 1.9, 0.15, true);
      else panel(b, shadeBand, f, u0, f.len - 0.3, y, y + 1.9, 0.15);
    }
  }
  flat(b, roof, -hw, z2, hw, hd, S.roof);
  // Stepped inset block behind the screen.
  SOUTH_STEPS.forEach(([x0, a, x1, c, top], i) => {
    const y0 = i === 1 ? SOUTH_STEPS[0][4] : S.roof;
    const st = sides(x0, a, x1, c);
    for (const f of [st.n, st.s, st.w, st.e]) {
      if (i < 2) glazed(b, stepGlass, f, y0, top, 0, CW, i * 12);
      else panel(b, plant, f, 0, f.len, y0, top);
    }
    flat(b, roof, x0, a, x1, c, top);
  });
  if (b.lod < 2) {
    b.box(parapet, [-hw, S.roof, hd - 0.3], [hw, S.roof + 1, hd]);
    b.box(parapet, [hw - 0.3, S.roof, z2], [hw, S.roof + 1, hd]);
    b.box(parapet, [-hw, S.roof, z2], [-hw + 0.3, S.roof + 1, 8]);
    b.box(parapet, [-hw, S.roof, 18], [-hw + 0.3, S.roof + 1, hd]);
  }
}

function annexe(b: MeshBuilder, r: readonly [number, number, number, number], exposed: ('w' | 's' | 'n' | 'e')[]) {
  const [x0, z0, x1, z1] = r;
  const f = sides(x0, z0, x1, z1);
  for (const k of exposed) {
    const s = f[k];
    glazed(b, shop, s, 0, CLEAR, 0, 2, x0);
    panel(b, stone, s, 0, s.len, -3, 0);
    if (s.len > 16) {
      framed(b, s, frame, vent, CLEAR, ANNEX_H, 3, s.len - 3, CLEAR + 1.2, ANNEX_H - 4.5, 0.8);
      if (b.lod < 2) canopy(b, s, 2, s.len - 2, CLEAR - 1.2, 2.2);
    } else panel(b, frame, s, 0, s.len, CLEAR, ANNEX_H);
    if (b.near) {
      const n = Math.max(1, Math.round(s.len / 10));
      for (let i = 0; i <= n; i++) { const u = Math.min(s.len - 0.4, Math.max(0.4, (s.len * i) / n)); ledge(b, pier, s, u - 0.4, u + 0.4, 0, CLEAR, 0.3, true); }
    }
  }
  flat(b, roof, x0, z0, x1, z1, ANNEX_H);
}

/** Podium wall divided into recessed bays between clad piers. */
function bays(b: MeshBuilder, f: Side) {
  const n = Math.max(2, Math.round(f.len / 7.5)), bw = f.len / n, pw = 1.6;
  const a = 3, c = WING_E_H - 5, d = b.lod < 2 ? -0.9 : 0;
  panel(b, frame, f, 0, f.len, -3, a);
  panel(b, frame, f, 0, f.len, c, WING_E_H);
  for (let i = 0; i < n; i++) {
    const u0 = i * bw + pw / 2 + (i === 0 ? pw / 2 : 0), u1 = (i + 1) * bw - pw / 2 - (i === n - 1 ? pw / 2 : 0);
    panel(b, frame, f, i * bw, u0, a, c); panel(b, frame, f, u1, (i + 1) * bw, a, c);
    b.shade({ ao: 0.8 }, () => panel(b, i % 2 ? reveal : vent, f, u0, u1, a, c, d));
    if (d === 0) continue;
    b.shade({ ao: 0.7 }, () => {
      face(b, plainFrame, f.p(u0, a, 0), f.p(u0, a, d), f.p(u0, c, d), f.p(u0, c, 0), along(f));
      face(b, plainFrame, f.p(u1, a, 0), f.p(u1, a, d), f.p(u1, c, d), f.p(u1, c, 0), along(f, -1));
      face(b, plainFrame, f.p(u0, c, 0), f.p(u1, c, 0), f.p(u1, c, d), f.p(u0, c, d), DOWN);
      face(b, plainFrame, f.p(u0, a, 0), f.p(u1, a, 0), f.p(u1, a, d), f.p(u0, a, d), UP);
    });
    if (b.near) {
      const back: Side = { ...f, p: (u, y, o = 0) => f.p(u, y, o + d) };
      for (const y of [8.5, 13.5]) ledge(b, plainFrame, back, u0, u1, y, 0.5, 0.6);
    }
  }
  if (b.near) {
    ledge(b, darkTrim, f, 0, f.len, -0.5, 1.3, 0.06);
    ledge(b, plainFrame, f, 0, f.len, WING_E_H - 0.5, 0.5, 0.12, true);
  }
}

function eastWing(b: MeshBuilder) {
  for (const f of sidesOf(WING_E)) {
    const mid = f.p(f.len / 2, 0);
    if (mid[0] < N.hw && mid[2] < N.back) continue;
    if (f.out[0] > 0.9) framed(b, f, frame, vent, -3, WING_E_H, 4.5, f.len - 4.5, 3, WING_E_H - 5, 1);
    else if (f.out[2] < -0.9) framed(b, f, frame, vent, -3, WING_E_H, 2, f.len, 3, WING_E_H - 5, 0.6);
    else if (f.len > 12) bays(b, f);
    else panel(b, frame, f, 0, f.len, -3, WING_E_H);
  }
  b.cap(roof, WING_E, WING_E_H);
  if (b.lod < 2) for (const f of sidesOf(WING_E)) {
    const mid = f.p(f.len / 2, 0);
    if (mid[0] < N.hw && mid[2] < N.back) continue;
    face(b, plainFrame, f.p(0, WING_E_H, -0.4), f.p(f.len, WING_E_H, -0.4), f.p(f.len, WING_E_H + 0.8, -0.4), f.p(0, WING_E_H + 0.8, -0.4), inward(f));
    panel(b, plainFrame, f, 0, f.len, WING_E_H, WING_E_H + 0.8);
    face(b, plainFrame, f.p(0, WING_E_H + 0.8, 0), f.p(f.len, WING_E_H + 0.8, 0), f.p(f.len, WING_E_H + 0.8, -0.4), f.p(0, WING_E_H + 0.8, -0.4), UP);
  }
}

function link(b: MeshBuilder) {
  b.cap(roof, LINK, LINK_H);
  b.cap(soffit, LINK, CLEAR, true);
  const r = rng('orq-link');
  for (const f of sidesOf(LINK)) {
    if (Math.abs(f.out[2]) < 0.6) continue;
    glazed(b, ribbon, f, CLEAR, LINK_RIBBON, 0, 2.4, 0, CLEAR);
    panel(b, linkVent, f, 0, f.len, LINK_RIBBON, LINK_LOUVRE);
    glazed(b, linkTop, f, LINK_LOUVRE, LINK_H, 0, 1.8, 0, LINK_LOUVRE);
    if (b.lod === 2) continue;
    glassCanopy(b, f, 0.6, f.len - 0.6, CLEAR, 2.4);
    ledge(b, darkTrim, f, 0, f.len, LINK_RIBBON - 0.1, 0.25, 0.3);
    ledge(b, trim, f, 0, f.len, LINK_LOUVRE - 0.15, 0.3, 0.3);
    ledge(b, trim, f, 0, f.len, LINK_H - 0.3, 0.4, 0.15);
    // Occasional deeper blades over the mesh.
    if (b.near) for (let y = Math.ceil(LINK_RIBBON); y < LINK_LOUVRE - 0.3; y += 1) {
      for (let u = 0; u < f.len - 0.5;) {
        const len = Math.min(f.len - u, 3 + Math.floor(r() * 4) * 1.5);
        if (r() > 0.7) ledge(b, blade, f, u, u + len, y, 0.06, 0.4, true);
        u += len;
      }
    }
    b.detail('high', (d) => {
      for (let u = 1.5; u < f.len - 0.5; u += 1.5) ledge(d, softTrim, f, u - 0.03, u + 0.03, LINK_RIBBON + 0.15, LINK_LOUVRE - LINK_RIBBON - 0.3, 0.08);
    });
  }
  if (b.lod < 2) for (const [x, z, rot] of LINK_PIERS) {
    b.block(linkStone, x, -0.5, z, LINK_PIER, LINK_RIBBON + 0.5, LINK_PIER, { rotY: rot, ...(b.near ? { bevel: 0.05 } : {}) });
    if (b.near) b.block(darkTrim, x, 0, z, LINK_PIER + 0.04, 0.35, LINK_PIER + 0.04, { rotY: rot });
  }
}

/** Glass canopy carried on glass fins with steel shoes. */
function glassCanopy(b: MeshBuilder, f: Side, u0: number, u1: number, y: number, depth: number) {
  const h = 0.08;
  face(b, canopyTop, f.p(u0, y + h, 0), f.p(u1, y + h, 0), f.p(u1, y + h, depth), f.p(u0, y + h, depth), UP);
  face(b, glassSoffit, f.p(u0, y, 0), f.p(u1, y, 0), f.p(u1, y, depth), f.p(u0, y, depth), DOWN, [u0, 1.5 - depth / 2, u1, 1.5 + depth / 2]);
  panel(b, finGlass, f, u0, u1, y, y + h, depth);
  const n = Math.max(1, Math.round((u1 - u0) / (b.near ? 1.5 : 4.5)));
  for (let i = 0; i <= n; i++) {
    const u = u0 + ((u1 - u0) * i) / n;
    for (const k of [-1, 1]) face(b, finGlass, f.p(u + k * 0.03, y - 0.45, 0), f.p(u + k * 0.03, y - 0.2, depth), f.p(u + k * 0.03, y, depth), f.p(u + k * 0.03, y, 0), along(f, k));
    if (!b.near) continue;
    face(b, finGlass, f.p(u - 0.03, y - 0.45, 0), f.p(u + 0.03, y - 0.45, 0), f.p(u + 0.03, y - 0.2, depth), f.p(u - 0.03, y - 0.2, depth), DOWN);
    panel(b, finGlass, f, u - 0.03, u + 0.03, y - 0.2, y, depth);
    b.beam(trim, f.p(u, y + 0.12, 0), f.p(u, y + 0.12, 0.5), 0.16, 0.12, true);
  }
}

export default defineBuild({
  build(b, lod) {
    northTower(b);
    b.at(S.cx, 0, S.cz, S.rot, () => {
      annexe(b, ANNEX_W, ['w', 'n']);
      annexe(b, [-24.5, ANNEX_S[1], ANNEX_S[2], ANNEX_S[3]], ['e']);
      const back = side(ANNEX_S[0], ANNEX_S[3], ANNEX_S[2], ANNEX_S[3], 0, 1);
      glazed(b, shop, back, 0, CLEAR, 0, 2);
      panel(b, stone, back, 0, back.len, -3, 0);
      framed(b, back, frame, vent, CLEAR, ANNEX_H, 3, back.len - 3, CLEAR + 1.2, ANNEX_H - 4.5, 0.8);
      if (lod < 2) canopy(b, back, 2, back.len - 2, CLEAR - 1.2, 2.2);
      southTower(b);
      const shopFront = side(29, 16, 29, -8, 1, 0);
      glazed(b, ground, shopFront, 0, CLEAR, 0, 2.25, 40);
      panel(b, stone, shopFront, 0, shopFront.len, -3, 0);
      for (const z of [-8, 16]) face(b, pier, [25, -3, z], [29, -3, z], [29, CLEAR, z], [25, CLEAR, z], [0, 0, z > 0 ? 1 : -1], [0, -3, 4, CLEAR]);
    });
    b.extrude(stone, PLAZA, -3, 0.05, { top: plaza });
    eastWing(b);
    link(b);
    if (lod < 2) {
      // Drop-off canopy on the rear of the North Tower.
      canopy(b, side(-26, N.back, 0, N.back, 0, 1), 2, 24, 7.6, 6, 0.3);
      for (const [ax, az, bx, bz] of BEDS) {
        const len = Math.hypot(bx - ax, bz - az);
        b.at((ax + bx) / 2, 0, (az + bz) / 2, Math.atan2(-(bz - az), bx - ax), () => {
          b.block(stone, 0, -0.5, 0, len + 1, 0.9, 2.2, { top: soil });
        });
      }
    }
    if (lod === 0) {
      const signs = SignAtlas.create([{ text: 'ONE RAFFLES QUAY', color: '#b9b6ae', heightM: 0.24, glow: 0.5, weight: 500 }]);
      if (signs) {
        signs.place(0, 0, 6.37, N.front - 2.63, 0, 6);
        b.add(signs.mesh());
      }
    }
  },
});
