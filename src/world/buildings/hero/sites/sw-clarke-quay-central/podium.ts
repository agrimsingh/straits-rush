// Podium massing, ground floor and roof.
import { Rng } from '../../../core/geom';
import type { Vec2, Vec3 } from '../../../core/types';
import { frameOn } from '../../api';
import type { HeroFrame } from '../../api';
import { facade, frames, lane, parapet } from './facade';
import { art, cladColumn, litArt, panels, poster, shaded, skin, tquad, win } from './glaze';
import { arc, coarse, E, F, Kit, P2, ring, T1, W } from './kit';
import { lamp, M, S, tone, Y } from './look';
import { ATRIUM_ROOF, BODY, bodyRing, COURT, DECK, DRUM, DRUM_R, run } from './plan';
import { bench, bin, cabinet, cctv, menuBoard, planter, potPlant, table } from './props';
import { riverFace, riverFront } from './river';
import { shop, TENANTS } from './shops';
import { roofSign } from './sign';

const DOWN = lamp('#ffd6a0', 0.6);

function column(k: Kit, p: Vec2, h0: number, h1: number, r = 0.5) {
  if (k.far) return;
  const seg = k.near ? 10 : 6;
  k.use(skin(true));
  const n = k.near ? Math.max(1, Math.round((h1 - h0) / 4.5)) : 1;
  for (let i = 0; i < n; i++) cladColumn(k, p[0], p[1], r, h0 + ((h1 - h0) * i) / n, h0 + ((h1 - h0) * (i + 1)) / n, seg);
  if (!k.near) return;
  k.use(M.graniteDark); k.cyl(p[0], p[1], r + 0.04, h0, h0 + 0.25, seg, r + 0.01, false);
}
const downlight = (k: Kit, f: HeroFrame, s: number, h: number, d: number) => { if (k.near) { k.use(DOWN); k.flat(f, s - 0.15, d - 0.15, s + 0.15, d + 0.15, h - 0.03, true); } };

function rail(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, d: number) {
  if (k.far || s1 - s0 < 0.5) return;
  k.use(M.steel); k.box(f, s0, h + 1.02, d - 0.035, s1, h + 1.09, d + 0.035, k.near ? 51 : 1);
  if (!k.near) return;
  const n = Math.max(1, Math.round((s1 - s0) / 2.4));
  for (let i = 0; i <= n; i++) { const s = s0 + ((s1 - s0) * i) / n; k.box(f, s - 0.03, h, d - 0.03, s + 0.03, h + 1.02, d + 0.03, 13); }
  k.use(M.clear); k.rect(f, s0, h + 0.08, s1, h + 1.0, d);
  k.use(S('glass-clear', '#dfe6e4', { frost: 0.6 })); k.rect(f, s0, h + 0.45, s1, h + 0.65, d + 0.01);
}

/** Menu posters hung on the balustrade. */
function posters(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, d: number, seed: number) {
  if (k.far || s1 - s0 < 1) return;
  k.use(skin(true, { glow: 0.08, glowColor: '#ffe8c8' }));
  for (let x = s0 + 0.2, i = seed; x + 0.6 < s1; x += 0.85, i++) if ((i * 7) % 5 !== 3) poster(k, f, x, h + 0.25, x + 0.6, h + 0.95, d, i * 3);
}

/** Panelled soffit under the colonnade. */
function soffit(k: Kit, f: HeroFrame, s0: number, s1: number, d0: number, d1: number, h: number) {
  if (k.far) return;
  k.use(skin(true, { glow: 0.06, glowColor: '#ffd8a8' }));
  const n = Math.max(1, Math.round((s1 - s0) / 8)), w = (s1 - s0) / n;
  for (let i = 0; i < n; i++) { const a = s0 + i * w, b = a + w; tquad(k, [k.p(f, a, h, d0), k.p(f, b, h, d0), k.p(f, b, h, d1), k.p(f, a, h, d1)], 'soffit'); }
}

function steps(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, d: number) {
  const n = Math.max(2, Math.round(h / 0.16)), tread = 0.3, end = d + n * tread;
  k.use(M.granite);
  if (!k.near) { k.box(f, s0, -0.5, d, s1, h * 0.5, end, 29); return; }
  for (let i = 0; i < n; i++) {
    const y = (h * (n - i)) / n, e = d + (i + 1) * tread;
    k.use(i % 2 ? M.granite : { ...M.granite, tint: tone(M.granite.tint!, 0.96), wear: 0.45 });
    k.box(f, s0, -0.5, d, s1, y - 0.02, e, 1); k.box(f, s0, y - 0.02, d, s1, y, e - 0.02, 16);
    k.quad(k.p(f, s0, y - 0.02, e), k.p(f, s1, y - 0.02, e), k.p(f, s1, y, e - 0.02), k.p(f, s0, y, e - 0.02));
  }
  // sloping granite cheeks either side
  k.use({ ...M.granite, tint: tone(M.granite.tint!, 0.94) });
  for (const [x0, x1] of [[s0 - 0.25, s0], [s1, s1 + 0.25]]) {
    const top = (q: number) => h + 0.12 + ((0.3 - h - 0.12) * (q - d)) / (end - d);
    for (const [x, sg] of [[x0, -1], [x1, 1]]) k.quadT(k.p(f, x, -0.5, d), k.p(f, x, -0.5, end), k.p(f, x, top(end), end), k.p(f, x, top(d), d), [f.t[0] * sg, 0, f.t[1] * sg]);
    k.quadT(k.p(f, x0, top(end), end), k.p(f, x1, top(end), end), k.p(f, x1, top(d), d), k.p(f, x0, top(d), d), [0, 1, 0]);
    k.rect(f, x0, -0.5, x1, 0.3, end);
  }
  k.use(M.steel);
  const rails = s1 - s0 > 8 ? [s0 + 0.1, (s0 + s1) / 2, s1 - 0.1] : [s0 + 0.1, s1 - 0.1];
  for (const s of rails) {
    k.rod(k.p(f, s, h + 0.95, d - 0.3), k.p(f, s, h + 0.95, d), 0.03, 4);
    k.rod(k.p(f, s, h + 0.95, d), k.p(f, s, 1.05, end), 0.03, 4);
    k.post(f, s, end - 0.1, 0.025, 0, 1.08, 4); k.post(f, s, d + 0.1, 0.025, h, h + 0.92, 4);
  }
}

