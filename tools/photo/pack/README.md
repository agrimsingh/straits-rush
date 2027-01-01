# Packing and streaming photo stretches

```
tools/photo/pack/pack.sh <track> <s0> <s1> [--use road=a,edge=b] [options]
tools/photo/pack/pack.sh <stretch-id> [options]
tools/photo/pack/pack.sh info <stretch-id>
tools/photo/pack/pack.sh drive <track> [--tier medium] [--mb 128]
```

Reads `$PHOTO/stretches/<stretch>/<layer>/<name>/` and writes `public/__cursor/assets/lookdev/photo/<stretch>.pack.bin`.

## Options
| Option | Effect |
|---|---|
| `--use road=a,edge=b+c` | Candidates to pack. The first named is shown. `edge=0` leaves a layer out. Unnamed layers keep the previous pack's choice, or take the first candidate. |
| `--only` | Pack only the layers named in `--use`. |
| `--all` | Pack every candidate. |
| `--q 86` | WebP quality of colour. |
| `--tile 2048`, `--tile-m 48` | Size of the tiles long strips and walls are cut into. |
| `--max-density N` | Downscale textures above N texels per metre. |
| `--keep-names` | Keep file names and leave surfaces whole. |
| `--from DIR`, `--out DIR` | Other candidate and asset roots. |
| `--hour H`, `--tolerance H` | Hour of the content. |

`drive` reports the planned peak GPU memory along every packed stretch of a track.

## What changes in a candidate
- Colour becomes WebP and may change extension. References in `layer.json`, `extra` included, follow. Code that hardcodes a file name should read it from the manifest or use `--keep-names`.
- Strips and walls over 4096 px or 96 m, without `rect`, `y` or `pts` are cut into tiles, each with a margin of its neighbours and a `rect`. Surfaces stay whole unless `extra.pack.split` is true.
- `light` files are copied untouched, because materials read them back on the CPU.
- Each texture gets up to three coarser copies (`*.l1.webp` ...).
- `detail` grain is copied byte for byte at its own size and name. In game it stays uncompressed RGBA at full resolution whatever the distance or budget, repeats, and has a full mip chain with trilinear and up to 16x anisotropic filtering. Before packing, a texture loaded with `repeat` or named `*detail*` or `*grain*` gets the same treatment.
- `normal`, `depth` and `ao` maps are lossless by default: the original file under its original name, uncompressed RGBA in game. They still drop to lossless coarser levels far away. 16-bit PNG and files the standard fields do not name are copied unchanged. `gen.jsonl` is dropped.

### Opting out
Set `extra.pack` in `layer.json`, for example `{ "extra": { "pack": { "raw": ["mask.png"], "keep": ["ids.png"] } } }`.
| Field | Effect |
|---|---|
| `raw: true \| [files]` | Lossless and uncompressed on the GPU, original name and size. Coarser levels still stream. |
| `keep: true \| [files]` | Untouched and outside streaming; the core loads the file itself. |
| `lossy: true \| [files]` | Allow compression of maps that are lossless by default. |
| `split: false` | Leave strips and walls whole. |
| `q` | WebP quality. |

In code, `open(address, { raw: true })` skips block compression for one texture.

## Inside the pack
`index.json` holds `{ v, stretch, use, candidates, textures }`, then `<layer>/<name>/layer.json` and its files. Entries read as `lookdev/photo/<stretch>.pack.bin/<entry>`.

## Runtime
`src/world/lookdev/photo/pack/` serves the core. Workers decode each texture and block-compress it (BC1, or BC3 with alpha). Every texture then moves between levels by distance from the camera, inside a budget per quality tier (128 MB on medium). Stretches load within 260 m and drop beyond 340 m on medium.

The core fetches only the level needed, so `c.texture(file)` is all custom code needs. Don't clone a streamed texture; its size changes in place.

`window.__photoPack.stats()` reports memory and levels.
