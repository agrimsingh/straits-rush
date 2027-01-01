const CSS = `
.ex-hud{position:absolute;inset:0;pointer-events:none;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color:#fff;z-index:5}
.ex-dot{position:absolute;left:50%;top:50%;width:4px;height:4px;margin:-2px;border-radius:50%;background:rgba(255,255,255,.75);box-shadow:0 0 0 1px rgba(0,0,0,.35)}
.ex-prompt{position:absolute;left:50%;bottom:17%;transform:translateX(-50%);display:flex;align-items:center;gap:10px;padding:8px 16px 8px 9px;border-radius:999px;background:rgba(14,18,22,.62);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);font-size:16px;font-weight:600;letter-spacing:.01em;white-space:nowrap;box-shadow:0 4px 18px rgba(0,0,0,.25)}
.ex-key{display:inline-flex;align-items:center;justify-content:center;min-width:26px;height:26px;padding:0 7px;box-sizing:border-box;border-radius:7px;background:#f4f1ea;color:#16191c;font-size:13px;font-weight:700}
.ex-hints{position:absolute;left:24px;bottom:22px;display:flex;flex-direction:column;align-items:flex-start;gap:6px;font-size:13px;font-weight:500;text-shadow:0 1px 3px rgba(0,0,0,.8)}
.ex-hints div{display:flex;align-items:center;gap:8px;padding:3px 10px 3px 3px;border-radius:8px;background:rgba(14,18,22,.5)}
.ex-hints .ex-key{min-width:22px;height:22px;font-size:11.5px;border-radius:6px;opacity:.88;text-shadow:none}
.ex-note{position:absolute;left:50%;top:14%;transform:translateX(-50%);padding:8px 18px;border-radius:10px;background:rgba(14,18,22,.55);font-size:16px;font-weight:600;white-space:nowrap}
`;

export type Hint = [key: string, label: string];

export class ExploreHud {
  private root: HTMLDivElement;
  private style: HTMLStyleElement;
  private dot: HTMLDivElement;
  private prompt: HTMLDivElement;
  private hints: HTMLDivElement;
  private note: HTMLDivElement;
  private veil: HTMLDivElement;
  private sig = { p: '', h: '', n: '' };

  constructor(ui: HTMLElement) {
    this.style = document.createElement('style'); this.style.textContent = CSS; document.head.appendChild(this.style);
    const div = (cls: string, parent: HTMLElement) => { const d = document.createElement('div'); d.className = cls; parent.appendChild(d); return d; };
    this.root = div('ex-hud', ui);
    this.dot = div('ex-dot', this.root); this.prompt = div('ex-prompt', this.root);
    this.hints = div('ex-hints', this.root); this.note = div('ex-note', this.root);
    // The veil sits outside the UI root so transitions still cover the view with the HUD hidden.
    this.veil = div('ex-veil', document.body);
    this.veil.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;z-index:4;display:none';
  }

  private row(el: HTMLElement, [key, label]: Hint) {
    const k = document.createElement('span'); k.className = 'ex-key'; k.textContent = key;
    const t = document.createElement('span'); t.textContent = label;
    el.append(k, t);
  }

  show(on: boolean) { this.root.style.display = on ? '' : 'none'; }
  setDot(on: boolean) { this.dot.style.display = on ? '' : 'none'; }
  setPrompt(h: Hint | null) {
    const s = h ? h.join('\n') : '';
    if (s === this.sig.p && this.prompt.style.display) return;
    this.sig.p = s; this.prompt.replaceChildren(); this.prompt.style.display = h ? 'flex' : 'none';
    if (h) this.row(this.prompt, h);
  }
  setHints(list: Hint[], alpha: number) {
    const s = list.join('\n');
    if (s !== this.sig.h) {
      this.sig.h = s; this.hints.replaceChildren();
      for (const h of list) { const d = document.createElement('div'); this.row(d, h); this.hints.appendChild(d); }
    }
    this.hints.style.opacity = alpha.toFixed(2);
  }
  setNote(text: string, alpha: number) {
    if (text !== this.sig.n) { this.sig.n = text; this.note.textContent = text; }
    this.note.style.display = text && alpha > 0 ? '' : 'none';
    this.note.style.opacity = alpha.toFixed(2);
  }
  setVeil(a: number) {
    this.veil.style.display = a > 0.001 ? '' : 'none';
    this.veil.style.opacity = a.toFixed(3);
  }
  dispose() { this.root.remove(); this.veil.remove(); this.style.remove(); }
}
