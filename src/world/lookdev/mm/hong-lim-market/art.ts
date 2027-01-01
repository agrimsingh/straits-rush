// Painted artwork for the Hong Lim Market front, drawn into free space of the Hokien atlas.
import { Rng } from '../../stretch/dress/geo';

type Ctx = CanvasRenderingContext2D;
export type Art = [string, number, number, number, number, (g: Ctx, w: number, h: number) => void];

const CJK = '"PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", "Microsoft YaHei", sans-serif';
/** The market's Chinese name, one character to a disc. */
const NAME = [...'芳林巴刹与熟食中心'];

/** One culm laid on its side: internodes that brighten toward their middle, with a dark and a pale ring at each node. */
function culm(seed: number) {
  return (g: Ctx, w: number, h: number) => {
    const r = new Rng(seed);
    let x = -r.r(0, 40);
    while (x < w) {
      const L = r.r(44, 62), k = r.r(0.88, 1.08);
      const c = (R: number, G: number, B: number) => `rgb(${Math.round(R * k)},${Math.round(G * k)},${Math.round(B * k)})`;
      const gr = g.createLinearGradient(x, 0, x + L, 0);
      gr.addColorStop(0, c(34, 112, 64)); gr.addColorStop(0.3, c(52, 150, 84)); gr.addColorStop(0.55, c(70, 168, 94));
      gr.addColorStop(0.8, c(50, 146, 82)); gr.addColorStop(1, c(32, 108, 62));
      g.fillStyle = gr; g.fillRect(x, 0, L + 1, h);
      g.fillStyle = c(120, 180, 130); g.fillRect(x - 1, 0, 3, h);
      g.fillStyle = c(22, 80, 48); g.fillRect(x + 2, 0, 4, h);
      x += L;
    }
    // Faint lengthwise fibres.
    for (let i = 0; i < 40; i++) {
      g.fillStyle = r.p(0.5) ? 'rgba(10,50,30,0.18)' : 'rgba(190,240,170,0.12)';
      g.fillRect(r.r(0, w), r.r(0, h), r.r(20, 90), r.r(1, 3));
    }
  };
}

export const MARKET_ART: Art[] = [
  ['hl-name', 0, 1672, 1024, 72, (g, w, h) => {
    g.fillStyle = '#e4e4e2'; g.fillRect(0, 0, w, h);
    g.font = '900 60px "Arial Black", "Helvetica Neue", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const t = 'HONG LIM MARKET & FOOD CENTRE', k = (w - 24) / g.measureText(t).width;
    g.translate(w / 2, h / 2 + 3); g.scale(k, 1);
    g.fillStyle = 'rgba(60,40,30,0.45)'; g.fillText(t, 3, 4);
    g.fillStyle = '#8a3c1c'; g.fillText(t, 1.5, 2);
    g.fillStyle = '#dc6a36'; g.fillText(t, 0, 0);
  }],
  ...NAME.map((t, i): Art => ['hl-disc', i * 100, 1750, 96, 96, (g, w, h) => {
    const gr = g.createRadialGradient(w * 0.45, h * 0.4, 4, w / 2, h / 2, w / 2);
    gr.addColorStop(0, '#d2d3d6'); gr.addColorStop(0.8, '#c2c3c8'); gr.addColorStop(1, '#a4a5aa');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.font = `bold 58px ${CJK}`; g.fillStyle = '#d8604c'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.translate(w / 2, h / 2 + 2); g.scale(1.12, 0.95); g.fillText(t, 0, 0);
  }]),
  ['hl-block', 904, 1750, 116, 76, (g, w, h) => {
    g.fillStyle = '#2c48a8'; g.fillRect(0, 0, w, h);
    g.font = 'bold 46px "Helvetica Neue", Arial, sans-serif'; g.fillStyle = '#f0f0f0'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('531A', w / 2, h / 2 + 2, w - 12);
  }],
  ...[3, 11, 29, 47].map((s, i): Art => ['hl-culm', 0, 1852 + i * 48, 1024, 44, culm(s)]),
];
