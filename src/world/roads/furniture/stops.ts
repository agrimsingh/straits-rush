import { hash } from '../kit/geom';
import type { Lod } from '../kit/layer';
import type { MeshBuilder } from '../kit/mesh';
import { adPx, AD_COUNT, bannerPx, FIXED, signUv, svcPx, uvOf } from './atlas-cells';
import { TAXI_BOARD } from './models';
import type { Item } from './plan';
import { back, bar, bevel, card, extrudeX, front, over, panel, side, slab, under, walls } from './shape';
import { BAY, columnZ, SHELTER_ROOF as H, SHELTER_SETBACK } from './specs';

// Bus shelters and stop poles. Local -Z faces the road and local +X points upstream.

/** Night emission of custom-channel faces. */
export const LIT = 1.3, PRINTED = 0.1;

const STEEL = 0x9ea4a8, DARK = 0x4a4f54, FASCIA = 0x4f7386;

/** Double-sided lightbox across the roof end, facing along X. */
function adBox(m: MeshBuilder, t: MeshBuilder | null, x: number, z: number, lod: Lod, ad: number, frame: number) {
  const w = 1.32, h = 1.9, y = 0.35;
  m.use('paint', frame);
  if (lod === 0) {
    bevel(m, x, y - 0.08, z, 0.22, h + 0.16, w + 0.14, 0.02);
    under(m, x, y - 0.08, z, 0.22, w + 0.14);
    m.use('steelDark'); m.box(x, -0.1, z, 0.14, y, 0.7); m.box(x, 0, z, 0.24, 0.05, 0.84);
    // dark gasket around each poster
    for (const s of [1, -1] as const) side(m, x + s * 0.113, y - 0.03, z, w + 0.06, h + 0.06, s);
  } else walls(m, x, 0.2, z, 0.2, 2.1, w + 0.1);
  for (const s of [1, -1]) {
    if (t) { t.use(0, 0xffffff, 1, LIT); card(t, x + s * 0.118, y, z, w, h, 0, -s, uvOf(adPx(ad + (s > 0 ? 0 : 1)))); }
    else { m.use('nightGlow', [0x8fc0d8, 0xe8a060, 0x90c890][ad % 3], 1, 0.7); side(m, x + s * 0.105, y, z, w, h, s as 1 | -1); }
  }
}

function seat(m: MeshBuilder, x: number, z: number, wood: boolean, fine: boolean, len = 1.8) {
  if (wood) m.use('timber', 0xe8d8c8); else m.use('aluminium', 0xb8bcbe);
  if (fine) {
    // slatted seat with a low backrest
    for (let i = 0; i < 4; i++) { over(m, x, 0.46, z - 0.15 + i * 0.1, len, 0.085); front(m, x, 0.42, z - 0.1925 + i * 0.1, len, 0.04); }
    under(m, x, 0.42, z, len, 0.38);
    for (const y of [0.62, 0.76]) { panel(m, x, y, z + 0.2, len, 0.1); over(m, x, y + 0.1, z + 0.2, len, 0.03); }
    m.use('steelDark');
    for (const s of [-0.65, 0.65]) { m.box(x + s, 0, z, 0.05, 0.42, 0.08); m.box(x + s, 0.02, z, 0.08, 0.03, 0.4); walls(m, x + s, 0.42, z + 0.22, 0.04, 0.42, 0.03); }
    for (const s of [-0.3, 0.3]) { m.box(x + s, 0.62, z, 0.04, 0.03, 0.32, true); m.box(x + s, 0.46, z - 0.12, 0.03, 0.16, 0.03); }
    return;
  }
  m.box(x, 0.41, z, len, 0.05, 0.38, true);
  m.use('steelDark');
  for (const s of [-0.65, 0.65]) m.box(x + s, 0, z, 0.06, 0.41, 0.3);
  for (const s of [-0.3, 0.3]) { side(m, x + s, 0.46, z, 0.3, 0.18, 1); side(m, x + s, 0.46, z, 0.3, 0.18, -1); }
}

