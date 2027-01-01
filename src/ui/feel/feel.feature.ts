/** Gate for the race-feel HUD. While the `hud` part of the feel switch is off nothing is loaded. */
import { feelEnabled, onFeelChange, setFeelMaster } from '../../core/feel';
import type { RaceSession } from '../../core/world-types';
import type { RaceReader } from '../core/raceView';
import type { Feature, FeatureDef, Ui } from '../core/types';

const load = import.meta.glob<typeof import('./hud')>('./hud.ts')['./hud.ts'];
/** This HUD shows speed unless the player turns it off. */
const SPEED = { name: 'feelHud', def: true };

export default {
  id: 'feelHud', order: 5,
  create(ui: Ui): Feature {
    let hud: Feature | null = null, pending: [RaceSession, RaceReader] | null = null, gone = false, loading = false, active = false;
    const enabled = () => feelEnabled('hud', ui.ctx.params.raw);
    const follow = () => setFeelMaster(ui.settings.value.streetFeel !== false);
    follow();
    const offSettings = ui.settings.on(follow);
    const ensure = () => {
      if (loading) return;
      loading = true;
      void ui.ctx.track?.(load().then((m) => {
        if (gone) return;
        hud = m.createFeelHud(ui);
        if (hud.el) ui.hudRoot.appendChild(hud.el);
        if (pending) { hud.onRaceStart?.(...pending); pending = null; }
      }));
    };
    const sync = () => {
      const on = enabled();
      ui.settings.useVariant('showSpeed', on ? SPEED : null);
      ui.provide('honouredSettings', on ? ['streetFeel', 'showCallouts'] : ['streetFeel']);
      if (on) ensure();
    };
    sync();
    // Mid-race changes wait for the next race.
    const off = onFeelChange(() => { if (!ui.race) sync(); });
    return {
      onRaceStart(r, reader) {
        sync(); active = enabled();
        if (!active) return;
        if (hud) hud.onRaceStart?.(r, reader); else pending = [r, reader];
      },
      onRaceEnd(r) { pending = null; if (active) hud?.onRaceEnd?.(r); active = false; sync(); },
      frame(f, v) { if (active) hud?.frame?.(f, v); },
      dispose() { gone = true; off(); offSettings(); hud?.dispose?.(); hud?.el?.remove(); ui.settings.useVariant('showSpeed', null); },
    };
  },
} satisfies FeatureDef;
