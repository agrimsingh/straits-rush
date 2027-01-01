/** Tracks one digital action: held state, press order, and presses shorter than a sample. */
export class Digital {
  held = false;
  /** Order of the latest press; higher is newer. */
  order = 0;
  private latched = false;
  private repress = false;
  private reported = false;

  press(order: number): void {
    if (this.held) return;
    this.held = true;
    this.order = order;
    if (this.reported) this.repress = true;
    this.latched = true;
  }

  release(): void {
    this.held = false;
  }

  /**
   * Value for this sample. With `edges`, releasing and pressing again between two samples
   * yields one released sample so the consumer still sees the new press.
   */
  take(edges = false): boolean {
    if (edges && this.repress) {
      this.repress = false;
      this.reported = false;
      return false;
    }
    this.repress = false;
    this.reported = this.held || this.latched;
    this.latched = false;
    return this.reported;
  }

  reset(): void {
    this.held = this.latched = this.repress = this.reported = false;
    this.order = 0;
  }
}

/** Opposing pair: the most recently pressed side wins. */
export class Axis {
  value = 0;
  constructor(
    readonly pos: Digital,
    readonly neg: Digital,
  ) {}

  direction(): -1 | 0 | 1 {
    const p = this.pos.take();
    const n = this.neg.take();
    if (p && n) return this.pos.order >= this.neg.order ? 1 : -1;
    return p ? 1 : n ? -1 : 0;
  }
}

interface TargetLike {
  tagName?: string;
  isContentEditable?: boolean;
  getAttribute?(name: string): string | null;
}

const EDITABLE_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);
const EDITABLE_ROLES = new Set(['slider', 'textbox', 'spinbutton', 'combobox', 'searchbox']);

/** True when a key event belongs to a form control or slider. */
export function isEditableTarget(e: { target?: unknown; composedPath?(): unknown[] }): boolean {
  const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
  const el = (path[0] ?? e.target) as TargetLike | null | undefined;
  if (!el) return false;
  if (el.isContentEditable) return true;
  if (typeof el.tagName === 'string' && EDITABLE_TAGS.has(el.tagName.toUpperCase())) return true;
  const role = typeof el.getAttribute === 'function' ? el.getAttribute('role') : null;
  return !!role && EDITABLE_ROLES.has(role);
}
