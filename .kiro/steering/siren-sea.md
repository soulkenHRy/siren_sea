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

Dark and haunted. Deep water at night, not a neon toy.

- The resting sea is nearly dark. Notes lurk at low brightness and flare when they sound, and that
  contrast is the whole effect. If a screenshot of the idle sea looks bright, it is wrong.
- Light adds: additive compositing, blend modes that lighten, glows that bloom where they overlap.
  Never paint an opaque background over the water; the webcam has to show through.
- Cold palette: deep blues at depth through teal to near-white at the surface. No warm accents.
- Movement is slow and liquid. Nothing snaps, nothing bounces hard, nothing blinks.
- Chrome stays out of the way: small, dim, uppercase, no panels or controls over the water.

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
