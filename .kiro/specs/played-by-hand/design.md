# Design: played by hand, haunted, and live

## Overview

Four changes, each confined to one layer:

| Change | Where |
| --- | --- |
| The camera plays the sea, with the mouse as the fallback | `src/main.ts` |
| Cold palm markers, fps behind `?debug` | `src/ui/palmOverlay.ts`, `src/main.ts` |
| The player as a dim figure under water | `index.html`, `src/style.css` |
| A bass you can hear on laptop speakers | `src/audio/voices.ts`, `src/audio/groove.ts` |
| Build, test and publish to GitHub Pages | `.github/workflows/deploy.yml`, `README.md` |

Nothing in `src/sea` changes, and no new dependency is added. The tracking layer in `src/vision`
needed no change either: `startCameraHands` already existed, already tracked four hands, and already
reported its failures as a `CameraProblem`. This feature is mostly the act of calling it and dealing
honestly with everything that can go wrong when you do.

## Starting the sea

`startCameraHands` resolves only when both halves are up: the camera is streaming into the `<video>`
element and the worker has the model loaded. It takes an `onCameraReady` callback that fires at the
halfway point, and an `onLost` callback for failures after it has resolved. That shape maps onto the
start sequence directly.

```
click Start
  ├─ SeaAudio.start()            inside the gesture, as browsers require
  │    └─ fails → notice: the sea is silent, the notes still move; carry on
  └─ startCameraHands(video)     start screen stays up, status "Waking the water…"
       ├─ onCameraReady          body.camera-on: the dimmed video appears behind the intro
       ├─ resolves  → run(camera hands)      intro hidden, the sea plays
       ├─ rejects   → fallBackToMouse(problem)
       └─ onLost    → fallBackToMouse(problem)   mid-session, no reload
```

`run()` is unchanged: it stops the old source, hides the intro, shows the heads-up display, and
starts the animation loop on its first call. `fallBackToMouse` drops the `camera-on` class, says one
sentence, and calls `run(new MouseHand())`, so every failure path converges on a playable page.
`CameraHands.stop()` is idempotent, which is what lets `onLost` hand over to a new source safely.

Because the start screen stays up until tracking is ready, the player never sees an empty sea they
cannot play. The status line is the only thing that changes during the wait, and the camera appearing
behind the intro at `onCameraReady` is the signal that the model download is the remaining part.

### Which sentence for which failure

One short sentence per `CameraProblem`, in a lookup table in `main.ts` so the exhaustiveness is the
type checker's problem rather than a reviewer's:

| Problem | Sentence |
| --- | --- |
| `blocked` | Camera access was blocked, so your mouse plays the sea. |
| `missing` | No camera was found, so your mouse plays the sea. |
| `unavailable` | The camera is busy elsewhere, so your mouse plays the sea. |
| `unsupported` | This browser cannot open the camera here, so your mouse plays the sea. |
| `tracking-failed` | Hand tracking could not start, so your mouse plays the sea. |
| `disconnected` | The camera stopped, so your mouse plays the sea. |

A rejection that is not a `CameraError` is treated as `tracking-failed`, which is the only way one
can arise: a bug in the worker plumbing rather than in the camera.

Notices accumulate instead of overwriting. If audio fails and then the camera does too, the player
needs both sentences, and the audio one would otherwise be replaced a moment after it appeared.
Repeats are ignored, so a flapping camera cannot grow the line.

## The look of the camera

A webcam in a lit room is far brighter than this sea, and dropping it in behind the notes undoes the
contrast the whole effect rests on. The treatment is two layers, both translucent, both under the sea
canvas, so light still only ever adds:

1. **A filter on the video.** `brightness(0.26) saturate(0.3) contrast(1.15) hue-rotate(-12deg)`.
   Brightness does the work; desaturation takes out skin tones and clothing colour; the small hue
   rotation pushes what is left towards blue-teal; the slight contrast lift keeps the figure's
   outline readable at that brightness instead of turning it into grey mush.
2. **A veil over it.** A new `#veil` element between the video and the sea canvas, holding a
   radial-gradient vignette (15% opaque at the centre, 92% at the corners) over a blue-teal
   linear-gradient wash. The vignette is what makes the frame fall away into the deep rather than
   ending at the edges of a video.

