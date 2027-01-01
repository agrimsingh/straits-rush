// 6 Raffles Quay, One Finlayson Green and Ascott Raffles Place.
import { Rng, orient, safeInset } from '../../../buildings/core/geom';
import { ASCOTT as S, OFG as F, RQ6 as Q } from './fit';
import { DARK, PLANT, ROOF, banded, both, flat, framed, glazing, litOf, mean, nf, nfHex, occOf, occupancy, punched, skyAt, tone, wash, windows } from './parts';
import type { Ctx } from './parts';
import { frames, plan } from './shell';
import type { Glass, Surf, Vec2, Vec3 } from './shell';

const G = 4;

// ---------------------------------------------------------------- 6 Raffles Quay
export function rafflesQuay6(c: Ctx) {
  const { m, lod } = c;
  const ring: Vec2[] = orient([[-198.7, 144.9], [-178.9, 157.0], [-174.9, 156.9], [-172.7, 155.4], [-152.5, 123.0], [-176.0, 108.9], [-180.4, 115.5], [-183.6, 113.3], [-195.2, 131.9], [-191.9, 134.0]]);
  const beige: Surf = { mat: 'granite', tint: tone(c, Q.beige), rough: 0.5 };
  const dark: Surf = { mat: 'granite-polished', tint: Q.dark, rough: 0.3 };
  const brown: Surf = { mat: 'granite', tint: Q.brown, rough: 0.5 };
  const yP = G + Q.podium, y1 = yP + Q.floors * Q.pitch;
  m.ground = G; m.top = y1;
  const mirror = glazing(c, { room: 'office', tint: Q.glass, reflect: 0.9, light: Q.light, gain: nf(c, 0.85, 1), bars: [3, 1], frame: [0.16, 0.5], frameColor: '#6c7090' });
  const ribbon = glazing(c, { room: 'office', tint: Q.glass, reflect: 0.85, light: Q.light, gain: nf(c, 0.85, 1), bars: [3, 1], frame: [0.16, 0.52], frameColor: tone(c, Q.beige) });
  const msp: Surf = { mat: 'spandrel', tint: '#6c7084', rough: 0.4, metal: 0.1 };
  const fillW = both(flat(c, '#e6e8ee', nf(c, 0.035, 0.055)), wash(c, '#ece8e2', nf(c, 0.04, 0.02), yP, 20));
  const fillM = flat(c, '#e6e8ee', nf(c, 0.05, 0.1));
  const lobby = glazing(c, { room: 'lobby', tint: '#4a4c58', reflect: 0.3, light: '#ffe0b8', gain: 0.5, bars: [2, 1] });
  const occ = { run: 3, max: c.T.back ? 4 : 3, blind: 0, levels: [0.9, 1, 1.05, 1.1], alt: '#fff0dc', altShare: 0.35 }, lit = litOf(c, Q);

  frames(ring).forEach((f, i) => {
    const L = f.len;
    m.sky = 0.7;
    m.wash = wash(c, '#ffe2c0', 0.45, G, 8, 0.06);
    if (L < 6) {
      m.wash = null;
      windows(c, f, 0, G - 0.5, L, yP, 0, 3, 6, mirror, [0.2], 500 + i);
      windows(c, f, 0, yP, L, y1, 0, 3, Q.floors, mirror, lit, 520 + i, occ);
      return;
    }
    // Striped granite podium around a dark portal.
    const p0 = L * 0.36, p1 = L * 0.64;
    if (lod === 2) { m.use({ ...beige, tint: '#8f8576' }); m.rect(f, 0, G - 0.5, L, yP); m.use(dark); m.rect(f, p0, G, p1, yP - 3, 0.1); }
    else {
      for (const [a, b] of [[0, p0], [p1, L]]) {
        for (let k = 0; k < 6; k++) {
          const h = G + k * 4;
          m.use(beige); m.rect(f, a, k ? h : h - 0.5, b, h + 2.2);
          m.use(k > 2 ? brown : dark); m.rect(f, a, h + 2.2, b, h + 4);
        }
      }
      m.use(dark); m.box(f, p0, G - 0.5, 0, p1, yP, 0.6, 29);
      m.use(beige); m.rect(f, p0 + 1.8, G + 12, p1 - 1.8, yP - 3, 0.65);
      m.glaze(f, p0 + 2.5, G, p1 - 2.5, G + 9, 0.65, m.glass(lobby, p1 - p0 - 5, 9, 2, 1, { lit: 1, blind: 0 }, 540 + i));
    }
    m.wash = null; m.sky = 0.9;
    // Tower: ribbon wings either side of a mirrored centre split by a dark slot.
    const w = L * 0.3, mid = L * 0.55, gap = 0.4;
    // One tenant per floor, so lit runs carry across wings and centre.
    const d = lod < 2 ? 0.3 : 0, cell = 4.2;
    const parts: [number, number, number, boolean][] = [[0, w, 0, false], [w, mid - gap, d, true], [mid + gap, L - w, d, true], [L - w, L, 0, false]];
    const counts = parts.map(([a, b]) => Math.max(1, Math.round((b - a) / cell)));
    const o = { ...occ, shift: i % 2 ? 6 : 0 };
    const st = occupancy(lit, Math.max(3, counts.reduce((x, y) => x + y, 0)), Q.floors, 560 + i, occOf(c, o));
    let at0 = 0;
    parts.forEach(([a, b, dd, mid2], k) => {
      const off = at0; at0 += counts[k];
      m.wash = mid2 ? fillM : fillW;
      banded(c, f, a, yP, b, y1, dd, cell, Q.floors, mid2 ? mirror : ribbon, lit, 560 + i * 4 + k, o, mid2 ? msp : beige, 0.08, (x, y) => st(off + x, y));
    });
    m.wash = fillW;
    m.use(DARK); m.ao = 0.4;
    if (lod < 2) {
      m.rect(f, mid - gap, yP, mid + gap, y1, -0.6); m.reveal(f, mid - gap, yP, mid + gap, y1, -0.6, d);
      m.ao = 0.8; m.use(beige);
      m.box(f, w, yP, 0, mid - gap, y1, d, 4 | 16 | 32); m.box(f, mid + gap, yP, 0, L - w, y1, d, 8 | 16 | 32);
      if (lod === 0) for (let j = 0; j < Q.floors; j++) { const h = yP + j * Q.pitch; m.use(dark); m.box(f, 0, h + 0.2, 0, w, h + 0.5, 0.15, 49); m.box(f, L - w, h + 0.2, 0, L, h + 0.5, 0.15, 49); }
    } else m.rect(f, mid - gap, yP, mid + gap, y1);
    m.ao = 1; m.wash = null;
  });
  m.sky = 1;
  m.use({ mat: 'emissive', tint: '#9a9ca4', glow: nf(c, 1.3, 0.05), glowColor: '#eef2fa' });
  m.band(ring, y1 + 0.6, y1 + 1.3, 0.3, -0.2, false);
  m.wash = fillW; m.parapet(ring, y1, 2, ROOF, beige); m.wash = null;
  m.use(PLANT); m.prism(safeInset(ring, 6), y1, y1 + 4);
}

