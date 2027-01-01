# Running Straits Rush

## Run locally

You need Node.js 22.12 or later, about 3 GB of free disk space and a desktop browser with WebGL 2, such as Chrome.

```sh
git clone https://github.com/agrimsingh/straits-rush.git
cd straits-rush
npm install
npm run dev
```

Then open <http://127.0.0.1:5173>.

Phones and tablets get a lighter version with touch controls. See [MOBILE.md](MOBILE.md).

### Game assets

The city data, models, textures and audio (about 2,700 files, roughly 1 GB) are committed in `public/__cursor/assets/` as ordinary files. A plain `git clone` or a downloaded zip includes them, and nothing else needs to be downloaded. The game loads them from `/__cursor/assets/`.

To add or replace assets from another folder laid out the same way, run `ASSET_SRC=/path/to/assets npm run sync-assets`.

### Production build

```sh
npm install
npm run build
npm run preview       # http://127.0.0.1:4173
```

`npm run build` writes a complete static site to `dist/`, with the game assets in `dist/__cursor/assets/` and an index of them in `dist/__cursor/assets/asset-index.json`. Serve `dist/` from the root of a web server. The largest asset is about 14 MB. Byte-range requests are optional; the game falls back to whole downloads when the host ignores them.

## Controls

Gamepad names follow the Xbox layout. PlayStation and other standard controllers work too. The same list is in the game under Settings, Controls.

### Driving

| Action | Keyboard | Gamepad |
| --- | --- | --- |
| Accelerate | W or ↑ | A |
| Brake and reverse | S or ↓ | B |
| Steer | A / D or ← / → | Left stick or D-pad |
| Hop, drift and trick | Space or Shift | RB or RT |
| Use item | E or X | LB or LT |
| Glide pitch and item aim | W / S or ↑ / ↓ | Left stick or D-pad |
| Look back | C | X |
| Gentle steering | Hold Q | |
| Recover to the road | Hold R or Backspace | Hold Y |
| Steering assist on or off | T | R3 |
| Cruise throttle on or off | F | View (in races) |
| Pause | Esc or P | Menu |
| Mute | 0 | |

Hold drift through a corner to charge a boost. Press accelerate at the right moment in the countdown for a jump start. Add `?padpreset=triggers` to the address to drive with the triggers.

### Free roam

| Action | Keyboard and mouse | Gamepad |
| --- | --- | --- |
| City map | M | View |
| Get out of the kart | V | Hold L3 |
| Interact from the kart | E or N | Tap L3 |
| Walk | W A S D or arrows | Left stick |
| Look around | Mouse (click to capture, or drag) or I J K L | Right stick |
| Run | Hold Shift | Hold RT or RB, or press B |
| Jump | Space | X |
| Interact | E or Enter | A |
| Return to the kart or leave a ride | V | L3 |
| First or third person | T | LB |
| Recentre view | C | R3 |
| Get unstuck | Hold R | Hold Y |
| Zoom | Mouse wheel | Hold D-pad ↑ |

### Aerial camera

| Action | Keyboard | Gamepad |
| --- | --- | --- |
| Switch aerial camera on or off | O | D-pad ↓ |
| Fly | W A S D or arrows | Left stick |
| Rise | Space or E | RT |
| Descend | Q or C | LT |
| Fly faster | Hold Shift | Hold RB |
| Land on foot | Enter | A |

### Menus

| Action | Keyboard | Gamepad |
| --- | --- | --- |
| Move | Arrows or W A S D | Left stick or D-pad |
| Select | Enter or Space | A |
| Back | Esc or Backspace | B |
| Switch tab | Q / E | LB / RB |

Menus also work with the mouse. Graphics quality is under Settings.

### Debug

Press `` ` `` (backtick) for the performance overlay, or add `?debug=stats,collision` to the address.

## Hosting

Any static host can serve `dist/`. Build with `npm ci && npm run build` and publish the `dist` folder.

- The build is about 4,100 files and 1.2 GB. No file is larger than 20 MB.
- Serve it from the root of a domain, because asset URLs start with `/__cursor/assets/`.

### Deploying to Cloudflare

`wrangler.jsonc` configures an assets-only Cloudflare Worker named `straits-rush` that serves `dist/` on a `workers.dev` address. Missing files return 404. `run_worker_first` and Workers Caching are off, which keeps static asset requests free.

1. Add the repository secret `CLOUDFLARE_API_TOKEN` (a token allowed to edit Workers) under Settings, Secrets and variables, Actions. It is the only secret needed. The workflow sets `CLOUDFLARE_ACCOUNT_ID` directly.
2. Push to `main`. To deploy without a push, open Actions, choose **Deploy to Cloudflare** and select **Run workflow**, or run `gh workflow run deploy.yml`.

The workflow in `.github/workflows/deploy.yml` runs on every push to `main` and when started by hand. It builds the site and stops before deploying if game assets are missing, if `dist/` holds more than 20,000 files, or if any file is larger than 25 MiB. `node scripts/check-dist.mjs` runs the same check locally.

## Development

```sh
npm run check      # typecheck and tests
npm run typecheck
npm test
```

Some offline authoring tools under `tools/` and `src/` read source material that is not part of this repository. By default they look for it in `.cache/studio/`.

See [ARCHITECTURE.md](ARCHITECTURE.md) for how the code is organised and for URL parameters.
