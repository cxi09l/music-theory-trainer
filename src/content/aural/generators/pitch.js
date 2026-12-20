/* content/aural/generators/pitch.js - question generators for the
 * aural-pitch strand: spotting a changed note, echo and memory singing,
 * part singing and sight-singing.
 *
 * A generator takes the seeded rng and returns a fresh Question (see
 * core/validate.js); content/aural/curriculum.js wires it to its topics.
 */
import auralData from "../data.js";
import auralHelpers from "../helpers.js";

const { auralAudio: audio, later, auralGen, sequenceStaff, midiStaff, spellMelody,
  sightSingNotation, keyModeLabel, auralChoices: choices, makeSequenceTargets, melodyUsesFlats,
  echoRespondMs, playParts, leadFor } = auralHelpers;
const { SING_TOLERANCE_ADVANCED, MELODY_SPECS, MULTI_PART_SPEC, MULTI_BEAT } = auralData;

// Test 1C: Spot where the pitch change is (beginning or end).
// Play a phrase, then its one-note variant, each with its own rhythm.
function playChangePair(orig, mod, beatSec) {
  const totalMs = orig.durations.reduce(function (s, d) { return s + d; }, 0) * beatSec * 1000;
  return function () {
    const a = audio();
    a.sequenceRhythm(orig.notes, orig.durations, beatSec);
    later(function () { a.sequenceRhythm(mod.notes, mod.durations, beatSec); }, totalMs + 700);
  };
}

// Spot-where-the-change-is (exam-board 1C/3C): a generated phrase is played, then
// repeated with one note altered near the beginning or the end.
// Two bars counted in before a phrase of `m`, after its key chord and tonic.
const changeLead = (m) => leadFor(m, m.tonicMidi, 2 * m.beatsPerBar, 0.5);

function spotChangeQuestion(rng, specKey) {
  const m = auralGen().generateMelody(rng, MELODY_SPECS[specKey]);
  const c = auralGen().generateChange(rng, m, { allowRhythm: false });
  const dirWord = c.direction === "up" ? "higher" : "lower";
  return {
    lead: changeLead(m),
    prompt: `Listen to this phrase played <strong>twice</strong>. One note is <strong>different</strong> the second time. Where is the change?`,
    audio: playChangePair(c.original, c.modified, 0.5),
    choices: choices(rng, "At the " + c.position, ["At the beginning", "At the end"], 2),
    answer: "At the " + c.position,
    explanation: `The change was <b>near the ${c.position}</b>. Compare the ${c.position === "beginning" ? "opening" : "closing"} notes of each playing — the second time one note was a step ${dirWord}.`,
  };
}
function g1SpotChangeQuestion(rng) { return spotChangeQuestion(rng, "g1Change"); }

