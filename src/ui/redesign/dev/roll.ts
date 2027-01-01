/** Runs inside the game page while plates are captured. Loaded through the Vite dev server. */
import * as THREE from 'three';
import { createTrackRuntime } from '../../../sim/registry';
import { ContactShadows } from '../../../vehicles/core/contactShadow';
import type { Vehicle } from '../../../vehicles/core/vehicle';
import { dropFx, findSkis, spray, wake } from './spray';

const g = () => (window as any).__game;
const cast = new Map<string, Vehicle>();
let shown: Vehicle[] = [];
const runtimes = new Map<string, any>();
const blobs = new ContactShadows(6); blobs.mesh.name = 'plate-contact';
const Y = new THREE.Vector3(0, 1, 0), ONE = new THREE.Vector3(1, 1, 1), rad = THREE.MathUtils.degToRad;

function rt(id: string) {
  let r = runtimes.get(id);
  if (!r) { const def = g().app.tracks.find((t: any) => t.id === id); r = g().ctx.race?.track.def.id === id ? g().ctx.race.track : createTrackRuntime(def); runtimes.set(id, r); }
  return r;
}
export interface Shot {
  track: string; s: number; lat?: number; rev?: boolean;
  /** Camera angle around the kart: 0 dead ahead, + to the kart's left. */ ang?: number;
  dist?: number; h?: number; fov?: number; aim?: number; shift?: number; roll?: number;
  cast?: [string | null, string, number?, number?, number?][];
  time?: number; emote?: string; drift?: number; slip?: number; blur?: number; n?: number; settle?: boolean; frames?: number;
  /** Follow the route for every kart. */ follow?: boolean;
  /** Turn the whole rig about the subject, in degrees. */ turn?: number;
  /** Daylight capture: park the race kart here, let exposure settle, keep the lead kart sharp through the blur, cast sun shadows and add spray on water. */ sun?: boolean;
  /** Brightness of the spray in a daylight capture. */ foam?: number;
  fill?: number; weather?: string; reset?: boolean;
}
let lastTime = '';
const lamp = new THREE.PointLight(0xffe2c4, 0, 14, 1.5);
export function sections() { const d = g().ctx.race.sim?.services?.track?.data ?? g().ctx.race.track.def.params?.track; const r = g().ctx.race.track; return { L: r.length, loop: r.loop, sec: (d?.sections ?? []).filter((q: any) => !q.path).map((q: any) => [q.name, q.tag, q.s0, q.s1]) }; }
export function probe(s: number) { const r = g().ctx.race.track, m = r.sampleAt(s); return { t: m.traversal, c: m.curvature, w: m.halfWidth, y: m.center.y, g: m.tangent.y }; }
function clear() {
  const G = g();
  for (const v of G.services.get('vehicles').views ?? []) if (v?.root) { v.root.visible = false; v.root.removeFromParent(); }
  for (const n of ['crowds', 'traffic', 'items', 'recovery', 'contactshadow', 'fx']) { const o = G.scene.getObjectByName(n); if (o) o.visible = false; }
}
let fx: THREE.Group[] = [];
/** Per-kart ground shadows for daylight captures, drawn as in a race. */
let feet: ContactShadows[] = [], lender: Vehicle | null = null;
const dropFeet = () => { feet.forEach((b) => b.dispose()); feet = []; };
const dropAll = () => { fx.forEach(dropFx); fx = []; };
const acc = document.createElement('canvas'); acc.width = 1920; acc.height = 1080;
const ax = acc.getContext('2d')!;

