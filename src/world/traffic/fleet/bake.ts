/** Turns model definitions into atlas texels, table rows and geometry. */
import { Atlas } from './atlas';
import { DATA_W } from './layout';
import { ALT_REACH, Wrap, type ModelDef } from './spec';

export function bakeModel(def: ModelDef, row: number, data: Float32Array, atlas: Atlas) {
  const put = (i: number, a: ArrayLike<number>) => data.set(a, (row * DATA_W + i) * 4);
  put(0, [def.L, def.W, def.H, def.twoWheeler ? -1 : def.pivot ?? 0.5]);
  def.wheels.forEach((w, i) => put(11 + i, [w.x, w.y, w.z, w.steer ? w.r : -w.r]));
  const c = def.cabin;
  if (c) { put(6, [c.halfW, c.dash, c.seat, c.rear]); put(7, [c.end, c.belt, c.roof, c.kind]); put(8, [c.extra ?? 0, c.deck2 ?? 0, c.floor ?? 0, 0]); }
  put(10, [def.lampGain ?? 1, def.backShear ?? 0, def.grilleStyle ?? 0, def.alt?.grilleStyle ?? def.grilleStyle ?? 0]);
  def.cuts?.forEach((l, k) => l.forEach((b, i) => put(28 + k * 6 + i, b)));
  put(27, [def.cuts ? 1 : 0, def.lettering?.length ?? 0, 0, def.fineSeams ?? 0]);
  def.lettering?.forEach(([pl, u, v, w, h, st], i) => { put(40 + i * 2, [u, v, w, h]); put(41 + i * 2, [pl, st, 0, 0]); });
  put(17, [...(def.tailZone ?? [0, 0, 99]), def.tailBoost?.[0] ?? 0]);
  put(4, [...(def.alt?.tailZone ?? def.tailZone ?? [0, 0, 99]), def.tailBoost?.[def.alt ? 1 : 0] ?? 0]);
  def.doorways?.forEach((d, i) => put(19 + i, d));
  if (def.crease) put(23, def.crease);
  def.lampCore?.forEach((l, i) => put(59 + i, l));
  if (def.backPane) put(63, def.backPane);
  const hasCab = !!def.hull?.hasCab;
  put(18, [def.topCut ?? 0.8, def.cabCut ?? 0.3, def.matte ?? 0.5, hasCab ? 0 : 1]);
  const none = [9, 9, 9, 9];
  put(21, def.grille ?? none); put(22, def.vent ?? none);
  put(26, def.alt?.grille ?? def.grille ?? none);
  const fl = def.hull ? def.hull.floor(def.L / 2) : 0.2;
  put(52, def.panels ?? [def.L * 0.3, def.L * 0.55, def.L * 0.75, fl]);
  if (def.screens) { put(53, def.screens[0]); put(54, def.screens[1]); }
  put(8, [c?.extra ?? 0, c?.deck2 ?? 0, c?.floor ?? 0, def.screenW ?? def.W * 0.4]);
  if (!def.paint) return;
  const ppm = def.ppm ?? 64, [y0, y1] = def.band ?? [0.1, def.H];
  const w = new Wrap(def.L, def.W / 2, def.wrapR ?? 0.45);
  const side = atlas.view(w.off, y0, def.L - w.off, y1, ppm);
  const left = def.asym ? atlas.view(w.off, y0, def.L - w.off, y1, ppm) : side;
  const r4 = (v: typeof side) => [v.x, v.y, v.w, v.h];
  put(1, r4(side)); put(2, r4(left)); put(3, [w.cx, w.r, w.arc, w.off]);
  const [t0, t1] = def.topRange ?? [0, def.L];
  const top = atlas.view(t0, 0, t1, def.W / 2 + 0.03, ppm);
  put(5, r4(top));
  if (def.fineSeams) top.strokes = [];
  put(9, [ppm, w.off, y0, t0]);
  const mid = def.L / 2;
  if (def.fineSeams) side.strokes = [];
  const end = (sign: number, shift: number, clip: [number, number]) => side.alias(sign, shift, clip, def.asym ? left.alias(sign, shift, clip) : null);
  const F = end(1, w.off, [-99, mid]), R = end(-1, def.L - w.off, [mid, 99]);
  F.badge = []; R.badge = [];
  def.paint({
    side, left, top, both: (fn) => { fn(side); if (def.asym) fn(left); },
    front: F, rear: R, fu: (d) => d - w.off,
  });
  side.writeSeams(); top.writeSeams();
  const badge = (slot: number, b: number[]) => { if (b.length) put(slot, [b[0], b[1], b[2], 1]); };
  badge(55, F.badge); badge(56, R.badge);
  if (def.alt) {
    // Alternate ends: one short strip holding the nose half and the tail half back to back.
    const reach = ALT_REACH - w.off, cut = def.L - ALT_REACH - (ALT_REACH);
    const alt = atlas.view(w.off, y0, w.off + reach * 2, Math.min(y1, def.alt.top ?? y1), ppm);
    put(24, r4(alt)); put(25, [cut, 1, 0, 0]);
    const F2 = alt.alias(1, w.off, [-99, ALT_REACH]), R2 = alt.alias(-1, def.L - w.off - cut, [ALT_REACH, 99]);
    F2.badge = []; R2.badge = [];
    if (def.fineSeams) alt.strokes = [];
    def.alt.lamps({ side: alt, left: alt, top, both: (fn) => fn(alt), front: F2, rear: R2, fu: (d) => d - w.off });
    alt.writeSeams();
    badge(57, F2.badge); badge(58, R2.badge);
  }
}
