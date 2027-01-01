/**
 * Layered planting that encloses the Heritage Gardens path of supertree-loop (s 1160-1300): shade trees and
 * lady palms drawn with the authored stands, and golden bamboo from the palm kit.
 * `?sm.lady-palms=0` turns it off. `?sm.lady-palms=dev` exposes `__ladyPalms.set(on)`.
 */
import { DenseHost } from '../../dense/host';
import { readLayout, type LayoutInput } from '../../dense/layout';
import type { StandPatch } from '../../dense/stands/patch';
import { bambooOf, FLAG, planOf } from './plan';

const patch: StandPatch = {
  plan: (ctx) => planOf(ctx.params.raw),
  async attach(host, p) {
    const trees = bambooOf(p);
    let kit: DenseHost | null = null;
    if (trees.length) {
      kit = new DenseHost(host.ctx, host.veg, readLayout({ trees, clear: [] } as unknown as LayoutInput, host.track), { parts: ['palms'], keepStock: true, hidden: true, unlisted: true, budget: 40e3 });
      await kit.load();
      host.adopt(kit);
    }
    const win = window as unknown as Record<string, unknown>;
    const api = {
      set(on: boolean) { host.set(on); kit?.setActive(on); },
      stats: () => ({ stands: host.stats(), bamboo: kit?.stats().parts.palms ?? null }),
    };
    if (host.ctx.params.raw.get(FLAG) === 'dev') win.__ladyPalms = api;
    return () => {
      if (kit) host.release(kit);
      kit = null;
      if (win.__ladyPalms === api) delete win.__ladyPalms;
    };
  },
};
export default patch;