/** Column bending forward into a tapered cantilever. */
function cantilever(m: MeshBuilder, x: number, cz: number, front: number, top: number, w = 0.18) {
  m.box(x, -0.3, cz, w, top - 0.45 + 0.3, 0.24);
  bar(m, [x, top - 0.55, cz], [x, top - 0.12, cz - 0.45], w, 0.22);
  // tapered arm
  const A = (sx: number) => [x + sx * w / 2, top, cz + 0.12], B = (sx: number) => [x + sx * w / 2, top, front], C = (sx: number) => [x + sx * w / 2, top - 0.1, front], D = (sx: number) => [x + sx * w / 2, top - 0.28, cz + 0.12];
  m.quad(C(1), D(1), A(1), B(1)); m.quad(D(-1), C(-1), B(-1), A(-1));
  m.quad(C(-1), C(1), D(1), D(-1)); m.quad(C(1), C(-1), B(-1), B(1)); m.quad(D(-1), D(1), A(1), A(-1));
}

/**
 * Draw a shelter. Builders are already placed. `detail` receives small shadowless parts,
 * `t` the textured faces. `low` drops a few trimmings on crowded tiles.
 */
export function buildShelter(m: MeshBuilder, detail: MeshBuilder, t: MeshBuilder | null, it: Item, lod: Lod, low: boolean) {
  const len = it.len!, D = it.depth!, style = it.style!, x0 = -len / 2, x1 = len / 2, z0 = -D / 2, z1 = D / 2;
  const cz = columnZ(style, D), bays = Math.round(len / BAY);
  // close-up trimmings; long shelters keep to the prop budget
  const fine = !low && bays <= (style === 'timber' ? 4 : style === 'tshape' ? 7 : 6);
  const ad = Math.floor(hash(it.seed, 3) * AD_COUNT);
  const frame = style === 'timber' ? DARK : style === 'pitched' ? 0x8f9694 : STEEL;

  if (lod === 2) {
    m.use('roofing', 0xc8c8c8); over(m, 0, H + 0.25, 0, len, D);
    return;
  }
  if (lod === 1) {
    m.use(style === 'pitched' ? 'roofing' : 'paint', style === 'timber' ? DARK : style === 'pitched' ? 0x7fa8a0 : 0xb8bcc0);
    if (style === 'pitched') slab(m, [[z0, H], [0, H + 0.6], [z1, H]], 0.12, x0, x1, () => {}, () => {}, () => {});
    else m.box(0, H, 0, len, 0.3, D, true);
    m.use('paint', frame);
    for (let i = 0; i <= bays; i += bays > 4 ? 2 : 1) walls(m, x0 + 0.3 + (i / bays) * (len - 0.6), -0.2, cz, 0.2, H + 0.2, 0.22);
    adBox(m, null, x1 - 0.6, 0, 1, ad, frame);
    m.use('nightGlow', 0xfff0dc, 1, 1.8); under(m, 0, H - 0.22, -0.2, len - 1, 0.25);
    return;
  }

  // paving from the kerb to the back of the shelter
  const p0 = z0 - SHELTER_SETBACK + 0.2, p1 = z1 + 0.5;
  detail.use(style === 'modern' || style === 'timber' ? 'granite' : 'pavers', 0xc4c0ba);
  over(detail, 0, 0.025, (p0 + p1) / 2, len + 0.8, p1 - p0);
  detail.use((style === 'modern' || style === 'timber') ? 'granite' : 'concrete', 0xa8a49e, 0.8);
  back(detail, 0, -0.35, p1, len + 0.8, 0.375);
  side(detail, x1 + 0.4, -0.35, (p0 + p1) / 2, p1 - p0, 0.375, 1); side(detail, x0 - 0.4, -0.35, (p0 + p1) / 2, p1 - p0, 0.375, -1);
  // strip marking the boarding edge
  detail.use('tactile', 0xe0d0a0); over(detail, 0, 0.03, p0 + 0.3, len, 0.3);

  const from = m.vertexCount;
  const cols: number[] = [];
  const step = style === 'modern' && bays >= 4 ? 2 : 1;
  for (let i = 0; i <= bays; i += step) cols.push(x0 + 0.35 + (i / bays) * (len - 0.7));
  if ((bays % step) !== 0) cols.push(x1 - 0.35);

  if (style === 'modern') {
    // deep-fascia flat canopy on L columns
    m.use('paint', frame);
    for (const x of cols) cantilever(m, x, cz, z0 + 0.1, H);
    m.groundAO(from, 0, 1.2, 0.6);
    const planted = !low && hash(it.seed, 5) < 0.5 && D > 2.2;
    slab(m, [[z0, H + 0.34], [z1, H + 0.3]], 0.3, x0, x1,
      () => (planted ? m.use('hedge') : m.use('roofing', 0xb0b4b4)), () => m.use('paint', 0xd8d8d4, 0.85), () => m.use('paint', 0x7c8388));
    m.use('paint', 0x9aa0a4);
    m.box(0, H - 0.12, cz, len - 0.4, 0.14, 0.2);
    if (!low) for (let x = x0 + 1.5; x < x1 - 0.5; x += 3) { m.use('paint', 0xa8acae, 0.8); m.box(x, H - 0.06, 0, 0.06, 0.08, D - 0.2, true); }
    if (fine) {
      // fascia joints, a drip lip and a shadow line
      detail.use('paint', 0x3c4246); front(detail, 0, H + 0.04, z0 - 0.004, len, 0.05);
      detail.use('paint', 0x5a6066); for (let x = x0 + 1.5; x < x1 - 0.1; x += 1.5) front(detail, x, H + 0.09, z0 - 0.004, 0.02, 0.25);
      detail.use('aluminium', 0xc8ccce); front(detail, 0, H + 0.3, z0 - 0.006, len, 0.04);
      // soffit panel joints and housings for the lights
      detail.use('paint', 0x8c8e8c, 0.8); for (const zz of [-D / 4, D / 4]) under(detail, 0, H + 0.04 - (0.04 * (zz + D / 2)) / D - 0.006, zz, len - 0.1, 0.02);
      detail.use('steelDark');
      for (let i = 0; i < bays; i++) under(detail, x0 + (i + 0.5) * BAY, H + 0.04 - (0.04 * (D / 2 - 0.45)) / D - 0.006, -0.45, 1.6, 0.2);
      // downpipe on the end column
      detail.use('paint', 0x7c8388); detail.cyl(cols[0] + 0.14, 0, cz + 0.05, 0.04, 0.04, H - 0.1, 6, false);
    }
    m.use('nightGlow', 0xfff1de, 1, 3);
    for (let i = 0; i < bays; i++) under(m, x0 + (i + 0.5) * BAY, H + 0.04 - (0.04 * (D / 2 - 0.45)) / D - 0.01, -0.45, 1.5, 0.12);
  } else if (style === 'tshape') {
    // central columns with a deep beam and sloping wings both ways
    m.use('paint', frame);
    for (const x of cols) {
      m.cyl(x, -0.3, cz, 0.1, 0.1, H + 0.2, 8, false);
      bar(m, [x, H - 0.3, cz], [x, H + 0.18, z0 + 0.15], 0.1, 0.12);
      bar(m, [x, H - 0.3, cz], [x, H + 0.08, z1 - 0.1], 0.1, 0.12);
    }
    m.groundAO(from, 0, 1.2, 0.6);
    m.use('paint', 0x90969a, 0.9); m.box(0, H - 0.42, cz, len - 0.3, 0.42, 0.3, true);
    slab(m, [[z0, H + 0.36], [cz, H + 0.12], [z1, H + 0.24]], 0.1, x0, x1, () => m.use('roofing', 0xb8bcbc), () => m.use('paint', 0xcfd0cc, 0.85), () => m.use('paint', 0x84898c));
    m.use('nightGlow', 0xfff1de, 1, 3);
    for (let i = 0; i < bays; i++) { m.box(x0 + (i + 0.5) * BAY, H - 0.26, cz - 0.16, 1.3, 0.1, 0.05, true); }
  } else if (style === 'pitched') {
    // older pitched metal roof on round posts
    const ridge = H + 0.55;
    m.use('paintWorn', frame);
    for (const x of cols) { m.cyl(x, -0.3, cz, 0.07, 0.07, H + 0.3, 6, false); m.cyl(x, -0.3, z0 + 0.45, 0.06, 0.06, H + 0.38, 6, false); }
    m.groundAO(from, 0, 1.2, 0.6);
    for (const x of cols) { bar(m, [x, H, z0 + 0.4], [x, H, cz], 0.06, 0.1); bar(m, [x, H + 0.05, cz], [x, ridge - 0.08, 0], 0.06, 0.1); bar(m, [x, H + 0.13, z0 + 0.45], [x, ridge - 0.08, 0], 0.06, 0.1); }
    slab(m, [[z0, H + 0.06], [0, ridge], [z1, H + 0.06]], 0.08, x0 - 0.1, x1 + 0.1, () => m.use('corrugated', 0x6f9c94), () => m.use('paint', 0xb4b4ac, 0.75), () => m.use('paint', 0xc8c8c0));
    m.use('paint', 0x5d6a68); walls(m, 0, H - 0.06, cz, len - 0.6, 0.12, 0.08); walls(m, 0, H + 0.0, z0 + 0.45, len - 0.6, 0.12, 0.08);
    m.use('nightGlow', 0xf0f6ff, 1, 3);
    for (let i = 0; i < bays; i++) m.box(x0 + (i + 0.5) * BAY, ridge - 0.4, 0, 1.2, 0.06, 0.14, true);
    m.use('steelDark'); for (let i = 0; i < bays; i++) front(m, x0 + (i + 0.5) * BAY, ridge - 0.34, 0, 0.03, 0.28);
  } else {
    // shallow barrel vault with a timber soffit
    const N = low ? 4 : 7, prof: [number, number][] = [];
    for (let i = 0; i <= N; i++) { const u = i / N; prof.push([z0 + u * D, H + 0.12 + 0.45 * Math.sin(u * Math.PI * 0.85)]); }
    m.use('paint', frame);
    for (const x of cols) {
      m.box(x, -0.3, cz, 0.14, H + 0.62, 0.18);
      bar(m, [x, H - 0.6, cz], [x, H + 0.36, 0.2], 0.1, 0.1);
      if (!low) for (let i = 0; i < N; i++) bar(m, [x, prof[i][1] - 0.24, prof[i][0]], [x, prof[i + 1][1] - 0.24, prof[i + 1][0]], 0.08, 0.08);
    }
    m.groundAO(from, 0, 1.2, 0.6);
    slab(m, prof, 0.2, x0, x1, () => m.use('roofing', 0xc8b8a0), () => m.use('timber', 0xfff0e0, 0.9), () => m.use('paint', 0x6d6458));
    m.use('nightGlow', 0xffdcae, 1, 3);
    const yy = prof[Math.floor(N / 2)][1] - 0.22, zz = prof[Math.floor(N / 2)][0];
    under(m, 0, yy - 0.01, zz, len - 0.8, 0.08);
  }

  // fascia with the road name on the downstream end
  if (t && style !== 'timber') {
    m.use('paint', FASCIA); m.box(x0 - 0.13, H - 0.14, 0, 0.04, 0.36, 1.7, true);
    t.use(0, 0xffffff, 1, PRINTED); card(t, x0 - 0.155, H - 0.12, -0.4, 0.78, 0.32, 0, 1, signUv(it.sign));
    m.use('paint', 0xe8e8e8); side(m, x0 - 0.153, H + 0.01, 0.4, 0.7, 0.05, -1);
  }

  // rear screens and seating
  const twin = bays >= 5 && style !== 'pitched' && !low;
  const start = x0 + 0.35, span = (len - 0.7) / bays;
  for (let i = 0; i < bays; i++) {
    const cx = start + (i + 0.5) * span;
    const ends = i === bays - 1 || (i === 0 && twin);
    if (style !== 'tshape') {
      const sz = z1 - 0.08;
      m.use('paint', frame);
      if (style === 'pitched') {
        detail.use('paint', 0x7a807e);
        for (const y of [0.5, 0.9]) { detail.box(cx, y, cz, span, 0.05, 0.05); }
        if (!low) detail.box(cx, 1.25, cz, span, 0.06, 0.06, true);
      } else {
        m.box(cx, 2.45, sz, span, 0.06, 0.06, true); m.box(cx, 0.2, sz, span, 0.06, 0.06);
        if (i % 3 === 1 && t) { t.use(0, 0xffffff, 1, i % 2 ? 1.0 : 0.3); card(t, cx, 0.85, sz - 0.01, 1.0, 1.5, -1, 0, uvOf(i % 2 ? FIXED.live : FIXED.map)); m.use('paint', 0x6c747a); panel(m, cx, 0.26, sz, span, 2.19); if (fine) { detail.use('steelDark'); front(detail, cx, 0.8, sz - 0.005, 1.1, 1.6); } }
        else if (!low) {
          // open louvred screen keeps the shelter see-through
          detail.use(style === 'timber' ? 'timber' : 'paint', style === 'timber' ? 0xffffff : 0x8a9196);
          for (let y = 1.0; y < 2.4; y += 0.2) {
            if (!fine) { panel(detail, cx, y, sz, span, 0.09); continue; }
            // angled slats catch the light
            const a = cx - span / 2, b = cx + span / 2;
            extrudeX(detail, [[sz - 0.04, y], [sz + 0.04, y + 0.1]], a, b); extrudeX(detail, [[sz + 0.04, y + 0.1], [sz - 0.04, y]], a, b);
          }
          if (fine) { detail.use('paint', frame); for (const o of [-0.5, 0.5]) walls(detail, cx + o * span, 0.2, sz, 0.06, 2.3, 0.06); }
          for (const o of [-0.7, 0.7]) panel(detail, cx + o, 0.26, sz + 0.005, 0.05, 2.19);
        }
      }
    }
    if (!ends) seat(detail, cx, style === 'tshape' ? cz : cz - 0.42, style === 'timber', fine);
  }
  // column plinths and grime at the foot of the screens
  if (!low && style !== 'pitched') {
    detail.use('steel', 0xc0c0c0);
    for (const x of cols) { detail.box(x, 0, cz, 0.32, 0.06, 0.38); if (fine && style === 'modern') { detail.use('paintWorn', 0x6a6e70, 0.8); walls(detail, x, 0.06, cz, 0.2, 0.35, 0.26); detail.use('steel', 0xc0c0c0); } }
    if (style !== 'tshape') { detail.use('paintWorn', 0x6e6a62, 0.7); panel(detail, 0, 0.05, z1 - 0.07, len - 0.7, 0.15); }
  }
  adBox(m, t, x1 - 0.9, 0.05, 0, ad, style === 'timber' ? DARK : 0x5c6266);
  if (twin) adBox(m, t, x0 + 0.9, 0.05, 0, ad + 2, style === 'timber' ? DARK : 0x5c6266);
}