// Test 1B: Echo a short melody (Grade 1 - 3 notes, C major, C4-E4).
// Phrase plays once, then the mic opens automatically for an immediate response.
//
// Multi-phrase echo generator: presents PHRASE_COUNT distinct phrases in
// sequence, matching the real exam-board exam format where the examiner plays
// three different phrases and the candidate sings each one back immediately.
// ui/quiz/multi-echo.js renders these one at a time (mic task type "multiEcho").
const ECHO_PHRASE_COUNT = 3;
function multiEchoMelodyQuestion(rng, specKey, copy) {
  const beatSec = 0.55;
  const phrases = [];
  const phraseCount = copy.phraseCount || ECHO_PHRASE_COUNT;
  // The examiner plays the key chord and the tonic before the first phrase,
  // which starts on that tonic, and every phrase is in that key.
  const first = auralGen().generateMelody(rng, Object.assign({}, MELODY_SPECS[specKey], { startsOn: "tonic" }));
  const spec = Object.assign({}, MELODY_SPECS[specKey], { mode: first.mode, keys: [first.key], minorKeys: [first.key] });
  for (let i = 0; i < phraseCount; i++) {
    const m = i === 0 ? first : auralGen().generateMelody(rng, spec);
    const useFlats = melodyUsesFlats(m);
    const spelled = spellMelody(m);
    // Capture m by value in the IIFE so each audioFn closes over its own notes.
    phrases.push((function (notes, durations, uf) {
      return {
        targets: makeSequenceTargets(notes, uf, spelled),
        durations: durations,
        durationBeats: durations.reduce(function (sum, duration) { return sum + duration; }, 0),
        audioFn: function () { audio().sequenceRhythm(notes, durations, beatSec); },
        autoPlayAndRespondMs: echoRespondMs(durations, beatSec),
        useFlats: uf,
        revealStaffHtml: sequenceStaff(spelled),
      };
    })(m.notes, m.durations, useFlats));
  }
  return {
    prompt: copy.prompt,
    lead: leadFor(first, first.notes[0], 2 * first.beatsPerBar, beatSec),
    // No top-level audio: each phrase plays within its own mic panel.
    micTask: {
      type: "multiEcho",
      phrases: phrases,
    },
    choices: copy.choices || ["I sang all three phrases", "I couldn't match some"],
    answer: (copy.choices || ["I sang all three phrases"])[0],
    explanation: copy.explanation,
  };
}

function g1EchoMelodyQuestion(rng) {
  return multiEchoMelodyQuestion(rng, "g1Echo", {
    prompt: `Listen to each short phrase, then <strong>sing it back immediately</strong>. Three phrases in turn — the notes stay hidden until you're done.`,
    explanation: `Grade 1 echo singing: the examiner plays three different short phrases and you sing each one back immediately after hearing it. Focus on the contour — whether each note goes up, stays the same, or goes down.`,
  });
}

// Tests 2C and 3C: identify a pitch or rhythm change.
function changeTypeQuestion(rng, specKey) {
  const m = auralGen().generateMelody(rng, MELODY_SPECS[specKey]);
  const c = auralGen().generateChange(rng, m, { allowRhythm: true });
  const isPitch = c.kind === "pitch";
  const ans = isPitch ? "A pitch (note) change" : "A rhythm change";
  return {
    lead: changeLead(m),
    prompt: `Listen to this phrase played <strong>twice</strong>. One thing is <strong>different</strong> the second time — is it the <em>pitch</em> (which note) or the <em>rhythm</em> (how long)?`,
    audio: playChangePair(c.original, c.modified, 0.5),
    choices: choices(rng, ans, ["A pitch (note) change", "A rhythm change"], 2),
    answer: ans,
    explanation: isPitch
      ? `The change was in the <b>pitch</b> — near the ${c.position}, one note moved a step ${c.direction === "up" ? "higher" : "lower"} the second time. Listen for whether any note sounds higher or lower, not shorter or longer.`
      : `The change was in the <b>rhythm</b> — near the ${c.position}, one note became ${c.longer ? "longer" : "shorter"} the second time. Listen for whether a note is held longer or cut shorter, not whether it's higher or lower.`,
  };
}
function g2ChangeTypeQuestion(rng) { return changeTypeQuestion(rng, "g1Change"); }
function g3ChangeTypeQuestion(rng) { return changeTypeQuestion(rng, "g3Change"); }

// Grade 2 echo melody: major only (tonic-to-dominant); minor enters at 3B.
function g2EchoMelodyQuestion(rng) {
  return multiEchoMelodyQuestion(rng, "g2Echo", {
    prompt: `Listen to each major-key phrase, then <strong>sing it back immediately</strong>. Three phrases in turn — notes hidden until you're done.`,
    explanation: `Grade 2 echo singing: three short major-key phrases, each spanning up to a 5th from tonic to dominant. Fix the tonic in your ear first, then follow the shape up and down from it.`,
  });
}

