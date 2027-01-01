import * as THREE from 'three';
import { tuning } from '../../../sim/kart/tuning';
import type { KartMode, KartState } from '../../../sim/kart/types';
import { FRAME_Y, LIVERIES, PIVOTS, YOKE_TILT, buildCarrier, buildKartModel, buildGlider, GLIDER_AT, buildWheels, variantIndex, type KartModel } from './model';
import { RIG, Shared, clamp, damp, ext, movePose, kartQuat, kitMaterial, orient, smooth, withEnvFallback } from './shared';

export interface KartView {
  root: THREE.Group;
  update(k: KartState, dt: number): void;
  setVisible(v: boolean): void;
  dispose(): void;
}

const UP = { x: 0, y: 1, z: 0 };
const CENTRE = 0.6;
const CARRIER_Y = FRAME_Y + 0.45 + 0.36;
const LEAVE_TIME = 1.1;

function shadowTexture(): THREE.DataTexture {
  const n = 64;
  const d = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n) * 2 - 1, y = ((j + 0.5) / n) * 2 - 1;
    const r = Math.pow(Math.pow(Math.abs(x), 3) + Math.pow(Math.abs(y), 3), 1 / 3);
    const a = 1 - smooth(0.35, 1, r);
    d.fill(Math.round(a * 255), (j * n + i) * 4, (j * n + i) * 4 + 4);
  }
  const t = new THREE.DataTexture(d, n, n);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

const common = new Shared(
  () => ({ mat: kitMaterial(), wheels: buildWheels(), shadowGeo: new THREE.PlaneGeometry(2.1, 2.7).rotateX(-Math.PI / 2), shadowTex: shadowTexture(), carrier: null as ReturnType<typeof buildCarrier> | null, glider: null as (ReturnType<typeof buildGlider> & { mat: THREE.MeshStandardMaterial }) | null }),
  (c) => {
    c.mat.dispose(); c.wheels.front.dispose(); c.wheels.rear.dispose(); c.shadowGeo.dispose(); c.shadowTex.dispose(); if (c.glider) for (const g of Object.values(c.glider)) g.dispose();
    if (c.carrier) Object.values(c.carrier).forEach((g) => g.dispose());
  },
);
const models = LIVERIES.map((_, i) => new Shared<KartModel>(() => buildKartModel(i), (m) => Object.values(m).forEach((g) => g.dispose())));

