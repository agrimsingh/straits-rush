// Switches the corner layer between builds in dev mode.
import type { Built } from '../corners/build';
import { LOOKS, type Look } from './flag';

export async function switchable(build: (l: Look | null) => Promise<Built | null>): Promise<Built> {
  let cur: Built | null = null, on: Look | null | undefined;
  const show = async (v: string | null) => {
    const l = LOOKS.find((x) => x === v) ?? null;
    if (l !== on) { cur?.dispose(); cur = null; on = l; cur = await build(l); }
    return { look: l, ...cur?.stats };
  };
  await show(LOOKS[0]);
  const win = window as unknown as Record<string, unknown>;
  win.__straitsCorner = { show, set: (on: boolean) => show(on ? LOOKS[0] : null) };
  return { stats: { dev: true }, update: (c) => cur?.update(c), dispose() { cur?.dispose(); cur = null; delete win.__straitsCorner; } };
}
