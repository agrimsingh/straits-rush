/** Canvas colours mixed from the shared --sr-* tokens. */
type RGB = [number, number, number];
const FALLBACK = { ink: '#0C1B21', deep: '#12343D', channel: '#0FA3A0', beacon: '#FFB21E', coral: '#FF6A4D', sail: '#F3EDE1', mist: '#9FB3B5', canopy: '#3F8F5A', gain: '#5BD39A', loss: '#FF6A4D' };
type Tok = keyof typeof FALLBACK;

let probe: CanvasRenderingContext2D | null = null;
function rgb(css: string, fb: string): RGB {
  let v = css.trim() || fb;
  if (!/^#[0-9a-f]{6}$/i.test(v) && typeof document !== 'undefined') {
    probe ??= document.createElement('canvas').getContext('2d');
    if (probe) { probe.fillStyle = fb; probe.fillStyle = v; v = String(probe.fillStyle); }
  }
  const m = /^#([0-9a-f]{6})$/i.exec(v) ?? /^#([0-9a-f]{6})$/i.exec(fb)!;
  const n = parseInt(m[1], 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const css = (c: RGB, a = 1) => (a >= 1 ? `rgb(${c.map(Math.round).join(',')})` : `rgba(${c.map(Math.round).join(',')},${a})`);

export function makePalette(read: (k: Tok) => string = (k) => FALLBACK[k], o: { contrast?: boolean; safe?: boolean; ui?: string; display?: string; mono?: string } = {}) {
  const T = {} as Record<Tok, RGB>;
  for (const k of Object.keys(FALLBACK) as Tok[]) T[k] = rgb(read(k), FALLBACK[k]);
  const hc = !!o.contrast, black: RGB = [0, 0, 0];
  const ink = hc ? mix(T.ink, black, 0.6) : T.ink;
  const land = mix(mix(ink, T.deep, 0.62), T.mist, hc ? 0.02 : 0.07);
  const water = mix(mix(ink, T.deep, 0.45), T.channel, hc ? 0.12 : 0.2);
  const park = mix(mix(land, T.canopy, hc ? 0.5 : 0.42), ink, 0.12);
  const b0 = mix(land, T.mist, hc ? 0.3 : 0.11), b1 = mix(mix(T.deep, T.mist, 0.5), T.sail, hc ? 0.4 : 0.1);
  const road = (t: number) => css(mix(land, T.sail, hc ? Math.min(1, t + 0.3) : t));
  const tracks = o.safe ? ['#56B4E9', '#E69F00', '#F0E442', '#CC79A7', '#009E73', '#FFFFFF'] : [css(T.beacon), css(T.coral), css(mix(T.channel, T.sail, 0.3)), css(T.gain), css(mix(T.coral, T.sail, 0.5)), css(T.sail)];
  return {
    ink: css(ink), deep: css(T.deep), channel: css(T.channel), beacon: css(T.beacon), coral: css(T.coral), sail: css(T.sail), mist: css(T.mist), canopy: css(T.canopy), gain: css(T.gain),
    contrast: hc, safe: !!o.safe,
    land: css(land), water: css(water), shore: css(mix(water, mix(T.channel, T.sail, 0.5), 0.55), 0.1), coast: css(mix(water, T.channel, 0.6), 0.7),
    grid: css(T.mist, 0.06),
    park: css(park), parkEdge: css(mix(park, T.gain, 0.35), 0.5),
    blocks: [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => css(mix(b0, b1, t))),
    blockSide: [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => css(mix(mix(b0, b1, t), ink, 0.55))),
    blockEdge: css(ink, 0.5), shadow: css(mix(ink, black, 0.5), 0.32),
    siteFill: css(mix(b1, T.beacon, 0.22)),
    casing: css(mix(ink, land, 0.4), 0.85),
    roads: ['', road(0.2), road(0.28), road(0.38), road(0.48), css(mix(mix(land, T.sail, 0.5), T.beacon, 0.18)), css(mix(mix(land, T.sail, 0.55), T.beacon, 0.3))],
    fade: css(ink, 0.55), fadeSolid: [ink[0], ink[1], ink[2]].map(Math.round).join(','),
    halo: css(ink, hc ? 1 : 0.88),
    district: css(mix(T.sail, T.mist, 0.45), hc ? 1 : 0.7), street: css(mix(T.sail, T.mist, 0.2)), waterText: css(mix(T.channel, T.sail, 0.45), 0.85),
    glow: css(T.beacon, 0.22), route: css(T.beacon), tracks,
    kinds: { track: css(T.beacon), mrt: css(T.sail), landmark: css(mix(T.channel, T.sail, 0.12)), errand: css(T.coral), collectible: css(T.gain), interior: css(mix(T.coral, T.beacon, 0.5)), transit: css(T.sail), custom: css(T.mist) } as Record<string, string>,
    place: css(mix(T.gain, T.sail, 0.1)),
    diagram: css(mix(ink, T.deep, 0.35)),
    ui: o.ui || 'Figtree, system-ui, sans-serif', display: o.display || 'Anybody, sans-serif', mono: o.mono || 'monospace',
  };
}
export type Palette = ReturnType<typeof makePalette>;

export function paletteOf(root: HTMLElement): Palette {
  const s = getComputedStyle(root);
  return makePalette((k) => s.getPropertyValue(`--sr-${k}`), { contrast: root.classList.contains('high-contrast'), safe: root.classList.contains('color-safe'), ui: s.getPropertyValue('--font-ui').trim(), display: s.getPropertyValue('--font-display').trim(), mono: s.getPropertyValue('--font-mono').trim() });
}
