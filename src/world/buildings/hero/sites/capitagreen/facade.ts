// The double-skin facade: four 1.8 m modules per structural bay, a 2 m cavity and 4.8 m storeys.
import { LOCAL, type HeroFrame, type HeroMesh, type HeroModule, type HeroWindow } from '../../api';
import type { Vec2, Vec3 } from '../../../core/types';
import { clad, coarse, frames, norm, rngOf, SHELL, type K } from './kit';
import { cellAny, cellAt, INNER_W, LOOK, SKIN_W, SURF, winOf, type Cell } from './look';
import { BAYS, CAV, FACES, FH, isOpen, kindOf, lv, poly, WING, ZONE_SPANS, type Kind } from './plan';

const BW = 7.2, MODS = 4, MW = BW / MODS, COL = 0.42, SLAB_T = 0.4, HEAD = 3.6, RAIL = 1.15, FRIT = 1.3;

/** Sparse, low clumps in the trough behind the balustrade. */
function planting(q: HeroMesh, s0: number, s1: number, d: number, v: number, n: number) {
  const r = rngOf(v * 13 + 5), pos: Vec3[] = [], nrm: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
  for (let i = 0; i < n; i++) {
    if (r.chance(0.15 + (v % 4) * 0.15)) continue;
    const s = s0 + ((s1 - s0) * (i + r.range(0.2, 0.8))) / n, w = r.range(0.35, 0.7), H = r.range(0.6, 1.25), a = pos.length;
    const ring: [number, number, number][] = [[-w, 0.1, 0], [-w * 0.8, H * 0.7, 0.1], [-w * 0.2, H, 0], [w * 0.6, H * 0.85, 0.05], [w, 0.1, 0]];
    for (const [x, y, z] of ring) { pos.push([s + x, y, d + z]); nrm.push(norm([x, 0.6 + y * 0.5, 0.8])); uv.push([s + x, y]); }
    pos.push([s, H * 0.45, d + 0.3]); nrm.push(norm([0, 0.6, 1])); uv.push([s, H * 0.45]);
    for (let j = 0; j < 4; j++) idx.push(a + 5, a + j + 1, a + j);
  }
  if (idx.length) q.use({ mat: 'foliage', tint: [LOOK.plant, '#3c4a30', '#2f3d2a', '#414d33'][v % 4], ao: 0.9 }).raw(pos, nrm, uv, idx);
}

/** The cavity behind the outer skin: slab edge, soffit, column and inner glazing. */
function cavity(q: HeroMesh, fine: boolean, win: HeroWindow, D = CAV, ghost = false) {
  const f = LOCAL, e = ghost ? -0.12 : 0, t = ghost ? 0.35 : SLAB_T;
  q.use(ghost ? SURF.ghost : SURF.slab); q.rect(f, 0, -t, BW, 0, e);
  q.use(ghost ? SURF.ghostSoffit : SURF.soffit); q.box(f, 0, -t, -D, BW, 0, e, 32);
  if (fine && !ghost) { q.use(SURF.deck); q.box(f, 0, -t, -D, BW, 0, 0, 16); }
  q.use(ghost ? SURF.ghost : SURF.columnIn); q.box(f, 0, 0, -D, COL * 2, FH - t, -D * 0.5, SHELL);
  q.use(ghost ? SURF.ghostSoffit : SURF.head); q.rect(f, 0, HEAD, BW, FH - t, -D);
  q.pane(f, 0, 0, BW, HEAD, -D, { ...win, seed: 1 });
}

