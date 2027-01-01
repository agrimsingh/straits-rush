/** Drawn racer badges: graphic busts in livery colours on a 200×200 grid. */
import type { RacerInfo } from '../core/catalog';
import { ci, dark, el, g, light, ln, mirror, op, p, rc } from './paint';

type Pal = RacerInfo['palette'] & { c: string };
const INK = '#14191D';
const eye = (x: number, y: number, r = 5, c = INK) => ci(x, y, r, c) + ci(x - r * 0.3, y - r * 0.35, r * 0.32, '#fff', op(0.85));
const shoulders = (c: string, w = 64, y = 146) => p(`M${94 - w} 240V${y + 40}C${94 - w} ${y + 10} 80 ${y} 100 ${y - 2}S${106 + w} ${y + 10} ${106 + w} ${y + 40}V240z`, c)
  + p(`M112 ${y}c22 3 ${w - 6} 14 ${w - 6} 40V240h-36c-4-44-12-76-${w - 42}-${240 - y}z`, dark(c, 0.28));

function bust(k: Pal, o: { shell: string; visor: string; vc: string; deco?: string; back?: string; yoke: string; w?: number }) {
  return (o.back ?? '') + shoulders(k.c, o.w ?? 62) + o.yoke
    + rc(80, 120, 40, 34, INK, 6) + p(o.shell, k.c)
    + p('M124 40c22 10 32 30 32 56 0 30-14 44-40 48 14-30 18-70 8-104z', '#000', op(0.16))
    + (o.deco ?? '')
    + p(o.visor, INK) + g('translate(100 92) scale(.94 .86) translate(-100 -92)', p(o.visor, o.vc))
    + p('M66 84l14-4-10 22H60z', '#fff', op(0.35)) + p('M84 80l5 0-11 22h-4z', '#fff', op(0.2))
    + ln('M66 58c8-12 20-18 32-18', '#fff', 5, op(0.4));
}
const SHELL = 'M100 30c36 0 58 24 58 62 0 30-8 46-26 52-20 6-44 6-64 0-18-6-26-22-26-52 0-38 22-62 58-62z';
const VISOR = 'M50 82c30-12 70-12 100 0 2 12 0 20-4 24-30 8-62 8-92 0-4-4-6-12-4-24z';
const zip = (c: string) => ln('M100 152v60', c, 3);

