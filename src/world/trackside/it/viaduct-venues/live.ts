// Switches the structure layer between builds in dev mode.
import type { Rig } from '../causeway-b/build';
import { LOOKS, type Look } from './flag';

export async function switchable(build: (l: Look | null) => Promise<Rig | null>): Promise<Rig> {
  let cur: Rig | null = null, on: Look | null | undefined;
  const win = window as unknown as Record<string, { people?: number; tris?: number } | undefined>;
  const show = async (v: string | null) => {
    const l = LOOKS.find((x) => x === v) ?? null;
    if (l !== on) { cur?.dispose(); cur = null; on = l; cur = await build(l); }
    return { look: l, people: win.__causewayB?.people, tris: win.__causewayB?.tris };
  };
  await show(LOOKS[0]);
  const w = window as unknown as Record<string, unknown>;
  w.__viaductVenues = { show, set: (on: boolean) => show(on ? LOOKS[0] : null) };
  return { update: () => cur?.update(), dispose() { cur?.dispose(); cur = null; delete w.__viaductVenues; } };
}
