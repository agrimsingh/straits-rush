/** League emblem and wordmark. Flat colour only. */
import { GAME_TITLE } from '../../core/brand';
import { esc } from '../core/dom';
import { WORDMARK as W } from './wordmarkPaths';

export type LogoVariant = 'full' | 'wordmark' | 'stacked' | 'mono';

export const PALETTE = { ink: '#0C1B21', deep: '#12343D', channel: '#0FA3A0', beacon: '#FFB21E', coral: '#FF6A4D', sail: '#F3EDE1', mist: '#9FB3B5', canopy: '#3F8F5A' } as const;

// Two angular banks in a leaning frame. The S channel between them is negative space.
const BANK_A = 'M12 12L23.2 4L61.6 4L60 12L32 12L20 22L18.4 30L23.8 36.8L34 36.8L35.2 38.3L34.7 40.9L32.9 42.4L5.9 42.4Z';
const BANK_B = 'M52 52L40.8 60L2.4 60L4 52L32 52L44 42L45.6 34L40.2 27.2L30 27.2L28.8 25.7L29.3 23.1L31.1 21.6L58.1 21.6Z';
export const EMBLEM_PATHS = [BANK_A, BANK_B];

export function emblemBody(a = 'currentColor', b = `var(--sr-channel,${PALETTE.channel})`) {
  return `<path d="${BANK_A}" fill="${a}"/><path d="${BANK_B}" style="fill:${b}" fill="${b.startsWith('var') ? PALETTE.channel : b}"/>`;
}

// Ink underlay keeps both banks and the channel legible over bright or teal scenes.
const underlay = `<path d="${BANK_A}${BANK_B}M20 8H50L44 56H14Z" fill="var(--sr-logo-key,${PALETTE.ink})" stroke="var(--sr-logo-key,${PALETTE.ink})" stroke-width="3.5" stroke-linejoin="miter"/>`;
const mark = (top: string, low: string) => `<path d="${W.top}" fill="${top.startsWith('var') ? PALETTE.sail : top}" style="fill:${top}"/><path d="${W.bottom}" fill="${low.startsWith('var') ? PALETTE.beacon : low}" style="fill:${low}"/>`;
const at = (x: number, y: number, h: number, body: string) => `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${(h / 64).toFixed(4)})">${body}</g>`;

export function logoMarkup(variant: LogoVariant = 'full'): string {
  const mono = variant === 'mono';
  const top = mono ? 'currentColor' : `var(--sr-logo-top,${PALETTE.sail})`;
  const low = mono ? 'currentColor' : `var(--sr-logo-low,${PALETTE.beacon})`;
  const em = mono ? emblemBody('currentColor', 'currentColor') : underlay + emblemBody('var(--sr-emblem-a,currentColor)', 'var(--sr-emblem-b,#17C3BC)');
  const words = mark(top, low);
  const pad = 6;
  let w = W.width, h = W.height, body = words;
  if (variant === 'full' || mono) {
    const eh = W.height * 1.1, off = eh * 0.98 + W.cap * 0.35;
    body = at(-eh * 0.04, (W.height - eh) / 2, eh, em) + `<g transform="translate(${off.toFixed(1)} 0)">${words}</g>`;
    w += off;
  } else if (variant === 'stacked') {
    const eh = W.height * 0.95, off = eh + W.cap * 0.4;
    body = at((W.width - eh) / 2 + W.cap * 0.2, 0, eh, em) + `<g transform="translate(0 ${off.toFixed(1)})">${words}</g>`;
    h += off;
  }
  return `<svg class="sr-logo sr-logo--${variant}" viewBox="${-pad} ${-pad} ${(w + 2 * pad).toFixed(1)} ${(h + 2 * pad).toFixed(1)}" role="img" aria-label="${esc(GAME_TITLE)}">${body}</svg>`;
}

export function faviconMarkup(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-6 -6 76 76"><path d="M4 -6h58l8 8v58l-10 10H4l-10-10V4z" fill="${PALETTE.ink}"/><g transform="translate(4 4) scale(.875)">${emblemBody(PALETTE.beacon, '#19C1BC')}</g></svg>`;
}