function nearBay(m: HeroMesh, kind: Kind, v: number, fine: boolean): HeroModule {
  return m.module(`bay-${kind}${v}${fine ? 'f' : ''}`, (q) => {
    const f = LOCAL, top = FH - SLAB_T;
    if (kind === 'u') {
      if (LOOK.double) {
        cavity(q, fine, { ...SKIN_W, mullion: false }, LOOK.cavity, true);
        q.use(SURF.frit); q.rect(f, 0, -0.35, BW, FRIT, -0.06);
        q.use(SURF.outer); q.rect(f, 0, -SLAB_T, BW, top, 0.05);
        q.use(SURF.mullion);
        for (let i = 0; i < MODS; i++) q.rect(f, i * MW, -SLAB_T, i * MW + LOOK.mullionW, top, 0.1);
        q.rect(f, 0, -SLAB_T, BW, -SLAB_T + 0.08, 0.1);
        return;
      }
      // one skin standing for both: the fritted band low on each panel reads paler than the vision glass
      const D = LOOK.cavity;
      q.pane(f, 0, -SLAB_T, BW, FRIT - 0.3, 0, { ...SKIN_W, room: 'office', blind: 1, reflect: Math.min(1, LOOK.skinRefl + 0.2), depth: 1, see: 0.6, seed: 3 });
      q.use(SURF.ghostSoffit); q.box(f, 0, -SLAB_T, -D, BW, FRIT - 0.3, 0, 16 | 32);
      q.use(SURF.ghost); q.box(f, 0, FRIT - 0.3, -D, COL * 2, top, -D * 0.4, SHELL);
      q.pane(f, 0, FRIT - 0.3, BW, top, -D, { ...SKIN_W, seed: 1 });
      return;
    }
    cavity(q, fine, INNER_W);
    if (kind === 'g') {
      const w = MW * LOOK.strip;
      q.use(SURF.rail); q.rect(f, 0, 0, BW, RAIL, -0.12);
      q.use(SURF.strip);
      for (let i = 0; i < MODS; i++) { const s = i * MW + (MW - w) / 2; q.box(f, s, -SLAB_T, 0.05, s + w, top, 0.2, fine && !LOOK.stripVeil ? SHELL : 1); }
    } else {
      q.use(SURF.handrail); q.rect(f, 0, 1.0, BW, 1.12, -0.1);
      if (fine) q.rect(f, 0, 0.55, BW, 0.62, -0.1);
    }
    planting(q, 1.3, BW - 0.3, -0.7, v, fine ? 7 : 4);
  });
}

/** Runs of equal kind along one floor. */
function runs(fi: number, L: number, key: (b: number) => string) {
  const out: { a: number; b: number; k: string }[] = [];
  for (let b = 0; b < BAYS[fi]; b++) {
    const k = key(b), last = out[out.length - 1];
    if (last && last.k === k) last.b = b + 1; else out.push({ a: b, b: b + 1, k });
  }
  return out;
}
const kindAt = (fi: number, b: number, L: number): Kind | 'x' => (isOpen(fi, b, L) ? 'x' : kindOf(fi, b, L));

/** Maximal rectangles of one kind on a face. */
function blocks(fi: number) {
  const out: { a: number; b: number; l0: number; l1: number; k: Kind }[] = [];
  for (const [l0, l1] of ZONE_SPANS) for (const r of runs(fi, l0, (b) => kindAt(fi, b, l0))) {
    if (r.k === 'x') continue;
    const below = out.find((o) => o.a === r.a && o.b === r.b && o.k === r.k && o.l1 === l0 - 1);
    if (below) below.l1 = l1; else out.push({ a: r.a, b: r.b, l0, l1, k: r.k as Kind });
  }
  return out;
}

const q2 = (v: number) => Math.round(v * 4) / 4;

export function facade(k: K) {
  if (k.lod === 0) near(k); else if (k.lod === 1) mid(k); else far(k);
}

