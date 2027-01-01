import * as THREE from 'three';
import type { SimEventMap, SimEventType } from '../../../sim/events';
import type { MoveMode, SurfaceType } from '../../../sim/types';
import type { Vehicle } from '../../../vehicles/core/vehicle';
import type { Exhibit } from '../../../vehicles/preview/api';
import { makeEvent } from '../../../vehicles/preview/scenarios';
import { fxService } from '../core/types';
import { makeFbm } from '../lib';

/**
 * ?standalone=garage&show=surfacefx&view=chase
 * `&beat=<case>` loops one case, `&reel=short` is a 10 s cut, `&wet=0..1` forces wetness.
 */
const BEATS: [string, number][] = [
  ['drift', 3.6], ['brake', 2.6], ['spin', 2.6], ['grass', 3], ['sand', 3], ['dirt', 3], ['land', 2.6], ['wet', 3],
  ['water', 4], ['splash', 2.6], ['rail', 3], ['wallride', 3], ['scrape', 3], ['impact', 2.2], ['bump', 2.2],
  ['glide', 3.5], ['downwash', 3], ['downwashwater', 3],
];
const SHORT: [string, number, number?][] = [['drift', 2, 0.6], ['sand', 1.3, 0.8], ['grass', 1.2, 0.8], ['water', 1.8, 1], ['splash', 1.3, 0.35], ['rail', 1.4, 1.2], ['impact', 1, 0.5]];
const GROUND: Record<string, [SurfaceType, string, number]> = {
  grass: ['grass', '#48602e', 0.07], sand: ['sand', '#a8916c', 0.04], dirt: ['dirt', '#5e4836', 0.06],
  water: ['water', '#1f4a50', 0.04], wet: ['asphalt', '#30333a', 0.03],
};
const Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), qz = new THREE.Quaternion();

