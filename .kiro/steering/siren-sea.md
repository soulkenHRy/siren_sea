# Siren Sea: project rules

## What this is

A browser instrument. The webcam becomes a sea of glowing musical notes, and you play it by
sweeping your hands through the water. Everything runs client-side: there is no backend, and the
video never leaves the device.

It is a hackathon project with a deadline. Prefer something that works and feels right over
something general. Do not add configuration, abstraction or features nobody asked for.

## Stack

- TypeScript, strict, no emit. Vite builds it. Vitest runs the tests.
- No framework and no UI library. Plain DOM, one canvas per concern.
- Hand tracking is MediaPipe Tasks Vision in a Web Worker.
- All sound is synthesised at runtime with Web Audio. **Never add an audio file.**
- Keep the dependency list as short as it is now. Adding one needs a real reason.

## Code conventions

- Import with explicit `.ts` extensions; the tsconfig is set up for it.
- Each directory under `src/` keeps an `index.ts` barrel as its only entry point. Import across
  directories through the barrel, not from a file inside one.
- `src/sea` is pure logic: no DOM, no Web Audio, no globals. That is what keeps it testable.
  Browser APIs belong in `src/audio`, `src/ui`, `src/vision` and `main.ts`.
- `readonly` on interface fields unless something really mutates them.
- Comments explain why, not what. A comment that restates the code should be deleted.
- Document the units in the name or the comment: pixels, seconds, hertz, pixels per second.
  Mixing milliseconds and seconds is the easiest bug to write here.

## The look

A haunted house party on the water. Someone looking at a single screenshot for one second has to
know it is Halloween — that is the bar, and the first version of this theme failed it by being
tasteful. Bold wins over subtle here.

- **Halloween palette, and nothing outside it.** Pumpkin orange (hue 26), candle amber (hue 40),
  witch purple (hue 278), ghost green (hue 104) and ember red (hue 8), over a midnight purple-black
  background (`--deep: #0b0614`). No teal, no navy, no cold blue anywhere: they were the old
  palette and they read as an aquarium, not as Halloween. Every colour in the CSS and in the canvas
  layers is one of those five.
- **Each note layer owns one of them**, in `LAYERS` in `src/sea/layers.ts`, which is the only place
  note colour is defined: bells pumpkin orange at the surface, harp ghost green, voices witch
  purple, sea floor bass ember red. Changing those four `hsl` tuples re-tints the whole sea; the
  `echoSend` and `reverbSend` that sit beside them are sound and must not move with them.
- The resting sea is still nearly dark. Notes lurk at low brightness and flare when they sound, and
  that contrast is the whole effect. If a screenshot of the idle sea looks bright, it is wrong.
  **Watch this when you change a hue.** Resting brightness is set in luminance, not in alpha: green
  carries about 0.72 of a pixel's luminance where blue carries 0.07, so turning the sea green and
  orange at the old alphas measured a washed-out 0.21 mean on the idle screen. The resting numbers
  in `seaRenderer.ts` came down by nearly half to pay for it.
- Light adds — additive compositing, blend modes that lighten, glows that bloom where they overlap
  — and that still governs the water itself. **Never paint an opaque background over it**; the
  webcam has to show through. The decorations are the one exception and they are deliberate: the
  pumpkins, tombstones, spider and bats are opaque sprites, and they are allowed to be because they
  sit on the edges of the screen, not across the water the player is playing.
- Movement is slow and liquid. Nothing snaps, nothing bounces hard, nothing blinks. A glow that
  breathes takes seconds per cycle; a flicker is two slow sines beating, never an on and an off.
  The candles pulse on the groove's beat, which is the one quick movement allowed, and even that is
  a swell with a cubed decay rather than a switch.
- Chrome stays out of the way: small, dim, uppercase, no panels or controls over the water. The
  graveyard along the bottom edge now occupies the corner the chrome used to sit in, so the HUD, the
  nudge and the credit all clear it by `--graveyard`. A readout laid across a lit jack-o'-lantern
  cannot be read at all.

### What is on screen, from the back forwards

Four layers, stacked by DOM order. The water only ever gains light: the canvases are light painted
on transparent backgrounds, so nothing in the scenery darkens the sea except the decorations
standing at its edges.

- **The camera and the veil.** The player as a green spectre. Greyscale, high contrast, tinted
  ghost green through a `sepia`/`hue-rotate` pair, and about three times as bright as the drowned
  version was: mean luminance **0.167** against the old 0.054. That is a requirement, not a taste —
  the whole project is hands moving a sea, and a demo video of an invisible player shows nothing.
  The veil's centre is nearly clear so the figure reads through it, and the vignette still swallows
  the edges. The player's brightest pixel lands near 0.61 where a sounding note reaches 1.0, so the
  sea stays the brightest thing on screen.
