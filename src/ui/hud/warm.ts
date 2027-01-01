import { frag, h } from '../core/dom';

let warmed = false;
const held: HTMLImageElement[] = [];
const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

export interface WarmParts {
  /** Item icon markup, one per roulette entry. */
  icons: string[];
  ring: string;
  callIcon: string;
}

function samples({ icons, ring, callIcon }: WarmParts): HTMLElement[] {
  const icon = (i: number) => icons[i % Math.max(1, icons.length)] ?? '';
  const slot = (cls: string, i: number) => h(`div.hd-slot.${cls}`, null, h('div.hd-face', { html: icon(i) }), h('b.hd-count.sr-mono', null, '2'));
  const arc = frag(ring); (arc.lastElementChild as SVGElement).style.strokeDasharray = '60 100';
  const fx = h('div.hd-fx', { style: '--c: var(--sr-beacon)' }, arc, h('div.hd-fx-face', { html: icon(2) }));
  const threat = (r: string, x: number) => h('div.hd-threat', { 'data-r': r, style: `transform: translate3d(${x}px, 420px, 0)` },
    h('i.hd-th-pulse'), h('i.hd-th-arrow'), h('div.hd-th-body', null, h('div.hd-th-face', { html: icon(3) })), h('span.hd-th-d.sr-mono', null, '10 m'));
  return [
    h('div.hd-items', null, slot('hd-slot--main.has.is-rolling', 0), slot('hd-slot--main.has.multi', 1), slot('hd-slot--spare.has.is-rolling', 2), fx),
    h('div.hd-calls', null, h('div.hd-call.hd-call--accent', null, frag(callIcon), h('b', null, 'Trick!'), h('span', null, 'Jump'))),
    h('div.hd-banner', { 'data-k': 'gain' }, h('div.hd-ban-t.sr-display', null, '-0.5'), h('div.hd-ban-s.sr-mono', null, 'Split 1')),
    h('div.hd-pos', { 'data-d': 'up', style: 'margin-left: 200px' }, h('span.hd-pos-move', null, h('i.hd-tri'))),
    h('div.hd-coins.is-hit', null, h('span.hd-coin-d.sr-mono', null, '+1')),
    threat('0', 200), threat('1', 400),
    h('div.hd-items', { style: 'flex-wrap: wrap; width: 100vw' }, icons.map((_, i) => slot('hd-slot--spare.has.is-rolling', i))),
  ];
}

/**
 * The browser compiles its raster shaders the first time a style is painted, which stalls a frame
 * by about 100 ms. Paint the styles that first appear mid-race once, too faintly to see, while loading.
 */
export function warmHud(host: HTMLElement, parts: () => WarmParts | Promise<WarmParts>): Promise<void> {
  if (warmed || typeof requestAnimationFrame !== 'function') return Promise.resolve();
  warmed = true;
  let layer: HTMLElement | null = null, over = false;
  const run = (async () => {
    const p = await parts();
    const urls = new Set(p.icons.flatMap((s) => [...s.matchAll(/href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&'))));
    await Promise.all([...urls].map((u) => { const im = new Image(); im.src = u; held.push(im); return im.decode().catch(() => {}); }));
    if (over) return;
    layer = h('div.hd-warm', { 'aria-hidden': 'true', style: 'position:absolute;left:0;top:0;opacity:0.004;pointer-events:none' }, samples(p));
    host.appendChild(layer);
    for (let i = 0; i < 4; i++) await nextFrame();
  })().catch(() => {});
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([run, new Promise<void>((r) => (timer = setTimeout(r, 1200)))]).finally(() => {
    over = true; clearTimeout(timer); layer?.remove();
  });
}
