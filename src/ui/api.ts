/**
 * Public interface between the UI and other modules.
 *
 * Consume: `ctx.services.get('ui')`.
 * Feed: provide one of the optional services below on `ctx.services`, emit the app events,
 * or (for data needed before systems start) default-export a `UiContent` from `src/**\/*.ui.ts`.
 * Everything is optional; the UI falls back to built-in data.
 */
import type { Object3D } from 'three';
import type { Vec3 } from '../core/math';
import type { StatLine, CupInfo, ItemInfo, KartInfo, RacerInfo, SpeedClassInfo, ModeInfo } from './core/catalog';
import type { TrialRecord } from './core/records';
import type { Settings } from './core/settings';

export type UiSound = 'move' | 'select' | 'back' | 'tab' | 'toggle' | 'slider' | 'error' | 'start' | 'pause' | 'resume' | 'unlock' | 'count' | 'points';

export interface UiToast { text: string; sub?: string; icon?: string; tone?: 'info' | 'good' | 'bad' | 'accent'; duration?: number }

/** An interaction offered to the player in free roam, e.g. "Board train". */
export interface UiPrompt {
  id: string;
  label: string;
  detail?: string;
  icon?: string;
  /** Nav action shown and handled. Default 'interact'. Use 'none' when your module handles the key itself. */
  action?: 'interact' | 'confirm' | 'alt' | 'alt2' | 'none';
  /** Glyph labels when the owner handles input itself. */
  keys?: { keyboard?: string; gamepad?: string };
  /** Higher wins when several prompts compete for the same action. */
  priority?: number;
  onTrigger?: () => void;
}

export type MapMarkerKind = 'track' | 'mrt' | 'landmark' | 'errand' | 'collectible' | 'interior' | 'transit' | 'custom';
export interface MapMarker {
  id: string; kind: MapMarkerKind; name: string; x: number; z: number;
  description?: string; district?: string; icon?: string; color?: string;
  /** Whether fast travel is offered. Default true for track, mrt, landmark. */
  travel?: boolean;
  /** Safe arrival pose. */
  arrive?: { x: number; y?: number; z: number; heading?: number };
  trackId?: string;
  /** 1..3 difficulty pips. */
  difficulty?: number;
  done?: boolean | 'gold';
  hidden?: boolean;
}

/** Minimal view of the 'transit' service owned by the transit team. */
export interface TransitView {
  clock?(): number;
  stations(): { id: string; name: string; codes: string[]; lines: string[]; pos: Vec3; interior?: boolean; exits?: { id: string; pos: Vec3; heading: number }[]; crowding?: number }[];
  lines(): { id: string; name: string; color: string; points: Vec3[] }[];
  trains?(): { id: string; line: string; pos: Vec3; heading: number; next: string; speed?: number }[];
  where?(): { station: string | null; train: string | null; level: string | null } | null;
  visit?(stationId: string): Promise<void>;
}
/** Minimal view of the 'explore' service owned by the interiors team. */
export interface ExploreView {
  readonly mode: string;
  player(): { pos: Vec3; heading: number; vel?: Vec3; carrier?: string | null };
  walk(at?: { pos: Vec3; heading?: number }, opts?: { fade?: boolean }): Promise<void>;
  drive(at?: { pos: Vec3; heading?: number }): Promise<void>;
  addInteraction?(i: { id: string; pos: Vec3 | (() => Vec3); radius: number; label: string | (() => string); modes?: string[]; enabled?(): boolean; activate(): void }): () => void;
  fade?(mid: () => void | Promise<void>): Promise<void>;
  [k: string]: any;
}

/** Ongoing free-roam objective shown in the HUD. */
export interface UiObjective { title: string; detail?: string; time?: number; progress?: number; goal?: number; done?: number }

/** Optional service 'uiRoam' (or 'freeroam'). */
export interface UiFreeRoam {
  markers?: () => MapMarker[];
  /** Return false (or throw) to let the UI teleport the kart itself. */
  fastTravel?: (to: MapMarker) => boolean | void | Promise<boolean | void>;
  /** Switch traversal mode, e.g. 'kart' | 'walk' | 'photo'. */
  modes?: () => { id: string; label: string; icon?: string }[];
  setMode?: (id: string) => void;
  mode?: () => string;
  recover?: () => void;
  launcher?: ((p: { trackId: string; mode: string }) => void | Promise<void>) | null;
  session?: any; retry?(): unknown; quit?(): unknown;
}