// ---------------------------------------------------------------- One Finlayson Green
export function finlayson(c: Ctx) {
  const { m, lod } = c;
  const ring: Vec2[] = orient([[-210.2, 86.9], [-188.6, 100.3], [-173.4, 76.2], [-190.3, 65.7], [-197.7, 67.2]]);
  const stone: Surf = { mat: 'limestone', tint: tone(c, F.stone), wear: 0.25 };
  const light: Surf = { mat: 'limestone', tint: tone(c, F.stoneLight), wear: 0.2 };
  const span: Surf = { mat: 'aluminium', tint: F.spandrel, metal: 0.3, rough: 0.45 };
  const yP = G + F.podium, y1 = yP + F.floors * F.pitch, yT = y1 + 3.6;
  m.ground = G; m.top = yT;
  const g = glazing(c, { room: 'office', tint: F.glass, reflect: 0.8, light: F.light, gain: 1, bars: [2, 1], frame: [0.06, 0.36], frameColor: F.spandrel });
  const strip = glazing(c, { room: 'office', tint: '#34586a', reflect: 0.9, light: F.light, gain: 0.9, bars: [2, 2], frame: [0.06, 0.35], frameColor: '#5c6a70' });
  const shop = glazing(c, { room: 'shop', tint: '#3e5450', reflect: 0.25, light: '#ffd6a0', gain: 0.5, bars: [2, 1] });
  const occ = { run: 3, blind: 0.2, fill: nf(c, 0.006, 0.02) }, lit = litOf(c, F), amber = nfHex(c, '#ffe6cc', '#ffdcb4');
  const up = both(wash(c, amber, 0.45, G, 10, nf(c, 0.15, 0.08)), wash(c, amber, 0.25, yP, 8));

  frames(ring).forEach((f, i) => {
    const L = f.len, short = L < 12, n = short ? 2 : Math.max(3, Math.round(L / 5.2));
    m.wash = up; m.sky = 0.7;
    punched(c, f, G - 0.5, G + 5.5, n, (L / n) * 0.62, 1.2, 5, 0.5, stone, shop, 1, 700 + i * 10);
    punched(c, f, G + 5.5, G + 10.5, n, (L / n) * 0.45, 1.2, 4, 0.4, stone, { ...g, frame: [0, 0] }, 0.6, 760 + i * 10, 0, nf(c, 1, 0.4));
    punched(c, f, G + 10.5, yP, n, (L / n) * 0.45, 1.2, 4, 0.4, stone, { ...g, frame: [0, 0] }, 0.5, 820 + i * 10, 0, nf(c, 1, 0.4));
    m.sky = 0.9;
    if (short) { windows(c, f, 0, yP, L, y1, 0, 2.5, F.floors, strip, lit, 880 + i, occ); }
    else if (lod === 2) {
      windows(c, f, 0, yP, L, y1, 0, 4, F.floors, { ...g, frame: [0.38, 0.36], frameColor: tone(c, F.stone) }, lit, 880 + i);
    } else {
      // Vertical glass strips between stone piers, with a full-height glass strip at each end.
      const e = 2.6, inner = L - 2 * e - 2, nb = Math.max(2, Math.round(inner / 4.6)), bw = inner / nb, d = -0.4;
      windows(c, f, 0, yP, e, y1, d, e, F.floors, strip, lit, 880 + i, occ);
      windows(c, f, L - e, yP, L, y1, d, e, F.floors, strip, lit, 890 + i, occ);
      m.use(stone); m.box(f, e, yP, d, e + 1, y1, 0.2, 13); m.box(f, L - e - 1, yP, d, L - e, y1, 0.2, 13);
      for (let b = 0; b < nb; b++) {
        const s0 = e + 1 + b * bw, pw = bw * 0.36;
        m.use(stone); m.box(f, s0, yP, d, s0 + pw / 2, y1, 0.2, 13); m.box(f, s0 + bw - pw / 2, yP, d, s0 + bw, y1, 0.2, 13);
        const a = s0 + pw / 2, z = s0 + bw - pw / 2;
        if (lod === 0) {
          const st = occupancy(lit, 1, F.floors, 900 + i * 20 + b, occOf(c, occ)), sp = F.pitch * 0.36;
          for (let j = 0; j < F.floors; j++) {
            const h = yP + j * F.pitch;
            m.use(span); m.rect(f, a, h, z, h + sp, d + 0.1);
            m.glaze(f, a, h + sp, z, h + F.pitch, d, m.glass({ ...g, frame: [0.02, 0.02] }, z - a, F.pitch - sp, 1, 1, st(0, j), 900 + b + j * 7 + i));
          }
        } else windows(c, f, a, yP, z, y1, d, z - a, F.floors, g, lit, 900 + i * 20 + b, occ);
      }
    }
    punched(c, f, y1, yT, n, (L / n) * 0.5, 1, 2.8, 0.3, stone, { ...g, frame: [0, 0] }, 0.4, 1100 + i * 10, 0, nf(c, 1, 0.3));
  });
  m.use(light);
  m.band(ring, yP - 0.8, yP + 0.3, 0.7);
  if (lod < 2) { m.band(ring, G + 5.3, G + 6, 0.4); m.band(ring, y1 - 0.3, y1 + 0.3, 0.4); }
  m.band(ring, yT - 0.2, yT + 0.6, 0.6);
  m.parapet(ring, yT + 0.6, 1.2, ROOF, stone);
  m.wash = null; m.sky = 1;
  m.use(PLANT); m.prism(safeInset(ring, 6), yT, yT + 3.5);
}

