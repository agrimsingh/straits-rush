import { feelEnabled } from '../camera/feel/flag';
import type { GameSystem } from '../core/world-types';
import type { TimedSimEvent } from '../sim/events';
import type { KartMode, KartState } from '../sim/kart/types';
import { FeelRumble } from './feel-rumble';
import { createInput, type InputSettings, type InputSource, type MetaAction } from './index';

// Loosely typed views of services owned by other teams; any of them may be absent.
type UiSettingsLike = InputSettings & { cameraShake?: number };
interface UiLike { readonly capturing?: boolean; readonly settings?: UiSettingsLike }
interface CameraFxLike { setComfort?(c: { shake: number }): unknown }

declare module '../core/events' {
  interface AppEvents {
    'input:action': { action: MetaAction };
  }
}
declare module '../core/world-types' {
  interface ServiceMap {
    /** Kart controls: hints, autoAccel, rumble. */
    kartInput: InputSource;
  }
}

/** Meta actions that only make sense from the kart. Pause and menu actions stay live on foot. */
const DRIVING_ACTIONS: ReadonlySet<MetaAction> = new Set<MetaAction>(['toggleAssist', 'toggleAutoAccel', 'restart']);

function feel(src: InputSource, e: TimedSimEvent): void {
  switch (e.type) {
    case 'driftStart': return src.rumble(0.1, 0.2, 60);
    case 'driftLevel': return src.rumble(0.1, 0.25 + e.level * 0.15, 80);
    case 'boost': return e.source === 'coins' ? undefined : src.rumble(0.35, 0.5, 220);
    case 'land': return src.rumble(Math.min(0.8, 0.2 + e.impact / 25), 0.3, 140);
    case 'wallHit': return src.rumble(Math.min(1, 0.3 + e.impact / 20), 0.5, 180);
    case 'bump': return src.rumble(0.4, 0.4, 120);
    case 'hit': return e.blocked ? undefined : src.rumble(0.9, 0.7, 350);
    case 'coin': return e.delta > 0 ? src.rumble(0, 0.2, 40) : undefined;
    default: return;
  }
}

export default function inputSystem(): GameSystem {
  let src: InputSource | null = null;
  let on = true;
  let shakeSent: number | undefined;
  let extra: FeelRumble | null = null;
  return {
    id: 'kart-input',
    inSandbox: false,
    init(ctx) {
      const s = (src = createInput(0));
      if (feelEnabled(ctx.params?.raw)) extra = new FeelRumble(s);
      const service = <T>(name: string) => ctx.services.get<T>(name);
      ctx.services.provide('kartInput', s);
      ctx.services.provide('input', {
        poll(dt, base) {
          const race = ctx.race;
          const ui = service<UiLike>('ui');
          const settings = service<UiSettingsLike>('uiSettings') ?? ui?.settings;
          if (settings) {
            s.applySettings?.(settings);
            const shake = settings.cameraShake;
            // Forwarded only on change, so other writers of camera comfort are not overridden each frame.
            if (typeof shake === 'number' && shake !== shakeSent) {
              const fx = service<CameraFxLike>('cameraFx');
              if (fx?.setComfort) {
                fx.setComfort({ shake });
                shakeSent = shake;
              }
            }
          }
          s.setFreeRoam?.(race?.sim.config.mode === 'freeroam');
          const active = !!race && !ctx.game.paused && !ctx.game.traversal;
          const driving = active && !ui?.capturing;
          if (driving !== on) {
            s.setEnabled(driving);
            extra?.clear();
            on = driving;
          }
          const k = race?.sim.karts.find((c) => c.kind === 'player');
          for (const action of s.pollActions()) {
            if (ctx.game.traversal && DRIVING_ACTIONS.has(action)) {
              // The input layer has already flipped this; outside the kart the keys belong elsewhere.
              if (action === 'toggleAutoAccel') s.autoAccel = !s.autoAccel;
              continue;
            }
            if (action === 'toggleAssist' && k && k.mode === 'ground' && race!.sim.config.mode !== 'timetrial') k.assist = !k.assist;
            ctx.events.emit('input:action', { action });
          }
          if (!active) return base;
          if (race && k) {
            const st = race.sim.status;
            const inner = k.ext.handling as Partial<KartState> | undefined;
            const mode: KartMode = st.phase === 'countdown' || st.phase === 'intro' ? 'countdown' : (inner?.mode ?? (k.mode === 'glide' ? 'glide' : 'ground'));
            s.syncKart?.({ mode, timeToGo: st.countdown, driftDir: inner?.driftDir ?? 0 });
            if (extra && driving) extra.update(dt, inner);
          }
          const i = s.sample(dt);
          const o = base.kart;
          o.throttle = i.throttle;
          o.brake = i.brake;
          o.steer = i.steer;
          o.pitch = i.pitch;
          o.drift = i.drift;
          o.item = i.useItem;
          o.itemAim = i.itemAim ?? 0;
          o.respawn = i.recover;
          o.lookBack = s.lookBack;
          base.gamepad = s.device === 'gamepad';
          return base;
        },
      });
    },
    onRaceStart(race, ctx) {
      extra = src && feelEnabled(ctx?.params?.raw) ? extra ?? new FeelRumble(src) : null;
      if (extra) {
        const x = extra;
        x.clear();
        race.on((e) => {
          if (src && race.sim.karts[race.focus]?.kind === 'player' && !x.onEvent(e, race.focus) && 'kart' in e && e.kart === race.focus) feel(src, e);
        });
        return;
      }
      race.on((e) => {
        if (src && 'kart' in e && e.kart === race.focus && race.sim.karts[race.focus]?.kind === 'player') feel(src, e);
      });
    },
    dispose() {
      src?.dispose();
      src = null;
    },
  };
}
