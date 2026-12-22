/* staff-sound.js - what a written stave sounds like.
 *
 * Default export: the module's API object.
 *   soundOf(spec) -> the event list audio.events() plays for a StaffSpec
 *                    (notation.js), timed in crotchet beats from the start:
 *                    every voice of every stave, ties joined and tuplets
 *                    squeezed. Ornaments and grace notes are not played out.
 */
import M from "./music.js";
import RM from "./rhythm-model.js";

const crotchets = (ticks) => ticks / RM.TICKS_PER_CROTCHET;

function voiceEvents(voice, stave, first) {
  const columns = voice.map((c) => (Array.isArray(c) ? c : [c]));
  const heads = columns.map(([head]) => head);
  const spans = RM.spans({
    events: heads.map((h) => ({ duration: h.duration || "q", dots: h.dots || 0 })),
    tuplets: first ? stave.tuplets : [],
  });
  const barEnds = new Set([-1, ...(stave.barlines || []), columns.length - 1]);
  // A semibreve rest alone in a bar lasts the bar, whatever the metre.
  const fillsBar = (i) => stave.timeSignature && heads[i].rest && heads[i].duration === "w" && barEnds.has(i - 1) && barEnds.has(i);
  const out = [];
  let shift = 0;
  columns.forEach((col, i) => {
    const [start, end] = spans[i];
    if (fillsBar(i)) shift += RM.metre(stave.timeSignature).bar - (end - start);
    if (heads[i].rest || heads[i].gap) return;
    const beats = crotchets(end - start);
    if (i > 0 && heads[i - 1].tieToNext) out[out.length - 1].beats += beats;
    else out.push({ at: crotchets(start + shift), beats, notes: col.map((n) => M.spelled(n.letter, n.accidental, n.octave)) });
  });
  return out;
}

function soundOf(spec) {
  return (spec.staves || [spec]).flatMap((stave) => (stave.voices || [stave.notes || []])
    .flatMap((voice, v) => voiceEvents(voice, stave, v === 0)));
}

const api = { soundOf };

export default api;