// Grade 3 echo melody: major or minor, range within an octave.
function g3EchoMelodyQuestion(rng) {
  return multiEchoMelodyQuestion(rng, "g3Echo", {
    prompt: `Listen to each phrase (it may be major or minor), then <strong>sing it back immediately</strong>. Three phrases in turn — notes hidden until you're done.`,
    explanation: `Grade 3 echo singing: three phrases within a single octave, major or minor. Mostly stepwise motion with the occasional leap of a 3rd — hum the shape internally before you sing.`,
  });
}

// Test 4A/5A: sing or play back a melody from memory. The melody is played
// twice, then the candidate reproduces it with no printed score. Octave range, major or minor
// up to 3 sharps/flats, sung register kept within roughly A3-E5.
const MODE_LABEL = { major: "major", minor: "minor" };
function memorySingQuestion(rng, gradeLabel) {
  const m = auralGen().generateMelody(rng, MELODY_SPECS.memory);
  const beatSec = 0.5;
  const onePlayMs = m.durations.reduce(function (s, d) { return s + d; }, 0) * beatSec * 1000;
  const gapMs = 900;
  // The mic opens after BOTH playings finish.
  const autoPlayAndRespondMs = Math.round(onePlayMs + gapMs + onePlayMs + 350);
  const useFlats = melodyUsesFlats(m);
  const spelled = spellMelody(m);
  return {
    lead: leadFor(m, m.notes[0], 2 * m.beatsPerBar, beatSec),
    prompt: `Listen to this ${MODE_LABEL[m.mode]}-key melody, played <strong>twice</strong>. Then <strong>sing or play it back from memory</strong> - there is no score to read.`,
    audio: function () {
      const a = audio();
      a.sequenceRhythm(m.notes, m.durations, beatSec);
      later(function () { a.sequenceRhythm(m.notes, m.durations, beatSec); }, onePlayMs + gapMs);
    },
    micTask: {
      type: "sequence",
      useFlats: useFlats,
      targets: makeSequenceTargets(m.notes, useFlats, spelled),
      durations: m.durations,
      autoPlayAndRespondMs: autoPlayAndRespondMs,
      revealStaffHtml: sequenceStaff(spelled),
      key: keyModeLabel(m),
    },
    choices: ["I sang or played it back", "I couldn't manage it"],
    answer: "I sang or played it back",
    explanation: `${gradeLabel} melody from memory: a melody spanning up to an octave, major or minor (up to 3 sharps or flats), played twice. Hold the overall shape and the tonic in your head during the gap, then reproduce it - the two hearings are your only reference.`,
  };
}
function g4MemorySingQuestion(rng) { return memorySingQuestion(rng, "Grade 4"); }
function g5MemorySingQuestion(rng) { return memorySingQuestion(rng, "Grade 5"); }

// Test 4B: Sight-sing a 5-note phrase from a printed score.
// Only tonic is played (for pitch reference). Student reads and sings in sequence.
function g4SightSingQuestion(rng) {
  const m = auralGen().generateMelody(rng, MELODY_SPECS.g4SightSing);
  const useFlats = melodyUsesFlats(m);
  const spelled = spellMelody(m);
  return {
    prompt: `Listen to the tonic of <b>${m.key} major</b>, then <strong>sing each note</strong> shown in order. Start when you're ready.${sequenceStaff(spelled)}`,
    lead: leadFor(m, null),
    audio: function () { audio().note(m.tonicMidi, 1.2); },
    micTask: {
      type: "sequence",
      useFlats: useFlats,
      targets: makeSequenceTargets(m.notes, useFlats, spelled),
    },
    choices: ["I sang the phrase", "I couldn't manage it"],
    answer: "I sang the phrase",
    explanation: `Grade 4 sight-singing: 5 notes in C, F, or G major, starting and ending on the tonic and staying within a 3rd of it. Steps and small skips only — work out each note's position relative to the tonic you heard.`,
  };
}

