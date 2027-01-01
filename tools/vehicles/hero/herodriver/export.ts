// Writes everything the Blender builder needs for one suited driver: resolved look, rig and grip frame.
//   node tools/eval/lib/node.mjs tools/vehicles/hero/herodriver/export.ts <id> <out.json>
import { writeFileSync } from 'node:fs';
import { FIT, SKELETON } from '../../../../src/vehicles/core/fit';
import { racerModels } from '../../../../src/vehicles/core/vehicle';
import type { HumanModel } from '../../../../src/vehicles/racers/_human';
import { handBones } from '../../../../src/vehicles/racers/_human/gen/extremities';
import { BONES, REQUIRED } from '../../../../src/vehicles/racers/_human/gen/mesh';
import { resolve } from '../../../../src/vehicles/racers/_human/gen/resolve';
import * as H from '../../../../src/vehicles/racers/_human/hands';

export default function ([id, out]: string[]) {
  const m = racerModels.get(id) as (HumanModel & { hero?: { tune?: object } }) | undefined;
  if (!m?.human) throw new Error(`'${id}' is not a suited human racer`);
  const v = (p: { toArray(): number[] }) => p.toArray();
  writeFileSync(out, JSON.stringify({
    spec: resolve(m.human),
    tune: m.hero?.tune ?? {},
    fit: FIT,
    skeleton: SKELETON,
    bones: BONES.slice(0, REQUIRED),
    hands: handBones(),
    grip: {
      center: v(H.C), axis: v(H.AX), rad: v(H.RAD), tan: v(H.TAN), grip: v(H.G), rim: H.RIM, radius: FIT.wheelGripRadius,
      wrist: v(H.WRIST), wristLocal: v(H.WL), knuckleLocal: v(H.KL), elbow: v(H.ELBOW),
      fingers: H.FINGERS, k0: H.K0, k1: H.K1, kend: H.KEND, fr: H.FR,
    },
  }, null, 1));
}
