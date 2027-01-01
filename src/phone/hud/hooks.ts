/**
 * Seam between the shared UI and the phone HUD. Imports nothing, so desktop code may call it.
 * Every member is unset on desktop; the phone HUD fills them before the UI starts.
 */
import type { Ui } from '../../ui/core/types';

export interface PhoneHudHooks {
  /** Whether a screen or feature id belongs on the phone. */
  screen?(id: string): boolean;
  feature?(id: string): boolean;
  /** Trim the catalog before the flow reads it. */
  catalog?(c: { modes: { mode: string; available: boolean; unavailableReason?: string }[]; mode(m: string): { available: boolean } }): void;
  /** CSS px per design px of the race HUD. */
  unit?(w: number, h: number): number;
  /** Where a threat marker sits. `side` is -1 left, 1 right; `lift` 0..1. */
  threat?(w: number, h: number, side: number, lift: number): [number, number];
  /** Weight of minimap lines and markers. */
  mapWeight?: number;
  /** Settings tabs for the phone. */
  tabs?<T>(ui: Ui, tabs: T[]): T[];
  /** Whether a phone system honours a setting the shared check does not know about. */
  honours?(ui: Ui, key: string): boolean;
  /** Reword the loading tips. */
  tips?(tips: [string, string][]): void;
  /** Reword one assist row. */
  assist?<T>(o: T): T;
  /** Replaces the key list on the controls tab. Returns false to keep the original. */
  controls?(ui: Ui, list: HTMLElement, show: (title: string, desc: string, kicker: string) => void): boolean;
}

export const phoneHud: PhoneHudHooks = {};
