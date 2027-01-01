# Vehicle sounds

```sh
sh tools/audio/common/setup.sh
python3 tools/audio/vehicle/build.py                  # everything, about 25 s
python3 tools/audio/vehicle/build.py --only hit.,rail # re-render matching cues or engines (bank untouched)
python3 tools/audio/vehicle/clips.py out/dir          # demo clips only
```

Output: MP3s in `public/__cursor/assets/audio/veh/`, the bank in `src/audio/banks/vehicle.json`,
and `metrics.json`, `clips/` and `spec/` in `out/audio/vehicle/`. All clips share one fixed gain.

| File | Contents |
|---|---|
| `engine.py` | Cycle-accurate combustion model and the six kart engines |
| `dsp.py`, `layers.py` | DSP kit and shared physical layers |
| `rec.py`, `rec.json` | Openly licensed recordings (VCSL, Wikimedia Commons, radio aporee), cached in `.cache/vehicle-audio/` |
| `cues_drive.py`, `cues_hit.py`, `cues_travel.py` | Cue recipes |

Engines: one on-load layer sits at cruise (rpm 0.62) and the top layer at 0.92 serves boosts.
`hz` is the mean firing frequency. Boost samples carry air and exhaust only, because the runtime raises engine rpm.
Keyed cues (`keyRoot: 60`) use degrees 1, 2 and 5.