/** Distant stand-in for a run of shopfronts. */
function farShops(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, d: number, seed: number) {
  k.pane(f, s0, h0, s1, Y.soffit, d, win('shop', { room: 'shop', lit: 0.8, kelvin: 3800, depth: 6, seed, tint: '#98a4a2', reflect: 0.3, cell: [6, Y.soffit - h0], litShare: 1, frame: [0.05, 0.05], frameColor: '#4a4a48' }));
}

/** Fill a straight frontage with tenancies. `model` names the ones to furnish here. */
function row(k: Kit, f: HeroFrame, s0: number, s1: number, h0: number, d: number, names: string[], seed: number, depth = 6, model: string[] = []) {
  const n = names.length, w = (s1 - s0) / n;
  if (k.far) { farShops(k, f, s0, s1, h0, d, seed); return; }
  // returns that close the recess at both ends
  if (d < -0.6 && d > -4.5) { k.use(M.concrete); k.box(f, s0 - 0.3, h0 - 0.5, d - 0.3, s0, Y.soffit, -0.3, 13); k.box(f, s1, h0 - 0.5, d - 0.3, s1 + 0.3, Y.soffit, -0.3, 13); }
  names.forEach((nm, i) => { const t = TENANTS[nm]; shop(k, f, s0 + i * w, s0 + (i + 1) * w, h0, Y.soffit, d, t, seed + i * 7, t.kind === 'lobby' ? depth + 3 : depth, !!t.room || model.includes(nm)); });
}

/** Glazed ground floor on short or curved facets. */
function facetShops(k: Kit, pts: Vec2[], h0: number, d: number, seed: number, room: 'cafe' | 'shop' | 'lobby' | 'restaurant' = 'cafe') {
  if (k.far) { for (const f of frames(coarse(pts))) farShops(k, f, -0.15, f.len + 0.15, h0, d, seed); return; }
  const r = new Rng(seed), fs = frames(pts), z = fs[fs.length - 1];
  if (d < -0.6) { k.use(M.concrete); k.box(fs[0], -0.3, h0 - 0.5, d - 1, 0, Y.soffit, -0.3, 13); k.box(z, z.len, h0 - 0.5, d - 1, z.len + 0.3, Y.soffit, -0.3, 13); }
  frames(pts).forEach((f, i) => {
    const g = Math.floor(i / 3);
    k.use(S('panel', ['#4a4a48', '#6a5c50', '#8a8a86'][(g + seed) % 3], { rough: 0.6, wear: 0.2 })); k.box(f, -0.1, Y.soffit - 0.8, d - 0.1, f.len + 0.1, Y.soffit, d + 0.1, k.near ? 33 : 1);
    k.pane(f, -0.15, h0, f.len + 0.15, Y.soffit - 0.8, d, win(room === 'lobby' ? 'lobby' : 'shop', { room, lit: Math.round(r.range(0.6, 0.8) * 10) / 10, kelvin: 3600 + (g % 3) * 400, seed: seed + i, tint: '#98a4a2', reflect: 0.3, depth: 6 }));
    if (k.near) { k.use(M.dark); k.box(f, -0.05, h0, d - 0.1, 0.05, Y.soffit - 0.8, d + 0.08, 13); k.box(f, -0.15, h0, d - 0.1, f.len + 0.15, h0 + 0.12, d + 0.06, 17); }
  });
}
function blank(k: Kit, pts: Vec2[], h0: number, d: number) {
  for (const f of frames(pts)) {
    k.use(M.concrete); k.rect(f, -0.2, h0 - 0.5, f.len + 0.2, Y.soffit, d);
    if (k.near) { k.use(M.grime); k.rect(f, -0.2, h0 - 0.5, f.len + 0.2, h0 + 0.45, d + 0.015); }
  }
}

/** Cantilevered canopy on tie rods. */
function canopy(k: Kit, f: HeroFrame, s0: number, s1: number, h: number, dep: number) {
  if (k.far) return;
  k.use(M.alu); k.box(f, s0, h - 0.3, dep - 0.25, s1, h + 0.1, dep, 63);
  k.use(M.soffit); k.box(f, s0, h - 0.25, 0, s1, h, dep - 0.25, 61);
  if (!k.near) return;
  const n = Math.max(1, Math.round((s1 - s0) / 4));
  for (let i = 0; i <= n; i++) {
    const s = s0 + 0.2 + ((s1 - s0 - 0.4) * i) / n;
    k.use(M.alu); k.box(f, s - 0.1, h, 0, s + 0.1, h + 0.15, dep, 29);
    k.use(M.steel); k.rod(k.p(f, s, h + 3.2, 0.1), k.p(f, s, h + 0.1, dep - 0.4), 0.05, 5);
    if (i < n) { k.use(lamp('#ffe0b8', 0.6)); k.box(f, s + 1.8, h - 0.28, 0.6, s + 2.1, h - 0.25, dep - 0.8, 32); }
  }
}

