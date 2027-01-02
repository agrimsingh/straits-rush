# Playing on phones

Phones and tablets that open the game get a lighter version built for touch. It runs the same simulation, handling and five race tracks as the desktop version, with its own scenery, karts, lighting, audio, HUD and controls. Desktop browsers are unaffected.

`?mobile=1` opens the phone version on any device and `?mobile=0` opens the desktop version.

## Controls

Races are played in landscape. Holding the phone upright pauses the race and asks the player to turn it.

| Action | Touch |
| --- | --- |
| Steer | Drag left or right anywhere in the lower left |
| Accelerate | Automatic by default. Turn it off in Settings for a Go pedal |
| Drift | Hold Drift while steering, release to boost |
| Use item | Tap the item button. Swipe down to throw behind, up to throw ahead |
| Brake and reverse | Hold Brake |
| Glide | Drag up to dive, down to climb |
| Recover | Tap Recover when it appears |
| Pause | The button in the top right |

Steering assist is on by default in races. A connected gamepad hides the touch controls.

## What differs from desktop

- Single races, cups, time trials and elimination are available. Free roam and the city map need the full desktop city and are hidden.
- The city, landmarks, karts and drivers are simplified models baked ahead of time from the desktop ones. Traffic, crowds and interiors are left out.
- Textures are Basis Universal KTX2 files that load as ASTC or ETC2.
- Menu art is downscaled and released while racing.

## How it is built

The code lives in `src/phone/` and its assets in `public/__cursor/assets/phone/`.

| Folder | Contents |
| --- | --- |
| `mode.ts` | Decides whether the phone version runs |
| `core/` | Engine hooks, screen layout and shared services |
| `load/` | Skipped world data, shader warm-up, pausing in the background |
| `tex/` | Shared KTX2 loader |
| `city/`, `landmarks/`, `track/` | Scenery and road |
| `look/` | Sky, light, water and race effects |
| `karts/` | Karts, drivers, items and pickups |
| `audio/` | Sound and music |
| `touch/`, `hud/`, `menus/` | Controls, HUD and menus |

- `src/**/*.phone.ts` files under `src/phone/` export game systems that load only on phones. `src/phone/<area>/part.ts` lists any desktop systems an area keeps.
- `npm run build` also writes a second, smaller copy of the engine for phones (`tools/phone/load/build.mjs`). `PHONE_BUILD=0 npm run build` skips it, and phones then load the full copy.
- World data that races never read is skipped. `bash tools/phone/load/sim-proof.sh` checks that driving stays identical on every track.

## Rebuilding assets

The bakers are in `tools/phone/`. Each script's header gives its usage. Bake the city and landmarks first, then `tools/phone/track/bake-surround.ts`, which fits trackside props around them. `tools/phone/tex/README.md` covers texture encoding.

## Testing

- `node tools/phone/touch/check.mjs dist` drives each control with real touch events in Chrome.
- `node tools/phone/hud/flow.mjs dist` plays from the title through a race and back by touch.
- `node tools/phone/hud/fit.mjs dist` checks menus and the HUD at small landscape sizes.