export async function shoot(o: Shot) {
  const G = g(), ctx = G.ctx, svc = ctx.services.get('vehicles'), r = rt(o.track);
  clear();
  const tk = `${o.time}${o.weather}`;
  if (o.time !== undefined && tk !== lastTime) { lastTime = tk; await G.setEnv({ time: o.time, weather: o.weather ?? 'clear' }); }
  dropAll(); dropFeet();
  if (o.sun && ctx.race?.track.def.id === o.track) await G.teleport({ s: o.s }, ctx.race.focus, false);
  const m = r.sampleAt(o.s), q = r.pointAt(o.s, o.lat ?? 0), P = new THREE.Vector3(q.x, q.y, q.z);
  const head = m.heading + (o.rev ? Math.PI : 0) + rad(o.turn ?? 0), f = new THREE.Vector3(-Math.sin(head), 0, -Math.cos(head)), L = new THREE.Vector3(f.z, 0, -f.x);
  const a = rad(o.ang ?? 35), dist = o.dist ?? 5, fov = o.fov ?? 32;
  const out = f.clone().multiplyScalar(Math.cos(a)).addScaledVector(L, Math.sin(a)), view = out.clone().negate(), right = new THREE.Vector3(-view.z, 0, view.x);
  const halfW = Math.tan(rad(fov / 2)) * dist * (16 / 9);
  const cam = P.clone().addScaledVector(out, dist); cam.y += o.h ?? 0.55;
  const tgt = P.clone().addScaledVector(right, -(o.shift ?? 0.3) * halfW); tgt.y += o.aim ?? 0.9;
  const up = new THREE.Vector3(0, 1, 0).applyAxisAngle(view, rad(o.roll ?? 0));
  for (const v of shown) v.root.removeFromParent();
  shown = [];
  const base: THREE.Vector3[] = [], slots: number[][] = [], wet = m.traversal === 'water';
  const dir = o.rev ? -1 : 1;
  for (const [rr, k, side = 0, fwd = 0, slip] of o.cast ?? []) {
    const key = `${rr}|${k}`;
    let v = cast.get(key);
    if (!v) { v = await svc.create({ racerId: rr, kartId: k, hero: true }) as Vehicle; cast.set(key, v); v.setLod(0); }
    const d = o.drift ?? 1;
    Object.assign(v.drive.input, { mode: wet ? 'water' : 'ground', night: (o.time ?? 12) > 19.2 ? 1 : 0, speed: 24, throttle: 1, steer: d * 0.6, drifting: !!d, driftDir: d, driftLevel: d ? 2 : 0, slip: d * 0.4, yawRate: d * 1.2 });
    v.trigger('none');
    for (let i = 0; i < 45; i++) v.step(1 / 30);
    if (o.emote) { v.trigger(o.emote as any); for (let i = 0; i < 16; i++) v.step(1 / 30); }
    v.baseQuat.setFromAxisAngle(Y, head + rad(slip ?? o.slip ?? 0));
    slots.push([side, fwd, rad(slip ?? o.slip ?? 0)]);
    base.push(P.clone().addScaledVector(L, side).addScaledVector(f, fwd));
    ctx.scene.add(v.root); shown.push(v);
    if (o.sun) {
      // Only some karts ship a sun-shadow footprint; the others borrow one.
      if (!v.kart.object.userData.contact && !lender) lender = await svc.create({ racerId: null, kartId: 'quayside', hero: true }) as Vehicle;
      const b = new ContactShadows(1); b.mesh.name = 'plate-contact'; b.useFootprint(0, v.kart.object.userData.contact ?? lender?.kart.object.userData.contact, v.root); ctx.scene.add(b.mesh); feet.push(b);
    }
  }
  if (o.sun) blobs.mesh.removeFromParent(); else ctx.scene.add(blobs.mesh);
  lamp.intensity = o.fill ?? 0; lamp.position.copy(cam).addScaledVector(view, dist * 0.3).addScaledVector(right, -1.5); lamp.position.y = P.y + 2.2;
  if (o.fill) ctx.scene.add(lamp); else lamp.removeFromParent();
  const sink: number[] = [], M4 = new THREE.Matrix4(), lead = new THREE.Vector3();
  const place = async (t: number, wait: boolean) => {
    const off = f.clone().multiplyScalar(t);
    if (o.follow) off.y = m.tangent.y * dir * t;
    shown.forEach((v, i) => {
      if (o.follow && o.sun && i === 0 && t) {
        // The lead kart travels rigidly with the camera, so it stays sharp.
        v.basePos.copy(lead).add(off);
      } else if (o.follow) {
        const [side, fwd, sl] = slots[i], ss = o.s + dir * (fwd + t), mm = r.sampleAt(ss), lim = Math.max(0, mm.halfWidth - 1.4);
        const qq = r.pointAt(ss, THREE.MathUtils.clamp((o.lat ?? 0) + dir * side, -lim, lim));
        v.basePos.set(qq.x, qq.y, qq.z);
        const hd = mm.heading + (o.rev ? Math.PI : 0) + sl + (fwd ? 0 : rad(o.turn ?? 0));
        v.baseQuat.setFromAxisAngle(Y, hd).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.asin(mm.tangent.y * dir)));
      } else v.basePos.copy(base[i]).add(off);
      if (i === 0 && !t) lead.copy(v.basePos);
      if (fx[i]) fx[i].position.set(v.basePos.x, v.basePos.y, v.basePos.z);
      if (sink[i]) v.basePos.y -= sink[i];
      v.step(1 / 240); M4.compose(v.basePos, v.root.quaternion, ONE);
      if (feet[i]) { M4.elements[13] += 0.02; feet[i].set(0, M4, 0, !wet); feet[i].flush(); } else blobs.set(i, M4, 0, !wet); });
    for (let i = shown.length; i < 6; i++) blobs.set(i, M4, 0, false);
    blobs.flush();
    await G.setCamera({ pos: cam.clone().add(off), target: tgt.clone().add(off), fov, up }, wait);
  };
  await place(0, o.settle !== false);
  clear();
  if (o.sun && wet) for (const v of shown) {
    const yaw = new THREE.Quaternion().setFromAxisAngle(Y, new THREE.Euler().setFromQuaternion(v.root.quaternion, 'YXZ').y);
    const inv = new THREE.Matrix4().compose(v.basePos, yaw, ONE).invert();
    const { skis, low } = findSkis(v.root, v.racer?.object, inv, v.anchors.wheels);
    const e = new THREE.Group(); e.position.copy(v.basePos); e.quaternion.copy(yaw);
    e.add(wake(skis, 0), spray(skis, 0, cam.clone().applyMatrix4(inv)));
    e.traverse((c: any) => { if (c.material) { c.material.color.setScalar(o.foam ?? 1); c.userData.noReflection = true; } });
    ctx.scene.add(e); fx.push(e);
    // Seat the skis in the water.
    sink.push(low + 0.03); v.basePos.y -= low + 0.03; v.step(0, false);
  }
  const post = () => { try { ctx.services.get('render')?.pipeline?.post?.resetHistory?.(); } catch { /* optional */ } };
  if (o.settle !== false) { post(); for (let i = 0; i < 8; i++) G.step(1 / 120); }
  if (o.sun && o.settle !== false) { for (let i = 0; i < 30; i++) { G.step(1 / 30); clear(); if (i % 10 === 9) await new Promise((ok) => setTimeout(ok, 30)); } }
  G.render(o.frames ?? 3);
  const n = o.blur ? o.n ?? 12 : 1;
  ax.globalAlpha = 1;
  for (let i = 0; i < n; i++) {
    if (n > 1) await place(((i + 0.5) / n - 0.5) * o.blur!, false);
    clear(); if (o.reset || (o.sun && n > 1)) { post(); G.render(2); } G.render(1);
    ax.globalAlpha = 1 / (i + 1); ax.drawImage(G.renderer.domElement, 0, 0, 1920, 1080);
  }
  ax.globalAlpha = 1;
  const d = ctx.env.sunDir, sd = new THREE.Vector3(d.x, d.y, d.z);
  // Sun direction in camera space: x right, y up, z away from the camera.
  const r1 = (v: THREE.Vector3) => v.toArray().map((x) => +x.toFixed(1));
  return { P: P.toArray().map(Math.round), cam: r1(cam), tgt: r1(tgt), sun: [sd.dot(right), sd.y, sd.dot(view)].map((x) => +x.toFixed(2)) };
}
export const canvas = () => acc;
export function grab(w = 1920, h = 1080, type = 'image/webp', q = 0.84, crop?: number[]) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d')!; x.imageSmoothingQuality = 'high';
  const [cx, cy, cw, ch] = crop ?? [0, 0, 1920, 1080];
  x.drawImage(acc, cx, cy, cw, ch, 0, 0, w, h);
  return c.toDataURL(type, q);
}
export function drop() { dropAll(); dropFeet(); lender?.dispose(); lender = null; for (const v of cast.values()) v.dispose(); cast.clear(); shown = []; blobs.mesh.removeFromParent(); lamp.removeFromParent(); }
