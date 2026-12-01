# Requirements: a sea that plays melodies

## Introduction

The sea works and sounds wrong. A sweep plays whatever it touches, so the result is a cloud of
pitches rather than a line you can hum. Three faults make it worse than it has to be: the harp is
out of tune above about 350 Hz, the "drowned voices" buzz, and the backing progression puts a B
against a C.

This feature replaces how the instrument decides what to play. The field of notes, its physics, the
drawing and the 16th-note grid all stay. What changes is the layer between "a hand touched these
notes" and "these notes sound": instead of playing every touch the density caps allow, the sea now
arranges. A slow hand draws one melody note per eighth, biased towards the current chord. A fast
hand throws a harp arpeggio. The sea floor answers with a bass note on the beat, the shallows ring
bells off the beat, and the whole thing breathes and accents so it phrases instead of running on.

Pitch stays in A minor pentatonic, as it is today, and the rhythmic grid stays at 16th notes, 90
BPM. The new rules are stricter than the old density caps, so the old caps go.

Scope note: this is the sound of the instrument, not its look. No change to `src/ui`, to the field
layout, or to the glow, beyond keeping light and sound coincident as they already are.

## Requirement 1: a slow hand draws a melody

**User story:** As a player, I want a hand moving gently through the water to play a line I could
sing back, so that the sea sounds like music and not like a chord of everything I touched.

### Acceptance criteria

1. WHILE a hand moves slower than 1500 px/s the system SHALL treat that hand as playing melody.
2. The system SHALL sound at most one melody note per hand per eighth note.
3. WHEN a hand plays a melody note THEN the system SHALL choose the touched note nearest that hand's palm.
4. WHEN the eighth note falls on beat 1 or beat 3 AND the hand has touched a note belonging to the current chord THEN the system SHALL choose from the touched chord tones rather than from all touched notes.
5. IF the chosen note is more than 7 semitones from that hand's previous melody note THEN the system SHALL move it to the octave of the same pitch class that lies nearest the previous note.
6. IF no octave of that pitch class lies within 7 semitones of the previous note and inside the playable range THEN the system SHALL sound nothing for that hand on that eighth, rather than leap.
7. WHEN a hand has just played an arpeggio THEN the system SHALL exempt its next melody note from criteria 5 and 6.

## Requirement 2: a fast sweep throws an arpeggio

**User story:** As a player, I want a hard sweep to sound deliberate, so that the most natural
gesture in the instrument is also the most musical one.

### Acceptance criteria

1. WHEN a hand moves faster than 1500 px/s THEN the system SHALL sound an arpeggio instead of a melody note.
2. The system SHALL build the arpeggio from exactly 8 notes, one per 16th note, on consecutive grid steps.
3. The system SHALL draw every arpeggio note from the current chord's tones that are also in A minor pentatonic.
4. The system SHALL run the arpeggio upwards when the hand is travelling up the screen and downwards when it is travelling down.
5. The system SHALL start the arpeggio at the chord tone nearest the palm, pulled back only as far as it must be for all 8 notes to fit inside the playable range in that direction.
6. The system SHALL make each arpeggio note 12% quieter than the one before it.
7. The system SHALL sound at most one arpeggio per hand in any 1.3 seconds.
8. WHILE a hand's arpeggio is still sounding the system SHALL sound no melody note for that hand.

## Requirement 3: movement adds a harmony below the line

**User story:** As a player, I want faster movement to thicken the sound, so that effort is audible
without changing what I am playing.

### Acceptance criteria

1. WHEN a hand moves faster than 500 px/s AND it sounds a melody note THEN the system SHALL also sound one harmony note.
2. The system SHALL place the harmony note two scale steps below the melody note.
3. The system SHALL sound the harmony note at 45% of the melody note's loudness.
4. IF the melody note is less than two scale steps above the bottom of the playable range THEN the system SHALL sound no harmony note.

## Requirement 4: the sea floor plays the bass

**User story:** As a player, I want the bottom of the screen to anchor the music, so that reaching
down adds a foundation rather than a boom at whatever pitch happened to be there.

### Acceptance criteria

1. The system SHALL NOT sound the four lowest bands at their own pitch.
2. WHEN a hand touches one of the four lowest bands on a quarter-note beat THEN the system SHALL sound a soft bass note.
3. The system SHALL sound the bass at A2 under Am7 and Fmaj7, C3 under Cadd9, and G2 under Gsus2.
4. The system SHALL sound at most one bass note per quarter-note beat, however many hands and notes are touching the floor.

## Requirement 5: bells ring off the beat

**User story:** As a player, I want the shallows to shimmer around the pulse rather than on it, so
that the top of the sea decorates the music instead of doubling it.

### Acceptance criteria

1. The system SHALL sound the four highest bands only on eighth notes that do not fall on a quarter-note beat.
2. The system SHALL sound at most one bell note per quarter-note beat.
3. WHEN a bell note is refused for either reason THEN the system SHALL drop it rather than substitute another note.

## Requirement 6: the sea phrases

**User story:** As a player, I want the music to breathe and to have a pulse I can feel, so that
continuous playing still sounds like phrases.

