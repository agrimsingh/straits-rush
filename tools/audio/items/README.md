# Item, race and UI sounds

```sh
sh tools/audio/common/setup.sh
python3 tools/audio/items/build.py                  # everything, about 10 s
python3 tools/audio/items/build.py guli ui.move     # re-render matching cues only (bank untouched)
python3 tools/audio/items/mixcheck.py <packs_dir>   # audibility over engine and music (needs npm install)
```

Output: MP3s in `public/__cursor/assets/audio/item/`, the bank in `src/audio/banks/items.json`, and metrics,
review clips, spectrograms, a clip index and a cue table in `out/audio/items/`.

| File | Contents |
|---|---|
| `syn.py` | Modal bodies (glass, enamel, tin, rattan, bronze, wood), granular foley, periodic loop noise, reverb |
| `samples.py`, `foley.json` | CC0 VCSL percussion and mallets (pinned commit) and public-domain PDSounds foley, cached in `.cache/items-audio/` |
| `signals.py` | The shared tonal voice, guli, pickups, hit tiers, race gantry and UI |
| `items_core.py`, `items_more.py` | One recipe per item cue |
| `reg.py` | Cue registry and the shared motif from `../music/lib/motif.py` |

## Runtime mapping

Cue choice follows `src/audio/drive/driver.ts` and the timings in `src/sim/items/tuning/tuning.json`.

- `<item>.warn` plays once per new threat, then `threat.warn` repeats.
- `<item>.end` plays on `effectEnding` where there is one: `showtime.end` lasts the final 1.5 s and `chope_lane.end` the final 1 s.
- `sky_toll.windup` and `ice_kacang.windup` last 2 s. `sky_toll.burst` is the blast in the world and `sky_toll.hit` the buzz on the victim.
- `ice_kacang.hit` includes a reduced burst. `guli_tin.use` holds the whole sequence, because nothing triggers a loop or hit for it.
- Loops start at t = 0, so `tow_line.loop` tightens over the 2.5 s pull.
- `showtime.loop` (138 bpm) serves rivals and any music without an `overlay`.
- Keyed cues (`keyRoot: 60`) use only degrees 1, 2, 4 and 5, which all four track modes share.
