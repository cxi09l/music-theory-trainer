/* content/generators/extract-real.js - real music for written extract sets.
 *
 * Turns an excerpt of the real-music corpus (content/aural/excerpts.js) into
 * the lines content/generators/extract.js prints: the melody, and for a
 * Grade 5 piano extract the bass as a left hand, as written events with bar
 * lines, beams and the composer's markings the grade knows.
 *
 * An excerpt qualifies when its first eight bars have a melody that moves one
 * note at a time on the corpus's semiquaver grid (no tuplets), stays in one
 * key (major, or minor with either form of the 6th and 7th), ends on the key
 * note and has no awkward interval (phraseEngine.melodicFaults). The key is
 * the one that ending and those notes allow; an excerpt whose notes fit both
 * modes, or whose key disagrees with the corpus's own key fact, is left out.
 *
 * Ticks become written values by splitting a note at bar lines, then at the
 * most important beat inside it (the half bar in quadruple time, a beat, half
 * a beat, ...), until each piece is one value that starts and ends where the
 * metre lets it (across a compound beat, only whole beats); the pieces are
 * tied. Rests split the same way but never cross a beat unless they fill
 * whole beats from a beat.
 *
 * candidates(grade, kind) is the grade's index, built once per loaded corpus:
 * the excerpts whose metre, mode, written values and rests the grade knows.
 * build() then picks a key of the grade (the excerpt's own when it is one),
 * transposes, and chooses a clef and octave that keep every note within the
 * ledger lines the grade reads (reach()); null when none does.
 */
import M from "../../music.js";
import N from "../../notation.js";
import RM from "../../rhythm-model.js";
import curriculum from "../../core/curriculum-manifest.js";
import excerpts from "../aural/excerpts.js";
import phraseEngine from "../aural/phrase-engine.js";
import helpers from "../helpers.js";
import buildTasks from "../build-tasks.js";
import rhythmBuild from "./rhythm-build.js";
import terminology from "./terminology.js";

const { pick } = helpers;
const { gradeKeys } = buildTasks;
const { flatten } = rhythmBuild;
const { termsUpTo, signsUpTo, writtenForm } = terminology;
const { melodicFaults, spellNote, pcOf } = phraseEngine;
const SCOPE = curriculum.WRITTEN_SCOPE;

const BARS = 8;
const TICK = RM.TICKS_PER_CROTCHET / excerpts.TPQ;
// The finest value the corpus's grid writes without a tuplet: a demisemiquaver.
const GRID = excerpts.TPQ / 8;
// A melody silent for more than this share of the extract is mostly rests.
const MOST_REST = 0.25;
const IN_KEY = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 9, 10, 11] };

// --- Lines -----------------------------------------------------------------------

// One voice of the excerpt's first BARS bars as [{ at, len, p }] in corpus
// ticks. A melody must sound one note at a time; a bass keeps the lowest note
// of each onset and is cut short where the next begins.
function lineOf(ex, voice, end, strict) {
  const byOnset = new Map();
  let chord = false;
  excerpts.events(ex).filter((e) => e.voice === voice).forEach((e) => {
    const at = Math.round(e.at * excerpts.TPQ);
    if (at >= end) return;
    const n = { at, len: Math.min(Math.round(e.beats * excerpts.TPQ), end - at), p: e.notes[0] };
    const prev = byOnset.get(at);
    if (prev) chord = true;
    if (!prev || n.p < prev.p) byOnset.set(at, n);
  });
  if (strict && chord) return null;
  const line = [...byOnset.values()].sort((a, b) => a.at - b.at);
  for (let i = 0; i < line.length; i++) {
    const next = line[i + 1];
    if (next && next.at < line[i].at + line[i].len) {
      if (strict) return null;
      line[i].len = next.at - line[i].at;
    }
  }
  return line.length && line.every((n) => n.at % GRID === 0 && n.len % GRID === 0 && n.len > 0) ? line : null;
}

const inKey = (line, tonicPc, mode) => line.every((n) => IN_KEY[mode].includes(pcOf(n.p - tonicPc)));

// The mode whose notes, counted from the last note, hold every note of the
// line; null when neither or both do.
function modeOf(line, tonicPc) {
  const fits = Object.keys(IN_KEY).filter((mode) => inKey(line, tonicPc, mode));
  return fits.length === 1 ? fits[0] : null;
}

// --- Written values -------------------------------------------------------------

const valueOf = (ticks) => RM.valueOfTicks(ticks * TICK);

// The points inside a bar that a written value should show, most important
// first: the half bar in quadruple time, then each beat, then halving.
function levels(m) {
  const beat = m.beat / TICK;
  const bar = m.bar / TICK;
  const out = [];
  if (!m.compound && bar / beat === 4) out.push(bar / 2);
  out.push(beat);
  for (let unit = m.compound ? beat / 3 : beat / 2; unit >= GRID; unit /= 2) out.push(unit);
  return out;
}