### Acceptance criteria

1. WHEN a hand has played a melody note on every eighth note for two bars THEN the system SHALL skip that hand's next eighth.
2. WHEN a hand sounds nothing on an eighth note THEN the system SHALL start counting its run again.
3. The system SHALL sound notes on beat 1 at full loudness, on beat 3 at 90%, and on every other eighth at 75%.

## Requirement 7: a progression with no clash

**User story:** As a player, I want the backing harmony to agree with the notes I play, so that
nothing I touch sounds like a mistake.

### Acceptance criteria

1. The system SHALL move through Am7 (A2 E3 G3 C4), Fmaj7 (F2 C3 E3 A3), Cadd9 (C3 G3 D4 E4) and Gsus2 (G2 D3 A3 E4), two bars each.
2. The system SHALL NOT sound the pitch class B anywhere, in any voice, including the pad.
3. The system SHALL keep the pad, the bass and the arranged notes on one shared sense of which chord is current, derived from the same grid step.

## Requirement 8: an in-tune harp

**User story:** As a player, I want the plucks to play the pitch I aimed at, so that the middle of
the screen is usable at all.

### Acceptance criteria

1. The system SHALL sound every pluck at the pitch it was asked for, across the whole playable range.
2. The system SHALL NOT tune a pluck with a delay line inside a feedback loop, because a `DelayNode` so connected cannot go below 128 samples and so cannot tune a pitch above about 350 Hz.
3. The system SHALL build the pluck from 6 harmonics with amplitudes 1, 0.5, 0.28, 0.15, 0.08 and 0.04.
4. The system SHALL decay the higher harmonics faster than the lower, from about 1.7 s for the fundamental down to about 0.18 s for the sixth.

## Requirement 9: soft voices

**User story:** As a player, I want the middle-lower bands to sound like breath in water, so that
holding a hand there is pleasant rather than abrasive.

### Acceptance criteria

1. The system SHALL NOT use a sawtooth oscillator in the voice.
2. The system SHALL build the voice from a sine with a 2nd harmonic at 0.25 and a 3rd at 0.06.
3. The system SHALL take 0.18 s to reach full loudness.
4. The system SHALL add a gentle vibrato that begins 0.3 s after the note starts.

## Requirement 10: sound and mix

**User story:** As a player, I want every note to stay legible in the mix, so that the melody is
what I hear rather than the effects.

### Acceptance criteria

1. The system SHALL build bells from partials 1, 2, 3 and 4.2 with amplitudes 1, 0.35, 0.14 and 0.05, decaying over about 2.6 s.
2. The system SHALL build the bass from a sine with a little 2nd harmonic, an 8 ms attack and a 0.75 s decay.
3. The system SHALL build the pad from sines with soft harmonics, swelling over about 1.4 s.
4. The system SHALL play a soft kick on beat 1 and on the "and" of beat 3, and a very quiet shaker on every eighth.
5. The system SHALL remove the noise swells and the hi-hat from the groove.
6. The system SHALL set the echo to a dotted eighth with feedback 0.3.
7. The system SHALL set the reverb to about 3 s and darker than it is now.
8. The system SHALL lower the echo and reverb send levels, so arranged notes stay in front of their own tails.

## Requirement 11: everything else stays as it is

**User story:** As a player, I want the sea to look and feel exactly as it does now, so that only
the music has changed.

### Acceptance criteria

1. The system SHALL keep the field of about 200 notes, its bands, sizes, colours, physics and drawing unchanged.
2. The system SHALL keep quantising everything audible to 16th notes at 90 BPM.
3. The system SHALL keep each note's visual flare held back to the moment its sound arrives.
4. WHEN an arranged note has no touched note of its own THEN the system SHALL flare the nearest note of that pitch to the palm, so the sea still lights where it sounds.
5. The system SHALL keep synthesising all sound at runtime and SHALL NOT add an audio file.
6. The system SHALL keep starting audio only inside a user gesture, and SHALL keep running silently if audio fails.

## Requirement 12: the musical rules are property tests

**User story:** As a developer, I want each musical rule checked as a universal claim, so that a
later change to the arranger cannot quietly undo one of them.

### Acceptance criteria

1. The system SHALL have a property test that every note the sea plays (melody, harmony, arpeggio, bass) is in A minor pentatonic.
2. The system SHALL have a property test that a melody note on beat 1 or beat 3 is a chord tone whenever a chord tone was among the touched notes.
3. The system SHALL have a property test that one hand's consecutive melody notes are never more than 7 semitones apart, except immediately after an arpeggio.
4. The system SHALL have a property test that no hand ever sounds more than one melody note on an eighth note.
5. The system SHALL have a property test that every arpeggio note is a tone of the chord current at that moment.
6. The system SHALL have a property test that the pitch class B appears nowhere: not in the progression, the pad, or anything the arranger emits.
7. The system SHALL keep the existing property tests that still hold: the scale, the grid, hand waves, and the field's physics.
8. The system SHALL remove the property tests for rules that no longer exist, namely the per-note cooldown and the cap of four notes per grid point.
9. The system SHALL keep `npm test` and `npm run typecheck` passing.
