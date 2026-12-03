# Design: a sea that plays melodies

## Overview

One new idea: an **arranger** sits between the field and the audio engine. Today `main.ts` asks a
scheduler for permission to play every note a hand touched, and the scheduler's only tools are a
cooldown and a density cap. The arranger instead decides *what should sound*, and the touches are
only evidence of where the hand is.

```
            before                                   after
hands                                      hands
  -> stepField (touches)                     -> stepField (touches, grouped per hand)
  -> NoteScheduler (cooldown, cap 4)         -> Arranger (melody | arpeggio, + harmony,
  -> SeaAudio.play                                        bass, bells, breath, accents)
                                             -> SeaAudio.play
```

Everything else holds still. The field, its physics, the 16 bands, the glow sprites, the renderer
and the grid are untouched. `src/sea` stays pure logic, which is what lets the new musical rules be
property-tested; `src/audio` keeps every Web Audio node.

### Files

| File | Change |
| --- | --- |
| `src/sea/chords.ts` | **new.** The progression, moved out of `audio/groove.ts` so pure logic can read it |
| `src/sea/arranger.ts` | **new.** All seven musical rules |
| `src/sea/arranger.test.ts`, `chords.test.ts` | **new.** The properties in requirement 12 |
| `src/sea/scheduler.ts`, `scheduler.test.ts` | **deleted.** Superseded (see below) |
| `src/sea/field.ts` | `onTouch` reports which hand touched and how far from its palm; add a nearest-note-of-pitch lookup |
| `src/sea/field.test.ts` | the "once per frame across all hands" property becomes "once per hand per frame" |
| `src/sea/grid.ts` | add eighth/beat helpers and the accent weight |
| `src/sea/layers.ts` | the bottom layer is `bass`, not `booms`; colours unchanged |
| `src/audio/voices.ts` | new harp, voice, bell and bass; the old Karplus-Strong loop and the saws go |
| `src/audio/groove.ts` | kick plus shaker only; sine pad; imports the progression |
| `src/audio/engine.ts` | echo feedback 0.3, reverb ~3 s and darker, lower sends |
| `src/main.ts` | wire touches through the arranger; resolve which note to flare |
| `src/ui/*` | untouched |

### Why the scheduler goes

Its two rules are both superseded, and both would now fight the music:

- the 320 ms per-note cooldown would silence the second and third note of an arpeggio that revisits
  a pitch, and would mute a melody note that the chord-tone rule deliberately repeats;
- the cap of 4 notes per grid point would drop notes the new rules require — four hands on one
  eighth is already 4 melody plus 4 harmony notes.

Density is now bounded by construction instead: one melody note per hand per eighth, one harmony
note behind it, one arpeggio note per hand per 16th, one bass note per beat, one bell per beat.
With the supported four hands that is at most 13 notes on any one grid point, and the master
limiter already handles the loudest case. The claim "nothing sounds off the grid", which the
scheduler's tests also covered, moves to `arranger.test.ts`, where it still belongs.

## The arranger

`src/sea/arranger.ts` is a class with per-hand memory, called once per frame.

```ts
interface HandTouches {
  readonly handId: number;
  readonly palmX: number;
  readonly palmY: number;
  readonly speed: number;   // px/s
  readonly dirY: number;    // negative is up the screen
  readonly touches: readonly Touch[];  // { noteId, bandIndex, midi, distance }
}

interface SoundEvent {
  readonly kind: 'melody' | 'harmony' | 'arpeggio' | 'bass';
  readonly midi: number;
  readonly velocity: number;    // 0..1, accent already applied
  readonly layerIndex: number;  // which voice sounds it
  readonly step: number;        // 16th notes since the origin
  readonly time: number;        // step * SIXTEENTH
  readonly sourceNoteId: number | null;  // the field note to flare, when there is one
}

arrange(hands: readonly HandTouches[], now: number): SoundEvent[]
```

`now` is seconds since the audio timeline's origin, already nudged a little ahead by the caller, as
it is today. The arranger quantises internally: it never emits a time it did not build from an
integer step, so requirement 11.2 holds by construction rather than by rounding.

### One decision per hand per eighth

Each frame, each hand's target is the next **even** grid step at or after `now` — eighth notes are
the even 16ths. A hand that has already been served for that step is skipped, which is the whole of
requirement 1.2: the first frame that reaches a given eighth with a touch in hand wins, and later
frames inside the same eighth add nothing.

"Nearest the palm" is therefore nearest among *that frame's* touches, not among everything touched
during the eighth. Deciding from one frame keeps the arranger stateless about the inside of a step
and keeps the sound on the gesture, which is the same trade the old design made when it dropped
notes rather than delaying them.

