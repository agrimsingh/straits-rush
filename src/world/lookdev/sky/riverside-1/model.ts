// Riverside Point as one shell per level of detail: gabled bays over an open colonnade, the end block,
// the octagonal tower and the glazed atrium.
import { ARCADE, archBase, archRise, at, ATRIUM, BAYS, END, H, LAMPS, LAYOUT, LINKS, MARGIN, PIER, SETBACK, TOWER, TW } from './plan';
import type { Bay, Span, V2 } from './plan';
import { along, dist, frame, K, mix2, P, Shell, xz } from './shell';
import type { F, V3 } from './shell';

/** Style bits read by the shader. */
export const RIVER = 4, FAR = 8;
/** Depth of the car-park ramp under the end block. */
const RAMP = 7.5, END_SETBACK = 0.8;
const y3 = (p: V2, h: number): V3 => [p[0], h, p[1]];
const up: V3 = [0, 1, 0], down: V3 = [0, -1, 0];
const spans = (w: number, list: Span[]): Span[] => list.map(([a, b]) => [MARGIN + a * (w - 2 * MARGIN), MARGIN + b * (w - 2 * MARGIN)]);

class Model {
  g = new Shell();
  constructor(readonly lod: number) {}

  /** Full-height stone pier with a plinth and lamp brackets. */
  pier(f: F, s: number, top: number, w = PIER) {
    const g = this.g, h = w / 2;
    if (this.lod === 2) { g.use(K.stone).rect(f, s - h, 0, s + h, top, 0.12); return; }
    g.use(K.base).box(f, s - h - 0.15, -0.5, -0.8, s + h + 0.15, 1.5, 0.5);
    g.use(K.stone).box(f, s - h, 1.5, -0.7, s + h, top, 0.35);
    g.use(K.frame).box(f, s - h - 0.08, top, -0.75, s + h + 0.08, top + 0.2, 0.43, 61);
    if (this.lod === 0) for (const y of LAMPS) g.use(K.frame).box(f, s - h - 0.12, y - 0.22, -0.7, s + h + 0.12, y, 0.6, 61);
  }

  /** Open ground floor under a stone band. */
  arcade(f: F, n: number, seed: number, river: boolean, depth = ARCADE, cut0 = 0, cut1 = 0) {
    const g = this.g, w = f.len, st = river ? RIVER : 0;
    if (this.lod === 2) { g.use(K.arcade, 1, seed, st | FAR).face(w, n).rect(f, 0, -0.5, w, H.open); g.use(K.stone).rect(f, 0, H.open, w, H.band); return; }
    g.use(K.arcade, 0.7, seed, st).face(w, n).rect(f, cut0, 0, w - cut1, H.open, -depth);
    const se = seed === 30 ? w - cut1 : w;
    g.use(K.soffit, 0.7).quad(P(f, 0, H.open, -depth), P(f, se, H.open, -depth), P(f, se, H.open, 0), P(f, 0, H.open, 0), [0, 0, se, depth], [0.8, 1.1]);
    const pe = seed === 30 ? w - cut1 : w;
    g.use(K.paving, 0.8).quad(P(f, 0, H.plinth, 0.2), P(f, pe, H.plinth, 0.2), P(f, pe, H.plinth, -depth), P(f, 0, H.plinth, -depth), [0, 0, pe, depth], [1.1, 0.75]);
    g.use(K.base).rect(f, 0, -0.6, pe, H.plinth, 0.2);
    if (pe < w) g.use(K.base).box(f, pe - 0.2, -0.6, -depth, pe, H.plinth, 0.2, 8);
    g.use(K.stone).box(f, 0, H.open, -0.6, w, H.band, 0.06, 1 | 32);
    for (let i = 1; i < n; i++) {
      const s = Math.min((w * i) / n, pe);
      g.use(K.base).box(f, s - 0.5, 0, -0.7, s + 0.5, 1.3, 0.12, 31);
      g.use(K.stone).box(f, s - 0.4, 1.3, -0.6, s + 0.4, H.open, 0.04, 15);
    }
    if (river) {
      const st2 = (seed / 3 | 0) % 3 === 1 ? 1 : 0;
      g.use(K.awning, 1, seed, st2);
      const a = 0.7, b = w - 0.7, o = 2.6;
      const hi = H.open + 0.1, lo = H.open - 0.9;
      g.quad(P(f, a, lo, o), P(f, b, lo, o), P(f, b, hi, 0.05), P(f, a, hi, 0.05), [a, 0, b, o]);
      g.rect(f, a, lo - 0.35, b, lo, o);
      g.use(K.awning, 0.6, seed, st2).quad(P(f, a, hi - 0.02, 0.05), P(f, b, hi - 0.02, 0.05), P(f, b, lo - 0.02, o), P(f, a, lo - 0.02, o), [a, 0, b, o]);
      if (n > 1 && this.lod < 2) {
        const s0 = w / 2 - 2.6, s1 = w / 2 + 2.6, y = H.band + 0.05, k = (seed / 3 | 0) % 4;
        g.use(K.rail).box(f, s0, y, 0, s1, y + 1.0, 0.25, 4 | 8 | 16);
        g.use(K.sign, 1, seed, k).quad(P(f, s0, y, 0.25), P(f, s1, y, 0.25), P(f, s1, y + 1.0, 0.25), P(f, s0, y + 1.0, 0.25), [0, 0, 1, 1]);
      }
    } else if (this.lod === 0) {
      for (let i = 0; i < n; i++) if (seed === 30 ? i === n - 1 : (i + seed) % 3 !== 0) g.use(K.louvre).box(f, (w * i) / n + 0.7, H.band - 0.05, 0, (w * (i + 1)) / n - 0.7, H.band + 0.6, 0.1);
    }
  }

