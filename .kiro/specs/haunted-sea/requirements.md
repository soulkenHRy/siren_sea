# Requirements: the haunted sea

## Introduction

Siren Sea works and it is live. This feature is its Halloween costume: the same instrument, dressed
for Kiroween, made to feel like a haunted sea on Halloween night rather than a dark blue screen with
dots on it.

It is deliberately only a costume. The sound, the arranger, the hand tracking and the field physics
are not touched. Everything here happens in `index.html`, `src/style.css`, `src/ui` and the wiring in
`src/main.ts`. If a change would alter one note the sea plays, it is out of scope.

The constraint that shapes all of it: the resting sea must stay nearly dark and a sounding note must
stay the brightest thing on screen. A moon, fog and bats are easy to add and easy to add badly. New
scenery goes behind the notes, dim, and stays there.

## Requirement 1: the start screen tells the tale

**User story:** As someone arriving at the page, I want the first screen to promise a haunted sea and
tell me what to do in a glance, so that I press the button instead of reading.

### Acceptance criteria

1. The system SHALL set the title in one old sea-tale display face, self-hosted as a woff2 under `public/`, with that face's OFL licence committed beside it.
2. The system SHALL use the display face for the title and nothing else; every other piece of text SHALL stay system-ui.
3. The system SHALL breathe a slow glow on the title over a cycle of several seconds, and SHALL NOT blink anything.
4. The system SHALL show the tagline "A haunted sea of glowing notes. Sweep your hands through it, and the drowned sing back."
5. The system SHALL label the button "Wake the sea".
6. The system SHALL show a how-to under the button of three short lines — "Wave slowly: a melody", "Sweep fast: a harp run", "Low for deep bass, high for bells" — followed by "Two people can play at once."
7. The system SHALL show a small footer: "Made with Kiro for Kiroween 2026 · bringing back the touchless music of the 1920 theremin".
8. The system SHALL set the page title to "Siren Sea · a haunted sea you play with your hands".
9. The system SHALL ship a favicon in the palette, a moon, rather than the plain teal orb.

## Requirement 2: a moon seen from under the water

**User story:** As a player, I want to be looking up at a full moon through the surface, so that the
screen is a place at night and not a dark background.

### Acceptance criteria

1. The system SHALL draw a full moon near the top of the screen as a soft disc with a faint halo.
2. The system SHALL wobble the disc slowly, as light does through moving water, without ever snapping or jumping.
3. The system SHALL slant a few pale moonbeams down into the deep from the moon, swaying slowly.
4. WHEN 30 to 60 seconds have passed since the last flight THEN the system SHALL send a few bat silhouettes flitting across the moon.
5. The system SHALL drift a slow, low-opacity murk sideways near the surface and near the sea floor, like fog on water.
6. The system SHALL draw all of it on a canvas behind the notes, so a sounding note is always the brightest thing on screen.
7. The system SHALL run this layer from page load, so the start screen sits in the same water the instrument does.

## Requirement 3: the notes give up souls and the hands carry flames

**User story:** As a player, I want my playing to leave something behind in the water, so that the sea
feels inhabited rather than merely responsive.

### Acceptance criteria

1. WHEN a note sounds THEN the system SHALL raise a faint wisp from it that rises and fades within about a second and a half.
2. The system SHALL raise the wisp at the moment the sound arrives, not when it was scheduled, so the wisp and the note's flare are one event.
3. The system SHALL cap how many wisps exist at once, so a harp run across the whole sea never looks busy.
4. The system SHALL draw each palm marker as a will-o'-the-wisp: a soft cold flame with a short tail trailing the hand.
5. The system SHALL keep a hand's flame colour stable for as long as that hand keeps its id, including across brief losses of tracking.
6. WHEN a hand has been lost and found somewhere else THEN the system SHALL start that tail again rather than stretch it across the screen.
7. WHEN no hand has played for 10 seconds THEN the system SHALL fade in a faint line near the bottom: "Raise your hands. The sea is listening."
8. WHEN a hand plays again THEN the system SHALL fade that line out.
9. The system SHALL treat a hand reaching into the notes as playing even when audio failed to start, so a silent sea stops asking.

## Requirement 4: one accent, and the cold palette otherwise

**User story:** As someone who has to look at this, I want Halloween suggested rather than shouted, so
that it still reads as deep water at night.

### Acceptance criteria

1. The system SHALL keep the existing cold palette: deep blues at depth through teal to near-white at the surface.
2. The system SHALL use exactly one accent colour, a deep violet, and SHALL confine it to the moon's halo, the murk and the edges of the wisps.
3. The system SHALL NOT introduce orange or any other warm accent.
4. WHERE the player has asked for reduced motion THE SYSTEM SHALL slow the murk, the bats and the wisps right down or hold them still.
5. WHERE the player has asked for reduced motion THE SYSTEM SHALL still fade a wisp out over its usual second and a half, because slowing a fade would leave wisps hanging in the water.

## Requirement 5: it still runs at 60 fps

**User story:** As a player on an ordinary laptop, I want the costume to cost nothing, so that the
instrument stays as responsive as it was.

### Acceptance criteria

1. The system SHALL pre-render every piece of scenery that does not change into an offscreen sprite, and afterwards only scale, move, rotate and fade it.
2. The system SHALL NOT allocate in a per-frame draw loop: no arrays, no objects, and no colour strings built per particle per frame.
3. The system SHALL hold particles in fixed-size pools and hand positions in pre-allocated typed arrays.
4. The system SHALL hold frame rate near 60 fps in headless Chromium with the fake camera, measured on the existing `?debug` readout.

## Requirement 6: Kiro keeps the gates

**User story:** As a developer, I want the project's own checks to run while a change is still in mind,
so that a type error or a broken property is not discovered at commit time.

### Acceptance criteria

1. The system SHALL add an agent hook under `.kiro/hooks` that runs `npm test` and `npm run typecheck`.
2. The hook SHALL fire when a file under `src/` is saved.

## Requirement 7: verified where it actually runs

**User story:** As a developer, I want the canvas work checked in a real browser, so that "it compiles"
is not mistaken for "it looks right".

### Acceptance criteria

1. The system SHALL be checked in headless Chromium with `--use-fake-device-for-media-stream` and `--use-fake-ui-for-media-stream`, with screenshots of the start screen, the idle sea and a sweep.
2. The system SHALL produce no console errors or warnings of its own in those runs.
3. `npm test` and `npm run typecheck` SHALL both pass.
4. The canvas layers SHALL NOT be unit-tested, per the project's testing rules, and SHALL be described in the pull request instead.
