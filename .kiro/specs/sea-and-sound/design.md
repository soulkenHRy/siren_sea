# Design: the sea and its sound

## Overview

Two new layers sit on top of the existing vision layer.

```
src/vision   hands: id, palm, index fingertip, speed          (already built)
src/sea      the instrument: scale, grid, field, rules of play
src/audio    the sound: four voices, echo, reverb, groove
src/ui       drawing: palm dots (existing), sea renderer (new)
src/main.ts  the frame loop that joins them
```

`src/sea` is pure logic with no browser dependencies beyond types, which is what makes it
property-testable. `src/audio` owns every Web Audio node. `src/ui/seaRenderer.ts` owns the canvas.
Neither of those two knows about the other.

Each directory keeps a barrel (`index.ts`) as its only entry point, following `src/vision`.

## The frame loop

```
poll hands  ->  HandWaves (adds heading)  ->  stepField (physics, touches)
                                                   |
                                          NoteScheduler.request
                                                   |
                                      accepted?  ->  SeaAudio.play (quantised time)
                                                   ->  queue the glow for that time
                     SeaRenderer.draw  <-  notes, waves
```

### Why hand data needs a conversion step

`Hand` carries a palm position and a speed but no heading, and the push should lean the way the
hand is travelling. `HandWaves` keeps the previous palm position per hand id and derives the
heading from the difference, producing a `Wave`. Stable ids are exactly what makes this safe: a
hand that disappears is forgotten, and a new id starts with no heading rather than inheriting one.

This also keeps `stepField` honest: it takes `Wave[]` and knows nothing about cameras or pointers.

## Keeping a careless sweep musical

Three independent restrictions, applied in this order:

1. **Pitch.** `src/sea/scale.ts` only produces A minor pentatonic between A2 and A5: 16 pitches.
   A pentatonic scale has no semitone clashes, so any set of these notes sounds consonant together.
   Nothing elsewhere invents a pitch; the field reads from `PITCHES`.
2. **Time.** `src/sea/grid.ts` snaps a request forward to the next 16th note at 90 BPM. The returned
   time is built as `step * SIXTEENTH` from an integer step, so it is on the grid by construction
   rather than by rounding. Up to 167 ms of delay is added, which reads as tightening rather than lag.
3. **Density.** `src/sea/scheduler.ts` drops a request when the note is still in cooldown (320 ms)
   or when its grid point already holds 4 notes.

Dropping rather than delaying is the important choice in step 3. Pushing excess notes to later grid
points would preserve every note, but a fast sweep would then keep playing for seconds after the
hand stopped, and the sound would lag the gesture. Thinning instead keeps sound and gesture together.

### Light follows sound

Quantising means a note sounds up to a 16th after the hand touched it. Flaring the note on touch
would therefore put the light before the sound. `main.ts` queues each accepted note with its
scheduled time and ignites it when the audio clock reaches that time, so flare and sound coincide.

## The field

`src/sea/field.ts` holds 200 notes. Each is tethered to a home spot by a spring and carried by a
slow sine current.

- **Bands.** 200 notes over 16 bands, remainder spread evenly, so no band is empty.
- **Size and weight.** Radius runs 27 px at the bottom to 3.2 px at the top on a `t^0.78` curve.
  Mass follows radius, so the low orbs move slowly and the high sparks dart.
- **Push.** Impulse falls off with the square of distance, scaled by hand speed and divided by mass,
  and is split between "away from the palm" and "along the hand's heading".
- **Sounding is a closer pass than pushing.** The note lights up only well inside the push radius, so
  the water parts a little ahead of what plays.
- **Edges.** Home spots are inset by radius plus the current's full sway, so a drifting note never
  ends up pinned against an edge. Walls are soft: position clamps and velocity reverses at a third.

## The sound

Four voices, all synthesised. Nothing is loaded from a file.

| Layer (bands) | Voice | How it is made |
| --- | --- | --- |
| 12-15, top | glass bells | five inharmonic sine partials (1, 2, 2.76, 5.4, 8.2) with separate decays, plus a noise tick |
| 8-11 | harp plucks | Karplus-Strong: a noise burst in a delay one period long, lowpassed on each pass |
| 4-7 | drowned voices | three detuned saws through two vowel formants (320 Hz, 780 Hz), slow attack, vibrato |
| 0-3, bottom | deep booms | sine with a fast downward pitch sweep, a sub an octave below, and a filtered noise skin |

Every layer feeds its own bus, each with its own dry level and sends into:

- a **tempo-synced echo**: a dotted eighth (three 16ths, 500 ms) with 0.44 feedback, lowpassed and
  highpassed so repeats darken, and bled into the reverb as they fade;
- a **cave reverb**: a convolver over an impulse response generated at startup, 4.6 s of lowpassed
  decaying noise plus six early reflections offset per channel for width.

A compressor on the master acts as a limiter, so four simultaneous booms cannot clip.

### The groove

`src/audio/groove.ts` books events with the usual lookahead: a 60 ms timer schedules everything
inside the next 350 ms, so timing comes from the audio clock and not from `setInterval`. Soft kick
on steps 0 and 10 of each bar, a low tom on 6, brushed hats on 4, 7, 12, 14, a noise swell every two
bars, and a chord swell every 32 steps through Am, F, C, G. Both the groove and the swept notes
measure from the same origin, so they share one grid.

## Drawing

One pre-rendered glow sprite per band (16 total), drawn with `drawImage` in `lighter` composite
mode. Two hundred radial gradients per frame would be the obvious approach and is far slower;
sprites make the cost a blit, and `lighter` makes overlapping glows bloom.

The canvas is never cleared. Each frame erases a third of the previous one with `destination-out`,
which leaves a wake behind moving notes and keeps the canvas transparent, so the webcam can sit
behind it in the next stage. The canvas is `mix-blend-mode: screen` for the same reason: note light
adds to the water rather than covering it.

At rest the glow is dim, dimmest for the large low orbs, and brightest when a note is struck. That
contrast is the haunted look: dark water with things surfacing in it.

## Testing strategy

The musical rules are properties, not examples, so they are checked with fast-check against
generated inputs, in files beside the code they cover (`src/sea/*.test.ts`), as `src/vision` does.

| Property | Where |
| --- | --- |
| Every note's pitch is in the scale and in range, for any window and population | `scale.test.ts` |
| Quantised times land on the grid, never early, never more than a step late; idempotent; monotonic | `grid.test.ts` |
| A note never replays inside its cooldown, even out of order | `scheduler.test.ts` |
| No grid point ever holds more than 4 notes, including the worst case of the whole sea struck at once | `scheduler.test.ts` |
| Faster hands push harder and play louder; the field returns home; notes stay on screen | `field.test.ts` |
| Headings are unit vectors or zero; hand memory never accumulates | `waves.test.ts` |

Audio and canvas are not unit-tested, matching the repo's treatment of the camera. They were
verified in a browser instead: an instrumented `AudioContext` confirmed 124 scheduled notes with
none off the grid, and screenshots confirmed the resting and struck states.

## Decisions worth revisiting

- **The palm plays, the fingertip does not.** The palm parts the water. Playing with fingertips as
  well would be more expressive, and is a change in `HandWaves` alone.
- **Dropping over delaying.** If the sea feels too thin under a fast sweep, the cap can rise or the
  cooldown shorten before the policy itself needs changing.
- **Scale and tempo are constants.** Nothing stops them being variable, but every property test is
  written against the rule rather than the number, so they would survive it.
