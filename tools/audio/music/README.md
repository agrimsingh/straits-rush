# Music toolchain

Hand-composed race music, written as Python data and rendered offline with CC0 multisamples, synths and a
stem mixer. One song per file in `songs/`; each renders on its own.

## Run

```sh
sh tools/audio/music/setup.sh                       # numpy, scipy, matplotlib (also needs ffmpeg, cc, curl)
R="python3 tools/audio/music/render.py"
$R list
$R check marina-night                               # proofread the score without rendering
$R marina-night                                     # main, final, overlay, stingers
$R marina-night --only main --stems                 # one part of the set, keep stem WAVs
$R package out/review marina-night                  # assets, clips, spectrograms, metrics, score material
```

| Output | Where |
|---|---|
| Game MP3s | `public/__cursor/assets/audio/music/<id>[-final\|-overlay\|-<stinger>].mp3` |
| Bank entry and metrics (commit this) | `tools/audio/music/meta/<id>.json` |
| Bank, rebuilt from `meta/` | `src/audio/banks/music.json` (`$R bank` after a merge) |
| Arrangement PNG, chart with checks, MIDI, clips, stems | `out/audio/music/<id>/` |
| Downloaded samples | `.cache/music/` (override with `MUSIC_CACHE`) |

Samples download on first use from commit-pinned GitHub sources listed in `lib/samples.json`.
`$R sources FILE.json` lists every source sample the rendered songs use.

## A song

```python
from lib.instruments import Kit, Layer
from lib.song import Song

ID, TITLE = 'river-run', 'River Run'       # ID is the track id in the bank
# FINAL = False                             # menu, greybox: no final version, overlay or stingers by default

MEL = "r:.5 A4:.5 C5:.75> D5:.25 E5:1.5 D5:.5- | ~:1 C5:1 r:2 |"

def build(v='main'):                        # called with 'main' and 'final'
    fin = v == 'final'
    s = Song(ID, 156 if fin else 140, 'A4', 'minor', TITLE, final=fin, swing=0.05, shift=2 if fin else 0)
    s.part('kit', Kit('hybrid'), 'drums')
    s.part('bass', 'bass', 'bass')
    s.part('keys', 'fmpiano', 'keys', pan=0.3, gain=-1)
    s.part('lead', Layer(('tenorsax', 0), ('flute', -8, 12)), 'lead')

    a = s.section('A', '| Am9 | D9 | Fmaj9 | E7b9 |', 'What happens here.', energy=0.7)
    a.drums('kit', {'kick': 'X.....x.X.......', 'snare': '....X..g....X...', 'hat': 'xoxoxoxoxoxoxoxo'},
            fill={'kick': 'X.......X.......', 'snare': '....X...x.xxxxXX'})
    a.hit('kit', 'crash')
    a.bass('bass', ["1:1.5> 8:.5' r:.5 5:.5 7:.5 8:.5", "1:1.5 5:.5 1:1.5 a:.5"])
    a.comp('keys', 'X--..x-...x--.x.', 55, 72, 4)
    a.play('lead', MEL, times=2)
    if fin:
        a.ostinato('keys', 'A.1.2.3.B.2.3.4.', 'E4', vel=0.6)
    return s
```

Declare all sections before writing notes. `songs/marina_night.py` and `songs/menu.py` are full examples.
`songs/_common.py` has helpers used by the later tracks, including `Band` for stingers in a track's own colours.

Optional in a song module:
- `MOOD = 'river'` (night, garden, river, heritage, skyline) offers the song to unknown tracks of that mood.
- `PALETTE = {'lead': 'tenorsax', 'octave': -1, 'colour': 'bonang', 'kit': 'acoustic'}` dresses the default
  `intro` and `finalLap` stingers (`lib/extras.py`). `lead` may be a zero-argument factory. The default
  puts the motif's top note at B5 or lower; `octave=-1` suits sax.
- `overlay(main)` returns a `Song` or `None`. Overlays render at `extras.OVERLAY_LUFS` (-23), 7 dB under the music;
  `extras.overlay(main, bpm, voices=(low, mid, high))` changes tempo or hand drums. `stingers(main)` returns `{stingerId: Song}` and replaces the defaults.
- A module with `global_stingers()` instead of `build` fills the top-level `stingers` (`songs/stingers.py`).

### Shared motif
`lib/motif.py` holds the five-note Straits Rush motif (forms `call`, `answer`, `drive`, `low`, `head`).
Use `sec.motif('lead', 'call', tonic='A4', bar=2)` or `motif.text(...)` / `motif.notes(...)` and elaborate it.
`motif.degrees('1:.75> 4:.25 5:1.5', 'A4', 'minor')` turns scale degrees into notation.

