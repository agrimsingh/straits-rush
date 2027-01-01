import type { ControlHint, MetaAction } from './types';

/** Digital driving actions. Keyboard keys and gamepad buttons both feed these. */
export type DriveAction =
  | 'accelerate'
  | 'brake'
  | 'steerLeft'
  | 'steerRight'
  | 'pitchForward'
  | 'pitchBack'
  | 'softSteer'
  | 'drift'
  | 'useItem'
  | 'lookBack'
  | 'recover';

export type InputAction = DriveAction | MetaAction;

/** Indices of the W3C "standard" gamepad layout. */
export const PAD = {
  A: 0, B: 1, X: 2, Y: 3,
  LB: 4, RB: 5, LT: 6, RT: 7,
  SELECT: 8, START: 9, L3: 10, R3: 11,
  UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15,
} as const;

export interface Binding {
  action: InputAction;
  /** `KeyboardEvent.code` values. */
  keys: readonly string[];
  /** Standard-mapping gamepad button indices. */
  pad: readonly number[];
  /** Only active while driving input is enabled ('drive') or disabled ('menu'). Always active when unset. */
  when?: 'drive' | 'menu';
}

export interface Bindings {
  actions: readonly Binding[];
  /** Gamepad axes: positive x is stick right, positive y is stick down (W3C convention). */
  stickX: number;
  stickY: number;
}

/**
 * The single source of truth for controls. Pass a modified copy to
 * `createInput(slot, { bindings })` to rebind. Do not bind Ctrl together with WASD (Ctrl+W closes the tab).
 */
export const DEFAULT_BINDINGS: Bindings = {
  stickX: 0,
  stickY: 1,
  actions: [
    { action: 'accelerate', keys: ['ArrowUp', 'KeyW'], pad: [PAD.A] },
    { action: 'brake', keys: ['ArrowDown', 'KeyS'], pad: [PAD.B] },
    { action: 'steerLeft', keys: ['ArrowLeft', 'KeyA'], pad: [PAD.LEFT] },
    { action: 'steerRight', keys: ['ArrowRight', 'KeyD'], pad: [PAD.RIGHT] },
    { action: 'pitchForward', keys: ['ArrowUp', 'KeyW'], pad: [PAD.UP] },
    { action: 'pitchBack', keys: ['ArrowDown', 'KeyS'], pad: [PAD.DOWN] },
    { action: 'softSteer', keys: ['KeyQ'], pad: [] },
    { action: 'drift', keys: ['Space', 'ShiftLeft', 'ShiftRight'], pad: [PAD.RB, PAD.RT] },
    { action: 'useItem', keys: ['KeyE', 'KeyX'], pad: [PAD.LB, PAD.LT] },
    { action: 'lookBack', keys: ['KeyC'], pad: [PAD.X] },
    { action: 'recover', keys: ['KeyR'], pad: [PAD.Y] },
    { action: 'recover', keys: ['Backspace'], pad: [], when: 'drive' },
    { action: 'pause', keys: ['Escape', 'KeyP'], pad: [PAD.START] },
    { action: 'confirm', keys: ['Enter', 'NumpadEnter'], pad: [PAD.A] },
    { action: 'back', keys: [], pad: [PAD.B] },
    { action: 'back', keys: ['Backspace'], pad: [], when: 'menu' },
    { action: 'restart', keys: [], pad: [] },
    { action: 'toggleAssist', keys: ['KeyT'], pad: [PAD.R3] },
    { action: 'toggleAutoAccel', keys: ['KeyF'], pad: [PAD.SELECT] },
    { action: 'toggleDebug', keys: ['Backquote'], pad: [] },
    { action: 'toggleTuner', keys: ['KeyG'], pad: [] },
  ],
};

function withPad(b: Bindings, pad: Partial<Record<InputAction, readonly number[]>>): Bindings {
  return { ...b, actions: b.actions.map((x) => (pad[x.action] && !x.when ? { ...x, pad: pad[x.action]! } : x)) };
}

/** Alternative layout with throttle and brake on the triggers. Select it with `?padpreset=triggers`. */
export const TRIGGER_BINDINGS: Bindings = withPad(DEFAULT_BINDINGS, {
  accelerate: [PAD.RT], brake: [PAD.LT], drift: [PAD.RB, PAD.A], useItem: [PAD.LB],
});

export const BINDING_PRESETS: Record<string, Bindings> = { default: DEFAULT_BINDINGS, triggers: TRIGGER_BINDINGS };

