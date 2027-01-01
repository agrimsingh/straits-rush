// Baseline per-kit defaults, used by the placeholder kits and available to real kits.
import type { Rng } from './geom';
import { jitterHex } from './geom';
import type { KitId, Params, SrcBuilding } from './types';

const GLASS = ['#4a5f6b', '#3f5560', '#566a70', '#475d58', '#5d6b78', '#6a665c', '#3c4854', '#667a80'];
const CONC = ['#aaa496', '#9c9a94', '#b8ae9a', '#8f8a80', '#b3b1aa', '#a39887', '#c0b9ab'];
const SHOP = ['#c9b48a', '#a9b8a4', '#c79a86', '#9fb2bf', '#cfc6ae', '#b9a3b0', '#d0b06c', '#8fa9a0', '#c4bba8', '#b98b70'];
const HDB = ['#b5654a', '#4f7f86', '#c29a45', '#6f8f5e', '#5d6f96', '#a8677a', '#c07a3e'];

export function baselineParams(kit: KitId, s: SrcBuilding, h: number, r: Rng): Partial<Params> {
  const label = s.name ?? '';
  switch (kit) {
    case 'glass': {
      const framed = r.chance(0.35), fins = !framed && r.chance(0.35);
      return {
        style: framed ? 'framed' : fins ? 'fins' : 'skin', floor: 4.1, gf: 8, bay: framed ? 3 : r.pick([1.5, 3]),
        mat: framed ? 'granite' : 'glass', pattern: framed ? 'grid' : fins ? 'fins' : r.pick(['mullion', 'ribbon', 'grid'] as const),
        win: framed ? [0.62, 0.68] : [0.94, 0.78], sill: framed ? 0.18 : 0.14, recess: framed ? 0.25 : 0.06,
        wall: framed ? r.pick(['#8c8680', '#a39c90', '#6f6c6a', '#9a8676']) : r.pick(['#6d7478', '#54595c', '#8a8f91']),
        trim: '#9a9c9c', frame: r.pick(['#5c6266', '#8d9294', '#3a3e41']), glass: r.pick(GLASS), roof: '#6e6e6c',
        fins: fins ? [0, 0.5] : [0, 0], wear: 0.15, roofline: h > 100 ? r.pick(['crown', 'crown', 'stepped', 'slanted', 'parapet'] as const) : 'parapet', roofH: 8,
        lit: r.range(0.3, 0.6), warm: r.range(0.1, 0.45), glowMode: h > 120 && r.chance(0.5) ? 'crown' : 'none', glow: r.pick(['#ffe2b8', '#cfe4ff', '#ffd08a']),
        interior: s.type === 'hotel' || /hotel/.test(s.use ?? '') ? 'hotel' : 'office', label,
      };
    }
    case 'concrete': {
      const park = s.type === 'parking' || /parking/.test(s.use ?? '');
      const hotel = s.type === 'hotel' || /hotel/.test(s.use ?? '');
      const wall = jitterHex(r.pick(CONC), r, 6);
      if (park) return { style: 'carpark', floor: 3, gf: 3.6, bay: 8, pattern: 'ribbon', win: [0.95, 0.45], sill: 0.35, wall, trim: wall, interior: 'carpark', lit: 0.8, base: 'plain', wear: 0.5 };
      const pat = hotel ? 'balcony' : r.pick(['ribbon', 'grid', 'punched', 'vertical', 'bands'] as const);
      return {
        style: hotel ? 'hotel' : pat, floor: hotel ? 3.2 : 3.8, gf: 5, bay: hotel ? 4 : pat === 'vertical' ? 2.4 : r.pick([3, 4, 6]),
        pattern: pat, win: pat === 'ribbon' ? [0.96, 0.45] : pat === 'vertical' ? [0.55, 0.92] : pat === 'balcony' ? [0.85, 0.75] : [0.65, 0.52],
        sill: pat === 'vertical' ? 0.04 : pat === 'balcony' ? 0.1 : 0.25, split: pat === 'ribbon' ? [3, 1] : [2, 1], recess: pat === 'balcony' ? 1.2 : 0.35,
        ledge: pat === 'ribbon' || pat === 'bands' ? 0.5 : 0, fins: pat === 'vertical' ? [0, 0.4] : [0, 0],
        wall, trim: jitterHex(wall, r, 14), frame: '#4b4b49', glass: '#46514f', wear: r.range(0.35, 0.65),
        arcade: h > 20 && s.area > 800 && r.chance(0.5) ? 3 : 0, interior: hotel ? 'hotel' : /school|hospital|university/.test(s.type + s.use) ? 'civic' : 'office',
        base: /school|hospital|university|fire|police/.test(s.type + s.use) || s.landuse === 'industrial' ? 'plain' : 'auto',
        lit: hotel ? 0.45 : 0.3, warm: hotel ? 0.85 : 0.35, label,
      };
    }
    case 'colonial':
      return {
        style: 'civic', mat: 'plaster', floor: 4.6, gf: 4.8, bay: 3.6, pattern: r.chance(0.5) ? 'arched' : 'shutter', win: [0.45, 0.6], sill: 0.2, split: [2, 3], recess: 0.3,
        wall: r.pick(['#cfc9b8', '#cdbf9f', '#c9c6bd', '#c8b48e']), trim: '#d6d2c6', frame: r.pick(['#3f5a4c', '#5b4636', '#6d7a80']), glass: '#3e4746',
        roof: r.pick(['#8e4f3a', '#7d4a3a', '#6a5a52']), roofMat: 'clay', roofline: 'hip', roofH: 4, wear: 0.3,
        interior: 'civic', lit: 0.35, warm: 0.9, glowMode: r.chance(0.4) ? 'wash' : 'none', glow: '#ffcf90', base: 'plain', label,
      };
    case 'shophouse': {
      const river = s.district === 'river', big = s.area > 600;
      return {
        style: big ? 'godown' : 'late', mat: 'plaster', floor: 3.8, gf: 3.9, bay: big ? 5 : 5, group: big ? 1 : 3,
        pattern: big ? 'arched' : r.chance(0.3) ? 'arched' : 'shutter', win: big ? [0.5, 0.62] : [0.72, 0.62], sill: 0.18, split: [2, 2], recess: 0.15,
        wall: jitterHex(r.pick(SHOP), r, 8), trim: '#d4cfc2', frame: r.pick(['#3d5c4e', '#6a3d2e', '#3f556e', '#7a6440', '#c8c2b2', '#4a3a30']), glass: '#3a3f3e',
        roof: jitterHex('#94553c', r, 12), roofMat: 'clay', roofline: 'gable', roofH: 2.4, arcade: big ? 0 : 2.2, base: 'shops', wear: 0.4,
        interior: 'home', lit: river ? 0.5 : 0.25, warm: 0.9, glowMode: 'none', glow: '#ffc080', top: 'none',
      };
    }
    case 'condo': {
      const lux = h > 120 || s.district === 'marina-bay' || s.district === 'cbd';
      return {
        style: lux ? 'modern' : 'classic', floor: 3.3, gf: 6, bay: lux ? 4.5 : 4, mat: lux ? 'metal' : 'plaster', pattern: 'balcony', win: [0.88, 0.8], sill: 0.08, split: [3, 1], recess: 1.4, group: 1,
        wall: lux ? r.pick(['#8e9294', '#b4b2ac', '#5f6366']) : r.pick(['#c2b9a8', '#b8b4ac', '#c4ad94']), trim: lux ? '#c4c6c4' : '#d0cbbf', frame: '#3e4245', glass: lux ? r.pick(GLASS) : '#4a5556',
        wear: lux ? 0.15 : 0.4, interior: 'home', lit: r.range(0.25, 0.45), warm: 0.8, base: 'lobby',
        roofline: lux ? 'crown' : 'parapet', roofH: lux ? 5 : 0, glowMode: lux ? 'crown' : 'none', top: 'auto', label,
      };
    }
    case 'hdb':
      return {
        style: h < 18 ? 'walkup' : 'slab', mat: 'plaster', floor: 2.8, gf: 3.6, bay: 3.6, pattern: 'punched', win: [0.6, 0.48], sill: 0.32, split: [4, 1], recess: 0.2,
        wall: '#c9c5ba', trim: '#b9b5ab', accent: r.pick(HDB), frame: '#7c7f80', glass: '#434b4c', wear: 0.4, fins: [0, 0], ledge: 0.4,
        interior: 'home', lit: 0.4, warm: 0.5, base: h > 18 ? 'void' : 'plain', top: 'tanks', label: s.num ?? '', roofline: 'parapet',
      };
    case 'mall':
      return {
        style: 'modern', mat: r.pick(['metal', 'stone', 'granite'] as const), floor: 5, gf: 6, bay: 6, pattern: r.pick(['blank', 'grid', 'fins', 'ribbon'] as const),
        win: [0.7, 0.55], sill: 0.2, split: [3, 1], wall: r.pick(['#a59f95', '#8d8f8e', '#b3ada2', '#6e7174']), trim: '#bfc0bd', frame: '#55595c', glass: '#4f626a',
        accent: r.pick(['#7a5c48', '#4e6a74', '#8a7a5a']), wear: 0.2, interior: 'shop', lit: 0.7, warm: 0.6, arcade: 2.5, base: 'shops', top: 'garden', label,
      };
    case 'utility':
      return { style: s.construction ? 'site' : s.type === 'roof' || s.typology === 'canopy' ? 'canopy' : 'kiosk', mat: 'metal', wall: '#8e9294', trim: '#b0b2b0', roof: '#9a9c9a', base: 'blank', top: 'none', roofline: 'flat', wear: 0.3 };
  }
}