  /** Closes the end of an arcade where the next bay stops. */
  cheek(f: F, s: number, dir: 1 | -1, depth = ARCADE) {
    if (this.lod === 2) return;
    const o: V3 = [f.t[0] * dir, 0, f.t[1] * dir];
    this.g.use(K.white, 0.6).quadOut(P(f, s, 0, 0), P(f, s, 0, -depth), P(f, s, H.open, -depth), P(f, s, H.open, 0), o);
  }

  lower(f: F, lay: number, seed: number, river: boolean, top = H.parapet) {
    const g = this.g, w = f.len;
    g.use(K.lower, 1, seed, lay + (river ? RIVER : 0)).face(w).rect(f, 0, H.band, w, top);
    if (this.lod > 0) return;
    const L = LAYOUT[lay], e = 0.2;
    for (const [list, y0, y1] of [[L.a, H.a0, H.a1], [L.b, H.b0, H.b1]] as [Span[], number, number][]) {
      for (const [a, b] of spans(w, list)) {
        g.use(river ? K.white : K.frame, river ? 0.95 : 1);
        g.box(f, a, y0, 0, b, y0 + e + 0.08, 0.16, 61);
        g.box(f, a, y1 - e, 0, b, y1, 0.14, 61);
        g.box(f, a, y0 + e + 0.08, 0, a + e, y1 - e, 0.14, 13);
        g.box(f, b - e, y0 + e + 0.08, 0, b, y1 - e, 0.14, 13);
      }
    }
  }

  /** Upper storey and gable on a face set back by `d`. */
  upper(f: F, lay: number, seed: number, river: boolean, d: number, eave: number, apex: number) {
    const g = this.g, w = f.len, st = lay + (river ? RIVER : 0), wall = river ? K.white : K.red;
    const pts: V2[] = apex > eave ? [[0, H.floor], [w, H.floor], [w, eave], [w / 2, apex], [0, eave]] : [[0, H.floor], [w, H.floor], [w, eave], [0, eave]];
    g.use(K.upper, 1, seed, st).face(w, eave).poly(f, pts, d);
    if (this.lod === 2) return;
    // Cornice under the fan window and coping along the rake.
    const y0 = archBase(lay);
    if (lay !== 2) g.use(wall, 0.95).box(f, 0, y0 - 0.55, d, w, y0 - 0.15, d + 0.22, 1 | 16 | 32);
    if (apex > eave) {
      const sl = (apex - eave) / (w / 2), o = 0.35;
      for (const [a, b] of [[[-o, eave - o * sl], [w / 2, apex]], [[w / 2, apex], [w + o, eave - o * sl]]] as [V2, V2][]) {
        g.use(K.frame).bar(f, [a[0], a[1] + 0.14], [b[0], b[1] + 0.14], 0.34, d - 0.4, d + 0.45);
        g.use(river ? K.white : K.stone).bar(f, [a[0], a[1] - 0.2], [b[0], b[1] - 0.2], 0.32, d, d + 0.18, this.lod === 0);
        if (this.lod === 0) g.use(wall, 0.8).bar(f, [a[0], a[1] - 0.5], [b[0], b[1] - 0.5], 0.28, d, d + 0.08);
      }
      if (this.lod === 0 && LAYOUT[lay].arch > 0) {
        const hw = w * LAYOUT[lay].arch, rise = archRise(w, LAYOUT[lay].arch, lay), R = (hw * hw + rise * rise) / (2 * rise), cy = y0 + rise - R;
        const th = Math.asin(hw / R), n = 12;
        g.use(K.white);
        for (let i = 0; i < n; i++) {
          const q = (k: number): V2 => { const t = -th + (2 * th * k) / n; return [w / 2 + Math.sin(t) * (R + 0.15), cy + Math.cos(t) * (R + 0.15)]; };
          g.bar(f, q(i), q(i + 1), 0.32, d, d + 0.2);
        }
      }
    } else {
      // The end roof oversails this terrace: close its underside.
      g.use(K.frame).box(f, 0, eave - 0.3, END_SETBACK, w, eave + 0.05, END_SETBACK + 0.3, 1 | 16 | 32);
      g.use(K.red, 0.6).box(f, 0, eave - 0.05, d, w, eave, END_SETBACK, 32);
    }
  }

