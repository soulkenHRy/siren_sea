# Tasks: played by hand, haunted, and live

- [x] 1. The camera plays the sea
  - Call `startCameraHands(video)` on Start, after the audio has had its chance inside the gesture, and hand its source to the existing `run()`
  - Keep the start screen up with "Waking the water…" until tracking is ready, and show the dimmed camera behind it from `onCameraReady`
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 2.1, 2.2, 2.3_

- [x] 2. Every failure ends on the mouse
  - One `fallBackToMouse(problem)` for rejections, non-`CameraError` failures and `onLost` alike: drop `camera-on`, say one sentence, run a `MouseHand`
  - A sentence per `CameraProblem` in a lookup table, so the compiler keeps the set complete; notices accumulate rather than overwrite, so a silent sea still says so after a camera failure
  - New start-screen hint: "Raise your hands in front of the camera. No camera? Your mouse works too."
  - _Requirements: 2.4, 2.5, 2.6, 2.7, 2.8_

- [x] 3. Chrome out of the way
  - Palm markers cycle four colours from the sea's own layers, hues 172–196, instead of stepping the hue wheel
  - `main.ts` only ticks the fps counter when the URL carries `?debug`, which leaves the element hidden
  - _Requirements: 3.1, 3.2, 3.3, 3.4_

- [x] 4. A figure under deep water
  - `brightness(0.26) saturate(0.3) contrast(1.15) hue-rotate(-12deg)` on the video
  - A new translucent `#veil` between the video and the sea canvas: a vignette over a blue-teal wash, both gated on `camera-on`
  - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6_

- [x] 5. A bass the sea floor can be heard playing
  - `playBass` becomes a pluck: partials 1, 2, 3, 4, 5 at 1, 0.9, 0.6, 0.35, 0.22, decaying 0.8 s down to 0.2 s, through the shared `stack` helper
  - Lowpass from 520 Hz to 1.2 kHz, body gain to 0.8
  - The pad's sub-bass from 0.12 to 0.05, so the two stop masking each other
  - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7_

- [x] 6. Measure the bass instead of guessing
  - Throwaway `OfflineAudioContext` harness, importing the real `playBass` and the real pad through the dev server, each version against its own pad sub-bass level; not committed
  - Band energy from a 32768-point FFT under a Hann window **centred on the onset**, with the analyser checked against a known 300 Hz sine first
  - Result at velocity 0.2: 200–500 Hz goes from +0.5 dB to **+8.0 dB** over the pad alone, 500–1000 Hz from +0.0 dB to **+6.6 dB**; at velocity 0.4, +13.3 dB and +11.2 dB. Peak sample 0.32 and 0.60, so nothing clips
  - The first partial set tried managed only +3.3 dB, and a brighter one reached +10 dB but sounded like an electric bass; the shipped set is the quietest one that is clearly audible
  - _Requirements: 5.8, 8.4_

- [x] 7. Build, test and publish
  - `.github/workflows/deploy.yml`: on push to `main` and on demand, `npm ci` → `npm test` → `npm run build` → `upload-pages-artifact` → `deploy-pages`, with only `contents: read`, `pages: write`, `id-token: write`
  - Action versions as GitHub's current Pages documentation has them; one `pages` concurrency group, never cancelled in flight
  - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5_

- [x] 8. Verify in headless Chromium
  - Flags `--use-fake-device-for-media-stream` and `--use-fake-ui-for-media-stream`, against the built `dist/` served under a `/siren_sea/` sub-path, which also confirms Pages' sub-path works (6.6)
  - **Camera path:** start screen still up at 120 ms with "Waking the water…" and the camera fading in behind it; tracking ready at 0.6 s; then 45 fps drawn with tracking at 12 fps on the CPU delegate
  - **Haunted look:** with the notes hidden, the camera's mean luminance is 0.054 treated against 0.397 untreated, peak 0.12 against 0.78. Whole idle screen: mean 0.162, peak 0.99 (a note), 3% of pixels above half brightness (4.7)
  - **Blocked:** a `NotAllowedError` from `getUserMedia` gives "Camera access was blocked, so your mouse plays the sea." and the sea runs at 60 fps on the pointer. Headless Chromium reports a withheld permission as `NotSupportedError`, which lands on the unsupported sentence and plays just the same
  - **Lost mid-session:** the video track ending gives "The camera stopped, so your mouse plays the sea." without a reload, and the sea keeps playing
  - **Markers:** the pixels the overlay actually painted are hue 186–188, RGB (235, 252, 254) — cold, as asked
  - **Console:** no page errors and no failed requests in any run. The only output is MediaPipe's own startup lines (one of which, "Created TensorFlow Lite XNNPACK delegate for CPU", the library writes to stderr) plus this app's own `console.info` naming the delegate and the deliberate `console.warn` on a fallback
  - _Requirements: 8.1, 8.2, 8.3, 6.6_

- [x] 9. Make the deploy gate trustworthy
  - The leap property failed about one run in four before this branch (two of eight at `c802af1`): it modelled the arpeggio exemption but not the arranger forgetting a hand gone past `FORGET_AFTER`, which clears its pitch memory by design
  - Fixed in the test, not the arranger: walk the frames, track each hand's last sighting, clear the expected pitch once a hand has been missing that long, with a 1e-6 margin so the claim is not decided by the last bit of a float
  - Added the other half as its own property: a hand seen in every frame stays bound by the leap rule however long the gaps are, so the exemption cannot swallow the claim
  - Checked both still fail when `closeTheLeap` is stubbed out, then ran the suite 20 times with no failures
  - _Requirements: 9.1, 9.2, 9.3, 9.4, 7.4_

- [x] 10. Keep the written rules true
  - README: the live link at the top, "What works today" and "Run it" describing the camera as wired in, the deploy section describing the workflow, and the leap property's two exemptions
  - `melodic-sea`'s design records why the leap property was overclaiming, next to the `FORGET_AFTER` rationale it belongs with
  - `npm test` (59 properties, one more than before: the leap claim is now two) and `npm run typecheck` both pass; `src/sea`'s source and `src/vision` are untouched
  - _Requirements: 6.7, 7.1, 7.2, 7.3, 8.5_