class Spring {
  x = 0;
  v = 0;
  step(target: number, k: number, c: number, dt: number) {
    // Substep so long frames stay stable.
    const n = Math.ceil(dt / 0.008);
    const h = dt / Math.max(1, n);
    for (let i = 0; i < n; i++) {
      this.v += ((target - this.x) * k - this.v * c) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
}

export function createKartView(variant: number): KartView {
  const vi = variantIndex(variant || 0);
  const res = common.get();
  const model = models[vi].get();
  const mesh = (g: THREE.BufferGeometry, parent: THREE.Object3D, at?: readonly number[]) => {
    const m = withEnvFallback(new THREE.Mesh(g, res.mat));
    m.castShadow = true;
    m.rotation.order = 'YXZ';
    if (at) m.position.set(at[0], at[1], at[2]);
    parent.add(m);
    return m;
  };
  const group = (parent: THREE.Object3D, x = 0, y = 0, z = 0) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.order = 'YXZ';
    parent.add(g);
    return g;
  };
  const rel = (a: number[], b: number[]) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

  const root = new THREE.Group();
  root.name = 'kart';
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: res.shadowTex, transparent: true, depthWrite: false, opacity: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const shadow = new THREE.Mesh(res.shadowGeo, shadowMat);
  shadow.renderOrder = 1;
  root.add(shadow);

  const facing = group(root);
  const rig = group(facing);
  const spin = group(rig, 0, CENTRE, 0);
  const hull = group(spin, 0, -CENTRE, 0);
  const body = mesh(model.chassis, hull, PIVOTS.chassis);
  const torso = mesh(model.torso, body, rel(PIVOTS.hips, PIVOTS.chassis));
  const head = mesh(model.head, torso, rel(PIVOTS.neck, PIVOTS.hips));
  const col = group(body, ...(rel(PIVOTS.yoke, PIVOTS.chassis) as [number, number, number]));
  col.rotation.x = -YOKE_TILT;
  const yoke = mesh(model.yoke, col);
  yoke.castShadow = false;

  const wheels = [RIG.frontWheel, RIG.frontWheel, RIG.rearWheel, RIG.rearWheel].map((w, i) => {
    const m = mesh(i < 2 ? res.wheels.front : res.wheels.rear, hull, [(i % 2 ? 1 : -1) * w.x, w.y, w.z]);
    return { m, w, a: 0 };
  });

  let carrier: { all: THREE.Group; tug: THREE.Group; rotors: THREE.Mesh; frame: THREE.Mesh } | null = null;
  const ensureCarrier = () => {
    if (carrier) return carrier;
    res.carrier ??= buildCarrier();
    const all = group(root);
    const tug = group(all, 0, CARRIER_Y, 0);
    mesh(res.carrier.body, tug);
    tug.scale.setScalar(1.35);
    const rotors = mesh(res.carrier.rotors, tug);
    rotors.castShadow = false;
    const frame = mesh(res.carrier.frame, all);
    carrier = { all, tug, rotors, frame };
    return carrier;
  };

  let t = vi * 0.77;
  let wasHop = false;
  let railDrop = 0;
  let glider: THREE.Mesh | null = null;
  let prevMode: KartMode | null = null;
  let prevSpeed = 0, accel = 0, steer = 0, squashPrev = 0;
  let knockTotal = 1, leave = -1, leaves = 0, glance = 0, droop = 0, carry = 0;
  const leavePos = new THREE.Vector3();
  let leaveH = 0;
  const susp = new Spring(), pitch = new Spring(), nod = new Spring(), tilt = new Spring();
  const headLook = new Spring();

  function update(k: KartState, dt: number) {
    dt = clamp(dt || 0, 0, 0.1);
    t += dt;
    root.position.set(k.pos.x, k.pos.y, k.pos.z);
    const recovering = k.mode === 'recover';
    kartQuat(facing.quaternion, k);
    if (recovering) orient(facing.quaternion, k.heading, UP);

    if (prevMode === null || (prevMode === 'recover') !== recovering) {
      prevSpeed = k.speed;
      accel = 0;
    }
    if (dt > 0) {
      const raw = clamp((k.speed - prevSpeed) / dt, -40, 50);
      accel = damp(accel, recovering || k.mode === 'countdown' ? 0 : raw, 10, dt);
    }
    prevSpeed = k.speed;

    // Landing kicks the suspension spring.
    if (k.landImpact > squashPrev + 0.05) {
      susp.v -= 1.2 + k.landImpact * 2.6;
      nod.v -= 2 + k.landImpact * 3;
    }
    squashPrev = k.landImpact;
    if (k.hopping && !wasHop) {
      susp.v = 0.6;
      pitch.v += 1.5;
    }

    const airborne = k.hopping || k.mode === 'air' || recovering;
    droop = damp(droop, k.hopping || recovering ? 0.07 : k.mode === 'air' ? 0.04 : 0, 18, dt);
    const sy = clamp(susp.step(-k.landImpact * 0.07 + (k.hopping ? 0.04 : 0), 260, 16, dt), -0.1, 0.12);

    const boosting = k.boostTime > 0 && k.boostSource !== 'coin';
    let pTarget = clamp(accel * 0.004, -0.07, 0.09) + (boosting ? 0.025 : 0);
    if (k.hopping) pTarget += clamp(k.hopVel * 0.035, -0.12, 0.18);
    else if (k.mode === 'air') pTarget = clamp(k.vel.y * 0.012, -0.2, 0.15);
    else if (k.mode === 'countdown' && k.launchCharge >= 0) pTarget = 0.04;
    const pa = pitch.step(pTarget, 160, 14, dt);

    const roll = clamp(k.lean, -0.5, 0.5) + ext(k, 'waterRoll') + (k.hopping ? k.driftIntent * 0.12 : 0);

    let shake = 0, freq = 0;
    if (k.mode === 'countdown') {
      const rev = k.launchCharge >= 0 ? 1 + clamp(k.launchCharge - k.timeToGo, 0, 2) * 0.6 : 0;
      shake = 0.006 + rev * 0.006;
      freq = rev ? 62 : 38;
    } else if (k.stallTime > 0) {
      shake = 0.02; freq = 22;
    } else if (k.onOffroad && !airborne) {
      shake = 0.01 * clamp(Math.abs(k.speed) / 15, 0, 1); freq = 30;
    } else if (boosting) {
      shake = 0.003; freq = 50;
    }
    const jx = Math.sin(t * freq) * shake, jy = Math.sin(t * freq * 1.31 + 1) * shake;
    body.position.set(jx, PIVOTS.chassis[1] + sy + Math.abs(jy) + ext(k, 'waterBob'), jy * 0.3);
    body.rotation.set(pa + ext(k, 'waterPitch'), 0, roll + jx * 0.8);
    const sq = clamp(1 + sy * 0.8, 0.93, 1.05);
    body.scale.set(1 + (1 - sq) * 0.5, sq, 1);

    // Wheels.
    const target = k.driftDir !== 0 ? clamp(-k.slipAngle * 0.8 + k.steer * 0.25, -0.5, 0.5) : clamp(k.steer, -1, 1) * 0.42;
    steer = dt > 0 ? damp(steer, target, 16, dt) : steer;
    wheels.forEach((wh, i) => {
      // Visual cap keeps spokes from strobing.
      wh.a = (wh.a - clamp(k.speed / wh.w.r, -45, 45) * dt) % (Math.PI * 2);
      wh.m.rotation.set(wh.a, i < 2 ? steer : 0, (i % 2 ? -0.35 : 0.35) * (k.ext?.waterBlend ?? (k.onWater ? 1 : 0)));
      wh.m.position.y = wh.w.y - droop;
    });

    // Driver.
    const look = k.driftDir !== 0 ? k.driftDir * 0.55 + k.steer * 0.15 : k.steer * 0.4;
    if (k.mode === 'countdown') glance = Math.sin(t * 0.9) * 0.45 * smooth(0.3, 0.8, Math.abs(Math.sin(t * 0.45)));
    else glance = damp(glance, 0, 8, dt);
    const dizzy = k.mode === 'knocked' ? Math.sin(t * 18) * 0.25 : 0;
    yoke.rotation.z = steer * 1.5 + dizzy;
    const tl = tilt.step(roll * 0.9 + k.driftDir * 0.06, 120, 12, dt);
    const nd = nod.step(clamp(-accel * 0.008, -0.18, 0.14) - (boosting ? 0.08 : 0) + (k.mode === 'countdown' ? -0.12 : 0), 120, 11, dt);
    torso.rotation.set(nd * 0.6, yoke.rotation.z * 0.18, tl + dizzy * 0.4);
    const up = recovering ? 0.45 : 0;
    head.rotation.set(nd * 0.8 - pa * 0.5 + up + (k.stallTime > 0 ? -0.25 : 0), headLook.step(look + glance + (k.stallTime > 0 ? Math.sin(t * 14) * 0.35 : 0), 90, 13, dt) + dizzy, tl * 0.6);

    // Tricks and spin-outs.
    let rx = 0, ry = 0, rz = 0, lift = 0;
    if (k.trickPhase > 0) {
      const p = k.trickPhase;
      const e = p < 0.5 ? 2 * p * p : 1 - 2 * (1 - p) * (1 - p);
      const arc = Math.sin(p * Math.PI);
      lift = arc * 0.35;
      if (k.trickDir === 0) rx = e * Math.PI * 2;
      else {
        rz = k.trickDir * e * Math.PI * 2;
        ry = k.trickDir * arc * 0.5;
        rx = arc * 0.2;
      }
    }
    if (k.mode === 'knocked') {
      if (prevMode !== 'knocked' || k.knockTime > knockTotal) knockTotal = Math.max(0.2, k.knockTime);
      const p = clamp(1 - k.knockTime / knockTotal, 0, 1);
      const turns = Math.max(1, Math.round(knockTotal * 2));
      ry = (1 - (1 - p) * (1 - p)) * turns * Math.PI * 2;
      lift = Math.sin(p * Math.PI) * 0.25;
      rz = Math.sin(p * Math.PI * 3) * 0.15 * (1 - p);
      rx = 0;
    }

    // Recovery: carried under the tug.
    carry = recovering ? damp(carry, 1, 6, dt) : 0;
    if (recovering) {
      const u = clamp(k.recoverTime / Math.max(0.01, tuning.recovery.duration), 0, 1);
      const settle = 1 - smooth(0.8, 1, u);
      rz = Math.sin(t * 4.2) * 0.1 * carry * settle;
      rx = Math.sin(t * 3.1 + 1) * 0.07 * carry * settle - (u < 0.4 ? 0.06 * carry : 0);
      const c = ensureCarrier();
      c.all.visible = true;
      const arrive = 1 - smooth(0, 0.1, u);
      const attach = smooth(0.05, 0.14, u) * (u > 0.97 ? 1 - smooth(0.97, 1, u) : 1);
      c.all.position.set(0, Math.sin(t * 5) * 0.04, 0);
      c.all.rotation.set(0, k.heading, 0);
      c.frame.visible = attach > 0.02;
      c.frame.position.y = (1 - attach) * 0.8;
      c.frame.scale.setScalar(0.4 + 0.6 * attach);
      c.tug.position.set(arrive * 6, CARRIER_Y + arrive * 7, -arrive * 4);
      const strain = u < 0.4 ? 0.12 : -0.05;
      const waggle = leaves > 0 ? Math.sin(t * 12) * 0.12 * (1 - smooth(0.6, 0.75, u)) : 0;
      // Angled so the bow lamps read from the chase camera.
      c.tug.rotation.set(strain - arrive * 0.3, 2.5, -rz * 0.8 + arrive * 0.5 + waggle);
      c.rotors.position.y = Math.sin(t * 90) * 0.006;
      leave = -1;
    } else if (carrier) {
      const c = carrier;
      if (prevMode === 'recover') {
        leave = 0;
        leaves++;
        leavePos.copy(root.position);
        leaveH = k.heading;
      }
      if (leave >= 0 && leave < LEAVE_TIME) {
        leave += dt;
        const bow = Math.sin(clamp(leave / 0.3, 0, 1) * Math.PI);
        const g = Math.max(0, leave - 0.15);
        const side = (k.id % 2 ? 1 : -1) * (g * 9 + g * g * 12);
        // World-anchored departure, climbing out to one side.
        c.all.position.set(leavePos.x - k.pos.x, leavePos.y - k.pos.y, leavePos.z - k.pos.z);
        c.all.rotation.set(0, leaveH, 0);
        c.frame.visible = leave < 0.12;
        c.frame.scale.setScalar(Math.max(0.01, 1 - leave / 0.12));
        c.frame.position.y = leave * 8;
        c.tug.position.set(side, CARRIER_Y + 0.3 * smooth(0, 0.2, leave) + g * 1.5 + g * g * 2, -g * 2);
        c.tug.rotation.set(-bow * 0.35, 2.5, Math.sign(side) * 0.45 * smooth(0.1, 0.4, leave));
      } else {
        c.all.visible = false;
        leave = -1;
      }
    }
    rig.position.x = movePose(rig.quaternion, k, rig.position.x, dt);
    railDrop = damp(railDrop, k.mode === 'rail' ? 0.09 : 0, 15, dt);
    rig.position.y = -railDrop;
    const deploy = ext(k, 'glideDeploy');
    if (deploy > 0.01 && !glider) {
      res.glider ??= { ...buildGlider(), mat: new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false, roughness: 0.7, emissive: 0x0b2a30, forceSinglePass: true }) };
      glider = mesh(res.glider.frame, body, rel(GLIDER_AT, PIVOTS.chassis));
      glider.castShadow = false;
      const sail = withEnvFallback(new THREE.Mesh(res.glider.sail, res.glider.mat));
      sail.renderOrder = 3;
      glider.add(sail);
    }
    if (glider) {
      glider.visible = deploy > 0.01;
      glider.scale.set(0.05 + 0.95 * deploy, 0.3 + 0.7 * deploy, 0.5 + 0.5 * deploy);
    }
    spin.rotation.set(rx, ry, rz);
    spin.position.y = CENTRE + lift;

    // Blink.
    rig.visible = k.ghostTime <= 0 || recovering || Math.floor(k.ghostTime * 12) % 2 === 0;

    // Shadow stays on the ground.
    let gd = k.groundDist;
    if (recovering) gd = k.recoverTime / Math.max(0.01, tuning.recovery.duration) >= 0.4 ? k.pos.y - k.recoverTo.y : Infinity;
    shadow.visible = gd < 40;
    if (shadow.visible) {
      shadow.position.set(0, 0.03 - gd, 0);
      orient(shadow.quaternion, k.heading + k.slipAngle + (k.mode === 'knocked' ? ry : 0), k.up);
      const f = clamp(gd / 4, 0, 3);
      shadowMat.opacity = 0.62 * (1 - 0.75 * Math.min(1, f));
      shadow.scale.setScalar(1 + f * 0.25);
    }
    prevMode = k.mode;
    wasHop = k.hopping;
  }

  let disposed = false;
  return {
    root,
    update,
    setVisible(v) { root.visible = v; },
    dispose() {
      if (disposed) return;
      disposed = true;
      root.removeFromParent();
      root.clear();
      shadowMat.dispose();
      models[vi].release();
      common.release();
    },
  };
}