  /** Terrace between the parapet and the set-back upper storey. */
  terrace(f: F, d: number) {
    const g = this.g, w = f.len;
    if (this.lod === 2) { g.use(K.deck).quad(P(f, 0, H.parapet, 0), P(f, w, H.parapet, 0), P(f, w, H.parapet, d), P(f, 0, H.parapet, d)); return; }
    g.use(K.deck, 0.8).quad(P(f, 0, H.floor, 0), P(f, w, H.floor, 0), P(f, w, H.floor, d), P(f, 0, H.floor, d));
    g.use(K.white, 0.8).quad(P(f, w, H.floor, -0.25), P(f, 0, H.floor, -0.25), P(f, 0, H.parapet, -0.25), P(f, w, H.parapet, -0.25));
    g.use(K.stone).box(f, 0, H.parapet, -0.25, w, H.parapet + 0.08, 0.05, 17);
    if (this.lod === 0) {
      g.use(K.rail);
      g.box(f, 0.5, H.parapet + 0.75, -0.16, w - 0.5, H.parapet + 0.82, -0.09, 1 | 2 | 16);
      g.box(f, 0.5, H.parapet + 0.4, -0.15, w - 0.5, H.parapet + 0.44, -0.1, 3);
      const n = Math.round(w / 1.6);
      for (let i = 0; i <= n; i++) { const s = 0.5 + ((w - 1) * i) / n; g.box(f, s - 0.03, H.parapet, -0.15, s + 0.03, H.parapet + 0.78, -0.1, 13); }
    }
  }

  /** Gable roof over four eave corners; the ridge joins the midpoints of a-b and d-c. */
  roof(a: V2, b: V2, c: V2, d: V2, eave: number, apex: number) {
    const g = this.g, r0 = mix2(a, b, 0.5), r1 = mix2(d, c, 0.5), L = dist(r0, r1), S = Math.hypot(dist(a, b) / 2, apex - eave);
    g.use(K.tiles);
    g.quadOut(y3(a, eave), y3(d, eave), y3(r1, apex), y3(r0, apex), up, [0, 0, L, S]);
    g.quadOut(y3(b, eave), y3(c, eave), y3(r1, apex), y3(r0, apex), up, [0, 0, L, S]);
    if (this.lod === 0) g.use(K.tiles, 0.85).beam(y3(r0, apex + 0.05), y3(r1, apex + 0.05), 0.35);
  }

  side(a: V2, b: V2, h0: number, h1: number, kind: number = K.white, out?: V2) {
    let f = frame(a, b);
    if (out && (out[0] - a[0]) * f.n[0] + (out[1] - a[1]) * f.n[1] < 0) f = frame(b, a);
    this.g.use(kind).rect(f, 0, h0, f.len, h1);
    return f;
  }

