# Tasks: a sea that plays melodies

- [x] 1. The progression, as pure logic
  - Add `src/sea/chords.ts` with Am7, Fmaj7, Cadd9, Gsus2, two bars each, the chord for a grid step, its in-scale tones, and its bass pitch
  - Name the bass floor (G2) in `scale.ts` so 43 never appears as a literal, leaving the 16 bands at A2..A5
  - Property test: no voicing, bass pitch or chord tone anywhere is a B; every bass pitch is pentatonic and within G2..A5
  - _Requirements: 7.1, 7.2, 7.3, 12.6_

- [x] 2. Grid helpers for the pulse
  - Add eighth-note and quarter-beat predicates and the accent weight (1.0 on beat 1, 0.9 on beat 3, 0.75 elsewhere) to `src/sea/grid.ts`
  - _Requirements: 6.3_

- [x] 3. Touches that remember which hand
  - Change `stepField`'s `onTouch` to report the touching hand and the distance from its palm, once per hand per note per frame
  - Add a pure "nearest field note of this pitch to this point" lookup for notes the arranger invents
  - Update `field.test.ts`: once per hand per frame replaces once per frame; keep the push, return-home and stay-on-screen properties
  - _Requirements: 1.3, 11.1, 11.4_

- [x] 4. The arranger: melody
  - Add `src/sea/arranger.ts`: one decision per hand per eighth, nearest the palm, chord tones preferred on beats 1 and 3, octave displacement over 7 semitones, silence when no octave is both in range and close enough
  - Property tests: at most one melody note per hand per eighth; consecutive melody notes within 7 semitones; beat 1 and 3 notes are chord tones whenever a chord tone was touched; everything lands on the grid and never before it was asked for
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 11.2, 12.2, 12.3, 12.4_

- [x] 5. The arranger: sweeps
  - Above 1500 px/s, 8 in-scale chord tones on consecutive 16ths in the sweep's direction, starting near the palm and pulled back so all 8 fit, each 12% quieter, at most one per hand per 1.3 s, suppressing that hand's melody while it sounds and clearing its previous pitch
  - Property tests: 8 notes, consecutive steps, all chord tones of the chord current then, monotonic in the sweep's direction, the 12% taper, the 1.3 s gap, and the 7-semitone exemption on the next melody note
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 1.7, 12.5_

- [x] 6. The arranger: harmony, floor, shallows, breath and accents
  - Harmony two scale steps down at 45% above 500 px/s, dropped at the bottom of the range
  - The four lowest bands play the chord's bass on quarter beats only, one per beat; the four highest play off the beat only, one per beat, dropped rather than substituted
  - Skip an eighth after two bars of unbroken playing by one hand; apply the accent weights
  - Property tests: every emitted note pentatonic and within G2..A5; bass pitch and placement; bells off the beat and capped; the breath appears after two bars
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 4.1, 4.2, 4.3, 4.4, 5.1, 5.2, 5.3, 6.1, 6.2, 6.3, 12.1_

- [x] 7. Retire the scheduler
  - Delete `src/sea/scheduler.ts` and `scheduler.test.ts`, and drop them from the barrel; the on-grid claim now lives in `arranger.test.ts`
  - _Requirements: 12.8_

- [x] 8. An in-tune harp
  - Replace the Karplus-Strong pluck with 6 additive harmonics at 1, 0.5, 0.28, 0.15, 0.08, 0.04, decaying 1.7 s down to 0.18 s
  - _Requirements: 8.1, 8.2, 8.3, 8.4_

- [x] 9. Soft voices, bells and a bass
  - Voice: sine plus 2nd at 0.25 and 3rd at 0.06, 0.18 s attack, vibrato from 0.3 s, no sawtooth
  - Bells: partials 1, 2, 3, 4.2 at 1, 0.35, 0.14, 0.05 over about 2.6 s
  - Bass replaces the boom: sine with a little 2nd harmonic, 8 ms attack, 0.75 s decay; the bottom layer becomes `bass`, keeping its colour
  - _Requirements: 9.1, 9.2, 9.3, 9.4, 10.1, 10.2, 11.1, 11.5_

- [x] 10. Groove and pad
  - Kick on beat 1 and the "and" of beat 3, a very quiet shaker on eighths, no tom, no hats, no noise swells
  - Pad from sines with soft harmonics over a 1.4 s swell, voicing the progression from `src/sea/chords.ts`
  - _Requirements: 10.3, 10.4, 10.5, 7.3_

- [x] 11. Echo and reverb out of the way
  - Echo feedback to 0.3 on the same dotted eighth; reverb regenerated at about 3 s and darker; lower returns and per-layer sends
  - _Requirements: 10.6, 10.7, 10.8_

- [x] 12. Joining it up
  - Run touches through the arranger in `main.ts` and play each event on the voice it names
  - Flare the event's own note, or the nearest note of that pitch to the palm when it has none, still held back to the moment the sound arrives
  - _Requirements: 11.3, 11.4, 11.6_

- [x] 13. Verify in a browser
  - Instrument the `AudioContext`: confirm every harp oscillator matches the pitch it was asked for across the whole band, that nothing lands off the grid, and that no scheduled pitch is a B
  - Play slowly, sweep hard, hold at the floor and in the shallows, and say what each sounded like
  - _Requirements: 8.1, 11.2, 12.6_

- [x] 14. Keep the written rules true
  - Update the sound and testing rules in `.kiro/steering/siren-sea.md`: density is now one note per hand per eighth and the rest of the arranger's caps, not a cooldown and four per grid point; the range for played pitches is G2..A5
  - Confirm `npm test` and `npm run typecheck` pass, then commit on a branch and open a pull request
  - _Requirements: 12.7, 12.9_