const DRAW: Record<string, (k: Pal) => string> = {
  mika: (k) => {
    const fur = '#6E4F38', furD = dark(fur, 0.3), cream = '#E2CDA8';
    return shoulders(k.c) + mirror(p('M40 240v-52c0-16 6-28 18-34l-4 86z', k.secondary))
      + p('M62 110c-4 24-10 40-18 52h112c-8-12-14-28-18-52z', fur)
      + p('M70 104h60c4 26 8 40 14 56H56c6-16 10-30 14-56z', cream)
      + p('M54 148c24 14 68 14 92 0l6 16c-28 16-76 16-104 0z', k.accent) + p('M112 164l22 34-24-8-6-22z', dark(k.accent, 0.12)) + ci(112, 166, 8, '#D9D3C4')
      + mirror(ci(50, 82, 11, fur) + ci(51, 83, 5, furD))
      + p('M100 42c36 0 56 20 56 50 0 28-26 44-56 44s-56-16-56-44c0-30 20-50 56-50z', fur)
      + p('M136 54c14 10 20 22 20 38 0 24-20 40-46 43 22-14 32-44 26-81z', furD, op(0.6))
      + p('M52 104c10-12 30-14 48-14s38 2 48 14c-4 20-26 32-48 32s-44-12-48-32z', cream)
      + el(86, 110, 17, 12, '#EEDDC0') + el(114, 110, 17, 12, '#EEDDC0')
      + p('M86 98c0-6 28-6 28 0 0 7-9 12-14 12s-14-5-14-12z', '#2A1D18') + el(95, 98, 5, 2, '#fff', op(0.4))
      + ln('M100 110v6M100 116c-3 4-8 5-12 3M100 116c3 4 8 5 12 3', '#5A4030', 2.4)
      + mirror(ci(78, 108, 1.4, '#8A6C50') + ci(82, 114, 1.4, '#8A6C50') + ci(88, 109, 1.4, '#8A6C50') + ln('M78 110l-34-2M80 115l-30 8', '#F5EAD6', 1.4, op(0.8)))
      + eye(76, 86, 5.6) + eye(124, 86, 5.6)
      + ln('M50 76c10-18 90-18 100 0', '#17252B', 9)
      + mirror(el(80, 62, 15, 11, '#17252B') + el(80, 62, 11, 7.5, '#35C2BE') + p('M73 60l6-4-3 8h-4z', '#fff', op(0.6))) + ln('M94 61h12', '#17252B', 5);
  },
  vela: (k) => {
    const blk = '#23252B', hi = '#3A3D46', bill = '#F1DFA6';
    return shoulders(k.c, 58, 142) + ln('M70 150l22 30v30M124 150l-32 30', k.secondary, 4) + ln('M96 180v30', '#D6A84A', 3)
      + p('M92 90c6 24 2 44-14 58 22 18 56 16 76-2-8-18-6-38 0-56z', blk) + p('M132 110c-2 16 2 30 12 40l10-6c-8-16-6-34 0-46z', hi)
      + p('M86 74c0-30 24-46 48-44 26 2 40 22 38 50-2 26-20 42-46 42-26 0-40-20-40-48z', blk) + p('M128 36c18 2 32 14 36 34-10-12-24-22-44-26z', hi)
      + p('M98 90c10 2 26 12 30 28-16 2-30-8-32-24z', '#CFC8BA')
      + p('M98 76c-34-2-66 14-86 46 22-10 50-16 90-18z', bill) + p('M12 122c22-14 54-24 88-28l2 10c-40 2-68 8-90 18z', '#C9B47C')
      + p('M12 122c6-10 14-18 22-24l2 14c-8 3-16 6-24 10z', '#3B362C')
      + p('M112 28c-30-8-66 6-78 44l-6 20c10-2 16-8 24-10 16-6 36-6 58-4 12-14 12-36 2-50z', '#F4E6BC') + p('M34 72c8-18 14-22 26-30 2 16 0 28-4 38l-28 12z', '#2B2823') + p('M62 62c16-2 34-2 50 4l-2 12c-20-2-38-2-54 2z', '#E2BE62')
      + el(120, 82, 13, 11, '#CFE3EE') + eye(119, 82, 7, '#7A2A1A') + ci(119, 82, 3.6, INK) + ci(117, 80, 1.6, '#fff');
  },
  nadia: (k) => bust(k, {
    back: p('M40 58l-8-10h136l-8 10z', k.accent) + p('M52 44h96l12 6H40z', '#4A5056'),
    yoke: p('M60 152l16-6 66 64h-22z', k.accent) + mirror(p('M34 240v-46c2-14 8-24 16-32l10 10v68z', k.secondary)),
    shell: 'M100 30l40 10 18 34v40l-18 26-40 8-40-8-18-26V74l18-34z', visor: 'M48 80h104l-2 22-30 8h-40l-30-8z', vc: '#2E8F78',
    deco: p('M92 32h16l4 48H88z', k.secondary) + mirror(ln('M46 122l26 10h24', k.secondary, 4)) + p('M84 124h32l-6 10H90z', k.accent),
  }),
  dev: (k) => bust(k, {
    w: 56, yoke: mirror(p('M36 240v-50c0-26 20-40 44-44l10 40v54z', k.secondary) + p('M70 132l22 28-18 16-14-30z', '#DCCFB4')) + ci(100, 186, 3, k.accent),
    shell: 'M100 32c38 0 58 26 58 62 0 34-22 52-58 52s-58-18-58-52c0-36 20-62 58-62z', visor: 'M54 84c24-14 68-14 92 0 4 18-6 28-22 28-12 0-14-6-24-6s-12 6-24 6c-16 0-26-10-22-28z', vc: '#D9A23A',
    deco: mirror(ln('M58 70c4-16 20-28 38-30', k.secondary, 4) + ln('M62 128c10 6 16 8 22 9', k.secondary, 3.5)) + el(100, 128, 12, 5, dark(k.c, 0.4)),
  }),
  shufen: (k) => bust(k, {
    w: 68, yoke: p('M50 240v-40l50 18 50-18v-18l-50 18-50-18z', k.secondary) + p('M60 150c-18 8-30 20-30 40l70 24 0-60z', k.secondary) + p('M140 150c18 8 30 20 30 40l-70 24v-60z', dark(k.secondary, 0.3)),
    shell: 'M100 36c42 0 64 20 64 54v22l-24 28H60l-24-28V90c0-34 22-54 64-54z', visor: 'M44 80c34-8 78-8 112 0l-4 22-52 10-52-10z', vc: '#4A3A2C',
    deco: p('M92 30h16l6 12-4 34H90l-4-34z', k.secondary) + mirror(p('M50 70l24-8-4 10-22 6z', k.secondary)) + p('M76 120h48l-8 12H84z', k.secondary) + p('M60 140h80l6 18c-30 10-62 10-92 0z', k.accent) + ln('M62 150c24 8 52 8 76 0', '#D5CFC0', 3),
  }),
  lumi: (k) => {
    const fur = '#9A9C84', furD = '#6F7360', pale = '#D3CDB8';
    return mirror(p('M84 116C64 130 30 150 8 150c14 14 10 26 4 34 14 2 16 14 14 56h70z', '#8C8A72') + ln('M80 128L14 152M70 150L16 182M60 176L30 210', furD, 3) + el(36, 166, 6, 3, pale, op(0.6)) + el(44, 190, 5, 3, pale, op(0.6)))
      + p('M68 130h64l14 110H54z', fur) + p('M66 132l34 22 34-22 12 108H54z', k.c) + p('M100 154l34-22 12 108h-46z', dark(k.c, 0.25)) + ln('M66 136l34 22 34-22M100 158v50', '#E8E4D6', 3.5)
      + mirror(p('M62 70c-12-14-8-30 2-28 10 2 16 10 18 18z', fur) + p('M66 64c-6-8-4-16 1-15 5 1 8 6 9 10z', '#6A5A50'))
      + p('M100 44c32 0 52 20 52 46 0 28-26 52-52 54-26-2-52-26-52-54 0-26 20-46 52-46z', fur)
      + p('M134 56c12 8 18 20 18 34 0 26-24 50-50 54 20-20 34-54 32-88z', furD, op(0.55))
      + p('M84 54l10-6 8 8-10 6zM104 64l12-4 2 10-12 2zM58 112l10-2 4 8-10 2zM92 70l6 0 0 8-8 0z', pale, op(0.8))
      + el(100, 118, 22, 18, '#BFB8A0')
      + mirror(el(76, 94, 17, 17, '#5C5A48') + ci(76, 94, 13, '#3A2416') + ci(76, 95, 9, '#C07A2C') + ci(76, 94, 7.5, INK) + ci(72, 89, 3.2, '#fff'))
      + p('M92 112c0-4 16-4 16 0 0 5-5 8-8 8s-8-3-8-8z', '#4A3A34') + ln('M100 120v5M94 127q6 3 12 0', '#5C4A40', 2.2);
  },
  kip: (k) => {
    const gold = '#D9952C', goldD = '#B0651C';
    return ln('M150 170c10-60 30-80 46-76M144 170c14-40 30-52 50-46', k.secondary, 12)
      + shoulders(k.c, 56, 146) + ln('M60 176l20 20M60 196l20 20M136 176l-20 20M116 196l20 20', dark(k.c, 0.3), 2.5, op(0.7))
      + p('M64 150c20 10 50 10 72-2l4 14c-24 12-56 12-80 2z', k.secondary) + ci(98, 176, 3, '#E6C15A') + ci(98, 192, 3, '#E6C15A')
      + p('M74 64l-6-28 14 10 2-26 14 20 8-28 10 28 14-22 2 28 16-12-8 32z', k.accent) + p('M74 66l70-2v-10c-24-8-48-6-70 4z', dark(k.accent, 0.2))
      + p('M72 92c-6-34 16-48 38-48 26 0 38 20 36 50 0 24 10 44 20 60l-14-2-2 12-14-6-6 10-12-8-10 10-10-10-12 6-4-10-14 0c8-20 6-44 2-64z', gold)
      + p('M128 50c12 8 18 22 18 44 0 24 10 44 20 60l-14-2-2 12-14-6-6 10-6-6c8-36 10-76 4-112z', goldD)
      + ln('M86 112l-4 26M100 110l-2 34M114 108l2 38M128 104l8 40', '#F0BE56', 3, op(0.8))
      + p('M82 84c4-12 22-12 26 2 2 14-10 22-24 20-8-6-6-14-2-22z', '#D23A36')
      + p('M84 102c-8 10-8 30 2 32 12 2 14-18 8-30z', k.accent) + el(112, 100, 6, 8, '#EFE6D6')
      + p('M84 82c-14 0-28 8-34 20 10-4 22-2 36 0z', '#C9A98A') + p('M50 102c10-6 22-8 36-8v8c-14-2-26-4-36 0z', '#9C7E64')
      + ci(96, 88, 7, '#F2B632') + ci(96, 88, 4, INK) + ci(94.5, 86.5, 1.5, '#fff');
  },
  boro: (k) => {
    const sc = '#94754F', scD = '#6A5238', rim = '#C7AA7C';
    let scales = '';
    for (let r = 0; r < 9; r++) for (let c = 0; c < 8; c++) {
      const x = 70 + c * 20 + (r % 2) * 10, y = 50 + r * 18;
      const inside = r < 4 ? x > 92 + (3 - r) * 8 && x < 150 + r * 10 : x > (r > 5 ? 50 : 80) ;
      if (inside) scales += p(`M${x - 11} ${y - 6}q11-8 22 0L${x} ${y + 12}z`, (r + c) % 3 ? sc : '#A2835A', `stroke="${rim}" stroke-width="1.6"`);
    }
    return p('M30 240c-4-50 20-70 50-110 0-50 20-90 60-90 50 0 70 50 70 110v90z', scD) + scales
      + ln('M150 44C120 90 110 150 120 210', k.c, 16) + ln('M96 150c30 10 70 8 104-8', k.c, 16) + ln('M150 44C120 90 110 150 120 210', light(k.c, 0.3), 3) + rc(108, 146, 22, 20, k.accent, 3) + rc(114, 152, 10, 8, scD, 2) + rc(150, 150, 30, 34, dark(k.c, 0.2), 5)
      + p('M136 76c-30-8-56 10-76 36-12 16-30 30-40 38 4 10 14 10 24 6 24-10 56-10 80-24 24-16 30-44 12-56z', '#B39A7C')
      + p('M136 76c-20-6-40 4-56 18 20-2 40 10 56 30 22-16 18-40 0-48z', sc) + ln('M96 88l12 10 4-14M116 100l12 12 2-16', rim, 2.5) + ln('M24 154c24-8 60-10 92-28', '#8C745A', 6)
      + el(24, 150, 8, 7, '#3E302A') + eye(78, 118, 5.5) + el(108, 112, 5, 9, '#7A6450', 'transform="rotate(30 108 112)"');
  },
  brine: (k) => {
    const sh = '#5E5638', shD = '#433D28', cl = '#C0693A', clD = '#93492A';
    return mirror(ln('M50 150l-26 24-6 50M66 160l-16 30v30', '#8E6A40', 10))
      + mirror(ln('M50 132L22 140', clD, 18) + p('M8 150c-6-30 4-60 26-70 4 14 0 26-4 36 10-4 18-12 22-22 10 20 6 44-10 54-12 8-26 8-34 2z', cl) + p('M52 96c8 20 4 42-10 52-10 6-20 8-30 4 22-10 34-30 40-56z', clD) + p('M34 80c2 8 1 14-1 20l-8-8z', '#E8C9A0'))
      + p('M36 118l-6-8 12-2-2-8 14 2c14-14 78-14 92 0l14-2-2 8 12 2-6 8c-8 30-34 52-64 52s-56-22-64-52z', sh)
      + p('M40 128c14 26 36 42 60 42s46-16 60-42c-30 16-90 16-120 0z', shD) + ln('M64 112c20-8 52-8 72 0', '#857A52', 4)
      + mirror(p('M66 100l14-4 6 72-14-4z', k.c) + ln('M73 104l6 60', light(k.c, 0.3), 2.5))
      + rc(70, 140, 60, 12, dark(k.c, 0.2), 3) + rc(93, 138, 14, 16, '#C9A64E', 2)
      + ln('M90 166l10-6 10 6', '#2A261A', 4)
      + mirror(ln('M86 108l-8-20', shD, 8) + ci(77, 86, 9, '#1A1C1E') + ci(74, 83, 3, '#fff', op(0.8)) + ln('M64 76l24 7', light(sh, 0.15), 6))
      + p('M78 92c-4-34 48-34 44 0z', light(k.secondary, 0.12)) + ln('M90 88v-12M100 88V72M110 88v-12', light(k.secondary, 0.28), 3) + rc(74, 86, 52, 12, light(k.secondary, 0.32), 5);
  },
  kilo: (k) => {
    const wh = '#DADDD8', whD = '#AEB3AE', gr = '#59606A', gD = '#2B2F35';
    return rc(84, 110, 32, 30, gD) + p('M50 136h100l14 104H36z', gr) + ln('M60 196h80M62 186h76', gD, 4) + rc(76, 150, 48, 26, gD, 4) + ln('M86 163h28', k.c, 5)
      + mirror(p('M14 140h50v100H8z', gD) + p('M10 134c4-16 52-18 60 0v44H10z', wh) + p('M10 168h60v16H10z', gD) + p('M18 160l10-14h8l-10 14zM36 160l10-14h8l-10 14z', k.c))
      + ln('M130 50l6-26', gr, 5) + ci(136, 22, 6, '#FFB21E')
      + p('M58 58l14-14h56l14 14v52l-12 12H70l-12-12z', wh) + p('M58 58l14-14h56l14 14v8H58z', k.c) + p('M128 66h14v44l-12 12h-2z', whD)
      + rc(66, 74, 68, 32, '#161A1F', 7) + p('M76 86h18v8H76zM106 86h18v8h-18z', '#FFB530') + ln('M70 80h20', '#fff', 2, op(0.2)) + rc(88, 112, 24, 4, gr, 2)
      + mirror(rc(48, 78, 10, 24, gr, 3));
  },
};