/** In free roam View opens the map, and D-pad down and L3 belong to exploration. */
export const FREEROAM_RESERVED_PAD: readonly number[] = [PAD.SELECT, PAD.DOWN, PAD.L3];

export const META_ACTIONS: ReadonlySet<InputAction> = new Set<MetaAction>([
  'pause', 'confirm', 'back', 'restart', 'toggleAssist', 'toggleAutoAccel', 'toggleDebug', 'toggleTuner',
]);

export function isMeta(a: InputAction): a is MetaAction {
  return META_ACTIONS.has(a);
}

const PAD_LABELS = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Start', 'L3', 'R3', 'D-pad ↑', 'D-pad ↓', 'D-pad ←', 'D-pad →'];
const KEY_LABELS: Record<string, string> = {
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  ShiftLeft: 'Shift', ShiftRight: 'Shift', NumpadEnter: 'Enter',
  Escape: 'Esc', Backquote: '`',
};

const keyLabel = (code: string) => KEY_LABELS[code] ?? code.replace(/^Key|^Digit/, '');
const padLabel = (b: number) => PAD_LABELS[b] ?? `Button ${b}`;
const join = (labels: string[]) => [...new Set(labels)].join(' / ') || '—';

/** Which actions each HUD hint describes. Hints are derived from the bindings so rebinding updates them. */
const HINT_ROWS: { label: string; actions: InputAction[]; stick?: string; hold?: boolean }[] = [
  { label: 'Accelerate', actions: ['accelerate'] },
  { label: 'Brake / reverse', actions: ['brake'] },
  { label: 'Steer', actions: ['steerLeft', 'steerRight'], stick: 'Left stick'},
  { label: 'Hop / drift / trick', actions: ['drift'] },
  { label: 'Use item', actions: ['useItem'] },
  { label: 'Glide pitch / item aim', actions: ['pitchForward', 'pitchBack'], stick: 'Left stick ↑↓' },
  { label: 'Look back', actions: ['lookBack'] },
  { label: 'Gentle steer', actions: ['softSteer'], hold: true },
  { label: 'Recover to track', actions: ['recover'], hold: true },
  { label: 'Steer assist', actions: ['toggleAssist'] },
  { label: 'Auto-accelerate', actions: ['toggleAutoAccel'] },
  { label: 'Pause', actions: ['pause'] },
  { label: 'Confirm', actions: ['confirm'] },
  { label: 'Back', actions: ['back'] },
  { label: 'Restart', actions: ['restart'] },
  { label: 'Debug overlay', actions: ['toggleDebug'] },
  { label: 'Handling tuner', actions: ['toggleTuner'] },
];

export function buildHints(b: Bindings = DEFAULT_BINDINGS): ControlHint[] {
  const out: ControlHint[] = [];
  for (const row of HINT_ROWS) {
    const list = row.actions.map((a) => {
      // Secondary, conditional rows stay out of the hints unless they are the only keyboard binding.
      const all = b.actions.filter((x) => x.action === a);
      const keys = all.find((x) => x.keys.length)?.keys ?? [];
      return { keys, pad: all.flatMap((x) => x.pad) };
    });
    const keys = list.map((x) => x.keys);
    const pads = list.flatMap((x) => x.pad);
    if (!row.stick && !pads.length && !keys.some((k) => k.length)) continue;
    let keyboard: string;
    let gamepad = join(pads.map(padLabel));
    if (keys.length === 2) {
      const n = Math.max(keys[0].length, keys[1].length);
      const pairs: string[] = [];
      for (let i = 0; i < n; i++) pairs.push([keys[0][i], keys[1][i]].filter((k): k is string => !!k).map(keyLabel).join(''));
      keyboard = pairs.map((p) => (/^[A-Z]+$/.test(p) ? p.split('').join(' ') : p)).join(' / ') || '—';
      if (row.stick) {
        const allDpad = pads.length > 0 && pads.every((p) => p >= PAD.UP && p <= PAD.RIGHT);
        gamepad = [row.stick, ...(allDpad ? ['D-pad'] : pads.map(padLabel))].join(' / ');
      }
    } else keyboard = join(keys[0].map(keyLabel));
    if (row.hold) {
      if (keyboard !== '—') keyboard = `Hold ${keyboard}`;
      if (gamepad !== '—') gamepad = `Hold ${gamepad}`;
    }
    out.push({ action: row.label, keyboard, gamepad });
  }
  return out;
}
