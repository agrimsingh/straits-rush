const CSS = `
.bb-hud{position:absolute;inset:0;pointer-events:none;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color:#fff;z-index:5;transition:opacity .4s}
.bb-top{position:absolute;left:50%;top:20px;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:8px}
.bb-card{min-width:280px;padding:10px 18px 12px;border-radius:12px;background:rgba(14,18,22,.6);box-shadow:0 4px 18px rgba(0,0,0,.22);text-align:center}
.bb-kicker{font-size:11px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#f2c14e}
.bb-title{font-size:21px;font-weight:650;margin:2px 0 1px;white-space:nowrap}
.bb-sub{font-size:13px;opacity:.85;font-variant-numeric:tabular-nums;white-space:nowrap;min-height:17px}
.bb-line{display:flex;align-items:center;margin:10px 6px 0}
.bb-dot{width:9px;height:9px;border-radius:50%;border:2px solid rgba(255,255,255,.7);box-sizing:border-box;flex:none}
.bb-dot.on{background:#f2c14e;border-color:#f2c14e;transform:scale(1.3)}
.bb-dot.req{background:#6fd08c;border-color:#6fd08c}
.bb-seg{flex:1;height:2px;min-width:22px;background:rgba(255,255,255,.28);position:relative}
.bb-seg i{position:absolute;left:0;top:0;bottom:0;background:#f2c14e}
.bb-keys{position:absolute;left:50%;bottom:18px;transform:translateX(-50%);display:flex;flex-wrap:wrap;justify-content:center;width:max-content;max-width:min(900px,62vw);gap:4px 14px;padding:5px 12px;border-radius:10px;background:rgba(14,18,22,.45);white-space:nowrap;font-size:12.5px;font-weight:500;text-shadow:0 1px 3px rgba(0,0,0,.8);transition:opacity .6s}
.bb-keys div{display:flex;align-items:center;gap:8px}
.bb-keys b{display:inline-flex;align-items:center;justify-content:center;min-width:22px;height:22px;padding:0 7px;box-sizing:border-box;border-radius:6px;background:#f4f1ea;color:#16191c;font-size:11.5px;opacity:.88;text-shadow:none}
`;

export interface HudState { kicker: string; title: string; sub: string; stops: number; at: number; fill: number; requested: boolean }

/** Small status card and control hints shown aboard. */
export class RideHud {
  private root = document.createElement('div');
  private style = document.createElement('style');
  private shade = document.createElement('div'); private shaded = 0;
  private kicker: HTMLElement; private title: HTMLElement; private sub: HTMLElement; private line: HTMLElement; private keys: HTMLElement;
  private sig = ''; private keySig = ''; private shown = false;

  constructor(parent: HTMLElement) {
    this.style.textContent = CSS; document.head.appendChild(this.style);
    this.root.className = 'bb-hud'; this.root.style.display = 'none';
    const el = (cls: string, p: HTMLElement) => { const d = document.createElement('div'); d.className = cls; p.appendChild(d); return d; };
    const top = el('bb-top', this.root), card = el('bb-card', top);
    this.kicker = el('bb-kicker', card); this.title = el('bb-title', card); this.sub = el('bb-sub', card); this.line = el('bb-line', card);
    this.keys = el('bb-keys', this.root);
    parent.appendChild(this.root);
    // Outside the UI root, like the explorer's own veil, so it covers the view with the HUD hidden.
    this.shade.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;z-index:4;display:none';
    document.body.appendChild(this.shade);
  }

  veil(a: number) { if (a === this.shaded) return; this.shaded = a; this.shade.style.display = a > 0.001 ? '' : 'none'; this.shade.style.opacity = a.toFixed(3); }

  show(on: boolean) { if (on !== this.shown) { this.shown = on; this.root.style.display = on ? '' : 'none'; } }

  set(s: HudState) {
    const fill = Math.round(s.fill * 50);
    const sig = `${s.kicker}|${s.title}|${s.sub}|${s.stops}|${s.at}|${fill}|${s.requested}`;
    if (sig === this.sig) return;
    this.sig = sig;
    this.kicker.textContent = s.kicker; this.title.textContent = s.title; this.sub.textContent = s.sub;
    const kids: HTMLElement[] = [];
    for (let i = 0; i < s.stops; i++) {
      if (i) {
        const seg = document.createElement('div'); seg.className = 'bb-seg';
        if (i === s.at) { const f = document.createElement('i'); f.style.width = `${fill * 2}%`; seg.appendChild(f); }
        kids.push(seg);
      }
      const d = document.createElement('div'); d.className = 'bb-dot' + (i === s.at ? (s.requested ? ' on req' : ' on') : '');
      kids.push(d);
    }
    this.line.replaceChildren(...kids);
  }

  setKeys(pad: boolean, alpha: number, skip: string) {
    const sig = pad + skip;
    if (sig !== this.keySig) {
      this.keySig = sig;
      const rows = pad
        ? [['Right stick', 'Look around'], ['Left stick ↑↓', 'Speed'], ['Left stick ←→', 'Change view'], ...(skip ? [['X', skip]] : [])]
        : [['Mouse / IJKL', 'Look around'], ['W / S', 'Speed'], ['A / D', 'Change view'], ...(skip ? [['Space', skip]] : [])];
      this.keys.replaceChildren(...rows.map(([k, t]) => { const d = document.createElement('div'), b = document.createElement('b'); b.textContent = k; d.append(b, t); return d; }));
    }
    const a = alpha.toFixed(1);
    if (this.keys.style.opacity !== a) this.keys.style.opacity = a;
  }

  dispose() { this.root.remove(); this.shade.remove(); this.style.remove(); }
}
