# Haunted house party: tasks

- [x] **1. Turn the palette Halloween.**
  The four `hsl` tuples in `src/sea/layers.ts` — bells pumpkin orange, harp ghost green, voices
  witch purple, bass ember red — leaving `echoSend` and `reverbSend` alone. The CSS custom
  properties, the body backdrop and the `theme-color` meta to midnight purple-black. Found that the
  new hues are far brighter than the blues they replaced at the same lightness, so the resting
  coefficients in `seaRenderer.ts` came down by about 45% to keep the idle sea dark and the flares
  reading. _(requirements 1.1, 1.2)_

- [x] **2. Rebuild the scenery canvas.**
  Harvest moon with darker craters in a warm orange halo; amber beams; three masked fog bands, one
  purple haze at the surface and thick green and purple on the ground; rim-lit bats at 60 to 120 px
  with flocks of 3 to 6 every 15 to 25 seconds plus one resident around the moon; five carved
  jack-o'-lanterns with beat-pulsing candles; three tombstones, one carved `RIP`; faintly glowing
  corner webs with outward-fading radii; a spider bobbing on a thread; and a translucent sheet ghost
  every 20 to 40 seconds. All of it on `#deep`, all of it from sprites built once, nothing allocated
  in the frame. _(requirements 1.3, 2.1-2.6, 6.1, 6.3)_

- [x] **3. Read the beat off the grid clock.**
  `main.ts` derives the phase from `BEAT` and `SeaAudio.now` and passes it to `deep.draw`; the page
  clock stands in before Start so the start screen pulses too. Nothing in `src/audio` called or
  changed. _(requirement 2.2)_

- [x] **4. Sheet ghosts off the notes, ghost fire on the hands.**
  Wisps become little cartoon sheet ghosts, white with two dark eyes and a wavy hem, tinted by their
  layer's colour. Drawn with plain alpha rather than added to the water, because added light cannot
  make a dark mark and a ghost with no eyes is a smudge; the flames stay additive in a second pass.
  Hand flames turn green with an orange core, and were enlarged and brightened after a close crop
  showed the first version reading dimmer than a note. Cap, lifetime and spawn timing unchanged.
  _(requirements 3.1, 3.2)_

- [x] **5. Make the player visible.**
  Greyscale, high contrast, tinted ghost green; the veil's centre nearly clear with the vignette
  intact. Tuned against measurement rather than taste: a sweep of brightness/contrast pairs put the
  final filter at 0.167 mean luminance, inside the 0.15-0.2 target and 3.1 times the old 0.054, with
  the player peaking at 0.61 against a note's 1.0. _(requirements 4.1-4.4)_

- [x] **6. Dress the start screen.**
  Creepster self-hosted as a woff2 with its OFL licence, replacing IM Fell English SC rather than
  joining it — both of the old font's files deleted, so the project still has exactly one display
  face. Title in pumpkin orange with an amber and purple glow, still animating `opacity` only. A
  candlelight button. The tagline, how-to lines, "two people" line, status and credit all kept
  verbatim. The scrim over the camera dimmed only towards the middle, so the moon, bats, webs,
  spider, pumpkins, tombstones and fog are plainly behind the words. _(requirements 5.1-5.4)_

- [x] **7. Close the per-frame allocations.**
  `seaRenderer.ts` was the last place that allocated while drawing: the trail colour became a
  constant, the ripple colours one string per layer built up front, and each hand's wake a
  pre-rendered sprite instead of a gradient and two strings per hand per frame. _(requirement 6.2)_

- [x] **8. Move the chrome off the graveyard.**
  The HUD, the idle nudge and the footer credit all clear the pumpkins by a `--graveyard` property
  that tracks their sizing, with shadows dark enough to read over candlelight. _(the steering's own
  rule that chrome stays out of the way)_

- [x] **9. Measure it.**
  Throwaway Playwright harness outside the repo. A clean 60 fps at the cap, idle and sweeping,
  indistinguishable from `main` (p95 16.67 ms, 1 frame over 20 ms idle, 9 of 351 sweeping). Off the
  cap the whole feature costs about 1 ms a frame — 14.81 ms against `main`'s 13.76 — and the first
  draft's 15.74 ms came down by trimming fill spreads and fog band heights, not by cutting anything
  out of the picture. The webcam's six-function filter measures the same as the old four and the
  same as none. Established that the 33 ms frames with the camera playing are MediaPipe CPU
  inference and happen identically on `main`, so every other run blocks the model and lets the mouse
  drive. Screenshots inspected: start screen, sea at rest, a sweep mid-gesture, a flame crop, the
  treated player, and a timeline frame carrying a flock of five bats and the drifting ghost. Console
  clean of anything from this project. `npm test` and `npm run typecheck` pass.
  _(requirements 6.4, 7.1-7.3)_

- [x] **10. Update the steering.**
  `.kiro/steering/siren-sea.md`: the Halloween palette replaces the cold palette and its no-orange
  rule; "The look" describes every decoration; the luminance trap behind the resting brightness, the
  deliberate opaque-decoration exception, the fill-grows-with-the-square rule, measuring off the
  vsync cap, and MediaPipe dwarfing everything are all written down where the next session will find
  them. _(requirement 8.1)_
