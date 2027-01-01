/** Bridge to the game UI (`ui:*` events, services 'ui' and 'uiSettings'). Inert when that UI is absent. */
import { ALL_BUSES, type Bus } from '../mix/commands';
import type { HostVolumes, Runtime } from './runtime';

/** The UI's default slider positions; these play the authored mix at unity. */
export const UI_UNITY: Record<Bus, number> = { master: 0.8, music: 0.7, sfx: 1, engine: 0.8, ambience: 0.8, ui: 0.8 };

/** Fallbacks for sound names that have no cue of their own. */
const ALIAS: Record<string, string[]> = {
  hover: ['move'], focus: ['move'], nav: ['move'], confirm: ['select'], click: ['select'], open: ['select'], close: ['back'], cancel: ['back'],
  deny: ['error'], locked: ['error'], success: ['unlock'], tick: ['count', 'move'], swipe: ['tab', 'move'],
  tab: ['move'], toggle: ['select', 'move'], slider: ['move'], count: ['move'], points: ['count', 'select'], unlock: ['points', 'select'],
  pause: ['select'], resume: ['back', 'select'], start: ['select'],
};

/** Loose access to services and events owned by other teams. */
export interface Loose { get(name: string): any; on(type: string, fn: (e: any) => void): () => void }

export type UiApi = Pick<Runtime, 'ui' | 'play' | 'has' | 'followHost' | 'syncHost' | 'unlock' | 'event' | 'hosted' | 'onForeign'>;

const readVols = (s: any): HostVolumes => {
  const o: HostVolumes = { muted: !!s?.muted };
  for (const b of ALL_BUSES) if (typeof s?.volume?.[b] === 'number') o[b] = s.volume[b];
  return o;
};

export class UiBridge {
  screen: string | null = null;
  private postRace = false;
  private settings: any = null;
  private offs: (() => void)[];
  constructor(private a: UiApi, private io: Loose) {
    a.onForeign = () => { if (!a.hosted) this.adopt(); };
    const on = (t: string, f: (e: any) => void) => io.on(t, (e) => { try { f(e ?? {}); } catch { /* isolate */ } });
    this.offs = [
      on('ui:sound', (e) => this.sound(e.cue, e.sound)),
      on('ui:gesture', () => { void a.unlock(); }),
      on('ui:settings', (e) => {
        if (e.settings) this.settings = e.settings;
        this.adopt();
        const k = String(e.key ?? '*');
        if (k === '*' || k === 'muted' || k.startsWith('volume')) a.syncHost();
      }),
      on('ui:screen', (e) => this.show(e.screen ?? null)),
    ];
    this.adopt();
  }

  /** Pick up UI services created after audio. */
  adopt() {
    if (this.a.hosted) return;
    const s = this.io.get('uiSettings') ?? this.io.get('ui')?.settings ?? this.settings;
    if (!s || typeof s.volume !== 'object') return;
    this.settings = s;
    this.screen = this.io.get('ui')?.screen ?? this.screen;
    this.postRace = this.screen === 'results' || this.screen === 'standings';
    this.a.followHost(() => readVols(this.io.get('uiSettings') ?? this.settings), UI_UNITY, (m) => this.writeMute(m));
    this.a.onForeign = null;
  }

  /** Route the mute key through the UI's own setting when it offers a setter. */
  private writeMute(m: boolean) {
    const ui = this.io.get('ui'), shell = (globalThis as any).__ui?.settings;
    try {
      if (typeof ui?.setSetting === 'function') ui.setSetting('muted', m);
      else if (typeof shell?.set === 'function' && shell.value === this.io.get('uiSettings')) shell.set('muted', m);
      else return false;
      ui?.toast?.(m ? 'Sound off' : 'Sound on');
      return true;
    } catch { return false; }
  }

  sound(cue: string | undefined, sound?: string) {
    const name = (sound ?? cue ?? '').replace(/^ui\./, '');
    if (!name) return;
    const id = cue || `ui.${name}`;
    if (this.a.has(id)) { this.a.play(id); return; }
    const alt = (ALIAS[name] ?? []).map((n) => `ui.${n}`).find((c) => this.a.has(c));
    if (alt) this.a.play(alt); else this.a.ui(name);
  }

  private show(s: string | null) {
    const was = this.screen;
    this.adopt();
    this.screen = s;
    if (s === was) return;
    // Sub-screens opened from the results stay part of the post-race flow.
    if (!s || s === 'loading') this.postRace = false; else if (s === 'results' || s === 'standings') this.postRace = true;
    if (s === 'results' && was !== 'standings') this.a.event({ e: 'results' });
  }

  /** The UI is still preparing the race. */
  get loading() { return this.screen === 'loading'; }
  /** A menu covers live driving (map, pause). */
  get covered() { return !!this.screen && !this.postRace && this.screen !== 'results' && this.screen !== 'standings' && this.screen !== 'loading'; }
  dispose() { this.a.onForeign = null; for (const o of this.offs) o(); }
}
