# Siren Sea

A browser instrument for the Kiroween hackathon. Your webcam becomes a sea of glowing musical
notes, and you play it by sweeping your hands through the water.

Everything runs in the browser. There is no backend, and the video never leaves your device.

## What works today

**The sea and its sound.** 200 glowing notes fill the screen, and sweeping through them plays:

- Every note is in **A minor pentatonic from A2 to A5**, 16 pitches, one horizontal band each.
  Low notes are big slow orbs at the bottom; high notes are small twinkling sparks at the top.
- A hand **pushes notes like a wave**. They light up, sound, and drift back to their home spots.
  Moving faster pushes harder and plays louder.
- Four voices by depth, top to bottom: **glass bells, harp plucks, drowned "ooh" voices, deep
  booms**, all synthesised with Web Audio. There are no audio files.
- Everything snaps to a **16th-note grid at 90 BPM**, at most 4 notes per tick, with a cooldown per
  note, so a careless sweep still sounds musical.
- A tempo-synced echo and a cave-sized reverb over everything, and a quiet backing groove of soft
  drums and a low hum through **Am, F, C, G** that never stops.
- Sound starts when you press **Start**, as browsers require.

**The hands that play it.** The tracking layer underneath:

- Up to **4 hands** tracked with [MediaPipe Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker),
  running in a Web Worker so tracking never stutters the animation.
- For each hand: a stable id, palm center, index fingertip, and speed, all in screen pixels.
- The **mouse acts as one hand** with the same data when there is no camera.

Right now the sea is played by the **mouse**, and the webcam hands are the next step: both are a
`HandSource`, so switching over is one line in `src/main.ts`. The plan for this stage, as
requirements, design and tasks, is in [`.kiro/specs/sea-and-sound/`](.kiro/specs/sea-and-sound).

## Run it

Needs Node 22.12+ (or 24+).

```bash
npm install
npm run dev
```

Open the printed URL (http://localhost:5173), click **Start**, and sweep the mouse across the
screen. Sound only begins on that click, because browsers refuse to start audio before a gesture.

The camera is not wired to the sea yet, so this stage needs no permission. Once it is, browsers
only grant camera access on `localhost` or over HTTPS, and the first start downloads the hand
model (about 7.8 MB) from Google's model host, which the browser then caches.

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
| `sea/grid.ts` | Snapping a time forward onto the 90 BPM 16th-note grid |
| `sea/scheduler.ts` | The cooldown and the 4-notes-per-tick cap |
| `sea/field.ts` | 200 notes, their layout, and the spring physics of a passing hand |
| `sea/waves.ts` | Hands to waves: adds each hand's direction of travel |
| `sea/layers.ts` | The four depth layers and their colours and sends |
| `audio/voices.ts` | The four synth voices |
| `audio/groove.ts` | The backing drums and the Am-F-C-G hum |
| `audio/engine.ts` | Layer buses, echo, cave reverb, master limiter |
| `ui/seaRenderer.ts` | Glow sprites, additive compositing, the fading wake |

A sweeping hand touches dozens of notes in a fraction of a second, so three rules stand between
gesture and sound. Pitch is restricted to a pentatonic scale, which has no clashing intervals.
Timing is snapped forward to the next 16th note. Density is capped by a 320 ms per-note cooldown
and a limit of 4 notes per grid point.

Three details worth knowing if you change this layer:

- **Excess notes are dropped, not delayed.** Queueing them onto later grid points would keep the
  sea playing for seconds after the hand stopped, and the sound would trail the gesture.
- **Light waits for sound.** Quantising delays a note by up to 167 ms, so `main.ts` holds its flare
  back until the audio clock reaches the scheduled time. Flaring on touch puts the light early.
- **The canvas is never cleared and never opaque.** Each frame erases a third of the last one, which
  leaves a wake and lets the webcam show through once it is behind the sea.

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
- **A note never replays inside its cooldown.** For any sweep and any cooldown, including requests
  that arrive out of order, consecutive soundings of one note are at least a cooldown apart.
- **No more than 4 notes per tick.** For any sweep and any cap, no grid point ever holds more than
  the cap, including the worst case of all 200 notes struck in a single instant.
- **The wave behaves.** A faster hand pushes further and plays louder, the field drifts back to its
  home spots once hands are gone, notes stay on screen under four hands at absurd speeds, and a
  note touched by several hands at once sounds once, at the loudest hand's velocity.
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

The build is a static site, so any static host works.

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

### GitHub Pages

```bash
npm run build
npx gh-pages -d dist
```

Or commit `dist/` to a `gh-pages` branch, or upload it with the `actions/deploy-pages` workflow.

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
