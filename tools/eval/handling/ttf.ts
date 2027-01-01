/** Minimal TrueType outline reader, used to letter charts with a font installed on the machine. */
import fs from 'node:fs';

export interface Glyph { advance: number; contours: number[][] }

/** Characters the rasterizer needs; everything else is transliterated. */
export const CHARSET = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('') + '°²±×−·–';

const REGULAR = [
  process.env.EVAL_FONT,
  '/System/Library/Fonts/Supplemental/Arial.ttf', '/Library/Fonts/Arial.ttf', 'C:/Windows/Fonts/arial.ttf',
  '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf', '/usr/share/fonts/truetype/croscore/Arimo-Regular.ttf',
  '/usr/share/fonts/truetype/liberation2/LiberationSans-Regular.ttf', '/usr/share/fonts/liberation-sans/LiberationSans-Regular.ttf',
  '/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', '/usr/share/fonts/dejavu-sans-fonts/DejaVuSans.ttf',
  '/usr/share/fonts/TTF/DejaVuSans.ttf', '/usr/share/fonts/truetype/freefont/FreeSans.ttf',
];

export function findFont(bold: boolean): string | null {
  for (const f of REGULAR) {
    if (!f || !fs.existsSync(f)) continue;
    if (!bold) return f;
    const b = [f.replace('Regular', 'Bold'), f.replace('Arial', 'Arial Bold'), f.replace('arial', 'arialbd'), f.replace('DejaVuSans', 'DejaVuSans-Bold'), f.replace('FreeSans', 'FreeSansBold')].find((x) => x !== f && fs.existsSync(x));
    return b ?? f;
  }
  return null;
}

/** Outlines in em units, y up. */
export function readTtf(file: string, chars = CHARSET): Map<string, Glyph> {
  const b = fs.readFileSync(file);
  const u16 = (o: number) => b.readUInt16BE(o), i16 = (o: number) => b.readInt16BE(o), u32 = (o: number) => b.readUInt32BE(o);
  const base = b.toString('latin1', 0, 4) === 'ttcf' ? u32(12) : 0;
  const T: Record<string, number> = {};
  for (let i = 0; i < u16(base + 4); i++) { const o = base + 12 + i * 16; T[b.toString('latin1', o, o + 4)] = u32(o + 8); }
  for (const t of ['head', 'cmap', 'glyf', 'loca', 'hmtx', 'hhea']) if (T[t] === undefined) throw new Error(`${file}: no ${t} table`);
  const em = u16(T.head + 18), longLoca = i16(T.head + 50) === 1, nMetrics = u16(T.hhea + 34);
  const loc = (g: number) => T.glyf + (longLoca ? u32(T.loca + g * 4) : u16(T.loca + g * 2) * 2);

  let cmap = -1;
  for (let i = 0; i < u16(T.cmap + 2); i++) { const o = T.cmap + u32(T.cmap + 8 + i * 8); if (u16(o) === 4) { cmap = o; break; } }
  if (cmap < 0) throw new Error(`${file}: no format 4 cmap`);
  const segs = u16(cmap + 6) / 2, ends = cmap + 14, starts = ends + segs * 2 + 2, deltas = starts + segs * 2, ranges = deltas + segs * 2;
  const index = (c: number) => {
    for (let i = 0; i < segs; i++) {
      if (u16(ends + i * 2) < c) continue;
      if (u16(starts + i * 2) > c) return 0;
      const r = u16(ranges + i * 2);
      if (!r) return (c + u16(deltas + i * 2)) & 0xffff;
      const g = u16(ranges + i * 2 + r + (c - u16(starts + i * 2)) * 2);
      return g ? (g + u16(deltas + i * 2)) & 0xffff : 0;
    }
    return 0;
  };

  const outline = (g: number, dx = 0, dy = 0, depth = 0): number[][] => {
    const o = loc(g);
    if (o === loc(g + 1) || depth > 4) return [];
    const nc = i16(o);
    if (nc < 0) {
      const out: number[][] = [];
      let p = o + 10, fl: number;
      do {
        fl = u16(p); const child = u16(p + 2); p += 4;
        let x = 0, y = 0;
        if (fl & 1) { x = i16(p); y = i16(p + 2); p += 4; } else { x = b.readInt8(p); y = b.readInt8(p + 1); p += 2; }
        p += fl & 8 ? 2 : fl & 0x40 ? 4 : fl & 0x80 ? 8 : 0;
        out.push(...outline(child, dx + x, dy + y, depth + 1));
      } while (fl & 0x20);
      return out;
    }
    const end: number[] = [];
    for (let i = 0; i < nc; i++) end.push(u16(o + 10 + i * 2));
    const n = nc ? end[nc - 1] + 1 : 0;
    let p = o + 12 + nc * 2 + u16(o + 10 + nc * 2);
    const flags: number[] = [];
    while (flags.length < n) { const f = b[p++]; flags.push(f); if (f & 8) for (let r = b[p++]; r > 0; r--) flags.push(f); }
    const coords = (short: number, same: number) => {
      let v = 0;
      return flags.map((f) => {
        if (f & short) { v += f & same ? b[p] : -b[p]; p++; } else if (!(f & same)) { v += i16(p); p += 2; }
        return v;
      });
    };
    const xs = coords(2, 16), ys = coords(4, 32);
    const out: number[][] = [];
    let s = 0;
    for (const e of end) {
      // Insert implied on-curve midpoints, then flatten each quadratic.
      const pts: [number, number, boolean][] = [];
      for (let i = s; i <= e; i++) {
        const j = i === e ? s : i + 1;
        pts.push([xs[i] + dx, ys[i] + dy, !!(flags[i] & 1)]);
        if (!(flags[i] & 1) && !(flags[j] & 1)) pts.push([(xs[i] + xs[j]) / 2 + dx, (ys[i] + ys[j]) / 2 + dy, true]);
      }
      s = e + 1;
      const k = pts.findIndex((q) => q[2]);
      if (k < 0) continue;
      const c: number[] = [];
      for (let i = 0; i < pts.length; i++) {
        const q = pts[(k + i) % pts.length];
        if (q[2]) { c.push(q[0] / em, q[1] / em); continue; }
        const a = pts[(k + i - 1) % pts.length], z = pts[(k + i + 1) % pts.length];
        for (let t = 1; t < 5; t++) {
          const u = t / 5, w0 = (1 - u) ** 2, w1 = 2 * u * (1 - u), w2 = u * u;
          c.push((w0 * a[0] + w1 * q[0] + w2 * z[0]) / em, (w0 * a[1] + w1 * q[1] + w2 * z[1]) / em);
        }
      }
      out.push(c);
    }
    return out;
  };

  const glyphs = new Map<string, Glyph>();
  for (const ch of chars) {
    const g = index(ch.charCodeAt(0));
    if (!g) continue;
    glyphs.set(ch, { advance: u16(T.hmtx + Math.min(g, nMetrics - 1) * 4) / em, contours: outline(g) });
  }
  if (!glyphs.has('A')) throw new Error(`${file}: no Latin glyphs`);
  return glyphs;
}