/** `group` headings such as 'Driving' or 'On foot'; contributions from several modules are combined. */
export interface SettingControl { action: string; label: string; keys: string[]; pad?: string; group?: string }

/** Static content contributed by gameplay, handling or vehicles through `src/**\/*.ui.ts`. */
export interface UiContent {
  racers?: (Partial<RacerInfo> & { id: string })[];
  karts?: (Partial<KartInfo> & { id: string })[];
  items?: (Partial<ItemInfo> & { id: string })[];
  cups?: Partial<CupInfo>[];
  speedClasses?: (Partial<SpeedClassInfo> & { id: string })[];
  /** Restrict or extend the mode list. Use ids from the engine: race, gp, timetrial, freeroam, knockout. */
  modes?: (Partial<ModeInfo> & { mode: string })[];
  stats?: (racerId: string, kartId: string) => StatLine;
  controls?: SettingControl[];
}

/** Optional service 'uiRecords' (or 'records') when gameplay owns time-trial storage. */
export interface UiRecords { list(trackId: string, speedClass: string, assisted?: boolean): TrialRecord[]; clear?(trackId?: string): void }

/** Optional service 'uiPreview' or 'vehiclePreview': live 3D racer/kart for menus. */
export interface UiPreview { create(racerId: string, kartId: string): Promise<Object3D | null> | Object3D | null; portrait?(kind: 'racer' | 'kart' | 'track', id: string): string | null }

export interface UiService {
  toast(t: UiToast | string): void;
  /** Show or replace a prompt; returns a function removing it. */
  prompt(p: UiPrompt): () => void;
  clearPrompt(id: string): void;
  addMarker(m: MapMarker): () => void;
  removeMarker(id: string): void;
  objective(o: UiObjective | null): void;
  /** Announce a place name (district, street, interior). */
  announce(title: string, sub?: string): void;
  setWaypoint(w: { x: number; z: number; label?: string } | null): void;
  readonly waypoint: { x: number; z: number; label?: string } | null;
  /** Persistent player settings. Also listen to 'ui:settings'. */
  readonly settings: Readonly<Settings>;
  /** Id of the top open screen, or null while driving. */
  readonly screen: string | null;
  /** True from the finish until the race is left, while results are due or open. */
  readonly ending?: boolean;
  open(screen: string, params?: Record<string, any>): void;
  close(screen?: string): void;
  /** true while a menu captures input. */
  readonly capturing: boolean;
  readonly device: 'keyboard' | 'gamepad' | 'mouse' | 'touch';
  /** Free slot for extra HUD widgets anchored around the safe area. */
  hudSlot(where: 'top-left' | 'top' | 'top-right' | 'left' | 'right' | 'bottom-left' | 'bottom' | 'bottom-right'): HTMLElement;
}

declare module '../core/world-types' {
  interface ServiceMap { ui: UiService; uiSettings: Readonly<Settings>; uiPreview: UiPreview }
}
declare module '../core/events' {
  interface AppEvents {
    /** Menu sound cue; `cue` is the full id such as 'ui.select'. */
    'ui:sound': { sound: UiSound; cue: string };
    'ui:screen': { screen: string | null; previous: string | null; depth: number };
    'ui:settings': { settings: Readonly<Settings>; key: string };
    /** First user gesture; safe to unlock audio. */
    'ui:gesture': { device: string };
    'ui:toast': UiToast;
    'ui:prompt': { id: string; prompt?: UiPrompt | null };
    'ui:marker': { id: string; marker?: MapMarker | null };
    'ui:objective': { objective: UiObjective | null };
    'ui:announce': { title: string; sub?: string };
    'ui:waypoint': { waypoint: { x: number; z: number; label?: string } | null };
    'ui:travel': { to: Vec3; marker?: string; phase: 'start' | 'end' };
    'ui:promptTriggered': { id: string };
  }
}
