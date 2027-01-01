// The Arcade and Chevron House.
import { Rng, orient, safeInset } from '../../../buildings/core/geom';
import { ARCADE as A, CHEVRON as C } from './fit';
import { DARK, PLANT, ROOF, banded, facing, flat, glazing, litOf, mean, nf, nfHex, occOf, occupancy, punched, skyAt, tone, wash, windows } from './parts';
import type { Ctx } from './parts';
import { frameOn, frames, plan } from './shell';
import type { Frame, Glass, Surf, Vec2, Vec3, Wash } from './shell';

const G = 4;

// ---------------------------------------------------------------- The Arcade
export function arcade(c: Ctx) {
  const { m, lod } = c;
  const SW: Vec2 = [-113.1, -61.5], SE: Vec2 = [-63.4, -48.0], D = 18.45;
  const P = plan(SW, SE), L = P.L;
  const stone: Surf = { mat: 'limestone', tint: tone(c, A.stone), wear: 0.1, rough: 0.75 };
  const stone2: Surf = { mat: 'limestone', tint: tone(c, A.stoneDark), wear: 0.15, rough: 0.8 };
  const joint: Surf = { mat: 'concrete', tint: '#a39b8e' };
  const edge: Surf = { mat: 'aluminium', tint: '#4a4846', metal: 0.4, rough: 0.4 };
  const y0 = G + 13, y1 = y0 + A.floors * A.pitch, yPod = G + 9.6;
  m.ground = G; m.top = y1; m.sky = 0.85;
  const curtain = glazing(c, { room: 'office', tint: A.glass, reflect: 0.22, light: A.light, gain: nf(c, 1.15, 1.2), bars: [2, 1], frame: [0.06, 0.36], frameColor: A.spandrel });
  const occ = { run: 8, blind: 0.25, alt: '#f6f2ea', altShare: 0.3 }, lit = litOf(c, A);
  const spandrel: Surf = { mat: 'spandrel', tint: A.spandrel, rough: 0.35, metal: 0.2 };

  // Podium under the tower.
  const pod: Vec2[] = [[-113.4, -60.0], [-62.2, -44.2], [-55.3, -65.1], [-108.2, -79.3]];
  const shop = glazing(c, { room: 'shop', tint: '#55524c', reflect: 0.25, light: '#ffd6a0', gain: 0.5, bars: [2, 1], frame: [0.04, 0.02], frameColor: '#6a645c' });
  m.wash = wash(c, '#ffd8a8', 0.5, G, 5, 0.08);
  frames(pod).forEach((f, i) => {
    m.sky = 0.6;
    if (f.n[0] < -0.7) { m.use(stone); m.rect(f, 0, G - 1, f.len, yPod); return; }
    const n = Math.max(1, Math.round(f.len / 7.5)), w = f.len / n - 1.6;
    punched(c, f, G - 0.5, G + 4.4, n, w, 0.5, 4.0, 1.2, stone, shop, 1, 40 + i * 20);
    punched(c, f, G + 4.4, yPod, n, w, 0.6, 3.6, 0.6, stone, shop, 0.8, 60 + i * 20);
  });
  m.wash = null; m.sky = 0.85;
  m.parapet(pod, yPod, 0.5, ROOF, stone);

  // Western podium.
  const west: Vec2[] = [[-153.5, -72.3], [-113.4, -60.0], [-108.2, -79.3], [-148.6, -90.0]], yW = G + 14.4;
  m.wash = wash(c, '#ffd8a8', 0.4, G, 6, 0.06);
  frames(west).forEach((f, i) => {
    m.sky = 0.6;
    if (f.n[0] > 0.7) { m.use(stone); m.rect(f, 0, yPod, f.len, yW); return; }
    const n = Math.max(1, Math.round(f.len / 7));
    punched(c, f, G - 0.5, G + 5, n, f.len / n - 2, 0.5, 4.4, 1.5, stone, shop, 1, 200 + i * 20);
    punched(c, f, G + 5, G + 9.7, n, f.len / n - 3, 1.2, 3.8, 0.5, stone, shop, 0.7, 220 + i * 20);
    punched(c, f, G + 9.7, yW, n, f.len / n - 3, 1.2, 3.8, 0.5, stone, shop, 0.6, 240 + i * 20);
  });
  m.wash = null; m.sky = 0.85;
  m.parapet(west, yW, 1, ROOF, stone);

  // Recessed transfer floor under the cantilever.
  const coreV = D * (1 - A.core);
  const [e0, e1, e2, e3] = A.north.map((k) => k * L);
  const uCore = L - (e0 + e1 + e2 + e3);
  const under = P.box(3, 3.2, L - 3, D);
  for (const f of frames(under)) {
    m.ao = 0.45;
    m.glaze(f, 0, yPod, f.len, y0, 0, m.glass({ ...curtain, frame: [0.05, 0.1] }, f.len, y0 - yPod, Math.max(1, Math.round(f.len / 3)), 1, { lit: 0.5, blind: 0 }, 7, nf(c, 0.5, 0.2)));
    m.ao = 1;
  }
  m.use(stone2); m.ao = 0.4; m.cap(P.box(0, 0, L, D), y0, true); m.ao = 1;
  if (lod < 2) {
    m.use(stone); m.ao = 0.7;
    for (let u = 12; u < L - 5; u += 8) m.prism(P.box(u, 3.4, u + 1, 4.4), yPod, y0, false);
    m.ao = 1;
  }

  const ring = P.box(0, 0, L, D);
  const south = facing(ring, 0, 1), north = facing(ring, 0, -1), east = facing(ring, 1, 0), wst = facing(ring, -1, 0);
  // Soft fill on the stone so its courses stay readable at night.
  const K = c.T.wash, base = nf(c, 0.06, 0.03), foot = nf(c, 0.16, 0.08), head = nf(c, 0.05, 0.01), east1 = nf(c, 1.2, 0.85), wg = nf(c, 0.93, 0.97), wb = nf(c, 0.86, 0.98);
  const faint: Wash = (p, n) => {
    const up = Math.max(0, p[1] - y0), e = K * (base + foot * Math.exp(-up / 12) + head * Math.max(0, (up - 38) / 13)) * (n[1] > 0.7 ? 0.3 : n[0] > 0.5 ? east1 : 0.85);
    return [e, e * wg, e * wb];
  };
  const course = (h: number, kk = 1): Wash => (p, n) => { const w = faint(p, n), k = kk * (1.2 - 0.4 * Math.min(1, Math.max(0, (p[1] - h) / A.pitch))); return [w[0] * k, w[1] * k, w[2] * k]; };
  const glassFill = flat(c, '#e8e4e0', nf(c, 0.25, 0.3));

  const glassFace = (f: Frame, s0: number, s1: number, seed: number, d = 0) => {
    const w = m.wash; m.wash = glassFill;
    banded(c, f, s0, y0, s1, y1, d, 3, A.floors, curtain, lit, seed, occ, spandrel, 0.05);
    m.wash = w;
    if (lod === 0) {
      m.use(edge);
      const n = Math.round((s1 - s0) / A.pane);
      for (let i = 1; i < n; i++) { const s = s0 + ((s1 - s0) * i) / n; m.box(f, s - 0.05, y0, d, s + 0.05, y1, d + 0.12, 13); }
    }
  };
  /** Stone wall coursed at every floor. */
  const coursed = (f: Frame, s0: number, s1: number, d = 0, seed = 1) => {
    const r = new Rng(seed);
    if (lod === 2) { m.use(stone); m.wall(f, s0, y0, s1, y1, d, 2); return; }
    if (lod === 1) {
      // Joints thinner than a pixel break into dashes, so courses carry only a faint change of tone.
      for (let j = 0; j < A.floors; j++) {
        const h = y0 + j * A.pitch;
        m.wash = course(h);
        m.use(j % 2 ? { ...stone, tint: tone(c, '#d6ccbc') } : stone); m.rect(f, s0, h, s1, h + A.pitch, d);
      }
      m.wash = faint; return;
    }
    for (let j = 0; j < A.floors; j++) {
      const h = y0 + j * A.pitch;
      m.sky = 1;
      m.wash = course(h, 0.5);
      m.use(joint); m.rect(f, s0, h, s1, h + 0.3, d);
      const v = r.int(0, 3);
      m.wash = course(h);
      m.use(v === 1 ? { ...stone, tint: tone(c, '#d8cfc0') } : stone);
      m.rect(f, s0, h + 0.3, s1, h + A.pitch, d);
    }
    m.wash = faint; m.sky = 1;
  };

  m.wash = faint; m.sky = 1;
  // South and west: full curtain wall.
  glassFace(south, 0, south.len, 11);
  glassFace(wst, 0, wst.len, 12);
  // East end: glass, a shadow gap, then the stone core.
  const ge = east.len - D * A.core;
  glassFace(east, 0, ge - 0.6, 13);
  m.use(DARK); m.ao = 0.3; m.rect(east, ge - 0.6, y0, ge, y1, lod < 2 ? -1 : 0); m.ao = 1;
  if (lod < 2) { m.use(stone2); m.reveal(east, ge - 0.6, y0, ge, y1, -1, 0); }
  m.use(stone); m.rect(east, ge, yPod, east.len, y0);
  coursed(east, ge, east.len, 0, 5);

  // North face from the east: edge pier, blank core, slit zone, pier, glass.
  const a1 = e0, a2 = a1 + e1, a3 = a2 + e2, a4 = a3 + e3, rec = lod < 2 ? -0.7 : 0;
  m.use(stone); m.wall(north, 0, yPod, a1, y1, 0, lod < 2 ? 4 : 1);
  const jw = lod === 1 ? 1.1 : 0.6;
  if (lod < 2) { m.use({ ...joint, tint: lod === 1 ? '#9a9286' : '#7a746b' }); m.wall(north, a1, y0, a1 + jw, y1, 0, 4); }
  coursed(north, lod < 2 ? a1 + jw : a1, a2, 0, 3);
  if (lod === 0) {
    // Vents under the parapet of the core.
    m.use({ mat: 'louvre', tint: '#6e6a64' }); m.wash = flat(c, '#f0e6dc', nf(c, 0.1, 0.05));
    for (let i = 0; i < 4; i++) { const x = a1 + 1.8 + ((a2 - a1 - 3) * i) / 3; m.rect(north, x - 0.35, y1 - 2.4, x + 0.35, y1 - 1.2, 0.06); }
    m.wash = faint;
  }
  m.use(stone); m.rect(north, a1, yPod, a4, y0, 0);
  const openK = c.T.slit;
  const slit = glazing(c, { room: 'office', tint: '#2e3036', reflect: 0.2, light: nfHex(c, '#ffe8d2', '#fff0dc'), gain: nf(c, 1, 2.2), bars: [3, 1], frame: [0.02, 1 - openK], frameColor: tone(c, A.stoneDark) });
  const slits = c.T.back ? A.slitsHalf : A.slits;
  const st = occupancy(slits, 4, A.floors, 14, occOf(c, { run: 3, max: 3, levels: [1, 1.1, 1.2] }));
  if (lod === 2) windows(c, north, a2, y0, a3, y1, 0, 4, A.floors, slit, slits, 14);
  else if (lod === 1) {
    // Thin slits alias as geometry from across the bay, so the shader filters them here.
    m.wash = null;
    m.field(north, a2, y0, a3, y1, rec, 4, A.floors, { ...slit, bars: [0, 0], frame: [0, 1 - openK], reflect: 0.1 }, st, 14);
    m.wash = faint;
    m.use(stone2); m.ao = 0.6; m.reveal(north, a2, y0, a3, y1, rec, 0); m.ao = 1;
  } else {
    const open = A.pitch * openK;
    const bare: Glass = { ...slit, frame: [0.05, 0.02], frameColor: '#3a3a3c' };
    for (let j = 0; j < A.floors; j++) {
      const h = y0 + j * A.pitch, w = (a3 - a2) / 4;
      m.wash = course(h);
      m.use(stone2); m.aoTop = 0.85; m.rect(north, a2, h, a3, h + A.pitch - open, rec); m.aoTop = -1;
      m.reveal(north, a2, h + A.pitch - open, a3, h + A.pitch, rec - 0.3, rec, false);
      for (let i = 0; i < 4; i++) m.glaze(north, a2 + i * w, h + A.pitch - open, a2 + (i + 1) * w, h + A.pitch, rec - 0.3, m.glass(bare, w, open, 1, 1, st(i, j), 14 + i + j * 4));
    }
    m.wash = faint;
    m.use(stone2); m.ao = 0.6; m.reveal(north, a2, y0, a3, y1, rec, 0); m.ao = 1;
  }
  m.use(stone); m.wall(north, a3, y0, a4, y1, 0, lod < 2 ? 4 : 1);
  glassFace(north, a4, north.len, 15, lod < 2 ? -0.4 : 0);
  if (lod < 2) { m.use(stone2); m.box(north, a4 - 0.3, y0, -0.4, a4, y1, 0, 8); m.use(edge); m.box(wst, 0, y0, -0.4, 0.3, y1, 0, 5); }

  // Roof and plant room over the core.
  m.wash = null;
  m.parapet(ring, y1, 0.8, ROOF, edge);
  m.use(stone); m.box(north, 0, y1, -0.3, a4, y1 + 0.85, 0.05, 17); m.box(east, ge, y1, -0.3, east.len, y1 + 0.85, 0.05, 17);
  m.wash = faint;
  const plant = P.box(uCore + 2, coreV - 4, L - 1.5, D - 1.2);
  for (const f of frames(plant)) {
    m.use(stone); m.rect(f, 0, y1, f.len, y1 + 4.2);
    if (lod < 2) { m.use(PLANT); m.rect(f, f.len * 0.2, y1 + 1.2, f.len * 0.8, y1 + 3.4, 0.05); }
  }
  m.wash = null; m.use(ROOF); m.cap(plant, y1 + 4.2);
  if (lod < 2) { m.use(PLANT); m.prism(P.box(4, 5, 10, 11), y1, y1 + 2.2); }
}

