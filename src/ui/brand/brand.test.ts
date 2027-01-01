import { describe, expect, it } from 'vitest';
import { Catalog } from '../core/catalog';
import type { Ui } from '../core/types';
import { cupSvg, classSvg } from './badges';
import { hasIcon, ICON_NAMES, iconBody } from './icons';
import { ITEM_ICON_IDS, itemBody, resolveItem } from './items';
import { kartSvg } from './karts';
import { faviconMarkup, logoMarkup } from './logo';
import { racerSvg, seatedRacer } from './racers';
import { modeScene, trackScene } from './scenes';
import { comboKart, modelledRacers } from './vehicleArt';

const REQUIRED = 'play pause restart back close check home settings sound mute music controls gamepad keyboard mouse assist eye clock lap flag flag-finish trophy medal lock warn info left right up down plus minus map pin compass route waypoint travel train bus boat walk kart camera aerial building food trash volume sun moon rain cloud dusk wind speed bolt shield list grid layers search rating random target eye-off globe dot'.split(' ');
const clean = (s: string) => { expect(s).not.toMatch(/NaN|undefined|Infinity/); expect(s.length).toBeGreaterThan(20); };

describe('brand kit', () => {
  const c = new Catalog();
  it('has every required icon and a fallback', () => {
    for (const n of REQUIRED) expect(hasIcon(n), n).toBe(true);
    ICON_NAMES.forEach((n) => clean(iconBody(n)));
    expect(iconBody('nope')).toBe(iconBody('dot')); expect(iconBody('constructor')).toBe(iconBody('dot'));
  });
  it('draws every item', () => {
    expect(c.items.filter((i) => resolveItem(i.id, i.family, i.role)).length).toBeGreaterThanOrEqual(14);
    expect(resolveItem('unknown-thing')).toBeNull();
    for (const id of [...ITEM_ICON_IDS, 'guli', 'tingkat', 'skip']) { const r = resolveItem(id)!; expect(r).not.toBeNull(); for (const n of [1, 2, 3]) clean(itemBody(r[0], n)); }
  });
  it('builds logos from paths', () => {
    for (const v of ['full', 'wordmark', 'stacked', 'mono'] as const) { const s = logoMarkup(v); clean(s); expect(s).not.toContain('<text'); }
    clean(faviconMarkup());
  });
  it('draws placeholder art for all content', () => {
    for (const r of c.racers) { clean(racerSvg(r, r.color, false)); clean(kartSvg(c.karts[0].id, { a: r.color, b: '#fff', t: '#888' }, true, { bust: seatedRacer(r), arm: r.color })); }
    for (const m of c.modes) clean(modeScene(m.mode));
    for (const k of c.speedClasses) clean(classSvg(k.pips, 4, '#ff0'));
    clean(cupSvg('unknown', '#123456')); clean(modeScene('other')); clean(trackScene({ id: 'x' }, true));
    clean(trackScene({ id: 'bumboat_bend', layout: 'sprint', timeOfDay: 22, weather: 'rain', outline: [{ x: 0, y: 0, z: 0 }, { x: 50, y: 0, z: 80 }] }, false));
  });
});

describe('vehicle models', () => {
  it('reads finished models from the vehicles service', () => {
    const ui = { svc: () => ({ available: () => ({ racers: ['kilo'], karts: ['quayside'] }) }) } as unknown as Ui;
    expect(modelledRacers(ui, ['vela', 'kilo'])).toEqual(['kilo']);
    expect(comboKart('hauler', 'quayside', ['hauler', 'quayside'], (id) => id === 'quayside')).toBe('quayside');
  });
});
