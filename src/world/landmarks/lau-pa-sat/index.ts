import type * as THREE from 'three';
import type { ModuleInstance, WorldContext } from '../../../core/world-types';
import type { CrowdHandle, CrowdsService, CrowdSpot } from '../../crowds/api';
import { served } from '../../crowds/shared/served';
import { findUber, uberRecipe } from '../_kit/material';
import { landmark, landmarksService } from '../_kit/register';
import { hallCamera } from './camera';
import meta from './meta';
import { lightStep, peopleLight, type Folk } from './people';
import { ORIGIN } from './plan';
import { RACE_TRACK, RAILING } from './route';
import { hallPeople } from './seating';
import { raceCrowd } from './sight';

const mod = landmark(meta);
const build = mod.build.bind(mod);
const FOLK: Folk[] = ['staff', 'queue', 'diners'];
// The trackside kit leaves out its barrier here, so the railing stands whenever that course is loaded.
const onCourse = (ctx: WorldContext) => ctx.race?.track.def.id === RACE_TRACK;

// Crowd anchors only scatter standing people and are cleared 8 m either side of a race route,
// so diners, staff and queues are placed as groups that stay during races.
// Near the hall its shell hides much of the city, so it draws ahead of other opaque geometry and that
// geometry is rejected by depth. The picture stays the same. -0.5 keeps it behind layers drawn at -1.
const EARLY = -0.5, NEAR = 80;
function drawFirst(root: THREE.Object3D, on: boolean) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.geometry.attributes.lmInfo && !(m.material as THREE.Material).transparent) m.renderOrder = on ? EARLY : 0;
  });
}

// A material adopted from a worker build holds a copy of the switch, so keep that copy in step.
function followServed() {
  const m = findUber('lps-9'), u = m && uberRecipe(m)?.[2]?.uniforms?.uLpsServed;
  if (u && u !== served.hidden) u.value = served.hidden.value;
}

mod.build = async (ctx) => {
  let racing = onCourse(ctx);
  landmarksService.setHidden(meta.id, RAILING, !racing);
  const inst = (await build(ctx)) as ModuleInstance;
  followServed();
  const camera = hallCamera(ctx.env);
  let handles: CrowdHandle[] | null = null, step = lightStep(ctx.env?.night ?? 0);
  const people = hallPeople();
  let thinned: Record<Folk, CrowdSpot[]> | undefined;
  // Placing the same ids again swaps the groups in place.
  const place = (c: CrowdsService) => {
    const set = racing ? (thinned ??= { staff: raceCrowd(people.staff), queue: raceCrowd(people.queue), diners: raceCrowd(people.diners) }) : people;
    handles = FOLK.map((id) => c.place({
      id: `landmarks:lau-pa-sat:${id}`, owner: 'landmarks', count: set[id].length, style: 'mixed', indoor: true, inRaces: true, fixedCount: true, radius: 160, spots: set[id],
      lighting: peopleLight(id, step),
    }));
  };
  const now = ctx.services.get<CrowdsService>('crowds');
  if (now) place(now);
  const update = inst.update?.bind(inst), dispose = inst.dispose?.bind(inst);
  let ordered: THREE.Object3D | undefined, early = false;
  inst.update = (f, cx, d) => {
    const race = onCourse(cx), next = lightStep(cx.env?.night ?? 0, step);
    if (race !== racing) landmarksService.setHidden(meta.id, RAILING, !race);
    update?.(f, cx, d);
    followServed();
    const root: THREE.Object3D | undefined = inst.inst?.levels?.[0]?.root, eye = cx.camera?.position;
    const near = !!eye && Math.hypot(eye.x - ORIGIN[0], eye.z - ORIGIN[2]) < NEAR;
    if (root && (root !== ordered || near !== early)) { drawFirst(root, near); ordered = root; early = near; }
    if (!handles || race !== racing || next !== step) {
      racing = race; step = next;
      const c = cx.services.get<CrowdsService>('crowds');
      if (c) place(c);
    }
  };
  inst.dispose = () => { camera.release(); handles?.forEach((h) => h?.release()); handles = null; dispose?.(); };
  return inst;
};

export default mod;
