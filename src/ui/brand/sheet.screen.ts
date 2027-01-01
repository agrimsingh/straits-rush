/** Review sheet for the brand kit: ?screen=brand&part=logo|icons|items|racers|karts|modes */
import { h } from '../core/dom';
import type { ScreenDef } from '../core/types';
import { art, crests, emblem, ICON_NAMES, icon, ITEM_ICON_IDS, itemSvg, logo, trophy } from './index';

const CUPS: [string, string][] = [['rain_tree', '#4E9A51'], ['monsoon', '#3F7FD9'], ['firefly', '#C8D94A'], ['anchor', '#C99A3E'], ['kingfisher', '#1FA6C9'], ['equator', '#F2683C']];
const cell = (node: Node, label: string, w: number, hh = w) => h('div', { style: `width:${w}px;text-align:center;font-size:12px;color:var(--sr-mist)` }, h('div', { style: `width:${w}px;height:${hh}px;color:var(--sr-sail)` }, node), label);
const grid = (...k: Node[]) => h('div', { style: 'display:flex;flex-wrap:wrap;gap:14px;align-items:flex-end' }, ...k);
const item = (id: string, s: number) => h('div', { style: `width:${s}px;height:${s}px`, html: itemSvg(id).replace('<svg', `<svg width="${s}" height="${s}"`) });

export default { id: 'brand', create(ui, p) {
  const c = ui.catalog, part = p.part ?? 'logo';
  const em = (s: number, mono = false) => h('div', { style: `width:${s}px;height:${s}px;color:var(--sr-sail)` }, emblem(mono));
  const parts: Record<string, () => Node[]> = {
    logo: () => [grid(h('div', { style: 'width:760px' }, logo('full')), h('div', { style: 'width:300px' }, logo('stacked')), h('div', { style: 'background:var(--sr-channel);padding:20px;width:330px' }, logo('full'))),
      grid(h('div', { style: 'width:420px' }, logo('wordmark')), h('div', { style: 'width:520px;color:var(--sr-channel)' }, logo('mono')), em(128), em(32), em(16), em(64, true), em(32, true), em(16, true)),
      grid(...CUPS.map(([id, color]) => cell(art(ui, 'cup', id, { color }), id, 130)), ...CUPS.map(([id], i) => cell(h('div', { style: 'font-size:70px;line-height:0' }, trophy(i % 3 + 1, id)), id, 100)), ...c.speedClasses.map((k) => cell(art(ui, 'class', k.id), k.name, 80)), h('div', { style: 'font-size:48px' }, crests(2)))],
    icons: () => [grid(...ICON_NAMES.map((n) => cell(h('div', { style: 'font-size:30px' }, icon(n)), n, 84, 40)))],
    items: () => [grid(...ITEM_ICON_IDS.map((id) => cell(item(id, 96), id, 130, 100))), grid(...ITEM_ICON_IDS.map((id) => item(id, 40))), h('div', { style: 'background:#8a9aa0;padding:16px' }, grid(...ITEM_ICON_IDS.map((id) => item(id, 40))))],
    racers: () => [grid(...c.racers.map((r) => cell(art(ui, 'racer', r.id), r.name, 220)))],
    karts: () => [grid(...c.racers.map((r, i) => cell(art(ui, 'kart', c.karts[i % c.karts.length].id, { size: 'hero', racerId: r.id }), r.name, 340, 170))), grid(...c.karts.map((k) => cell(art(ui, 'kart', k.id), k.name, 220, 130)))],
    modes: () => [grid(...c.modes.map((m) => cell(art(ui, 'mode', m.mode), m.name, 420, 252)), ...c.tracks.map((t) => cell(art(ui, 'track', t.id), t.name, 340, 204))), grid(...c.speedClasses.map((s) => cell(art(ui, 'class', s.id), s.name, 100)))],
  };
  return { el: h('div', { style: 'position:absolute;inset:0;padding:32px;background:var(--sr-ink);display:flex;flex-direction:column;gap:28px;overflow:auto' }, ...(parts[part] ?? parts.logo)()) };
} } satisfies ScreenDef;