function near(k: K) {
  const { m, g } = k;
  FACES.forEach((f, fi) => {
    const n = BAYS[fi], w = f.len / n, fine = fi !== 2 && fi !== 3;
    for (let L = 3; L <= 36; L++) for (let b = 0; b < n; b++) {
      const kd = kindAt(fi, b, L); if (kd === 'x') continue;
      const c = cellAt(fi, b, L), win = winOf(c, kd === 'u' ? (LOOK.double ? 1.3 : 1) : LOOK.innerNight);
      const mod = nearBay(m, kd, kd === 'u' ? 0 : (L * 7 + b * 5 + fi * 3 + ((L * b) % 5)) % 8, fine);
      const band = { lit: (win.lit ?? 0) * 0.5, kelvin: win.kelvin, seed: c.seed + 5000 };
      m.place(mod, f, b * w, g + lv(L), 0, { scale: [w / BW, 1, 1], win: (o) => (o.depth === 1 ? band : win) });
    }
    // close the ends of recessed blocks
    coarse(m, [f.o[0], g, f.o[1]], (q) => {
      q.use(SURF.columnIn);
      for (const B of blocks(fi)) q.reveal(f, B.a * w + 0.02, g + lv(B.l0) - 0.02, B.b * w - 0.02, g + lv(B.l1 + 1) - SLAB_T - 0.02, -(B.k === 'u' ? LOOK.cavity : CAV), 0);
    });
  });
  const wing = frames(poly(WING));
  for (const i of [1, 2, 3]) {
    const f = wing[i], n = Math.max(1, Math.round(f.len / 7)), w = f.len / n;
    for (const L of [3, 4]) for (let b = 0; b < n; b++) m.place(nearBay(m, 'o', b % 4, true), f, b * w, g + lv(L), 0, { scale: [w / BW, 1, 1], win: winOf(cellAny(i * 5 + b, L)) });
  }
}

/** One floor of a run at mid distance, with its own night state. */
function midFloor(m: HeroMesh, f: HeroFrame, kd: Kind, s0: number, s1: number, y: number, bays: number, c: Cell, seed: number) {
  const w = (s1 - s0) / bays, win = { ...winOf(c, kd === 'u' ? LOOK.midNight : LOOK.midNight * LOOK.innerNight), seed, litShare: LOOK.midShare, blind: c.blind * 0.6, cell: [w / 2, FH] as [number, number], bars: [2, 1] as [number, number] };
  if (kd === 'u') {
    // a shallow recess stands for the cavity: fritted band, then the inner glazing behind it
    m.use(SURF.midBand); m.rect(f, s0, y - SLAB_T, s1, y + 0.7, -0.1);
    m.pane(f, s0, y + 0.7, s1, y + FH - SLAB_T, -MID_U, { ...SKIN_W, ...win, reflect: LOOK.midRefl, see: LOOK.midSee, frame: [0.1, 0], frameColor: LOOK.mullion, mullion: false });
    m.use(SURF.ghostSoffit); m.box(f, s0, y - SLAB_T, -MID_U, s1, y, -0.1, 32);
    return;
  }
  m.pane(f, s0, y, s1, y + FH - SLAB_T, -CAV, { ...INNER_W, ...win, reflect: LOOK.midInnerRefl, mullion: false, frame: [0.08, kd === 'g' ? 0.26 : 0.1], frameColor: kd === 'g' ? LOOK.midStrip : LOOK.columnIn });
  m.use(SURF.slab); m.rect(f, s0, y - SLAB_T, s1, y, 0);
  m.use(SURF.soffit); m.box(f, s0, y - SLAB_T, -CAV, s1, y, 0, 32);
}
const MID_U = 0.9;

function mid(k: K) {
  const { m, g } = k;
  FACES.forEach((f, fi) => {
    const n = BAYS[fi], w = f.len / n, mw = w / MODS, sw = mw * LOOK.strip;
    coarse(m, [f.o[0], g, f.o[1]], (q) => {
      for (let L = 3; L <= 36; L++) {
        const key = (b: number) => `${kindAt(fi, b, L)}|${q2(cellAt(fi, b, L).lit)}`;
        for (const r of runs(fi, L, key)) {
          const kd = r.k[0] as Kind | 'x'; if (kd === 'x') continue;
          const c = cellAt(fi, r.a, L);
          midFloor(q, f, kd, r.a * w, r.b * w, g + lv(L), r.b - r.a, { ...c, lit: q2(c.lit) }, 1000 + fi * 400 + L * 8 + r.a);
        }
      }
      // columns and strips run unbroken up each block
      for (const B of blocks(fi)) {
        const y0 = g + lv(B.l0), y1 = g + lv(B.l1 + 1) - SLAB_T, D = B.k === 'u' ? MID_U : CAV;
        q.use(B.k === 'u' ? SURF.ghost : SURF.columnIn);
        for (let i = B.a; i < B.b; i++) q.rect(f, i * w, y0, i * w + COL * 1.8, y1, -D + 0.4);
        if (B.k === 'g') {
          q.use(SURF.midStrip);
          for (let i = B.a * MODS; i < B.b * MODS; i++) { const s = i * mw + (mw - sw) / 2; q.rect(f, s, y0 - SLAB_T, s + sw, y1, 0.12); }
        }
        // close the ends of recessed blocks
        q.use(SURF.columnIn); q.reveal(f, B.a * w + 0.02, y0 - SLAB_T + 0.02, B.b * w - 0.02, y1 - 0.02, -D, 0);
      }
    });
  });
  const wing = frames(poly(WING));
  for (const i of [1, 2, 3]) {
    const f = wing[i], n = Math.max(1, Math.round(f.len / 7));
    for (const L of [3, 4]) midFloor(m, f, 'o', 0, f.len, g + lv(L), n, cellAny(i * 5, L), 5000 + i * 10 + L);
  }
}