// Grade 5 sight-singing: 6-note phrase, wider range (5th above, 4th below),
// begins/ends on the tonic; the only leap it may contain is the rising
// dominant-to-tonic 4th.
function g5SightSingQuestion(rng) {
  const m = auralGen().generateMelody(rng, MELODY_SPECS.g5SightSing);
  const useFlats = melodyUsesFlats(m);
  const spelled = spellMelody(m);
  return {
    prompt: `Listen to the tonic of <b>${m.key} major</b>, then <strong>sing each note</strong> shown in order. Take a moment to look before starting.${sequenceStaff(spelled)}`,
    lead: leadFor(m, null),
    audio: function () { audio().note(m.tonicMidi, 1.2); },
    micTask: {
      type: "sequence",
      useFlats: useFlats,
      targets: makeSequenceTargets(m.notes, useFlats, spelled),
    },
    choices: ["I sang the phrase", "I couldn't manage it"],
    answer: "I sang the phrase",
    explanation: `Grade 5 sight-singing: 6 notes in C, F, G, D, or B♭ major, starting and ending on the tonic, range up to a 5th above and a 4th below it. The only leap allowed is the rising 4th from the dominant below up to the tonic — everything else moves by step.`,
  };
}

// Shared two-part echo generator: `voice` selects which line the student sings
// back; the other plays as harmonic context. The two lines are generated as
// real first-species counterpoint (consonant, independent contour, no parallel
// perfect 5ths/octaves) rather than locked parallel thirds.
function twoPartEchoQuestion(rng, voice, gradeLabel) {
  const m = auralGen().generateMelody(rng, MULTI_PART_SPEC);
  const bottom = auralGen().generateCompanion(rng, m, { direction: "below", maxRange: 12 });
  const target = voice === "top" ? m.notes : bottom;
  const which = voice === "top" ? "upper" : "lower";
  const useFlats = melodyUsesFlats(m);
  return {
    lead: leadFor(m, target[0], 2 * m.beatsPerBar, MULTI_BEAT),
    prompt: `Listen to this two-part phrase, then sing or play back <strong>just the ${which} line</strong>. Your line stays hidden until afterwards - isolate it by ear.`,
    audio: playParts([m.notes, bottom], m.durations),
    micTask: {
      type: "sequence",
      useFlats: useFlats,
      targets: makeSequenceTargets(target, useFlats),
      durations: m.durations,
      autoPlayAndRespondMs: echoRespondMs(m.durations, MULTI_BEAT),
      toleranceSemitones: gradeLabel === "Grade 7" ? SING_TOLERANCE_ADVANCED : undefined,
      revealStaffHtml: midiStaff(target, useFlats),
      key: keyModeLabel(m),
    },
    choices: ["I sang or played the " + which + " line", "I couldn't match it"],
    answer: "I sang or played the " + which + " line",
    explanation: `${gradeLabel} two-part memory test: two lines play together and you sing or play back only the <b>${which}</b> one, ignoring the other. Listen once through for the whole texture, then lock onto your line before it starts.`,
  };
}

function threePartEchoQuestion(rng) {
  const m = auralGen().generateMelody(rng, MULTI_PART_SPEC);
  const mid = auralGen().generateCompanion(rng, m, { direction: "below" });
  const bottom = auralGen().generateCompanion(rng, { notes: mid, key: m.key, mode: m.mode }, { direction: "below", maxRange: 12 });
  const useFlats = melodyUsesFlats(m);
  return {
    lead: leadFor(m, bottom[0], 2 * m.beatsPerBar, MULTI_BEAT),
    prompt: `Listen to this three-part phrase, then sing or play back <strong>just the lowest line</strong>. It stays hidden until afterwards - track it by ear.`,
    audio: playParts([m.notes, mid, bottom], m.durations),
    micTask: {
      type: "sequence",
      useFlats: useFlats,
      targets: makeSequenceTargets(bottom, useFlats),
      durations: m.durations,
      autoPlayAndRespondMs: echoRespondMs(m.durations, MULTI_BEAT),
      toleranceSemitones: SING_TOLERANCE_ADVANCED,
      revealStaffHtml: midiStaff(bottom, useFlats),
      key: keyModeLabel(m),
    },
    choices: ["I sang or played the lowest line", "I couldn't match it"],
    answer: "I sang or played the lowest line",
    explanation: `Grade 8 three-part memory test: three lines play together and you sing or play back only the <b>lowest</b> one. This is the hardest line to isolate — the ear naturally follows the top, so deliberately listen "underneath" the texture.`,
  };
}

