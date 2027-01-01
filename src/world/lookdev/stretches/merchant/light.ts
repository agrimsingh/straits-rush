import { Color, Vector3 } from 'three';
import type { Pipeline } from '../../../../render/lighting/pipeline';
import { ENV_SLOTS, setSlot, sharedSlotData, slotIndex, type RenderSystem } from '../../../../render/lighting/shared';
import type { SunSystem } from '../../../../render/lighting/sun';
import { LOOKS, type Look } from '../../../../render/post/look';

/**
 * The true evening sun sits behind the blocks south-west of this street. Inside the stretch the key
 * light keeps a westerly bearing and warm colour but stands a little higher, so long late-afternoon
 * shadows reach the road. `day` is used while the sun is high.
 */
export const TUNE = {
  late: { sun: 1.1, fill: 1.1, calm: 0.3, road: 0.065, sheen: 0.4, shade: 1.3, dir: [-0.85, 0.55, -0.3] },
  day: { sun: 1.6, fill: 0.6, calm: 0.3, road: 0.065, sheen: 0.45, shade: 1.0, dir: [-0.5, 0.68, -0.5] },
};
const GRADE: Partial<Record<keyof typeof LOOKS, Partial<Look>>> = {
  day: { aim: -2.6, toe: 0.6, shoulder: 1.0, trim: 0, hold: 0, saturation: 1.0 },
  late: { aim: -2.75, toe: 0.4, shoulder: 0.5, warm: 1.08, cool: 0.9, saturation: 1.0 },
  photoLate: { aim: -2.6, toe: 0.45, shoulder: 0.55, warm: 1.07, cool: 0.92, saturation: 1.0 },
};

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Blends the stretch's light in by `weight(x, z)`, 0 outside it. */
export function attachLight(pipe: Pipeline, weight: (x: number, z: number) => number, road: (albedo: number, sheen: number, shade: number) => void): () => void {
  const sun = pipe.systems.find((s): s is SunSystem => s.name === 'sun');
  const slot = slotIndex('lighting', 0), data = sharedSlotData();
  const base = Object.fromEntries(Object.keys(GRADE).map((k) => [k, { ...LOOKS[k as keyof typeof LOOKS] }])) as Record<string, Look>;
  let applied = -1, wrote = NaN, orig = 0, fresh = true;
  const tint = new Color(), tinted = new Color(-1, -1, -1), dir = new Vector3(), key = new Vector3(), hi = new Vector3();
  const grade = (w: number) => {
    if (w === applied) return;
    applied = w;
    for (const [k, to] of Object.entries(GRADE)) for (const [f, v] of Object.entries(to!) as [keyof Look, number][]) LOOKS[k as keyof typeof LOOKS][f] = mix(base[k]![f], v, w);
  };
  const sys: RenderSystem = {
    name: 'lookdev-stretch-merchant', init() {},
    update(_dt, c) { fresh = true; grade(weight(c.camera.position.x, c.camera.position.z)); },
    preRender(c) {
      const w = weight(c.camera.position.x, c.camera.position.z);
      grade(w);
      if (!sun) return;
      const e = c.env, L = sun.light;
      if (fresh || L.intensity !== wrote) orig = L.intensity;
      if (fresh || !L.color.equals(tinted)) tint.copy(L.color);
      fresh = false;
      const k = w * sm(0.02, 0.15, e.sunDir.y) * (1 - 0.7 * sm(0.5, 0.95, Math.max(e.overcast, e.rain)));
      const { late, day } = TUNE, low = sm(0.7, 0.3, e.sunDir.y);
      const by = (f: 'sun' | 'fill' | 'calm' | 'road' | 'sheen' | 'shade') => mix(day[f], late[f], low);
      road(by('road'), by('sheen'), by('shade'));
      L.intensity = wrote = orig * mix(1, by('sun'), k);
      const l = 0.2126 * tint.r + 0.7152 * tint.g + 0.0722 * tint.b, t = by('calm') * k;
      tinted.setRGB(mix(tint.r, l, t), mix(tint.g, l, t), mix(tint.b, l, t)); L.color.copy(tinted);
      if (k <= 0) return;
      const o = slot * 4;
      setSlot(slot, data[o]! * mix(1, by('fill'), k), data[o + 1]! * mix(1, 0.95, k), data[o + 2]!, data[o + 3]!);
      hi.set(day.dir[0]!, day.dir[1]!, day.dir[2]!).normalize();
      key.set(late.dir[0]!, late.dir[1]!, late.dir[2]!).normalize().lerp(hi, 1 - low).normalize();
      // Keep the key on the track sun's side, so a morning sun does not swing across the sky at the ends.
      key.x *= 1 - 2 * sm(0, 0.4, e.sunDir.x); key.normalize();
      dir.copy(e.lightDir).lerp(key, k).normalize();
      L.position.copy(dir); L.updateMatrixWorld();
      setSlot(ENV_SLOTS.lightDir, dir.x, dir.y, dir.z, e.lightIntensity);
    },
  };
  pipe.systems.push(sys);
  return () => {
    grade(0);
    if (sun && sun.light.intensity === wrote) sun.light.intensity = orig;
    if (sun && sun.light.color.equals(tinted)) sun.light.color.copy(tint);
    const i = pipe.systems.indexOf(sys); if (i >= 0) pipe.systems.splice(i, 1);
  };
}
