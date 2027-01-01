/** Preview of the shared body's range: ?standalone=garage&show=humanvariants[&n=0..4] */
import * as THREE from 'three';
import type { Exhibit } from '../../preview/api';
import { buildHuman } from './runtime';
import type { HumanSpec } from './spec';

const VARIANTS: HumanSpec[] = [
  { id: 'v-light', label: 'ALPHA', number: 28, sponsor: 'QUAY', build: { girth: 0.9, muscle: 0.2 }, suit: { base: '#b52f78', panel: '#2c2f36', trim: '#cf9f3a', pattern: 'retro', jacket: '#d6cbb4' }, helmet: { shape: 'retro', pattern: 'pinstripes', panel: '#e0d5bd', visor: '#c9973c', spoiler: 'none', vents: 1 }, gloves: { panel: '#cf9f3a' } },
  { id: 'v-sport', label: 'BRAVO', number: 9, sponsor: 'QUAY', build: { muscle: 0.9, shoulders: 1.05, waist: 0.95, bust: 0.4 }, suit: { base: '#c8961c', panel: '#33363b', trim: '#d8d4c8', pattern: 'chevron', fabric: 'perforated', collar: 'roll', collarColor: '#3a3d42' }, helmet: { shape: 'low', pattern: 'chevron', visor: '#2a2c30', mirror: 0.2 } },
  { id: 'v-heavy', label: 'CHARLIE', number: 51, build: { girth: 1.15, shoulders: 1.1, belly: 0.5, muscle: 0.7 }, suit: { base: '#bfc3c6', panel: '#262c32', trim: '#7d868d', pattern: 'yoke', harness: 'twin' }, helmet: { shape: 'classic', pattern: 'centreStripe', visor: '#40506a', mirror: 0.7, spoiler: 'split' } },
  { id: 'v-sash', label: 'DELTA', number: 52, build: { girth: 0.95 }, suit: { base: '#262c32', panel: '#bfc3c6', trim: '#c2603a', pattern: 'sash', harness: 'cross', fabric: 'quilted', sleeves: 'split' }, helmet: { pattern: 'twoTone', matte: true } },
  { id: 'v-blocks', label: 'ECHO', number: 7, sponsor: 'QUAY', build: { girth: 1.05 }, suit: { base: '#2f4f8a', panel: '#d0c8b0', trim: '#c26a2a', pattern: 'blocks', fabric: 'leather', sleeves: 'panel' }, helmet: { visor: '#5a6fa0' } },
];

const exhibit: Exhibit = {
  id: 'humanvariants',
  async build(s) {
    const g = new THREE.Group(), one = s.args.get('n');
    const list = one === null ? VARIANTS : [VARIANTS[Number(one)] ?? VARIANTS[0]];
    for (let i = 0; i < list.length; i++) {
      const h = await buildHuman(list[i], {}, s.env);
      h.setLod(0);
      const off = (i - (list.length - 1) / 2) * 0.85; h.object.position.set(off * 0.82, 0, off * 0.57); // across the default camera
      h.object.rotation.y = -0.3;
      g.add(h.object);
    }
    return { object: g, radius: list.length > 1 ? 1.3 : 0.6, target: { x: 0, y: 0.8, z: 0 } };
  },
};
export default exhibit;
