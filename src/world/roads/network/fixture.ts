// Small synthetic city in the geo v0 schema, for tests and tools.
import type { G } from './common';
import { geoFromObject } from './geo';

const box = (x0: number, z0: number, x1: number, z1: number) => [[x0, z0], [x0, z1], [x1, z1], [x1, z0]];

export function fixtureLayers(): Record<string, G> {
  const nodes: G[] = [], edges: G[] = [], N = new Map<string, G>();
  let seq = 0;
  const node = (id: string, x: number, z: number, kind: string | null = null, boundary = false) => { const n = { id, x, z, kind, signal: kind === 'signal', boundary, degree: 0 }; nodes.push(n); N.set(id, n); };
  const road = (from: string, to: string, o: G = {}) => {
    const a = N.get(from), b = N.get(to), length = Math.hypot(a.x - b.x, a.z - b.z), oneway = o.oneway ?? 0, lanes = o.lanes ?? 4;
    const way = o.way ?? `w${++seq}`;
    edges.push({ id: o.id ?? `${way}:0`, way, from, to, points: [[a.x, a.z], [b.x, b.z]], length, class: 'primary', link: false, service: null, name: 'Road', names: {}, ref: null,
      lanes, lanesForward: oneway ? lanes : lanes / 2, lanesBackward: oneway ? 0 : lanes / 2, width: lanes * 3.4 + 0.6, oneway, layer: 0, bridge: false, tunnel: false,
      maxspeed: 50, restricted: false, sidewalk: null, busLanes: 0, busLanesConditional: null, turnLanes: null, turnLanesBackward: null, ...o });
  };
  // East-west main street along z=0, crossed by two north-south streets.
  node('a', -600, 0, null, true); node('a1', -300, 0); node('c', 0, 0, 'signal'); node('c1', -25, 0, 'crossing'); node('d', 250, 0, 'signal'); node('e', 600, 0, null, true);
  const main = { name: 'Main Street', busLanes: 0 };
  road('a', 'a1', { ...main, way: 'w100' }); road('a1', 'c1', { ...main, way: 'w101' }); road('c1', 'c', { ...main, way: 'w102' }); road('c', 'd', { ...main, way: 'w103' }); road('d', 'e', { ...main, way: 'w104' });
  node('n', 0, -500, null, true); node('s', 0, 220); node('s2', 0, 320); node('s3', 0, 560, null, true);
  road('n', 'c', { name: 'Central Road', oneway: 1, lanes: 4, busLanes: 1, busLanesConditional: '1 @ (Mo-Sa 07:30-23:00)', way: 'w200' });
  road('c', 's', { name: 'Central Road', way: 'w201' }); road('s', 's2', { name: 'Central Road', bridge: true, layer: 1, way: 'w202' }); road('s2', 's3', { name: 'Central Road', way: 'w203' });
  node('n2', 250, -300); node('m2', 250, 200, null); node('m1', 0, 150);
  // split Central Road to attach the loop
  const cut = edges.findIndex((e) => e.way === 'w201'); edges.splice(cut, 1);
  road('c', 'm1', { name: 'Central Road', way: 'w204' }); road('m1', 's', { name: 'Central Road', way: 'w205' });
  road('n2', 'd', { name: 'East Road', class: 'secondary' }); road('d', 'm2', { name: 'East Road', class: 'secondary' }); road('m2', 'm1', { name: 'South Road', class: 'secondary' });
  // flyover across Main Street at x=-300... shifted to avoid nodes
  node('f0', -150, -560, null, true); node('f1', -150, -60); node('f2', -150, 60); node('f3', -150, 225, null, true);
  road('f0', 'f1', { name: 'Fast Road', class: 'trunk', way: 'w300' });
  road('f1', 'f2', { name: 'Fast Road', class: 'trunk', bridge: true, layer: 1, way: 'w301' });
  road('f2', 'f3', { name: 'Fast Road', class: 'trunk', way: 'w302' });
  // tunnel along x=450
  node('t0', 450, -560, null, true); node('t1', 450, -250); node('t2', 450, -50); node('t3', 450, 200, null, true);
  road('t0', 't1', { name: 'Bore', class: 'motorway', oneway: 1, lanes: 3, way: 'w400' });
  road('t1', 't2', { name: 'Bore', class: 'motorway', oneway: 1, lanes: 3, way: 'w401', tunnel: true, layer: -1 });
  road('t2', 't3', { name: 'Bore', class: 'motorway', oneway: 1, lanes: 3, way: 'w402' });
  // dual carriageway with twins too close, north of everything
  node('p0', 100, -420, null); node('q0', 100, -410); node('p1', 400, -420); node('q1', 400, -410, null, true);
  node('p2', 420, -425, null, true);
  road('p0', 'p1', { name: 'Dual Road', oneway: 1, lanes: 3, way: 'w500' }); road('q1', 'q0', { name: 'Dual Road', oneway: 1, lanes: 3, way: 'w501' });
  road('p1', 'p2', { name: 'Dual Road', oneway: 1, lanes: 3, way: 'w502' });
  N.get('p0')!.boundary = true; N.get('q0')!.boundary = true;
  // junk
  node('j1', -300, 12); road('a1', 'j1', { class: 'service', name: null, lanes: 2, way: 'w900' });
  node('j2', 60, 60); node('j3', 120, 60); road('j2', 'j3', { class: 'service', name: null, lanes: 1, oneway: 1, way: 'w901' });

  const wn = [{ id: 'k0', x: -250, z: -12 }, { id: 'c1', x: -25, z: 0 }, { id: 'k1', x: -25, z: -12 }, { id: 'k2', x: -25, z: 12 }, { id: 'o0', x: -400, z: -30 }, { id: 'o1', x: -400, z: 30 }, { id: 'k5', x: -400, z: -80 }];
  const walk = (id: string, from: string, to: string, o: G = {}) => {
    const a = wn.find((q) => q.id === from)!, b = wn.find((q) => q.id === to)!;
    return { id, way: id, from, to, points: [[a.x, a.z], [b.x, b.z]], length: Math.hypot(a.x - b.x, a.z - b.z), class: 'footway', subtype: null, name: null, width: 2, layer: 0, bridge: false, tunnel: false, crossing: null, surface: null, ...o };
  };
  return {
    land: { items: [{ id: 'l0', footprint: box(-600, -600, 600, 230), holes: [] }, { id: 'l1', footprint: box(-600, 310, 600, 600), holes: [] }] },
    water: { items: [{ id: 'r0', kind: 'river', name: 'Singapore River', footprint: box(-600, 230, 600, 310), holes: [], surfaceY: 1, cutsLand: true, navigable: true, areaM2: 96000 }] },
    green: { items: [{ id: 'g0', kind: 'park', footprint: box(-590, -590, -480, -300), holes: [] }] },
    buildings: { items: [{ id: 'b0', footprint: box(50, 50, 130, 90), holes: [], height: 20, minHeight: 0, type: 'office', name: null }] },
    roads: { nodes, edges, signals: [{ id: 'c', x: 0, z: 0, kind: 'vehicle', onRoad: true }, { id: 'd', x: 250, z: 0, kind: 'vehicle', onRoad: true }, { id: 'c1', x: -25, z: 0, kind: 'crossing', onRoad: true }], restrictions: [{ id: 'r1', from: 'w102', via: 'c', to: 'w999', type: 'no_left_turn' }] },
    walks: { nodes: wn, edges: [walk('k10', 'k0', 'k1'), walk('k11', 'k1', 'c1', { subtype: 'crossing', crossing: 'traffic_signals' }), walk('k12', 'c1', 'k2', { subtype: 'crossing', crossing: 'traffic_signals' }),
      walk('k13', 'k5', 'o0'), walk('k14', 'o0', 'o1', { bridge: true, layer: 1 })] },
    bridges: { items: [{ id: 'br0', form: 'line', kind: 'road', edge: 'w301:0', name: 'Test Flyover', structure: 'beam' }, { id: 'br1', form: 'line', kind: 'road', edge: 'w202:0', name: 'Coleman Bridge', structure: 'arch' }] },
  };
}
export const FIXTURE_RECT = { minX: -600, minZ: -600, maxX: 600, maxZ: 600 };
export const fixtureSource = (more: Record<string, G> = {}) => geoFromObject({ ...fixtureLayers(), ...more }, FIXTURE_RECT);
export const fixtureExtra = { features: [{ geo: 'bs1', kind: 'busStop', x: 11, z: -200, name: 'Opp Test', props: { ref: '01012', route_ref: '10;57' } }], dest: { w300: { destination: 'Somewhere' } } };
