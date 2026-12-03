# Design: the haunted sea

## Overview

Everything is in the presentation layers. The table is the whole blast radius:

| Change | Where |
| --- | --- |
| The start screen's words, type and footer | `index.html`, `src/style.css`, `public/fonts/` |
| The moon, its beams, the bats, the murk | `src/ui/hauntedDeep.ts` (new) |
| Rising wisps and will-o'-the-wisp hands | `src/ui/wispOverlay.ts` (new, replaces `palmOverlay.ts`) |
| One answer to `prefers-reduced-motion` | `src/ui/motion.ts` (new) |
| Wiring, and the idle prompt | `src/main.ts` |
| A moon favicon, the page title | `public/favicon.svg`, `index.html` |
| Tests and typecheck on save | `.kiro/hooks/test-on-save.json` (new) |

`src/sea`, `src/audio` and `src/vision` are untouched — `git diff --stat` is the proof. No
dependency is added: the display face is a file in `public/`, not a package.

## The layer stack

The sea was already two canvases stacked by DOM order. It is now three, and the order is the
argument: **each layer may only add light to the one behind it.** Every canvas is light painted on a
transparent background, so nothing in the scenery can darken the water, and the brightest thing on
screen is whatever is furthest forward.

```
.camera     the player, dimmed and pushed blue
.veil       deep water over them
.deep       the moon, its beams, the bats, the murk      ← new
.sea        the notes                                     ← always wins
.overlay    the wisps and the hands' flames
```

That ordering is the answer to the one real risk in this feature. A full moon is a large bright
thing, and a sea of notes at rest is deliberately almost invisible. Putting the moon on its own
canvas underneath, with a disc that tops out at 90% alpha and a halo around 30%, means a note that
sounds still flares over it. The measurement below is the check.

Only `.sea` keeps `mix-blend-mode: screen`. That is a performance result rather than a taste, and
it is the most surprising thing this feature turned up — see "What the browser run measured".

## The deep

### A moon that wobbles without moving

The moon is one pre-rendered sprite: a violet halo gradient, a soft-rimmed pale disc over it, and
three faint maria so it reads as a full moon rather than a lamp. The disc fades to nothing at its
rim instead of ending on a hard edge — the surface is above it, not glass.

Per frame the sprite is redrawn in `MOON_SLICES = 16` horizontal bands, each shifted sideways by its
own slow sine with a phase that lags the band above it:

```ts
const shift = Math.sin(time * 0.55 * motion + i * 0.62) * wobble;   // wobble = radius * 0.05
```

So the wobble travels down the disc, the way refraction does. This was the cheap way to get there:
16 `drawImage` calls of an existing sprite, no per-frame gradient, no shader, no filter. Destination
bands are drawn one pixel taller than their source slice so no seam opens up at fractional scales;
on a gradient that soft the overlap is invisible.

The moon sits at 72% of the window width, not centred. Centred, it sits directly behind the title on
the start screen and the two fight.

### Bats punched out rather than painted

A bat is a silhouette, which on a `screen`-blended canvas is a problem: black is a no-op in `screen`,
so a dark shape painted on this layer would be invisible. The bats are therefore drawn with
`destination-out`, which uses only their alpha and erases what is already on the canvas.

This falls out exactly right. Over the moon, a bat cuts a bat-shaped hole in the light and reads as a
silhouette. Over the murk, it cuts a hole in the fog. Over empty water there is nothing to erase, so
it is simply not there — which matches "flit across the moon" without needing to know where the moon
is. Three wing poses are pre-rendered and cycled at 9 Hz for the flap, each built with a 0.7px blur
so the one hard-edged shape in the scene isn't hard-edged.

Flights are the cadence the requirement asks for: a flight of 2 to 4 bats, strung out behind one
another, then 30 to 60 seconds of nothing. Each bat's `life` is computed from the distance it has to
cover and its speed, so it is retired the moment it clears the far edge rather than on a guess.

### Murk that tiles

Each fog band is one sprite the width of the window. Every blob in it is painted three times — at
`x`, `x - width` and `x + width` — so the sprite tiles seamlessly, and the band can then drift
forever with two `drawImage` calls at `offset - width` and `offset`. Blob positions come from
irrational strides (`0.618…`, `0.414…`, `0.732…`) rather than a PRNG, so the fog is the same every
run and there is no seed to carry.

Surface murk drifts right at 11 px/s, floor murk left at 7 px/s. Opposed directions read as two
different bodies of water rather than one scrolling texture.

### Rendered below the device pixel ratio

The sea canvas draws at the device pixel ratio capped at 2. The deep draws at **half of CSS
pixels**, clamped so the upscale stays 2x in device pixels on any display, because every pixel of it
is a soft gradient with no edge to sharpen. The compositor scales it up for free. A full-window
clear, two drifting fog bands and three rotated beams is the largest area anything in this project
fills per frame, and a quarter of the fill costs nothing visible.

The one place it showed was the moon, and not as softness. See the slice seams below.

### The seam that cost two attempts