function g6EchoTwoPartQuestion(rng) { return twoPartEchoQuestion(rng, "top", "Grade 6"); }

const SOLO_TAKE_NOTE = "The other part stops when you start singing, so the mic hears only you; in the exam it plays along.";

function g6SightSingQuestion(rng) {
  const m = auralGen().generateMelody(rng, MELODY_SPECS.g6SightSing);
  const companion = auralGen().generateCompanion(rng, m, { direction: "below" });
  const beatSec = 0.6;
  const tonicDurSec = 1.2;
  const accompDelayMs = tonicDurSec * 1000 + 100;
  const notation = sightSingNotation(m);
  const useFlats = melodyUsesFlats(m);
  const keyLabel = keyModeLabel(m);
  return {
    lead: leadFor(m, m.notes[0]),
    prompt: `Choose treble or bass clef. Listen to the tonic of <b>${keyLabel}</b> and the accompaniment, then <strong>sing each note</strong> shown. ${SOLO_TAKE_NOTE}`,
    audio: function () {
      const a = audio();
      a.note(m.tonicMidi, tonicDurSec);
      later(function () { a.sequenceRhythm(companion, m.durations, beatSec); }, accompDelayMs);
    },
    micTask: {
      type: "sequence",
      useFlats: useFlats,
      targets: makeSequenceTargets(m.notes, useFlats, notation.notes),
      notation: notation,
    },
    choices: ["I sang the phrase", "I couldn't manage it"],
    answer: "I sang the phrase",
    explanation: `Grade 6 sight-singing: a phrase within an octave in a major or minor key with up to 3 sharps or flats. Unlike Grade 5, it does not have to begin or end on the tonic and is not limited to the dominant-to-tonic leap. The accompaniment supplies harmonic context while you hold the printed line.`,
  };
}
function g7EchoTwoPartQuestion(rng) { return twoPartEchoQuestion(rng, "bottom", "Grade 7"); }

// Grade 7 sight-singing: the learner sings the generated upper line while the
// first-species companion below plays as the second part.
function g7SightSingQuestion(rng) {
  const m = auralGen().generateMelody(rng, MELODY_SPECS.g7SightSing);
  const lower = auralGen().generateCompanion(rng, m, { direction: "below" });
  const beatSec = 0.6;
  const tonicDurSec = 1.2;
  const accompDelayMs = tonicDurSec * 1000 + 100;
  const notation = sightSingNotation(m);
  const useFlats = melodyUsesFlats(m);
  const keyLabel = keyModeLabel(m);
  return {
    lead: leadFor(m, m.notes[0]),
    prompt: `Choose treble or bass clef. Listen to the tonic of <b>${keyLabel}</b> and the lower part, then <strong>sing the upper part</strong> shown. ${SOLO_TAKE_NOTE}`,
    audio: function () {
      const a = audio();
      a.note(m.tonicMidi, tonicDurSec);
      later(function () { a.sequenceRhythm(lower, m.durations, beatSec); }, accompDelayMs);
    },
    micTask: {
      type: "sequence",
      useFlats: useFlats,
      targets: makeSequenceTargets(m.notes, useFlats, notation.notes),
      notation: notation,
      toleranceSemitones: SING_TOLERANCE_ADVANCED,
    },
    choices: ["I sang the phrase", "I couldn't manage it"],
    answer: "I sang the phrase",
    explanation: `Grade 7 sight-singing: you sing the upper part of a two-part phrase in a major or minor key with up to 4 sharps or flats while the lower part plays underneath. Hold your line steady even as the other part moves against it.`,
  };
}
function g8EchoThreePartQuestion(rng) { return threePartEchoQuestion(rng); }