function ground(k: Kit) {
  const rng = new Rng(77);
  const body = ring(bodyRing());
  k.use(M.soffit); k.cap(body, Y.soffit, true);
  // edge beam under the facade
  for (const r of BODY) if (!r.name.startsWith('west') && r.name !== 'tewchew2') for (const f of frames(k.far ? coarse(r.pts) : r.pts)) { k.use(M.white2); k.box(f, 0, Y.soffit - 0.35, -0.4, f.len, Y.soffit, 0.1, k.near ? 33 : 1); }

  // River front: raised dining terrace behind a colonnade.
  const rf = F(run('river')[0], run('river')[1]), L = rf.len, D = Y.deck;
  // The deep part of the terrace stops short of the angled west wall.
  const te = L - 3.2, s1Early = 91.5;
  k.use({ ...M.granite, wear: 0.5 }); k.box(rf, -2, -1.5, -14, te, D - 0.12, 0.6, 5);
  k.use(M.granite); k.box(rf, -2, D - 0.12, -0.2, te, D - 0.01, 0.66, 37);
  k.use(skin(true)); panels(k, rf, -2, -0.5, te, D - 0.12, 0.62, 'plinth', Math.round((te + 2) / 1.2));
  soffit(k, rf, -2, s1Early, -5, -0.4, Y.soffit - 0.03);
  // Tenancies from the rounded corner westward, in unit-number order (#01-70 to #01-74).
  const units: [string, number][] = [['sque', 30], ['changer', 6], ['tsujiri', 18], ['mall', 11], ['unit', 14], ['office', 12]];
  const s0 = 0.5, s1 = s0 + units.reduce((t, u) => t + u[1], 0);
  if (k.near) {
    for (let s = -2, i = 0; s < te; s += 4, i++) { k.use(s < 30 ? M.decking[(i * 7) % 4] : M.paving[(i * 7) % 4]); k.flat(rf, s, -14, Math.min(te, s + 4), 0.6, D); }
  } else { k.use(M.paving[1]); k.flat(rf, -2, -14, te, 0.6, D); }
  // fritted service core closing the west end
  k.use(M.endFrit[1]); k.box(rf, s1, -0.5, -5.4, L - 0.2, Y.soffit, 0, 12);
  k.use(skin(true)); panels(k, rf, s1, -0.5, L - 0.2, Y.soffit, 0, 'endf', 4, 2);
  cabinet(k, rf, s1 + 2.4, 0, 0.08, 1.9);
  const nc = 11, cw = (L - 4) / nc;
  for (let i = 0; i < nc; i++) column(k, P2(rf, 1 + i * cw, -0.6), D, Y.soffit, 0.45);
  // stairs down to the promenade, one in every third structural bay
  for (let i = 0; i < nc; i++) {
    const a = 1 + i * cw, b = Math.min(a + cw, s1), c = a + cw * 0.3;
    if (i % 3 === 0) { steps(k, rf, c - 1.2, c + 1.2, D, 0.6); rail(k, rf, a + 0.3, c - 1.3, D, 0.4); rail(k, rf, c + 1.3, b - 0.3, D, 0.4); }
    else { rail(k, rf, a + 0.3, b - 0.3, D, 0.4); if (a < 55) posters(k, rf, a + 0.4, b - 0.4, D, 0.45, i); }
    if (i % 3 === 0 && a < 55) posters(k, rf, c + 1.4, b - 0.4, D, 0.45, i + 2);
    for (const x of [a + 2, a + 6]) if (x < s1) for (const d of [-1.8, -3.8]) downlight(k, rf, x, Y.soffit, d);
    if (i % 4 === 1) k.spill(k.p(rf, c, 4.2, 0.5), '#ffcf98', 1.3, 16);
    else k.light(k.p(rf, c, 4.6, -2.5), '#ffcf98', 0.5, 9);
    if (i % 4 === 2) bin(k, rf, b - 1, D, -0.5);
    if (i % 3 === 1) cctv(k, rf, c + 1, Y.soffit, -1.2);
  }
  let a = s0;
  if (k.far) farShops(k, rf, s0, s1, D, -5, 100);
  else units.forEach(([nm, w], i) => {
    const b = a + w, c = a + w / 2, t = TENANTS[nm];
    shop(k, rf, a, b, D, Y.soffit, -5, t, 100 + i * 7, t.kind === 'lobby' ? 9.5 : 6.5, !!t.room || nm === 'mall');
    if (t.kind === 'food' || t.kind === 'cafe') {
      for (let x = a + 1.8; x < b - 1.5; x += 2.9) {
        const bay = Math.floor((x - 1) / cw), stairX = 1 + bay * cw + cw * 0.3;
        if (bay % 3 === 0 && Math.abs(x - stairX) < 2.2) continue;
        table(k, rf, x + rng.range(-0.2, 0.2), D, -1.9 + rng.range(-0.3, 0.3), nm === 'sque' ? (Math.floor(x) % 3 ? 0 : 4) : i, false, rng.range(-0.15, 0.15));
      }
      potPlant(k, rf, a + 0.8, D, -4.3, i); potPlant(k, rf, b - 0.8, D, -4.3, i + 1);
      if (nm === 'sque') for (const x of [a + 8.4, a + 9.6, a + 11.2, a + 15.4, a + 22.8]) potPlant(k, rf, x, D, -4.4, 0, false, 0.75);
    } else if (t.kind === 'lobby') { potPlant(k, rf, c - 3, D, -4.2, 2, false, 1.3); potPlant(k, rf, c + 3, D, -4.2, 2, false, 1.3); }
    a = b;
  });
  // Rounded corner, skirted with white slats below the EIGHT sign.
  const drum = run('drum');
  k.use(M.granite); k.prism(ring(arc(DRUM, DRUM_R + 0.6, 0, 350, k.far ? 8 : 18)), -1.5, D);
  // The shopfront carries on behind the corner on the same line.
  k.pane(rf, -5, D, s0, Y.soffit, -5, win('shop', { room: 'restaurant', lit: 0.8, kelvin: 3600, seed: 200, tint: '#98a4a2', reflect: 0.3, depth: 6 }));
  drum.forEach((p, i) => { if (i % 2 === 0 && i < drum.length - 1) { const q: Vec2 = [DRUM[0] + (p[0] - DRUM[0]) * 0.88, DRUM[1] + (p[1] - DRUM[1]) * 0.88]; column(k, W(...q), D, Y.soffit, 0.3); } });
  frames(drum).forEach((f) => {
    if (k.near) { k.use(art('white', { glow: 0.02, glowColor: '#ffe8c8' })); for (let x = 0.04; x < f.len; x += 0.2) k.box(f, x, Y.soffit - 1.5, 0.08, x + 0.1, Y.soffit, 0.26, 13); }
    else if (!k.far) { k.use(M.white); k.rect(f, 0, Y.soffit - 1.5, f.len, Y.soffit, 0.2); }
  });
  if (!k.far) {
    const ef = F(drum[1], drum[5]);
    k.use(S('panel', '#26282a', { rough: 0.6 })); k.box(ef, 0.1, Y.soffit + 1.2, 0, ef.len - 0.1, Y.soffit + 3.3, 0.7, 60);
    k.use(litArt('s_eight', 0.6, '#ffffff')); k.rect(ef, 0.1, Y.soffit + 1.2, ef.len - 0.1, Y.soffit + 3.3, 0.71);
  }
  frames(drum).forEach((f, i) => { rail(k, f, 0, f.len, D, 0.3); if (i % 2) posters(k, f, 0.1, f.len, D, 0.35, i); });
  table(k, rf, -2.5, D, -2.2, 0, false, 0.3); table(k, rf, -0.2, D, -3.6, 0, false, 1.2); table(k, rf, -3.6, D, -4.0, 4, false, 0.8);
  menuBoard(k, rf, 0.6, D, -0.2, 3, 0.3); menuBoard(k, rf, 9.5, D, -0.3, 5, -0.2); menuBoard(k, rf, 26.5, D, -0.3, 6, 0.2);

  // Atrium entrance.
  const at = frames(run('atrium'));
  k.use(M.granite); k.prism(ring(ATRIUM_ROOF), -1.5, D);
  facetShops(k, run('atrium').slice(0, 2), D, -0.5, 220, 'lobby');
  row(k, at[1], 0.5, at[1].len - 0.5, D, -0.5, ['mall'], 230, 9, ['mall']);
  const rc = frames(run('recess'))[0];
  row(k, rc, 0.5, rc.len, D, -1, ['yoshi'], 240, 6);
  k.use(M.dark); k.rect(rc, 0, D, 0.5, Y.soffit, -1); k.box(rc, rc.len, D, -1.3, rc.len + 1.1, Y.soffit, -0.9, 13);
  const af = F([128, 0.9], [105, 0.2]);
  steps(k, af, 6, af.len - 4, D, 0);
  k.spill(k.p(af, af.len / 2, 4, 1), '#ffd8a8', 1.3, 16);

  // West end and Tew Chew Street.
  const G = 0.1;
  const west = [...frames(run('west')), ...frames(run('west1')), ...frames(run('west2'))];
  west.forEach((f, i) => { if (k.far) { k.use(M.endFrit[1]); k.rect(f, 0, -0.5, f.len, Y.soffit); return; } k.use(M.granite); k.rect(f, 0, -0.5, f.len, 0.4, 0); lane(k, f, 0.4, 1, rng, Y.soffit - 0.4, i < 2 ? M.endFrit : M.laneFrit); });
  cabinet(k, west[1], 3.6, -0.3, 0.1, 1.6);
  // covered drop-off on Tew Chew Street
  const tc = frames(run('tewchew'))[0], dep = -11;
  const shade = S('concrete', '#55585a', { wear: 0.4, ao: 0.6 });
  k.use(shade); k.rect(tc, 0, -0.5, tc.len, Y.soffit, dep); k.box(tc, -0.3, -0.5, dep, 0, Y.soffit, -0.3, 8); k.box(tc, tc.len, -0.5, dep, tc.len + 0.3, Y.soffit, -0.3, 4);
  if (!k.far) { k.use({ ...M.soffit, tint: '#8a8c8c', ao: 0.7 }); k.flat(tc, 0, dep, tc.len, -1, Y.soffit - 0.05, true); }
  k.pane(tc, tc.len * 0.4, G, tc.len * 0.6, 3.4, dep + 0.05, { photo: 'lobby', room: 'lobby', lit: 0.35, kelvin: 3800, seed: 301, tint: '#98a4a2', reflect: 0.3, depth: 6, bars: [3, 1], frameColor: '#3a3c3e' });
  k.use(S('louvre', '#3e4244')); k.rect(tc, 3, G, 9, 3.8, dep + 0.05);
  for (let i = 0; i <= 4; i++) { const x = 1 + ((tc.len - 2) * i) / 4; column(k, P2(tc, x, -0.8), -0.3, Y.soffit, 0.5); if (i > 0 && i < 4) column(k, P2(tc, x, -6.5), -0.3, Y.soffit, 0.5); }
  for (let x = 5; x < tc.len; x += 8) downlight(k, tc, x, Y.soffit - 0.05, -4);
  for (const f of frames(run('tewchew2'))) { if (k.far) { k.use(M.laneFrit[1]); k.rect(f, 0, -0.5, f.len, Y.soffit); continue; } k.use(M.granite); k.rect(f, 0, -0.5, f.len, 0.4, 0); lane(k, f, 0.4, 1, rng, Y.soffit - 0.4, M.laneFrit); }
  const core = frames(run('core'))[0];
  row(k, core, 2, core.len - 2, G, -0.5, ['office'], 320, 7, ['office']);
  k.use(M.concrete); k.rect(core, 0, -0.5, 2, Y.soffit, -0.5); k.rect(core, core.len - 2, -0.5, core.len, Y.soffit, -0.5);

  // Undercroft frontage.
  const uc = frames(run('undercroft'));
  row(k, uc[0], 1, uc[0].len - 1, G, -1, ['subway', 'craftsmen'], 340, 6);
  k.use(M.concrete); k.rect(uc[0], 0, -0.5, 1, Y.soffit, -1); k.rect(uc[0], uc[0].len - 1, -0.5, uc[0].len, Y.soffit, -1); 
  facetShops(k, run('undercroft').slice(1), G, -0.2, 350, 'lobby');
  const wb = frames(run('wingback'))[0];
  row(k, wb, 0.5, wb.len - 0.5, G, -0.5, ['mall'], 360, 7);
  k.use(M.concrete); k.rect(wb, -0.2, -0.5, 0.5, Y.soffit, -0.5); k.rect(wb, wb.len - 0.5, -0.5, wb.len, Y.soffit, -0.5);

  // Eu Tong Sen Street.
  const wing = run('wing');
  facetShops(k, wing.slice(0, 6), G, -1.5, 370, 'cafe');
  if (!k.far) { const yf = frames(wing)[3]; k.sign(yf, 0.2, 4.95, yf.len - 0.2, 5.45, -1.35, 'YA KUN', '#f0e8d8', 0.45); }
  const wf = frames(wing)[5];
  row(k, wf, 0.5, wf.len - 1, G, -1.5, ['starbucks'], 380, 7);
  k.use(M.dark); k.rect(wf, -0.5, -0.5, 0.5, Y.soffit, -1.5); k.rect(wf, wf.len - 1, -0.5, wf.len, Y.soffit, -1.5); 
  k.use(M.dark); k.bevel(wf, 0, 5.5, -0.2, wf.len, 5.9, 1.4, 0.06, 61);
  facetShops(k, run('court'), G, -1, 390, 'shop');
  const ct = frames(run('court'));
  if (!k.far) { k.sign(ct[3], 0.2, 4.95, 2.6, 5.45, -0.85, 'Mr Coconut', '#f0e8d8', 0.45); }
  const sf = frames(run('street'))[0];
  row(k, sf, 1, sf.len - 1, G, -4, ['burger', 'mall', 'mookata', 'cheers', 'tsuiwah'], 400, 6);
  k.use(M.concrete); k.rect(sf, 0, -0.5, 1, Y.soffit, -4); k.rect(sf, sf.len - 1, -0.5, sf.len, Y.soffit, -4); 
  for (let i = 0; i <= 5; i++) column(k, P2(sf, 1 + ((sf.len - 2) * i) / 5, -0.8), -0.3, Y.soffit, 0.55);
  for (let x = 4; x < sf.len; x += 6) downlight(k, sf, x, Y.soffit, -2.2);
  k.spill(k.p(sf, sf.len / 2, 4.2, 0.5), '#ffd8a8', 1.3, 16);
  canopy(k, sf, sf.len - 28, sf.len - 5, 7.4, 3.2);
  // low wall in front of the restaurant at the east end
  if (!k.far) {
    k.use({ ...M.white, wear: 0.3 }); k.bevel(sf, sf.len - 10, -0.3, 0.1, sf.len + 0.5, 1.1, 0.4, 0.04, 61); k.box(sf, sf.len - 10, -0.3, 0.1, sf.len + 0.5, 1.1, 0.4, 2);
    k.use(M.steel); k.box(sf, sf.len - 10, 1.3, 0.22, sf.len + 0.5, 1.35, 0.28, 51);
  }
  facetShops(k, run('nose'), G, -3, 420, 'restaurant');
  const nose = run('nose');
  nose.forEach((p, i) => { if (i % 2 === 1) column(k, P2(frames(nose)[Math.min(i, 6)], 0, -0.8), -0.3, Y.soffit, 0.5); });
  const bf = frames(run('bay'));
  row(k, bf[0], 1, bf[0].len - 1, G, -2.5, ['unit'], 430, 6);
  k.use(M.concrete); k.rect(bf[0], 0, -0.5, 1, Y.soffit, -2.5); k.rect(bf[0], bf[0].len - 1, -0.5, bf[0].len, Y.soffit, -2.5); 
  blank(k, run('bay').slice(1), 0, 0);
  facetShops(k, run('north'), G, -3, 440, 'cafe');
  frames(run('north')).forEach((f, i) => { if (i % 2 === 0) column(k, P2(f, 0, -0.8), -0.3, Y.soffit, 0.45); });
  // paving under the overhangs
  k.use(M.paving[1]); k.cap(body, 0.06);
  for (let x = 8; x < sf.len; x += 17) { bin(k, sf, x, G, -0.8); cctv(k, sf, x + 3, Y.soffit, -1.5); }
  for (const x of [3.5, bf[0].len - 3.5]) { table(k, bf[0], x, G, -1.2, 1, false, 0.1); }
  bench(k, uc[0], 6, 0.05, 2.5); bench(k, uc[0], 18, 0.05, 2.5); potPlant(k, uc[0], 12, 0.05, 0.2, 2, false, 1.3);
}