  bay(B: Bay, i: number) {
    const [a, d] = B.se, [b, c] = B.nw; // a: road/SE, b: road/NW, c: river/NW, d: river/SE
    const road = frame(b, a), river = frame(d, c), seed = i * 3 + 1;
    const sb = this.lod === 2 ? 0.6 : SETBACK;
    const A = along(a, d, sb), Bq = along(b, c, sb), Cq = along(c, b, sb), D = along(d, a, sb);
    const n = 3;
    const cut = i === 5 ? 2.2 : 0;
    this.arcade(road, n, seed, false, ARCADE, cut, 0); this.arcade(river, n, seed + 1, true, 2.2, 0, cut);
    this.lower(road, 0, seed, false); this.lower(river, 0, seed + 1, true);
    this.terrace(road, -sb); this.terrace(river, -sb);
    // Upper faces follow the skewed sides so the roof meets them.
    const ur = frame(Bq, A), uv = frame(D, Cq);
    this.upper(ur, 0, seed, false, 0, H.eave, H.apex);
    this.upper(uv, 0, seed + 1, true, 0, H.eave, H.apex);
    this.roof(A, Bq, Cq, D, H.eave, H.apex);
    const mid = mix2(mix2(a, b, 0.5), mix2(c, d, 0.5), 0.5), away = (p: V2): V2 => mix2(mid, p, 3);
    if (i === 0) {
      // Exposed flank between the end block and the tower.
      const f = frame(a, d);
      this.g.use(K.flank, 1, 33, 1).face(f.len).rect(f, 0, H.open, f.len, H.eave);
      this.g.use(K.white, 0.6).rect(f, ARCADE, -0.5, f.len - 2.2, H.open);
    } else {
      this.side(a, d, -0.5, H.parapet, K.white, away(mix2(a, d, 0.5)));
      this.side(A, D, H.floor, H.eave, K.red, away(mix2(a, d, 0.5)));
    }
    const last = i === 2 || i === 5;
    if (last) {
      const f = frame(c, b);
      if (i === 5) { this.arcade(f, 6, 40, true, 2.2, 2.2, ARCADE); this.lower(f, 0, 40, true); this.pier(f, f.len, H.eave); this.pier(f, 0, H.eave); }
      else this.side(b, c, -0.5, H.parapet, K.white, away(mix2(b, c, 0.5)));
      this.side(Bq, Cq, H.floor, H.eave, i === 5 ? K.white : K.red, away(mix2(b, c, 0.5)));
      this.g.use(K.deck).cap([a, b, c, d], H.floor - 0.02);
      this.pier(road, 0, H.eave); this.pier(river, river.len, H.eave);
      if (i === 2) { this.cheek(road, 0, 1); this.cheek(river, river.len, -1, 2.2); }
    } else this.g.use(K.deck).cap([a, b, c, d], H.floor - 0.02);
    this.pier(road, road.len, H.eave); this.pier(river, 0, H.eave);
    if (i === 3) { this.cheek(road, road.len, -1); this.cheek(river, 0, 1, 2.2); }
  }

  end() {
    const [a, d] = END.se, [b, c] = END.nw, g = this.g;
    const road = frame(b, a), se = frame(a, d), sb = this.lod === 2 ? 0.5 : END_SETBACK;
    this.arcade(road, 3, 30, false, ARCADE, 0, RAMP); this.entrance(se);
    this.lower(road, 2, 30, false); this.lower(se, 1, 31, false);
    this.terrace(road, -sb);
    const A = along(a, d, sb), Bq = along(b, c, sb);
    this.upper(frame(Bq, A), 2, 30, false, 0, H.endEave, H.endEave);
    // The gable spans the whole end, overhanging the terrace.
    this.upper(se, 1, 31, false, -0.3, H.endEave, H.endApex);
    g.use(K.deck).cap([a, b, c, d], H.floor);
    if (this.lod < 2) {
      g.use(K.red, 0.8).box(se, 0, H.floor, -sb - 0.2, 0.5, H.endEave, -0.3, 4 | 2 | 8);
      g.use(K.stone).box(se, 0.6, H.parapet, -0.3, se.len - 0.6, H.parapet + 0.1, 0.06, 1 | 16 | 32);
      if (this.lod === 0) {
        g.use(K.rail);
        for (const y of [0.4, 0.85]) g.box(se, 0.7, H.parapet + y, -0.12, se.len - 0.7, H.parapet + y + 0.06, -0.06, 1 | 16);
        for (let s = 0.8; s < se.len - 0.7; s += 1.3) g.box(se, s - 0.03, H.parapet, -0.12, s + 0.03, H.parapet + 0.88, -0.06, 1);
      }
    }
    this.roof(a, d, c, b, H.endEave, H.endApex);
    const back = frame(c, b);
    g.use(K.red).poly(back, [[0, H.floor], [back.len, H.floor], [back.len, H.endEave], [back.len / 2, H.endApex], [0, H.endEave]]);
    this.pier(se, 0, H.endEave, 1.3); this.pier(se, se.len, H.endEave, 1.3);

    // River flank of the end block: a flat wall of grey panels over an open walkway.
    const fl = frame(d, c), open = 9.0;
    g.use(K.flank, 1, 32).face(open).rect(fl, 0, this.lod === 2 ? -0.5 : H.open, fl.len, H.endEave);
    if (this.lod < 2) {
      g.use(K.frame).box(fl, 0, H.endEave - 0.3, 0, fl.len, H.endEave + 0.08, 0.3, 1 | 16 | 32);
      g.use(K.stone).box(fl, 0, H.open, -0.5, open, H.band, 0.06, 1 | 32);
      g.use(K.arcade, 0.7, 34, RIVER).face(open, 2).rect(fl, RAMP, 0, open, H.open, -2.4);
      this.cheek(fl, RAMP, 1, 2.4);
      g.use(K.soffit, 0.7).box(fl, RAMP, H.open, -2.4, open, H.open, 0, 32);
      g.use(K.paving, 0.8).box(fl, RAMP, -0.5, -2.4, open, 0.2, 0.3, 16 | 1);
      g.use(K.base).box(fl, 4.6, -0.5, -0.6, 5.4, 1.4, 0.1, 29);
      g.use(K.stone).box(fl, 4.7, 1.4, -0.5, 5.3, H.open, 0.02, 13);
      g.use(K.louvre, 1, 32, 1).box(fl, open - 0.9, H.band + 0.6, 0, open, H.endEave - 0.6, 0.15, 13);
      // Glazed canopy from the walkway to the tower.
      g.use(K.canopy).box(fl, 4.2, H.open + 0.15, 0, open + 0.5, H.open + 0.27, 4.2, 1 | 4 | 16 | 32);
      if (this.lod === 0) for (const s of [4.4, 7.0]) g.use(K.steel).beam(P(fl, s, 0, 4.0), P(fl, s, H.open + 0.15, 4.0), 0.14);
    }
    // Neck joining the end block, the tower and the first bay.
    const fill: V2[] = [at(9.6, 12.0), at(16.6, 12.0), at(17.0, 20.6), at(11.8, 20.0)];
    for (let i = 0; i < 4; i++) {
      let f = frame(fill[i], fill[(i + 1) % 4]);
      const m = at(14, 16);
      if ((m[0] - f.o[0]) * f.n[0] + (m[1] - f.o[1]) * f.n[1] > 0) f = frame(fill[(i + 1) % 4], fill[i]);
      g.use(K.flank, 1, 35 + i, 1).face(f.len).rect(f, 0, -0.5, f.len, TW.top - 0.4);
    }
    g.use(K.deck).cap(fill, TW.top - 0.4);
  }