// ---------------------------------------------------------------- Ascott Raffles Place
export function ascott(c: Ctx) {
  const { m, lod } = c;
  // Plan from the south-west corner along the south-east side; v runs north-west.
  const P = plan([-173.5, 101.2], [-140.8, 120.6]);
  const cx = -135.5, cz = 99.8, R = 5.6;
  const cream: Surf = { mat: 'plaster', tint: tone(c, S.cream), wear: 0.25 };
  const trim: Surf = { mat: 'plaster', tint: tone(c, S.trim), wear: 0.15 };
  const dark: Surf = { mat: 'granite-polished', tint: S.dark, rough: 0.25 };
  const y0 = G + S.base, y1 = y0 + S.floors * S.pitch;
  m.ground = G; m.top = y1 + 10;
  const g = glazing(c, { room: 'hotel', tint: S.glass, reflect: 0.35, light: S.light, gain: nf(c, 1.1, 1.5), bars: [3, 1], frame: [0.36, 0.42], frameColor: tone(c, S.cream) });
  const lobby = glazing(c, { room: 'lobby', tint: '#4a4844', reflect: 0.2, light: '#ffc890', gain: 0.5, bars: [2, 1] });
  const occ = { scatter: true, blind: 0.4 }, lit = litOf(c, S), rooms = mean(lit);
  // Soft, even floodlight over the whole block.
  const up = both(wash(c, nfHex(c, '#ffe2c4', '#fff0d8'), nf(c, 0.4, 0.1), y0, 14, 0.2), flat(c, nfHex(c, '#ffe6cc', '#fff0d8'), nf(c, 0.02, 0.13)));

  const body: Vec2[] = orient([P.P(0, 0), P.P(38.1, 0), P.P(38.1, 20), P.P(33, 26.8), P.P(0, 26.8)]);
  // Dark colonnade at street level.
  const core = safeInset(body, 2.5);
  m.sky = 0.6;
  frames(core).forEach((f, i) => m.glaze(f, 0, G - 0.5, f.len, y0, 0, m.glass(lobby, f.len, S.base + 0.5, Math.max(1, Math.round(f.len / 5)), 1, { lit: 0.8, blind: 0 }, 1200 + i, 0.8)));
  m.use(dark); m.ao = 0.5; m.cap(body, y0, true); m.ao = 1;
  if (lod < 2) for (const f of frames(body)) { const n = Math.max(1, Math.round(f.len / 6)); for (let i = 0; i < n; i++) { const s = (f.len * i) / n; m.box(f, s, G - 0.5, -1, s + 1, y0, 0, 15); } }

  const storeys = (ring: Vec2[], h0: number, n: number, seed: number) => {
    const h1 = h0 + n * S.pitch;
    m.wash = up; m.sky = skyAt(h0 - G, 1.3);
    frames(ring).forEach((f, i) => {
      if (f.len < 3) { m.use(cream); m.rect(f, 0, h0, f.len, h1); return; }
      const e = 1.2;
      m.use(cream); m.wall(f, 0, h0, e, h1, 0, 2); m.wall(f, f.len - e, h0, f.len, h1, 0, 2);
      if (lod === 0) {
        const nx = Math.max(1, Math.round((f.len - 2 * e) / 4.2)), w = (f.len - 2 * e) / nx, st = occupancy(lit, nx, n, seed + i, occOf(c, occ));
        const bare: Glass = { ...g, frame: [0.03, 0.03] };
        for (let j = 0; j < n; j++) {
          const h = h0 + j * S.pitch;
          m.use(cream); m.rect(f, e, h, f.len - e, h + 1.2); m.rect(f, e, h + 3.0, f.len - e, h + S.pitch);
          for (let k = 0; k < nx; k++) {
            const a = e + k * w, b = a + w * 0.18, z = a + w * 0.82;
            m.use(cream); m.rect(f, a, h + 1.2, b, h + 3.0); m.rect(f, z, h + 1.2, a + w, h + 3.0);
            m.reveal(f, b, h + 1.2, z, h + 3.0, -0.3, 0);
            m.glaze(f, b, h + 1.2, z, h + 3.0, -0.3, m.glass(bare, z - b, 1.8, 1, 1, st(k, j), seed + i * 31 + j * 7 + k));
          }
        }
      } else {
        windows(c, f, e, h0, f.len - e, h1, 0, 4.2, n, g, lit, seed + i, occ);
        if (lod === 1) framed(c, f, e, h0, f.len - e, h1, 4.2, n, g, cream);
      }
    });
    // Continuous ledges over every storey.
    m.use(trim);
    for (let j = 0; j < n; j++) {
      const h = h0 + j * S.pitch + 3.0;
      if (lod === 2) { for (const f of frames(ring)) m.rect(f, 0, h, f.len, h + 0.45, 0.5); }
      else m.band(ring, h, h + 0.4, 0.9, 0, true);
    }
    m.band(ring, h0 - 0.6, h0 + 0.2, 0.5);
  };
  storeys(body, y0, S.floors, 1300);
  m.parapet(body, y1, 1.1, ROOF, trim);
  // Set-back upper storeys.
  const mid = P.box(0.5, 2, 31, 24), top = P.box(1, 4.5, 27, 20);
  storeys(mid, y1, 1, 1400); m.parapet(mid, y1 + S.pitch, 0.8, ROOF, trim);
  storeys(top, y1 + S.pitch, 2, 1500); m.parapet(top, y1 + 3 * S.pitch, 1, ROOF, trim);

  // Corner turret with a stepped crown and pointed cap.
  const seg = [16, 12, 8][lod], TAU = Math.PI * 2, yC = y1 + 4 * S.pitch;
  const pt = (a: number, r: number, y: number): Vec3 => [cx + Math.cos(a) * r, y, cz - Math.sin(a) * r];
  m.use(dark); m.arc(cx, cz, R - 1.5, G - 0.5, R - 1.5, y0, 0, TAU, seg);
  m.wash = both(up, wash(c, '#ffe2c4', nf(c, 0.4, 0.08), y1, 10));
  const tg = { ...g, bars: [2, 1] as [number, number], frame: [0.4, 0.45] as [number, number] };
  const nfl = S.floors + 4, cw = (TAU * R) / seg;
  const r = new Rng(1600);
  const slots = [c.T.fill, 0.6, 1].map((l, k) => m.glass(tg, cw * seg, nfl * S.pitch, seg, nfl, { lit: l, blind: k === 1 ? 0.4 : 0 }, 1600 + k));
  const far = m.glass(tg, cw * seg, nfl * S.pitch, seg, nfl, { lit: 0.8, blind: 0.3 }, 1600, rooms * c.T.lit);
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * TAU, b = ((i + 1) / seg) * TAU, u0 = i / seg, u1 = (i + 1) / seg;
    if (lod === 2) { m.pane(far, pt(a, R, y0), pt(b, R, y0), pt(b, R, yC), pt(a, R, yC), u0, 0, u1, 1); continue; }
    for (let j = 0; j < nfl; j++) {
      const h = y0 + j * S.pitch, s = slots[r.chance(rooms * c.T.lit) ? r.int(1, 2) : 0];
      m.pane(s, pt(a, R, h), pt(b, R, h), pt(b, R, h + S.pitch), pt(a, R, h + S.pitch), u0, j / nfl, u1, (j + 1) / nfl);
    }
    // Wall over the frame of each pane carries the floodlight.
    const q = (span: number) => a + (b - a) * span, rr = R + 0.05;
    m.use(cream);
    m.quad(pt(a, rr, y0), pt(q(0.2), rr, y0), pt(q(0.2), rr, yC), pt(a, rr, yC)); m.quad(pt(q(0.8), rr, y0), pt(b, rr, y0), pt(b, rr, yC), pt(q(0.8), rr, yC));
    if (lod < 2) m.use(trim).beam(pt(a, R + 0.1, y0), pt(a, R + 0.1, yC), 0.45);
  }
  if (lod < 2) { m.use(cream); for (let j = 0; j < nfl; j++) { const h = y0 + j * S.pitch; m.arc(cx, cz, R + 0.06, h, R + 0.06, h + 0.45 * S.pitch, 0, TAU, seg); } }
  m.use(trim);
  m.hoop(cx, cz, R - 1.5, R + 0.4, y0 - 0.6, y0 + 0.2, 0, TAU, seg);
  m.hoop(cx, cz, R, R + 0.6, yC, yC + 0.8, 0, TAU, seg);
  m.use(cream); m.arc(cx, cz, R - 1, yC + 0.8, R - 1, yC + 3.2, 0, TAU, seg);
  m.use(trim); m.hoop(cx, cz, R - 2, R - 0.6, yC + 3.2, yC + 3.8, 0, TAU, seg);
  m.use({ mat: 'aluminium', tint: S.cap, metal: 0.3, rough: 0.5 });
  m.arc(cx, cz, R - 1.8, yC + 3.8, 0.3, yC + 9, 0, TAU, 8);
  m.beam([cx, yC + 8.5, cz], [cx, yC + 11.5, cz], 0.35);
  m.wash = null; m.sky = 1;
}
