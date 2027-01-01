/** Cup emblems, trophies, crests and speed-class marks. */
import { ci, dark, f1, g, hashId, light, ln, op, p } from './paint';

const CUPS: Record<string, string> = {
  rain_tree: p('M10 50C8 38 22 30 32 32c4-10 14-14 20-10 8-6 20 0 22 10 10 0 18 8 16 18-6 4-14 2-18 0-8 4-14 2-18 0H46c-4 2-10 4-18 0-6 4-14 4-18 0z', 'currentColor')
    + ln('M50 84V60M50 66L34 50M50 62l16-14M50 60V48M40 84h20', 'currentColor', 7),
  monsoon: ln('M38 18L28 48M58 14L46 50M78 20L68 48', 'currentColor', 9) + p('M12 70c10 0 14-12 26-12s14 12 26 12 14-12 24-14v18H12z', 'currentColor') + ln('M18 86c8-5 14 5 22 0s14 5 22 0 14 5 20 0', 'currentColor', 5),
  firefly: ci(22, 76, 5, 'currentColor') + ci(36, 60, 8, 'currentColor') + ci(58, 66, 5.5, 'currentColor') + ci(56, 40, 12, 'currentColor') + ci(78, 22, 8, 'currentColor') + ci(56, 40, 17, 'currentColor', op(0.25)),
  anchor: `<circle cx="50" cy="20" r="7" fill="none" stroke="currentColor" stroke-width="6"/>` + ln('M50 27v60M34 40h32M20 60c0 16 14 27 30 27s30-11 30-27', 'currentColor', 8) + p('M12 64l8-14 9 13zM88 64l-8-14-9 13z', 'currentColor'),
  kingfisher: g('rotate(50 52 50)', p('M98 50L70 43C64 36 52 36 44 42L12 52l6 8 26-2c10 8 22 6 26-1z', 'currentColor') + p('M58 44C52 28 40 16 18 10c2 8 8 14 14 16-8 0-14 0-18-2 6 12 16 20 28 22z', 'currentColor') + p('M52 60c-6 12-16 20-32 26 2-12 10-20 20-26z', 'currentColor', op(0.7)) + ci(63, 47, 3.2, '#0C1B21')),
  equator: `<circle cx="50" cy="50" r="34" fill="none" stroke="currentColor" stroke-width="6"/>` + ln('M46 17C28 32 28 68 46 83M54 17c18 15 18 51 0 66', 'currentColor', 5) + ln('M10 50c10-10 16 10 26 0s14-10 24 0 18 10 30 0', '#0C1B21', 14) + ln('M10 50c10-10 16 10 26 0s14-10 24 0 18 10 30 0', 'currentColor', 8),
};
const ORDER = Object.keys(CUPS);
export function cupKey(id: string, name = '') {
  const k = `${id} ${name}`.toLowerCase().replace(/[^a-z]/g, '');
  return ORDER.find((o) => k.includes(o.replace('_', ''))) ?? ORDER[hashId(id) % ORDER.length];
}
const SHIELD = 'M26 8h68l12 18-8 62-38 26L22 88 14 26z';

export function cupMark(id: string, name = ''): string {
  return `<svg class="sr-cup-mark" viewBox="0 0 100 100" aria-hidden="true">${CUPS[cupKey(id, name)]}</svg>`;
}
export function cupBody(id: string, color: string, name = '') {
  const face = dark(color, 0.62);
  return p(SHIELD, color) + g('translate(60 60) scale(.88) translate(-60 -60)', p(SHIELD, face)) + g('translate(60 60) scale(.8) translate(-60 -60)', p(SHIELD, 'none', `stroke="${light(color, 0.3)}" stroke-width="1.5" opacity=".5"`))
    + g('translate(27 26) scale(.66)', CUPS[cupKey(id, name)].replaceAll('#0C1B21', face), `color="${light(color, 0.35)}"`);
}
export const cupSvg = (id: string, color: string, name = '') => `<svg viewBox="0 0 120 120" aria-hidden="true">${cupBody(id, color, name)}</svg>`;

export const MEDALS = [['#FFD866', '#E3A21A', '#9A6410'], ['#EEF3F6', '#AEBAC2', '#68757E'], ['#F0AE7C', '#C0753F', '#74401F']];

export function trophyBody(place: number, cup?: string): string {
  const [hi, mid, lo] = MEDALS[place - 1] ?? ['#9AA8AA', '#6E7F82', '#3F4D50'];
  const k = cup ? cupKey(cup) : '';
  let s = ln('M20 18H9c0 14 6 20 16 22M44 18h11c0 14-6 20-16 22', mid, 4);
  if (k === 'kingfisher') s = p('M20 20C12 12 6 12 2 10c2 14 10 24 22 28zM44 20c8-8 14-8 18-10-2 14-10 24-22 28z', mid);
  if (k === 'equator') s = `<ellipse cx="32" cy="30" rx="29" ry="9" transform="rotate(-16 32 30)" fill="none" stroke="${hi}" stroke-width="3.5"/>`;
  s += p('M29 46h6l1 12h-8z', lo) + p('M31 46h2v12h-2.6z', mid) + p('M25 51h14v4H25z', mid)
    + p('M15 10h34c0 10-1 20-5 27-3 6-8 9-12 11-4-2-9-5-12-11-4-7-5-17-5-27z', mid) + p('M37 10h12c0 10-1 20-5 27-3 6-8 9-12 11 4-8 5-22 5-38z', lo, op(0.6)) + p('M19 15h5c0 10 1 18 4 25-6-5-9-14-9-25z', hi)
    + p('M20 58h24l4 6H16z', mid) + p('M36 58h8l4 6H38z', lo, op(0.6)) + p('M14 64h36l3 4v11H11V68z', '#101C22', 'stroke="#3A4C54" stroke-width="1"') + p('M22 69h20v5H22z', hi);
  if (k === 'rain_tree') s += p('M6 14c4-12 48-12 52 0z', hi);
  else s += p('M13 8h38v5H13z', hi);
  if (k) s += ci(32, 27, 12.5, '#101C22', `stroke="${hi}" stroke-width="1.6"`) + g('translate(22.5 17.5) scale(.19)', CUPS[k], `color="${hi}"`);
  return s;
}

/** Wave crest on a 24 grid. */
export const CREST = 'M1 17.5c5.5 0 6-13 13.2-13 4.6 0 7.3 3.6 6.3 7.4-1.3-2.7-6.6-2.9-6.6 1.4 0 3.2 3.6 4.4 9.1 4.2z';

export function classSvg(pips: number, total: number, color: string): string {
  const n = Math.max(1, Math.round(pips)), all = Math.max(4, total, n);
  let s = '';
  const step = Math.min(16, 64 / all);
  for (let i = 0; i < all; i++) {
    const y = 84 - i * step, on = i < n, w = 34 + i * (40 / all);
    s += p(`M${f1(50 - w / 2)} ${y}c${f1(w * 0.3)} 0 ${f1(w * 0.35)} -10 ${f1(w * 0.62)} -12h${f1(w * 0.5)}L${f1(50 + w / 2 + 4)} ${y}z`, on ? color : '#F3EDE1', on ? '' : op(0.14));
  }
  return `<svg viewBox="0 -2 104 96" aria-hidden="true">${s}</svg>`;
}