function undercroft(k: Kit) {
  const deck = ring(DECK), h0 = Y.roof - 3;
  // two openings in the deck
  const holes = k.far ? [] : [ring([E(3, -5), E(11, -5), E(11, -12), E(3, -12)]), ring([T1(14, 3), T1(23, 3), T1(23, 9), T1(14, 9)])];
  k.use(M.soffit); k.cap(deck, h0, true, holes);
  k.use(M.roofPale); k.cap(deck, Y.roof + 0.02, false, holes);
  k.use(M.white);
  for (const r of [deck, ...holes.map((h) => h.slice().reverse())]) k.strip(r, h0, Y.parapet);
  for (const h of holes) k.strip(h, h0, Y.parapet);
  const outer: Vec2[] = [E(0, -27.4), E(0, 0), E(22.5, 0)];
  for (const f of frames(outer)) {
    if (!k.far) { k.use(M.white); k.box(f, 0, Y.roof, -0.4, f.len, Y.parapet, -0.3, 2); }
    const nb = Math.round(f.len / 1.8);
    k.use(skin(shaded(f))); panels(k, f, 0, h0, f.len, Y.parapet, 0.03, 'box', nb, 2);
    if (k.near) {
      k.use(M.podFrameDark);
      for (let j = 0; j <= nb; j++) k.box(f, (j * f.len) / nb - 0.05, h0, 0.03, (j * f.len) / nb + 0.05, Y.parapet, 0.1, 13);
      for (const y of [h0, h0 + 2.05, Y.parapet - 0.1]) k.box(f, 0, y, 0.03, f.len, y + 0.1, 0.09, 49);
    }
  }
  for (const p of [E(1.5, -1.5), E(1.5, -14), E(1.5, -26), E(12, -1.5), T1(13, 6), T1(24, 10), E(8, -20)]) column(k, W(...p), -0.3, h0, 0.75);
  // connector that meets the link bridge to Soho 2
  const lf = F(E(0, -27.4), E(0, -6.8));
  k.use(M.soffit); k.box(lf, 0, 14.2, -9, lf.len, 14.6, 0, 63);
  k.use(M.white); k.box(lf, 0, 17.8, -9, lf.len, 18.2, 0, 63);
  for (const [f, a, b] of [[lf, 0, lf.len], [frameOn(P2(lf, 0, -9), P2(lf, 0, 0)), 0, 9], [frameOn(P2(lf, lf.len, 0), P2(lf, lf.len, -9)), 0, 9], [frameOn(P2(lf, lf.len, -9), P2(lf, 0, -9)), 0, lf.len]] as [HeroFrame, number, number][]) {
    k.pane(f, a, 14.6, b, 17.8, -0.1, { photo: 'lobby', room: 'lobby', tint: '#8aa0a0', reflect: 0.35, lit: 0.5, kelvin: 3600, cell: [6, 3.2], litShare: 0.8, bars: [3, 1], seed: 5 });
  }
  for (const s of [3, lf.len - 3]) column(k, P2(lf, s, -7), -0.3, 14.2, 0.6);
  k.use(M.paving[1]); k.cap(deck, 0.05);
  if (k.near) for (let a = 4; a < 14; a += 5) for (let b = -24; b < -14; b += 5) { const p = W(...E(a, b)); k.use(DOWN); k.cap([[p[0] - 0.2, p[1] - 0.2], [p[0] + 0.2, p[1] - 0.2], [p[0] + 0.2, p[1] + 0.2], [p[0] - 0.2, p[1] + 0.2]], h0 - 0.05, true); }
  const sp = W(...E(8, -10)); k.spill([sp[0], k.g + 5, sp[1]], '#ffd8a8', 1.2, 16);
  roofSign(k, F(E(0, 0), E(22.5, 0)), 11.5, Y.parapet - 0.6, -1.5, 4.4);
}

