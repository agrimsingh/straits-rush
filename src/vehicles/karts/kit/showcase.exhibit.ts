/** ?standalone=garage&show=kit — every wheel style, seat and a row of kit materials. */
import * as THREE from 'three';
import { KARTS } from '../../core/catalog';
import { neutralState } from '../../core/drive';
import type { Exhibit } from '../../preview/api';
import { assembleKart, type KartSpec } from './assemble';
import { blob } from './geo';
import type { SeatStyle } from './parts';
import type { Role } from './roles';
import type { WheelStyleName } from './wheels';

const STYLES: WheelStyleName[] = ['classic', 'five', 'twin', 'multi', 'mesh', 'disc', 'steel', 'offroad'];
const SEATS: SeatStyle['back'][] = ['notched', 'tunnel', 'low', 'full'];
const MATS: Role[] = ['primary', 'secondarySatin', 'primaryWorn', 'chrome', 'aluminium', 'brass', 'carbon', 'wood', 'planks', 'fabric', 'mesh', 'leather', 'pleated', 'hazard', 'rope', 'perforated', 'secondaryShift', 'primaryIndustrial', 'galvanised', 'heatTint', 'glass'];

const exhibit: Exhibit = {
  id: 'kit',
  async build({ env }) {
    const object = new THREE.Group();
    await Promise.all(STYLES.map(async (w, i) => {
      const spec: KartSpec = {
        id: `kit-${w}`, wheels: w, seat: { back: SEATS[i % 4] }, glider: false, liftPoints: false, exhausts: false,
        body: (b) => { for (let k = 0; k < 5; k++) b.add(MATS[(i * 5 + k) % MATS.length], blob(0.09, 0.09, 0.16, 2.4).scaleUv(1.5).move((k - 2) * 0.17, 0.32, -0.85)); },
      };
      const info = KARTS[i % KARTS.length];
      const k = await assembleKart(spec, env, { livery: info.defaultPaint, number: i * 11 + 3, minLod: 0, seed: i, kart: info, racer: null });
      k.update!(0, { ...neutralState(i), night: env.env.night });
      k.object.position.set(((i % 4) - 1.5) * 2, 0, Math.floor(i / 4) * 2.8 - 1.4);
      object.add(k.object);
    }));
    return { object, radius: 2.6, target: { x: 0, y: 0.3, z: 0 } };
  },
};
export default exhibit;
