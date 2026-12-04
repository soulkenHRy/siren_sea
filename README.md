# Siren Sea

### ▶ Play it: [soulkenhry.github.io/siren_sea](https://soulkenhry.github.io/siren_sea/)

A browser instrument for the Kiroween hackathon. Your webcam becomes a sea of glowing musical
notes, and you play it by sweeping your hands through the water.

Press **Start**, allow the camera, and raise your hands. Up to four hands are tracked, so two people
can play together. Without a camera, the mouse plays the sea instead.

Everything runs in the browser. There is no backend, and the video never leaves your device.

## What works today

**The sea and its sound.** 200 glowing notes fill the screen, and sweeping through them plays:

- Every note is in **A minor pentatonic from A2 to A5**, 16 pitches, one horizontal band each.
  Low notes are big slow orbs at the bottom; high notes are small twinkling sparks at the top.
- A hand **pushes notes like a wave**. They light up, sound, and drift back to their home spots.
  Moving faster pushes harder and plays louder.
- The sea **arranges what it plays**, so any movement comes out as a melody. A slow hand draws one
  note per eighth, the note nearest its palm, preferring the current chord's notes on beats 1 and
  3 and never leaping more than a fifth. A fast sweep throws an **eight-note harp arpeggio** through
  the chord. Faster movement adds a harmony below the line, the sea floor answers with a bass note
  on the beat, the shallows ring bells off the beat, and a hand that plays for two bars takes a
  breath.
- Four voices by depth, top to bottom: **glass bells, harp, drowned "ooh" voices, bass**, all
  synthesised from stacks of sines with Web Audio. There are no audio files. The bass is a soft
  pluck whose upper partials sit between 200 Hz and 1 kHz, which is the part of the spectrum a
  laptop speaker can reproduce, so the sea floor is audible rather than a rumble you have to
  imagine.
- Everything snaps to a **16th-note grid at 90 BPM**.
- A tempo-synced echo and a cave-sized reverb over everything, and a quiet backing groove of soft
  kick and shaker under a pad moving through **Am7, Fmaj7, Cadd9, Gsus2** that never stops.
- Sound starts when you press **Start**, as browsers require.

**The hands that play it.** The webcam is the instrument's input:

- Up to **4 hands** tracked with [MediaPipe Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker),
  running in a Web Worker so tracking never stutters the animation.
- For each hand: a stable id, palm center, index fingertip, and speed, all in screen pixels.
- The start screen stays up with **"Waking the water…"** while the camera opens and the model
  downloads, and the sea appears once tracking is ready.
- The **mouse acts as one hand** with the same data whenever the camera cannot play: blocked,
  missing, busy, unsupported, or lost mid-session. The page says which in one line and keeps going.

**The look.** A haunted house party on the water: a harvest moon over a sea of orange, green,
purple and ember notes, with rim-lit bats crossing it, a sheet ghost drifting past, and a graveyard
of carved pumpkins and tombstones standing in green and purple fog along the bottom edge. The
pumpkins' candles pulse on the beat of the groove. A sounded note gives up a little sheet ghost;
each hand carries green fire with an orange core.

The webcam turns the player into a green spectre — greyscale, high contrast, tinted ghost green,
vignetted — bright enough to be plainly visible while the notes stay the brightest thing on screen.
Measured against a bright test pattern, the treatment puts the camera's mean luminance at 0.17 and
its brightest pixel at 0.61, where a sounding note reaches 1.0.

The plans, as requirements, design and tasks, are in
[`.kiro/specs/sea-and-sound/`](.kiro/specs/sea-and-sound) for the sea itself,
[`.kiro/specs/melodic-sea/`](.kiro/specs/melodic-sea) for the way it makes music,
[`.kiro/specs/played-by-hand/`](.kiro/specs/played-by-hand) for the hands and the deploy, and
[`.kiro/specs/haunted-house-party/`](.kiro/specs/haunted-house-party) for the way it looks.

## Run it

