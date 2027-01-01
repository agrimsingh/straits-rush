// Night occupancy fitted to recent photographs of both towers (2023-2026).
// Millenia: commons-164988767, 165572742, 136656948, 148495153, 204006936 and, at dusk, 148494669.
// Centennial: commons-204006957 and 204006936 for the copper-lit sunshades, 164988767 and 165572742 for offices.

/** Share of lit windows and of dark floors measured on each night photo of Millenia Tower. */
const MEASURED = [[0.17, 0.52], [0.2, 0.49], [0.22, 0.68], [0.16, 0.67], [0.26, 0.4]];
const median = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1];

/** How far the lighting moves from the earlier look (0) to the measured one (1). */
export const STRENGTH = 0.5;
export const toward = (before: number, fitted: number, k = STRENGTH) => before + (fitted - before) * k;

export const milleniaNight = (k = STRENGTH) => ({
  share: toward(0.34, median(MEASURED.map((m) => m[0])), k),
  dark: toward(0.14, median(MEASURED.map((m) => m[1])), k),
  runs: [0, 3, 6, 8, 7, 5, 3.5, 2.5, 2, 1.5, 1],
  /** The upper panel, seen across the bay, carries a little more light in longer runs. */
  upper: 1.2,
  upperRuns: [0, 1, 3, 5, 6, 6, 5, 4, 3, 2, 1],
  warm: toward(0.65, 0.4, k),
});

export const centennialNight = (k = STRENGTH) => ({ share: toward(0.26, 0.1, k), dark: 0.3, runs: [0, 6, 7, 5, 3, 2, 1.2, 0.8], warm: 0.3 });

/** Light levels in display units. */
export const nightLevels = (k = STRENGTH) => ({
  wash: toward(0.4, 0.28, k),
  window: toward(3.6, 3.0, k),
  crown: toward(1.9, 2.1, k),
  lamp: toward(2.6, 1.8, k),
  centWash: toward(0.22, 0.1, k),
  accent: toward(0.5, 1.6, k),
});

type Put = (x: number, y: number, c: number, v: number) => void;

function pick(w: number[], r: number) {
  let x = r * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < w.length; i++) { x -= w[i]; if (x <= 0) return i; }
  return 1;
}

/**
 * Lights one face of Millenia Tower. Every stretch of about ten floors holds exactly the measured share,
 * with lit floors gathered in tenant groups of one to three. Two stretches per face carry a near-full run.
 */
export function lightMillenia(R: () => number, put: Put, lower: number, upper: number, scale = 1, o = milleniaNight()) {
  const longLow = R() < 0.5 ? 0 : 10;
  for (const [y0, y1] of [[0, 10], [10, 20], [20, lower], [lower, lower + upper]]) {
    const top = y0 >= lower, lo = top ? 2 : 1, w = top ? 11 : 13, n = y1 - y0;
    let left = Math.round(o.share * scale * w * n * (top ? o.upper : 1 - (o.upper - 1) * 0.3));
    const count = Math.max(1, Math.round(n * (1 - o.dark)));
    const floors = new Set<number>([top ? y0 : y0 + 1 + Math.floor(R() * (n - 2))]);
    for (let guard = 0; floors.size < count && guard < 400; guard++) {
      const at = y0 + Math.floor(R() * n), len = 1 + Math.floor(R() * 2.5);
      if (guard < 200 && (floors.has(at - 1) || floors.has(at + len) || floors.has(at))) continue;
      for (let y = at; y < Math.min(y1, at + len) && floors.size < count; y++) floors.add(y);
    }
    const rows = [...floors];
    const used = rows.map(() => new Array<boolean>(w).fill(false));
    const tone = rows.map(() => ({ warm: R() < o.warm ? 0.7 + 0.25 * R() : 0.1 + 0.25 * R(), gain: 0.75 + 0.25 * R() }));
    const run = (i: number, at: number, len: number) => {
      const gain = tone[i].gain * (0.85 + 0.15 * R());
      for (let x = at; x < at + len; x++) {
        if (!top && len > 6 && x > at + 1 && x < at + len - 2 && R() < 0.12) continue;
        used[i][x] = true; left--;
        put(lo + x, rows[i], 0, gain * (0.85 + 0.15 * R())); put(lo + x, rows[i], 1, tone[i].warm + (R() - 0.5) * 0.1);
      }
    };
    const lead = Math.min(left, w, (top || y0 === longLow ? 8 : 5) + Math.floor(R() * 3));
    if (lead > 0) run(0, Math.floor(R() * (w - lead + 1)), lead);
    for (let k = 1; left > 0 && k < 600; k++) {
      const i = k % rows.length, len = Math.min(w, left, pick(top ? o.upperRuns : o.runs, R()));
      for (let t = 0; t < 8; t++) {
        const a = Math.floor(R() * (w - len + 1));
        if (used[i].slice(Math.max(0, a - 1), a + len + 1).some(Boolean)) continue;
        run(i, a, len); break;
      }
    }
    if (!top) rows.forEach((y, i) => {
      if (used[i][0] && R() < 0.4) { put(0, y, 0, tone[i].gain * 0.7); put(0, y, 1, tone[i].warm); }
      if (used[i][w - 1] && R() < 0.4) { put(14, y, 0, tone[i].gain * 0.7); put(14, y, 1, tone[i].warm); }
    });
  }
}

/** A few offices stay lit behind Centennial's shades, in broken runs. */
export function lightCentennial(R: () => number, put: Put, w: number, floors: number, o: { share: number; dark: number; runs: number[]; warm: number }, scale = 1) {
  let left = Math.round(o.share * scale * w * floors);
  const rows: number[] = [];
  for (let y = 0; y < floors; y++) if (R() >= o.dark) rows.push(y);
  for (let k = 0; left > 0 && rows.length && k < 2000; k++) {
    const y = rows[Math.floor(R() * rows.length)], len = Math.min(left, w, pick(o.runs, R())), at = Math.floor(R() * (w - len + 1));
    const warm = R() < o.warm ? 0.8 : 0.2, gain = 0.6 + 0.4 * R();
    for (let x = at; x < at + len; x++) { put(x, y, 0, gain * (0.8 + 0.2 * R())); put(x, y, 1, warm); left--; }
  }
}