Both are gated on the `camera-on` class, and both fade in over the same 400 ms as the video, so
nothing snaps. The sea canvas sits above the veil with `mix-blend-mode: screen`, so note glows add
over the top and stay the brightest thing on screen: the veil darkens the water, never the notes.

Measured in headless Chromium against its fake camera (a bright rolling test pattern, so a harsh
test), with the notes hidden to isolate the camera's own contribution: mean luminance falls from
0.397 untreated to 0.054 treated, and the brightest pixel from 0.78 to 0.12. With the sea drawn back
in, the whole idle screen means 0.162, its brightest pixel is 0.99 — a note — and only 3% of pixels
are above half brightness. The notes are eight times brighter than anything the camera contributes.

Using filters and gradients rather than drawing the video into a canvas keeps this on the compositor
and costs no frame time, which matters with tracking already running.

## Palm markers and the fps readout

Markers were coloured by golden-angle hue steps, which is a good way to make ids distinguishable and
a bad fit for a cold palette: it puts oranges and magentas over the water. They now cycle a
four-colour palette taken from the sea's own layers, hues 172 to 196 from teal to near-white, and ids
only ever grow, so `id % 4` keeps a hand's colour stable for as long as its id lives.

The fps readout is a developer's tool, so `main.ts` only calls `fps.tick` when the URL carries
`?debug`. `FpsCounter` is untouched: it reveals the element itself on its first report, so not
ticking leaves it hidden.

## A bass you can hear

The measured problem: playing the sea floor added under 2 dB over the backing in every frequency
band. Three causes, compounding.

- `playBass` was a sine plus a 16% second harmonic, under a 520 Hz lowpass.
- Its pitches are 98 to 131 Hz (G2, A2, C3), and the pad's lowest voice already holds that same
  pitch class continuously, with a sub-bass an octave below it on top of that.
- Laptop speakers reproduce very little below about 200 Hz, so what little got through was the part
  the hardware throws away.

The fix gives the voice something to say in the region that is both audible on small speakers and
unoccupied by the pad:

```ts
const partials: readonly Partial[] = [
  [1, 1, 0.8],     // ratio, amplitude, decay in seconds
  [2, 0.9, 0.55],
  [3, 0.6, 0.4],
  [4, 0.35, 0.3],
  [5, 0.22, 0.2],
];
```

Partials 2 to 5 land between 196 Hz and 655 Hz depending on the note, so the lowpass opens from
520 Hz to 1.2 kHz to let them through, and the body gain is 0.8 across a stack that sums to 3.07.
Each partial decays faster than the one below it, so the note is bright for its attack and down to
the fundamental's hum within half a second: a pluck, not a drone. It uses the same `stack` helper as
the harp, which is where that shape already lives.

The first attempt at these numbers (partials at 0.62, 0.36, 0.21, 0.12, decaying 0.4 s down to
0.11 s) measured only +3.3 dB at 200–500 Hz, which is barely a perceptible change in level. The
partials above were chosen by measuring three candidates and taking the quietest one that was
clearly audible, rather than the brightest: a set with the second partial as loud as the fundamental
reached +10 dB but sounded like a twangy electric bass rather than something under water.

The pad's sub-bass drops from 0.12 to 0.05. It is a continuous tone an octave below the chord root
and was the main thing masking the bass; lowering it loses nothing, because the voicing's own root
still carries the bottom of the pad.

Pitch, placement and loudness rules are untouched: the arranger still decides the bass note, still
only on quarter-note beats, still one per beat.

### What the offline render measured

A throwaway `OfflineAudioContext` harness (not committed: Web Audio is hardware-bound, and the
steering says to verify those layers in a browser and report what was checked) rendered one A2 floor
note over the pad and compared it with the pad alone. It imported the real `playBass` and the real
pad through the Vite dev server, so the thing measured is the thing that ships, and ran each version
against its own pad: the old bass under the old 0.12 sub-bass, the new bass under the new 0.05 one.
Both renders go through the engine's layer-bus, master and limiter gains. Energy per band comes from
a 32768-point FFT under a Hann window centred on the note's onset, with the analyser checked first
against a known 300 Hz sine.

Gain over the pad alone, at velocity 0.2, which is what a slow hand on beat 1 produces:

