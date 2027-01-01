// Dimensions and finishes of the Suntec City towers, counted and sampled from photographs.

/** Storeys in each tier. The mapped setbacks (90 m, 150 m) sit well above the real ones. */
export const TIERS = [8, 20, 13];
export const FLOORS = TIERS[0] + TIERS[1] + TIERS[2];
export const STOREY = 3.92;
/** Height of the first office floor above ground. */
export const BASE = 16.6;
/** Bays across a full face and across what a cut leaves of it. */
export const BAYS = 13, SHORT = 6;
/** Opening of one punched window inside its bay and storey: x0, x1, y0, y1. */
export const OPEN = [0.2, 0.8, 0.26, 0.78];
/** Glazed band of one storey on the ribbon-glazed diagonals. */
export const RIB = [0.24, 0.7];

/** Linear albedos: warm grey granite, anodised aluminium, tinted glass. */
export const GRANITE = [0.315, 0.3, 0.278];
export const ALU = [0.4, 0.42, 0.44];
export const TINT = [0.2, 0.25, 0.29];

/** One texel per window. Each tower owns 128 columns: its perimeter, then its two diagonals. */
export const RING = 128, CW = 512, CH = 64;

/** The cells one face of one tier uses. */
export interface Span { cell: number; n: number; f0: number; f1: number }

/** Share of floors in use, share of a face one run covers, shares of dim and warm floors, stray windows. */
export interface Occupancy { floors: number; run: number; dim: number; stray: number; warm: number; seed: number; tie: number; night?: Partial<Night> }
export const OCC: Occupancy = { floors: 0.47, run: 0.75, dim: 0.25, stray: 0.015, warm: 0.35, seed: 5, tie: 0.6 };

/** Lit share of each tower after dark, share of a face a run covers, weight of the top tier, longest dark
 *  stretch in floors, and shares of paired, wrapping, dim and warm runs. */
export interface Night { share: number[]; run: number; top: number; gap: number; pair: number; wrap: number; dim: number; stray: number; warm: number; seed: number }
/** Fitted to early-evening photos from 2023 to 2026: Tower 4 is the busiest, Towers 2 and 3 the quietest. */
export const NIGHT: Night = { share: [0.23, 0.215, 0.22, 0.235], run: 0.68, top: 0.95, gap: 4, pair: 0.25, wrap: 0.4, dim: 0.25, stray: 0.008, warm: 0.3, seed: 7 };

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** r light, g warmth, b blind, a pane variation. Tenancies take runs along single floors and carry around corners. */
export function windowCells(spans: Span[], o: Occupancy = OCC): Uint8Array {
  const r = rng(o.seed), d = new Uint8Array(CW * CH * 4);
  const at = (x: number, y: number) => (y * CW + (((x % CW) + CW) % CW)) * 4;
  const mood = Array.from({ length: 4 * CH }, () => {
    const dim = r() < o.dim;
    return { on: r(), warm: r() < o.warm ? 0.7 + r() * 0.3 : r() * 0.25, level: dim ? 0.42 + r() * 0.15 : 0.78 + r() * 0.22, blind: r() < 0.15 ? 0.15 + r() * 0.35 : 0, pane: r() };
  });
  const moodOf = (x: number, y: number) => mood[(Math.floor(x / RING) & 3) * CH + y];
  for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
    const m = moodOf(x, y), p = at(x, y);
    d[p + 1] = Math.min(1, m.warm + r() * 0.1) * 255;
    d[p + 2] = Math.min(1, m.blind * (0.6 + r() * 0.6) + (r() < 0.1 ? r() * 0.7 : 0)) * 255;
    d[p + 3] = (0.5 * m.pane + 0.5 * r()) * 255;
  }
  for (const sp of spans) {
    if (sp.n < 1) continue;
    const lit = new Set<number>(), rows = sp.f1 - sp.f0, groups = Math.max(1, Math.round(rows / 4));
    // Floors are drawn in small groups so that every stretch of a shaft keeps its share.
    for (let g = 0; g < groups; g++) {
      const a = sp.f0 + Math.round((g * rows) / groups), b = sp.f0 + Math.round(((g + 1) * rows) / groups);
      const pick: { f: number; v: number }[] = [];
      for (let f = a; f < b; f++) pick.push({ f, v: o.tie * moodOf(sp.cell, f).on + (1 - o.tie) * r() + (f === FLOORS - 1 ? 0.3 : 0) });
      const val = (e: { f: number; v: number }) => e.v - (lit.has(e.f - 1) || lit.has(e.f + 1) ? 0.18 : 0);
      for (let k = Math.max(1, Math.floor((b - a) * o.floors + r())); k > 0 && pick.length; k--) {
        pick.sort((p, q) => val(q) - val(p));
        lit.add(pick.shift()!.f);
      }
    }
    for (let y = sp.f0; y < Math.min(CH, sp.f1); y++) {
      const m = moodOf(sp.cell, y);
      if (!lit.has(y)) { for (let i = 0; i < sp.n; i++) if (r() < o.stray) d[at(sp.cell + i, y)] = (0.4 + r() * 0.35) * 255; continue; }
      const share = Math.min(1, Math.max(Math.min(0.85, 4 / sp.n), o.run + (r() - 0.5) * 0.6));
      const len = Math.max(Math.min(2, sp.n), Math.round(sp.n * share));
      const q = r(), s0 = q < 0.38 ? 0 : q < 0.76 ? sp.n - len : Math.floor(r() * (sp.n - len + 1));
      const level = r() < 0.8 ? m.level : 0.75 + r() * 0.25;
      for (let i = 0; i < len; i++) if (r() > 0.05) d[at(sp.cell + s0 + i, y)] = level * (0.8 + r() * 0.2) * 255;
    }
  }
  return d;
}

