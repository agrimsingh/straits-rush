# Phone textures

## Encoding

```sh
bash tools/phone/tex/encode.sh public/__cursor/assets/phone/<area> --keep=/tmp/tex-src/<area>
```

Writes a Basis Universal `.ktx2` with mipmaps beside each `.png`, `.jpg` and `.webp`. The first run installs a
wasm encoder and sharp into `~/.cache/phone-tex-1` (`PHONE_TEX_HOME` overrides). `--help` lists every option.

- Colour becomes ETC1S. Normal maps, masks and names containing `hq` become UASTC. `--codec` and `--kind` override.
- Longest edge defaults to 512, or 2048 when the path contains `atlas`. `--max` overrides.
- `--rules=rules.json` sets options per file: `{"*signs*": {"codec": "uastc"}, "ui/*": {"skip": true}}`.
- `--array=out.ktx2 a.png b.png ...` packs one texture array.
- A `.glb` input has its embedded textures re-encoded in place (`--out` writes elsewhere).

Source images loaded only through `phoneTexture` need not ship. Keep images used by `<img>`, CSS or canvas 2D.

## Loading

```ts
import { phoneTexture, releasePhoneTexture } from '../tex';
const map = await phoneTexture(ctx, 'phone/city/wall.webp', { repeat: true });
releasePhoneTexture(ctx, 'phone/city/wall.webp');
```

- `x.webp` resolves to `x.ktx2` when that exists. Without one the image loads as RGBA8.
- Each load takes a reference; release once per load. `phoneTextureScope(ctx)` releases a group together.
- `phoneTextureArray(ctx, name, paths, opts)` stacks equally sized `.ktx2` files into one array texture.
- Textures are on the GPU when the promise resolves and their CPU copy is freed. Changing wrap, filter,
  anisotropy or colour space afterwards reloads the file, so prefer the options. `keepCpu: true` keeps the pixels.
- `flipY` on compressed textures acts through the UV transform. Bake it with `--flip` for custom shaders.
- On device: ASTC, then ETC2, then BC, then RGBA. Opaque ETC1S uses ETC2 RGB, an exact copy at half the size.

## Kept desktop code

Images that desktop code decodes itself are stored at about 512 px on the GPU. Set `keepTextureSize(t)` to exempt one.
BC1 to BC5 data is decoded where the GPU lacks it.

`registerPhoneRemap({ 'vehicles/a.jpg': 'phone/karts/a.ktx2', 'old/': 'phone/karts/old/' })`, called from a part's
`before()`, redirects `ctx.assets`, `assetIO.read` and the image URL helpers. A `.ktx2` replacing a desktop image
needs `--flip` at encode time, or `{ to, flip: 'uv' }`.

## Measuring

`window.__phoneTex.stats()` and `.list()`. URL flags: `texfmt=astc|etc2|bc|rgba`, `texcap=N` (0 is off), `texremap=0`.