  /** Car-park ramp and side door under the end gable. */
  entrance(f: F) {
    const g = this.g, w = f.len, D = RAMP, wall0 = 4.3, wall1 = 8.0, wd = -2.2;
    if (this.lod === 2) { g.use(K.lobby, 1, 31).face(w).rect(f, 0, -0.5, w, H.open); g.use(K.stone).rect(f, 0, H.open, w, H.band); return; }
    g.use(K.lobby, 0.75, 31).face(w).rect(f, 0, 0, w, H.open, -D);
    g.use(K.soffit, 0.65).quad(P(f, 0, H.open, -D), P(f, w, H.open, -D), P(f, w, H.open, 0), P(f, 0, H.open, 0), [0, 0, w, D], [0.75, 1.1]);
    g.use(K.ramp, 0.85).quad(P(f, 0, 0.1, 0.4), P(f, wall0, 0.1, 0.4), P(f, wall0, 0.1, -D), P(f, 0, 0.1, -D), [0, 0, wall0, D], [1.1, 0.7]);
    g.use(K.ramp).rect(f, 0, -0.6, wall0, 0.1, 0.4);
    g.use(K.paving, 0.8).quad(P(f, wall0, 0.2, 0.3), P(f, w, 0.2, 0.3), P(f, w, 0.2, -D), P(f, wall0, 0.2, -D), [wall0, 0, w, D], [1.1, 0.7]);
    g.use(K.paint, 1, 0, 0).rect(f, wall0, -0.6, w, 0.2, 0.3);
    g.use(K.paint, 0.85, 0, 0).box(f, wall0 - 0.3, 0, -D, wall0, 0.25, 0.3, 1 | 4 | 16);
    g.use(K.stone).box(f, 0, H.open, -0.6, w, H.band, 0.06, 1 | 32);
    g.use(K.paint, 1, 0, 1).box(f, 0.6, H.open - 0.32, -0.3, w - 0.6, H.open, 0.12, 1 | 32);

    // Grey wall with the entry sign, glass blocks on its ramp side, a tall louvre beside it.
    g.use(K.lobby, 0.9, 31, 1).face(wall1 - wall0, wall0).rect(f, wall0, 0, wall1, H.open, wd);
    const side = frame(xz(f, wall0, -D), xz(f, wall0, wd));
    g.use(K.lobby, 0.8, 31, 2).face(side.len).rect(side, 0, 0, side.len, H.open);
    g.use(K.louvre, 0.85).box(f, wall1, 0.2, -D, wall1 + 0.8, H.open, wd - 0.15, 1 | 8);
    g.use(K.louvre).box(f, 0.9, H.band, 0, w - 0.9, H.band + 0.75, 0.12);
    // Car-park board on two posts beside the corner pier, under a pale notice board.
    const s0 = w + 1.4, s1 = s0 + 1.9, bd = 0.6;
    g.use(K.paint, 1, 0, 2).box(f, s0, 1.0, bd - 0.08, s1, 2.4, bd, 2 | 4 | 8 | 16);
    g.use(K.sign, 1, 0, 4).quad(P(f, s0, 1.0, bd), P(f, s1, 1.0, bd), P(f, s1, 2.4, bd), P(f, s0, 2.4, bd), [0, 0, 1, 1]);
    g.use(K.paint, 1, 0, 4).box(f, s0 + 0.1, 2.5, bd - 0.08, s1 - 0.1, 3.4, bd, 31);
    for (const s of [s0 + 0.25, s1 - 0.25]) g.use(K.rail).box(f, s - 0.05, -0.3, bd - 0.16, s + 0.05, 3.3, bd - 0.08, 13);
    if (this.lod > 0) return;
    for (let i = 1; i < 6; i++) { const s = 0.9 + ((w - 1.8) * i) / 6; g.use(K.frame).box(f, s - 0.04, H.band, 0, s + 0.04, H.band + 0.75, 0.15, 13); }
    // Beams across the soffit and a hanging sign in the passage.
    for (const dd of [-2.6, -5.2]) g.use(K.soffit, 0.7).box(f, 0, H.open - 0.4, dd - 0.4, w, H.open, dd, 1 | 32);
    g.use(K.paint, 1, 0, 3).box(f, wall1 + 1.1, 2.7, -3.6, wall1 + 2.5, 3.3, -3.5, 1 | 32);
  }

