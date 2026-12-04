# Haunted house party: requirements

## Why

The `haunted-sea` spec dressed the sea for Halloween and it is too quiet to read. On the live site
the screen is black, white and teal; the bats are a few dozen erased pixels crossing a white moon;
there are no decorations at all. Somebody arriving at the page cannot tell it is a Halloween
project, which is the one thing the page has to say.

This spec makes it unmistakable at a glance — a haunted house party rather than a hint of one —
without touching a note of the instrument.

## Scope

**In:** colour, scenery, the start screen, the webcam treatment, the wisps and the hand flames.

**Out, and explicitly unchanged:** `src/audio` (synthesis, groove, voices), `src/sea/arranger.ts`,
`src/sea/chords.ts`, `src/sea/scale.ts`, `src/sea/grid.ts`, `src/sea/field.ts` (the physics),
`src/vision` (hand tracking). The only edit inside `src/sea` is the four `hsl` colour tuples in
`layers.ts`, which is where note colour is defined; the `echoSend` and `reverbSend` beside them do
not move.

## Requirements

### 1. A Halloween palette, everywhere

**1.1** The cold palette is replaced, not supplemented. Pumpkin orange, candle amber, witch purple
and ghost green, over a midnight purple-black background. No teal and no navy survives as a theme
colour: `--deep`, the body backdrop, the `theme-color` meta and the chrome all move.

**1.2** Each note layer keeps its position and its sound and takes a Halloween colour:

| layer | position | colour |
|---|---|---|
| `bells` | top | pumpkin orange |
| `harp` | upper middle | ghost green |
| `voices` | lower middle | witch purple |
| `bass` | sea floor | ember red |

The layer count, the band split and which layer sounds what are untouched.

**1.3** The moon is a harvest moon: larger than now, orange, with craters darker than its face, in
a warm orange glow. It still wobbles in slices like light through water.

### 2. Decorations

All of it is drawn on the existing scenery canvas (`#deep`), from sprites painted once. No new
full-window layer is added, because the previous spec measured that as the whole frame budget.

**2.1 Webs and a spider.** A spider web in each top corner, faintly glowing. A spider hangs on a
thread from the top edge and bobs slowly.

**2.2 Jack-o'-lanterns.** Four or five carved pumpkins stand along the bottom edge at different
sizes, with candlelight flickering inside the carved face. Every pumpkin pulses brighter on each
beat of the groove. The beat is derived from the existing grid clock — `BEAT` from `src/sea/grid.ts`
against the audio timeline — and nothing in `src/audio` is called or changed to get it.

**2.3 Tombstones.** A few stand between the pumpkins. One reads `RIP`.

**2.4 Graveyard fog.** Thick green and purple fog rolls along the bottom of the screen, drawn over
the feet of the tombstones and the pumpkins so they stand in it.

**2.5 Bats you can see.** 60 to 120 px wingspan, wings flapping, with a thin purple rim light so
the silhouette reads against the dark water. A flock of 3 to 6 crosses the whole screen every 15 to
25 seconds, and one bat always flutters near the moon, so the screen is never without a bat.

**2.6 A passing ghost.** Every 20 to 40 seconds a large translucent sheet ghost drifts across the
sea, wobbling as it goes.

### 3. The notes and the hands

**3.1** A sounded note gives up a little cartoon sheet ghost instead of a smudge of light: white,
two dark eyes, a wavy hem, tinted by its own layer's colour, rising and fading as before. The
24-wisp cap, the lifetime and the spawn-on-sound timing are unchanged.

**3.2** A hand carries ghost-green fire with an orange core. Two players are still told apart.

### 4. See yourself as a ghost

The demo video has to show hands moving the sea, so with the camera on the player must be clearly
visible.

**4.1** The webcam reads as a spectral figure: greyscale, high contrast, tinted ghost green.

**4.2** Mean luminance of the treated image lands in **0.15 to 0.2** in a normally lit room,
against **0.054** today — about three times brighter.

**4.3** The veil's centre lightens so the figure shows through it; the dark vignette at the edges
stays.

**4.4** A sounding note is still brighter than the player. The sea remains the brightest thing on
screen.

### 5. The start screen

**5.1** The title is set in Creepster — the dripping Halloween face — self-hosted as a woff2 in
`public/fonts` with its OFL licence beside it, exactly as the current face is. It is pumpkin orange
with a glow. Creepster **replaces** IM Fell English SC rather than joining it: the project keeps one
display face and gains no second web font, and the IM Fell files are deleted.

**5.2** The moon, the bats, the webs, the spider, the pumpkins, the tombstones and the fog are all
behind the start screen, so the first thing anyone sees says Halloween.

**5.3** The `Wake the sea` button glows orange like candlelight.

**5.4** The tagline, the three how-to lines, the "two people" line, the status line and the footer
credit all stay, with their wording unchanged.

### 6. It still runs at 60 fps

**6.1** Every decoration is a sprite painted once at startup or on resize and afterwards only
moved, scaled, rotated and faded.

**6.2** Nothing is allocated in the per-frame loop: no arrays, no objects, no built colour strings,
no gradients. This also closes the three allocations `seaRenderer.ts` still makes per frame (the
trail colour, a ripple colour per rippling note, and a gradient per hand).

**6.3** No new composited full-window layer, and still exactly one blend mode on one layer.

**6.4** Frame time stays near 16.7 ms in headless software rendering, idle and under a sweep.

### 7. Verified, not assumed

**7.1** Checked in headless Chromium with a fake camera, with screenshots of: the start screen, the
sea at rest, a sweep in progress, and a frame carrying both bats and a ghost.

**7.2** Frame timing measured idle and sweeping; mean luminance of the treated webcam measured
against requirement 4.2; the console clean of errors and warnings.

**7.3** `npm test` and `npm run typecheck` both pass.

### 8. The steering stays true

**8.1** `.kiro/steering/siren-sea.md` is updated in the same change: the Halloween palette replaces
the cold palette and its "no orange" rule, and "The look" describes the decorations. A rule that
now contradicts the screen is a bug in the rule.
