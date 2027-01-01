import { assetIO } from '../../core/assets-io';
import { PHONE_BUDGET } from '../budget';
import type { PhonePart } from '../core/part';
import { DEFAULT_REMAPS } from './defaults';
import { installDesktopHook } from './desktop';
import { phoneTexService } from './index';
import { setDefaultRemap } from './remap';

export default {
  async before() {
    const q = new URLSearchParams(location.search);
    // ?texcap=N changes the cap on desktop textures, ?texcap=0 lifts it.
    const cap = q.has('texcap') ? Number(q.get('texcap')) || Infinity : PHONE_BUDGET.texture.max;
    installDesktopHook(cap);
    if (q.get('texremap') === '0') return;
    const idx = await assetIO.index().catch(() => null);
    if (!idx) return;
    for (const [from, v] of Object.entries(DEFAULT_REMAPS)) {
      const to = typeof v === 'string' ? v : v.to;
      if (idx.files[to] !== undefined) setDefaultRemap(from, v);
    }
  },
  setup(ctx) {
    const svc = phoneTexService(ctx);
    ctx.services.provide('phoneTex', svc);
    (globalThis as any).__phoneTex = svc;
  },
} satisfies PhonePart;
