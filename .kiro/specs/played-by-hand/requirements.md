# Requirements: played by hand, haunted, and live

## Introduction

The sea and its music work, but nobody can play them the way the project promises: the pointer is
still the only hand, the webcam is open in code and unused in practice, and the site only exists on
a developer's machine. Three gaps separate what runs today from the thing being demonstrated.

This feature closes them. The camera becomes the instrument's input, up to four hands so two people
can play together. The video is darkened and tinted so the player appears as a dim figure under deep
water rather than a brightly lit face in a webcam. The sea floor, which currently adds almost
nothing audible on a laptop, gets a bass tone you can actually hear. And the built site is deployed
to GitHub Pages on every push to `main`, which also gives the HTTPS origin the camera requires.

Scope note: the instrument's musical decisions do not change. The arranger, the progression, the
16th-note grid and the field physics stay exactly as they are. What changes is where hand data comes
from, how the camera looks behind the water, the bass voice's timbre, and how the site is published.

## Requirement 1: the sea is played by hand

**User story:** As a player, I want to press Start and then play by waving my hands at my webcam, so
that the instrument is the thing it claims to be rather than a mouse demo.

### Acceptance criteria

1. WHEN the player presses Start THEN the system SHALL open the webcam and drive the sea from webcam hand tracking.
2. The system SHALL track up to 4 hands at once, so two players can play together.
3. The system SHALL keep audio starting inside the Start click, before the camera is asked for, because browsers only allow audio from a gesture.
4. The system SHALL feed the camera's hands to the same code path the mouse fed, so the arranger, field and renderer receive identical data.
5. The system SHALL mirror the camera for display and map hand coordinates to the same mirrored view, so a hand and the notes it touches line up on screen.

## Requirement 2: the wait is explained and the page never gets stuck

**User story:** As a player, I want to know the sea is loading rather than broken, so that I wait
through the model download instead of reloading the page.

### Acceptance criteria

1. WHILE the camera is being opened or the hand tracking model is still downloading THEN the system SHALL keep the start screen visible and SHALL show the status line "Waking the water…".
2. WHEN the camera is streaming but the model has not finished loading THEN the system SHALL show the darkened camera behind the start screen, so the wait has something to look at.
3. WHEN tracking is ready THEN the system SHALL hide the start screen and show the sea.
4. IF the camera is blocked, missing, busy, or unsupported THEN the system SHALL fall back to the mouse, show the sea, and state the reason in one short sentence.
5. IF the hand tracking model fails to load THEN the system SHALL fall back to the mouse in the same way.
6. IF tracking stops after it started, reported through `onLost` THEN the system SHALL fall back to the mouse without reloading, and say so in one short sentence.
7. The system SHALL leave the page playable in every one of those cases: no state SHALL leave the start screen up with no way forward.
8. The system SHALL show the start-screen hint "Raise your hands in front of the camera. No camera? Your mouse works too."

## Requirement 3: the chrome stays out of the way

**User story:** As a player, I want the screen to show the sea and nothing else, so that nothing
breaks the spell.

### Acceptance criteria

1. The system SHALL draw palm markers in the sea's cold palette, from teal to near-white.
2. The system SHALL NOT colour palm markers by hue rotation across the spectrum, because warm and saturated hues are outside the palette.
3. The system SHALL keep each tracked hand's marker colour stable for as long as that hand keeps its id.
4. The system SHALL hide the frames-per-second readout unless the URL carries a `debug` query parameter.

## Requirement 4: the player is a figure under deep water

**User story:** As a player, I want the camera image to look like the bottom of the sea at night, so
that the glowing notes are the subject and I am a shadow behind them.

### Acceptance criteria

1. The system SHALL darken the webcam image to a low brightness and desaturate it.
2. The system SHALL tint the webcam image towards blue-teal.
3. The system SHALL darken the edges of the frame with a vignette, so the image falls off into the deep.
4. The system SHALL keep the note glows the brightest thing on screen.
5. The system SHALL achieve this with CSS filters and translucent overlays only, and SHALL NOT place an opaque layer over the water.
6. The system SHALL apply the treatment only while the camera is showing.
7. WHEN the idle sea is screenshotted in a browser with a fake camera THEN the image SHALL read as nearly dark.