const POLE_W = 0.62, POLE_T = 0.12, POST = 0.07;
/** LTA stop pole: twin grey posts carrying a double-sided board. Faces along local Z. */
export function buildPole(m: MeshBuilder, lod: Lod) {
  if (lod > 0) {
    m.use('paint', 0x8c9296); m.box(0, -0.2, 0, POLE_W, 2.4, POLE_T);
    m.use('paint', 0x3f6f98); walls(m, 0, 2.2, 0, POLE_W + 0.1, 0.75, POLE_T);
    return;
  }
  const from = m.vertexCount, iw = POLE_W - 2 * POST;
  m.use('paint', 0x9ea3a6);
  for (const s of [-1, 1]) { bevel(m, s * (POLE_W - POST) / 2, -0.3, 0, POST, 3.25, POLE_T, 0.015); }
  m.use('paint', 0x7c8286);
  m.box(0, 1.62, 0, iw, 1.3, POLE_T - 0.03, true);
  m.box(0, 0.55, 0, iw, 0.98, POLE_T - 0.05, true);
  m.use('concrete', 0xa0a0a0); m.box(0, -0.2, 0, POLE_W + 0.1, 0.24, 0.26);
  m.groundAO(from, 0, 0.9, 0.6);
}

/** `tiles` maps service numbers to atlas tiles. */
export function poleFaces(t: MeshBuilder, it: Item, services: string[], tiles: Map<string, number>) {
  const iw = POLE_W - 2 * POST - 0.01, label = signUv(it.sign), lh = iw / 2.43;
  const top = 2.6 - lh, avail = top - 1.65;
  const list = services.filter((v) => tiles.has(v));
  const cols = list.length > 15 ? 4 : 3, rows = Math.floor(((avail - 0.02) * cols * 1.3) / iw), tw = iw / cols, th = tw / 1.3;
  const shown = list.slice(0, cols * rows).map((v) => uvOf(svcPx(tiles.get(v)!), 0.5));
  for (const s of [1, -1]) {
    t.use(0, 0xffffff, 1, PRINTED);
    card(t, 0, 2.6, s * 0.05, iw, 0.3, s, 0, uvOf(FIXED.header));
    card(t, 0, top, s * 0.05, iw, lh, s, 0, label);
    card(t, 0, 1.65, s * 0.05, iw, avail, s, 0, uvOf(FIXED.board, 8));
    shown.forEach((uv, i) => card(t, s * (-iw / 2 + ((i % cols) + 0.5) * tw), top - 0.01 - (Math.floor(i / cols) + 1) * th, s * 0.054, tw, th, s, 0, uv));
    if (!shown.length) card(t, 0, top - iw / 2 - 0.02, s * 0.054, iw, iw / 2, s, 0, uvOf(FIXED.generic));
    card(t, 0, 0.6, s * 0.04, iw - 0.03, 0.88, s, 0, uvOf(FIXED.notice));
  }
}

