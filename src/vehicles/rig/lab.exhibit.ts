/**
 * Motion lab: ?standalone=garage&show=riglab&racer=<id>[&kart=][&play=<clip>][&seq=1][&lod=][&nokart=1]
 * Clips: idle, countdown, launch, left, right, drift, boost, air, land, glide, water, rail,
 * any emote name, or <emote>:<gesture>. `seq=1` plays a 15 s reel.
 * Exposes window.riglab = { play(clip, t), cam([az, el, dist, x, y, z, fov]) }.
 */
import * as THREE from 'three';
import { racerInfo } from '../core/catalog';
import { neutralInput } from '../core/drive';
import type { Lod, RacerEmote } from '../core/types';
import { createVehicle, type Vehicle } from '../core/vehicle';
import type { Exhibit } from '../preview/api';
import { createAnimator, EMOTES, type RigStyle } from './index';

const BASE = neutralInput();
const REEL: [number, string][] = [[0, 'select'], [2.2, 'countdown'], [3.0, 'launch'], [3.7, 'drift'], [4.9, 'driftR'], [5.9, 'boost'], [6.9, 'throw'], [7.7, 'throwBack'], [8.6, 'air'], [10.1, 'hit'], [11.4, 'cheer'], [13.0, 'win']];

function drive(v: Vehicle, clip: string, t: number, prev: number) {
  const d = v.drive, i = d.input;
  const at = (x: number) => prev < x && t >= x;
  Object.assign(i, BASE);
  i.speed = 22; i.throttle = 1;
  const [name] = clip.split(':');
  switch (name) {
    case 'idle': case 'select': i.speed = 0; i.throttle = 0; break;
    case 'countdown': i.speed = 0; i.waiting = true; break;
    case 'launch': i.waiting = t < 0.3; i.speed = t < 0.3 ? 0 : Math.min(24, (t - 0.3) * 22); break;
    case 'left': i.steer = 0.9; i.yawRate = 0.8; break;
    case 'right': i.steer = -0.9; i.yawRate = -0.8; break;
    case 'drift': case 'driftR': {
      const k = name === 'drift' ? 1 : -1;
      i.drifting = true; i.driftDir = k; i.driftLevel = 3; i.steer = 0.6 * k; i.yawRate = 0.9 * k; break;
    }
    case 'boost': i.boosting = t > 0.2; i.speed = t > 0.2 ? 32 : 22; if (at(0.2)) { d.kick(); d.trigger('boost'); } break;
    case 'air': i.airborne = t > 0.15 && t < 1.15; i.mode = i.airborne ? 'air' : 'ground'; if (at(0.3)) d.trigger('trick'); if (at(1.15)) d.land(14); break;
    case 'float': i.airborne = true; i.mode = 'air'; break;
    case 'land': i.airborne = t < 0.6; i.mode = i.airborne ? 'air' : 'ground'; if (at(0.6)) d.land(14); break;
    case 'glide': i.airborne = true; i.mode = 'glide'; i.steer = Math.sin(t * 1.5 + 0.8) * 0.6; break;
    case 'water': i.mode = 'water'; break;
    case 'rail': i.mode = 'rail'; break;
  }
  if ((EMOTES as string[]).includes(name) && name !== 'boost' && at(0.1)) {
    if (name === 'hit') { d.trigger('none'); d.trigger('hit', 1.4); } else { d.trigger('none'); d.trigger(name as RacerEmote, name === 'select' || name === 'cheer' ? 6 : undefined); }
  }
  if (name === 'win' || name === 'lose') i.speed = 10;
}

const exhibit: Exhibit = {
  id: 'riglab',
  async build(s) {
    const a = s.args, holder = new THREE.Group();
    const opts = { racerId: a.get('racer') ?? undefined, kartId: a.get('kart') ?? undefined, minLod: Number(a.get('lod') ?? 0) as Lod, seed: 2 };
    const v = await createVehicle(s.env, opts);
    v.setLod(opts.minLod);
    holder.add(v.root);
    if (a.get('nokart') === '1') v.kart.object.traverse((o) => { if ((o as THREE.Mesh).isMesh && !v.racer!.object.getObjectById(o.id)) o.visible = false; });
    const baseStyle = v.racer?.style;
    const install = (clip: string) => {
      const [e, g] = clip.split(':');
      const style: RigStyle = { ...baseStyle, gestures: { ...baseStyle?.gestures, ...(g ? { [e]: g } : {}) } };
      v.racer!.style = style;
      (v as any).anim = createAnimator(v.racer!, racerInfo(v.racerId) ?? racerInfo('mika')!);
      v.racer!.style = baseStyle;
      v.drive.trigger('none');
      drive(v, clip, 0, 0);
      for (let k = 0; k < 40; k++) { drive(v, clip, 0, 0); v.step(0.05); }
      v.drive.trigger('none');
    };
    const cam = (c: number[]) => {
      const [az, el, dist, x = 0, y = 0.75, z = 0, fov = 30] = c;
      const A = THREE.MathUtils.degToRad(az), E = THREE.MathUtils.degToRad(el);
      s.camera.position.set(x + Math.sin(A) * Math.cos(E) * dist, y + Math.sin(E) * dist, z - Math.cos(A) * Math.cos(E) * dist);
      s.camera.fov = fov; s.camera.updateProjectionMatrix(); s.camera.lookAt(x, y, z); s.camera.updateMatrixWorld();
    };
    let camNow = (a.get('cam') ?? '30,10,3.0,0,0.78,0').split(',').map(Number);
    let clock = 0, cur = -1, live = true;
    const stepReel = (dt: number) => {
      const p = clock; clock += dt;
      let k = 0; while (k + 1 < REEL.length && clock >= REEL[k + 1][0]) k++;
      const [t0, clip] = REEL[k];
      const prev = k !== cur ? -1 : p - t0; cur = k;
      // Ease speed between clips.
      const sp = v.drive.input.speed;
      drive(v, clip, clock - t0, prev);
      if (clip !== 'launch' && clip !== 'boost' && clip !== 'countdown' && clip !== 'select') v.drive.input.speed = sp + (v.drive.input.speed - sp) * 0.15;
      v.step(dt);
      cam([40 + 75 * Math.sin(Math.max(0, clock - 1) * 0.3) - 15, 13, 3.0, 0, 0.86, 0.02]);
    };
    const seq = a.get('seq') === '1', clip = a.get('play') ?? 'idle';
    (window as any).riglab = {
      vehicle: v,
      play(c: string, t: number) { live = false; install(c); let p = -1; for (let k = 0, n = Math.round(t * 60); k <= n; k++) { drive(v, c, k / 60, p); v.step(1 / 60); p = k / 60; } cam(camNow); s.renderer.render(s.scene, s.camera); },
      cam(c: number[]) { camNow = c; cam(c); s.renderer.render(s.scene, s.camera); },
    };
    install(seq ? 'select' : clip);
    return {
      object: holder, radius: 1,
      update(dt) {
        if (!live) return;
        if (seq) { stepReel(dt); return; }
        const p = clock === 0 ? -1 : clock; clock += dt;
        drive(v, clip, clock, p); v.step(dt); cam(camNow);
      },
    };
  },
};
export default exhibit;