### Song
`Song(id, bpm, key, scale, title, bpb=4, loop=True, swing=0, shift=0, final=False, tail=4, master={}, reverb={}, gain=-4, vary=True)`
- `scale`: `major`, `minor`, `dorian`, `mixolydian`. `key` is a MIDI note or name such as `'D4'`.
- `swing`: 16th swing, 0 straight to 0.33 triplet feel.
- `shift` transposes everything written. A shifted final version is published as `finalKey`.
- `s.start_at('C', bars=2)` rotates the finished loop so it opens two bars before section C. Use it for the final lap.
- `vary=True` alters the end of each fourth and eighth bar in long runs of one or two cycled patterns.
- `gain` stays at -4; the runtime sets its own music offset.
- `master`: `margin` (dB the lead keeps over the pitched backing, default 5; `None` disables), `pocket` (maximum
  lead-keyed cut), `dynamics` (dB spread by section energy), `glue`, `carve` (dB cut near 380 Hz and 2.9 kHz),
  `air`, `low`, `width`, `delay` (beats). `reverb`: `t60`, `predelay`, `damp`.
- Notes before beat 0 and tails after the end wrap around the loop.

### Section calls
`bars=(a, b)` limits a call to bars a..b-1 of the section. Bar and beat offsets start at 0.

| Call | Does |
|---|---|
| `play(part, text, bar, beat, vel, tr, harm, below, times)` | Notation with phrase dynamics. `harm=(-1,-2)` adds chord tones under each note; `below=-1` writes only that lower voice. Both are re-voiced across chord changes. `rel=0.8` lengthens the release. |
| `note(part, beat, dur, pitch, vel, **ex)` | One note. |
| `chords(part, lo, hi, n, vel, strum)` | Held, voice-led chords from the chart. |
| `comp(part, grid, lo, hi, n, vel, res, gate, anticipate, strum, vary)` | Rhythmic chords. Guitars strum by default. |
| `ostinato(part, grid, lo, pitches, vel, follow)` | Fixed-shape figure on the key's pentatonic set or `pitches='D F G A C'`. Prefer it for interlocks. |
| `arp(part, grid, ...)` | Arpeggio that follows the voicing. |
| `bass(part, line, low, high, vary)` | Chord-relative bass line using the nearest octave between `low` and `high` (sounding pitches, default E1-A2); re-struck at chord changes. |
| `drums(part, {voice: grid}, fill, fill_bars)` | Kit pattern; `fill` swaps out the core kit at the end. |
| `hit(part, voice, bar, beat, vel, dur)`, `roll(...)` | Drum one-shots and crescendo rolls. |
| `ramp(part, db0, db1, bars)`, `filter(part, hz0, hz1, bars)` | Local gain and low-pass automation. |
| `cut(bar, beat, length, keep, only)` | Clears a span for a stop or to feature a few parts. |