const exhibit: Exhibit = {
  id: 'surfacefx', vehicles: 2, scenario: 'drive', fx: true,
  build(s) {
    const [v, rival] = s.vehicles, host = s.fx!, k = v.state.kart!, d = v.drive, i = d.input, kart = v.id;
    const only = s.args.get('beat'), wet = s.args.get('wet');
    const beats: [string, number, number?][] = s.args.get('reel') === 'short' ? SHORT : only ? BEATS.filter((b) => b[0] === only) : BEATS;
    if (!beats.length) throw new Error(`unknown beat ${only}; try ${BEATS.map((b) => b[0]).join(', ')}`);
    const total = beats.reduce((a, b) => a + b[1], 0);

    const object = new THREE.Group();
    // One textured patch per surface, kept under the kart.
    const fbm = makeFbm(5, 4, 16), fine = makeFbm(6, 2, 64), patches: Record<string, THREE.Mesh> = {};
    const stock = s.scene.children.find((o) => (o as THREE.Mesh).isMesh && (o as THREE.Mesh).receiveShadow);
    const plane = new THREE.PlaneGeometry(3000, 3000).rotateX(-Math.PI / 2);
    for (const [key, [surf, col, amp]] of Object.entries(GROUND)) {
      const N = 256, data = new Uint8Array(N * N * 4), c = new THREE.Color(col).convertLinearToSRGB();
      for (let n = 0; n < N * N; n++) {
        const u = (n % N) / N, w = Math.floor(n / N) / N, j = (fbm(u, w) - 0.5) * amp * 4 + (fine(u, w) - 0.5) * amp * 4;
        data.set([c.r, c.g, c.b].map((x) => Math.max(0, Math.min(255, (x + j) * 255))).concat(255), n * 4);
      }
      const map = new THREE.DataTexture(data, N, N); map.colorSpace = THREE.SRGBColorSpace; map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.repeat.set(300, 300); map.magFilter = THREE.LinearFilter; map.minFilter = THREE.LinearMipmapLinearFilter; map.generateMipmaps = true; map.anisotropy = 8; map.needsUpdate = true;
      const glossy = surf === 'water' || key === 'wet';
      const m = new THREE.Mesh(plane, new THREE.MeshStandardMaterial({ map, roughness: key === 'wet' ? 0.35 : glossy ? 0.25 : 0.95, envMapIntensity: s.env.env.night > 0.5 ? 0.2 : 0.5 }));
      m.receiveShadow = true; m.visible = false; object.add(patches[key] = m);
    }
    const prop = (g: THREE.BufferGeometry, color: number, metal = 0) => { const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 0.6 - metal * 0.3, metalness: metal })); m.castShadow = m.receiveShadow = true; object.add(m); return m; };
    const rail = prop(new THREE.BoxGeometry(0.12, 0.12, 200), 0xaaaaaa, 0.8);
    const wall = prop(new THREE.BoxGeometry(0.4, 8, 200), 0x8d8a84);
    const drone = prop(new THREE.CapsuleGeometry(0.35, 0.8, 4, 12).rotateX(Math.PI / 2), 0xf26b1d);

    const pos = v.basePos.clone(), rpos = new THREE.Vector3();
    const h = { ext: {} as Record<string, number>, wallTime: 0, groundDist: 0, hopHeight: 0, mode: 'ground' };
    k.ext.handling = h;
    let speed = 24, prevKey = '', prevT = -1, now = 0, heading = 0, washAt = 0;
    const emit = <T extends SimEventType>(type: T, e: SimEventMap[T]) => host.emit(makeEvent(type, e, now));
    const lane = (o: Vehicle, at: THREE.Vector3, sp: number) => {
      const c = o.state.kart!;
      o.basePos.copy(at); o.baseQuat.identity();
      Object.assign(o.drive.input, { speed: sp, mode: 'ground' });
      Object.assign(c, { speed: sp, heading: 0, pos: { x: at.x, y: at.y, z: at.z }, vel: { x: 0, y: 0, z: -sp } });
    };

    return {
      object,
      update(dt, t) {
        now = t;
        for (const o of s.vehicles) o.state.time = Math.max(0, o.state.time - dt);
        let L = t % total, bi = 0;
        while (bi < beats.length - 1 && L >= beats[bi][1]) L -= beats[bi++][1];
        const [name, dur, skip = 0] = beats[bi], key = `${Math.floor(t / total)}${name}`;
        L += skip;
        if (key !== prevKey) { prevKey = key; prevT = skip - 1e-3; heading = 0; pos.x = 0; pos.z -= 30; if (speed < 15) speed = 24; }
        const was = prevT, hit = (at: number) => was < at && L >= at;
        prevT = L;
        Object.assign(i, { drifting: false, airborne: false, driftLevel: 0, driftDir: 0, slip: 0, steer: 0, throttle: 1, brake: 0, hit: false });
        for (const e in h.ext) delete h.ext[e];
        h.wallTime = 0; h.mode = 'ground';
        const g = name === 'splash' || name === 'downwashwater' ? 'water' : name;
        let mode: MoveMode = 'ground', target = 24, y = 0, yaw = 0, roll = 0, x = 0;
        const surf: SurfaceType = GROUND[g]?.[0] ?? 'asphalt';
        k.surface = surf; k.offroad = surf === 'grass' ? 0.9 : surf === 'dirt' ? 0.5 : surf === 'sand' ? 1 : 0;
        host.world.env.wetness = wet !== null ? Number(wet) : name === 'wet' ? 1 : 0;
        rail.visible = wall.visible = drone.visible = false;
        rival.root.visible = name === 'bump';
        const drift = (a: number, b: number, amt = 0.8) => { if (L > a && L < b) { i.drifting = true; i.driftDir = 1; i.slip = 0.4; i.steer = 0.6; yaw = amt; } };

        switch (name) {
          case 'drift':
            if (L < 0.3 || L > 2.6) yaw = -0.5; drift(0.3, 2.6, 0.7); break;
          case 'brake':
            if (L < 0.5) speed = 28; else if (L < 1.8) { i.brake = 1; i.throttle = 0; target = 6; } break;
          case 'spin':
            if (hit(0.5)) { d.react('spinout', 1.4); emit('hit', { kart, kind: 'spinout', source: 'takraw_ball' }); }
            if (L > 0.5 && L < 1.9) { h.mode = 'knocked'; i.hit = true; target = 5; } break;
          case 'grass': case 'dirt': case 'sand':
            target = name === 'sand' ? 11 : name === 'grass' ? 15 : 20; i.steer = Math.sin(L * 2) * 0.6; yaw = Math.sin(L * 2) * 0.4; break;
          case 'land':
            if (L > 0.3 && L < 1.4) { mode = 'air'; i.airborne = true; y = Math.sin(((L - 0.3) / 1.1) * Math.PI) * 2.2; }
            if (hit(1.4)) { d.land(14); emit('land', { kart, impact: 14, surface: 'asphalt', airTime: 1.1 }); } break;
          case 'wet': target = 28; yaw = Math.sin(L * 1.5) * 0.3; break;
          case 'glide': mode = 'glide'; i.airborne = true; y = 5; i.steer = Math.sin(L * 1.8); yaw = i.steer * 0.45; h.ext.bodyRoll = i.steer * 0.4; roll = h.ext.bodyRoll * 0.5; break;
          case 'water': {
            mode = 'water'; target = 26;
            const turn = THREE.MathUtils.smoothstep(L, 0.8, 1.6) * (1 - THREE.MathUtils.smoothstep(L, 3.2, 3.8)), slip = turn * 0.45;
            drift(1, 3.4, 0.6); i.slip = slip; i.steer = turn * 0.7;
            Object.assign(h.ext, { waterContact: 1, waterBlend: 1, waterSlip: slip, waterSlipSpeed: -Math.sin(slip) * speed, waterWake: Math.min(1, (speed / 28) * 0.8 + Math.sin(slip) * speed / 20), waterRoll: Math.sin(t * 3) * 0.03 });
            i.bank = h.ext.waterRoll; break;
          }
          case 'splash':
            target = 22;
            if (L < 0.7) { mode = 'air'; i.airborne = true; k.surface = 'asphalt'; y = 3 * (1 - (L / 0.7) ** 2); }
            else mode = 'water';
            if (hit(0.7)) { d.land(10); emit('land', { kart, impact: 14, surface: 'water', airTime: 0.8 }); emit('splash', { kart, impact: 1 }); } break;
          case 'rail':
            mode = 'rail'; target = 28; y = 0.8; rail.visible = true; rail.position.set(0, 0.74, Math.round(pos.z / 20) * 20);
            if (hit(0.2)) emit('railStart', { kart, rail: 'r' });
            h.ext.moveCharge = Math.min(1, L / 4); h.ext.moveLevel = Math.floor(Math.max(0, L - 0.2) / 1) % 4; break;
          case 'wallride':
            mode = 'wall'; target = 27; y = 2 + Math.sin((L / dur) * Math.PI); roll = 1.25; x = -0.5;
            wall.visible = true; wall.position.set(-0.75, 4, Math.round(pos.z / 20) * 20);
            if (hit(0.2)) emit('wallRideStart', { kart, zone: 'w' });
            h.ext.wallSide = 1; h.ext.moveCharge = L / 3; h.ext.moveLevel = Math.min(3, Math.floor(L)); break;
          case 'scrape': case 'impact':
            wall.visible = true; wall.scale.y = 0.15; wall.position.set(-1.1, 0.6, Math.round(pos.z / 20) * 20);
            if (name === 'scrape') { x = L < 0.5 ? (0.5 - L) * 4 : 0; if (L >= 0.5) { h.wallTime = 0.15; i.steer = 0.3; } if (hit(0.5)) emit('wallHit', { kart, impact: 6, normal: { x: 1, y: 0, z: 0 } }); }
            else {
              x = L < 0.6 ? (0.6 - L) * 9 : Math.min(2.5, (L - 0.6) * 5); yaw = 0;
              if (hit(0.6)) { d.jolt(-2); speed *= 0.6; emit('wallHit', { kart, impact: 14, normal: { x: 1, y: 0, z: 0 } }); }
            }
            break;
          case 'bump': {
            const gap = L < 0.6 ? 1.6 + (0.6 - L) * 3 : 1.6 + Math.min(1.6, (L - 0.6) * 5);
            x = -gap; rpos.set(0, 0, pos.z - 0.3);
            lane(rival, rpos, speed);
            if (hit(0.6)) { d.jolt(1.5); rival.drive.jolt(-1.5); emit('bump', { kart, other: rival.id, impact: 10 }); emit('bump', { kart: rival.id, other: kart, impact: 10 }); }
            break;
          }
          case 'downwash': case 'downwashwater':
            speed = target = 0; if (name === 'downwashwater') mode = 'water';
            drone.visible = true; drone.position.set(0, 3.6, pos.z);
            if (t >= washAt) { washAt = t + 0.15; fxService.burst('downwash', drone.position, { kart, scale: 1.2 }); } break;
        }
        if (name !== 'scrape' && name !== 'impact') wall.scale.y = 1;
        if (name !== 'water') i.bank = 0;
        speed += (target - speed) * (1 - Math.exp(-(i.brake || i.hit ? 1.6 : 4) * dt));
        heading += yaw * dt;
        const straight = ['rail', 'wallride', 'scrape', 'impact', 'bump'].includes(name);
        k.vel = { x: -Math.sin(heading) * speed, y: mode === 'glide' ? -2.5 : 0, z: -Math.cos(heading) * speed };
        pos.x = straight ? x : pos.x + k.vel.x * dt; pos.z += k.vel.z * dt; pos.y = y;
        v.basePos.copy(pos); v.baseQuat.setFromAxisAngle(Y, heading);
        if (roll) v.baseQuat.multiply(qz.setFromAxisAngle(Z, mode === 'wall' ? -roll : roll));
        if (stock) stock.visible = !patches[g];
        for (const [n, m] of Object.entries(patches)) { m.visible = n === g; if (m.visible) m.position.set(Math.round(pos.x / 10) * 10, 0, Math.round(pos.z / 10) * 10); }
        Object.assign(i, { speed, yawRate: yaw, mode });
        Object.assign(k, { heading, speed, yawRate: yaw, mode, airborne: i.airborne, groundY: 0, pos: { x: pos.x, y: pos.y, z: pos.z } });
        Object.assign(k.drift, { active: i.drifting, dir: i.driftDir, level: i.driftLevel, angle: i.slip });
        k.prevInput.brake = i.brake; k.prevInput.throttle = i.throttle;
        v.step(dt); rival.step(dt);
      },
    };
  },
};
export default exhibit;
