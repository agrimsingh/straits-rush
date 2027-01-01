import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { City } from '../kit/city';
import { fitFullerton } from '../kit/fullerton';
import { fitParking, fitRows } from '../kit/parking';
import { fitSurvey } from '../kit/survey-fit';
import { decodeRoadDataAsync } from '../sim/data';
import { tarmacWalks } from '../surface/tarmac';
import { lanesAt, planFor, routeLayout } from './route-layout';
import { kerbAt, streetLayout } from './street-layout';
import { DIVIDED_FORK } from './sites';

const file = resolve('public/__cursor/assets/roads/roads.bin');
const load = () => { const b = readFileSync(file); return decodeRoadDataAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); };

describe.skipIf(!existsSync(file))('street layout under a route', () => {
  it('reports the photographed lanes, bus lines and boxes', async () => {
    const c = new City(fitParking(fitSurvey(fitFullerton(await load()), fitRows())));
    const edge = (geo: string) => c.data.edges.find((e) => e.geo[0] === geo)!;
    const at = (geo: string, s: number, k = 1) => { const f = c.at(edge(geo).id, s); return lanesAt(c, f.x, f.y, f.z, f.dx * k, f.dz * k)!; };

    const merchant = at(DIVIDED_FORK.main, 60);
    expect(merchant.name).toBe('Merchant Road');
    expect(merchant.lanes).toBe(2);
    expect(merchant.bus).toBe('none');
    expect(merchant.centres[0]).toBeGreaterThan(merchant.centres[1]);

    const esplanade = at('w635390734:0', 21);
    expect(esplanade.bus).toBe('full');
    expect(esplanade.busBroken).toBe(false);
    const back = at('w635390734:0', 21, -1);
    expect(back.withTraffic).toBe(false);
    expect(back.centres[0]).toBeCloseTo(-esplanade.centres[0], 3);

    const e = edge('w173791999:0');
    const route = [5, 10, 15, 20, 25].map((s) => { const f = c.at(e.id, s); return { x: f.x, y: f.y, z: f.z, s }; });
    const r = routeLayout(c, route);
    expect(r.lanes[2]?.bus).toBe('none');
    expect(r.boxes.some((b) => b.s === 15 && b.corners.length === 4)).toBe(true);

    expect(tarmacWalks(c).length).toBe(2);

    const pl = planFor(c), lay = (geo: string) => streetLayout(pl, pl.edge(edge(geo).id)!);
    const fork = lay(DIVIDED_FORK.main);
    expect(fork.hatches[0].kind).toBe('divider');
    expect(kerbAt(fork.kerbs[0], 60)).toBeGreaterThan(2);
    expect(kerbAt(fork.kerbs[1], 60)).toBeLessThan(-2);
    const bridge = lay('w1313321640:0');
    expect(bridge.kerbs[0].line).toBe('doubleYellow');
    expect(bridge.bus[0].broken).toEqual([]);
    expect(bridge.bus[0].ticks.length).toBe(1);
    expect(bridge.kerbs[1].medianPaved).toBe(true);
    expect(lay('w160588639:0').kerbs[1].medianPaved).toBe(true);
    expect(at('w35037538:0', 120).busBroken).toBe(false);
    expect(at('w842953325:0', 15).busBroken).toBe(false);
    expect(at('w767388315:0', 12).busBroken).toBe(true);
    expect(pl.marksOn(pl.edge(edge('w767388315:0').id)!).filter((m) => m.sym).length).toBe(3);
    expect(at('w479529432:0', 40).bus).toBe('full');
    expect(at('w383365019:0', 50).lanes).toBe(4);
    expect(pl.edge(edge('w829515509:0').id)!.xing).toEqual([]);
  });

  it('applies the corrections along the race routes', async () => {
    const c = new City(fitParking(fitSurvey(fitFullerton(await load()), fitRows())));
    const pl = planFor(c), g = (geo: string) => pl.edge(c.data.edges.find((e) => e.geo[0] === geo)!.id)!;
    const ets = g('w479187682:0'), b = ets.boxes[0];
    expect(ets.boxes.length).toBe(1);
    expect(b.l1 - b.l0).toBeCloseTo(ets.e.laneWidth, 3);
    expect(b.l1).toBeCloseTo(ets.e.split + 4 * ets.e.laneWidth, 3);
    expect(streetLayout(pl, g('w174262763:0')).dividers[0].double).toBe(true);
    expect(pl.marksOn(g('w303311928:0')).every((m) => m.sym === 'right')).toBe(true);
    expect(streetLayout(pl, g('w633864736:0')).kerbs[1].line).toBe('doubleYellow');
  });
});