### Choosing the melody note

In order:

1. **Band veto.** Bands 0-3 never play their own pitch; they produce a bass event instead
   (requirement 4). Bands 12-15 only play off the beat and only once per beat (requirement 5).
   A vetoed note is dropped, not substituted — substituting would make the shallows quietly play
   something the player did not reach for.
2. **Chord preference.** On steps 0 and 8 of the bar — beats 1 and 3 — the candidate set narrows to
   touches whose pitch class is a tone of the current chord. If the hand touched none, the full set
   is used, which is exactly the shape of the property in requirement 12.2.
3. **Nearest the palm.** Smallest `distance` wins. Ties break on the lower note id, so the arranger
   is deterministic and the property tests are reproducible.
4. **Octave displacement.** If the chosen pitch is more than 7 semitones from that hand's previous
   melody pitch, it is replaced by the octave of the same pitch class nearest the previous pitch,
   within A2..A5. Shifting by octaves preserves the pitch class, so the note stays pentatonic.

Step 4 cannot always succeed. The pitch classes of the pentatonic scale are up to 3 semitones apart,
and the range is only three octaves, so at its edges a class can be stranded: from A5 the nearest C
in range is C5, 9 semitones down, and from A2 the nearest G is G3, 10 semitones up. When no octave
is both in range and within 7 semitones, the hand sounds nothing on that eighth. That keeps "never
more than 7 semitones" a real invariant instead of an invariant with a footnote, and the cost is a
rare silent eighth at the very top or bottom of the screen — where requirements 4 and 5 already
make the sea sparse.

An arpeggio clears the hand's previous pitch. The next melody note then has nothing to be measured
against, which is precisely the exemption requirement 1.7 asks for, and the exemption the property
test has to allow for.

Two details settled during implementation:

- **The voice follows the band, not the pitch.** A displaced note sounds through the layer of the
  band the hand reached into, so a hand in the harp stays a harp even when the note it plays is
  pulled an octave down. Timbre tracks where the hand is, which is what the player controls.
- **Displacement may reach below the melody's own bands.** Requirement 4 stops the four lowest
  *bands* sounding their pitch; it does not reserve those pitches. Restricting displacement to
  band 4 and above would strand more pitch classes and buy more silence — from G3, the nearest E
  would be 9 semitones up rather than 3 down. The harmony note already reaches down there for the
  same reason.

### Choosing the arpeggio

Above 1500 px/s the hand sweeps. The arranger takes the current chord's tones that are also in the
pentatonic scale — `Fmaj7` loses its F, which is why requirement 2.3 says in-scale rather than
chord tones — and walks 8 of them.

Every chord leaves at least 10 in-scale pitches inside A2..A5, so the start index can always be
pulled back far enough for 8 notes to fit in the sweep's direction without wrapping. Wrapping was
the alternative and it sounds like a mistake: a three-octave jump in the middle of a run.

| Chord | In-scale tones | Count in A2..A5 |
| --- | --- | --- |
| Am7 | A C E G | 13 |
| Fmaj7 | C E A | 10 |
| Cadd9 | C D E G | 12 |
| Gsus2 | G D A E | 13 |

Direction follows `dirY`: up the screen is ascending, because band 0 is the lowest pitch and sits at
the bottom. A hand with no heading yet — the first frame of a new hand id — ascends.

Loudness is `v * 0.88^i`, the eight notes land on `step + i` for `i` in 0..7, and the hand cannot
start another arpeggio for 1.3 s. While its notes are still in flight the hand does nothing else at
all, so a sweep that decelerates does not smear a line over its own arpeggio. That also keeps runs
from overlapping: 1.3 s of cooldown alone would allow the next run to begin six 16ths before the
previous one finished.

The chord is the one current when the run **begins**, and it carries all eight notes. A chord lasts
32 steps and a run is 8, so a run starting in the last seven steps of a chord spills past the
change. Clipping the run would break the eight-note rule and delaying it would put the sound behind
the gesture; a glissando that finishes over the next chord is what a real harp does. Requirement
12.5 is tested in that reading: every note belongs to the chord its run began on.

The whole run sounds on the harp voice rather than changing timbre as it crosses layers. A sweep is
one gesture and should be one instrument.

### The rest of the rules

| Rule | Implementation |
| --- | --- |
| Harmony | above 500 px/s, a second event two indices down `PITCHES` at 45% of the melody note's loudness, on the melody's own voice so the pair reads as one sound. Dropped when the melody note is at index 0 or 1 |
| Bass | the chord's bass pitch (A2, A2, C3, G2), on quarter-note steps 0, 4, 8, 12 only, at most one per beat across all hands, on the bass voice |
| Bells | bands 12-15, on eighth steps 2, 6, 10, 14 only, at most one per beat across all hands |
| Breathing | a per-hand run counter over consecutive eighths with a melody note; at 16 (two bars) the next eighth is skipped and the counter resets |
| Accents | step 0 of the bar at 1.0, step 8 at 0.9, every other eighth at 0.75, multiplied into the loudness the hand's speed produced |

