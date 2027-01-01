import { describe, expect, it } from 'vitest';
import type { Ui } from '../../ui/core/types';
import { tabs } from '../../ui/system/options';
import { qualityChoice, qualityLabel, resetSettings, setQuality } from '../../ui/system/support';

function fake(withCine = true, autoBlocked: string | null = null) {
  const st = { cinematic: false, autoBlocked, tier: 'medium' };
  const value: Record<string, any> = { quality: 'auto' };
  const a: any = {
    getState: () => ({ ...st }),
    setQuality: (q: string) => { st.cinematic = false; st.tier = q === 'auto' ? 'medium' : q; },
  };
  if (withCine) a.setCinematic = (on: boolean) => { st.cinematic = on; if (on) st.tier = 'ultra'; };
  const ui = {
    svc: (k: string) => (k === 'perfAdaptive' ? a : undefined), ext: () => undefined, ctx: { quality: { tier: 'medium' }, params: { raw: new URLSearchParams() } },
    settings: { value, get: (k: string) => value[k], set: (k: string, v: unknown) => { value[k] = v; }, reset: () => { value.quality = 'auto'; } },
  } as unknown as Ui;
  const row = tabs(ui)[0].opts()[0] as Extract<ReturnType<ReturnType<typeof tabs>[0]['opts']>[0], { kind: 'step' }>;
  return { ui, st, value, row };
}

describe('cinematic choice in settings', () => {
  it('is offered after ultra only when the controller supports it', () => {
    const { ui, row } = fake();
    expect(row.choices().at(-1)).toEqual({ v: 'cinematic', label: 'Cinematic' });
    expect(qualityLabel(ui, 'cinematic')).toBe('Cinematic');
    expect(fake(false).row.choices().map((c) => c.v)).not.toContain('cinematic');
    expect(fake(true, 'capture').row.choices().map((c) => c.v)).not.toContain('cinematic');
  });
  it('leaves cinematic when another tier is picked or the tab is reset', () => {
    const { ui, st, value, row } = fake();
    for (const q of ['ultra', 'medium', 'auto'] as const) {
      row.set!('cinematic');
      expect([st.cinematic, row.get!()]).toEqual([true, 'cinematic']);
      row.set!(q);
      expect([st.cinematic, row.get!(), value.quality]).toEqual([false, q, q]);
    }
    setQuality(ui, 'cinematic');
    resetSettings(ui, ['quality']);
    expect(qualityChoice(ui)).toBe('auto');
  });
});
