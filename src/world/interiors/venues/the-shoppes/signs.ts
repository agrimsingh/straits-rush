import { Atlas, fitText, type Rect } from '../../kit/atlas';

export const FONTS = {
  serif: '"Didot","Bodoni 72","Baskerville","Times New Roman",Georgia,serif',
  sans: '"Futura","Avenir Next","Century Gothic","Helvetica Neue",Arial,sans-serif',
  grotesk: '"Helvetica Neue",Helvetica,Arial,sans-serif',
  script: '"Snell Roundhand","Brush Script MT","Apple Chancery",cursive',
} as const;
export type FontKind = keyof typeof FONTS;

export interface Label { rect: Rect; aspect: number }

/** Lettering and panel atlas. Without a DOM it returns placeholder rects. */
export class Signs {
  private atlas: Atlas | null;
  private cache = new Map<string, Label>();
  constructor() { this.atlas = typeof document === 'undefined' ? null : new Atlas(2048, 3072); }

  /** Cut-out lettering in plain text. */
  text(str: string, font: FontKind = 'serif', weight = 500, track = 0.12): Label {
    const key = `t${str}|${font}|${weight}|${track}`;
    const hit = this.cache.get(key); if (hit) return hit;
    const H = 64, size = 62, set = (g: CanvasRenderingContext2D, s: number) => {
      g.font = `${font === 'script' ? 'italic ' : ''}${weight} ${s}px ${FONTS[font]}`;
      (g as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${(s * track).toFixed(1)}px`;
    };
    let w = str.length * 40;
    if (this.atlas) { set(this.atlas.g, size); w = Math.min(1000, Math.ceil(this.atlas.g.measureText(str).width + 16)); }
    const rect = this.atlas?.draw(w, H, (g) => {
      set(g, size);
      const m = g.measureText(str).width; if (m > w - 16) set(g, (size * (w - 16)) / m);
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(str, w / 2 + 2, H / 2 + 4, w - 10);
    }) ?? [0, 0, 1, 1];
    const l = { rect, aspect: w / H }; this.cache.set(key, l); return l;
  }

  panel(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): Label {
    const hit = this.cache.get(key); if (hit) return hit;
    const l = { rect: this.atlas?.draw(w, h, draw) ?? ([0, 0, 1, 1] as Rect), aspect: w / h };
    this.cache.set(key, l); return l;
  }

  wayfinding(lines: string[]) {
    return this.panel('w' + lines.join(), 512, 128, (g, w, h) => {
      g.fillStyle = '#3a2f27'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#b89a6a'; g.fillRect(0, h - 6, w, 6);
      g.fillStyle = '#efe6d6';
      lines.forEach((s, i) => fitText(g, s, 28, (h * (i + 0.5)) / lines.length, w - 56, lines.length > 1 ? 32 : 44, FONTS.sans, 500, 'left'));
    });
  }

  texture(aniso: number) { return this.atlas?.texture(aniso) ?? null; }
}