## Requirement 5: the sea floor is audible

**User story:** As a player, I want reaching into the bottom of the screen to add something I can
hear on laptop speakers, so that a quarter of the instrument is not wasted.

### Acceptance criteria

1. The system SHALL give the bass voice a plucked tone built from the fundamental plus partials 2, 3, 4 and 5.
2. The system SHALL decay partials 2 to 5 faster than the fundamental, so the note is bright at its attack and dark in its tail.
3. The system SHALL open the bass voice's lowpass filter to about 1.2 kHz, from 520 Hz, so those partials survive it.
4. The system SHALL raise the bass voice's level.
5. The system SHALL lower the pad's sub-bass, so the pad and the bass stop masking each other.
6. The system SHALL keep the bass pitched as it is: the current chord's bass note, A2, C3 or G2, on quarter-note beats only.
7. The system SHALL keep synthesising the bass from sines, with no audio file and no new dependency.
8. WHEN one floor note is rendered over the pad in an `OfflineAudioContext` THEN it SHALL add clearly audible energy between 200 Hz and 1000 Hz over the pad alone, without clipping.

## Requirement 6: the sea is online

**User story:** As a visitor, I want to open a link and play, so that I do not have to clone a
repository to see the project.

### Acceptance criteria

1. The system SHALL have a GitHub Actions workflow that runs on every push to `main` and SHALL also be runnable on demand.
2. The workflow SHALL run `npm ci`, then `npm test`, then `npm run build`.
3. The workflow SHALL upload `dist/` with `actions/upload-pages-artifact` and publish it with `actions/deploy-pages`.
4. The workflow SHALL request only the permissions Pages deployment needs: `contents: read`, `pages: write`, `id-token: write`.
5. IF the tests or the build fail THEN the workflow SHALL NOT deploy.
6. The system SHALL serve correctly from the sub-path `https://soulkenhry.github.io/siren_sea/`, which is where Pages publishes it.
7. The README SHALL carry the live link at the top, and its "What works today" and "Run it" sections SHALL describe the camera as wired in.

## Requirement 7: everything else stays as it is

**User story:** As a developer, I want this change confined to input, looks, one voice and
deployment, so that the instrument's musical behaviour is exactly as reviewed.

### Acceptance criteria

1. The system SHALL NOT change `src/sea/arranger.ts`, `src/sea/chords.ts`, `src/sea/grid.ts` or `src/sea/field.ts`.
2. The system SHALL NOT change the pitch, placement, loudness or quantisation of anything the sea plays.
3. The system SHALL NOT add a runtime dependency.
4. The system SHALL keep every existing property test passing, and SHALL NOT weaken one to make it pass.

## Requirement 9: a deploy gate that can be trusted

**User story:** As a developer, I want `npm test` to mean something when it gates the deployment, so
that a red run is a real fault rather than a coin toss.

### Acceptance criteria

1. WHEN the leap property generates a hand that disappears for longer than `FORGET_AFTER` THEN the property SHALL NOT fail, because the arranger has forgotten that hand's previous pitch by design.
2. The system SHALL keep enforcing the leap rule on a hand that is still being seen, however long the gaps between frames are, so the exemption in criterion 1 cannot swallow the property.
3. The system SHALL NOT change `src/sea/arranger.ts` to achieve this: the behaviour is correct and documented, and the property was claiming more than the design does.
4. The repaired property SHALL still fail if the leap rule is removed from the arranger.

## Requirement 8: verified where it actually runs

**User story:** As a developer, I want the hardware-bound parts checked in a real browser, so that
"it compiles" is not mistaken for "it works".

### Acceptance criteria

1. The system SHALL be checked in headless Chromium with `--use-fake-device-for-media-stream` and `--use-fake-ui-for-media-stream`: the camera path starts and tracking produces hands.
2. The system SHALL be checked with the camera denied, confirming the mouse fallback runs and the notice appears.
3. The system SHALL produce no console errors in either run.
4. The bass change SHALL be measured in a throwaway `OfflineAudioContext` harness, which SHALL NOT be committed as a test, because Web Audio is hardware-bound.
5. `npm test` and `npm run typecheck` SHALL both pass.