const PALE = art('white', { glow: 0.01, glowColor: '#f0f4ff', ao: 1.6, tint: '#eef4ff' });

function atriumRoof(k: Kit) {
  const r = ring(ATRIUM_ROOF), h0 = Y.roof - 1.0;
  const soffitLit = art('white', { glow: 0.03, glowColor: '#ffd8a8', tint: '#c8ccce' });
  k.use(soffitLit); k.cap(r, h0, true);
  k.use(M.roofPale); k.cap(r, Y.roof + 0.02);
  k.use(M.white); k.strip(r, h0, Y.parapet);
  const edge: Vec2[] = [[128, 0.9], [114.3, 0], [104, 0.2]];
  parapet(k, edge);
  // deep slatted fascia raking back under the canopy edge
  const drop = 1.3, rake = 3.4;
  for (const g of frames(edge)) {
    k.use(skin(true)); panels(k, g, 0, h0, g.len, Y.roof, 0.06, 'frit', Math.max(1, Math.round(g.len / 1.9)));
    k.use(art('white', { glow: 0.01, glowColor: '#ffe8c8', tint: '#b4babe' }));
    k.quadT(k.p(g, 0, h0 - drop, -rake), k.p(g, g.len, h0 - drop, -rake), k.p(g, g.len, h0, 0.06), k.p(g, 0, h0, 0.06), [g.n[0], -1, g.n[1]]);
    if (k.near) {
      k.use(PALE);
      for (let x = 0.2; x < g.len; x += 0.9) k.quadT(k.p(g, x, h0 - drop - 0.12, -rake), k.p(g, x, h0 - 0.12, 0.04), k.p(g, x, h0, 0.04), k.p(g, x, h0 - drop, -rake), [g.t[0], 0, g.t[1]]);
      for (let x = 0.2; x < g.len; x += 0.9) k.quadT(k.p(g, x, h0 - drop - 0.12, -rake), k.p(g, x + 0.4, h0 - drop - 0.12, -rake), k.p(g, x + 0.4, h0 - 0.12, 0.04), k.p(g, x, h0 - 0.12, 0.04), [g.n[0], -1, g.n[1]]);
    }
  }
  const f = F([128, 0.9], [104, 0.2]), back = -5;
  if (k.near) {
    k.use(art('white', { glow: 0.01, glowColor: '#ffe8c8', tint: '#8e9498' })); for (let s = 1; s < f.len - 1; s += 1.2) k.box(f, s, h0 - 0.35, back, s + 0.14, h0, -rake + 0.6, 44);
    for (let s = 4; s < f.len - 2; s += 5) downlight(k, f, s, h0, -4.2);
  }
  // white-gridded jamb closing the east side of the opening
  const a1 = 2.6, d = -0.6, rows = 9, rh = (h0 - Y.deck) / rows;
  const pier = (g: HeroFrame, nb: number) => {
    k.use(skin(true)); panels(k, g, 0, Y.deck, g.len, h0, 0, 'box', nb, rows);
    if (k.far) return;
    k.use(PALE);
    for (let i = 0; i <= nb; i++) { const x = (g.len * i) / nb, w = i === 0 || i === nb ? 0.22 : 0.07; k.box(g, x - w, Y.deck, -0.05, x + w, h0, 0.18, 13); }
    for (let i = 0; i <= rows; i++) { const y = Y.deck + i * rh; k.box(g, 0, y - 0.07, -0.05, g.len, y + 0.07, 0.14, k.near ? 49 : 1); }
  };
  pier(frameOn(P2(f, -0.1, d), P2(f, a1, d)), 2);
  pier(k.side(f, a1, back, d, 1), 3);
  // tall recessed curtain wall across the mouth of the atrium, open at entrance level
  const g0 = a1, g1 = f.len + 0.5, fl = (h0 - Y.soffit) / 4, nb = Math.round((g1 - g0) / 1.6), bw = (g1 - g0) / nb, nc = Math.max(1, Math.round(nb / 4));
  const glass = (i: number) => win(i % 2 ? 'mall' : 'mallB', { room: 'lobby', lit: 0.6, kelvin: 4200, cell: [(g1 - g0) / nc, fl - 0.4], litShare: 0.9, bars: [Math.round(nb / nc), 2], frameColor: '#7a8488', seed: 720 + i });
  // the first bays are clear, showing the stair inside
  const c1 = k.near ? g0 + 6 * bw : g0, inner = back - 3.2;
  if (k.near) {
    k.use(art('white', { glow: 0.04, glowColor: '#ffe0b8', tint: '#7c8486' }));
    k.rect(f, g0 - 2, Y.soffit, c1 + 4, h0, inner); k.box(f, c1 + 4, Y.soffit, inner, c1 + 4.2, h0, back, 4);
    k.use(M.clear); k.rect(f, g0, Y.soffit, c1, h0, back);
  }
  if (k.far) k.pane(f, g0, Y.soffit, g1, h0, back, { ...glass(0), cell: [(g1 - g0) / nc, fl], frame: [0, 0.1], frameColor: '#d6d8d4' });
  else for (let i = 0; i < 4; i++) {
    const y = Y.soffit + i * fl;
    if (k.near) {
      const n2 = nb - 6, m2 = Math.max(1, Math.round(n2 / 4));
      k.pane(f, c1, y + 0.4, g1, y + fl, back, { ...glass(i), cell: [(g1 - c1) / m2, fl - 0.4], bars: [Math.round(n2 / m2), 2] });
      // switchback stair behind the clear bays
      const x0 = g0 + 1.6, x1 = c1 - 1.4, flip = i % 2 === 1, ya = y + 0.3, yb = y + fl;
      k.use(art('white', { glow: 0.03, glowColor: '#ffe0b8', tint: '#e0e2e0' }));
      k.bar(f, flip ? x1 : x0, ya, flip ? x0 : x1, yb, 0.45, inner + 0.6, inner + 2.2);
      k.box(f, flip ? g0 : x1, yb - 0.2, inner, flip ? x0 : c1 + 4, yb + 0.15, inner + 2.2, 61);
      k.use(M.steel); k.bar(f, flip ? x1 : x0, ya + 1.1, flip ? x0 : x1, yb + 1.0, 0.08, inner + 2.1, inner + 2.2);
      k.use(art('white', { glow: 0.01, glowColor: '#ffe8c8', tint: '#b8bec2' }));
      for (let j = 1; j < nb; j++) { const x = g0 + j * bw; k.box(f, x - 0.05, y + 0.4, back, x + 0.05, y + fl, back + 0.12, 13); }
      k.box(f, g0, y + fl * 0.6, back, c1, y + fl * 0.6 + 0.08, back + 0.1, 49);
    } else k.pane(f, g0, y + 0.4, g1, y + fl, back, glass(i));
    k.use(PALE); k.box(f, g0, y, back - 0.5, g1, y + 0.4, back + 0.25, 49);
  }
  k.use(soffitLit); k.flat(f, g0, -15, g1 - 0.6, back - 0.5, Y.soffit, true);
  for (const x of [g0 + 6, g0 + 13]) column(k, P2(f, x, back - 0.2), Y.deck, Y.soffit, 0.4);
}