The sliced moon looked, at first, like a venetian blind: a bright horizontal stripe at every slice
boundary. Two separate causes, and the first fix hid none of the second.

The slices were drawn with `globalAlpha = 0.9` and a one-pixel overlap, so the overlapping row was
blended twice and came out brighter. Taking the alpha to 1 and baking it into the sprite did not
help, because **the sprite is itself semi-transparent**: `source-over` with a translucent source
composites rather than overwrites, so the overlap still blended twice.

The fix is to make the slices abut exactly, on whole device rows: round the slice height to an
integer number of device pixels, start from a rounded device row, and drop the overlap. Exact
abutment leaves neither a double-covered row nor a hairline crack. The halo moved to its own sprite
in the same change, because it is the one part whose brightness breathes and a per-frame alpha below
1 would bring the stripes straight back.

Beams are drawn before the moon, not after. Drawn after, a beam's soft edge crosses the bright disc
and leaves a visible wedge on its face; drawn before, the light comes from behind the moon, which is
also what it does in life.

## The wisps

`WispOverlay` replaces `PalmOverlay` and owns the same `#overlay` canvas. One class, because both
things on it are the same handful of sprites and something has to own the `clearRect`.

### Souls

`spawn(note)` is called from `showGlowsThatHaveSounded()` in `main.ts`, immediately beside the
existing `ignite(note, velocity)`. That is the one place in the codebase that knows a note is
sounding *now* rather than *soon* — glows are deliberately held back until the quantised sound
arrives — so the wisp inherits that timing for free.

A wisp's rise comes from the note it left: the big heavy orbs of the deep give up slow wisps that
barely climb, the sparks at the surface let theirs go quickly. Alpha is `arriving * left² * 0.72`,
squared so a wisp is faintest for most of its life and never flashes.

The pool is `MAX_WISPS = 24` fixed objects. `freeWisp()` scans for a dead slot and, failing that,
returns the one closest to gone. The cap is doing real work: a harp run is eight notes on one sweep
and two players can be sweeping, so without it a sustained sweep would put sixty wisps in the water.
Overwriting the faintest is the right eviction — the wisp about to vanish is the one nobody will
miss.

### Tails

Each hand gets a `Tail`: two pre-allocated `Float32Array(12)` ring buffers and an id. Positions are
recorded by **distance, not by frame** — a new sample only when the hand has moved 5px, otherwise the
newest sample is dragged along in place. That makes the tail's length a function of how far the hand
has travelled rather than of the frame rate, so a still hand keeps a compact flame and a fast sweep
grows a long one, identically at 30 and 60 fps.

A jump over 260px in one frame is tracking losing the hand and finding it elsewhere, not a sweep, so
the tail starts again instead of stretching across the screen. Hand ids survive brief dropouts by
design, which is exactly why this guard is needed: the id comes back, and without it the tail would
draw a line between where the hand was and where it reappeared.

Slots are claimed by id and recycled stalest-first, so four hands keep four tails and a fifth id
takes over the one nobody has fed.

### The idle prompt

`#nudge` is a DOM element with a 1.4s opacity transition, toggled by a class. `main.ts` records
`handPlayedAt = elapsed` whenever `touchesByHand` is non-empty — a hand in among the notes, not a
note sounding. Those differ in one case that matters: when audio fails to start, nothing ever
sounds, and a prompt keyed off sound would sit there forever telling a player who is already playing
to raise their hands.

`askForHands()` compares the computed state against a cached boolean and returns early when it
hasn't changed, so the common case is a number comparison and nothing touches the DOM.

## Not allocating while drawing

The project rule this feature leans on hardest. Every sprite — moon, beam, two murk bands, three bat
poses, four wisp colours, four flame colours — is built once at construction or on resize. A frame
then consists of `drawImage`, `globalAlpha`, and `save`/`translate`/`rotate`/`restore`.

The trap worth naming: a template-string colour is an allocation. The existing renderer builds an
`hsl(...)` string per rippling note, which is fine at its scale, but this layer draws a few hundred
particles and tails and would be building a few hundred strings a frame. Instead, colour lives in
the sprite and only `globalAlpha` varies. No new code here constructs a string, an array or an object
after construction.

Resize rebuilds sprites, because the beam's height and the murk's width follow the window. Resize is
not a 60 fps path, and the moon sprite is only rebuilt when its radius actually changes.

## Reduced motion

One module, `src/ui/motion.ts`, read live from `matchMedia` so the player can change the setting
without reloading. `motionScale()` returns 1, or `CALM_MOTION = 0.06` when less motion is asked for,
and multiplies drift rates: the murk nearly stops, the moon's wobble and the beams' sway settle, the
flame's flicker holds, a wisp's rise and sideways wander all but cease. The bats don't launch at all
— a silhouette darting across the screen is the one quick movement in the feature, and "stay still"
is a permitted answer.

The rule that is easy to get wrong: **scale movement, never a fade.** A wisp's `life` ticks down with
real `dt` and only its velocity is scaled, so it still clears the water in 1.5s. Scaling the clock
instead would leave calmed wisps hanging there for twenty-five seconds, which is the opposite of the
request. CSS handles its own half: the title's glow animation stops and the chrome's transitions
collapse to 1ms.

