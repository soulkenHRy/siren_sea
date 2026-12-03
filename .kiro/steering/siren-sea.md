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

A haunted sea on Halloween night. Deep water under a full moon, not a neon toy.

- The resting sea is nearly dark. Notes lurk at low brightness and flare when they sound, and that
  contrast is the whole effect. If a screenshot of the idle sea looks bright, it is wrong.
- Light adds: additive compositing, blend modes that lighten, glows that bloom where they overlap.
  Never paint an opaque background over the water; the webcam has to show through.
- Cold palette: deep blues at depth through teal to near-white at the surface. One accent is
  allowed, a deep violet around hue 262, and it belongs to three things only: the moon's halo, the
  murk, and the edges of the wisps. **No orange and no other warm accent** — the sea is drowned,
  not decorated.
- Movement is slow and liquid. Nothing snaps, nothing bounces hard, nothing blinks. A glow that
  breathes takes seconds per cycle; a flicker is two slow sines beating, never an on and an off.
- Chrome stays out of the way: small, dim, uppercase, no panels or controls over the water.

### What is on screen, from the back forwards

Four layers, stacked by DOM order. Each one only ever adds light to the one behind
it: every canvas is light painted on a transparent background, so nothing in the
scenery can darken the water.

- **The camera and the veil.** The player as a dim figure under deep water.
- **The deep** (`src/ui/hauntedDeep.ts`). The top of the screen is the surface, and a full moon
  shines through it: a soft disc redrawn in horizontal slices that slide on their own sines, so it
  wobbles like light through water, inside a faint violet halo. Three pale moonbeams slant down
  into the deep and sway. Every 30 to 60 seconds a few bats flit across the moon — punched out with
  `destination-out`, so a silhouette darkens whatever it crosses without knowing its colour. A
  low-opacity violet murk drifts sideways near the surface and near the floor, like fog on water.
- **The sea** (`src/ui/seaRenderer.ts`). The notes. This layer is always the brightest thing on
  screen; the scenery behind it exists to be outshone.
- **The wisps** (`src/ui/wispOverlay.ts`). A sounded note gives up a wisp that rises and is gone
  inside a second and a half, like a soul leaving the water, capped so a harp run never looks busy.
  Each hand carries a will-o'-the-wisp: a cold flame with a short tail of where it has just been.

### The rules that keep it at 60 fps

- Pre-render anything that does not change. Every sprite here — moon, beam, murk band, bat pose,
  wisp, flame — is painted once into an offscreen canvas and afterwards only scaled, moved, rotated
  and faded with `globalAlpha`.
- **No allocation in a draw loop.** No arrays, no objects, no built colour strings per frame.
  Particles live in fixed-size pools with a free slot found by scan, and trails in pre-allocated
  `Float32Array`s. A template-string `hsl(...)` per particle is an allocation too.
- Scenery that is all soft gradient can render below the device pixel ratio. The deep draws at half
  of CSS pixels and the compositor scales it up; the sea stays at the full ratio, capped at 2.
- **Count the full-window layers, and give at most one of them a blend mode.** This is where the
  frame budget actually goes, and it is not where it looks like it goes. Measured in headless
  software rendering: the deep layer's drawing is free — hiding the layer while still drawing every
  frame of it gives a clean 60 fps — but compositing it as a second `mix-blend-mode: screen` layer
  cost about 16 ms a frame and halved the frame rate. Plain alpha compositing gets almost all of it
  back, and over near-black water it looks the same. Before adding another full-window element,
  measure with it hidden, so you know whether you are paying for paint or for composite.
- Animate `opacity` and `transform`, never `text-shadow`. Breathing a 90px-blurred glow on
  six-rem text by animating the shadow repaints it every frame, which on its own halved the frame
  rate of the start screen. Animating the element's opacity paints the shadow once.

### Typography and motion preferences

- One display face, self-hosted as a woff2 in `public/fonts` with its OFL licence beside it, and it
  sets the title only. Everything else is system-ui. Do not add a second web font.
- Honour `prefers-reduced-motion`. Drifts slow right down through `motionScale()` in
  `src/ui/motion.ts`, the bats stay in the belfry, and the title's glow stops breathing. A fade
  still takes the time it always took: scale movement, never the clock on a fade.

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