  tower() {
    const g = this.g, { c, r, turn } = TOWER, N = 8;
    const ring = (rad: number, i: number): V2 => { const t = turn + ((i + 0.5) / N) * Math.PI * 2; return [c[0] + Math.cos(t) * rad, c[1] + Math.sin(t) * rad]; };
    const pts = (rad: number) => Array.from({ length: N }, (_, i) => ring(rad, i));
    // Faces run against the angle so their normals point out.
    const faces = (rad: number) => Array.from({ length: N }, (_, i) => frame(ring(rad, i + 1), ring(rad, i)));
    const band = (rad: number, h0: number, h1: number, kind: number, ao = 1) => { for (const f of faces(rad)) g.use(kind, ao).face(f.len).rect(f, 0, h0, f.len, h1); g.use(K.deck, ao).cap(pts(rad), h1); };
    const { top, gal, drum, tip } = TW, op = 4.6, collar = 6.2;
    faces(r).forEach((f, i) => {
      g.use(K.shaft, 1, i).face(f.len).rect(f, 0, collar, f.len, top);
      if (this.lod === 2) { g.use(K.arcade, 1, i, RIVER | FAR).face(f.len, 1).rect(f, 0, -0.5, f.len, op); g.use(K.stone).rect(f, 0, op, f.len, collar); return; }
      g.use(K.base).box(f, -0.1, op, -1.0, f.len + 0.1, collar, 0.15, 1 | 16 | 32);
      g.use(K.base).box(f, -0.6, -0.5, -1.0, 0.6, op, 0.25, 13);
      g.use(K.base).box(f, -0.4, collar, -0.4, 0.4, collar + 0.9, 0.3, 29);
      g.use(K.white, 1, i, 1).box(f, -0.3, collar + 0.9, -0.3, 0.3, top, 0.2, 13);
      if (this.lod === 0) g.use(K.white).box(f, -0.3, top + 0.5, -0.4, 0.3, top + 1.9, 0.15, 29);
    });
    if (this.lod < 2) {
      faces(r - 2.4).forEach((f, i) => g.use(K.arcade, 0.7, 7 + i, RIVER).face(f.len, 1).rect(f, 0, -0.5, f.len, op));
      g.use(K.soffit, 0.7).cap(pts(r), op, true);
      g.use(K.paving, 0.8).cap(pts(r + 0.3), 0.15);
      for (const f of faces(r + 0.3)) g.use(K.base).rect(f, 0, -0.5, f.len, 0.15);
    }
    band(r + 0.25, top, top + 0.5, K.white);
    if (this.lod < 2) g.use(K.soffit, 0.7).cap(pts(r + 0.25), top, true);
    band(r - 0.1, top + 0.5, top + 1.4, K.white);
    faces(r - 0.8).forEach((f, i) => g.use(K.curtain, 1, i, 1).face(f.len).rect(f, 0, top + 1.4, f.len, gal - 0.4));
    band(r - 0.5, gal - 0.4, gal + 0.45, K.red);
    // The name runs over the two gallery faces toward the river.
    if (this.lod < 2) {
      const gf = faces(r - 0.5);
      g.use(K.neon, 1, 0, 1);
      [0, 7].forEach((i, k) => { const f = gf[i]; g.quad(P(f, 0, gal - 0.4, 0.08), P(f, f.len, gal - 0.4, 0.08), P(f, f.len, gal + 0.45, 0.08), P(f, 0, gal + 0.45, 0.08), [k / 2, 0, (k + 1) / 2, 1]); });
    }
    if (this.lod < 2) g.use(K.soffit, 0.7).cap(pts(r - 0.5), gal - 0.4, true);
    const rd = r - 1.8;
    faces(rd).forEach((f, i) => g.use(K.drum, 1, i).face(f.len, (gal + 0.45 + drum) / 2).rect(f, 0, gal + 0.4, f.len, drum));
    band(rd + 0.25, drum, drum + 0.35, K.frame);
    if (this.lod < 2) g.use(K.soffit, 0.7).cap(pts(rd + 0.25), drum, true);
    const rs = rd + 0.15;
    for (let i = 0; i < N; i++) {
      const p = ring(rs, i), q = ring(rs, i + 1), m = mix2(p, q, 0.5);
      g.use(K.spire).tri(y3(p, drum + 0.35), y3(q, drum + 0.35), y3(c, tip), [m[0] - c[0], 0.5, m[1] - c[1]], [[0, 0], [1, 0], [0.5, 1]]);
    }
    if (this.lod < 2) g.use(K.steel).beam(y3(c, tip - 0.5), y3(c, tip + 1.6), 0.16);
    if (this.lod === 0) {
      for (let i = 0; i < N; i++) {
        g.use(K.white).beam(y3(ring(r - 0.8, i), top + 1.4), y3(ring(r - 0.8, i), gal - 0.4), 0.3);
      }
    }
  }