G2 is MIDI 43, a tone below the field's lowest band. The bands stay as they are — 16 pitches from
A2 to A5, so the visuals and the layout do not move — and the bass is simply allowed below them.
The playable floor for the pentatonic invariant is therefore G2, and `scale.ts` gains a named
constant for it rather than letting 43 appear as a literal.

### Hands that blink

Per-hand state is kept for `FORGET_AFTER` (1.3 s) past the last sighting of a hand rather than
dropped the moment it goes missing. Tracking loses a hand for a frame now and then, and `Hand` ids
are documented to survive exactly that. Forgetting state immediately handed a blinking hand a clean
slate: the eighth it had already been served was served again, so one hand could sound two melody
notes on one eighth, leap further than seven semitones, and start an arpeggio over a note it had
just played. The property tests found all three from one generated dropout, which is the argument
for generating hostile input rather than typical input.

Past `FORGET_AFTER` the hand really is gone, pitch memory included, so its first note back may land
anywhere: the leap rule binds a hand the arranger is still holding, not one it has let go of. The
leap property originally claimed the stronger thing, and failed roughly one run in four once a
generated session put a dropout within a float's width of 1.3 s. It now models the amnesia, with a
companion property pinning down the other half — a hand that keeps being seen stays bound by the
rule however long the gaps between frames are — so the exemption cannot swallow the claim. See
`.kiro/specs/played-by-hand/design.md`.

## Chords

`src/sea/chords.ts` holds the progression, because the arranger needs it and `src/sea` may not
import from `src/audio`. `groove.ts` imports it from there for the pad, so the pad and the arranger
cannot disagree about which chord is current: both derive it from the grid step.

| Chord | Voicing | Pitch classes | Bass |
| --- | --- | --- | --- |
| Am7 | A2 E3 G3 C4 | A E G C | A2 |
| Fmaj7 | F2 C3 E3 A3 | F C E A | A2 |
| Cadd9 | C3 G3 D4 E4 | C G D E | C3 |
| Gsus2 | G2 D3 A3 E4 | G D A E | G2 |

No B, which was the clash: the old G major voicing put B3 against the C the sea plays constantly.
Fmaj7's bass is A2 rather than F2 so that the bass line itself stays pentatonic; the pad still
voices the F, which is harmony rather than a note the sea plays, and the pentatonic property in
requirement 12.1 is scoped to arranger output for exactly that reason. The no-B property is scoped
wider: it covers the voicings too.

## The voices

Four voices, as now, all synthesised, all additive except where noise is the point.

| Layer (bands) | Voice | How it is made |
| --- | --- | --- |
| 12-15, top | glass bells | partials 1, 2, 3, 4.2 at 1, 0.35, 0.14, 0.05; ~2.6 s on the fundamental, shorter above; a very quiet mallet tick |
| 8-11 | harp | 6 harmonics at 1, 0.5, 0.28, 0.15, 0.08, 0.04, decaying 1.7, 1.1, 0.72, 0.46, 0.29, 0.18 s |
| 4-7 | drowned voices | sine plus 2nd at 0.25 and 3rd at 0.06, 0.18 s attack, vibrato fading in from 0.3 s, soft lowpass |
| 0-3, bottom | bass | sine plus a little 2nd harmonic, 8 ms attack, 0.75 s decay |

### Why the harp has to be additive

The old pluck was Karplus-Strong: a noise burst circulating through a `DelayNode` whose delay is one
period of the pitch. The pitch is the loop length, so tuning depends on `delayTime` being exact. A
`DelayNode` inside a feedback loop is subject to a minimum of 128 samples — one render quantum —
because the graph has to be cut somewhere to be computable. At 48 kHz that floor is 2.67 ms, which
is one period of 375 Hz. Every pitch above F#4 therefore asked for a shorter loop than it could get,
got 128 samples, and came out at the same wrong pitch. Half the harp band was unplayable.

Additive synthesis has no loop and no minimum, so the pitch is whatever the oscillators are set to.
Six harmonics with separately decaying envelopes give the bright attack and dark tail that makes a
pluck read as a plucked string; the shortest decay, 0.18 s, is what supplies the initial "ping".

The bell keeps its noise tick and the bass drops the old boom's pitch sweep, sub octave and noise
skin: a soft sine on the beat is what requirement 10.2 asks for, and the old boom's downward sweep
made the sea floor sound like a drum rather than a bass.