## Two small departures

**The old start-screen hint is gone.** "Raise your hands in front of the camera. No camera? Your
mouse works too." is replaced by the three-line how-to, which earns the space better. That sentence
came from `played-by-hand` requirement 2.6; the mouse fallback still announces itself in `#notice`
the moment it happens, which is when a player actually needs to know, so nothing is lost but a line
of start-screen text.

**`src/ui` now has the barrel the steering asks for.** The directory had none and `main.ts` imported
each class by path. This feature adds three more files to it, so `src/ui/index.ts` was the moment to
follow the rule rather than widen the exception. `motion.ts` is not exported: it is internal to the
drawing layers.

## What the browser run measured

Headless Chromium, 1440x900 at a device pixel ratio of 1, software rendering with no GPU. Both
builds ran back to back on the same machine, both refusing the camera so the mouse drives the hand
and tracking speed cannot skew it. Frame times are measured in the page from `requestAnimationFrame`
deltas, over roughly 350 frames each.

| | median | p95 | frames over 20ms |
| --- | --- | --- | --- |
| `main`, idle | 16.7ms | 16.8ms | 0 / 362 |
| `main`, sweeping | 16.7ms | 16.7ms | 2 / 359 |
| this branch, idle | 16.7ms | 16.8ms | 12 / 350 |
| this branch, sweeping | 16.7ms | 16.8ms | 16 / 346 |

So: the median frame is on time, and about 4% of frames take two vsync intervals instead of one.
That is 58 fps against 60.

### Where that 4% is, and where it is not

It is not the drawing. Hiding the deep layer with `display: none` while still drawing every frame of
it returns a clean 60 fps with 1 frame of 360 over budget — the canvas work is free, and all of the
cost is **compositing one more full-window layer**.

The first version of this feature made that much worse by giving two new layers
`mix-blend-mode: screen`: the deep and the wisp overlay. A blend mode forces the compositor to read
back the backdrop, which in software rendering is a full-window read and blend per layer per frame.
Measured at the time: 33.2ms median, 40 fps, 122 of 241 frames over budget. Dropping the blend mode
from both — they are light on transparent over near-black water, where alpha and screen agree —
took the median from 33.2ms back to 16.7ms.

The honest reading of the remaining gap: on this machine the page pays for one extra composited
layer, and software compositing is the slowest possible way to pay for it. On a laptop that
composites on the GPU this is work the GPU does for nothing. If it ever does matter, the next move
is to merge `.veil` into the deep canvas as a pre-rendered gradient sprite, which would put the
layer count back exactly where `main` has it; it was not done here because it trades a CSS
transition for hand-animated alpha and this is a costume, not a rewrite.

### The start screen's glow

The start screen was the worst offender in the first version, at 33.2ms median — worse than the
instrument itself. The cause was `@keyframes` animating `text-shadow` on the title: two shadows, the
outer one blurred 96px, on text up to six rem, repainted every frame. Animating `opacity` instead
and painting the shadow once took it to 16.7ms median with 4 frames of 297 over budget.

### Brightness, which the steering makes a correctness question

"If a screenshot of the idle sea looks bright, it is wrong." Mean luminance of the idle sea, same
two runs:

| | whole screen | lowest third |
| --- | --- | --- |
| `main` | 38.93 | 54.44 |
| this branch | 43.71 | 54.85 |

The water is unchanged — the lowest third, where the floor murk drifts, is within 1%. The whole
screen is up 4.8, and the moon's disc accounts for essentially all of it: it covers 2.8% of a
1440x900 window at around 190 luminance over a backdrop near 20, which is 4.8. The costume adds a
moon and nothing else measurable.

### Memory

Retained heap either side of 580 frames, with a forced collection at each end: **0 KB**, both with
the deep layer drawing alone and with a hand in the water sounding notes. The pools and the typed
arrays are allocated once and the draw loops add nothing.

### The bats, which had to be waited for

Flights were detected by counting pixels inside the moon's inner 80% whose alpha had been punched
below 100 — the disc is drawn at full alpha, so that count is 0 unless something has erased it, and
the halo's slow brightness breathing cannot fool it. Over 150 seconds from page load: flights at
t=34s, t=91s and t=121s, so gaps of 57s and 30s, both inside the 30-to-60-second window, with 60 to
180 pixels of the disc erased at the peak of each.

## What is not tested

Per the project's testing rules, the canvas layers get no unit tests — Vitest runs in Node with no
`document`, and the thing being judged is how it looks. The pool and tail logic that *is* pure
reasoning lives inside the drawing classes rather than in `src/sea`, because inventing a pure module
in the tested-logic directory to host it would be abstraction nobody asked for.

Verification is therefore a browser run, described in the pull request: headless Chromium with
`--use-fake-device-for-media-stream`, screenshots of the start screen, the idle sea and a sweep, the
`?debug` fps readout, and a clean console.
