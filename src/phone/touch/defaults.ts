/** Driving defaults of the phone version. Kept apart from the desktop values saved in the same browser. */
import { load, type KV } from '../../ui/core/storage';

export interface VariantStore {
  readonly value: { steerAssist: boolean };
  useVariant(key: string, variant: { name: string; def: unknown } | null): void;
}

const RACE_ASSIST = { name: 'phone', def: true };
const TRIAL_ASSIST = { name: 'phoneTrial', def: false };
const CRUISE = { name: 'phone', def: true };
const OFFERED = { name: 'phone', def: false };
/** Clock Runs start unassisted without asking; the offer waits for the first race. */
const TRIAL_OFFERED = { name: 'phoneTrial', def: true };

const scoped = new WeakMap<VariantStore, { trial: boolean; kv?: KV; saved?: boolean }>();

export const isTrial = (mode: string | undefined | null) => mode === 'timetrial' || mode === 'clock_run';

export function phoneDefaults(s: VariantStore, kv?: KV) {
  scoped.set(s, { trial: false, kv });
  s.useVariant('cruiseThrottle', CRUISE);
  scopeAssist(s, false);
}

/** Clock Runs keep their own steering assist choice, off unless the player turns it on there. */
export function scopeAssist(s: VariantStore, trial: boolean) {
  const m = scoped.get(s);
  if (m && m.trial !== trial) { if (m.trial) m.saved = !!s.value.steerAssist; m.trial = trial; }
  s.useVariant('steerAssist', trial ? TRIAL_ASSIST : RACE_ASSIST);
  s.useVariant('assistOffered', trial ? TRIAL_OFFERED : OFFERED);
}

/** Whether Clock Run records count as assisted. Holding the throttle is ordinary driving on a phone. */
export function trialAssisted(s: VariantStore): boolean {
  const m = scoped.get(s);
  if (!m || m.trial) return !!s.value.steerAssist;
  return (m.saved ??= load<unknown>(`settings.${TRIAL_ASSIST.name}.steerAssist`, TRIAL_ASSIST.def, m.kv) === true);
}