// ---------------------------------------------------------------- Chevron House
export function chevron(c: Ctx) {
  const { m, lod } = c;
  // Plan along the slab, from its west end eastward; v runs north.
  const P = plan([-136, -116.5], [-98.6, -113.1]);
  const cx = -132.3, cz = -130.2, R = 12.2;
  const y0 = G + 16, y1 = y0 + C.floors * C.pitch;
  m.ground = G; m.top = y1;
  const clad: Surf = { mat: 'panel', tint: tone(c, C.clad), rough: 0.4, wear: 0.05 };
  const clad2: Surf = { mat: 'panel', tint: tone(c, C.cladShade), rough: 0.45, wear: 0.05 };
  const ringS: Surf = { mat: 'aluminium', tint: C.ring, metal: 0.35, rough: 0.4 };
  const g = glazing(c, { room: 'office', tint: C.glass, reflect: 0.3, light: C.light, gain: nf(c, 1, 1.25), bars: [2, 1], frame: [0.02, 1 - C.open], frameColor: tone(c, C.clad) });
  const occ = { run: 3, max: 4, blind: 0.2, levels: [0.8, 0.95, 1.05, 1.15], alt: '#f2f2f0', altShare: 0.3, fill: nf(c, 0.006, 0.02) }, lit = litOf(c, C), rise = nf(c, 0.25, 0.02), body = nf(c, 0.07, 0.06);
  const crownLight = (p: Vec3, n: Vec3): Vec3 => { const k = c.T.wash * (body + rise * Math.max(0, (p[1] - (y1 - 40)) / 40)) * (n[1] > 0.7 ? 0.4 : 1); return [0.92 * k, 0.95 * k, k]; };

  // Slab with the notch at its south-east corner.
  const slab: Vec2[] = orient([P.P(2, 0), P.P(37.5, 0), P.P(37.5, 4.7), P.P(49, 4.7), P.P(49, 26.5), P.P(6, 26.5), P.P(6, 20), P.P(2, 20)]);
  m.use(clad2); m.cap(slab, y0, true);
  m.wash = crownLight;
  frames(slab).forEach((f, fi) => {
    if (f.n[0] < -0.7 && f.len > 10) { m.use(clad2); m.rect(f, 0, y0, f.len, y1); return; }
    const nb = Math.max(1, Math.round(f.len / C.bay)), bw = f.len / nb, pier = Math.min(1.1, bw * 0.2);
    if (lod === 2) {
      m.sky = 0.9;
      windows(c, f, 0, y0, f.len, y1, 0, 3, C.floors, { ...g, frame: [0.12, 1 - C.open] }, lit, 100 + fi);
      return;
    }
    const d = -0.45;
    for (let b = 0; b < nb; b++) {
      const s0 = b * bw + pier / 2, s1 = (b + 1) * bw - pier / 2;
      m.sky = 0.9;
      if (lod === 0) {
        const st = occupancy(lit, 3, C.floors, 100 + fi * 10 + b, occOf(c, occ)), bare: Glass = { ...g, frame: [0.02, 0.02] }, sp = C.pitch * (1 - C.open), w = (s1 - s0) / 3;
        for (let j = 0; j < C.floors; j++) {
          const h = y0 + j * C.pitch;
          m.sky = skyAt(h - G, 1.1);
          m.use(clad); m.rect(f, s0, h, s1, h + sp, -0.15);
          m.reveal(f, s0, h + sp, s1, h + C.pitch, d, -0.15, false);
          for (let i = 0; i < 3; i++) m.glaze(f, s0 + i * w, h + sp, s0 + (i + 1) * w, h + C.pitch, d, m.glass(bare, w, C.pitch - sp, 1, 1, st(i, j), 300 + fi * 7 + b + i + j * 5));
        }
        m.sky = 0.9;
      } else {
        m.sky = 1;
        m.ao = 0.3; const w0 = m.wash; m.wash = null;
        windows(c, f, s0, y0, s1, y1, d, 3, C.floors, g, lit, 100 + fi * 10 + b, occ);
        m.ao = 1; m.wash = w0; m.use(clad);
        for (let j = 0; j < C.floors; j++) { const h = y0 + j * C.pitch; m.rect(f, s0, h, s1, h + C.pitch * (1 - C.open), d + 0.2); }
        m.sky = 0.9;
      }
    }
    m.use(clad);
    for (let b = 0; b <= nb; b++) {
      const s = b * bw, a = Math.max(0, s - pier / 2), e = Math.min(f.len, s + pier / 2);
      for (let k = 0; k < 3; k++) { const h = y0 + ((y1 - y0) * k) / 3; m.box(f, a, h, d, e, h + (y1 - y0) / 3, 0.15, 13); }
    }
  });
  // Roof.
  m.wash = crownLight;
  m.parapet(slab, y1, 1.6, ROOF, clad);
  m.wash = null;
  const inner = safeInset(orient([P.P(16, 7), P.P(40, 7), P.P(40, 21), P.P(16, 21)]), 0);
  m.use(PLANT); m.prism(inner, y1, y1 + 4);
  if (lod < 2) { m.use(clad2); m.prism(safeInset(inner, -0.3), y1 + 4, y1 + 4.5); }
  // Mast at the north-west corner of the slab.
  m.use(clad); const mp = P.P(6.6, 26);
  m.beam([mp[0], y1, mp[1]], [mp[0], y1 + 16, mp[1]], lod === 2 ? 0.9 : 0.6);

  // Drum.
  const ang = Math.atan2(-(-113.1 + 116.5), 37.4); // slab axis, counter-clockwise from east
  const a0 = ang + Math.PI * 0.42, a1 = ang + Math.PI * 1.58, span = a1 - a0;
  const seg = [28, 16, 10][lod], pt = (a: number, r: number, y: number): Vec3 => [cx + Math.cos(a) * r, y, cz - Math.sin(a) * r];
  const nr = (a: number): Vec3 => [Math.cos(a), 0, -Math.sin(a)];
  const dg = glazing(c, { room: 'office', tint: C.drumGlass, reflect: 0.85, light: C.light, gain: nf(c, 1, 1.25), bars: [2, 1], frame: [0.06, 0.36], frameColor: '#8f9aa4' });
  const arcLen = span * R;
  const curved = (slot: number, i0: number, i1: number, h0: number, h1: number, v0: number, v1: number, r = R) => {
    for (let i = i0; i < i1; i++) {
      const p = a0 + (span * i) / seg, q = a0 + (span * (i + 1)) / seg;
      m.pane(slot, pt(p, r, h0), pt(q, r, h0), pt(q, r, h1), pt(p, r, h1), i / seg, v0, (i + 1) / seg, v1, nr(p), nr(q));
    }
  };
  m.sky = 0.95; m.wash = null;
  if (lod === 2) curved(m.glass({ ...dg, frame: [0.05, 0.4], frameColor: '#a3abb2' }, arcLen, y1 - y0, seg, C.floors, { lit: 0.85, blind: 0.2 }, 77, Math.min(1, mean(lit) * c.T.lit)), 0, seg, y0, y1, 0, 1);
  else {
    const per = lod === 0 ? 2 : 2, nz = seg / per, st = occupancy(lit, nz, C.floors, 77, occOf(c, occ));
    const cache = new Map<string, number>();
    for (let j = 0; j < C.floors; j++) {
      const h = y0 + j * C.pitch; m.sky = skyAt(h - G, 1.15);
      for (let z = 0; z < nz; z++) {
        const r = st(z, j), k = `${r.lit}|${r.blind}|${r.light}`;
        let s = cache.get(k); if (s === undefined) cache.set(k, (s = m.glass(dg, arcLen, y1 - y0, seg, C.floors, r, 77)));
        curved(s, z * per, (z + 1) * per, h, h + C.pitch, j / C.floors, (j + 1) / C.floors);
      }
      m.use(ringS); m.wash = crownLight;
      m.hoop(cx, cz, R, R + 1.0, h - 0.25, h + 0.2, a0, a1, seg, true, lod === 0);
      m.wash = null;
    }
    m.sky = 0.95;
  }
  // Close the drum against the slab.
  m.use(clad2);
  for (const [a, flip] of [[a0, true], [a1, false]] as const) {
    const f = flip ? frameOn([cx, cz], [pt(a, R, 0)[0], pt(a, R, 0)[2]]) : frameOn([pt(a, R, 0)[0], pt(a, R, 0)[2]], [cx, cz]);
    m.rect(f, 0, y0, f.len, y1);
  }

  // Crown: set-back louvred drum, posts and the halo of rings.
  const full = [32, 20, 12][lod], TAU = Math.PI * 2, rc = 9.6, yc = y1 + 9;
  m.wash = flat(c, '#e4eaf4', nf(c, 0.6, 0.14));
  m.use(clad); m.hoop(cx, cz, rc, R + 0.6, y1 - 0.3, y1 + 0.8, 0, TAU, full);
  m.wash = null;
  m.use({ mat: 'louvre', tint: '#5c6670', metal: 0.2, glow: nf(c, 0.4, 0.04) * c.T.wash, glowColor: '#dfe6f2' });
  m.arc(cx, cz, rc, y1 + 0.8, rc, yc, 0, TAU, full);
  m.wash = flat(c, '#e4eaf4', nf(c, 0.7, 0.14));
  m.use(clad); m.hoop(cx, cz, 0.01, rc + 0.5, yc, yc + 0.9, 0, TAU, full, false);
  if (lod < 2) for (let k = 1; k < 4; k++) m.hoop(cx, cz, rc, rc + 0.5, y1 + 0.8 + k * 2, y1 + 1.1 + k * 2, 0, TAU, full, false, false);
  const posts = 8;
  for (let k = 0; k < posts; k++) {
    const a = ang + (k / posts) * TAU + 0.2;
    m.beam(pt(a, R - 0.6, y1), pt(a, R + 1.6, yc + 3.2), lod === 2 ? 1.1 : 0.8);
  }
  const rings = lod === 2 ? 2 : 4, glowRing: Surf = { ...ringS, tint: '#c8ced4', glow: nf(c, 1.1, 0.15) * c.T.wash, glowColor: '#e6ecf6' };
  m.use(glowRing);
  for (let k = 0; k < rings; k++) {
    const r = R + 2.2 - k * (lod === 2 ? 1.8 : 0.9), y = yc + 3.4 - k * (lod === 2 ? 1.2 : 0.55), t = lod === 2 ? 0.7 : 0.35;
    m.arc(cx, cz, r, y, r, y + t, 0, TAU, full);
    m.arc(cx, cz, r - 0.4, y, r - 0.4, y + t, 0, TAU, full, true);
    if (lod < 2) { m.annulus(cx, cz, r - 0.4, r, y + t, 0, TAU, full); m.annulus(cx, cz, r - 0.4, r, y, 0, TAU, full, true); }
  }
  m.wash = null; m.sky = 1;
}