function generic(k: Pal, v: number) {
  const suit = k.c, deco = v % 2 ? k.accent : k.secondary;
  return bust(k, { yoke: zip(k.secondary) + mirror(p('M50 164l30 14v10l-34-14z', k.secondary === k.c ? k.accent : k.secondary)), shell: SHELL, visor: VISOR, vc: v % 2 ? '#3C5468' : '#55504A',
    deco: (v % 2 ? p('M84 34c10-4 22-4 32 0l-4 44H88z', k.secondary) : p('M44 114c36 10 76 10 112 0v8c-36 10-76 10-112 0z', deco)) + rc(86, 128, 28, 6, dark(suit, 0.5), 3) });
}

export function racerBody(r: RacerInfo, color = r.color): string {
  const pal = r.palette ?? { body: '#3A3F44', primary: color, secondary: '#E6E4DC', accent: '#2A2F33' };
  const k: Pal = { ...pal, c: color };
  const d = Object.hasOwn(DRAW, r.id) ? DRAW[r.id] : null;
  return d ? d(k) : generic(k, r.number || 0);
}

export function racerSvg(r: RacerInfo, color: string, hero: boolean): string {
  // Framed like the rendered portraits; the shared backdrop comes from CSS.
  return `<svg viewBox="${hero ? '10 14 180 180' : '-6 6 212 212'}" preserveAspectRatio="${hero ? 'xMidYMax meet' : 'xMidYMid slice'}" aria-hidden="true">${racerBody(r, color)}</svg>`;
}