- **The deep** (`src/ui/hauntedDeep.ts`). All the scenery, on one canvas:
  - A **harvest moon** through the surface — a big orange disc with craters darker than its face,
    redrawn in horizontal slices that slide on their own sines so it wobbles like light through
    water, inside a warm orange halo. Three amber beams slant down into the deep and sway.
  - **Bats you can see.** 60 to 120 px wingspan, wings flapping at 9 Hz, a near-black body with a
    thin purple rim light baked into the sprite. The rim is the point: a plain silhouette reads
    against the moon and vanishes over dark water, so the shape is lit from behind instead. A flock
    of 3 to 6 crosses the whole screen every 15 to 25 seconds, and one bat always flutters around
    the moon, so the sky is never empty.
  - A **graveyard** along the bottom edge: five carved jack-o'-lanterns at different sizes with
    candlelight flickering out of the carved face, which **pulses brighter on every beat**, and
    three tombstones between them, one reading `RIP`.
  - **Graveyard fog**: three thin bands, a purple haze at the surface and thick green and purple on
    the ground, each masked to cling to what it lies on and scrolled over the feet of the stones
    and the pumpkins.
  - **Webs** in both top corners, faintly glowing, drawn additively, with the radii fading outwards
    so the web thins into the dark; and a **spider** on a thread from the top edge, bobbing slowly.
  - A large translucent **sheet ghost** drifts across the water every 20 to 40 seconds, leaning and
    stretching as it goes.
- **The sea** (`src/ui/seaRenderer.ts`). The notes. This layer is always the brightest thing on
  screen; the scenery behind it exists to be outshone.
- **The wisps** (`src/ui/wispOverlay.ts`). A sounded note gives up a little cartoon sheet ghost —
  white cloth, two dark eyes, a wavy hem, tinted with its own note's colour — which rises and is
  gone inside a second and a half, capped so a harp run never looks busy. These are the one thing on
  that canvas drawn with plain alpha rather than added to the water, because added light cannot make
  a dark mark and a sheet ghost with no eyes is a smudge. Each hand carries ghost fire: green flame
  around an orange core, with a short tail of where it has just been.

### The rules that keep it at 60 fps

- Pre-render anything that does not change. Every sprite here — moon, halo, beam, fog band, bat
  pose, web, spider, pumpkin, carved face, candle, tombstone, sheet ghost, wisp, flame, note glow,
  hand wake — is painted once into an offscreen canvas and afterwards only scaled, moved, rotated
  and faded with `globalAlpha`.
- **Fill is the budget on the deep layer, and it grows with the square.** Everything there is a
  soft gradient, so cost follows area, not shape count. A fog band is drawn twice a frame across
  the full window, which makes a tenth of the window height added to one band a fifth of a screen
  of alpha blending; three beams drawn rotated and additive are the largest single fill; and a
  candle glow drawn once per pumpkin at twice the gourd's width is half a screen on its own. The
  whole graveyard, the webs, the spider, the sheet ghost and the bigger moon together cost about
  2 ms a frame, which was most of the headroom this page had, and getting a third of it back was a
  matter of trimming spreads and band heights rather than removing anything.
- **No allocation in a draw loop.** No arrays, no objects, no built colour strings, no gradients per
  frame. Particles live in fixed-size pools with a free slot found by scan, and trails in
  pre-allocated `Float32Array`s. A template-string `hsl(...)` per particle is an allocation too, and
  so is a `createRadialGradient` per hand: both were in `seaRenderer.ts` until the Halloween pass,
  and the fix in each case was a constant or a sprite built once up front.
- Scenery that is all soft gradient can render below the device pixel ratio. The deep draws at half
  of CSS pixels and the compositor scales it up; the sea stays at the full ratio, capped at 2. Draw
  decorations large and softly lit for that reason: at half resolution a thin line or small
  lettering does not survive the upscale, which is why the pumpkins are 100 to 176 px wide and the
  `RIP` is carved at a fifth of the stone's height.
