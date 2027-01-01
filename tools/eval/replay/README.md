# replay

Records races and replays them two ways. **Pose playback** reads sampled kart poses and events, seeks instantly and keeps working after physics changes. **Re-simulation** feeds the recorded config and inputs back into the current sim and reports the first tick where state diverges. Single-kart **ghosts** are small enough for localStorage. Default output: `out/eval/replay/`.

```sh
rp() { node tools/eval/cli.mjs replay "$@"; }
rp record --seed 7 --out out/race.replay                       # full headless AI race
rp record --seed 7 --seconds 60 --driver bot --out out/bot.replay
rp info out/race.replay --events boost,finish
rp verify out/race.replay --keep-going                          # exit 1 on desync
rp film out/race.replay --from 20 --to 30 --kart 3 --camera orbit --out out/clip.mp4
rp ghost out/bot.replay --out out/bot.ghost && rp film out/race.replay --from 5 --seconds 6 --ghost out/bot.ghost
```

## Commands
Times accept `75.5` or `1:15.5`. Replay time starts when the race is created, countdown included.

**record** runs a seeded race in Node. Without `--seconds` it stops 3 s after the finish (cap 300 s).
`--track --seed --karts --mode --class --laps`, `--no-countdown` (or `--countdown=0`), `--no-items`, `--config '{...}'` (extra RaceConfig JSON).
`--driver bot` drives kart 0 as a player with a simple external pilot, so per-tick inputs are stored. `--input` takes a capture-style input script.
`--hash-every 60` (ticks), `--no-fine` drops the per-tick check byte, `--pose-hz 10` (must divide 120). An unknown `--mode` is rejected; custom modes go through `--config`.

**info** FILE prints a summary. `--json` for machine output, `--events [a,b]` lists events. Also reads ghost files.

**verify** FILE re-simulates. `--until T` stops early, `--keep-going` continues after a desync and prints final drift per kart, `--perturb T` injects a fault to demonstrate detection, `--json`. `--browser` runs the check inside Chrome. `--tolerance 0.5` compares sampled positions within that many metres in place of exact hashes. Replays stamped with another JS engine (for example a browser recording checked in Node) default to `--tolerance 0.5`; `--exact` forces hashes. Exit 0 when in sync, 1 otherwise.

**film** FILE renders a range to H.264 through `tools/eval/capture`.
`--from`, `--to` (replay time) or `--seconds` (clip length), `--kart N|leader`, `--speed` (up to 16x), `--fps 30`, `--crf`, `--max-mb`, `--warmup`, `--preroll 1` (lead-in so the chase camera settles), `--ghost FILE [--ghost-kart N]`, `--hud` (off by default), `--meta`, `--allow-errors`.
`--camera` is one of `chase follow low front side orbit top trackside`, or a camera path accepted by `--path` in capture. Common browser flags apply (`--size --time --weather --quality --cam --fov`).

**ghost** FILE `[--kart N]` extracts one kart's run as text.

## In the browser
The system is inert unless one of these is present, and its code loads on demand.

| Param | Effect |
| --- | --- |
| `record=1` or `record=NAME` | Record the race. Saved to localStorage as `last` or NAME at race end. |
| `replay=KEY\|URL` | Play a stored replay or fetch one. |
| `ghost=KEY\|URL` | Show a translucent ghost. A replay works too; `&ghost-kart=N` picks the kart. |
| `follow=N`, `camera=NAME`, `replay-t=S`, `replay-speed=X`, `replay-paused=1`, `replay-loop=1` | Initial playback state. |

Playback keys: Space play/pause, ←/→ seek 5 s, ↑/↓ speed, [ ] switch kart, C camera. `hud=0` hides the bar.
Under `manual=1`, `__game.step(s)` advances playback by `s × speed`. Tools can preload data with `window.__replayData = { key: base64 }`.

`window.__replay` (also `ctx.services.get('replay')`): `state`, `cameras`, `play`, `pause`, `toggle`, `seek(s)`, `seekTick`, `setSpeed`, `setLoop`, `follow(i)`, `setCamera`, `info`, `size`, `sample(kart, s)`, `events(from, to)`, `verify`, `autoTolerance`, `load(src)`, `stop`, `export`, `save(key)`, `list`, `download`, `ghostExport(kart?)`, `saveGhost(key)`, `setGhost(src|null)`.

## Importing from other code
Everything in `src/debug/replay/core` is DOM-free and has no `import.meta.glob`.

```ts
import { GhostRecorder, serializeGhost, tryDeserializeGhost, sampleGhost, ghostTimeDelta} from '../../../debug/replay/core/ghost' // path from src/sim/race/<mode>/;
const rec = new GhostRecorder();       // feed once per tick, e.g. from lateStep
rec.record(sim, 0);                    // waits out countdown, stops at the finish
const text = serializeGhost(rec.finish());
const g = tryDeserializeGhost(text);   // or deserializeGhost, which throws ReplayFormatError
sampleGhost(g, sim.status.clock);      // interpolated pose and flags
ghostTimeDelta(g, kart.progress.distance, sim.status.clock); // > 0 means behind the ghost
```
`src/debug/replay/index.ts` exports `ReplayRecorder`, `encodeReplay`/`decodeReplay`, `verifyReplay(replay, raceFactory)` and `PosePlayback`. `raceFactory` lives in `src/debug/replay/factory.ts`. Load these with a dynamic `import()` to keep them out of the startup bundle.

## Format
Version 1: header `SR` + kind (`R`/`G`) + version, payload, 32-bit checksum. Replays use length-prefixed sections, so readers skip unknown ones. Inputs are change-encoded and bit-exact. Poses are quantized columns (2 cm in replays, 3 cm in ghosts) with predictive coding. A 32-bit state hash is kept every 60 ticks plus one check byte per tick. Hashes skip save-dependent mode entities such as echoes and pacers.

Verification re-simulates against a scratch copy of the player's time-trial and free-roam save, and playback starts without the mode sessions, so neither writes records.

## Known limits
- In-world playback is pose-based only. Re-simulation runs from `verify` or `__replay.verify()`.
- Sim entities (pickups, projectiles) are not recorded, so playback shows them as they were at race start.
- Pose playback drops controller-private `kart.ext.handling`; presentation falls back to the contract fields.
- Recording must begin at tick 0. Outside mutations captured are inputs, `sim.forced`, `sim.teleport` and assist toggles; anything else written into the sim will desync.
- Exact hashes only hold within one JS engine: Node and Chrome can differ in the last bit of a float. Cross-engine checks therefore use tolerance by default, or run `verify --browser`. Free-roam errands started from outside the sim and saves that differ between machines can still diverge. Saved-record isolation covers the gameplay mode store; other code that persists from replayed events is not intercepted. Colliders added only by track views or `ctx.addCollider` are absent from re-simulation.
- Remote `?replay=`/`?ghost=` URLs need CORS. localStorage holds roughly an hour of 12-kart replay.
- Preset cameras except `chase` ignore walls and terrain.