/** Per-racer framing inside the cockpit: [x shift, y shift, scale]. */
const SIT: Record<string, [number, number, number]> = { vela: [-10, 4, 1], kip: [-8, 8, 1], boro: [-6, 0, 0.95], brine: [-6, -30, 1.1], kilo: [0, 4, 1.02] };
let clipN = 0;

/** Bust cropped to a seated torso, with coordinates still on the 200 grid. */
export function seatedRacer(r: RacerInfo): string {
  const [dx, dy, k] = SIT[r.id] ?? [0, 0, 1], id = 'srseat' + ++clipN;
  const body = r.id === 'kip' ? racerBody(r).replace(/^<path[^>]*\/>/, '') : racerBody(r);
  const shape = r.id === 'brine' ? 'M-20 -40H220V200H-20z' : r.id === 'lumi' || r.id === 'kilo' ? 'M-60 -60H260V124H170Q160 200 150 230H50Q40 200 30 124H-60z' : 'M-60 -60H260V122H166Q160 180 150 230H50Q40 180 34 122H-60z';
  return g(`translate(${dx} ${dy}) translate(100 190) scale(${k}) translate(-100 -190)`, `<clipPath id="${id}"><path d="${shape}"/></clipPath><g clip-path="url(#${id})">${body}</g>`);
}
export function sleeve(r: RacerInfo): string {
  if (r.id === 'boro') return '#8C755A';
  if (r.id === 'kilo') return '#59606A';
  if (r.id === 'dev') return r.palette.secondary;
  if (r.id === 'lumi') return '#8C8A72';
  return r.palette?.primary && r.reserve ? r.palette.primary : r.color;
}
