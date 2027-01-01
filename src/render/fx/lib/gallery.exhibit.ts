import * as THREE from 'three';
import type { Exhibit } from '../../../vehicles/preview/api';
import { useFx, Shape, RibbonStyle, Emitter } from './index';

// ?standalone=garage&show=fxlib : sampler of the shared shapes.
const exhibit: Exhibit = {
  id: 'fxlib', fx: true,
  build(s) {
    const fx = useFx(s.fx!.world);
    const em = new Emitter(), sm = new Emitter();
    const trail = fx.trail({ color: '#FF3D7F', width: 0.25, life: 0.6 });
    const skid = fx.trail({ lit: true, style: RibbonStyle.Skid, width: 0.25, life: 3, alpha: 0.8 });
    const p = new THREE.Vector3(), line = new Float32Array(16 * 3);
    for (let i = 0; i < 16; i++) { const t = i / 15; line.set([(t - 0.5) * 1.4 + fx.jit(0.02), 0.4 + Math.sin(t * 3.14) * 0.3 + fx.jit(0.03), -1.2], i * 3); }
    let acc = 0;
    return {
      object: new THREE.Group(), radius: 2.2, target: { x: 0, y: 0.8, z: 0 },
      update(dt, t) {
        for (let n = em.rate(80, dt); n--;) fx.spawn({ shape: Shape.Spark, x: -1.8, y: 0.1, z: 0, vx: fx.jit(2.5), vy: fx.range(2, 5), vz: fx.jit(1.5), floor: 0, life: 0.8, color: '#FFC233' });
        for (let n = sm.rate(8, dt); n--;) fx.spawn({ shape: Shape.Smoke, x: 1.8, y: 0.3, z: 0.3, vy: 1, color: 0xcccccc, alpha: 0.5, size: 0.7, floor: 0 });
        acc += dt;
        if (acc > 0.7) { acc = 0; p.set(0, 1.8, 0); fx.burst(p, { shape: Shape.Fire, count: 8, speed: 2, color: '#ff7a20', life: 0.5 }); fx.spawn({ shape: Shape.Ring, x: 0, y: 1.8, z: 0, color: '#19E3C1' }); }
        fx.draw({ shape: Shape.Jet, x: -1.5, y: 1.6, z: 0, ax: -1.6, ay: 0, az: 0, size: 0.5, color: '#ff8a3a' });
        fx.draw({ shape: Shape.Arc, x: 1.2, y: 1.8, z: 0, ax: 1.4, ay: 0, az: 0, size: 0.6, color: '#19E3C1' });
        fx.draw({ shape: Shape.Glow, x: -1.8, y: 0.02, z: 0, ny: 1, size: 2, color: '#FFC233', intensity: 1 });
        fx.draw({ shape: Shape.Flash, x: -1.8, y: 0.12, z: 0, size: 0.8, color: '#FFC233' });
        trail.move(p.set(Math.cos(t * 6) * 0.8, 0.9 + Math.sin(t * 3) * 0.3, Math.sin(t * 6) * 0.8));
        skid.move(p.set(Math.cos(t * 2) * 2.6, 0.01, Math.sin(t * 2) * 2.6));
        fx.stroke(line, 16, { style: RibbonStyle.Line, color: '#19E3C1', width: 0.12 });
      },
    };
  },
};
export default exhibit;
