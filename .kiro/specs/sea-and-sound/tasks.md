# Tasks: the sea and its sound

- [x] 1. Pitch material
  - Build A minor pentatonic from A2 to A5 as 16 pitches, with scale and range predicates and MIDI-to-frequency
  - Property test: for any window size and population, every note's pitch is in the scale and in range
  - _Requirements: 1.3, 8.1_

- [x] 2. The rhythmic grid
  - Quantise a request time forward to the next 16th note at 90 BPM, building the result from an integer step
  - Property test: results land on the grid, never early, never more than one step late, idempotent and monotonic
  - Property test: any number at all, including NaN, infinities and overflowing magnitudes, yields a countable step
  - _Requirements: 4.1, 4.2, 8.2_

- [x] 3. The gatekeeper
  - Enforce the per-note cooldown and the cap of 4 notes per grid point, dropping rather than delaying
  - Property test: a note never replays inside its cooldown, in order or out of order
  - Property test: no grid point holds more than 4 notes, including the whole sea struck in one instant
  - _Requirements: 4.3, 4.4, 4.5, 8.3, 8.4_

- [x] 4. Depth layers
  - Split the 16 bands evenly into four layers, each with a colour and its own echo and reverb sends
  - _Requirements: 5.2, 5.4_

- [x] 5. The note field
  - Lay out 200 notes across 16 bands, sized and weighted by pitch, with jitter kept as fractions so a resize rebuilds it exactly
  - Spring physics with a slow current, soft walls, and home spots inset so nothing is pinned to an edge
  - _Requirements: 1.1, 1.2, 1.4, 1.5, 2.1, 2.2, 3.7_

- [x] 6. Hands push the water
  - Push notes away from the palm biased along the heading, with speed setting strength, reach and loudness
  - Sound a touched note at most once per frame, loudest hand winning, for up to four hands
  - Property tests: faster hands push further and play louder; the field returns home; notes stay on screen
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6_

- [x] 7. Hand data to waves
  - Derive each hand's heading from its previous palm position, keyed by hand id, and forget hands that leave
  - Property tests: one wave per hand keeping id and speed, headings are unit vectors or zero, memory never accumulates
  - _Requirements: 3.1, 3.6_

- [x] 8. The four voices
  - Synthesise glass bells, Karplus-Strong plucks, formant "ooh" voices and tuned booms, with no audio files
  - _Requirements: 5.1, 5.3_

- [x] 9. Echo and reverb
  - Dotted-eighth echo at 90 BPM with darkening repeats, and a convolution reverb over a generated cave impulse
  - Per-layer sends, and a limiter on the master so dense sweeps cannot clip
  - _Requirements: 5.4_

- [x] 10. The backing groove
  - Soft drums and a low hum through Am, F, C, G, two bars each, booked against the audio clock with lookahead
  - _Requirements: 6.1, 6.2, 6.3, 6.4_

- [x] 11. Drawing the sea
  - One pre-rendered glow sprite per band, composited additively, with a fading wake and a transparent canvas
  - Flare and ring a note when it sounds; keep the resting sea dark
  - _Requirements: 2.3, 2.4, 2.5_

- [x] 12. Joining it up
  - Start audio inside the Start click, run the sea from `MouseHand`, and carry on silently if audio fails
  - Hold each note's flare back until the audio clock reaches its scheduled time
  - Re-lay out the field on resize
  - _Requirements: 1.5, 4.6, 7.1, 7.2, 7.3_

- [x] 13. Verify in a browser
  - Instrument the AudioContext to confirm notes are scheduled and all land on the grid
  - Screenshot the resting and struck states
  - _Requirements: 4.1, 2.5_

- [ ] 14. Play with real hands
  - Swap `MouseHand` for `startCameraHands`, keeping the mouse as the fallback it already is
  - Check that the sea reads against a bright webcam image, and tune the glow if it does not
  - _Requirements: 3.6_