/** Diagrid glass canopy over the round courtyard. */
function courtCanopy(k: Kit) {
  const c = W(...E(...COURT)), R = 11, h = Y.roof + 0.8, n = k.near ? 16 : k.far ? 8 : 10;
  const pt = (i: number, t: number): Vec3 => { const a = (i / n) * Math.PI * 2; return [c[0] + Math.cos(a) * R * t, k.g + h + 3 * (1 - t * t), c[1] + Math.sin(a) * R * t]; };
  const rings = k.far ? [0.02, 0.6, 1] : [0.02, 0.4, 0.7, 1];
  k.use(k.near ? M.canopyGlass : S('spandrel', '#9fb0b4', { rough: 0.2 }));
  for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < n; i++) k.quadT(pt(i, rings[j]), pt(i + 1, rings[j]), pt(i + 1, rings[j + 1]), pt(i, rings[j + 1]), [0, 1, 0]);
  if (k.far) return;
  k.use(M.alu);
  for (let i = 0; i < n; i++) {
    k.rod(pt(i, 1), pt(i + 1, 1), 0.25, 6);
    if (k.near) for (let j = 1; j < 3; j++) { k.rod(pt(i, rings[j]), pt(i + 1, rings[j + 1]), 0.08, 3); k.rod(pt(i + 1, rings[j]), pt(i, rings[j + 1]), 0.08, 3); }
  }
}