  link(B: Bay, i: number) {
    const [a, d] = B.se, [b, c] = B.nw, top = H.eave;
    for (const [f, rv] of [[frame(b, a), 0], [frame(d, c), RIVER]] as [F, number][]) {
      this.arcade(f, 1, 50 + i, rv > 0, 2);
      this.g.use(K.curtain, 1, 50 + i + rv, rv).face(f.len).rect(f, 0, H.band, f.len, top);
      if (this.lod < 2) this.g.use(K.stone).box(f, 0, top - 0.5, -0.3, f.len, top + 0.2, 0.2, 1 | 16 | 32);
    }
    this.side(a, d, -0.5, top, K.white, mix2(b, a, 3)); this.side(b, c, -0.5, top, K.white, mix2(a, b, 3));
    this.g.use(K.deck).cap([a, b, c, d], top);
  }

  atrium() {
    const [a, d] = ATRIUM.se, [b, c] = ATRIUM.nw, g = this.g, spring = 19.8, apex = 28.8;
    const road = frame(b, a), river = frame(d, c);
    for (const [f, rv] of [[road, 0], [river, RIVER]] as [F, number][]) {
      const w = f.len, wing = 5.5;
      for (const [s0, s1] of [[0, wing], [w - wing, w]]) {
        const sub = frame(xz(f, s0), xz(f, s1));
        this.arcade(sub, 1, 60, rv > 0, 2);
        g.use(K.curtain, 1, 60 + rv + s0, rv).face(sub.len).rect(sub, 0, H.band, sub.len, spring);
        this.cheek(sub, s0 ? 0 : sub.len, s0 ? 1 : -1, 2);
      }
      this.pier(f, wing, spring, 1.4); this.pier(f, w - wing, spring, 1.4);
      // Glazed gable over an arched opening.
      const m = w / 2, hw = m - wing, rise = 4.6, R = (hw * hw + rise * rise) / (2 * rise), cy = spring + rise - R, th = Math.asin(hw / R);
      const n = this.lod === 2 ? 6 : 12, arc = (k: number): V2 => { const t = -th + (2 * th * k) / n; return [m + Math.sin(t) * R, cy + Math.cos(t) * R]; };
      const rake = (s: number) => spring + (apex - spring) * (1 - Math.abs(s - m) / m);
      g.use(K.vault, 1, 61, rv).face(w, spring);
      g.poly(f, [[0, spring], [wing, spring], [wing, rake(wing)]]);
      g.poly(f, [[w - wing, spring], [w, spring], [w - wing, rake(w - wing)]]);
      for (let k = 0; k < n; k++) {
        const p = arc(k), q = arc(k + 1);
        g.use(K.vault, 1, 61, rv).face(w, spring).poly(f, [p, q, [q[0], rake(q[0])], [p[0], rake(p[0])]]);
        if (this.lod < 2) g.use(K.steel).bar(f, p, q, 0.5, -0.3, 0.2);
      }
      if (this.lod < 2) {
        g.use(K.steel).bar(f, [0, spring], [m, apex], 0.45, -0.3, 0.25); g.bar(f, [m, apex], [w, spring], 0.45, -0.3, 0.25);
        // The name arched over the opening.
        const half = Math.min(th, 6.8 / R), q = (k: number, rr: number) => { const t = -half + (2 * half * k) / n; return P(f, m + Math.sin(t) * rr, cy + Math.cos(t) * rr, 0.45); };
        g.use(K.neon);
        for (let k = 0; k < n; k++) g.quad(q(k, R + 0.3), q(k + 1, R + 0.3), q(k + 1, R + 2.1), q(k, R + 2.1), [k / n, 0, (k + 1) / n, 1]);
      }
      // Inner face of the gable, seen through the hall.
      const inner = frame(xz(f, w), xz(f, 0));
      g.use(K.vault, 0.7, 62, rv).face(w, spring);
      g.poly(inner, [[0, spring], [wing, spring], [wing, rake(wing)]], 0.05);
      g.poly(inner, [[w - wing, spring], [w, spring], [w - wing, rake(w - wing)]], 0.05);
      for (let k = 0; k < n; k++) { const p = arc(k), q = arc(k + 1); g.poly(inner, [p, q, [q[0], rake(q[0])], [p[0], rake(p[0])]], 0.05); }
    }
    // Hall walls and bridges.
    const w = road.len, wing = 5.5, L = dist(a, d);
    for (const [s, dir] of [[wing, 1], [w - wing, -1]] as [number, number][]) {
      const p = xz(road, s), q = xz(road, s, -L), f = dir > 0 ? frame(p, q) : frame(q, p);
      g.use(K.curtain, 0.7, 63, 2).face(f.len).rect(f, 0, -0.5, f.len, spring);
    }
    g.use(K.paving, 0.8).cap([xz(road, wing), xz(road, w - wing), xz(road, w - wing, -L), xz(road, wing, -L)], 0.15);
    if (this.lod < 2) {
      for (const [h, dd] of [[8.5, -6], [13, -12]]) {
        g.use(K.white, 0.85).box(road, wing, h, dd - 2.5, w - wing, h + 1.1, dd, 1 | 2 | 16);
        g.use(K.soffit, 0.7).box(road, wing, h, dd - 2.5, w - wing, h + 1.1, dd, 32);
      }
      g.use(K.steel).box(road, w / 2 - 1.6, 0, -5.5, w / 2 + 1.6, 17, -2.3, 31);
      g.use(K.curtain, 1, 64, 2).face(2.6).rect(frame(xz(road, w / 2 - 1.3, -2.25), xz(road, w / 2 + 1.3, -2.25)), 0, 1, 2.6, 16.5);
    }
    // Glazed roof.
    const r0 = mix2(a, b, 0.5), r1 = mix2(d, c, 0.5), S = Math.hypot(w / 2, apex - spring);
    for (const [p, q] of [[a, d], [b, c]]) {
      g.use(K.vault, 1, 65, 2).face(L, 0).quadOut(y3(p, spring), y3(q, spring), y3(r1, apex), y3(r0, apex), up, [0, 0, L, S]);
      g.use(K.vault, 0.6, 65, 2).face(L, 0).quadOut(y3(p, spring - 0.1), y3(q, spring - 0.1), y3(r1, apex - 0.1), y3(r0, apex - 0.1), down, [0, 0, L, S]);
    }
    this.side(a, d, -0.5, spring, K.white, mix2(b, a, 3)); this.side(b, c, -0.5, spring, K.white, mix2(a, b, 3));
  }
}

export function buildModel(lod: number): Shell {
  const m = new Model(lod);
  m.end(); m.tower();
  BAYS.forEach((b, i) => m.bay(b, i));
  LINKS.forEach((b, i) => m.link(b, i));
  m.atrium();
  return m.g;
}