The quickest way to play is the [live site](https://soulkenhry.github.io/siren_sea/). To run it
locally you need Node 22.12+ (or 24+).

```bash
npm install
npm run dev
```

Open the printed URL (http://localhost:5173), click **Start**, allow the camera, and raise your
hands. Sound only begins on that click, because browsers refuse to start audio before a gesture.

Two things to expect on the first start: the browser asks for the camera, and the hand model (about
7.8 MB) downloads from Google's model host, which the browser then caches. The start screen stays up
with a status line until both are done. Browsers only grant camera access on `localhost` or over
HTTPS, which is why the live site is on GitHub Pages.

If you deny the camera, have none, or it is busy elsewhere, the sea is played by the **mouse** and
the page says so. Add `?debug` to the URL for a frames-per-second readout, including the tracking
rate.

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server with hot reloading |
| `npm test` | Property-based tests, once |
| `npm run typecheck` | TypeScript, no emit |
| `npm run build` | Type-check, then build into `dist/` |
| `npm run preview` | Serve the built `dist/` locally |

## Hand data

`src/vision` is the whole tracking layer, and `src/vision/index.ts` is its only entry point.
Both the webcam tracker and the mouse fallback implement one interface, so the rest of the app
never needs to know which one is running:

```ts
import { startCameraHands, MouseHand, type Hand } from './vision/index.ts';

const source = await startCameraHands(videoElement); // or: new MouseHand()

function frame(now: number) {
  for (const hand of source.poll(now)) {
    hand.id;       // stable while the hand stays tracked, never reused
    hand.palm;     // { x, y } palm center, screen pixels
    hand.indexTip; // { x, y } index fingertip, screen pixels
    hand.speed;    // palm speed in pixels per second, never negative
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
```

Positions are CSS pixels in the mirrored view, measured from the top-left of the window, so they
line up with what the player sees and can be drawn or compared against note positions directly.

`poll()` returns the most recent result rather than waiting for a new one, so call it once per
animation frame and let it run at display rate while tracking runs at whatever rate the machine
manages.

### How the pieces fit

| File | Role |
| --- | --- |
| `camera.ts` | Opens the webcam; turns browser errors into a `CameraProblem` |
| `handWorker.ts` | Runs MediaPipe in a worker; picks the GPU or CPU backend |
| `cameraHands.ts` | Feeds camera frames to the worker, maps results to the screen |
| `mapping.ts` | Camera frame to screen coordinates, with the mirror and the crop |
| `tracker.ts` | Matches hands between frames to keep ids stable |
| `speed.ts` | Smoothed speed from timestamped positions |
| `mouseHand.ts` | The no-camera fallback: the pointer as one hand |

Three details worth knowing if you change this layer:

- **One frame in flight.** New camera frames are dropped while the worker is busy, instead of
  queueing. Hand data is then always as fresh as the machine can manage, and never a growing
  backlog.
- **Backend choice.** MediaPipe needs WebGL to turn frames into tensors whichever backend runs
  the model. When WebGL itself is emulated on the CPU (hardware acceleration off, or a
  blocklisted driver), the GPU backend measured about ten times slower than the CPU one, so the
  worker checks the renderer and picks accordingly.
- **Mirroring happens twice, consistently.** CSS flips the video for display, and
  `cameraToScreen` flips the coordinates to match. Change one and you must change the other.

## How the sea works

`src/sea` is the instrument, `src/audio` is the sound, and `src/ui/seaRenderer.ts` draws it.
`src/sea` is pure logic with no DOM and no Web Audio, which is what makes it property-testable.

| File | Role |
| --- | --- |
| `sea/scale.ts` | A minor pentatonic, A2 to A5, and MIDI to frequency |
| `sea/grid.ts` | The 90 BPM 16th-note grid, its eighths, beats and accents |
| `sea/chords.ts` | The progression, and which of its notes the sea may play |
| `sea/arranger.ts` | What actually sounds: melody, arpeggio, harmony, bass, bells, breath |
| `sea/field.ts` | 200 notes, their layout, and the spring physics of a passing hand |
| `sea/waves.ts` | Hands to waves: adds each hand's direction of travel |
| `sea/layers.ts` | The four depth layers and their colours and sends |
| `audio/voices.ts` | The four synth voices |
| `audio/groove.ts` | The backing kick, shaker and pad |
| `audio/engine.ts` | Layer buses, echo, cave reverb, master limiter |
| `ui/seaRenderer.ts` | Glow sprites, additive compositing, the fading wake |

A sweeping hand touches dozens of notes in a fraction of a second. Playing them all is a cloud of
pitches, so the arranger decides instead of permitting: the touches say where a hand is, and its
rules say what that should sound like. Pitch never leaves the pentatonic scale, which has no
clashing intervals, and every sound is snapped forward onto the 16th-note grid.

Four details worth knowing if you change this layer:

- **Density is bounded by the rules, not by a cap.** One melody note per hand per eighth, one
  harmony behind it, one arpeggio note per 16th, one bass note and one bell per beat. Nothing is
  queued onto a later grid point: that would keep the sea playing after the hand stopped.
- **Hand state outlives a dropout.** Tracking loses a hand for a frame now and then, so the
  arranger remembers each hand for 1.3 s after it was last seen. Forgetting sooner lets a blinking
  hand play the same eighth twice.
- **Light waits for sound.** Quantising delays a note by up to 167 ms, so `main.ts` holds its flare
  back until the audio clock reaches the scheduled time. Flaring on touch puts the light early.
- **The canvas is never cleared and never opaque.** Each frame erases a third of the last one, which
  leaves a wake and lets the darkened webcam show through behind the sea.

## Tests

```bash
npm test
```

The interesting properties hold for every input, not just a few examples, so they are checked
with [fast-check](https://fast-check.dev):

- **Every note is playable.** For any window size and any population, every note's pitch is in A
  minor pentatonic and within A2 to A5, and its frequency matches its pitch.
- **Quantised times land on the beat grid.** For any request time, the result is an exact multiple
  of a 16th note, never earlier than asked and never more than one step late. Quantising is
  idempotent and monotonic, and survives NaN, infinities, and magnitudes that overflow the division.
- **Everything the sea plays is in the scale.** For any spell of play, every melody, harmony,
  arpeggio and bass note is in A minor pentatonic, between G2 and A5, and is never a B — not in a
  note, a voicing or the pad.
- **The melody holds its shape.** No hand ever plays more than one note per eighth; consecutive
  notes from one hand are never more than 7 semitones apart, except straight after an arpeggio or
  after a dropout long enough that the arranger has forgotten the hand; a hand that keeps being
  seen is held to the rule however long the gaps between frames are; and a note on beat 1 or 3 is a
  chord tone whenever the hand was touching one.
- **A sweep is a real arpeggio.** Eight notes on consecutive 16ths, all tones of the chord it began
  on, running the way the hand moves, each 12% quieter than the last, at most one per hand every
  1.3 s, and never over its own tail.
- **The sea keeps its places.** The bass sounds only on beats and only the chord's bass note, bells
  only off the beat, one of each per beat; a hand playing every eighth goes quiet for one after two
  bars.
- **The wave behaves.** A faster hand pushes further and plays louder, the field drifts back to its
  home spots once hands are gone, notes stay on screen under four hands at absurd speeds, and every
  hand that reaches a note reports it once a frame.
- **Hand headings are sane.** Every heading is a unit vector or zero, positions are always finite,
  and the memory of hands never accumulates.
- **Camera-to-screen mapping stays on screen.** For any landmark (including the out-of-frame
  values MediaPipe reports, and NaN or infinity), any camera resolution, and any window size,
  the mapped point is inside the window. A second property pins down the mirror: the camera's
  left half lands on the screen's right half, while up stays up.
- **Hand speed is never negative.** For any sequence of positions and timestamps, including
  repeated, backwards, and non-finite ones, every speed is finite and at least zero, both from
  the estimator and from every hand the tracker reports.

## Deploy

Every push to `main` runs [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml), which
installs with `npm ci`, runs `npm test`, builds, and publishes `dist/` to GitHub Pages at
[soulkenhry.github.io/siren_sea](https://soulkenhry.github.io/siren_sea/). Tests and the build come
before the upload, so a failure deploys nothing and the live site keeps the last good version. The
workflow can also be run by hand from the Actions tab.

Deploying from Actions needs the repository's Pages source set to **GitHub Actions** (Settings →
Pages), which is a one-time setting.

The build is a static site, so any other static host works too.

```bash
npm run build   # writes dist/
```

Asset URLs are relative, so `dist/` can be served from a domain root or from a sub-path such as
`https://<user>.github.io/siren_sea/` with no configuration.

Two things to check on the host:

- **HTTPS is required.** Browsers refuse camera access otherwise. GitHub Pages, Netlify, Vercel,
  and Cloudflare Pages all provide it.
- **Serve compressed.** MediaPipe's WebAssembly runtime is about 14.7 MB uncompressed and 4.2 MB
  gzipped, and it dominates the download. Most hosts compress automatically; a self-managed nginx
  or Apache needs `application/wasm` added to its gzip or brotli types.

No special headers are needed. The site does not use `SharedArrayBuffer`, so cross-origin
isolation (`COOP`/`COEP`) is not required.

## Requirements

Chrome or Edge 94+ on desktop. Tracking needs `requestVideoFrameCallback`, `VideoFrame`,
`OffscreenCanvas`, module workers, and WebGL. Safari and Firefox can run the page, but their
support for this combination varies; when tracking cannot start, the mouse fallback takes over
and says so.

## Credits

Hand tracking by [MediaPipe Tasks Vision](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker)
(Apache 2.0), including Google's published `hand_landmarker` model.

## License

[MIT](LICENSE)
