/** Drawn kart profiles on a 320×180 grid, nose to the left. */
import { ci, dark, el, f1, g, light, ln, op, p, rc } from './paint';

type Paint = { a: string; b: string; t: string };
const TYRE = '#171B1F', CARBON = '#262C32';

function wheel(x: number, y: number, r: number, rim: string, chunky = false) {
  let s = ci(x, y, r + 3, '#0B1014') + ci(x, y, r, TYRE) + ci(x, y, r * 0.62, dark(rim, 0.25)) + ci(x, y, r * 0.5, CARBON);
  for (let i = 0; i < 5; i++) {
    const a = i * 1.2566 + 0.3, c = Math.cos(a), n = Math.sin(a);
    s += ln(`M${f1(x + c * r * 0.15)} ${f1(y + n * r * 0.15)}L${f1(x + c * r * 0.55)} ${f1(y + n * r * 0.55)}`, light(rim, 0.2), r * 0.14);
    if (chunky) for (const d of [0, 0.6]) s += ln(`M${f1(x + Math.cos(a + d) * r * 0.8)} ${f1(y + Math.sin(a + d) * r * 0.8)}L${f1(x + Math.cos(a + d) * r * 0.95)} ${f1(y + Math.sin(a + d) * r * 0.95)}`, '#343B42', r * 0.16);
  }
  return s + ci(x, y, r * 0.18, light(rim, 0.3)) + ln(`M${f1(x - r * 0.7)} ${f1(y - r * 0.45)}A${r * 0.84} ${r * 0.84} 0 0 1 ${f1(x - r * 0.1)} ${f1(y - r * 0.83)}`, '#4A535B', 2.5);
}
const cockpit = () => p('M196 112l14-58c2-8 18-8 18 2l-8 58z', '#2E353C') + p('M200 108l11-50h6l-8 52z', '#414A53') + ln('M128 108l14-22M134 80l14 12', CARBON, 5);
const seatBack = p('M196 120l14-46c2-6 12-4 11 3l-9 43z', '#3A434C');
function rider(b: Rider) {
  const limb = 'M197 95C192 108 172 108 156 97';
  const arm = b.arm ? ln(limb, '#10161A', 13, op(0.8)) + ln(limb, b.arm, 9.5) + ln('M193 94C189 103 176 104 164 99', light(b.arm, 0.3), 2.5) + ci(154, 96, 6.5, '#15191D', 'stroke="#59636C" stroke-width="1.2"') : '';
  return seatBack + g('translate(143 30) scale(.38 .4)', b.bust) + ln('M132 116l20-21', '#59636C', 4) + ln('M147 86l11 18', '#8A949C', 4.5) + ln('M147 86l11 18', '#1B2025', 3) + arm;
}
export interface Rider { bust: string; arm: string }
const lamp = (x: number, y: number) => rc(x, y, 6, 10, '#FF4A3D', 2);

type Draw = (c: Paint) => { back: string; body: string; front?: string; big?: boolean };
const rep = (n: number, f: (i: number) => string) => Array.from({ length: n }, (_, i) => f(i)).join('');