function farWin(kd: Kind, w: number, share: number, seed: number): HeroWindow {
  const base: HeroWindow = { room: 'office-open', lit: LOOK.night * 1.1, kelvin: 4000, tint: LOOK.farGlass, reflect: LOOK.farRefl, litShare: Math.round(share * 100) / 100, seed, depth: 8 };
  if (kd === 'u') return { ...base, cell: [w, FH], frame: [0.1, 0.2], frameColor: LOOK.midBand };
  if (kd === 'g') return { ...base, lit: LOOK.night * 1.3, reflect: LOOK.farRefl * 0.6, cell: [w / 2, FH], frame: [0.25, 0.25], frameColor: LOOK.farStrip };
  return { ...base, reflect: LOOK.farRefl * 0.6, cell: [w, FH], frame: [0.16, 0.2], frameColor: LOOK.slab };
}

const FAR = { slab: clad(LOOK.farStrip, 0.5, { ao: 1.6 }), strip: clad(LOOK.farStrip, 0.5, { ao: 1.6 }), band: clad(LOOK.midBand, 0.5, { ao: 1.4 }), ghost: clad(LOOK.midBand, 0.5, { ao: 1.4 }) };

function far(k: K) {
  const { m, g } = k;
  FACES.forEach((f, fi) => {
    const w = f.len / BAYS[fi];
    coarse(m, [f.o[0], g, f.o[1]], (q) => { for (const B of blocks(fi)) {
      // split tall blocks so the denser low zone keeps its own share
      for (let l0 = B.l0; l0 <= B.l1; l0 += 6) {
        const l1 = Math.min(B.l1, l0 + 5);
        let on = 0, all = 0;
        for (let L = l0; L <= l1; L++) for (let b = B.a; b < B.b; b++) { all++; if (cellAt(fi, b, L).lit > 0) on++; }
        m.pane(f, B.a * w, g + lv(l0) - SLAB_T, B.b * w, g + lv(l1 + 1) - SLAB_T, -0.8, farWin(B.k, w, Math.max(0.15, on / all), fi * 97 + l0 * 3 + B.a));
      }
      // the shader's grid averages out beyond a kilometre, so the storeys and bays are modelled
      const s0 = B.a * w, s1 = B.b * w, y0 = g + lv(B.l0) - SLAB_T, y1 = g + lv(B.l1 + 1) - SLAB_T;
      q.use(B.k === 'u' ? FAR.band : FAR.slab);
      // the low zone hides behind its neighbours from this far
      for (let L = Math.max(B.l0, 14); L <= B.l1; L++) q.rect(f, s0, g + lv(L) - SLAB_T, s1, g + lv(L) + (B.k === 'u' ? 0.5 : 0.9), -0.4);
      if (B.l1 < 14) continue;
      q.use(B.k === 'u' ? FAR.ghost : FAR.strip);
      const per = B.k === 'g' ? 2 : 1, cw = B.k === 'u' ? 0.9 : 1.3;
      for (let i = 0; i < (B.b - B.a) * per; i++) { const s = s0 + (i * w) / per; q.rect(f, s, y0, s + cw, y1, -0.2); }
    } });
  });
  const wing = frames(poly(WING));
  for (const i of [1, 2, 3]) m.pane(wing[i], 0, g + lv(3) - SLAB_T, wing[i].len, g + lv(5), -0.8, farWin('o', 7, 0.35, 70 + i));
}