## Groove and effects

The groove loses its tom, its hats and its two-bar noise swells, and keeps lookahead scheduling
against the audio clock exactly as it is. Kick on steps 0 and 10 of the bar — beat 1 and the "and"
of beat 3, which is where the kick already is — and a very quiet shaker on each of the eight even
steps. The pad becomes sines with soft harmonics over a 1.4 s swell, which leaves room for the new
voices in the same register.

Effects come down rather than change shape. The echo stays a dotted eighth, three 16ths at 90 BPM,
so repeats land on the grid, but its feedback drops from 0.44 to 0.3 and its return comes down. The
reverb is regenerated at about 3 s with a heavier lowpass on the tail, and every layer's send drops.
The old settings were tuned for a sparse sea of single strikes; a melody plus harmony plus a running
arpeggio into a 4.6 s cave with 0.44 feedback is a wash.

## Drawing

Unchanged, including the queue that holds each note's flare back until the audio clock reaches its
scheduled time. The one addition: a harmony, bass or arpeggio note has no touched note of its own,
so `main.ts` resolves one — the note of that pitch nearest the palm, via a small pure helper in
`field.ts`. Without it the sea would sound notes it never lit.

## Testing strategy

Property-based with fast-check, beside the code, as the repo already does. The arranger is driven by
generated hands: random palms, speeds that straddle both thresholds, random touch sets drawn from a
real field, over many frames.

| Property | Where |
| --- | --- |
| Every emitted note is pentatonic and within G2..A5 | `arranger.test.ts` |
| A melody note on beat 1 or 3 is a chord tone whenever one was touched | `arranger.test.ts` |
| One hand's consecutive melody notes are ≤ 7 semitones apart, except across an arpeggio or a dropout past `FORGET_AFTER` | `arranger.test.ts` |
| At most one melody note per hand per eighth | `arranger.test.ts` |
| Arpeggios: 8 notes, consecutive steps, all chord tones, monotonic in the sweep's direction, each 12% quieter, ≤ 1 per hand per 1.3 s | `arranger.test.ts` |
| Bass only on quarter beats, only the chord's bass pitch, at most one per beat | `arranger.test.ts` |
| Bells only off the beat, at most one per beat | `arranger.test.ts` |
| A hand playing every eighth is silent for one eighth after two bars | `arranger.test.ts` |
| Everything emitted lands on the grid, never before it was asked for | `arranger.test.ts` |
| No pitch class B anywhere: progression, voicings, or emitted notes | `chords.test.ts` |
| Scale membership and range; grid quantisation; hand headings; field physics | unchanged files |

Kept as they are: `scale.test.ts`, `grid.test.ts`, `waves.test.ts`. Adjusted: `field.test.ts`, whose
"a note sounds at most once per frame however many hands touch it" becomes "at most once per hand
per frame", because the arranger now needs to know which hand touched what. Deleted:
`scheduler.test.ts`, with the module it covered.

Audio and canvas stay outside the unit tests, as the camera does. They were verified two other ways
instead, with throwaway harnesses rather than committed tests:

- a stub `AudioContext` fed every band pitch to all four voices, which showed each one sounding the
  pitch it was asked for to within 0.000001 cents, the partial ratios as specified (harp 1-6, bells
  1, 2, 3, 4.2, voice 1, 2, 3, bass 1, 2), no `DelayNode` anywhere, and the seven harp pitches above
  350 Hz now distinct where the old loop collapsed them into one;
- the built page in headless Chromium with `createOscillator` instrumented, driven slowly, swept
  hard, and held at the floor and in the shallows: 636 oscillators scheduled, none off the 16th
  grid (worst error 1.4e-14 of a step), a run of eight consecutive harp steps where the sweeps
  happened, 60 fps, and screenshots confirming the sea looks as it did.

## Decisions worth revisiting

- **A vetoed bell or floor note is silence, not a substitute.** It makes the top and bottom of the
  screen sparse on purpose. If the shallows feel dead, the alternative is falling back to the
  nearest non-bell touch.
- **One frame decides an eighth.** Collecting every touch across the eighth and choosing at its end
  would pick a better "nearest the palm", at the cost of a step of latency.
- **The arpeggio is all harp.** Letting it change voice as it crosses layers would be more
  spectacular and less coherent.
- **A sweep belongs to the chord it started on.** If a run spilling over a chord change sounds
  wrong in practice, the alternative is to shorten the run at the boundary and give up the fixed
  eight notes.
- **Thresholds are constants** (1500 px/s, 500 px/s, 1.3 s, 7 semitones, two bars). Every property
  is written against the rule and reads the constant, so they survive retuning.