const KARTS: Record<string, Draw> = {
  quayside: ({ a, b, t }) => ({
    back: p('M214 110c10-22 50-24 76-8l4 20H214z', dark(b, 0.15)),
    body: p('M22 126c0-16 24-28 60-30l52 2c14 14 70 14 86 2 36-4 76 4 80 22 0 14-12 18-30 18H44c-14 0-22-4-22-14z', a)
      + p('M26 132h270c-4 6-14 8-26 8H44c-8 0-14-2-18-8z', dark(a, 0.35)) + p('M60 104c20-8 50-8 74-6l8 10H70z', b) + ln('M28 124h268', t, 3.5)
      + el(36, 116, 7, 9, t) + el(35, 116, 5, 7, '#FFF1C2') + lamp(296, 116),
    front: ln('M50 134a30 30 0 0 1 58 2M220 130a34 34 0 0 1 64 0', a, 8) + ln('M56 124a26 30 0 0 1 20-10', light(a, 0.4), 2.5),
  }),
  breezeblock: ({ a, b, t }) => ({
    back: ln('M226 112l14-52h28l18 52M240 60l30 50', t, 6),
    body: rc(40, 124, 240, 12, CARBON, 4) + ln('M60 128l40-30h36l20 30M222 128l10-26h40l14 26', t, 5)
      + p('M28 130l16-26h86l8 30H36z', a) + p('M118 108h108v28H112z', a) + p('M118 108h108v7H118zM44 104h86l2 6H41z', b)
      + rep(6, (i) => p(`M${132 + i * 16} 118l7 8-7 8-7-8z`, dark(a, 0.6))) + rep(4, (i) => ci(56 + i * 16, 122, 5, dark(a, 0.6))) + lamp(283, 116),
  }),
  'channel-gt': ({ a, b, t }) => ({
    back: p('M210 112l40-34 40-12 6 46z', dark(a, 0.3)),
    body: p('M10 136l110-34 30 10h50l30-22h66l8 40-14 10H20z', a) + p('M10 136l110-34 20 8-110 26z', light(a, 0.18))
      + p('M104 118h104l-14 16H92z', '#10151A') + p('M40 132l170-6-4 6-166 4z', b) + p('M226 100l40-24 30-6 6 32z', a) + p('M272 78l20-4 1 6-22 4z', b) + p('M300 112h5v16h-5z', '#FF4A3D'),
  }),
  tongkang: ({ a, b, t }) => ({
    back: p('M232 112V80h54v32z', b) + p('M226 82c4-12 62-12 68 0z', '#D8C7A2') + rep(3, (i) => rc(239 + i * 15, 90, 10, 12, dark(b, 0.4), 2)),
    body: p('M18 92c20 4 40 14 70 16h200l12-8-6 26c-6 12-20 16-40 16H70c-30-4-46-22-52-50z', a)
      + ln('M30 110c20 8 40 12 70 12h194M44 126c14 6 30 8 56 8h190', dark(a, 0.35), 2.5) + ln('M20 96c20 6 40 14 70 16h208', b, 8) + ln('M30 106c20 6 40 12 70 12h196', t, 2.5)
      + rep(5, (i) => ci(120 + i * 22, 127, 2.2, t)) + lamp(294, 114),
  }),
  louvre: ({ a, b, t }) => ({
    back: ln('M222 116V92a26 26 0 0 1 52 0v24', t, 9) + ln('M222 116V92a26 26 0 0 1 52 0v24', dark(t, 0.25), 3),
    body: p('M20 134c6-16 50-30 104-32l22 12h70l20-10h54l6 32-10 4H28z', a) + p('M24 128c14-14 52-24 96-26l6 6c-40 2-72 10-90 22z', light(a, 0.2))
      + p('M112 108h104l-8 30h-104z', b) + rep(5, (i) => ln(`M${116 - i * 1.5} ${114 + i * 5}h${94 - i * 0.5}`, dark(b, 0.45), 2.6)) + ln('M114 108h102', t, 3) + lamp(291, 114),
  }),
  hauler: ({ a, b, t }) => ({
    back: p('M226 112V62h60v50h-11V73h-38v39z', b) + ln('M240 74l32 32', light(b, 0.3), 3) + rc(247, 54, 18, 9, '#FFB21E', 2),
    body: p('M24 100h104l10 8h164v30H24z', a) + rep(16, (i) => ln(`M${40 + i * 17} ${i < 6 ? 106 : 114}v${i < 6 ? 26 : 18}`, dark(a, 0.3), 5))
      + rc(24, 132, 278, 10, b) + rc(24, 100, 12, 12, t) + rc(290, 108, 12, 12, t) + rc(116, 100, 12, 12, t)
      + p('M128 116h70v12h-70z', b) + rep(4, (i) => p(`M${134 + i * 16} 128l8-12h7l-8 12z`, '#F0C040')) + lamp(298, 122),
    big: true,
  }),
};

/** Profile art body, 320×180. */
export function kartBody(id: string, c: Paint, who?: Rider | null): string {
  const k = (Object.hasOwn(KARTS, id) ? KARTS[id] : KARTS.quayside)(c);
  const r1 = k.big ? 27 : 23, r2 = k.big ? 30 : 26;
  return el(160, 166, 150, 9, '#000', op(0.4)) + k.back + (who ? rider(who) + rc(100, 124, 130, 12, CARBON) : cockpit()) + k.body
    + wheel(78, 164 - r1, r1, c.t, k.big) + wheel(252, 164 - r2, r2, c.t, k.big) + (k.front ?? '');
}

export function kartSvg(id: string, c: Paint, hero: boolean, who?: Rider | null): string {
  return `<svg viewBox="${who ? '0 22 320 158' : '-6 30 332 152'}" preserveAspectRatio="${hero ? 'xMidYMax' : 'xMidYMid'} meet" aria-hidden="true">${kartBody(id, c, who)}</svg>`;
}