// Grade 8 sight-singing: the learner sings the lower part while the upper
// plays above. The sung (lower) line is the well-formed sight-singing melody
// so it is stepwise and singable; the played upper line is a consonant
// companion generated above it.
function g8SightSingQuestion(rng) {
  const lower = auralGen().generateMelody(rng, MELODY_SPECS.g8SightSing);
  const upper = auralGen().generateCompanion(rng, lower, { direction: "above" });
  const beatSec = 0.6;
  const tonicDurSec = 1.2;
  const accompDelayMs = tonicDurSec * 1000 + 100;
  const notation = sightSingNotation(lower);
  const useFlats = melodyUsesFlats(lower);
  const keyLabel = keyModeLabel(lower);
  return {
    lead: leadFor(lower, lower.notes[0]),
    prompt: `Choose treble or bass clef. Listen to the tonic of <b>${keyLabel}</b> and the upper part, then <strong>sing the lower part</strong> shown. ${SOLO_TAKE_NOTE}`,
    audio: function () {
      const a = audio();
      a.note(lower.tonicMidi, tonicDurSec);
      later(function () { a.sequenceRhythm(upper, lower.durations, beatSec); }, accompDelayMs);
    },
    micTask: {
      type: "sequence",
      useFlats: useFlats,
      targets: makeSequenceTargets(lower.notes, useFlats, notation.notes),
      notation: notation,
      toleranceSemitones: SING_TOLERANCE_ADVANCED,
    },
    choices: ["I sang the phrase", "I couldn't manage it"],
    answer: "I sang the phrase",
    explanation: `Grade 8 sight-singing: you sing the lower part of a two-part phrase in a major or minor key with up to 4 sharps or flats while the upper part plays above. Trust your own line rather than following the part above it.`,
  };
}

// Initial Test C: sing back two one-bar tonic-mediant echoes.
function g0EchoSingQuestion(rng) {
  return multiEchoMelodyQuestion(rng, "initEcho", {
    phraseCount: 2,
    prompt: `Listen to each short phrase, then <strong>sing it back immediately</strong>. Two one-bar phrases in turn; the notes stay hidden until you're done.`,
    choices: ["I sang both phrases", "I couldn't match one or both"],
    explanation: `Initial Grade echo singing: the examiner plays two short one-bar phrases (moving between the first and third notes of C major) and you sing each one straight back. Match the shape: up, down, or the same.`,
  });
}

// In the exam these phrases are composed to a specification for the test,
// so a generated phrase is the faithful stimulus: the phrase itself is what
// the learner echoes, sings or compares.
const COMPOSED = { stimulus: { class: "atomic", stage: "generalise", source: "generated" } };
const composed = (generator) => (rng) => {
  const q = generator(rng);
  q.meta = Object.assign({}, q.meta, COMPOSED);
  return q;
};

const generators = { g1SpotChangeQuestion, g1EchoMelodyQuestion, g2ChangeTypeQuestion,
  g3ChangeTypeQuestion, g2EchoMelodyQuestion, g3EchoMelodyQuestion, g4MemorySingQuestion,
  g5MemorySingQuestion, g4SightSingQuestion, g5SightSingQuestion, g6EchoTwoPartQuestion,
  g6SightSingQuestion, g7EchoTwoPartQuestion, g7SightSingQuestion, g8EchoThreePartQuestion,
  g8SightSingQuestion, g0EchoSingQuestion };
const api = Object.fromEntries(Object.entries(generators).map(([name, g]) => [name, composed(g)]));

export default api;
