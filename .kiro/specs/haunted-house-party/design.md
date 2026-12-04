# Haunted house party: design

## The shape of the change

Nothing is restructured. The four-layer stack from `haunted-sea` is exactly as it was — camera and
veil, `#deep`, `#sea`, `#overlay` — and every decoration goes onto `#deep`, the canvas that already
held the moon. No layer is added, because the previous spec measured that the frame budget is layers
and not drawing.

Files touched, and why:

| file | change |
|---|---|
| `src/sea/layers.ts` | the four `hsl` tuples, and only those |
| `src/ui/hauntedDeep.ts` | rewritten: harvest moon, rim-lit bats, graveyard, webs, spider, sheet ghost, fog |
| `src/ui/seaRenderer.ts` | resting brightness, warm hand wake, three per-frame allocations removed |
| `src/ui/wispOverlay.ts` | wisps become sheet ghosts; hand flame turns ghost-green with an orange core |
| `src/main.ts` | one line: the beat phase passed to `deep.draw` |
| `src/style.css` | the palette, the webcam filter, the veil, the start screen, the chrome offsets |
| `index.html` | font preload and `theme-color` |
| `public/fonts` | Creepster in, IM Fell English SC out |

## Decisions worth recording

### Colour lives in one place, and changing it changed brightness

`LAYERS` in `src/sea/layers.ts` is the single definition of note colour: `buildSprite`, the ripple
stroke and the wisp sprites all read it. Four tuples re-tint the whole sea. The `echoSend` and
`reverbSend` fields sit in the same objects and were left alone, which is the whole of this spec's
contact with `src/sea`.

What was not obvious: **the hue change was a brightness change.** Luminance is weighted about
0.21/0.72/0.07 across red, green and blue, so a ghost-green note at lightness 58 is far brighter
than the teal it replaced, and an orange one brighter than navy. Two hundred resting notes in the
new palette measured a mean of **0.21** on the idle screen, against the steering's rule that an idle
screenshot which looks bright is wrong. The resting coefficients in `seaRenderer.ts` came down by
roughly 45% — they are now named constants with that reasoning attached — and the flares stand out
against the dark field again. This is the one change here that is a correctness fix rather than
decoration.

### The beat comes from the grid, not from the audio

The candles pulse on the groove. `src/sea/grid.ts` already defines `BEAT` at 90 BPM and `SeaAudio`
already exposes `now` as seconds on the timeline the grid is measured on, so `main.ts` computes the
phase itself and passes it in:

```ts
const beats = (audio === null ? elapsed : Math.max(0, audio.now)) / BEAT;
deep.draw(dt, elapsed, beats - Math.floor(beats));
```

Nothing was added to `src/audio` and nothing in it is called for this. Before Start there is no
audio clock, so the page clock stands in at the same tempo and the start screen still has a pulse
in it; after Start the pumpkins and the bass line are on the same clock and cannot drift apart.

The pulse itself is `(1 - phase) ** 3`: it lands on the beat and is gone before the next one. Cubed
rather than linear so it reads as a candle swelling, which keeps the steering's "never an on and an
off" while still being clearly rhythmic.

### Bats are lit from behind, not punched out

The old bats were drawn with `destination-out`, erasing the scenery so a silhouette darkened
whatever it crossed without knowing its colour. Elegant, and the reason they were invisible: over
dark water there is nothing to erase.

The sprite now carries its own light. A near-black body is painted over a wider, blurred purple
pass, so a thin purple rim is left showing all the way round, and the whole thing is drawn
`source-over`. Over the moon it is a silhouette; over dark water the rim is what you see. One draw
per bat either way.

This makes bats the first thing in the scenery that darkens the water rather than adding to it.
That is a deliberate exception to the layer's old invariant, taken because the requirement is that
you can see them, and it is recorded in the steering next to the rule it breaks. The pumpkins,
tombstones and spider take the same exception, and all of them sit at the edges of the screen rather
than across the water being played.

### Carved faces are holes, not paint

A jack-o'-lantern is three draws:

1. the candle glow, additive, behind everything;
2. the gourd, opaque, with the face cut clean through it by `destination-out` at build time;
3. the face again, as amber light, additive.

