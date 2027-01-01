# City ambience

```sh
sh tools/audio/common/setup.sh
python3 tools/audio/ambience/fetch_sources.py        # only if the excerpt cache is missing
python3 tools/audio/ambience/build.py [hawker mrt.chime]
npm run headless -- tools/audio/ambience/courses.ts  # refresh the course snapshot from src/tracks
python3 tools/audio/ambience/place.py                # writes src/audio/ambience/map.json
python3 tools/audio/ambience/clips.py                # review clips in out/audio/ambience/
python3 tools/audio/ambience/mapimg.py out.png       # needs Pillow
```

`AMB_SOURCES` points at the trimmed recordings listed in `sources.json` (default: the studio store).

- `dsp.py`: loops, layered walla, pass-bys, reverb. `cues_*.py`: one recipe per cue.
- `courses.json` holds compiled courses. Entries marked `draft` came from unmerged track branches and are replaced once those tracks land.
- `TRIMS` and `BEDS` in `build.py` set the overall balance. `step.default` lives in this bank under `amb/step/`.
- Race one-shots use `onEnter` and fire once per approach; free-roam emitters keep natural intervals.
- `NIGHT_COURSES` in `place.py` always get the night bed and no daytime birds. `REACH` caps how far small sources carry to a course.
- `mix-*` clips need the other banks' assets and are written at game level.
- Race-only emitters are prefixed `<track>/` or suffixed `/race`.
- Area in the geo manifest beyond the curated core (`AREA`) is filled automatically by `Placer.expansion`.