function roof(k: Kit) {
  const rng = new Rng(91), body = ring(bodyRing());
  k.use(M.roofPale); k.cap(body, Y.roof);
  for (const r of BODY) if (r.name !== 'atrium' && r.name !== 'recess' && r.name !== 'undercroft' && r.name !== 'core' && (k.far || (r.style !== 'band' && r.style !== 'end'))) parapet(k, r.pts);
  // raised fritted plant box at the west corner
  const box: Vec2[] = [[0, 0], [0, 7], [1.5, 11], [16, 11], [16, 0], [0, 0]], rh = 2.5, bt = Y.roof + 3 * rh;
  for (const f of frames(box)) {
    const nb = Math.max(1, Math.round(f.len / 1.8));
    k.use(skin(shaded(f))); panels(k, f, 0, Y.roof, f.len, bt, 0, 'box', nb, 3, nb); const bw = f.len / nb;
    if (!k.near) continue;
    k.use(M.podFrameDark);
    for (let j = 0; j <= nb; j++) k.box(f, j * bw - 0.06, Y.roof, 0, j * bw + 0.06, bt, 0.07, 13);
    for (let i = 1; i <= 3; i++) k.box(f, 0, Y.roof + i * rh - 0.08, 0, f.len, Y.roof + i * rh + 0.04, 0.06, 49);
  }
  k.use(M.roof); k.cap(ring(box.slice(0, -1)), bt);
  // pergola along the river
  const rf = F([DRUM[0], 0], [0, 0]), ph = Y.roof + 3.4, pe = DRUM[0] - 17;
  if (!k.far) {
    k.use(PALE);
    const ps = DRUM[0] - 84;
    for (let s = ps; s <= pe; s += 3.85) k.box(rf, s, ph - 0.4, -7, s + 0.32, ph, -0.4, k.near ? 63 : 17);
    for (const d of [-0.8, -3.8, -6.6]) k.box(rf, ps, ph - 0.75, d - 0.15, pe, ph - 0.4, d + 0.15, k.near ? 63 : 51);
    for (let s = ps; s <= pe; s += 7.7) for (const d of [-0.8, -6.6]) k.box(rf, s, Y.roof, d - 0.18, s + 0.36, ph - 0.7, d + 0.18, k.near ? 15 : 13);
    planter(k, rf, ps + 2, ps + 18, Y.roof, -11, -9, rng, 0.7); planter(k, rf, 60, 78, Y.roof, -11, -9, rng, 0.7);
  }
  // round roof pavilion behind the curved corner
  const seg = k.near ? 24 : k.far ? 8 : 12, pav = ring(arc([95, 9.5], 7.5, 0, 360, seg).slice(0, -1)), pa = Y.parapet + 0.9, pb = pa + 1.4;
  k.use(PALE); k.strip(pav, pa, pb);
  k.use(M.roofPale); k.cap(pav, pb);
  for (let i = 0; i < seg; i++) {
    const g = frameOn(pav[i], pav[(i + 1) % seg]);
    k.pane(g, 0, Y.roof, g.len, pa, 0, win('mallB', { room: 'cafe', lit: 0.5, kelvin: 3800, seed: 600 + i }));
    if (!k.far) { k.use(M.clear); k.rect(g, 0, pb, g.len, pb + 1.1, -0.1); }
  }
  // 'central' spans about u 36 to 55
  roofSign(k, rf, DRUM[0] - 48.5, k.far ? Y.roof + 1 : ph - 0.3, -1.8, 4.3);
  // sky garden and plant between the towers
  const gf = F(T1(40, 0), T1(90, 0));
  if (!k.far) {
    k.use(M.timber); k.box(gf, 18, Y.roof, 2, 50, Y.roof + 0.15, 9.5, 29);
    planter(k, gf, 20, 34, Y.roof + 0.15, 8, 9.5, rng, 0.7);
    const nf = F([160, 13.6], [136, 2.6]);
    k.use(M.louvre); k.box(nf, 4, Y.roof, -12, 16, Y.roof + 2.8, -6, 15); k.use(M.plant); k.box(nf, 3.9, Y.roof + 2.8, -12.1, 16.1, Y.roof + 3, -5.9, 29);
    const tf = F([17.8, 27], T1(10.5, -27));
    planter(k, tf, 4, 20, Y.roof, -4, -2, rng, 0.7);
  }
}

export function podium(k: Kit) {
  BODY.forEach((r, i) => {
    if (k.far || (r.style !== 'band' && r.style !== 'end')) facade(k, r.style, r.pts, 10 + i);
    else if (r.name === 'river') riverFront(k, r.pts[0][0]);
    else frames(r.pts).forEach((f, j) => riverFace(k, f, 30 + i * 7 + j, { end: r.style === 'end', off: j }));
  });
  ground(k); undercroft(k); atriumRoof(k); courtCanopy(k); roof(k);
}
