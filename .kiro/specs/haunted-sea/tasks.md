# Tasks: the haunted sea

- [x] 1. The start screen tells the tale
  - IM Fell English SC self-hosted as `public/fonts/im-fell-english-sc-latin-400.woff2`, latin subset, with `IM-Fell-English-SC-OFL.txt` beside it; `@font-face` in `src/style.css` and a `preload` in the head
  - The face sets the title and nothing else; a 9s `haunt` keyframe breathes its glow, teal with a wide violet bloom
  - New tagline, "Wake the sea" on the button, a three-line `.howto` list with "Two people can play at once." under it, and a small uppercase `.credit` footer pinned to the bottom
  - Page title "Siren Sea · a haunted sea you play with your hands", and a moon favicon with a violet halo
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9_

- [x] 2. The moon from under the water
  - New `#deep` canvas between the veil and the sea, `mix-blend-mode: screen`, pixel ratio capped at 1.5
  - `src/ui/hauntedDeep.ts`: a pre-rendered moon with a violet halo and faint maria, redrawn in 16 sliding horizontal slices so it wobbles; three pre-rendered moonbeams rotated and swayed about the moon; two seamlessly tiling murk bands drifting opposite ways near the surface and the floor
  - Bats punched out with `destination-out`, three pre-rendered wing poses flapping at 9 Hz, flights of 2 to 4 every 30 to 60 seconds
  - `main.ts` draws the layer outside the `source !== null` guard and starts the loop at module load, so the start screen sits in the same water
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 4.1, 4.2, 4.3_

- [x] 3. Souls and will-o'-the-wisps
  - `src/ui/wispOverlay.ts` replaces `palmOverlay.ts` and takes over the `#overlay` canvas: one flame sprite per layer colour and per marker colour, drawn additively with only `globalAlpha` varying
  - A 24-slot wisp pool, evicting the faintest when full; `spawn(note)` called beside `ignite` in `showGlowsThatHaveSounded`, so a wisp leaves at the moment the sound arrives
  - Tails as pre-allocated `Float32Array(12)` ring buffers, sampled every 5px travelled rather than every frame, reset on a jump over 260px so a tracking dropout doesn't draw a line across the screen
  - `#nudge` fades in after 10s with no hand in the notes and out again on the first touch, counted from touches rather than from sound so a silent sea stops asking
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9_

- [x] 4. One accent, and reduced motion
  - A single violet, hue 262, on the moon's halo, the murk and the outer stop of every wisp and flame gradient; `--violet` in `:root` for the CSS half. No orange anywhere
  - `src/ui/motion.ts`: `motionScale()` read live from `matchMedia`, 0.06 when less motion is asked for, multiplying drift rates only; bats don't launch; a wisp's `life` keeps real time so the fade is unchanged
  - A `prefers-reduced-motion` block stops the title's glow and collapses the chrome's transitions
  - _Requirements: 4.4, 4.5_

- [x] 5. 60 fps and no garbage
  - Every sprite built once at construction or on resize; frames are `drawImage`, `globalAlpha` and transforms
  - Fixed-size pools and typed arrays; no array, object or colour string built in any draw loop. Retained heap over 580 frames, with a forced collection either side: 0 KB
  - The deep draws at half of CSS pixels, since all of it is soft gradient and it fills the largest area per frame of anything in the project
  - Found by measurement, not by reading: the cost was never the drawing. Two new `mix-blend-mode: screen` layers cost 16ms a frame to composite in software rendering while the drawing inside them was free, so only `.sea` keeps a blend mode. Animating the title's `text-shadow` halved the start screen's frame rate on its own, so only `opacity` is animated
  - `src/ui/index.ts` barrel added, which the steering asks of every directory under `src/`
  - _Requirements: 5.1, 5.2, 5.3_

- [x] 6. Kiro keeps the gates
  - `.kiro/hooks/test-on-save.json`: a `PostFileSave` hook matching `src/` that runs `npm test && npm run typecheck` from the repository root
  - _Requirements: 6.1, 6.2_

- [x] 7. Verified in a browser
  - Headless Chromium with `--use-fake-device-for-media-stream` and `--use-fake-ui-for-media-stream`: screenshots of the start screen, the idle sea and a sweep, plus a bat crossing caught by watching the moon's luminance on the `#deep` canvas
  - Frame rate read off the `?debug` counter; console watched for errors and warnings in both the camera run and the denied-camera run
  - `npm test` and `npm run typecheck` pass; the canvas layers stay un-unit-tested and are described in the pull request instead
  - _Requirements: 5.4, 7.1, 7.2, 7.3, 7.4_