Because the face is a hole in the body, the glow behind shines out of it without anything having to
line the two up at draw time. The flicker and the beat pulse are one `globalAlpha` each. Three
carved faces are built and cycled along the row so no two neighbours match.

### The sheet ghost leans instead of rippling

The moon wobbles by being redrawn in 24 horizontal slices, and the hard-won lesson in that code is
that a translucent sprite drawn in slices stripes unless every slice lands on a whole device row.
The drifting ghost is far more translucent still, at `globalAlpha` 0.3, so slicing it would have
been the striping problem at its worst. It is one `drawImage` inside a transform instead — a slow
lean, a slow vertical stretch and a slow vertical drift, three sines — which reads as wobbling cloth
and cannot stripe.

### Nothing allocates in a frame, now including the sea

`hauntedDeep.ts` and `wispOverlay.ts` were already allocation-free. `seaRenderer.ts` was not, and
the Halloween pass closed the gap because the spec asked for it:

- the trail erase colour was a template string per frame → a module constant;
- the ripple colour was an `hsl(...)` built per rippling note → one string per layer, built once;
- each hand's wake was a `createRadialGradient` plus two colour strings per hand per frame → a
  pre-rendered sprite, drawn scaled by the hand's speed.

The wake sprite also carries the new colour: candle-warm at the palm fading to ghost green, so the
water agrees with the fire the hand is holding.

### Creepster replaces the one display face

The steering allows one self-hosted display face and forbids a second. Creepster is self-hosted as
`public/fonts/creepster-latin-400.woff2` (latin subset, 28 KB) with `Creepster-OFL.txt` beside it,
and the IM Fell English SC woff2 and licence were deleted in the same change. The count stays at
one. IM Fell set nothing but the title, so nothing else moved.

### The chrome had to move

The graveyard stands exactly where the HUD, the idle nudge and the footer credit used to sit. All
three now clear it by a `--graveyard` custom property (`min(20vh, 186px)`) that tracks the pumpkin
sizing, and every line of text along the bottom gained a shadow dark enough to survive candlelight
behind it. The alternative — leaving a readout lying across a lit jack-o'-lantern — failed the
steering's own rule that chrome stays out of the way.

## Performance

Headless Chromium, 1440x900, DPR 1, software rendering, no GPU. **Hand tracking blocked and the
mouse driving** in every run below, for the reason in the last row of the second table.

### At the vsync cap: what the player gets

| | median | p95 | frames over 20 ms |
|---|---|---|---|
| `main`, start screen | 16.66 ms | 16.67 ms | 0 / 359 |
| branch, start screen | 16.66 ms | 16.67 ms | 3 / 356 |
| `main`, sea idle | 16.67 ms | 16.67 ms | 1 / 359 |
| branch, sea idle | 16.67 ms | 16.67 ms | 1 / 359 |
| `main`, sweeping | 16.67 ms | 16.67 ms | 6 / 353 |
| branch, sweeping | 16.67 ms | 16.67 ms | 9 / 351 |

A clean 60 fps, indistinguishable from `main`. This is better than the `haunted-sea` branch managed
(12 to 16 frames over budget), because that spec's cost was a composited layer and this one's is
drawing.

### Off the cap: where the headroom went

A capped `requestAnimationFrame` reads 16.67 ms whether the frame cost 14 ms or 16.6 ms, so these
runs add `--disable-frame-rate-limit --disable-gpu-vsync` and the interval becomes the frame's cost.
Run-to-run noise is a few tenths of a millisecond.

| scenario | `main` | branch |
|---|---|---|
| no camera, everything drawn | 13.76 ms | **14.81 ms** |
| no camera, `#deep` hidden but still drawn | 13.89 ms | 14.61 ms |
| no camera, `#sea` hidden but still drawn | 12.82 ms | 14.15 ms |
| camera on, the new filter | 13.68 ms | 14.98 ms |
| camera on, no filter at all | 13.74 ms | 15.64 ms |
| camera on, the old 4-function filter | 14.26 ms | 14.95 ms |

What that says:

- **The whole feature costs about 1 ms a frame**, against a 16.67 ms budget. All of it is drawing:
  hiding `#deep` while still drawing every frame of it saves 0.2 ms, so its composite is almost
  free, exactly as the previous spec found.
- **The webcam's filter chain is free.** Six filter functions measure the same as the old four
  (14.98 against 14.95, inside the noise), and the same as none. The brightening cost nothing.