| Band | Before (old bass) | After |
| --- | --- | --- |
| 80–200 Hz | +6.7 dB | +6.0 dB |
| 200–500 Hz | +0.5 dB | **+8.0 dB** |
| 500–1000 Hz | +0.0 dB | **+6.6 dB** |

At velocity 0.4 the same bands gain +10.8, +13.3 and +11.2 dB. The 200–1000 Hz region, which is the
part a laptop speaker can actually reproduce, goes from inaudible to the loudest thing in the event,
and the measurement reproduces the reported fault exactly: the old bass added half a decibel there.

Peak sample with the note is 0.32 at velocity 0.2 and 0.60 at 0.4, so nothing clips and the limiter
is barely working. Above 1 kHz the pad has essentially no energy (1.1e-8 against 1.1e5 in the bands
below), so the ratio there is meaningless; in absolute terms the new voice adds about 1 unit of
energy up there, which is the 4 ms attack's tick.

Centring the analysis window turned out to matter more than anything else measured here. A window
that starts at the onset puts the Hann taper's zero on the attack, which is exactly where a pluck's
upper partials are, and reports them as absent: the first run of this harness measured 0 dB across
200–1000 Hz for a voice that was plainly putting energy there.

## Publishing

`.github/workflows/deploy.yml`, on every push to `main` and on demand:

- **build job** — checkout, Node 22.12 with the npm cache, `npm ci`, `npm test`, `npm run build`
  (which type-checks first), then `actions/configure-pages` and `actions/upload-pages-artifact` with
  `path: dist`.
- **deploy job** — `needs: build`, the `github-pages` environment, `actions/deploy-pages`.

Tests and the build come before the upload, so a red test deploys nothing and the live site keeps the
last good version. Permissions are the three Pages deployment needs. `concurrency` is a single `pages`
group with `cancel-in-progress: false`, because cancelling a deployment halfway is how a live site
ends up serving a partial upload.

Action versions follow GitHub's current Pages documentation (`configure-pages@v5`,
`upload-pages-artifact@v4`, `deploy-pages@v4`) rather than the newest tags, which is the combination
the docs and the ecosystem have settled on.

No Vite change was needed: `base: './'` was already set, so the built site works from the
`/siren_sea/` sub-path Pages serves it from. That was verified by serving `dist/` under a sub-path
locally, not assumed.

## The leap property, which was flaky before any of this

Putting `npm test` in front of the deployment made an existing flake load-bearing, so it is fixed
here. `arranger.test.ts > never leaps more than seven semitones` failed about one run in four — two
of eight runs at `c802af1`, before this branch, with `src/sea` byte-identical.

The arranger keeps per-hand state for `FORGET_AFTER` (1.3 s) past the last sighting of a hand, so a
hand that blinks for a frame keeps its previous pitch and stays bound by the 7-semitone rule. Past
that it is deleted, pitch memory included, and the first note back may land anywhere. The property
modelled only the arpeggio exemption, so any generated session with a dropout just over 1.3 s was a
failure — and fast-check duly found one landing within a float's width of the boundary: a hand last
seen at 0.00833 s and a later frame at 1.30833 s, where the subtraction gives 1.3000000000000003.

The fix is in the test, not the arranger. The behaviour is deliberate and documented in
`melodic-sea`'s design, and the property was claiming more than the design does:

- The property now walks frames in order, tracks when each hand was last seen, and clears its
  expected pitch once a hand has been missing for `FORGET_AFTER`. The comparison carries a 1e-6
  margin, so the claim does not rest on the last bit of a float at the boundary.
- A companion property keeps the exemption honest: a hand present in every frame is held to the leap
  rule however long the gaps between frames are, up to 3 s each. Without it, a future change could
  satisfy the first property by forgetting hands sooner.

Both properties fail if `closeTheLeap` is made to return its input, so they still have teeth. The
suite then passed 20 runs out of 20.

## What this does not touch

`src/sea/arranger.ts`, `chords.ts`, `grid.ts` and `field.ts` are unchanged, and so is `src/vision`.
The only test change is the one above. Nothing new is unit-tested: the four changes are a DOM wiring
sequence, CSS, a synth timbre and a CI workflow, and the steering is explicit that hardware-bound
layers are verified in a browser instead. The browser checks are recorded in `tasks.md`.