export function taxiFaces(t: MeshBuilder, it: Item) {
  const { w, h, y, t: d } = TAXI_BOARD;
  t.use(0, 0xffffff, 1, PRINTED);
  for (const s of [1, -1]) card(t, 0, y + 0.02, s * (d / 2 + 0.005), w, h, s, 0, uvOf(it.sign ? FIXED.taxiStop : FIXED.taxi));
}

/** Twin-sided event banner on a lamp column, offset along local X. The cloth billows between two clamped arms. */
export function lampBanner(m: MeshBuilder, t: MeshBuilder, side: 1 | -1, i: number) {
  const x = side * 0.7, y = 5.2, h = 2.4, w = 1.0;
  m.use('steelDark');
  for (const yy of [y - 0.02, y + h + 0.02]) {
    m.tube([0, yy, 0], [side * 1.28, yy, 0], 0.022, 0.018, 5, true);
    m.cyl(0, yy - 0.05, 0, 0.125, 0.125, 0.1, 8, false);
  }
  m.tube([0, y + h + 0.5, 0], [side * 0.6, y + h + 0.03, 0], 0.012, 0.012, 3);
  t.use(0, 0xffffff, 1, 0.25);
  const [u0, v0, u1, v1] = uvOf(bannerPx(i)), NX = 3, NY = 6;
  const bow = (a: number, b: number) => Math.sin(b * Math.PI) * (0.05 + 0.06 * a) + 0.015 * Math.sin(b * 9 + a * 3 + i) * Math.sin(b * Math.PI);
  for (const s of [1, -1]) {
    const base = t.vertexCount;
    for (let j = 0; j <= NY; j++) for (let k = 0; k <= NX; k++) {
      const a = k / NX, b = j / NY, lx = x + s * (a - 0.5) * w, out = 0.5 + side * (lx - x);
      const dz = (bow(out, b + 0.05) - bow(out, b - 0.05)) / (0.1 * h), n = Math.hypot(dz, 1);
      t.v(lx, y + b * h, bow(out, b) + s * 0.006, 0, (-s * dz) / n, s / n, u0 + (u1 - u0) * a, v0 + (v1 - v0) * b);
      if (j < NY && k < NX) { const q = base + j * (NX + 1) + k; t.tri(q, q + 1, q + NX + 2); t.tri(q, q + NX + 2, q + NX + 1); }
    }
  }
}

export function totemFaces(t: MeshBuilder, it: Item) {
  t.use(0, 0xffffff, 1, 0.35);
  card(t, 0, 1.0, -0.106, 0.6, 0.96, -1, 0, uvOf(it.seed & 1 ? FIXED.map : FIXED.live));
  card(t, 0, 1.0, 0.106, 0.6, 0.96, 1, 0, uvOf(FIXED.map));
}