- **Count the full-window layers, and give at most one of them a blend mode.** This is where the
  frame budget actually goes, and it is not where it looks like it goes. Measured in headless
  software rendering: the deep layer's drawing is free — hiding the layer while still drawing every
  frame of it gives a clean 60 fps — but compositing it as a second `mix-blend-mode: screen` layer
  cost about 16 ms a frame and halved the frame rate. Plain alpha compositing gets almost all of it
  back, and over near-black water it looks the same. Before adding another full-window element,
  measure with it hidden, so you know whether you are paying for paint or for composite. The
  Halloween pass added a great deal of scenery and no layer, which is why it cost 2 ms rather than
  16: the budget is layers, and decorations are cheap by comparison.
- **Measure at the cap and off it.** A capped `requestAnimationFrame` reads 16.67 ms whether a
  frame cost 14 ms or 16.6 ms, so it tells you the frame rate and hides the headroom. Run Chromium
  with `--disable-frame-rate-limit --disable-gpu-vsync` when you need to know what is left.
- **Hand tracking is the elephant, and it is not yours.** MediaPipe inference on the CPU in
  software rendering halves the frame rate on its own — 33 ms a frame with the camera playing,
  identically on `main` and on any branch. Block `hand_landmarker.task` and let the mouse drive when
  you are measuring anything else, or the number you get is the tracker's and not your feature's.
- Animate `opacity` and `transform`, never `text-shadow`. Breathing a 90px-blurred glow on
  six-rem text by animating the shadow repaints it every frame, which on its own halved the frame
  rate of the start screen. Animating the element's opacity paints the shadow once.

### Typography and motion preferences

- One display face, self-hosted as a woff2 in `public/fonts` with its OFL licence beside it, and it
  sets the title only. Everything else is system-ui. **Do not add a second web font** — it is
  Creepster, the dripping Halloween face, and when it arrived it replaced IM Fell English SC rather
  than joining it, licence and woff2 deleted together. Swap the one face; never end up with two.
- Honour `prefers-reduced-motion`. Drifts slow right down through `motionScale()` in
  `src/ui/motion.ts`, the bats stay in the belfry, the sheet ghost stays wherever ghosts wait, and
  the title's glow stops breathing. A fade still takes the time it always took: scale movement,
  never the clock on a fade.

## Sound rules

- Pitch stays in A minor pentatonic. The 16 bands run A2 to A5 and nothing invents a pitch outside
  `PITCHES`; only the bass reaches lower, down to the G2 of `BASS_FLOOR_MIDI`.
- Everything audible snaps to the 16th-note grid at 90 BPM before it plays.
- The sea arranges rather than permits. `src/sea/arranger.ts` decides what sounds: one melody note
  per hand per eighth, one harmony note behind it, an eight-note harp arpeggio for a sweep, one
  bass note and one bell per beat. Density needs no separate cap, and nothing is ever delayed to
  make room, so sound stays with the gesture.
- The harmony is a progression of four chords, two bars each, in `src/sea/chords.ts`. The pad and
  the arranger both read the current chord from the grid step, so they cannot disagree. **No voice
  ever sounds a B**: it is a semitone from the C the sea plays constantly.
- Voices are additive: stacks of sines with separate envelopes per partial. Never tune anything
  with a `DelayNode` in a feedback loop — the 128-sample floor makes it impossible to tune above
  about 350 Hz, which is the bug that cost the harp half its range.
- Audio starts only inside a user gesture, as browsers require, and the page must survive audio
  failing to start.

## Testing

- Core logic gets property-based tests with fast-check, not example tests. The rules here are
  universal claims ("never replays inside its cooldown"), so test them as universal claims over
  generated inputs.
- Tests live beside the code they cover, as `*.test.ts`.
- Test the rule, not the constant: a property should still pass if the tempo or the note count
  changes.
- Generate hostile inputs. NaN, infinities, zero-size windows, backwards clocks and empty
  collections have all found real bugs in this repo.
- Hardware-bound layers (camera, Web Audio, canvas) are not unit-tested. Verify them in a browser
  and say what you checked. A stub `AudioContext` in a throwaway harness is the way to check that a
  voice sounds the pitch it was asked for; do not commit it as a test.
- Generate dropouts. Hand ids survive brief losses of tracking, so anything keyed by hand id has to
  survive a hand vanishing for one frame and coming back. That has already been a real bug.
- `npm test` and `npm run typecheck` must both pass before anything is committed.

## Repository rules

- **Never add `.kiro` to `.gitignore`.** The specs and steering in `.kiro/` are part of the project
  and belong in version control, where the whole team and future sessions can read them.
- Keep `.kiro/specs/<feature>/` in step with the code: if the implementation departs from the
  design, update the design and say why.
- Never commit to `main`. Work on a branch and open a pull request.
- Do not commit `dist/` or anything generated.
