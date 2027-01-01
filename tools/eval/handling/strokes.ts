/**
 * Fallback lettering for machines with no TrueType font installed.
 * Each glyph is a list of strokes; a point is two digits (x, y) on a grid where y runs 0 (baseline) to 8 (cap height).
 * 'z' and 'y' mark 1 and 2 steps below the baseline. Lower case reuses the capitals at reduced size.
 */
const CAPS: Record<string, string> = {
  A: '002840 1131', B: '00083847363505 3544423000', C: '4738080710203041', D: '00082846422000', E: '4048080040 0434',
  F: '480800 0434', G: '47380807102030414323', H: '0800 4840 0444', I: '1838 2820 1030', J: '484130201001',
  K: '0800 4803 1440', L: '080040', M: '0008234840', N: '00084048', O: '100107083847413010', P: '00083847463505',
  Q: '100107083847413010 2240', R: '00083847463505 2440', S: '473818070615354441301001', T: '0848 2820',
  U: '080110304148', V: '082048', W: '0810253048', X: '0840 0048', Y: '082448 2420', Z: '08480040',
  '0': '100107083847413010', '1': '162820 1030', '2': '0718384736 0040', '3': '071838453514 354341301001', '4': '3038 0242',
  '5': '480804344341301001', '6': '47381807011030414233140403', '7': '084810', '8': '1405071838474535140301103041423514', '9': '011030414748180705143445',
  '.': '2021', ',': '211z', ':': '2021 2425', ';': '211z 2425', '-': '1434', '+': '0444 2226', '=': '0343 0545', '_': '0y4y',
  '/': '0048', '\\': '0840', '(': '3826213y', ')': '1826211y', '[': '38181y3y', ']': '18383y1y',
  '%': '0048 0718 3041', '<': '460442', '>': '064402', '*': '1147 1741 0444', '#': '1018 3038 0242 0646', "'": '2826', '"': '1816 3836',
  '!': '2823 2021', '?': '07183847362422 2021', '^': '162816', '|': '2820', '~': '03143546', '°': '1725362717',
};

export type Stroke = number[];
function decode(src: string, sy = 1): Stroke[] {
  const num = (ch: string) => (ch === 'z' ? -1 : ch === 'y' ? -2 : Number(ch));
  return src.split(' ').map((s) => {
    const out: Stroke = [];
    for (let i = 0; i + 1 < s.length; i += 2) out.push(num(s[i]) * 0.1 + 0.08, num(s[i + 1]) * 0.09 * sy);
    return out;
  });
}

const ALIAS: Record<string, string> = { '−': '-', '–': '-', '×': 'x', '·': '.', '±': '+', '{': '(', '}': ')', '`': "'", '&': '+', '@': 'a', '$': 'S' };

export function strokeGlyph(ch: string): { advance: number; strokes: Stroke[] } {
  if (ch === ' ') return { advance: 0.3, strokes: [] };
  if (ch === '²') return { advance: 0.4, strokes: decode(CAPS['2']).map((s) => s.map((v, i) => (i % 2 ? v * 0.5 + 0.4 : v * 0.6))) };
  const c = ALIAS[ch] ?? ch, up = c.toUpperCase();
  return { advance: 0.56, strokes: decode(CAPS[up] ?? CAPS['?'], c !== up ? 0.75 : 1) };
}