- **The blend mode is still the expensive thing.** Hiding `#sea` — the one layer with
  `mix-blend-mode: screen` — saves 0.7 ms on the branch and 0.9 ms on `main`, which remains the
  largest single composite on the page and the reason no second blended layer was added.

The first draft measured 15.74 ms. A third of the extra came back by trimming fill rather than
cutting anything out of the picture: the moon's halo from 2.25 to 1.95 radii, the beams from 1.4 to
1.15 radii wide and 0.8 to 0.68 of the window tall, the candle glow from 1.9 to 1.5 gourd widths,
the webs from 0.21 to 0.18 of the width, and the three fog bands from 0.2/0.26/0.2 to
0.17/0.22/0.17 of the window height. Area is what costs, and it grows with the square.

### Hand tracking dwarfs all of it, and did before this change

With the camera playing and MediaPipe running inference on the CPU, the page runs at **33.33 ms a
frame, 30 fps — identically on `main` and on this branch** (`main`'s p95 is worse: 66.66 ms against
50.01 ms). That is the tracker in software rendering with no GPU, it is not what this spec touched,
and it is why every measurement above blocks `hand_landmarker.task`. Measuring with it on would
have reported the tracker's cost as the feature's.

## Brightness

Same harness, same fake camera, note layers hidden, veil included — the method the `played-by-hand`
spec used to get its 0.054.

| | mean | peak | over half brightness |
|---|---|---|---|
| the fake camera untreated | 0.414 | 0.78 | 8.9% |
| treated, old cold filter | 0.054 | 0.12 | — |
| **treated, this filter** | **0.167** | 0.61 | 5.9% |

0.167 is inside the 0.15 to 0.2 the requirements ask for and **3.1 times** the old figure. The
filter is `grayscale(1) brightness(0.9) contrast(1.72) sepia(0.62) hue-rotate(55deg) saturate(2.1)`:
greyscale and contrast make the spectre, and the `sepia`/`hue-rotate`/`saturate` trio is how a
greyscale image gets tinted green with filters alone. Brightness and contrast are the pair that set
the mean — the sweep that chose them put 0.86/1.75 at 0.156 and 0.95/1.70 at 0.195 — and nothing
else in the chain is load-bearing.

The player's brightest pixel is **0.61** where a sounding note reaches **1.0**, so the sea is still
the brightest thing on screen. The whole idle screen with the camera on measures 0.239 mean, rising
to 0.262 under a sweep.

## What was checked, and how

`npm test` (59 property-based tests, 8 files) and `npm run typecheck` both pass. The canvas layers
get no unit tests, per the steering: they are verified in a browser instead, with a throwaway
Playwright harness kept outside the repo.

Screenshots taken and inspected: the start screen; the sea at rest with the player visible; a sweep
caught mid-gesture with flares, ripples and sheet ghosts in frame; a 300 px crop of a parked hand to
confirm the flame reads as green fire with an orange core; the treated player alone; and a 46-frame
one-per-second timeline to catch the flock and the drifting ghost.

The timeline also measured the bats. Purple rim-lit pixels in the upper screen sit at a steady
baseline every single frame — the resident bat orbiting the moon — and spike at t≈15-19 s and
t≈37-41 s, a gap of about 22 seconds, inside the 15 to 25 required. A frame at t=16 s carries a
flock of five plus the moon bat; the drifting sheet ghost is on screen across most of the window,
clearest mid-sea at t=26 s.

The console carries five messages, all of them MediaPipe's own native logging (an XNNPACK delegate
notice, two feedback-manager warnings, a `NORM_RECT` warning and an OpenGL notice) and all of them
present on `main`. Nothing from this project's code appears. The `CameraError` lines in the
measurement runs are the harness deliberately blocking the model.

## What was deliberately not done

- **No change to sound.** `src/audio`, the arranger, the chords, the scale and the grid are
  untouched. The beat is read, never driven.
- **No change to the physics or the tracking.** `src/sea/field.ts` and `src/vision` are untouched.
- **No new layer, and no second blend mode.** The reason is in the tables above.
- **No committed browser harness.** The steering asks for hardware-bound layers to be checked in a
  browser and reported, not for a Playwright dependency in a project whose dependency list is four
  packages long.
