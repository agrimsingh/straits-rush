/** Small illustrations for the settings description panel. */
import { art, guliSvg, icon, itemSvg, trackSvg } from '../brand';
import { frag, h } from '../core/dom';
import type { Ui } from '../core/types';
import type { Cap } from './bindings';

const at = (id: string | number, shape: string) => `<g data-b="${id}">${shape}</g>`;
const c = (id: string | number, x: number, y: number, r: number) => at(id, `<circle cx="${x}" cy="${y}" r="${r}"/>`);
const r = (id: string | number, x: number, y: number, w: number, hh: number, rx = 4) => at(id, `<rect x="${x}" y="${y}" width="${w}" height="${hh}" rx="${rx}"/>`);

export function padDiagram(): SVGElement {
  return frag(`<svg class="sy-pad" viewBox="0 0 320 240" aria-hidden="true">
${r(6, 70, 22, 40, 24, 10)}${r(7, 210, 22, 40, 24, 10)}${r(4, 60, 38, 60, 22, 10)}${r(5, 200, 38, 60, 22, 10)}
<path class="sy-pad-body" d="M92 48h136c34 0 50 14 60 46l20 66c8 28-22 48-42 28l-30-26h-152l-30 26c-20 20-50 0-42-28l20-66c10-32 26-46 60-46z"/>
${c('ls', 84, 94, 19)}${c('rs', 200, 134, 18)}${c(10, 84, 94, 8)}${c(11, 200, 134, 7)}
${at('dpad', r(12, 114, 114, 12, 14, 2) + r(13, 114, 141, 12, 14, 2) + r(14, 99.5, 128.5, 14, 12, 2) + r(15, 126.5, 128.5, 14, 12, 2))}
${c(3, 240, 78, 9)}${c(0, 240, 112, 9)}${c(2, 223, 95, 9)}${c(1, 257, 95, 9)}
${r(8, 132, 80, 18, 10, 5)}${r(9, 170, 80, 18, 10, 5)}<text class="sy-pad-call" x="160" y="232" text-anchor="middle"></text></svg>`);
}
const WHERE: Record<string, string> = { 0: 'Bottom face button', 1: 'Right face button', 2: 'Left face button', 3: 'Top face button', 4: 'Left bumper', 5: 'Right bumper', 6: 'Left trigger', 7: 'Right trigger', 8: 'Left centre button', 9: 'Right centre button', 10: 'Press left stick', 11: 'Press right stick' };
export function lightPad(svg: Element, caps: Cap[]) {
  const on = new Set(caps.map((k) => String(k.pad ?? '')));
  const call = svg.querySelector('.sy-pad-call');
  if (call) call.textContent = caps.slice(0, 2).map((k) => (WHERE[String(k.pad)] ? `${k.label}: ${WHERE[String(k.pad)].toLowerCase()}` : k.label)).join('  ·  ');
  if (on.has('10')) on.add('ls');
  if (on.has('11')) on.add('rs');
  for (const g of svg.querySelectorAll<SVGGElement>('[data-b]')) g.classList.toggle('on', on.has(g.dataset.b!));
}

/** Response curve matching the core input filter. */
export function steerCurve(s: number): SVGElement {
  const pts = Array.from({ length: 25 }, (_, i) => { const x = i / 24; return `${(20 + x * 260).toFixed(1)},${(150 - x ** (1 / s) * 130).toFixed(1)}`; }).join(' ');
  return frag(`<svg class="sy-curve" viewBox="0 0 300 170" aria-hidden="true"><path d="M20 20v130h260" class="ax"/><path d="M20 150L280 20" class="ref"/><polyline points="${pts}" class="ln"/></svg>`);
}

/** The whole mix at a glance, with the chosen channel lit. */
export function mixer(ch: { id: string; label: string; v: number }[], on: string, muted: boolean) {
  return h(`div.sy-mixer${muted ? '.is-muted' : ''}`, { 'aria-hidden': 'true' }, ch.map((c) => h('div', { class: c.id === on ? 'on' : '' }, h('span', null, h('i', { style: `height:${Math.max(2, c.v * 100)}%` })), h('small', null, c.label))));
}

export function hudPreview(ui: Ui, s: number, timer: boolean, map: boolean, speed: boolean) {
  const t = ui.catalog.tracks[0], item = ui.catalog.rouletteItems[0];
  const corner = (k: string, ...kids: (Node | false | null | undefined)[]) => h(`div.sy-hp.sy-hp-${k}`, null, ...kids);
  return h('div.sy-hudprev', { style: `--s:${s}`, 'aria-hidden': 'true' },
    t && h('div.sy-hp-bg', null, art(ui, 'mode', 'freeroam', { size: 'hero' })),
    corner('tl', item && h('span.sy-hp-plate.sy-hp-item', { html: itemSvg(item.id, ui.catalog) })),
    corner('tr', timer && h('span.sy-hp-plate.sr-mono', null, '0:47.48'), h('span.sy-hp-plate.sy-hp-pause', null, icon('pause'))),
    corner('bl', h('span.sy-hp-plate', null, h('span.sy-hp-guli', { html: guliSvg() }), '7/10'), h('span.sy-hp-plate', null, h('small', null, 'LAP'), ' 2/3')),
    corner('br', map && t && h('span.sy-hp-map', { html: trackSvg(t, 120, 120) }), speed && h('span.sy-hp-plate.sr-mono', null, '96 km/h'), h('span.sy-hp-pos.sr-display', null, '3', h('sup', null, 'rd'))));
}
