# Requirements: the sea and its sound

## Introduction

Siren Sea is an instrument you play with your hands. The vision layer already reports hands as
positions and speeds on screen. This feature is everything those hands play: a field of glowing
notes that fills the screen, and the sound it makes when a hand sweeps through it.

The sea must sound musical when swept carelessly, which is the whole design problem. A hand
crossing the screen touches dozens of notes in a fraction of a second. Played literally that is
noise, so pitch is restricted to one scale, timing is snapped to a grid, and density is capped.

This stage drives the sea with `MouseHand`, the pointer fallback. Hands from the webcam arrive
in the next stage and need no changes here: both sources implement `HandSource`.

## Requirement 1: a field of notes filling the screen

**User story:** As a player, I want the whole screen filled with notes I can reach, so that
anywhere I move my hand there is something to play.

### Acceptance criteria

1. The system SHALL place about 200 notes across the screen.
2. The system SHALL divide the screen into 16 horizontal bands, one per pitch, each holding many notes.
3. WHEN a note is created THEN its pitch SHALL be in A minor pentatonic (A, C, D, E, G) and within A2 to A5.
4. The system SHALL place low pitches at the bottom of the screen and high pitches at the top.
5. WHEN the window is resized THEN the system SHALL re-lay out the field to the new size, keeping every note on screen.

## Requirement 2: notes that look like their pitch

**User story:** As a player, I want to see what a note will sound like before I touch it, so that
I can aim for a sound rather than discovering it.

### Acceptance criteria

1. The system SHALL draw low notes as large orbs and high notes as small sparks, with size changing monotonically with pitch.
2. The system SHALL make high notes twinkle faster than low notes, which glow slowly.
3. The system SHALL colour notes by depth layer, so the four voices are distinguishable.
4. WHEN a note sounds THEN the system SHALL flare it brightly and expand a ring from it.
5. The system SHALL keep the resting sea dark, so that notes which sound stand out against it.

## Requirement 3: hands that push the water

**User story:** As a player, I want my hand to disturb the sea, so that it feels like water rather
than a grid of buttons.

### Acceptance criteria

1. WHEN a hand passes near a note THEN the system SHALL push that note away from the palm, biased along the hand's direction of travel.
2. WHEN a hand has gone THEN the system SHALL return every note to its home spot.
3. WHEN a hand moves faster THEN the system SHALL both push harder and reach further.
4. WHEN a hand moves faster THEN the system SHALL play the notes it touches louder.
5. The system SHALL keep every note inside the window, however fast or however many hands strike it.
6. The system SHALL support up to four hands at once, and SHALL sound a note at most once per frame even when several hands touch it together.
7. WHILE no hand is present the system SHALL drift the notes on a slow current, so the sea is never still.

## Requirement 4: sound that stays musical

**User story:** As a player, I want careless sweeping to sound like music, so that I never have to
play carefully to be rewarded.

### Acceptance criteria

1. The system SHALL quantise every note to a 16th-note grid at 90 BPM before playing it.
2. The system SHALL never schedule a note earlier than it was requested, nor more than one 16th-note later.
3. The system SHALL play at most 4 notes on any one grid point.
4. WHEN a note has sounded THEN the system SHALL refuse to sound it again until a cooldown has passed.
5. WHEN a note is dropped for either reason THEN the system SHALL drop it rather than delay it, so a frantic sweep thins out instead of arriving late.
6. The system SHALL hold a note's visual flare back until the moment its sound actually arrives.

## Requirement 5: four voices by depth

**User story:** As a player, I want the sea to sound deeper as I move down the screen, so that the
instrument has a shape I can learn.

### Acceptance criteria

1. The system SHALL synthesise all sound with Web Audio and SHALL NOT load any audio file.
2. The system SHALL split the 16 bands evenly into four depth layers of four bands each.
3. The system SHALL voice the layers, from the top down, as glass bells, harp-like plucks, ghostly "ooh" voices, and deep drum booms.
4. The system SHALL apply a tempo-synced echo and a large cave reverb to everything, with send levels set per layer.

## Requirement 6: a groove that never stops

**User story:** As a player, I want the sea to already be playing when I arrive, so that whatever I
add has something to sit in.

### Acceptance criteria

1. The system SHALL play a quiet backing groove of soft drums and a low hum continuously.
2. The system SHALL move the hum through Am, F, C, G, holding each chord for two bars.
3. The system SHALL schedule the groove against the audio clock, so it never drifts from the note grid.
4. The system SHALL keep the groove quiet enough that swept notes stay in front of it.

## Requirement 7: audio starts only on a gesture

**User story:** As a visitor, I want the page to stay silent until I ask for sound, as browsers
require.

### Acceptance criteria

1. The system SHALL create the AudioContext only inside a user gesture handler.
2. WHEN the player presses Start THEN the system SHALL start audio and begin play.
3. IF audio cannot start THEN the system SHALL say so and SHALL still run the sea silently.

## Requirement 8: the core is covered by property-based tests

**User story:** As a developer, I want the musical rules checked for every input rather than a few
examples, so that a careless change cannot quietly break them.

### Acceptance criteria

1. The system SHALL have a property test that every note's pitch is in the scale and in range, for any window size and population.
2. The system SHALL have a property test that quantised times always land on the beat grid.
3. The system SHALL have a property test that a note never replays within its cooldown.
4. The system SHALL have a property test that no grid point ever holds more than 4 notes.
5. The system SHALL run these tests in the repository's existing `npm test`, with tests beside the code they cover.