/** Replaces the light of Towers 1 to 4 and keeps the blinds and panes seen by day, and Tower 5.
 *  Each face fills its own budget with a mix of long and short runs along single floors, unevenly spaced
 *  but never leaving a long blank stretch. Some runs carry on around the corner. */
export function nightCells(spans: Span[], o: Occupancy = OCC): Uint8Array {
  const d = windowCells(spans, o), q = { ...NIGHT, ...o.night }, r = rng(q.seed);
  const at = (x: number, y: number) => (y * CW + x) * 4;
  for (let y = 0; y <= FLOORS + 1; y++) for (let x = 0; x < CW; x++) d[at(x, y)] = 0;
  const tiers = [0, TIERS[0], TIERS[0] + TIERS[1], FLOORS];
  for (let t = 0; t < 4; t++) {
    const mine = spans.filter((s) => s.f0 < FLOORS && Math.floor(s.cell / RING) === t);
    let wq = r(), dq = r(), lq = r();
    for (let k = 0; k < 3; k++) {
      const faces = mine.filter((s) => s.f0 === tiers[k]), a = tiers[k], b = tiers[k + 1], rows = b - a;
      const share = q.share[t] * (k === 2 ? q.top : 1 + ((1 - q.top) * TIERS[2]) / tiers[2]);
      const put = (x: number, y: number, level: number, warm: number) => {
        const p = at(x, y);
        if (d[p] || r() < 0.05) return 0;
        d[p] = level * (r() < 0.15 ? 0.6 : 0.8 + r() * 0.2) * 255; d[p + 1] = warm * 255; return 1;
      };
      faces.forEach((f, fi) => {
        const nx = faces[(fi + 1) % faces.length], W = f.n, here = new Set<number>();
        const score = Array.from({ length: rows }, () => r());
        let left = share * W * rows + r() - 0.5, prev = -9, ps = 0;
        for (let y = a; y < b; y++) for (let i = 0; i < W; i++) if (d[at(f.cell + i, y)]) { left--; here.add(y); }
        while (left > 1 && here.size < rows) {
          // The longest dark stretch of this face.
          let g0 = a, glen = 0;
          for (let y = a, s = a; y <= b; y++) if (y === b || here.has(y)) { if (y - s > glen) { glen = y - s; g0 = s; } s = y + 1; }
          let y = -1, best = -Infinity;
          const up = prev + (r() < 0.5 ? 1 : -1);
          if (glen <= q.gap && up >= a && up < b && !here.has(up) && r() < q.pair) y = up;
          else for (let c = a; c < b; c++) {
            if (here.has(c) || (glen > q.gap && (c < g0 + 1 || c > g0 + glen - 2))) continue;
            const near = here.has(c - 1) || here.has(c + 1) ? 0.7 : 0;
            const v = score[c - a] - near + (c === FLOORS - 1 ? 0.3 : 0);
            if (v > best) { best = v; y = c; }
          }
          lq = (lq + 0.618) % 1;
          const want = Math.max(3, W * q.run * (0.5 + lq));
          const len = Math.max(Math.min(2, W), Math.min(W, Math.round(Math.min(left + 1, want))));
          const e = r(), s0 = Math.abs(y - prev) === 1 ? Math.max(0, Math.min(W - len, ps + Math.round((r() - 0.5) * 6))) : e < 0.25 ? 0 : e < 0.6 ? W - len : Math.floor(r() * (W - len + 1));
          wq = (wq + 0.618) % 1; dq = (dq + 0.618) % 1;
          const warm = wq < q.warm ? 0.7 + r() * 0.3 : r() * 0.3, level = dq < q.dim ? 0.5 + r() * 0.15 : 0.8 + r() * 0.2;
          for (let i = s0; i < s0 + len; i++) left -= put(f.cell + i, y, level, warm);
          if (s0 + len === W && fi < faces.length - 1 && r() < q.wrap) for (let i = Math.min(nx.n, 2 + Math.floor(r() * 5)); i-- > 0;) put(nx.cell + i, y, level, warm);
          here.add(y); prev = y; ps = s0;
        }
        for (let y = a; y < b; y++) if (!here.has(y)) for (let i = 0; i < W; i++) if (r() < q.stray) put(f.cell + i, y, 0.55 + r() * 0.3, r());
      });
    }
  }
  return d;
}
