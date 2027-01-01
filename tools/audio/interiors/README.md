# Interiors, footsteps and rides

```sh
python3 tools/audio/interiors/fetch_sources.py   # only if the excerpt cache is missing
python3 tools/audio/interiors/build.py [room.mall step]
python3 tools/audio/interiors/clips.py           # review clips in out/audio/interiors/
```

Writes `src/audio/banks/interiors.json` and assets under `amb2/`. DSP and recipes come from `../ambience`.
`INT_SOURCES` points at the excerpts in `sources.json`; other excerpts resolve from the ambience cache (`AMB_SOURCES`).
Room tones are stereo loops meant to play without a position. `amb.room.worship` is neutral room air only.