// Whether one value may run from `at` for `len` ticks within a bar.
function whole(m, at, len, rest) {
  const beat = m.beat / TICK;
  const bar = m.bar / TICK;
  if (!valueOf(len)) return false;
  if (Math.floor(at / beat) === Math.floor((at + len - 1) / beat)) return true;
  if (at % beat !== 0 || (m.compound && len % beat !== 0)) return false;
  const crossesHalf = !m.compound && bar / beat === 4 && at < bar / 2 && at + len > bar / 2 && at !== 0;
  if (crossesHalf) return false;
  return !rest || (len % beat === 0 && (len <= 2 * beat || (len === bar && !valueOf(len).dots)));
}

// One piece within a bar as written values, split at the first point of the
// most important level that falls inside it.
function split(m, at, len, rest) {
  if (whole(m, at, len, rest)) return [len];
  for (const unit of levels(m)) {
    const cut = (Math.floor(at / unit) + 1) * unit;
    if (cut < at + len) return split(m, at, cut - at, rest).concat(split(m, cut, at + len - cut, rest));
  }
  return [len];
}

// The line as bars of beam groups of written events, each event keeping the
// corpus onset of the note it belongs to (`src`), or null for a rest.
function notate(line, m) {
  const bar = m.bar / TICK;
  const beat = m.beat / TICK;
  const pieces = [];
  let at = 0;
  const push = (from, len, n) => {
    for (let t = from; t < from + len;) {
      const end = Math.min(from + len, (Math.floor(t / bar) + 1) * bar);
      split(m, t % bar, end - t, !n).forEach((l, k, all) => {
        const start = t + all.slice(0, k).reduce((a, b) => a + b, 0);
        pieces.push({ at: start, len: l, n, tie: !!n && start + l < from + len });
      });
      t = end;
    }
  };
  line.forEach((n) => {
    if (n.at > at) push(at, n.at - at, null);
    push(n.at, n.len, n);
    at = n.at + n.len;
  });
  if (at < BARS * bar) push(at, BARS * bar - at, null);
  const bars = Array.from({ length: BARS }, () => []);
  pieces.forEach((pc) => {
    const v = valueOf(pc.len);
    const ev = { src: pc.n, duration: v.duration, dots: v.dots, rest: !pc.n, tieToNext: pc.tie, beat: Math.floor((pc.at % bar) / beat) };
    const groups = bars[Math.floor(pc.at / bar)];
    const last = groups[groups.length - 1];
    if (last && RM.beamable(ev) && RM.beamable(last[last.length - 1]) && last[0].beat === ev.beat) last.push(ev);
    else groups.push([ev]);
  });
  return bars;
}

// --- The index ------------------------------------------------------------------

let prepared = null;
let preparedFor = null;
const index = new Map();

// Every excerpt that could print, with its lines notated, before any grade's
// scope is applied.
function prepare() {
  const version = excerpts.version();
  if (preparedFor === version) return prepared;
  preparedFor = version;
  index.clear();
  prepared = excerpts.matching("metre", (ex) => excerpts.bars(ex) >= BARS).flatMap((ex) => {
    const m = RM.metre(ex.metre);
    const end = BARS * (m.bar / TICK);
    const melody = lineOf(ex, "melody", end, true);
    if (!melody || melody.length < 2 * BARS) return [];
    const resting = end - melody.reduce((t, n) => t + n.len, 0);
    if (resting > MOST_REST * end) return [];
    const tonicPc = pcOf(melody[melody.length - 1].p);
    const mode = modeOf(melody, tonicPc);
    if (!mode || melodicFaults(melody.map((n) => n.p), tonicPc, mode).length) return [];
    const known = ex.facts.key;
    if (known && (M.pitchClass(known.key) !== tonicPc || known.mode !== mode)) return [];
    const bass = lineOf(ex, "bass", end, false);
    const bassFits = bass && inKey(bass, tonicPc, mode) && pcOf(bass[bass.length - 1].p) === tonicPc;
    return [{ ex, mode, tonicPc, melody, bass: bassFits ? bass : null, bars: notate(melody, m), lhBars: bassFits ? notate(bass, m) : null }];
  });
  return prepared;
}

// The grade's excerpts for an extract kind: "melody" or "piano" (which needs
// a bass in the key).
function candidates(grade, kind) {
  const all = prepare();
  const id = `${grade}|${kind}`;
  if (!index.has(id)) {
    const scope = SCOPE[grade];
    const keys = { major: scope.majorKeys, minor: scope.minorKeys };
    const known = (evs) => evs.every((e) => (e.rest ? scope.rests : scope.noteValues).includes(RM.valueName(e)));
    index.set(id, all.filter((c) => scope.timeSignatures.includes(c.ex.metre) && keys[c.mode].length
      && known(c.bars.flat(2)) && (kind !== "piano" || (c.lhBars && known(c.lhBars.flat(2))))));
  }
  return index.get(id);
}

// --- One extract -----------------------------------------------------------------

