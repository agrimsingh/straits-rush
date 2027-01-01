# Extra surface options for hero buildings

Every option here is off until a hero asks for it. Heroes that use none of them bake and render as before. Rebake after changing them.

## Combine `finish` and `sculpt` settings
```ts
defineHero({ ..., sculpt: 'sculpt.json', finish: { combine: true } });

// joints and wash now survive beside sculpt's bounce, fill and age
m.use({ mat: 'limestone', tint: '#b5a48c', bounce: 1, joints: [1.2, 0.9, 0.02, 0.5] });
m.use({ mat: 'paint', bounce: 0.3, glow: 0.2, wash: [26, 3] });
// a smooth night wash over a sculpt tile, keeping its texture
m.use({ mat: 'limestone', sculpt: 'ashlar', glow: 0.4, glowColor: '#ffc48a', wash: [groundY + 24, 16] });
```
Without `combine`, a surface that `sculpt` claims drops `joints`, `wash`, `shaft` and `mullion`, and atlas surfaces ignore `wash`. With it:
- Plain surfaces keep all four beside `bounce`, `fill` and `age`. `bounce` keeps its `sculpt` meaning.
- `wash` works on `sculpt` tiles and other atlas surfaces, and beside `joints` or `shaft`.
- `joints` still needs a surface without an atlas, because it follows the face's metre UVs.

`wash: [worldY, metres]` gives full `glow` at that height and fades above and below it. For an uplight, put the height at or below the foot of the wall.

## Glow mask that keeps the texture
In the tile options for `sculpt/pack.py`, `"glowMask": "lit"` scales the ordinary `glow` by the mask, so the stone shows through. `"glowMask": true` still glows in one flat colour.

## Interior visibility per window
```ts
m.pane(f, s0, h0, s1, h1, d, { room: 'hotel', lit: 0, see: 0.12 });
m.place(bay, f, s, h, 0, { win: { see: 1.4 } });
```
Needs `finish` on the hero. `see` (0 to 4) replaces `finish.glass.see` for that window and means the same thing. On lobby, shop, cafe, restaurant and kopitiam windows, which the site value skips, it scales the interior seen by day. Night light is unchanged. As with the site value, `blind` curtains behind coated glass (`coat`) are not dimmed.

## Tinted clear glass
```ts
m.use({ mat: 'glass-clear', tint: '#56867a', transmit: '#c4e4d4' });
```
Needs `finish` on the hero. `transmit` multiplies everything behind the pane, day and night, and the reflection stays on top. `#ffffff` is clear. Use pale colours; the cast deepens a little at a slant. `tint` still colours the reflection. Ignored with `screen` or `contact`.

## Repeating tiles along UVs
```ts
m.use({ mat: 'timber', sculpt: { tile: 'slats', repeat: true } });
m.raw(pos, nrm, uvInMetres, idx);
```
The tile repeats every `size` metres (times `scale`) along the face's own UVs, so a swept or curved band can be one mesh. `m.rect` and `m.quad` already supply metre UVs. Set `"repeat": true` in the tile options to make it the default and to pad the tile for wrapping.
- `repeat: 'u'` or `'v'` repeats on one axis only. The other axis shows the tile once: stretched across each quad, or read as 0..1 from `m.raw` UVs.
- `recess` is ignored on repeated tiles.
- At LOD1 a tile without `far` falls back to its plain material, so keep both axes in metres there.

## Cost and reach
No extra sampler and no extra shader variant. `transmit` adds one draw call to each hero that uses it. The `finish` options apply wherever `finish` does (LOD0 and LOD1); elsewhere the ordinary material shows.
