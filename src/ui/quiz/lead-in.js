/* ui/quiz/lead-in.js - what an examiner plays before a test's music: the key
 * chord, the starting note and a count-in (a question's `lead`, see
 * content/aural/helpers.js leadFor).
 *
 * There is no click sound, so the count-in is high piano ticks with the first
 * beat of each bar louder.
 *
 * Default export: the module's API object.
 */

const CHORD_SEC = 1.2;
const NOTE_SEC = 1.0;
const GAP_SEC = 0.3;
const TICK_MIDI = 96;

// The lead's sound as audio.events entries timed in seconds, and when the
// music after it should start.
function schedule(lead) {
  const list = [];
  let t = 0;
  if (lead.chord && lead.chord.length) {
    list.push({ at: t, beats: CHORD_SEC, notes: lead.chord, vel: 0.6, sound: 1 });
    t += CHORD_SEC + GAP_SEC;
  }
  if (Number.isFinite(lead.note)) {
    list.push({ at: t, beats: NOTE_SEC, notes: [lead.note], vel: 0.6, sound: 1 });
    t += NOTE_SEC + GAP_SEC;
  }
  const beats = lead.beats || 0;
  const beatSec = lead.beatSec || 0.5;
  const perBar = Math.max(1, beats / 2);
  for (let i = 0; i < beats; i++) {
    list.push({ at: t + i * beatSec, beats: 0.12, notes: [TICK_MIDI], vel: i % perBar === 0 ? 0.7 : 0.4, sound: 1 });
  }
  t += beats * beatSec;
  return { list, ms: Math.round(t * 1000) };
}

// Plays `lead` and returns how long until the music after it should start.
function play(audio, lead) {
  const { list, ms } = schedule(lead);
  if (list.length) audio.events(list, 1);
  return ms;
}

const api = { schedule, play };

export default api;