// How many lines and spaces from the clef's middle line a note may sit: Grade
// 1 reads one ledger line beyond the stave, Grade 2 on two.
const reach = (grade) => (grade === 1 ? 6 : 8);

// The shifts in semitones, from the excerpt's own pitch, that put every note
// of `line` within `most` steps of the clef's middle line in `key`, nearest
// the original pitch first; [] when none does.
function shiftsFor(line, key, mode, clef, from, most) {
  const base = pcOf(M.pitchClass(key) - from);
  const fits = (s) => line.every((n) => Math.abs(M.diatonic(spellNote(n.p + s, key, mode)) - N.middleLine(clef)) <= most);
  return [base, base - 12, base + 12, base - 24, base + 24].filter(fits).sort((a, b) => Math.abs(a) - Math.abs(b));
}

// The excerpt's markings that the grade knows, on the line's events: a tempo
// word and dynamics on the note they fall on or after, staccato on the
// first piece of a marked note, and hairpins over the notes they span. The
// corpus gathers marks from every stave, so a hairpin that overlaps an
// earlier one is the same swell written again and is dropped.
function markings(c, grade, flat) {
  const pool = termsUpTo(grade);
  const term = (cat, text) => pool.find((t) => t.cat === cat && writtenForm(t) === text);
  const signIds = new Set(signsUpTo(grade).map((s) => s.id));
  const marks = c.ex.marks || {};
  const starts = [];
  let at = 0;
  flat.events.forEach((e) => { starts.push(at); at += RM.valueTicks(e.duration, e.dots) / TICK; });
  const noteFrom = (tick) => flat.events.findIndex((e, i) => !e.rest && starts[i] >= tick);
  const tempo = (marks.texts || []).find(([tick, text]) => tick === 0 && term("tempo", text));
  if (tempo) flat.events[0].text = tempo[1];
  let level = null;
  (marks.dynamics || []).forEach(([tick, text]) => {
    const i = noteFrom(tick);
    if (i < 0 || !term("dynamics", text) || text === level || flat.events[i].dynamic) return;
    flat.events[i].dynamic = text;
    level = text;
  });
  if (signIds.has("staccato")) {
    const marked = new Set(c.melody.filter((_, k) => ".+".includes((marks.articulation || "")[k] || "-")).map((n) => n.at));
    flat.events.forEach((e, i) => {
      if (e.src && marked.has(e.src.at) && !(i > 0 && flat.events[i - 1].tieToNext) && !e.tieToNext) e.articulation = "staccato";
    });
  }
  const hairpins = [];
  (marks.hairpins || []).forEach(([from, to, kind]) => {
    const a = noteFrom(from);
    const b = flat.events.reduce((last, e, i) => (!e.rest && starts[i] < to ? i : last), -1);
    if (signIds.has(kind) && a >= 0 && b > a && hairpins.every(([x, y]) => b < x || a > y)) hairpins.push([a, b, kind]);
  });
  flat.hairpins = hairpins;
}

// The extract's lines in a key and clef of the grade, or null when no clef
// keeps them on the stave.
function build(rng, grade, kind) {
  const pool = candidates(grade, kind);
  if (!pool.length) return null;
  const c = pick(rng, pool);
  const keys = gradeKeys(grade).filter((k) => k.mode === c.mode);
  const own = keys.filter((k) => M.pitchClass(k.key) === c.tonicPc);
  const { key, mode } = pick(rng, own.length ? own : keys);
  const piano = kind === "piano";
  const clefs = piano ? ["treble"] : SCOPE[grade].clefs;
  const options = clefs.flatMap((clef) => shiftsFor(c.melody, key, mode, clef, c.tonicPc, reach(grade)).map((shift) => ({ clef, shift })));
  if (!options.length) return null;
  const nearest = Math.min(...options.map((o) => Math.abs(o.shift)));
  const { clef, shift } = pick(rng, options.filter((o) => Math.abs(o.shift) === nearest));
  // A rest sits on the middle line, where a printed rest is centred.
  const spell = (bars, s, onClef) => bars.map((groups) => groups.map((g) => g.map((e) => ({
    note: e.rest ? M.fromDiatonic(N.middleLine(onClef)) : spellNote(e.src.p + s, key, mode), duration: e.duration, dots: e.dots, rest: e.rest, tieToNext: e.tieToNext, src: e.src,
  }))));
  const melody = flatten(spell(c.bars, shift, clef));
  markings(c, grade, melody);
  let lh = null;
  if (piano) {
    const lhShift = shiftsFor(c.bass, key, mode, "bass", c.tonicPc, reach(grade)).sort((a, b) => Math.abs(a - shift) - Math.abs(b - shift))[0];
    if (lhShift === undefined) return null;
    lh = flatten(spell(c.lhBars, lhShift, "bass"));
  }
  return {
    excerpt: c.ex, key, mode, clef, timeSignature: c.ex.metre, melody, lh,
    transposed: pcOf(shift) !== 0,
  };
}

const api = { candidates, build, reach, BARS };

export default api;
