/** Contracts between the UI shell and feature folders. */
import type { KoOutcome } from './knockout';
import type { FrameInfo, WorldContext, RaceSession, WeatherKind } from '../../core/world-types';
import type { MapMarker, UiObjective, UiPrompt, UiService, UiSound, UiToast } from '../api';
import type { Catalog } from './catalog';
import type { FocusScope, NavAction, NavEvent, NavInput } from './nav';
import type { RaceReader, RaceResult, RaceView } from './raceView';
import type { Records, TrialOutcome } from './records';
import type { Series } from './series';
import type { SettingsStore } from './settings';

export interface Hint { action: NavAction | 'move'; label: string }

export interface ScreenDef {
  id: string;
  /** overlay: drawn over the screen below (dialogs, pause). screen: covers everything below. */
  layer?: 'screen' | 'overlay';
  /** Hide the feature HUD while open (default true for layer 'screen'). */
  hideHud?: boolean;
  /** Loop focus in single-axis lists. */
  wrap?: boolean;
  /** Ignore input for this many seconds after opening. */
  guard?: number;
  /** Build fixtures for review when opened directly via ?screen=<id>. */
  fixture?: (ui: Ui, params: Record<string, any>) => Record<string, any> | void | Promise<Record<string, any> | void>;
  create(ui: Ui, params: Record<string, any>, handle: ScreenHandle): Screen | Promise<Screen>;
}

export interface Screen {
  el: HTMLElement;
  /** Return true to consume. Runs before default focus handling. */
  onNav?(e: NavEvent): boolean | void;
  /** When set, any key, button or click calls this instead of normal navigation. */
  onAnyKey?(e: { device: string }): void;
  /** Real-time update, also while paused. */
  update?(dt: number, t: number): void;
  /** Hints for the footer. Omit to hide the footer. */
  hints?(): Hint[];
  /** Became topmost again. */
  onResume?(): void;
  dispose?(): void;
}

export interface ScreenHandle {
  readonly id: string;
  readonly focus: FocusScope;
  close(): void;
  /** Re-evaluate footer hints. */
  refresh(): void;
}

export interface FeatureDef {
  id: string;
  order?: number;
  create(ui: Ui): Feature;
}
/** Persistent part of the UI (HUD, roam overlay, backdrop, toasts). */
export interface Feature {
  /** Mounted in the HUD layer; set `data-layer` to 'overlay' (above screens) or 'back' (below the HUD). */
  el?: HTMLElement;
  onRaceStart?(race: RaceSession, reader: RaceReader): void;
  onRaceEnd?(race: RaceSession): void;
  /** Game-time update after the camera moved. `view` is null outside races. */
  frame?(f: FrameInfo, view: RaceView | null): void;
  /** Real-time update. */
  update?(dt: number, t: number): void;
  /** In-play action. Return true to consume. */
  onAction?(e: NavEvent): boolean | void;
  dispose?(): void;
}

export interface Selection {
  mode: string; racerId: string; kartId: string; speedClass: string; trackId: string; cupId: string;
  laps?: number; racers: number; items: boolean; aiLevel?: string;
  timeOfDay?: number; weather?: WeatherKind; echo: 'mine' | 'pacer' | 'off';
}

export interface Feed {
  prompts: Map<string, UiPrompt>;
  markers: Map<string, MapMarker>;
  objective: UiObjective | null;
  waypoint: { x: number; z: number; label?: string } | null;
  /** Increments on any change. */
  version: number;
}

export interface Outcome { result: RaceResult; series: Series | null; trial: TrialOutcome | null; fromRoam: boolean; knockout?: KoOutcome | null }

export interface Destination { x: number; y?: number; z: number; heading?: number; label?: string; marker?: string; /** Custom arrival, e.g. transit.visit. */ via?: () => void | Promise<void> }

export interface Flow {
  sel: Selection;
  setSel(p: Partial<Selection>): void;
  hasLast: boolean;
  readonly series: Series | null;
  readonly outcome: Outcome | null;
  /** True when the race was launched from the menus. */
  readonly fromMenu: boolean;
  /** 0..1 while loading. */
  readonly loading: number;
  /** Start the event described by `sel`. */
  launch(p?: Partial<Selection>): Promise<void>;
  restart(): Promise<void>;
  /** The unfinished cup saved on this device, if any. */
  savedCup?(): Series | null;
  /** Carry on with the saved cup. */
  resumeCup?(): Promise<void>;
  /** Kart followed after being knocked out, or -1. */
  readonly watching?: number;
  /** Follow a survivor. `step` moves through the field. */
  watch?(step?: number): void;
  /** End an eliminated run and show results. */
  showResults?(): void;
  /** Next race in a series. */
  next(): Promise<void>;
  /** Leave to the menus. */
  quit(screen?: string, params?: Record<string, any>): void;
  pause(): void;
  resume(): void;
  /** Fast travel within (or into) free roam. */
  travel(to: Destination): Promise<void>;
  /** Start a race from free roam and remember where to return. */
  launchFromRoam(p: Partial<Selection>): Promise<void>;
  returnToRoam(waypoint?: { x: number; z: number; label?: string }): Promise<void>;
  readonly roaming: boolean;
}

export interface ConfirmOpts { title: string; body?: string; confirm?: string; cancel?: string; danger?: boolean }

export interface Ui {
  readonly ctx: WorldContext;
  readonly root: HTMLElement;
  readonly hudRoot: HTMLElement;
  readonly catalog: Catalog;
  readonly settings: SettingsStore;
  readonly records: Records;
  readonly input: NavInput;
  readonly flow: Flow;
  readonly feed: Feed;
  readonly service: UiService;
  readonly race: RaceSession | null;
  readonly reader: RaceReader | null;
  readonly view: RaceView | null;
  /** Menu flow enabled (false on direct test routes). */
  readonly menus: boolean;
  /** Opened with ?demo=1 or a review fixture: show sample content. */
  readonly demo: boolean;
  readonly top: string | null;
  has(id: string): boolean;
  open(id: string, params?: Record<string, any>): void;
  /** Close the named screen, or the top one. */
  close(id?: string): void;
  /** Replace the whole stack. */
  reset(id?: string, params?: Record<string, any>): void;
  confirm(o: ConfirmOpts): Promise<boolean>;
  sfx(s: UiSound): void;
  toast(t: UiToast | string): void;
  /** Extension points. A feature provides an implementation; others call `ext(name)`. */
  provide<T>(name: string, impl: T): void;
  ext<T = any>(name: string): T | undefined;
  /** Local pub/sub between features: 'toast', 'announce', 'feed', 'travel', 'travelled', 'screen'. */
  on(ev: string, fn: (p: any) => void): () => void;
  emit(ev: string, p?: any): void;
  /** Optional external service lookup that never throws. */
  svc<T = any>(...names: string[]): T | undefined;
}
