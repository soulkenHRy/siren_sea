# Siren Sea

A browser instrument for the Kiroween hackathon. Your webcam becomes a sea of glowing musical
notes, and you play it by sweeping your hands through the water.

Everything runs in the browser. There is no backend, and the video never leaves your device.

## What works today

This stage builds the computer vision the instrument sits on:

- A start button that asks for camera permission.
- The webcam full screen, mirrored like a selfie view.
- Up to **4 hands** tracked with [MediaPipe Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker),
  running in a Web Worker so tracking never stutters the animation.
- For each hand: a stable id, palm center, index fingertip, and speed, all in screen pixels.
- A dot on each palm and a small FPS counter, so you can see tracking working.
- If the camera is blocked or missing, a message explaining why, and the **mouse acts as one hand**
  with the same data.

The notes and sound come next. They consume the hand data described in [Hand data](#hand-data).

## Run it

Needs Node 22.12+ (or 24+).

```bash
npm install
npm run dev
```

Open the printed URL (http://localhost:5173), click **Start**, and allow the camera.

Browsers only grant camera access on `localhost` or over HTTPS, so opening `index.html` as a
file will not work.

The first start downloads the hand model (about 7.8 MB) from Google's model host, then the
browser caches it.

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

## Tests

```bash
npm test
```

The interesting properties hold for every input, not just a few examples, so they are checked
with [fast-check](https://fast-check.dev):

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