### Notation
- Chart: `'| Dm9 | G13 | % | C:3 G:1 |'`. Several chords share a bar; slash chords work. Qualities are in `theory.Q`.
- Melody: `pitch:beats`, duration carries over; `r` rest, `~` tie, `C4+E4` chord, `1/3` triplets. `|` bar lines are checked.
  Suffixes: `>` accent, `'` staccato, `-` tenuto, `?` soft, `^` scoop, `\` fall (escape in Python), `*` vibrato, `<` bend up a tone, `%` slide up, `&` / `,` grace note from above / below.
  Only marked notes and isolated detached sixteenths use staccato samples on winds and brass.
- Grid (default 16ths, `res=0.25`): `X x o g` loud to ghost, `m` muted guitar scratch, `-` hold, `.` rest. A list of grids cycles.
- Arp grid: `0-9` index up the voicing, `A-J` the same accented.
- Bass line: degrees `1-9` in place of pitches; `8` is the octave; `a`/`b` chromatic approach.

### Parts and mix
`s.part(name, instrument, role, **overrides)`. Roles in `mix.ROLES`:
`drums perc bass keys pad pluck guitar horns strings lead counter fx gong`.
Only `lead` drives the backing cut; give featured answers `lead` or raise a part with `ramp`.
Overrides: any role key plus `gain` (dB trim), `pan` (-1..1), `eqx` (extra EQ), `cab` or `amp` (drive), `chorus`,
`spread`, `crest`, `duck`, `room`, `hall`, `delay`, `human` (timing jitter, s), `push` (s), `gate`, `fx` (callable),
`solo` ('lead', 'groove' or 'colour', the review excerpt it joins; `''` keeps a secondary lead out).

### Instruments
- Sampled (`instruments.INSTRUMENTS`): trumpet, trombone, horn, brass, altosax, tenorsax, saxstab, saxes,
  violins, cellos, strings, flute, bass, guitar, funkguitar, acguitar, zither, marimba, vibes, xylo, glock,
  piano, fmpiano, gong, clarinet, recorder, harmonica, soloviolin, leadhorn, pizz, cellopizz, upright, harp,
  balafon, zithertrem. Each has a comfortable `range` that `check` enforces.
- Colour: ringbronze and ringkettle (recorded bars struck in detuned pairs and left to ring; use these in new
  songs), bambooflute, gong (recorded, tuned to the pitch class you give it). metallophone and bonang are the
  older modelled pair kept for `marina-night` and `menu`.
- Synths (`synth.PATCHES`), as `'pad'` or `('pad', dict(cut=900))`: supersaw, anthem, synthbrass, lead, pad,
  warmpad, arp, stab, synthbass, subbass, epiano, fmbell, bronze, kettle, woodbar, glassbar, gongbody, lute, nylon, suling.
- `Layer((spec, dB, semitones, pan, (lo, hi)), ..., mono=False)`; layers are loudness-matched first.
  `Sampled(set, short=..., split=beats)` builds custom articulations.
- Kits: `Kit('hybrid' | 'acoustic' | 'electro', {'hat': 2})`, tuned to the song key. Voices: kick snare snare2 snap
  stick clap hat ohat ride bell crash crash2 china tom_hi tom_mid tom_lo tamb shaker cowbell bongo_hi bongo_lo
  wood clave tri log_hi log_lo dum tak pak (frame drum) conga tumba slap cajon cajon_slap cabasa taiko gran timp gong boom impact revcym (ends on the beat) riser (lasts `dur`).

To add samples, extend `PITCHED` or `HITS` in `lib/build_samples.py` (CC0 or similarly permissive only) and run
`cd tools/audio/music && python3 -m lib.build_samples <set>`.

## Working alongside another composer
The bank `src/audio/banks/music.json` is generated. The source of truth is one file per song.
1. Branch from the latest `wip/audio-int`. Add only `songs/<track_id>.py` (with `ID = '<track-id>'`) and
   the `meta/<track-id>.json` that rendering writes. `render.py` finds every module in `songs/` that has no
   leading underscore. Define custom layers and patches inside the song file; ask before changing `lib/`,
   since that changes every song.
2. Render only your song (`render.py <track-id>`), never `all`. Commit the song file, its `meta/<id>.json`
   and the rebuilt bank. Your assets are `music/<track-id>*.mp3`.
3. Whoever merges two composers' branches keeps every `meta/*.json`. If `music.json` conflicts, take either side and run
   `python3 tools/audio/music/render.py bank`, then commit the result. That command needs no audio and
   rebuilds the bank from `meta/`, so entries added to `music.json` by hand would be lost.
4. `render.py package OUT <track-id>` packages just those songs; their MP3s must be present locally.
   `render.py sources FILE` lists the sample sources of every song in `meta/`.

### Claimed palettes
Give a new song a lead family, groove and harmony that are not taken here.

| Song | Key, tempo | Groove | Leads | Band |
|---|---|---|---|---|
| `marina-night` | D dorian, 138 | Funk into four-on-the-floor | Tenor sax, trumpet | FM piano, funk guitar, modelled bronze, frame drums, strings |
| `menu` | A major, 123 | Swung live funk | Tenor sax, trumpet | FM piano, acoustic guitar, modelled bronze, cellos |
| `supertree-loop` | Bb major, 130 | Rolling two-step | Bamboo flute, clarinet | Harp, marimba, slit drums, upright bass, pad |
| `river-run` | G mixolydian, 142 | Bouncy shuffle | Harmonica, clarinet | Acoustic guitar, piano, vibes, brass, frame drums |
| `chinatown-sprint` | F# minor, 148 | Syncopated breakbeat | Zither, solo violin | Pizzicato strings, lute, congas |
| `skyline-glide` | B major, 136 | Cinematic half-time and march | Horns, strings, brass | String ostinato, taiko, synth bass, supersaw |
| `greybox` | C dorian, 128 | Four-on-the-floor | Recorder | Synth arp, electric piano, marimba |
| `results` | A major, 108 | Easy trio | Clarinet, piano | Piano, upright bass, cajon |
| `roam` | Eb major, 102 | Lazy cruise | Clean guitar, vibes | Electric piano, bass, soft kit |

## Targets
Start race loops with kit or a low pulse on the first downbeat, since they begin on GO. `shift` moves voicing
limits along with the melody, so allow for it when choosing `lo` and `hi`.

At 160 kbps each minute costs 1.2 MB. Around 80-90 s for the main loop with the final 10-15% faster keeps a track
near 3.5 MB. Aim for three or four backing parts at a time, below the lead, a few bars where the colour
instruments stand alone, and a lead margin near 5 dB. Output is -16 LUFS with true peak below -1 dBTP.
`python3 tools/audio/music/selftest.py --quick` checks the toolchain.
