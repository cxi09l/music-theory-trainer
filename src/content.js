/* content.js - the curriculum.
 *
 * Every grade/topic the app teaches. Each topic carries:
 *   why       - the logical, acoustic or perceptual reason the topic exists or
 *               works as it does; never the exam requirement
 *   history   - optional historical or etymological reason, shown labelled
 *   exam      - optional note of what the exam asks, kept out of `why`
 *   what      - the concise lesson (HTML string)
 *   questions - a generator (rng) => Question, producing a fresh question each
 *               call so practice never runs dry. The rng is a seeded generator
 *               (see core/rng.js): pass a fixed seed and a generator is exactly
 *               reproducible, which is what the tests assert on.
 *   tags      - optional topic tags (e.g. "comingNext" for scaffolded items)
 *
 * A Question is { prompt, choices, answer, explanation?, audio?, a11yText?,
 * meta? } - see core/validate.js. `meta` describes the question's structure so
 * core/diagnose.js can explain the *likely confusion* behind a wrong answer.
 *
 * Grades 1-6 carry full question generators; Grades 7-8 carry the drillable
 * identification items plus clearly-flagged "coming next" composition topics.
 *
 * This is the file to grow. The engine (session, srs, ui) is content-agnostic.
 *
 * Public surface: global `MTT.content`.
 */
(function (global) {
  "use strict";

  const M = global.MTT.music;
  const N = global.MTT.notation;
  const O = global.MTT.objectives;
  const audio = () => global.MTT.audio;

  function Q(id, title, strand, taskKind, difficulty, generator) {
    return O.wrap(O.define(id, title, strand, taskKind, difficulty), generator);
  }

  function QM(generators, select) {
    return O.mix(generators, select);
  }

  // --- Authoring helpers (all rng-threaded) ------------------------------

  function pick(rng, arr) { return rng.pick(arr); }

  // n answer choices including the correct one plus distinct distractors.
  // Pass excludeEnharmonic: true for questions whose answer is a specific
  // note/pitch, so no two choices sound the same: F# is never a "wrong" choice
  // beside Gb, and C# and Db never both appear, which would mark both wrong.
  function choices(rng, correct, distractors, n = 4, { excludeEnharmonic = false } = {}) {
    const key = excludeEnharmonic ? (name) => M.spelledToMidi(M.parseSpelled(name)) % 12 : undefined;
    return tieredChoices(rng, correct, [distractors], { n, key });
  }

  // Up to n - 1 distractors taken tier by tier, so the first tiers (the closest
  // relatives of the answer) are used up before the later ones are touched.
  // Choices with the same `key` count as the same choice.
  function tieredChoices(rng, correct, tiers, { n = 4, key = (d) => d } = {}) {
    const out = [];
    const taken = new Set([key(correct)]);
    for (const tier of tiers) {
      for (const d of rng.shuffle([...new Set(tier)])) {
        if (out.length >= n - 1) break;
        if (taken.has(key(d))) continue;
        taken.add(key(d));
        out.push(d);
      }
    }
    return rng.shuffle([correct, ...out]);
  }

  // Choices that offer the wrong answers a known misconception produces before
  // any others. `tagged` is [[choice, misconceptionId]]; the tags of those
  // that make it onto the list go in `distractors` for core/diagnose.js.
  function taggedChoices(rng, correct, tagged, rest, { n = 4, key = (d) => d } = {}) {
    const list = tieredChoices(rng, correct, [tagged.map(([c]) => c), rest], { n, key });
    return { choices: list, distractors: tagsOn(list, correct, tagged) };
  }

  // The tags in `tagged` whose wrong choice made it onto `list`.
  function tagsOn(list, correct, tagged) {
    const distractors = {};
    tagged.forEach(([c, id]) => { if (c !== correct && list.includes(c) && !(c in distractors)) distractors[c] = id; });
    return distractors;
  }

  // The entry of `pool` that sounds the same as `note`, if any.
  function poolPitch(pool, note) {
    return pool.find((x) => M.sameSound(M.parseSpelled(x), note));
  }

  function staffBlock(spec) {
    return `<div class="staff-wrap">${N.staffHTML(spec)}</div>`;
  }

  function kbBlock(midiSet) {
    return `<div class="kb-wrap">${N.keyboardHTML(midiSet)}</div>`;
  }

  // Plain-text alternative for a staff-bearing prompt.
  function a11y(text, spec) {
    return text + " " + (spec.label || N.describe(spec));
  }

  function keyName(key) { return M.spelledName(M.parseSpelled(key)); }

  const aOrAn = M.aOrAn;

  const cap = (s) => s[0].toUpperCase() + s.slice(1);

  // "none", "1 sharp", "3 flats"...
  function sigCount(sig) {
    const n = Math.abs(sig.count);
    return n === 0 ? "none" : `${n} ${sig.type}${n > 1 ? "s" : ""}`;
  }

  // "F♯ C♯ G♯"
  function sigOrder(sig) { return sig.accidentals.map((l) => l + (sig.type === "sharp" ? "♯" : "♭")).join(" "); }

  function noteList(notes) { return notes.map((n) => M.spelledName(n)).join("-"); }

  // `bass` plus a note at each [number, quality] interval above it.
  function stack(bass, intervals) {
    return [bass, ...intervals.map(([num, qual]) => M.transpose(bass, num, qual))];
  }

  // Move a chord by whole octaves so its lowest note is `floor` or up to a 7th above.
  function placeFrom(notes, floor) {
    const k = Math.ceil((M.diatonic(floor) - M.diatonic(notes[0])) / 7);
    return notes.map((n) => M.spelled(n.letter, n.accidental, n.octave + k));
  }
  const TREBLE_CHORD_FLOOR = M.spelled("B", 0, 3);

  // A chord and the chord it moves to, as one sound for audio().events().
  const resolving = (chord, next) => [{ at: 0, beats: 2.4, notes: chord }, { at: 2.6, beats: 2.4, notes: next }];

  // --- Build-task (constructed-answer) authoring -------------------------
  //
  // A build task swaps the multiple-choice buttons for an interactive staff
  // (src/staff-editor.js): the learner nudges noteheads to construct the answer.
  // `choices`/`answer` are sentinels so core/validate.js keeps passing (the same
  // trick mic tasks use); the real grading is q.buildTask.target + spelling.

  // Comfortable editable compass per clef (a little past the staff each way).
  const EDITOR_RANGE = {
    treble: { minMidi: M.noteToMidi("A3"), maxMidi: M.noteToMidi("C6") },
    bass: { minMidi: M.noteToMidi("C2"), maxMidi: M.noteToMidi("E4") },
  };

  // Move a spelled note `steps` diatonic steps (accidental reset), for seeding a
  // start position a little away from the target so there is something to do.
  function diatonicShift(n, steps) { return M.fromDiatonic(M.diatonic(n) + steps); }

  // A start note `steps` away from `target`, flipped to stay inside `range`.
  function seedNote(target, steps, range) {
    let s = diatonicShift(target, steps);
    if (range && (M.spelledToMidi(s) < range.minMidi || M.spelledToMidi(s) > range.maxMidi)) {
      s = diatonicShift(target, -steps);
    }
    return s;
  }

  function buildQ(spec) {
    const clef = spec.clef || "treble";
    const range = EDITOR_RANGE[clef] || EDITOR_RANGE.treble;
    return {
      prompt: spec.prompt,
      a11yText: spec.a11yText,
      choices: ["Correct", "Not yet"],
      answer: "Correct",
      explanation: spec.explanation,
      audio: spec.audio,
      meta: spec.meta,
      buildTask: {
        clef,
        columns: spec.columns,
        editableCols: spec.editableCols,
        range,
        spelling: spec.spelling || "exact",
        ignoreOctave: !!spec.ignoreOctave,
        ordered: !!spec.ordered,
        allowAccidentals: spec.allowAccidentals !== false,
        liveValidate: spec.liveValidate !== false,
        target: spec.target,
        answerText: spec.target.map((n) => M.spelledName(n) + n.octave).join(" "),
        label: spec.a11yText || spec.prompt,
      },
    };
  }

  // "Build the note X on the <clef> staff." Exact letter, any octave.
  function buildNoteQuestion(rng, clef) {
    const c = clef || pick(rng, ["treble", "bass"]);
    const [letter, octave] = pick(rng, READ_RANGES[c]);
    const target = [M.spelled(letter, 0, octave)];
    const start = [seedNote(target[0], pick(rng, [-3, -2, 2, 3]), EDITOR_RANGE[c])];
    return buildQ({
      clef: c,
      prompt: `Build the note <b>${letter}</b> on the <b>${c} clef</b>. Move the notehead with the arrow keys (or the buttons below it).`,
      a11yText: `Build the note ${letter} on the ${c} clef using the arrow keys to move the notehead up or down.`,
      columns: [start],
      editableCols: [0],
      target,
      spelling: "exact",
      ignoreOctave: true,
      explanation: `<b>${letter}</b> sits here on the ${c} clef.` + staffBlock({ clef: c, notes: target, accidentals: "none" }),
      audio: () => audio().note(target[0]),
    });
  }

  // "Build the tonic triad of <key> major" - three notes, any octave/voicing,
  // spelt correctly (a set: root, 3rd, 5th).
  // Every key in either list is equally likely.
  function pickKeyAndMode(rng, majors, minors = []) {
    const minor = minors.length > 0 && rng.bool(minors.length / (majors.length + minors.length));
    return { key: pick(rng, minor ? minors : majors), mode: minor ? "minor" : "major" };
  }

  function buildTonicTriadQuestion(rng, keys, minorKeys = []) {
    const { key, mode } = pickKeyAndMode(rng, keys, minorKeys);
    const target = M.triad(key, mode, 1);
    const start = M.chordTriad(M.spelled("C", 0, 4), "major");
    return buildQ({
      prompt: `Build the <b>tonic triad</b> of <b>${key} ${mode}</b> - the key note with a 3rd and a 5th stacked above it.`,
      a11yText: `Build the tonic triad of ${key} ${mode}. Three noteheads are stacked in one column; move each with the arrows to make the root, third and fifth.`,
      columns: [start],
      editableCols: [0],
      target,
      spelling: "exact",
      ignoreOctave: true,
      explanation: `The tonic triad of ${key} ${mode} is <b>${target.map((n) => M.spelledName(n)).join(" - ")}</b>.` + staffBlock({ clef: "treble", notes: [target] }),
      audio: () => audio().chord(target),
    });
  }

  const BUILD_INTERVALS = [
    [2, "major"], [3, "minor"], [3, "major"], [4, "perfect"], [5, "perfect"], [6, "major"],
  ];
  // "Write the note a <quality> <number> above <root>" - root fixed, top editable,
  // spelt exactly (so E, not Fb, for a major 3rd above C).
  function buildIntervalAboveQuestion(rng, roots) {
    const root = M.parseSpelled(pick(rng, roots), 4);
    const [num, qual] = pick(rng, BUILD_INTERVALS);
    return buildIntervalQ(rng, root, M.transpose(root, num, qual));
  }
  function buildIntervalQ(rng, low, high, context) {
    const iv = M.interval(low, high);
    const a = aOrAn(iv.name);
    const start = seedNote(high, pick(rng, [-2, -1, 1, 2]), EDITOR_RANGE.treble);
    const target = [low, high];
    return buildQ({
      prompt: `Write the note ${a} <b>${iv.name}</b> above <b>${M.spelledName(low)}</b>. The lower note is fixed; build the upper one.`,
      a11yText: `Write the note ${a} ${iv.name} above ${M.spelledName(low, { unicode: false })} using the arrow keys. The lower note is fixed.`,
      columns: [[low], [start]],
      editableCols: [1],
      target,
      spelling: "exact",
      ordered: true,
      meta: { type: "interval", number: iv.number, quality: iv.quality },
      explanation: `${cap(a)} ${iv.name} above ${M.spelledName(low)} is <b>${M.spelledName(high)}</b>${context ? `, as in ${context}` : ""}.` + staffBlock({ clef: "treble", notes: target }),
      audio: () => audio().sequence(target),
    });
  }

  // "Raise the 7th to make <root> harmonic minor" - the natural minor scale is
  // shown with only its 7th degree editable.
  function buildHarmonicSeventhQuestion(rng) {
    const root = pick(rng, GRADE3_MINOR_KEYS);
    const natural = M.scale(root, "naturalMinor");
    const target = M.scale(root, "harmonicMinor");
    return buildQ({
      prompt: `This is the <b>${root} natural minor</b> scale. Raise its <b>7th</b> a semitone to make <b>${root} harmonic minor</b> (Shift+↑ raises the note).`,
      a11yText: `The ${root} natural minor scale is shown. Raise the seventh degree a semitone to make ${root} harmonic minor.`,
      columns: natural.map((n) => [n]),
      editableCols: [6],
      target,
      spelling: "exact",
      ordered: true,
      explanation: `Harmonic minor raises the 7th to <b>${M.spelledName(target[6])}</b>, a leading note a semitone below the tonic.` + staffBlock({ clef: "treble", notes: target }),
      audio: () => audio().sequence(target),
    });
  }

  // "Build the dominant 7th (V7) of <key> major" - four notes, any voicing.
  function buildDominantSeventhQuestion(rng, keys) {
    const key = pick(rng, keys);
    const dom = M.triad(key, "major", 5);
    const seventh = M.transpose(dom[0], 7, "minor");
    const target = [dom[0], dom[1], dom[2], seventh];
    const start = [M.spelled("C", 0, 4), M.spelled("E", 0, 4), M.spelled("G", 0, 4), M.spelled("B", 0, 4)];
    return buildQ({
      prompt: `Build the <b>dominant seventh (V7)</b> of <b>${key} major</b> - the triad on the 5th degree with a minor 7th added on top.`,
      a11yText: `Build the dominant seventh chord of ${key} major. Four noteheads are stacked in one column; move each to make the dominant triad plus its seventh.`,
      columns: [start],
      editableCols: [0],
      target,
      spelling: "exact",
      ignoreOctave: true,
      explanation: `The dominant 7th of ${key} major is <b>${target.map((n) => M.spelledName(n)).join(" - ")}</b>.` + staffBlock({ clef: "treble", notes: [target] }),
      audio: () => audio().chord(target),
    });
  }

  function intervalContrast(iv) {
    const noun = M.ordinal(iv.number);
    if ([1, 4, 5, 8].indexOf(M.simpleNumber(iv.number)) !== -1) {
      if (iv.quality === "perfect") return `These intervals are called <b>'perfect'</b> because medieval theorists considered them the purest consonances - they arise from the simplest frequency ratios (2:1, 3:2, 4:3) and were stable enough to close a phrase. A semitone wider gives an <b>augmented ${noun}</b>; a semitone narrower, a <b>diminished ${noun}</b>.`;
      if (iv.quality === "augmented") return `<b>Augmented</b> means enlarged: this ${noun} has been stretched a semitone beyond its perfect form. Narrow it by a semitone and it becomes a <b>perfect ${noun}</b>.`;
      return `<b>Diminished</b> means made smaller: this ${noun} has been shrunk a semitone below its perfect form. Widen it by a semitone and it becomes a <b>perfect ${noun}</b>.`;
    }
    if (iv.quality === "major") {
      if (iv.number === 2) return `A major 2nd is a whole step (2 semitones) - the standard step size. It appears between the tonic and 2nd degree of every major <i>and</i> natural minor scale (e.g. C to D in C major or C minor). A semitone narrower gives a <b>minor 2nd</b>; wider, an <b>augmented 2nd</b>.`;
      const exNote = { 3: "E", 6: "A", 7: "B" }[iv.number];
      return `In a major scale, the 3rd, 6th, and 7th above the tonic are all major - that is where these quality names come from. A <b>major ${noun}</b> is the ${noun} as it appears above the tonic in a major scale${exNote ? ` (e.g. C to ${exNote} in C major)` : ""}. A semitone narrower gives a <b>minor ${noun}</b>; wider, an <b>augmented ${noun}</b>.`;
    }
    if (iv.quality === "minor") {
      if (iv.number === 2) return `A minor 2nd is a half step (1 semitone) - the smallest interval in Western music. Unlike the 3rd, 6th, and 7th, the minor 2nd does not appear between the tonic and 2nd degree of any major or minor scale; 'minor' simply marks it as the smaller of the two step sizes. A semitone wider gives a <b>major 2nd</b>; narrower, a <b>diminished 2nd</b>.`;
      const exNote = { 3: "E♭", 6: "A♭", 7: "B♭" }[iv.number];
      return `In a natural minor scale, the 3rd, 6th, and 7th above the tonic are all minor - that is where these quality names come from. A <b>minor ${noun}</b> is the ${noun} as it appears above the tonic in a minor scale${exNote ? ` (e.g. C to ${exNote} in C minor)` : ""}. A semitone wider gives a <b>major ${noun}</b>; narrower, a <b>diminished ${noun}</b>.`;
    }
    if (iv.quality === "augmented") return `<b>Augmented</b> means enlarged: this ${noun} has been stretched a semitone beyond its major form. Narrow it by a semitone and it becomes a <b>major ${noun}</b>.`;
    return `<b>Diminished</b> means made smaller: this ${noun} has been shrunk a semitone below its minor form. Widen it by a semitone and it becomes a <b>minor ${noun}</b>.`;
  }

  const INTERVAL_NAME_POOL = [
    "minor 2nd", "major 2nd", "minor 3rd", "major 3rd", "perfect 4th", "augmented 4th",
    "diminished 5th", "perfect 5th", "minor 6th", "major 6th", "minor 7th", "major 7th", "perfect octave",
  ];

  // === Grade 1-4 generators ==============================================

  // Letter-name choices led by what the note would be in each of `otherClefs`.
  function clefReadChoices(rng, clef, letter, octave, otherClefs) {
    const misread = otherClefs.map((as) => [global.MTT.diagnose.letterInClef(letter, octave, clef, as), "clef-anchor"]);
    const { choices: list, distractors } = taggedChoices(rng, letter, misread, M.LETTERS);
    return { choices: list, meta: { type: "clefRead", clef, letter, octave, otherClefs, distractors } };
  }

  const READ_RANGES = {
    treble: [["C", 4], ["E", 4], ["G", 4], ["B", 4], ["D", 5], ["F", 5], ["A", 5], ["F", 4], ["A", 4], ["C", 5], ["E", 5], ["G", 5]],
    bass: [["G", 2], ["B", 2], ["D", 3], ["F", 3], ["A", 3], ["C", 3], ["E", 3], ["G", 3], ["C", 4], ["A", 2], ["E", 2], ["F", 2]],
  };
  function readNotesQuestion(rng, clef) {
    const c = clef || pick(rng, ["treble", "bass"]);
    const [letter, octave] = pick(rng, READ_RANGES[c]);
    const n = M.spelled(letter, 0, octave);
    const spec = { clef: c, notes: [n], accidentals: "none" };
    const { choices: list, meta } = clefReadChoices(rng, c, letter, octave, [c === "treble" ? "bass" : "treble"]);
    return {
      prompt: `Name this note on the <b>${c} clef</b>:` + staffBlock(spec),
      a11yText: a11y(`Name this note on the ${c} clef.`, spec),
      choices: list,
      answer: letter,
      explanation: `This note is <b>${letter}</b> (${letter}${octave}) on the ${c} clef.`,
      audio: () => audio().note(n),
      meta,
    };
  }

  const VALUE_PAIRS = [
    ["semibreve", "minims", 2], ["minim", "crotchets", 2], ["crotchet", "quavers", 2], ["quaver", "semiquavers", 2],
    ["semibreve", "crotchets", 4], ["minim", "quavers", 4], ["crotchet", "semiquavers", 4], ["semibreve", "quavers", 8],
  ];
  // The shorter end of the tree (demisemiquaver) and the longer (breve), used by
  // the grades that introduce them.
  const VALUE_PAIRS_DEMI = [
    ["semiquaver", "demisemiquavers", 2], ["quaver", "demisemiquavers", 4],
    ["crotchet", "demisemiquavers", 8], ["minim", "demisemiquavers", 16], ["semibreve", "demisemiquavers", 32],
  ];
  const VALUE_PAIRS_BREVE = [
    ["breve", "semibreves", 2], ["breve", "minims", 4], ["breve", "crotchets", 8], ["breve", "quavers", 16],
    ["breve", "semiquavers", 32],
  ];
  // Asked both ways round: how many short notes fill a long one, and which long
  // note a run of short ones adds up to. Wrong names come from the same pairs,
  // so no grade meets a value it has not learned.
  function noteValueQuestion(rng, pairs) {
    const set = pairs || VALUE_PAIRS;
    const [big, small, n] = pick(rng, set);
    const smallSingular = small.replace(/s$/, "");
    const explanation = `A ${big} lasts <b>${n} ${small}</b>. ${N.glyph(big)} = ${n} × ${N.glyph(smallSingular)}`;
    if (rng.bool()) {
      const names = [...new Set(set.flatMap(([b, s]) => [b, s.replace(/s$/, "")]))];
      // With one long value in the set, asking for it would always have the
      // same answer, so ask for the short one instead.
      if (set.every(([b]) => b === big)) {
        return {
          prompt: `Which note fits exactly <b>${n}</b> times into a <b>${N.glyphBeside(big)}${big}</b>?`,
          a11yText: `Which note fits exactly ${n} times into a ${big}?`,
          choices: choices(rng, smallSingular, names.filter((v) => v !== big)),
          answer: smallSingular,
          explanation,
          meta: { type: "noteValue", ask: "short" },
        };
      }
      return {
        prompt: `Which single note lasts as long as <b>${n} ${N.glyphBeside(smallSingular)}${small}</b>?`,
        a11yText: `Which single note lasts as long as ${n} ${small}?`,
        choices: choices(rng, big, names.filter((v) => v !== smallSingular)),
        answer: big,
        explanation,
        meta: { type: "noteValue", ask: "long" },
      };
    }
    const counts = ["1", "2", "3", "4", "6", "8", "16", "32"];
    const { choices: list, distractors } = taggedChoices(rng, String(n),
      [String(n * 2), String(n / 2)].filter((c) => counts.includes(c)).map((c) => [c, "value-halving"]), counts);
    return {
      prompt: `How many <b>${N.glyphBeside(smallSingular)}${small}</b> fit in a <b>${N.glyphBeside(big)}${big}</b>?`,
      a11yText: `How many ${small} fit in a ${big}?`,
      choices: list,
      answer: String(n),
      explanation,
      meta: { type: "noteValue", ask: "count", n, big, small, distractors },
    };
  }

  const TS_PAIRS = [
    ["E", "F", "semitone"], ["B", "C", "semitone"], ["C", "D", "tone"], ["F", "G", "tone"],
    ["G", "A", "tone"], ["A", "B", "tone"], ["D", "E", "tone"], ["C", "C#", "semitone"], ["F", "F#", "semitone"],
    ["E", "F#", "tone"], ["B", "C#", "tone"], ["Bb", "C", "tone"], ["A", "Bb", "semitone"], ["F#", "G", "semitone"],
  ];
  function toneSemitoneQuestion(rng) {
    const [a, b, ans] = pick(rng, TS_PAIRS);
    const aBase = a[0], bBase = b[0];
    const noteA = M.parseSpelled(a, 4);
    // If b's letter wraps around below a (e.g. B→C), it lives in the next octave.
    const noteB = M.parseSpelled(b, M.LETTERS.indexOf(bBase) < M.LETTERS.indexOf(aBase) ? 5 : 4);
    const spec = { clef: "treble", notes: [noteA, noteB], accidentals: "all" };
    return {
      prompt: `Is the distance from <b>${a}</b> up to <b>${b}</b> a tone or a semitone?`,
      choices: choices(rng, ans, ["tone", "semitone"]),
      answer: ans,
      explanation: `${a} up to ${b} is a <b>${ans}</b> - ${ans === "semitone" ? "the smallest step, one key on the piano" : "two semitones"}.` + staffBlock(spec) + kbBlock([M.spelledToMidi(noteA), M.spelledToMidi(noteB)]),
      audio: () => audio().sequence([noteA, noteB]),
    };
  }

  // The reverse of naming a key's signature: read the drawn signature.
  function readKeySignatureQuestion(rng, key, mode, pool) {
    const sig = M.keySignature(key, mode);
    const spec = { clef: pick(rng, ["treble", "bass"]), keySignature: sig };
    const label = (k) => `${keyName(k)} ${mode}`;
    let why = sig.count === 0
      ? `No sharps or flats: <b>${label(key)}</b>.`
      : `${cap(sigCount(sig))} (${sigOrder(sig)}) is the signature of <b>${label(key)}</b>.`;
    if (mode === "major" && sig.count > 0) why += " With sharps, the key note is a semitone above the last sharp.";
    if (mode === "major" && sig.count < -1) why += " With flats, the key note is the second-to-last flat.";
    if (mode === "minor") why += ` A minor key shares its relative major's signature (${keyName(M.relativeMajorOf(key))} major), a minor 3rd above.`;
    const tagged = [];
    if (mode === "minor") tagged.push([M.relativeMajorOf(key), "relative-parallel"]);
    else if (sig.count !== 0) tagged.push([sig.accidentals[sig.accidentals.length - 1] + (sig.type === "sharp" ? "#" : "b"), "keysig-last-accidental"]);
    const { choices: list, distractors } = taggedChoices(rng, label(key),
      tagged.filter(([k]) => pool.includes(k)).map(([k, id]) => [label(k), id]), pool.map(label));
    return {
      prompt: `Which <b>${mode}</b> key has this key signature?` + staffBlock(spec),
      a11yText: a11y(`Which ${mode} key has this key signature?`, spec),
      choices: list,
      answer: label(key),
      explanation: why,
      meta: { type: "keyRead", key, mode, distractors },
    };
  }

  // "How many sharps or flats" choices, led by the parallel major's signature
  // for a minor key.
  function keysigChoices(rng, key, mode, pool) {
    const answer = sigCount(M.keySignature(key, mode));
    const tagged = [];
    if (mode === "minor" && key in M.MAJOR_SIGNATURES) tagged.push([sigCount(M.keySignature(key, "major")), "relative-parallel"]);
    const { choices: list, distractors } = taggedChoices(rng, answer, tagged.filter(([c]) => pool.includes(c)), pool);
    return { choices: list, answer, meta: { type: "keysig", key, mode, distractors } };
  }

  function keySigSubset(rng, keys, mode) {
    const key = pick(rng, keys);
    const m = mode || "major";
    if (rng.bool()) return readKeySignatureQuestion(rng, key, m, keys);
    const sig = M.keySignature(key, m);
    const n = Math.abs(sig.count);
    const correct = sigCount(sig);
    const order = sigOrder(sig);
    return {
      prompt: `How many sharps or flats are in the key signature of <b>${key} ${m}</b>?`,
      ...keysigChoices(rng, key, m, ["none", "1 sharp", "2 sharps", "3 sharps", "4 sharps", "1 flat", "2 flats", "3 flats", "4 flats"]),
      explanation: (n === 0 ? `${key} ${m} has no sharps or flats.` : `${key} ${m} has <b>${correct}</b>: ${order}.`) + staffBlock({ clef: "treble", keySignature: sig }),
    };
  }

  // Interval-number choices led by the steps-between count and the semitone count.
  function intervalNumberChoices(rng, number, semitones) {
    const pool = ["2nd", "3rd", "4th", "5th", "6th", "7th", "octave", "unison"];
    const answer = M.ordinal(number);
    const tagged = [];
    if (number > 1) tagged.push([M.ordinal(number - 1), "interval-exclusive-count"]);
    if (semitones >= 1 && semitones <= 8 && semitones !== number) tagged.push([M.ordinal(semitones), "interval-semitone-count"]);
    const { choices: list, distractors } = taggedChoices(rng, answer, tagged, pool);
    return { choices: list, answer, meta: { type: "intervalNumber", number, semitones, distractors } };
  }

  function intervalNumberQuestion(rng, roots) {
    const root = pick(rng, roots);
    const sc = M.scale(root, "major");
    const top = pick(rng, sc.slice(1));
    const iv = M.interval(sc[0], top);
    const correct = M.ordinal(iv.number);
    const spec = { clef: "treble", notes: [sc[0], top] };
    return {
      prompt: `What is the <b>interval number</b> from <b>${M.spelledName(sc[0])}</b> up to <b>${M.spelledName(top)}</b>? (count the letter names)` + staffBlock(spec),
      a11yText: a11y(`Interval number from ${M.spelledName(sc[0], { unicode: false })} up to ${M.spelledName(top, { unicode: false })}.`, spec),
      ...intervalNumberChoices(rng, iv.number, M.spelledToMidi(top) - M.spelledToMidi(sc[0])),
      explanation: `Counting ${M.spelledName(sc[0])} as 1, up to ${M.spelledName(top)} is ${iv.number} letter names - ${correct === "octave" || correct === "unison" ? "an " + correct : "a " + correct}. The number counts letter names; sharps and flats change the <i>quality</i>, not the number.`,
      audio: () => audio().sequence([sc[0], top]),
    };
  }

  // Minor keys use the harmonic form, whose degrees the specification numbers.
  function degreeNumberQuestion(rng, majors, minors = []) {
    const { key, mode } = pickKeyAndMode(rng, majors, minors);
    const sc = M.scale(key, mode === "minor" ? "harmonicMinor" : "major");
    const degree = rng.int(2, 7);
    const note = sc[degree - 1];
    const keyLabel = `${keyName(key)} ${mode}`;
    const spec = { clef: "treble", keySignature: M.keySignature(key, mode), notes: [note] };
    const correct = String(degree);
    return {
      prompt: `In <b>${keyLabel}</b>, which degree of the scale is <b>${M.spelledName(note)}</b>? (the tonic is 1)` + staffBlock(spec),
      a11yText: a11y(`In ${keyLabel}, which degree of the scale is ${M.spelledName(note, { unicode: false })}? The tonic is 1.`, spec),
      choices: choices(rng, correct, ["2", "3", "4", "5", "6", "7"]),
      answer: correct,
      explanation: `Counting ${keyName(key)} as 1 and stepping up the scale, ${M.spelledName(note)} is degree <b>${degree}</b>. The degree number and the interval number above the tonic are the same count.`,
      audio: () => audio().sequence([sc[0], note]),
    };
  }

  // Relative keys share a key signature; the parallel key (same tonic) is the
  // usual mix-up, so it is always offered.
  function relativeKeyQuestion(rng, majors) {
    const major = pick(rng, majors);
    const minor = M.relativeMinorOf(major);
    const askMinor = rng.bool();
    const from = askMinor ? `${keyName(major)} major` : `${keyName(minor)} minor`;
    const correct = askMinor ? `${keyName(minor)} minor` : `${keyName(major)} major`;
    const parallel = askMinor ? `${keyName(major)} minor` : `${keyName(minor)} major`;
    const others = majors.filter((k) => k !== major)
      .map((k) => askMinor ? `${keyName(M.relativeMinorOf(k))} minor` : `${keyName(k)} major`);
    return {
      prompt: `What is the <b>relative ${askMinor ? "minor" : "major"}</b> of <b>${from}</b>?`,
      choices: tieredChoices(rng, correct, [[parallel], others]),
      answer: correct,
      explanation: `${keyName(major)} major and ${keyName(minor)} minor share a key signature, so each is the other's relative. The relative minor's tonic is the 6th degree of the major scale, a minor 3rd below its tonic. ${parallel} has the same tonic as ${from}, which makes it the <i>parallel</i> key, not the relative.` + staffBlock({ clef: "treble", keySignature: M.keySignature(major, "major") }),
    };
  }

  const MINOR_FORMS = [["naturalMinor", "natural minor"], ["harmonicMinor", "harmonic minor"], ["melodicMinorAsc", "melodic (ascending) minor"]];
  const MELODIC_FORMS = {
    natural: "Neither raised (as in natural minor)",
    harmonic: "Only the 7th raised",
    raised: "6th and 7th both raised",
  };
  // The raised 6th and 7th appear only going up, so both directions are asked.
  function melodicMinorQuestion(rng) {
    const root = pick(rng, ["A", "D", "E", "G", "C", "B"]);
    const up = rng.bool();
    const notes = up ? M.scale(root, "melodicMinorAsc") : M.scale(root, "naturalMinor").slice().reverse();
    const dir = up ? "ascending" : "descending";
    const spec = { clef: "treble", notes };
    const correct = up ? MELODIC_FORMS.raised : MELODIC_FORMS.natural;
    const explanation = up
      ? `Ascending, melodic minor raises both the 6th and the 7th: the raised 7th gives a leading note that pulls <i>upward</i> into the tonic, and raising the 6th as well avoids the awkward augmented 2nd of harmonic minor. Coming down, both revert to <b>${root} natural minor</b>.`
      : `Descending, melodic minor drops the raised 6th and 7th used going up - that raised leading note only serves to pull <i>upward</i> into the tonic, so it isn't needed coming down. ${root} melodic minor descending is spelled identically to <b>${root} natural minor</b>.`;
    return {
      prompt: `<b>${root} melodic minor, ${dir}</b> - which notes does it use?` + staffBlock(spec),
      a11yText: a11y(`${root} melodic minor ${dir} - which notes does it use?`, spec),
      choices: choices(rng, correct, Object.values(MELODIC_FORMS)),
      answer: correct,
      explanation,
      audio: () => audio().sequence(notes),
    };
  }
  function minorFormQuestion(rng) {
    const root = pick(rng, ["A", "D", "E", "G", "C", "B"]);
    const [type, label] = pick(rng, MINOR_FORMS);
    const note = type === "harmonicMinor"
      ? " The 7th is raised a semitone to create a leading note - a semitone below the tonic - so the V chord becomes major and the V→I cadence has the same strong pull as in major. The side-effect is an augmented 2nd between the 6th and raised 7th."
      : type === "melodicMinorAsc"
      ? " Both the 6th and 7th are raised going up: this smooths out the awkward augmented 2nd of the harmonic form while keeping the raised leading note needed for the V→I pull. Descending, that pull is irrelevant, so both revert to the key signature."
      : " No degrees are raised - the pure key-signature minor, which matches the Aeolian mode.";
    const spec = { clef: "treble", notes: M.scale(root, type) };
    return {
      prompt: `<b>${root} minor</b> - which form is this?` + staffBlock(spec),
      a11yText: a11y(`Which form of ${root} minor is this scale?`, spec),
      choices: choices(rng, label, MINOR_FORMS.map((f) => f[1])),
      answer: label,
      explanation: `This is <b>${root} ${label}</b>.${note}`,
      audio: () => audio().sequence(M.scale(root, type)),
    };
  }

  function degreeNameQuestion(rng) {
    const keys = ["C", "G", "D", "A", "E", "F", "Bb", "Eb", "B"];
    const key = pick(rng, keys);
    const degree = rng.int(1, 7);
    const sc = M.scale(key, "major");
    const noteName = M.spelledName(sc[degree - 1]);
    const correct = M.degreeName(degree);
    const blurbs = {
      tonic: "the home note the key is named after (from Latin <i>tonus</i>, tone)",
      supertonic: "one step above the tonic (Latin <i>super</i> = above)",
      mediant: "midpoint between tonic (1) and dominant (5) - degree 3 sits exactly in the middle (Latin <i>medius</i> = middle)",
      subdominant: "a 5th <i>below</i> the tonic - the dominant's mirror image (Latin <i>sub</i> = below/beneath). The naming scheme pairs each upper degree with a lower one: dominant ↔ subdominant, mediant ↔ submediant.",
      dominant: "a 5th above the tonic - the most powerful pull back home",
      submediant: "midpoint between the tonic and the subdominant below it, just as the mediant is the midpoint between the tonic and the dominant above it (Latin <i>sub</i> = below)",
      "leading note": "a semitone below the tonic, leaning up into it - the 'leader' toward home. This name only applies in major and harmonic/melodic (ascending) minor, where the 7th is raised; in natural minor the 7th sits a whole tone below the tonic and is called the <i>subtonic</i> instead.",
    };
    const spec = { clef: "treble", keySignature: M.keySignature(key, "major"), notes: [sc[degree - 1]] };
    return {
      prompt: `In ${key} major, what is the technical name of this note (degree ${degree}, <b>${noteName}</b>)?` + staffBlock(spec),
      a11yText: a11y(`In ${key} major, the technical name of degree ${degree}, ${noteName}.`, spec),
      choices: choices(rng, correct, M.DEGREE_NAMES),
      answer: correct,
      explanation: `Degree ${degree} of ${key} major is <b>${noteName}</b>, the <b>${correct}</b> - ${blurbs[correct]}.`,
      audio: () => audio().note(sc[degree - 1]),
    };
  }

  function intervalQuestion(rng) {
    const roots = ["C", "D", "E", "F", "G", "A"];
    const root = pick(rng, roots);
    const sc = M.scale(root, rng.bool() ? "major" : "naturalMinor");
    const top = pick(rng, sc.slice(1));
    return nameIntervalQuestion(sc[0], top, choices(rng, M.interval(sc[0], top).name, INTERVAL_NAME_POOL));
  }
  function nameIntervalQuestion(low, high, offered, note = "") {
    const iv = M.interval(low, high);
    const spec = { clef: "treble", notes: [low, high] };
    return {
      prompt: `Name the interval from <b>${M.spelledName(low)}</b> up to <b>${M.spelledName(high)}</b>.` + staffBlock(spec),
      a11yText: a11y(`Name the interval from ${M.spelledName(low, { unicode: false })} up to ${M.spelledName(high, { unicode: false })}.`, spec),
      choices: offered,
      answer: iv.name,
      explanation: `${M.spelledName(low)} up to ${M.spelledName(high)} spans ${iv.number} letter names and ${M.semitoneCount(iv.semitones)}, making it ${aOrAn(iv.name)} <b>${iv.name}</b>.${note} ${intervalContrast(iv)}`,
      audio: () => audio().sequence([low, high]),
      meta: { type: "interval", number: iv.number, quality: iv.quality },
    };
  }

  // Grade 4 caps at five sharps/flats; M.MAJOR_SIGNATURES goes further (to
  // support Grade 5's g5-key-id), so filter down to this topic's own scope.
  const GRADE3_MAJOR_KEYS = Object.keys(M.MAJOR_SIGNATURES).filter((k) => Math.abs(M.MAJOR_SIGNATURES[k]) <= 4);
  const GRADE3_MINOR_KEYS = ["A", "E", "B", "F#", "C#", "D", "G", "C", "F"];
  const GRADE2_MAJOR_KEYS = ["C", "G", "D", "A", "F", "Bb", "Eb"];
  const GRADE2_MINOR_KEYS = ["A", "E", "D"];
  const GRADE3_NEW_MAJORS = GRADE3_MAJOR_KEYS.filter((k) => !GRADE2_MAJOR_KEYS.includes(k));
  const GRADE3_NEW_MINORS = GRADE3_MINOR_KEYS.filter((k) => !GRADE2_MINOR_KEYS.includes(k));
  const GRADE4_MAJOR_KEYS = Object.keys(M.MAJOR_SIGNATURES).filter((k) => Math.abs(M.MAJOR_SIGNATURES[k]) <= 5);
  const GRADE4_MINOR_KEYS = ["A", "E", "B", "F#", "C#", "G#", "D", "G", "C", "F", "Bb"];

  // Grade 4 measures between any two notes of a key, not only up from the
  // tonic, so the minor forms supply the augmented 2nd and 5th and the
  // diminished 4th and 7th, and the major scale the augmented 4th and
  // diminished 5th.
  const G4_FORMS = {
    major: [["major", "major"]],
    minor: [["harmonicMinor", "harmonic minor"], ["melodicMinorAsc", "melodic minor (ascending)"], ["naturalMinor", "natural minor"]],
  };
  const G4_INTERVAL_POOL = [...INTERVAL_NAME_POOL, "augmented 2nd", "diminished 4th", "augmented 5th", "diminished 7th"];
  const isAltered = (iv) => iv.quality === "augmented" || iv.quality === "diminished";
  const octaveDown = (n) => M.spelled(n.letter, n.accidental, n.octave - 1);
  const G4_ALTERED = G4_INTERVAL_POOL.filter((n) => /^(augmented|diminished) /.test(n));
  const G4_INTERVALS = [];
  [["minor", GRADE4_MINOR_KEYS], ["major", GRADE4_MAJOR_KEYS]].forEach(([mode, keys]) => keys.forEach((key) => G4_FORMS[mode].forEach(([form, formLabel]) => {
    const sc = [...M.scale(key, form), ...M.scale(key, form, 5).slice(1)];
    for (let i = 0; i < 7; i++) {
      for (let j = i + 1; j < i + 7; j++) {
        let [low, high] = [sc[i], sc[j]];
        while (M.spelledToMidi(high) > EDITOR_RANGE.treble.maxMidi) [low, high] = [octaveDown(low), octaveDown(high)];
        G4_INTERVALS.push({ low, high, iv: M.interval(low, high), context: `${keyName(key)} ${formLabel}` });
      }
    }
  })));
  // Nearly half the questions target one augmented or diminished interval,
  // picked evenly, so the major scale's tritone does not crowd out the
  // harmonic-minor ones.
  function g4DiatonicInterval(rng) {
    const want = rng.bool(0.45) ? pick(rng, G4_ALTERED) : null;
    return pick(rng, G4_INTERVALS.filter((x) => (want ? x.iv.name === want : !isAltered(x.iv))));
  }
  const sameNumber = (iv) => G4_INTERVAL_POOL.filter((n) => n.endsWith(" " + M.ordinal(iv.number)));

  function g4IntervalQuestion(rng) {
    const { low, high, iv, context } = g4DiatonicInterval(rng);
    return nameIntervalQuestion(low, high, tieredChoices(rng, iv.name, [sameNumber(iv), G4_INTERVAL_POOL]), ` Both notes belong to ${context}.`);
  }

  function buildG4IntervalQuestion(rng) {
    const { low, high, context } = g4DiatonicInterval(rng);
    return buildIntervalQ(rng, low, high, context);
  }
  function keySignatureQuestion(rng) {
    const minor = rng.bool();
    const mode = minor ? "minor" : "major";
    const pool = minor ? GRADE4_MINOR_KEYS : GRADE4_MAJOR_KEYS;
    const key = pick(rng, pool);
    if (rng.bool()) return readKeySignatureQuestion(rng, key, mode, pool);
    const sig = M.keySignature(key, mode);
    const n = Math.abs(sig.count);
    const correct = sigCount(sig);
    const order = sigOrder(sig);
    let explanation;
    if (n === 0) {
      explanation = minor
        ? `${key} minor has no sharps or flats, sharing the empty signature of its relative major, C.`
        : `${key} major has no sharps or flats - the one major key with an empty signature.`;
    } else {
      explanation = `${key} ${mode} has <b>${correct}</b>: ${order}, added in the fixed circle-of-fifths order.`;
      if (minor) explanation += ` A minor key borrows the signature of its relative major, ${M.relativeMajorOf(key)} major.`;
    }
    return {
      prompt: `How many sharps or flats are in the key signature of <b>${key} ${mode}</b>?`,
      ...keysigChoices(rng, key, mode, ["none", "1 sharp", "2 sharps", "3 sharps", "4 sharps", "1 flat", "2 flats", "3 flats", "4 flats", "5 sharps", "5 flats"]),
      explanation: explanation + staffBlock({ clef: "treble", keySignature: sig }),
    };
  }

  const ALTO_NOTES = [
    ["C", 3], ["D", 3], ["E", 3],
    ["F", 3], ["G", 3], ["A", 3], ["B", 3], ["C", 4], ["D", 4], ["E", 4],
    ["F", 4], ["G", 4], ["A", 4], ["B", 4], ["C", 5], ["D", 5], ["E", 5],
  ];
  function altoClefQuestion(rng) {
    const [letter, octave] = pick(rng, ALTO_NOTES);
    const n = M.spelled(letter, 0, octave);
    const spec = { clef: "alto", notes: [n], accidentals: "none" };
    const { choices: list, meta } = clefReadChoices(rng, "alto", letter, octave, ["treble", "bass"]);
    return {
      prompt: `Name this note written on the <b>alto clef</b>:` + staffBlock(spec),
      a11yText: a11y("Name this note on the alto clef.", spec),
      choices: list,
      answer: letter,
      meta,
      explanation: `Middle C (C4) sits on the centre line of the alto clef, so this note is <b>${letter}</b> (${letter}${octave}).`,
      audio: () => audio().note(n),
    };
  }

  const ENHARM = [
    { a: "F𝄪", b: "G", play: "G", why: `a double sharp ${N.glyphBeside("double sharp")} raises a note two semitones, so F𝄪 is two above F` },
    { a: "C𝄪", b: "D", play: "D", why: "C𝄪 is two semitones above C" },
    { a: "G𝄪", b: "A", play: "A", why: "G𝄪 is two semitones above G" },
    { a: "A𝄪", b: "B", play: "B", why: "A𝄪 is two semitones above A" },
    { a: "B𝄫", b: "A", play: "A", why: `a double flat ${N.glyphBeside("double flat")} lowers a note two semitones` },
    { a: "D𝄫", b: "C", play: "C", why: "D𝄫 is two semitones below D" },
    { a: "E♯", b: "F", play: "F", why: "E to F is already only a semitone, so E♯ is F" },
    { a: "B♯", b: "C", play: "C", _oct: [4, 5], why: "B to C is only a semitone, so B♯ is C" },
    { a: "C♭", b: "B", play: "B", _oct: [5, 4], why: "C down to B is a semitone, so C♭ is B" },
    { a: "F♭", b: "E", play: "E", why: "F down to E is a semitone, so F♭ is E" },
    { a: "G♯", b: "A♭", play: "Ab", why: "the black key between G and A, spelled either way" },
    { a: "A♯", b: "B♭", play: "Bb", why: "the same black key, spelled up from A or down from B" },
    { a: "C♯", b: "D♭", play: "Db", why: "the black key between C and D" },
    { a: "D♯", b: "E♭", play: "Eb", why: "the black key between D and E" },
    { a: "F♯", b: "G♭", play: "Gb", why: "the black key between F and G" },
  ];
  const ENHARM_POOL = ["A", "B", "C", "D", "E", "F", "G", "A♭", "B♭", "D♭", "E♭", "G♭", "C♯", "F♯"];
  // Choices led by the plain letter and, for a double accidental, the single one.
  function enharmonicChoices(rng, e) {
    const from = M.parseSpelled(e.a);
    const tagged = [];
    if (from.accidental !== 0) tagged.push([poolPitch(ENHARM_POOL, M.spelled(from.letter, 0, 4)), "accidental-ignored"]);
    if (Math.abs(from.accidental) === 2) tagged.push([poolPitch(ENHARM_POOL, M.spelled(from.letter, from.accidental / 2, 4)), "double-accidental-single"]);
    const { choices: list, distractors } = taggedChoices(rng, e.b, tagged.filter(([c]) => c), ENHARM_POOL,
      { key: (name) => M.spelledToMidi(M.parseSpelled(name)) % 12 });
    return { choices: list, meta: { type: "enharmonic", from: e.a, distractors } };
  }

  function enharmonicQuestion(rng) {
    const e = pick(rng, ENHARM);
    const [octA, octB] = e._oct || [4, 4];
    const noteA = M.parseSpelled(e.a, octA);
    const noteB = M.parseSpelled(e.b, octB);
    const spec = { clef: "treble", notes: [noteA, noteB], accidentals: "all" };
    return {
      prompt: `Which note is the same pitch (the <b>enharmonic equivalent</b>) as <b>${e.a}</b>?`,
      ...enharmonicChoices(rng, e),
      answer: e.b,
      explanation: `<b>${e.a}</b> and <b>${e.b}</b> are enharmonic - the same key on the piano spelled differently: ${e.why}. The spelling you choose depends on the key: every scale must use one of each letter name, which sometimes forces double accidentals (e.g. the leading note of G# minor is F𝄪, not G).` + staffBlock(spec) + kbBlock([M.spelledToMidi(noteA), M.spelledToMidi(noteB)]),
      audio: () => audio().note(M.noteToMidi(e.play)),
    };
  }

  const TIMES = [
    { sig: "2/4", cat: "simple duple", why: "two crotchet beats, each dividing into two" },
    { sig: "3/4", cat: "simple triple", why: "three crotchet beats, each dividing into two" },
    { sig: "4/4", cat: "simple quadruple", why: "four crotchet beats" },
    { sig: "3/8", cat: "simple triple", why: "three quaver beats" },
    { sig: "2/2", cat: "simple duple", why: "two minim beats" },
    { sig: "3/2", cat: "simple triple", why: "three minim beats" },
    { sig: "4/2", cat: "simple quadruple", why: "four minim beats" },
    { sig: "6/8", cat: "compound duple", why: "six quavers grouping into two dotted-crotchet beats" },
    { sig: "9/8", cat: "compound triple", why: "nine quavers grouping into three dotted-crotchet beats" },
    { sig: "12/8", cat: "compound quadruple", why: "twelve quavers grouping into four dotted-crotchet beats" },
    { sig: "6/4", cat: "compound duple", why: "six crotchets grouping into two dotted-minim beats", grade: 4 },
    { sig: "9/4", cat: "compound triple", why: "nine crotchets grouping into three dotted-minim beats", grade: 4 },
    { sig: "4/8", cat: "simple quadruple", why: "four quaver beats", grade: 4 },
    { sig: "6/16", cat: "compound duple", why: "six semiquavers grouping into two dotted-quaver beats", grade: 4 },
    { sig: "9/16", cat: "compound triple", why: "nine semiquavers grouping into three dotted-quaver beats", grade: 4 },
    { sig: "12/16", cat: "compound quadruple", why: "twelve semiquavers grouping into four dotted-quaver beats", grade: 4 },
  ];
  const G3_TIMES = TIMES.filter((t) => !t.grade);
  const G4_TIMES = TIMES.filter((t) => t.grade === 4);
  const TIME_CATS = ["simple duple", "simple triple", "simple quadruple", "compound duple", "compound triple", "compound quadruple"];
  // Grade 4 adds the crotchet- and semiquaver-beat metres; its drill leans on
  // those so the earlier ones do not swamp them.
  function timeClassifyQuestion(rng, grade = 3) {
    let pool = G3_TIMES;
    if (grade >= 4) pool = rng.bool(0.7) ? G4_TIMES : TIMES;
    const t = pick(rng, pool);
    const [kind, count] = t.cat.split(" ");
    const top = Number(t.sig.split("/")[0]);
    const tagged = [];
    if (kind === "compound") tagged.push([`simple ${count}`, "compound-grouping"]);
    else if (top % 3 === 0) tagged.push([`compound ${count}`, "compound-top-number"]);
    const { choices: list, distractors } = taggedChoices(rng, t.cat, tagged, TIME_CATS);
    return {
      prompt: `How is the time signature <b>${t.sig}</b> described?`,
      choices: list,
      answer: t.cat,
      explanation: `<b>${t.sig}</b> is <b>${t.cat}</b>: ${t.why}.`,
      meta: { type: "metre", sig: t.sig, distractors },
    };
  }
  // A dot adds half, so each plain pair holding 2 or 4 holds 3 or 6 when dotted.
  const DOTTED_PAIRS = VALUE_PAIRS.filter(([, , n]) => n <= 4).map(([b, s, n]) => [b, s, (n * 3) / 2]);
  // The only dotted rests Grade 2 names.
  const DOTTED_RESTS = ["crotchet", "quaver"];
  function dottedPairQuestion(rng) {
    const [base, small, n] = pick(rng, DOTTED_PAIRS);
    const rest = DOTTED_RESTS.includes(base) && rng.bool(0.6);
    const plainValue = rest ? `${base} rest` : base;
    const whole = `dotted ${plainValue}`;
    const glyph = N.glyphBeside(whole) + " ";
    const explanation = `A ${plainValue} lasts ${(n * 2) / 3} ${small}, and the dot adds half as much again (${n / 3} more), so a ${whole} lasts <b>${n} ${small}</b>.`
      + (rest ? " Rests take dots exactly as notes do." : "");
    const plain = (n * 2) / 3;
    if (!rest && rng.bool()) {
      const answer = `dotted ${base}`;
      const list = tieredChoices(rng, answer, [[base, ...DOTTED_PAIRS.map(([b]) => `dotted ${b}`)], VALUE_PAIRS.map(([b]) => b)]);
      return {
        prompt: `Which note lasts as long as <b>${n} ${small}</b>?`,
        choices: list,
        answer,
        explanation,
        meta: { type: "dotted", ask: "name", base, plain, distractors: tagsOn(list, answer, [[base, "dot-ignored"]]) },
      };
    }
    const { choices: list, distractors } = taggedChoices(rng, String(n),
      [[String(plain), "dot-ignored"], [String(plain * 2), "dot-doubles"]], ["2", "3", "4", "6", "8", "12"]);
    return {
      prompt: `How many <b>${small}</b> fill a <b>${glyph}${whole}</b>?`,
      a11yText: `How many ${small} fill a ${whole}?`,
      choices: list,
      answer: String(n),
      explanation,
      meta: { type: "dotted", ask: "count", plain, distractors },
    };
  }
  // Lengths in demisemiquavers. A double dot adds half and then a quarter, so
  // only a unit a quarter of the note's length or shorter gives a whole count.
  const DOTTABLE = [["quaver", 4], ["crotchet", 8], ["minim", 16], ["semibreve", 32], ["breve", 64]];
  const DOT_UNITS = [["demisemiquaver", 1], ["semiquaver", 2], ["quaver", 4], ["crotchet", 8]];
  function dottedValueQuestion(rng) {
    const [name, len] = pick(rng, DOTTABLE);
    const [unit, size] = pick(rng, DOT_UNITS.filter(([, u]) => u * 4 <= len));
    const base = len / size;
    const dd = base + base / 2 + base / 4;
    const { choices: list, distractors } = taggedChoices(rng, String(dd),
      [[String(base), "dot-ignored"], [String(base + base / 2), "double-dot-one-dot"], [String(base * 2), "double-dot-halves"]], [String(dd + 1)]);
    return {
      prompt: `A <b>double-dotted ${name}</b> lasts how many ${unit}s?`,
      choices: list,
      answer: String(dd),
      meta: { type: "doubleDotted", plain: base, distractors },
      explanation: `A ${name} is ${base} ${unit}s. The first dot adds half (${base / 2}), the second dot adds half again (${base / 4}): ${base} + ${base / 2} + ${base / 4} = <b>${dd}</b>.`,
    };
  }
  // `fills` maps each value to the note one group of it lasts, then two groups.
  const TUPLETS = {
    triplet: {
      played: 3, normal: 2,
      a: "3 notes in the time of 2", d: ["2 notes in the time of 3", "3 notes in the time of 4", "3 notes in the time of 1"],
      why: "it fits three equal notes into the time of two, so it appears in simple time",
      fills: { semiquaver: ["quaver", "crotchet"], quaver: ["crotchet", "minim"], crotchet: ["minim", "semibreve"], minim: ["semibreve"] },
    },
    duplet: {
      played: 2, normal: 3,
      a: "2 notes in the time of 3", d: ["3 notes in the time of 2", "2 notes in the time of 4", "4 notes in the time of 3"],
      why: "it squeezes two equal notes into a space that normally holds three, so it appears in compound time",
      fills: { semiquaver: ["dotted quaver", "dotted crotchet"], quaver: ["dotted crotchet", "dotted minim"], crotchet: ["dotted minim"] },
    },
  };
  const SPAN_NAMES = ["semibreve", "minim", "crotchet", "quaver", "dotted minim", "dotted crotchet", "dotted quaver"];
  function tupletQuestion(rng, kind) {
    const t = TUPLETS[kind];
    const form = rng.int(0, 2);
    if (form === 0) {
      return {
        prompt: `What does <b>a ${kind}</b> mean?`,
        choices: choices(rng, t.a, t.d),
        answer: t.a,
        explanation: `A ${kind} means <b>${t.a}</b> - ${t.why}.`,
      };
    }
    const v = pick(rng, Object.keys(t.fills));
    const groups = rng.int(1, t.fills[v].length);
    const target = t.fills[v][groups - 1];
    const explanation = `A ${kind} plays <b>${t.played}</b> ${v}s in the time of <b>${t.normal}</b> ordinary ones, which together make a <b>${t.fills[v][0]}</b>.`
      + (groups > 1 ? ` Two groups make a <b>${target}</b>.` : "");
    if (form === 1) {
      const group = groups > 1 ? `Two ${kind}s of ${v}s, one after the other,` : `A ${kind} of ${t.played} ${v}s`;
      return {
        prompt: `${group} last${groups > 1 ? "" : "s"} as long as which single note?`,
        choices: choices(rng, target, SPAN_NAMES.filter((n) => n !== v)),
        answer: target,
        explanation,
      };
    }
    const n = String(t.played * groups);
    return {
      prompt: `How many ${kind} ${v}s fill a ${target}?`,
      choices: choices(rng, n, ["1", "2", "3", "4", "6", "8"]),
      answer: n,
      explanation,
    };
  }
  // Grade 4 also drills the breve (the longest common value) by value.
  function breveValueQuestion(rng) {
    return noteValueQuestion(rng, VALUE_PAIRS_BREVE);
  }

  // Grade 1: a time signature is two stacked numbers, not a fraction. The top
  // counts the beats in a bar; the bottom names the beat (by how many fit a
  // semibreve: 2 = minim, 4 = crotchet, 8 = quaver).
  const SIMPLE_BEAT_UNIT = { 2: "minim", 4: "crotchet", 8: "quaver" };
  const GRADE1_TIME_SIGS = ["2/4", "3/4", "4/4"];
  // Time-signature choices led by the answer the other number would give.
  const BEAT_UNIT = { 2: "minim", 4: "crotchet", 8: "quaver", 16: "semiquaver" };
  function timesigChoices(rng, sig, ask, answer, pool) {
    const [top, bottom] = sig.split("/").map(Number);
    const swapped = ask === "beats" ? String(bottom) : BEAT_UNIT[top];
    const tagged = top !== bottom && pool.includes(swapped) ? [[swapped, "timesig-top-bottom"]] : [];
    const { choices: list, distractors } = taggedChoices(rng, answer, tagged, pool);
    return { choices: list, answer, meta: { type: "timesig", sig, ask, distractors } };
  }

  function simpleTimeQuestion(rng, sigs) {
    const sig = pick(rng, sigs || GRADE1_TIME_SIGS);
    const [top, bottom] = sig.split("/").map(Number);
    if (rng.bool()) {
      return {
        prompt: `How many beats are in each bar of <b>${sig}</b>?`,
        ...timesigChoices(rng, sig, "beats", String(top), ["2", "3", "4", "6"]),
        explanation: `A time signature is two numbers stacked, not a fraction. The <b>top</b> number counts the beats in a bar and the <b>bottom</b> names the beat, so <b>${sig}</b> has <b>${top}</b> beats per bar. The bar-line falls after every ${top} beats.`,
      };
    }
    const unit = SIMPLE_BEAT_UNIT[bottom];
    const mapStr = Object.entries(SIMPLE_BEAT_UNIT)
      .map(([b, u]) => (Number(b) === bottom ? `<b>${b} = ${u}</b>` : `${b} = ${u}`))
      .join(", ");
    return {
      prompt: `In <b>${sig}</b>, which note value gets one beat?`,
      ...timesigChoices(rng, sig, "unit", unit, ["crotchet", "minim", "quaver", "semibreve"]),
      explanation: `The bottom number names the beat by how many fill a semibreve: ${mapStr}. So in <b>${sig}</b> the beat is a <b>${unit}</b>. (The bottom is a power of two because every note value is reached by halving the semibreve.)`,
    };
  }
  const GRADE2_TIME_SIGS = [...GRADE1_TIME_SIGS, "2/2", "3/2", "4/2", "3/8"];

  // Grade 1 bar completion: a notated bar with one value missing. Lengths are
  // in quavers. A gap sits only where that value is idiomatic: a minim on beat
  // 1 or 3 of 4/4 (beat 1 or 2 of 3/4, notes only), a crotchet on any beat, a
  // quaver sharing its beat with a written quaver.
  const BAR_VALUES = {
    semibreve: { len: 8, duration: "w" },
    "dotted minim": { len: 6, duration: "h", dots: 1 },
    minim: { len: 4, duration: "h" },
    crotchet: { len: 2, duration: "q" },
    quaver: { len: 1, duration: "8" },
    semiquaver: { len: 0.5, duration: "16" },
  };
  const BAR_PITCHES = M.scale("C", "major");

  function minimFits(barLen, p) { return barLen === 8 ? p % 4 === 0 : p === 0 || p === 2; }

  function barCompletionQuestion(rng) {
    const sig = pick(rng, GRADE1_TIME_SIGS);
    const barLen = Number(sig.split("/")[0]) * 2;
    const isRest = rng.bool();
    const answers = ["crotchet", "quaver"];
    if (barLen === 8 || (barLen === 6 && !isRest)) answers.push("minim");
    const value = pick(rng, answers);
    const gapLen = BAR_VALUES[value].len;

    let gapAt;
    if (value === "minim") gapAt = pick(rng, [0, 2, 4].filter((p) => p + 4 <= barLen && minimFits(barLen, p)));
    else if (value === "crotchet") gapAt = 2 * rng.int(0, barLen / 2 - 1);
    else gapAt = rng.int(0, barLen - 1);

    const pitch = () => Object.assign({}, pick(rng, BAR_PITCHES));
    const note = (name) => Object.assign(pitch(), { duration: BAR_VALUES[name].duration, dots: BAR_VALUES[name].dots || 0 });
    const columns = [];
    const beams = [];
    function fill(from, to) {
      let p = from;
      while (p < to) {
        const options = ["crotchet", "quavers"];
        if (p + 4 <= to && minimFits(barLen, p)) options.push("minim");
        if (p === 0 && barLen === 8 && to - p >= 6) options.push("dotted minim");
        const choice = pick(rng, options);
        if (choice === "quavers") {
          beams.push([columns.length, columns.length + 1]);
          columns.push(note("quaver"), note("quaver"));
          p += 2;
        } else {
          columns.push(note(choice));
          p += BAR_VALUES[choice].len;
        }
      }
    }
    const gap = { gap: true, duration: BAR_VALUES[value].duration };
    if (value === "quaver") {
      const beat = gapAt - (gapAt % 2);
      fill(0, beat);
      if (gapAt % 2) columns.push(note("quaver"), gap); else columns.push(gap, note("quaver"));
      fill(beat + 2, barLen);
    } else {
      fill(0, gapAt);
      columns.push(gap);
      fill(gapAt + gapLen, barLen);
    }

    const kind = isRest ? "rest" : "note";
    const label = (name) => (isRest ? name + " rest" : name);
    const pool = Object.keys(BAR_VALUES).filter((v) => v !== (isRest ? "dotted minim" : "semiquaver"));
    const answer = label(value);
    const spec = { clef: "treble", timeSignature: sig, beams, notes: columns };
    const filledAt = columns.findIndex((c) => c.gap);
    const filled = columns.slice();
    filled[filledAt] = isRest ? { rest: true, duration: gap.duration } : Object.assign(pitch(), { duration: gap.duration });
    const beats = (len) => (len === 1 ? "half a beat" : `${len / 2} beat${len === 2 ? "" : "s"}`);
    return {
      prompt: `Which single <b>${kind}</b> completes this bar of <b>${sig}</b>?` + staffBlock(spec),
      a11yText: a11y(`Which single ${kind} completes this bar of ${sig}?`, spec),
      choices: choices(rng, answer, pool.map(label)),
      answer,
      explanation: `<b>${sig}</b> holds ${barLen / 2} crotchet beats. The written values fill ${beats(barLen - gapLen)}, so the gap is ${beats(gapLen)}: a <b>${answer}</b>.`
        + staffBlock(Object.assign({}, spec, { notes: filled })),
    };
  }

  // Grade 5: irregular (asymmetric) metre. A prime top number won't split into
  // equal 2s or 3s, so the bar falls into unequal groups - the lopsided lilt of
  // Balkan folk dance and a lot of 20th-century music.
  const IRREGULAR_TIMES = [
    { sig: "5/4", beats: 5, unit: "crotchet", group: "2+3 or 3+2" },
    { sig: "7/8", beats: 7, unit: "quaver", group: "2+2+3" },
    { sig: "5/8", beats: 5, unit: "quaver", group: "3+2 or 2+3" },
    { sig: "7/4", beats: 7, unit: "crotchet", group: "4+3 or 3+4" },
  ];
  function irregularTimeQuestion(rng) {
    const t = pick(rng, IRREGULAR_TIMES);
    const form = rng.int(0, 2);
    if (form === 0) {
      return {
        prompt: `How many ${t.unit} beats are in a bar of <b>${t.sig}</b>?`,
        ...timesigChoices(rng, t.sig, "beats", String(t.beats), ["4", "5", "6", "7", "8"]),
        explanation: `<b>${t.sig}</b> holds <b>${t.beats}</b> ${t.unit}s per bar. Because ${t.beats} won't divide evenly into 2s or 3s, the beats clump into unequal groups (often ${t.group}) - the source of irregular metre's off-balance drive.`,
      };
    }
    if (form === 1) {
      return {
        prompt: `In <b>${t.sig}</b>, which note value is counted as one beat?`,
        ...timesigChoices(rng, t.sig, "unit", t.unit, ["minim", "crotchet", "quaver", "semiquaver"]),
        explanation: `In irregular time the bottom number names the note value counted, so <b>${t.sig}</b> counts in <b>${t.unit}s</b>; the top number says there are ${t.beats} of them, grouped unevenly (often ${t.group}).`,
      };
    }
    return {
      prompt: `Which of these is an <b>irregular</b> (asymmetric) time signature?`,
      choices: choices(rng, t.sig, ["2/4", "3/4", "4/4", "6/8", "9/8", "12/8"]),
      answer: t.sig,
      explanation: `<b>${t.sig}</b> is irregular: its beats group unevenly (${t.group}). The others divide cleanly into twos (simple/compound duple), threes (triple) or fours. Holst put 'Mars' in five and Brubeck's 'Take Five' is in 5/4.`,
    };
  }

  // Grade 5: irregular divisions of simple time values. Note values only halve,
  // so a beat splits naturally into 2, 4 or 8. A group of 5, 6 or 7 has no note
  // value of its own; it borrows the next smaller value and is played in the
  // time of four of them, with the count written over the group.
  const IRREGULAR_GROUPS = [
    { name: "quintuplet", count: 5 },
    { name: "sextuplet", count: 6 },
    { name: "septuplet", count: 7 },
  ];
  const DIVISION_VALUES = [
    { name: "semiquaver", duration: "16", whole: "crotchet", crotchets: 1 },
    { name: "quaver", duration: "8", whole: "minim", crotchets: 2 },
    { name: "demisemiquaver", duration: "32", whole: "quaver", crotchets: 0.5 },
  ];
  const GAP_NAMES = { 1: "crotchet", 2: "minim", 3: "dotted minim" };
  const DIVISION_BARS = DIVISION_VALUES.slice(0, 2).map((value) => {
    const options = [];
    [2, 3, 4].forEach((bar) => [0, 1].forEach((fillers) => {
      const gap = bar - value.crotchets - fillers;
      if (GAP_NAMES[gap]) options.push({ bar, fillers, gap });
    }));
    return { value, options };
  });
  const beatCount = (n) => (n === 1 ? "one beat" : n + " beats");
  function irregularDivisionQuestion(rng) {
    const group = pick(rng, IRREGULAR_GROUPS);
    if (rng.bool(0.4)) {
      const value = pick(rng, DIVISION_VALUES);
      const asCount = rng.bool();
      const answer = asCount ? "4" : value.whole;
      return {
        prompt: asCount
          ? `In simple time, a <b>${group.name}</b> of ${value.name}s is played in the time of how many ${value.name}s?`
          : `In simple time, a <b>${group.name}</b> of ${value.name}s lasts as long as which single note?`,
        choices: asCount
          ? choices(rng, answer, ["2", "3", "5", "6", "7", "8"])
          : choices(rng, answer, ["semiquaver", "quaver", "crotchet", "minim", "semibreve"]),
        answer,
        explanation: `A ${group.name} squeezes <b>${group.count}</b> ${value.name}s into the time of <b>4</b>, so the group lasts one <b>${value.whole}</b>. Note values only halve, giving groups of 2, 4 or 8; a group of 5, 6 or 7 fits none of those, so it borrows the next value down and the small ${group.count} over it tells the player to fit them evenly into that space.`,
      };
    }
    const { value, options } = pick(rng, DIVISION_BARS);
    const { bar, fillers, gap } = pick(rng, options);
    const sig = `${bar}/4`;
    const start = rng.int(2, 6);
    const dir = start > 4 ? -1 : 1;
    const tuplet = Array.from({ length: group.count }, (_, i) =>
      Object.assign(M.fromDiatonic(4 * 7 + start + dir * i), { duration: value.duration }));
    const filler = Array.from({ length: fillers }, () => ({ letter: "G", accidental: 0, octave: 4, duration: "q" }));
    const gapName = GAP_NAMES[gap];
    const gapValue = BAR_VALUES[gapName];
    const last = group.count - 1;
    const spec = {
      clef: "treble", timeSignature: sig, tuplets: [[0, last, 4]], beams: [[0, last]],
      notes: [...tuplet, ...filler, { gap: true, duration: gapValue.duration, dots: gapValue.dots || 0 }],
    };
    const used = value.crotchets + fillers;
    return {
      prompt: `Which single <b>note</b> completes this bar of <b>${sig}</b>?` + staffBlock(spec),
      a11yText: a11y(`Which single note completes this bar of ${sig}?`, spec),
      choices: choices(rng, gapName, ["quaver", "crotchet", "minim", "dotted minim", "semibreve"]),
      answer: gapName,
      explanation: `The ${group.name} plays ${group.count} ${value.name}s in the time of 4, so it lasts one ${value.whole}. That uses ${beatCount(used)} of ${bar}, leaving ${beatCount(gap)}: a <b>${gapName}</b>.`,
    };
  }

  const TRIAD_KEYS = ["C", "G", "D", "F", "Bb", "A", "Eb"];
  const DEGREE_FN = { 1: "tonic", 4: "subdominant", 5: "dominant" };
  const ROMAN = { 1: "I", 2: "ii", 4: "IV", 5: "V", 6: "vi" };
  function triadFunctionQuestion(rng) {
    const key = pick(rng, TRIAD_KEYS);
    const degree = pick(rng, [1, 4, 5]);
    const notes = M.triad(key, "major", degree, 0);
    const correct = DEGREE_FN[degree];
    const names = notes.map((n) => M.spelledName(n)).join("-");
    const all = [1, 4, 5].map((d) => `${ROMAN[d]} ${DEGREE_FN[d]} ${M.triad(key, "major", d, 0).map((n) => M.spelledName(n)).join("-")}`).join(", ");
    const spec = { clef: "treble", notes: [notes] };
    return {
      prompt: `In <b>${key} major</b>, which triad is this?` + staffBlock(spec),
      a11yText: a11y(`In ${key} major, name this triad by function.`, spec),
      choices: choices(rng, correct, ["tonic", "subdominant", "dominant"]),
      answer: correct,
      explanation: `This is <b>${names}</b> on degree ${degree} - the <b>${correct}</b> triad (chord ${ROMAN[degree]}). The primary triads of ${key} major are ${all}.`,
      audio: () => audio().chord(notes),
    };
  }

  // Grades 1-2: the tonic triad - the chord built on the key note. Asked from
  // the key name alone (no staff), so it tests construction, not note-reading.
  // minorKeys is its own list (not every major key here has a syllabus-legal
  // minor counterpart yet), so mode and key are picked together, not crossed.
  function tonicTriadQuestion(rng, majorKeys, minorKeys) {
    const mode = minorKeys && minorKeys.length && rng.bool() ? "minor" : "major";
    const key = pick(rng, mode === "minor" ? minorKeys : majorKeys);
    const t = M.triad(key, mode, 1, 0);
    const correct = t.map((n) => M.spelledName(n)).join("-");
    const distractors = [2, 4, 5].map((d) => M.triad(key, mode, d, 0).map((n) => M.spelledName(n)).join("-"));
    const spec = { clef: "treble", notes: [t] };
    return {
      prompt: `Which three notes form the <b>tonic triad</b> of <b>${key} ${mode}</b>?`,
      choices: choices(rng, correct, distractors),
      answer: correct,
      explanation: `Build it on the key note: degree 1 (${M.spelledName(t[0])}), then a 3rd (${M.spelledName(t[1])}) and a 5th (${M.spelledName(t[2])}) stacked above - <b>${correct}</b>. 'Triad' is from Greek <i>trias</i>, a group of three. Stacked 3rds organise tonal triads and 7th chords, while other traditions and later styles also use suspended, quartal, added-note and cluster sonorities.` + staffBlock(spec),
      audio: () => audio().chord(t),
      meta: { type: "triad" },
    };
  }

  // The harmonic chromatic scale: every letter but the dominant's used twice,
  // the same spelling up and down.
  const CHROMATIC_STEPS = [
    [1, "perfect"], [2, "minor"], [2, "major"], [3, "minor"], [3, "major"], [4, "perfect"], [4, "augmented"],
    [5, "perfect"], [6, "minor"], [6, "major"], [7, "minor"], [7, "major"], [8, "perfect"],
  ];
  const stepAt = (num, qual) => CHROMATIC_STEPS.findIndex(([n, q]) => n === num && q === qual);
  const SHARP_FOURTH = stepAt(4, "augmented");
  const FLAT_THIRD_OR_SEVENTH = [stepAt(3, "minor"), stepAt(7, "minor")];
  const CHROMATIC_VERDICTS = {
    correct: "Yes - it is written correctly",
    missing: "No - a semitone is missing",
    repeated: "No - the same pitch is written twice",
    letter: "No - a letter name is used three times",
  };
  const CHROMATIC_RULE = "A chromatic scale moves only by semitones, sounds each of the twelve pitches once before the octave, and uses no letter name more than twice.";

  // A chromatic scale on the staff that is either correct or has one fault.
  function chromaticStaffQuestion(rng) {
    const tonic = M.parseSpelled(pick(rng, ["C", "D", "F", "G", "A", "Bb"]), 4);
    const correct = CHROMATIC_STEPS.map(([num, qual]) => M.transpose(tonic, num, qual));
    const notes = correct.slice();
    const fault = pick(rng, Object.keys(CHROMATIC_VERDICTS));
    let why;
    if (fault === "missing") {
      const i = rng.int(1, CHROMATIC_STEPS.length - 2);
      const [gone] = notes.splice(i, 1);
      why = `${M.spelledName(notes[i - 1])} to ${M.spelledName(notes[i])} is a tone: ${M.spelledName(gone)} is missing between them.`;
    } else if (fault === "repeated") {
      const twin = M.transpose(notes[SHARP_FOURTH], 2, "diminished");
      notes.splice(SHARP_FOURTH + 1, 0, twin);
      why = `${M.spelledName(notes[SHARP_FOURTH])} and ${M.spelledName(twin)} are the same pitch, so the scale stands still for a step.`;
    } else if (fault === "letter") {
      const i = pick(rng, FLAT_THIRD_OR_SEVENTH);
      const respelt = M.transpose(notes[i], 2, "diminished", -1);
      notes[i] = respelt;
      const three = notes.filter((n) => n.letter === respelt.letter).map((n) => M.spelledName(n)).join(", ");
      why = `Every step is a semitone, but ${respelt.letter} is used three times (${three}). Write ${M.spelledName(correct[i])} instead of ${M.spelledName(respelt)}.`;
    } else {
      why = "Every step is a semitone, each pitch appears once, and no letter is used more than twice.";
    }
    const descending = rng.bool();
    const dir = descending ? "descending" : "ascending";
    if (descending) { notes.reverse(); correct.reverse(); }
    const spec = { clef: "treble", notes, accidentals: "bar" };
    const answer = CHROMATIC_VERDICTS[fault];
    return {
      prompt: `Is this a correctly written <b>chromatic scale</b>, ${dir} from <b>${M.spelledName(tonic)}</b>?` + staffBlock(spec),
      a11yText: a11y(`Is this a correctly written chromatic scale, ${dir} from ${M.spelledName(tonic, { unicode: false })}?`, spec),
      choices: choices(rng, answer, Object.values(CHROMATIC_VERDICTS)),
      answer,
      explanation: `<b>${answer}.</b> ${why} ${CHROMATIC_RULE} One correct spelling:` + staffBlock({ clef: "treble", notes: correct, accidentals: "bar" }),
      audio: () => audio().sequence(notes, 0.3, 0.34),
    };
  }

  // Grade 4: the chromatic scale - all twelve semitones. Tested by its defining
  // properties rather than a single spelling (chromatic spelling varies).
  function chromaticFactQuestion(rng) {
    const forms = [
      { prompt: `A <b>chromatic scale</b> moves entirely by which interval?`, answer: "semitones",
        distractors: ["tones", "alternating tones and semitones", "minor 3rds"],
        why: `Every step is the smallest on the keyboard - one semitone - so the scale touches every key, white and black, in turn. 'Chromatic' is from Greek <i>chroma</i>, colour: these in-between notes add colour outside the plain diatonic scale.` },
      { prompt: `How many different pitches does a <b>chromatic scale</b> have within one octave (before it repeats)?`, answer: "12",
        distractors: ["7", "8", "5", "13"],
        why: `Twelve semitones divide the octave. The major and minor scales each select 7 of those 12; the chromatic scale uses all of them. The 13th note is the starting pitch an octave higher.` },
      { prompt: `A major scale has 7 notes per octave. How many <i>extra</i> notes does a chromatic scale add to fill the octave?`, answer: "5",
        distractors: ["3", "7", "12", "2"],
        why: `7 diatonic + 5 chromatic = 12. Those 5 fill the whole-tone gaps of the major scale - the same 5 as the black keys in the pattern starting on C.` },
    ];
    const f = pick(rng, forms);
    return {
      prompt: f.prompt,
      choices: choices(rng, f.answer, f.distractors),
      answer: f.answer,
      explanation: `<b>${f.answer}.</b> ${f.why}`,
      meta: { type: "scale" },
    };
  }

  function chromaticScaleQuestion(rng) {
    return rng.bool(0.8) ? chromaticStaffQuestion(rng) : chromaticFactQuestion(rng);
  }

  // Grade 3: transposing at the octave between treble and bass clef. The point
  // is that an octave shift keeps every letter name; only the register moves.
  function octaveTransposeQuestion(rng) {
    if (rng.bool(0.45)) {
      const correct = "only the octave - letter names and intervals stay the same";
      return {
        prompt: `When a melody is transposed up or down an <b>octave</b>, what changes?`,
        choices: choices(rng, correct, ["every letter name shifts up one", "the key signature changes", "the intervals between the notes change"]),
        answer: correct,
        explanation: `An octave is the 'same note higher' - the two pitches share a letter name and blend so completely they sound like one. So octave transposition leaves every letter and interval intact; only the register moves. That is exactly why a line sitting too high for the bass staff can be rewritten an octave down, or handed to the treble clef, without changing a single note name.`,
        meta: { type: "transpose" },
      };
    }
    return octaveRewriteQuestion(rng);
  }

  // `shape` is the realisation in diatonic steps from the written note; `sign`
  // is how the staff draws it (an ornament sign, or a grace note `step` away).
  const ORNAMENTS = [
    { name: "trill", desc: "a rapid alternation between the written note and the note above", ety: "from Italian <i>trillo</i>, a warble",
      shape: [0, 1, 0, 1, 0, 1, 0], sign: { ornament: "trill" }, looks: "the letters <b>tr</b> above the note" },
    { name: "upper mordent", desc: "a single quick alternation with the note above, then back", ety: "from Italian <i>mordere</i>, to bite - it 'bites' at the note",
      shape: [0, 1, 0], sign: { ornament: "upperMordent" }, looks: "a short zigzag above the note" },
    { name: "lower mordent", desc: "a single quick alternation with the note below, then back", ety: "from Italian <i>mordere</i>, to bite",
      shape: [0, -1, 0], sign: { ornament: "lowerMordent" }, looks: "a short zigzag with a vertical stroke through it" },
    { name: "turn", desc: "the note above, the written note, the note below, then the note again", alias: "<i>gruppetto</i>, a 'little group'",
      shape: [1, 0, -1, 0], sign: { ornament: "turn" }, looks: "a sideways S above the note" },
    { name: "acciaccatura", desc: "a very quick 'crushed' grace note just before the main note", ety: "from Italian <i>acciaccare</i>, to crush",
      shape: [-1, 0], sign: { grace: true, slash: true }, looks: "a small grace note with a stroke through its stem" },
    { name: "appoggiatura", desc: "a leaning grace note that takes part of the main note's value", ety: "from Italian <i>appoggiare</i>, to lean",
      shape: [1, 0], sign: { grace: true }, looks: "a small grace note with no stroke" },
  ];
  const nameOrigin = (o) => (o.ety ? `The name is ${o.ety}.` : `It is also called by its Italian name, ${o.alias}.`);
  const ORNAMENT_HISTORY = "Ornaments grew out of Baroque harpsichord technique: the harpsichord's plucked strings decay immediately, so players alternated notes rapidly to keep long notes alive. On the piano, which sustains naturally, ornaments are now purely expressive.";

  // The note `step` letters from `n`, inflected by the key signature.
  function stepInKey(n, step, sig) {
    const t = diatonicShift(n, step);
    return M.spelled(t.letter, M.keyAccidental(sig, t.letter), t.octave);
  }

  function realise(o, main, sig) { return o.shape.map((step) => stepInKey(main, step, sig)); }

  function withSign(o, main, sig) {
    if (o.sign.ornament) return Object.assign({}, main, { ornament: o.sign.ornament });
    return Object.assign({}, main, { grace: { note: stepInKey(main, o.shape[0], sig), slash: !!o.sign.slash } });
  }

  const G4_ORNAMENT_NOTES = [["E", 4], ["F", 4], ["G", 4], ["A", 4], ["B", 4], ["C", 5], ["D", 5], ["E", 5]];

  // Grade 4: recognise an ornament sign drawn on the staff.
  function ornamentQuestion(rng) {
    const o = pick(rng, ORNAMENTS);
    const [letter, octave] = pick(rng, G4_ORNAMENT_NOTES);
    const main = M.spelled(letter, 0, octave);
    const spec = { clef: "treble", notes: [withSign(o, main, null)] };
    const played = realise(o, main, null);
    const playIt = () => audio().sequence(played, 0.13, 0.16);
    const sounds = `On this ${letter} it sounds <b>${noteList(played)}</b>.`;
    if (rng.bool(0.6)) {
      return {
        prompt: `Which ornament does this sign show?` + staffBlock(spec),
        a11yText: a11y("Which ornament does this sign show?", spec),
        choices: choices(rng, o.name, ORNAMENTS.map((x) => x.name)),
        answer: o.name,
        explanation: `${cap(o.looks)} marks ${aOrAn(o.name)} <b>${o.name}</b>: ${o.desc}. ${sounds} ${nameOrigin(o)} ${ORNAMENT_HISTORY}`,
        audio: playIt,
      };
    }
    return {
      prompt: `What does the ornament sign on this note tell the player to do?` + staffBlock(spec),
      a11yText: a11y("What does the ornament sign on this note tell the player to do?", spec),
      choices: choices(rng, o.desc, ORNAMENTS.map((x) => x.desc)),
      answer: o.desc,
      explanation: `This is ${aOrAn(o.name)} <b>${o.name}</b>: ${o.desc}. ${sounds} ${nameOrigin(o)} ${ORNAMENT_HISTORY}`,
      audio: playIt,
    };
  }

  // Grade 5: ornaments in a key, both ways round - read a written-out
  // realisation and name its sign, or read a sign and say which notes it plays.
  // Restricted to the multi-note ornaments, whose realisations are distinctive.
  const REALISED_ORNAMENTS = ORNAMENTS.filter((o) => o.shape.length >= 3);
  const G5_ORNAMENT_KEYS = ["C", "G", "D", "A", "E", "F", "Bb", "Eb", "Ab"];
  function ornamentSignQuestion(rng) {
    const o = pick(rng, REALISED_ORNAMENTS);
    const key = pick(rng, G5_ORNAMENT_KEYS);
    const sig = M.keySignature(key, "major");
    const main = stepInKey(M.spelled("E", 0, 4), rng.int(0, 7), sig);
    const played = realise(o, main, sig);
    const k = `${keyName(key)} major`;
    if (rng.bool()) {
      const written = played.map((n, i) => Object.assign({}, n, { duration: i === played.length - 1 ? "q" : "16" }));
      const spec = { clef: "treble", keySignature: sig, notes: written, beams: [[0, played.length - 2]] };
      return {
        prompt: `In <b>${k}</b>, this ornament is written out in full. Which ornament sign does it stand for?` + staffBlock(spec),
        a11yText: a11y(`In ${k}, this ornament is written out in full. Which ornament sign does it stand for?`, spec),
        choices: choices(rng, o.name, ORNAMENTS.map((x) => x.name)),
        answer: o.name,
        explanation: `${noteList(played)} is ${aOrAn(o.name)} <b>${o.name}</b> on ${M.spelledName(main)}: ${o.desc}. A composer writes ${o.looks} instead, and the player takes the upper and lower notes from the key signature.`,
        audio: () => audio().sequence(played, 0.13, 0.16),
      };
    }
    const spec = { clef: "treble", keySignature: sig, notes: [withSign(o, main, sig)] };
    const answer = noteList(played);
    return {
      prompt: `In <b>${k}</b>, which notes does this ornament sign tell the player to play?` + staffBlock(spec),
      a11yText: a11y(`In ${k}, which notes does this ornament sign tell the player to play?`, spec),
      choices: choices(rng, answer, REALISED_ORNAMENTS.map((x) => noteList(realise(x, main, sig)))),
      answer,
      explanation: `The sign is ${aOrAn(o.name)} <b>${o.name}</b> (${o.looks}): ${o.desc}. On ${M.spelledName(main)} in ${k} it plays <b>${answer}</b>, its neighbours taken from the key signature.`,
      audio: () => audio().sequence(played, 0.13, 0.16),
    };
  }

  // === Grade 5 generators ================================================

  // Grade 5 caps at six sharps/flats, so both key pools exclude the 7-accidental
  // extremes (C#/Cb major, A#/Ab minor) that M.MAJOR_SIGNATURES also carries.
  const ALL_MAJOR_KEYS = Object.keys(M.MAJOR_SIGNATURES).filter((k) => Math.abs(M.MAJOR_SIGNATURES[k]) <= 6);
  const ALL_MINOR_KEYS = ["A", "E", "B", "F#", "C#", "G#", "D#", "D", "G", "C", "F", "Bb", "Eb"];

  // Key identification, both directions, all keys to 6 sharps/flats.
  function keyIdQuestion(rng) {
    const mode = rng.bool() ? "major" : "minor";
    const keys = mode === "major" ? ALL_MAJOR_KEYS : ALL_MINOR_KEYS;
    const key = pick(rng, keys);
    if (rng.bool()) return readKeySignatureQuestion(rng, key, mode, keys);
    const sig = M.keySignature(key, mode);
    const sigText = sig.count === 0 ? "no sharps or flats" : sigCount(sig);
    const sigSpec = { clef: "treble", keySignature: sig };
    const distract = ["none", "1 sharp", "2 sharps", "3 sharps", "4 sharps", "5 sharps", "6 sharps", "1 flat", "2 flats", "3 flats", "4 flats", "5 flats", "6 flats"];
    return {
      prompt: `What is the key signature of <b>${key} ${mode}</b>?`,
      ...keysigChoices(rng, key, mode, distract),
      explanation: (`${key} ${mode} has <b>${sigText}</b>.` + (mode === "minor" ? ` It shares the signature of its relative major, ${M.relativeMajorOf(key)} major.` : "")) + staffBlock(sigSpec),
    };
  }

  // Full interval identification including augmented/diminished, from natural-ish
  // roots so spellings stay sane. The qualities come from constructing the upper
  // note with M.transpose, then re-deriving the name with M.interval.
  const G5_INTERVALS = [
    [2, "minor"], [2, "major"], [3, "minor"], [3, "major"],
    [4, "perfect"], [4, "augmented"], [5, "diminished"], [5, "perfect"],
    [6, "minor"], [6, "major"], [7, "minor"], [7, "major"], [8, "perfect"],
  ];
  // Simple intervals sit on a root in octave 4; compound ones start lower so
  // the upper note stays inside the treble editor's range.
  const G5_COMPOUND_ROOTS = ["A", "A#", "Bb", "B"].map((n) => [n, 3]).concat(["C", "C#", "Db", "D", "D#", "Eb"].map((n) => [n, 4]));
  const G5_COMPOUND_BUILDS = [
    [9, "minor"], [9, "major"], [10, "minor"], [10, "major"], [11, "perfect"], [12, "perfect"], [13, "minor"], [13, "major"],
  ];
  function buildG5IntervalQuestion(rng) {
    const compound = rng.bool(0.4);
    const [num, qual] = pick(rng, compound ? G5_COMPOUND_BUILDS : G5_INTERVALS);
    const root = compound
      ? M.parseSpelled(...pick(rng, G5_COMPOUND_ROOTS))
      : M.spelled(pick(rng, M.LETTERS), pick(rng, [-1, 0, 0, 1]), 4);
    return buildIntervalQ(rng, root, M.transpose(root, num, qual));
  }

  function intervalQualityQuestion(rng) {
    const root = M.parseSpelled(pick(rng, M.LETTERS), 4);
    const [num, qual] = pick(rng, G5_INTERVALS);
    const top = M.transpose(root, num, qual);
    const iv = M.interval(root, top);
    const spec = { clef: "treble", notes: [root, top] };
    return {
      prompt: `Name this interval (number <i>and</i> quality) from <b>${M.spelledName(root)}</b> up to <b>${M.spelledName(top)}</b>.` + staffBlock(spec),
      a11yText: a11y(`Name the interval from ${M.spelledName(root, { unicode: false })} up to ${M.spelledName(top, { unicode: false })}.`, spec),
      choices: choices(rng, iv.name, INTERVAL_NAME_POOL),
      answer: iv.name,
      explanation: `${M.spelledName(root)} up to ${M.spelledName(top)} is ${iv.number} letter names and ${M.semitoneCount(iv.semitones)} - ${aOrAn(iv.name)} <b>${iv.name}</b>. ${intervalContrast(iv)}`,
      audio: () => audio().sequence([root, top]),
      meta: { type: "interval", number: iv.number, quality: iv.quality },
    };
  }

  // Compound intervals (greater than an octave).
  function compoundIntervalQuestion(rng) {
    const root = M.parseSpelled(pick(rng, ["C", "D", "E", "F", "G"]), 3);
    const [num, qual] = pick(rng, [[2, "major"], [3, "major"], [3, "minor"], [6, "major"], [7, "minor"]]);
    const top = M.transpose(root, num + 7, qual); // an octave higher
    const iv = M.interval(root, top);
    const simple = M.interval(root, M.transpose(root, num, qual));
    const spec = { clef: "treble", notes: [root, top] };
    return {
      prompt: `This interval is larger than an octave. Name it (as a compound interval) from <b>${M.spelledName(root)}</b> up to <b>${M.spelledName(top)}</b>.` + staffBlock(spec),
      a11yText: a11y(`Name this compound interval from ${M.spelledName(root, { unicode: false })} up to ${M.spelledName(top, { unicode: false })}.`, spec),
      choices: choices(rng, iv.name, [
        simple.name, "major 9th", "minor 9th", "major 10th", "minor 10th", "perfect 11th", "perfect 12th", "major 13th",
      ]),
      answer: iv.name,
      explanation: `It spans ${iv.number} letter names - ${aOrAn(iv.name)} <b>${iv.name}</b>. Reduce it by an octave (7 letter names) and you get its simple form, ${aOrAn(simple.name)} <b>${simple.name}</b>.`,
      audio: () => audio().sequence([root, top]),
      meta: { type: "interval", number: iv.number, quality: iv.quality },
    };
  }

  // Interval inversion.
  function intervalInversionQuestion(rng) {
    const [num, qual] = pick(rng, G5_INTERVALS.filter(([n]) => n >= 2 && n <= 7));
    const original = qual + " " + M.ordinal(num);
    const inv = M.invertInterval(num, qual);
    // Concrete example rooted on C for the explanation staff.
    const exLow = M.parseSpelled("C", 4);
    const exHigh = M.transpose(exLow, num, qual);
    const exInvHigh = M.transpose(exHigh, inv.number, inv.quality);
    const spec1 = { clef: "treble", notes: [exLow, exHigh], label: `${original}: C up to ${M.spelledName(exHigh)}` };
    const spec2 = { clef: "treble", notes: [exHigh, exInvHigh], label: `${inv.name}: ${M.spelledName(exHigh)} up to ${M.spelledName(exInvHigh)}` };
    const qualityRule = qual === inv.quality
      ? [`a ${qual} interval stays ${qual}`, "A perfect interval and its inversion together fill the octave exactly, so neither gains or loses a semitone."]
      : [`the quality flips (${qual} becomes ${inv.quality})`, "Quality flips because inverting turns a major interval's extra semitone into a deficit, and vice versa."];
    return {
      prompt: `What is the <b>inversion</b> of ${aOrAn(original)} <b>${original}</b>?`,
      choices: choices(rng, inv.name, INTERVAL_NAME_POOL),
      answer: inv.name,
      explanation: `Invert ${aOrAn(original)} ${original} and you get ${aOrAn(inv.name)} <b>${inv.name}</b>: the numbers add up to 9 (${num} + ${inv.number}), and ${qualityRule[0]}. The sum-to-9 rule follows from the octave: both intervals together span 8 letter-names (C to C), but the shared boundary note is counted in both, so ${num} + ${inv.number} = 8 + 1 = 9. ${qualityRule[1]}`
        + `<div style="display:flex;gap:12px;align-items:flex-start;flex-wrap:wrap;margin-top:10px">`
        + `<div><div class="muted" style="font-size:.82rem;margin-bottom:2px">${original}</div>${staffBlock(spec1)}</div>`
        + `<div><div class="muted" style="font-size:.82rem;margin-bottom:2px">inverted → ${inv.name}</div>${staffBlock(spec2)}</div>`
        + `</div>`,
      meta: { type: "interval", number: inv.number, quality: inv.quality },
    };
  }

  // Chord identification by Roman numeral + inversion, degrees I/ii/IV/V.
  const G5_CHORD_KEYS = ["C", "G", "D", "F", "Bb", "A", "Eb"];
  const INV_SUFFIX = ["", ", first inversion", ", second inversion"];
  function chordIdQuestion(rng) {
    const key = pick(rng, G5_CHORD_KEYS);
    const degree = pick(rng, [1, 2, 4, 5]);
    const inv = pick(rng, [0, 1, 2]);
    const notes = M.triad(key, "major", degree, inv);
    const correct = ROMAN[degree] + INV_SUFFIX[inv];
    const distractors = [];
    [1, 2, 4, 5].forEach((d) => [0, 1, 2].forEach((iv) => distractors.push(ROMAN[d] + INV_SUFFIX[iv])));
    const spec = { clef: "treble", keySignature: M.keySignature(key, "major"), notes: [notes] };
    const bass = M.spelledName(notes[0]);
    const bassDegree = ((degree - 1 + [0, 2, 4][inv]) % 7) + 1;
    const tagged = [[ROMAN[degree] + INV_SUFFIX[(inv + 1) % 3], "inversion-bass"]];
    if (inv > 0 && ROMAN[bassDegree] && distractors.includes(ROMAN[bassDegree])) tagged.unshift([ROMAN[bassDegree], "root-vs-bass"]);
    const { choices: list, distractors: tags } = taggedChoices(rng, correct, tagged, distractors);
    return {
      prompt: `In <b>${key} major</b>, name this chord by Roman numeral and inversion.` + staffBlock(spec),
      a11yText: a11y(`In ${key} major, name this chord by Roman numeral and inversion.`, spec),
      choices: list,
      answer: correct,
      meta: { type: "chordId", numeral: ROMAN[degree], inversion: inv, bassNumeral: ROMAN[bassDegree] || null, distractors: tags },
      explanation: `It is the triad on degree ${degree} (<b>${ROMAN[degree]}</b>) with <b>${bass}</b> in the bass - so <b>${correct}</b>.`,
      audio: () => audio().chord(notes),
    };
  }

  // Cadence identification from the two chords given.
  const CADENCES = [
    { name: "perfect", prog: [5, 1], why: "V to I - the strongest, most final close", nameNote: "Called 'perfect' because it ends on the tonic (I) approached from the dominant (V) - the most conclusive close available. Its strongest form, and the one written-theory questions use, has both chords in root position; inverting either chord weakens the close but it is still a perfect cadence." },
    { name: "plagal", prog: [4, 1], why: "IV to I - the gentle 'Amen' close", nameNote: "Called 'plagal' from Greek <i>plagios</i> (oblique) - it was the standard 'Amen' cadence in church music, approaching the tonic from the subdominant below rather than the dominant above, so it feels quieter and less forceful." },
    { name: "imperfect", prog: [1, 5], why: "ends ON chord V - it sounds unfinished, expecting more", nameNote: "Called 'imperfect' because ending on V is the opposite of landing on the tonic - it leaves the music hanging, waiting for a reply." },
    { name: "interrupted", prog: [5, 6], why: "V leads not to I but to vi - the expected resolution is 'interrupted'", nameNote: "Called 'interrupted' because the ear expects V to resolve to I, but instead it goes to vi - the expected cadence is cut short." },
  ];
  const CADENCE_KEYS = ["C", "G", "D", "F"];
  const INTERRUPTED = CADENCES.find((c) => c.name === "interrupted");
  const G5_CADENCES = CADENCES.filter((c) => c !== INTERRUPTED);
  const BEYOND_G5 = '<span class="pill outline">Beyond Grade 5</span> ';
  function cadenceQuestion(rng, c, pool) {
    const key = pick(rng, CADENCE_KEYS);
    // Imperfect cadences can end on V from I, ii, or IV; vary the starting chord.
    const prog = (c.name === "imperfect") ? [pick(rng, [1, 2, 4]), 5] : c.prog;
    const chord1 = M.triad(key, "major", prog[0], 0);
    const chord2 = M.triad(key, "major", prog[1], 0);
    const spec = { clef: "treble", keySignature: M.keySignature(key, "major"), notes: [chord1, chord2] };
    const ROMAN1 = { 1: "I", 2: "ii", 4: "IV", 5: "V" };
    const r1 = ROMAN1[prog[0]] || String(prog[0]);
    const r2 = prog[1] === 1 ? "I" : prog[1] === 5 ? "V" : "vi";
    return {
      prompt: `In <b>${key} major</b>, which cadence is this?` + staffBlock(spec),
      a11yText: a11y(`In ${key} major, identify this cadence.`, spec),
      choices: choices(rng, c.name, pool.map((x) => x.name)),
      answer: c.name,
      meta: { type: "cadence" },
      explanation: `${r1} - ${r2} is ${aOrAn(c.name)} <b>${c.name} cadence</b>: ${c.why}. ${c.nameNote}`,
      audio: () => audio().events(resolving(chord1, chord2)),
    };
  }
  function g5CadenceQuestion(rng) {
    return cadenceQuestion(rng, pick(rng, G5_CADENCES), G5_CADENCES);
  }
  function beyondGrade5(q) {
    q.prompt = BEYOND_G5 + q.prompt;
    return q;
  }
  function interruptedCadenceQuestion(rng) {
    const target = rng.bool() ? INTERRUPTED : pick(rng, G5_CADENCES);
    return beyondGrade5(cadenceQuestion(rng, target, CADENCES));
  }

  // Choosing chords for the last two melody notes of a phrase (C, G, D, F
  // major). Any cadence a Grade 5 answer may use can be the target. The
  // distractors are only pairs that cannot harmonise the melody, so no other
  // valid answer is ever on offer.
  const TRIAD_DEGREES = { 1: [1, 3, 5], 2: [2, 4, 6], 4: [4, 6, 1], 5: [5, 7, 2] };
  const CADENCE_PAIRS = [
    { chords: [5, 1], name: "perfect" }, { chords: [4, 1], name: "plagal" },
    { chords: [1, 5], name: "imperfect" }, { chords: [2, 5], name: "imperfect" }, { chords: [4, 5], name: "imperfect" },
  ];
  const CHORD_PAIRS = [1, 2, 4, 5].flatMap((a) => [1, 2, 4, 5].filter((b) => b !== a).map((b) => [a, b]));
  const harmonises = (pair, mel) => TRIAD_DEGREES[pair[0]].includes(mel[0]) && TRIAD_DEGREES[pair[1]].includes(mel[1]);
  const CADENCE_HARMONY_KEYS = ["C", "G", "D", "F"];
  const pairLabel = (pair) => pair.map((d) => ROMAN[d]).join(" - ");
  const isCadencePair = (pair) => CADENCE_PAIRS.some((c) => c.chords.join() === pair.join());
  function nearest(note, from) {
    const target = M.spelledToMidi(from);
    const distance = (n) => Math.abs(M.spelledToMidi(n) - target);
    return [-1, 0, 1].map((d) => M.spelled(note.letter, note.accidental, note.octave + d))
      .reduce((a, b) => (distance(b) < distance(a) ? b : a));
  }
  function cadenceHarmonyQuestion(rng) {
    const key = pick(rng, CADENCE_HARMONY_KEYS);
    const c = pick(rng, CADENCE_PAIRS);
    const degs = [pick(rng, TRIAD_DEGREES[c.chords[0]]), pick(rng, TRIAD_DEGREES[c.chords[1]])];
    const sc = M.scale(key, "major");
    const first = sc[degs[0] - 1];
    const mel = [first, nearest(sc[degs[1] - 1], first)];
    const correct = pairLabel(c.chords);
    const fails = CHORD_PAIRS.filter((p) => !harmonises(p, degs));
    const alsoFit = CADENCE_PAIRS.filter((o) => o !== c && harmonises(o.chords, degs)).map((o) => pairLabel(o.chords));
    const spec = { clef: "treble", keySignature: M.keySignature(key, "major"), notes: mel };
    const chord1 = M.triad(key, "major", c.chords[0], 0);
    const chord2 = M.triad(key, "major", c.chords[1], 0);
    const [m1, m2] = mel.map((n) => M.spelledName(n));
    return {
      prompt: `These are the last two notes of a melody in <b>${key} major</b>. Which pair of chords harmonises the cadence?` + staffBlock(spec),
      a11yText: a11y(`The last two melody notes of a phrase in ${key} major: ${M.spelledName(mel[0], { unicode: false })} then ${M.spelledName(mel[1], { unicode: false })}. Choose the chord pair that harmonises the cadence.`, spec),
      choices: tieredChoices(rng, correct, [fails.filter(isCadencePair).map(pairLabel), fails.map(pairLabel)]),
      answer: correct,
      explanation: `${m1} belongs to chord ${ROMAN[c.chords[0]]} and ${m2} to chord ${ROMAN[c.chords[1]]}, so <b>${correct}</b> harmonises both notes and makes ${aOrAn(c.name)} ${c.name} cadence.`
        + (alsoFit.length ? ` ${alsoFit.join(" or ")} would also fit these two notes.` : "")
        + " Each other choice has a chord that does not contain the melody note above it.",
      audio: () => audio().events(resolving(chord1, chord2)),
    };
  }

  const CLEFS = ["treble", "alto", "tenor", "bass"];
  // Four clefs: read a note in treble/bass/alto/tenor.
  const TENOR_NOTES = [["D", 3], ["E", 3], ["F", 3], ["G", 3], ["A", 3], ["B", 3], ["C", 4], ["D", 4], ["E", 4], ["F", 4], ["G", 4]];
  function fourClefQuestion(rng) {
    const clef = pick(rng, CLEFS);
    let entry;
    if (clef === "alto") entry = pick(rng, ALTO_NOTES);
    else if (clef === "tenor") entry = pick(rng, TENOR_NOTES);
    else entry = pick(rng, READ_RANGES[clef]);
    const [letter, octave] = entry;
    const n = M.spelled(letter, 0, octave);
    const spec = { clef, notes: [n], accidentals: "none" };
    const hint = {
      treble: "the second line up is G", bass: "the second line down is F",
      alto: "the middle line is middle C", tenor: "the fourth line up is middle C",
    }[clef];
    return {
      prompt: `Name this note on the <b>${clef} clef</b>:` + staffBlock(spec),
      a11yText: a11y(`Name this note on the ${clef} clef.`, spec),
      ...(() => {
        const { choices: list, meta } = clefReadChoices(rng, clef, letter, octave, CLEFS.filter((c) => c !== clef));
        return { choices: list, meta };
      })(),
      answer: letter,
      explanation: `On the ${clef} clef, ${hint}; this note is <b>${letter}</b> (${letter}${octave}).`,
      audio: () => audio().note(n),
    };
  }

  // Recognise a melody rewritten in another clef at the same pitch or a whole
  // number of octaves away. Positions are diatonic steps (octave * 7 + letter);
  // each clef's middle line anchors the range a melody may use on that stave.
  const CLEF_MIDDLE = { treble: 4 * 7 + 6, alto: 4 * 7, tenor: 3 * 7 + 5, bass: 3 * 7 + 1 };
  const fitsClef = (positions, clef, reach) => positions.every((p) => Math.abs(p - CLEF_MIDDLE[clef]) <= reach);

  // Four diatonic positions moving by steps and skips, starting within `start`
  // of the clef's middle line and turning back before passing `reach`.
  function clefWalk(rng, clef, start, reach) {
    let p = CLEF_MIDDLE[clef] + rng.int(-start, start);
    const positions = [p];
    for (let i = 1; i < 4; i++) {
      const next = p + pick(rng, [-2, -1, 1, 2]);
      p = fitsClef([next], clef, reach) ? next : p - (next - p);
      positions.push(p);
    }
    return positions;
  }
  const OCTAVE_SHIFTS = [
    { steps: -14, label: "two octaves lower" },
    { steps: -7, label: "an octave lower" },
    { steps: 0, label: "at the same pitch" },
    { steps: 7, label: "an octave higher" },
    { steps: 14, label: "two octaves higher" },
  ];
  function clefRewriteQuestion(rng) {
    const from = pick(rng, CLEFS);
    const to = pick(rng, CLEFS.filter((c) => c !== from));
    let positions;
    let shifts;
    // A 4-note walk spans at most 6 steps, so some octave shift always fits.
    do {
      positions = clefWalk(rng, from, 3, 4);
      shifts = OCTAVE_SHIFTS.filter((s) => fitsClef(positions.map((q) => q + s.steps), to, 6));
    } while (!shifts.length);
    const shift = pick(rng, shifts);
    const original = positions.map(M.fromDiatonic);
    const rewritten = positions.map((q) => M.fromDiatonic(q + shift.steps));
    const first = { clef: from, notes: original, accidentals: "none" };
    const second = { clef: to, notes: rewritten, accidentals: "none" };
    return {
      prompt: `The melody in the <b>${from} clef</b> is rewritten in the <b>${to} clef</b>. How does the rewrite compare in pitch?` + staffBlock(first) + staffBlock(second),
      a11yText: `The melody in the ${from} clef is rewritten in the ${to} clef. How does the rewrite compare in pitch? First stave: ${N.describe(first)} Second stave: ${N.describe(second)}`,
      choices: choices(rng, shift.label, OCTAVE_SHIFTS.map((s) => s.label)),
      answer: shift.label,
      explanation: `The first note is <b>${N.noteName(original[0])}</b> in the ${from} clef and <b>${N.noteName(rewritten[0])}</b> in the ${to} clef, so the rewrite sits <b>${shift.label}</b>. Anchor each clef on middle C (C4) to compare: a note can look higher on one stave and still sound lower.`,
      audio: () => audio().sequencePair(original, rewritten),
    };
  }

  // A treble melody around the middle line and a bass-clef version of it: an exact
  // octave lower, at another octave, or an octave lower with one note changed.
  const OCTAVE_REWRITES = OCTAVE_SHIFTS.filter((s) => s.steps <= 0)
    .map((s) => ({ steps: s.steps, label: `the same melody ${s.label}` }))
    .concat([{ steps: -7, changed: true, label: "not the same melody: a note has changed" }]);
  function octaveRewriteQuestion(rng) {
    const positions = clefWalk(rng, "treble", 2, 2);
    const r = pick(rng, OCTAVE_REWRITES);
    const shifted = positions.map((q) => q + r.steps);
    let changed = -1;
    if (r.changed) {
      changed = rng.int(1, 3);
      shifted[changed] += pick(rng, [-1, 1]);
    }
    const melody = positions.map(M.fromDiatonic);
    const rewrite = shifted.map(M.fromDiatonic);
    const treble = { clef: "treble", notes: melody };
    const bass = { clef: "bass", notes: rewrite };
    const names = (ns) => ns.map(N.noteName).join(" ");
    let why;
    if (r.changed) {
      why = `Note ${changed + 1} should be <b>${N.noteName(M.fromDiatonic(positions[changed] - 7))}</b> but is written as ${N.noteName(rewrite[changed])}: an octave transposition keeps every letter name, so one wrong letter means a different melody.`;
    } else {
      why = `${names(melody)} has become ${names(rewrite)}: every letter name is kept and only the octave number moves, so this is <b>${r.label}</b>. Middle C (C4) sits one ledger line above the bass staff and one below the treble staff; use it to compare the two clefs.`;
    }
    return {
      prompt: `The melody on the treble staff is rewritten in the bass clef. What is the rewrite?` + staffBlock(treble) + staffBlock(bass),
      a11yText: `The melody on the treble staff is rewritten in the bass clef. What is the rewrite? First stave: ${N.describe(treble)} Second stave: ${N.describe(bass)}`,
      choices: choices(rng, r.label, OCTAVE_REWRITES.map((x) => x.label)),
      answer: r.label,
      explanation: why,
      audio: () => audio().sequencePair(melody, rewrite),
      meta: { type: "transpose" },
    };
  }

  // Transposing instruments (Bb, A, F): written <-> sounding pitch.
  const TRANSPOSERS = [
    { name: "B♭ clarinet", number: 2, quality: "major", semis: -2, blurb: "sounds a major 2nd lower than written" },
    { name: "B♭ trumpet", number: 2, quality: "major", semis: -2, blurb: "sounds a major 2nd lower than written" },
    { name: "clarinet in A", number: 3, quality: "minor", semis: -3, blurb: "sounds a minor 3rd lower than written" },
    { name: "horn in F", number: 5, quality: "perfect", semis: -7, blurb: "sounds a perfect 5th lower than written" },
    { name: "cor anglais", number: 5, quality: "perfect", semis: -7, blurb: "sounds a perfect 5th lower than written (in F)" },
  ];
  function transposeInstrumentQuestion(rng) {
    const inst = pick(rng, TRANSPOSERS);
    const concert = M.parseSpelled(pick(rng, ["C", "D", "E", "F", "G", "A", "Bb", "Eb"]), 4);
    // Written pitch is the interval ABOVE concert (sound is below written).
    const written = M.transpose(concert, inst.number, inst.quality, +1);
    const pool = ["C", "D", "E", "F", "G", "A", "B", "Bb", "Eb", "F#", "Ab", "Db"];
    return {
      prompt: `A <b>${inst.name}</b> ${inst.blurb}. To sound concert <b>${M.spelledName(concert)}</b>, what note must be <i>written</i> for the player?`,
      ...(() => {
        const wrongWay = poolPitch(pool, M.transpose(concert, inst.number, inst.quality, -1));
        const { choices: list, distractors } = taggedChoices(rng, M.spelledName(written), wrongWay ? [[wrongWay, "transposer-direction"]] : [], pool,
          { key: (n) => M.spelledToMidi(M.parseSpelled(n)) % 12 });
        return { choices: list, meta: { type: "transposer", instrument: inst.name, concert: M.spelledName(concert, { unicode: false }), number: inst.number, quality: inst.quality, distractors } };
      })(),
      answer: M.spelledName(written),
      explanation: `Since the instrument sounds lower than written, you write <i>higher</i> by the same interval: a ${inst.quality} ${M.ordinal(inst.number)} above ${M.spelledName(concert)} is <b>${M.spelledName(written)}</b>. Transposing instruments exist because 18th-century horns and trumpets were built for a single key and changed key by swapping crooks (extra lengths of tubing), while clarinettists switched between instruments in C, B♭ and A. Either way the fingering for a written note stayed the same, and when valves and keywork arrived, the notation convention stayed too.`,
    };
  }

  // Transpose a single note up/down by a named interval.
  function transposeIntervalQuestion(rng) {
    const root = M.parseSpelled(pick(rng, ["C", "D", "E", "F", "G", "A", "Bb", "Eb"]), 4);
    const [num, qual] = pick(rng, [[2, "major"], [3, "minor"], [3, "major"], [4, "perfect"], [5, "perfect"], [6, "major"]]);
    const dir = rng.bool() ? 1 : -1;
    const result = M.transpose(root, num, qual, dir);
    const word = dir === 1 ? "up" : "down";
    const pool = ["C", "D", "E", "F", "G", "A", "B", "Bb", "Eb", "Ab", "Db", "F#", "C#", "G#"];
    // Show the two notes in ascending order so the staff reads naturally.
    const [lo, hi] = dir === 1 ? [root, result] : [result, root];
    const spec = { clef: "treble", notes: [lo, hi] };
    return {
      prompt: `Transpose <b>${M.spelledName(root)}</b> <b>${word}</b> by ${aOrAn(qual)} <b>${qual} ${M.ordinal(num)}</b>. What is the new note?`,
      choices: choices(rng, M.spelledName(result), pool, 4, { excludeEnharmonic: true }),
      answer: M.spelledName(result),
      explanation: `A ${qual} ${M.ordinal(num)} ${word} from ${M.spelledName(root)} is <b>${M.spelledName(result)}</b> - count ${num} letter names ${word}, then adjust the accidental for the exact quality.` + staffBlock(spec),
    };
  }

  // Performance terms. `cat` is the job a term does, `lang` its language.
  // Terms sharing a `same` group (one name or several) mean (nearly) the same thing, so one is never
  // offered as a wrong answer for another. `pace` and `loud` rank tempo words
  // and dynamic marks for "which is the slowest/quietest" questions; terms of
  // equal rank are never set against each other. `note` is the word itself:
  // what it literally means and how it differs from its neighbours.
  const TERMS = [
    // Tempo (Italian), broadly slow -> fast.
    { term: "Grave", lang: "It.", meaning: "very slow and solemn", cat: "tempo", same: "slow", pace: 1,
      note: "Literally 'heavy' or 'serious' (Latin <i>gravis</i>, as in 'gravity'): the weight matters as much as the speed." },
    { term: "Largo", lang: "It.", meaning: "broad and very slow", cat: "tempo", same: "broad", pace: 1,
      note: "Literally 'broad' or 'wide': slow with breadth and dignity. <i>Larghetto</i>, 'a little broad', is not quite as slow." },
    { term: "Larghetto", lang: "It.", meaning: "rather slow, not as slow as largo", cat: "tempo", pace: 1,
      note: "<i>Largo</i> plus the diminutive '-etto' ('little'): a little broad, so a little less slow than Largo." },
    { term: "Lento", lang: "It.", meaning: "slow", cat: "tempo", same: "slow", pace: 1,
      note: "From Latin <i>lentus</i>, 'sluggish': a plain statement of speed with no mood attached, unlike Grave or Largo." },
    { term: "Adagio", lang: "It.", meaning: "slow, at ease", cat: "tempo", same: "slow", pace: 1,
      note: "From <i>ad agio</i>, 'at ease': slow but unhurried and comfortable rather than heavy." },
    { term: "Andante", lang: "It.", meaning: "at a walking pace", cat: "tempo", pace: 2,
      note: "Literally 'going', from <i>andare</i>, to go or walk: a steady walking speed, neither slow nor fast." },
    { term: "Andantino", lang: "It.", meaning: "slightly faster than andante", cat: "tempo",
      note: "<i>Andante</i> plus the diminutive '-ino': 'a little andante'. Composers once disagreed whether that meant faster or slower; it is now read as slightly faster." },
    { term: "Moderato", lang: "It.", meaning: "at a moderate speed", cat: "tempo", same: "moderate", pace: 3,
      note: "'Moderate', 'restrained': the middle of the tempo range. It also qualifies other words, as in <i>Allegro moderato</i>, a restrained Allegro." },
    { term: "Allegretto", lang: "It.", meaning: "fairly quick, slower than allegro", cat: "tempo", pace: 4,
      note: "<i>Allegro</i> plus the diminutive '-etto': 'a little allegro', so quick but lighter and slower than Allegro." },
    { term: "Allegro", lang: "It.", meaning: "quick and cheerful", cat: "tempo", same: ["fast", "cheerful"], pace: 5,
      note: "Literally 'cheerful' or 'merry'. The speed meaning grew out of the mood: lively music goes quickly." },
    { term: "Vivace", lang: "It.", meaning: "lively and brisk", cat: "tempo", same: "lively", pace: 5,
      note: "'Lively', from the root of 'vivid' and 'vital': as much about spirit as speed, and at least as quick as Allegro." },
    { term: "Presto", lang: "It.", meaning: "very fast", cat: "tempo", pace: 6,
      note: "'Quickly' or 'at once' (the conjuror's 'hey presto'): faster than Allegro." },
    { term: "Prestissimo", lang: "It.", meaning: "as fast as possible", cat: "tempo", pace: 7,
      note: "<i>Presto</i> with the superlative '-issimo' ('most'), the same ending as <i>pianissimo</i> and <i>fortissimo</i>." },
    // Changing the tempo.
    { term: "Accelerando (accel.)", lang: "It.", meaning: "gradually getting faster", cat: "tempochange", same: "faster",
      note: "From Latin <i>celer</i>, 'swift', the root of 'accelerate'. It is gradual; <i>più mosso</i> is faster at once." },
    { term: "Ritardando (rit.)", lang: "It.", meaning: "gradually getting slower", cat: "tempochange", same: "slower",
      note: "'Delaying', the root of 'retard'. It is gradual: <i>ritenuto</i>, which also shortens to <i>rit.</i>, slows at once." },
    { term: "Rallentando (rall.)", lang: "It.", meaning: "gradually slowing down", cat: "tempochange", same: "slower",
      note: "'Slackening', as a rope goes slack. In practice the same instruction as <i>ritardando</i>." },
    { term: "Ritenuto (riten.)", lang: "It.", meaning: "held back, immediately slower", cat: "tempochange", same: "slower-now",
      note: "'Held back', from <i>ritenere</i>, to hold back. The slowing is immediate, not gradual: that is the difference from <i>ritardando</i>." },
    { term: "Allargando", lang: "It.", meaning: "broadening, slower and often louder", cat: "tempochange", same: "broad",
      note: "From <i>largo</i>, 'broad': the music widens as well as slows, usually at a climax. <i>Rallentando</i> only slows." },
    { term: "Stringendo", lang: "It.", meaning: "pressing on, getting faster", cat: "tempochange", same: "faster",
      note: "'Tightening' or 'squeezing' (<i>stringere</i>): like <i>accelerando</i> but with a sense of rising tension." },
    { term: "Rubato", lang: "It.", meaning: "with flexible, expressive timing", cat: "tempochange",
      note: "Short for <i>tempo rubato</i>, 'stolen time' (<i>rubare</i>, to rob): time taken from some notes is given to others, so the pulse bends without losing its place." },
    { term: "A tempo", lang: "It.", meaning: "return to the original speed", cat: "tempochange", same: "return",
      note: "'In time': it cancels a <i>rit.</i>, <i>rall.</i> or <i>accel.</i> and restores the speed that came before it." },
    { term: "Meno mosso", lang: "It.", meaning: "less movement, slower", cat: "tempochange", same: "slower-now",
      note: "<i>Meno</i> 'less' plus <i>mosso</i> 'moved': a new, slower speed at once, not a gradual slowing." },
    { term: "Più mosso", lang: "It.", meaning: "more movement, faster", cat: "tempochange",
      note: "<i>Più</i> 'more' plus <i>mosso</i> 'moved': a new, faster speed at once, unlike the gradual <i>accelerando</i>." },
    // Dynamics.
    { term: "pp (pianissimo)", glyph: "pianissimo", lang: "It.", meaning: "very quiet", cat: "dynamics", loud: 1,
      note: "<i>Piano</i> with the superlative '-issimo': 'most quiet'." },
    { term: "p (piano)", glyph: "piano", lang: "It.", meaning: "quiet", cat: "dynamics", loud: 2,
      note: "'Soft' or 'level'. The instrument's full name, <i>pianoforte</i> ('soft-loud'), boasted that unlike the harpsichord it could play both." },
    { term: "mp (mezzo-piano)", glyph: "mezzo-piano", lang: "It.", meaning: "moderately quiet", cat: "dynamics", loud: 3,
      note: "<i>Mezzo</i> means 'half': half-quiet, a shade louder than <i>p</i>." },
    { term: "mf (mezzo-forte)", glyph: "mezzo-forte", lang: "It.", meaning: "moderately loud", cat: "dynamics", loud: 4,
      note: "'Half-loud': a shade quieter than <i>f</i>, and the everyday middle dynamic." },
    { term: "f (forte)", glyph: "forte", lang: "It.", meaning: "loud", cat: "dynamics", loud: 5,
      note: "Literally 'strong', as in 'fortress' and 'fortify'." },
    { term: "ff (fortissimo)", glyph: "fortissimo", lang: "It.", meaning: "very loud", cat: "dynamics", loud: 6,
      note: "<i>Forte</i> with the superlative '-issimo': 'most loud'." },
    { term: "Crescendo (cresc.)", glyph: "crescendo hairpin", lang: "It.", meaning: "gradually getting louder", cat: "dynamics",
      note: "'Growing', the root of 'crescent', the growing moon. In music it is the growing, not the climax it leads to. An opening hairpin (&lt;) says the same." },
    { term: "Diminuendo (dim.)", glyph: "diminuendo hairpin", lang: "It.", meaning: "gradually getting quieter", cat: "dynamics", same: "quieter",
      note: "'Diminishing'. <i>Decrescendo</i> means the same, and a closing hairpin (&gt;) shows it as a sign." },
    { term: "sfz (sforzando)", glyph: "sforzando", lang: "It.", meaning: "a sudden strong accent", cat: "dynamics",
      note: "'Forcing': one note or chord is forced out, then the music returns to its surrounding level." },
    { term: "fp (fortepiano)", glyph: "fortepiano", lang: "It.", meaning: "loud, then immediately quiet", cat: "dynamics",
      note: "<i>Forte</i> then <i>piano</i> in one breath: strike loud and drop at once, unlike a gradual <i>diminuendo</i>." },
    { term: "Calando", lang: "It.", meaning: "getting quieter and slower", cat: "dynamics", same: "quieter",
      note: "'Lowering' or 'sinking': quieter and slower together, where <i>diminuendo</i> changes only the volume." },
    { term: "Morendo", lang: "It.", meaning: "dying away", cat: "dynamics", same: "quieter",
      note: "Literally 'dying' (<i>morire</i>, to die): fading, usually slowing too, as if the music runs out of breath." },
    { term: "Smorzando (smorz.)", lang: "It.", meaning: "dying away in tone and speed", cat: "dynamics", same: "quieter",
      note: "'Extinguishing' or 'damping', as a flame is put out: tone and speed both fade." },
    { term: "Perdendosi", lang: "It.", meaning: "fading away to nothing", cat: "dynamics", same: "quieter",
      note: "'Losing itself': the sound fades until it is lost." },
    // Articulation & touch.
    { term: "Legato", lang: "It.", meaning: "smoothly, notes connected", cat: "articulation",
      note: "'Bound' or 'tied together' (<i>legare</i>, to bind, as in 'ligament'): each note joins the next with no gap." },
    { term: "Staccato", glyph: "staccato", lang: "It.", meaning: "short and detached", cat: "articulation",
      note: "'Detached' (<i>staccare</i>, to detach): the opposite of legato. Written as a dot above or below the note." },
    { term: "Staccatissimo", glyph: "staccatissimo", lang: "It.", meaning: "very short and detached", cat: "articulation",
      note: "<i>Staccato</i> with the superlative '-issimo': shorter still, written as a small wedge." },
    { term: "Tenuto (ten.)", glyph: "tenuto", lang: "It.", meaning: "held for its full value", cat: "articulation", same: "held",
      note: "'Held' (<i>tenere</i>, to hold): give the note its whole length, often with slight weight. Written as a short line." },
    { term: "Marcato", glyph: "marcato", lang: "It.", meaning: "marked and accented", cat: "articulation",
      note: "'Marked': every note stands out. As a sign (^) it is a stronger accent than &gt;." },
    { term: "Pizzicato (pizz.)", lang: "It.", meaning: "plucked (strings)", cat: "articulation",
      note: "'Pinched' (<i>pizzicare</i>, to pinch): string players pluck with a finger instead of bowing. <i>Arco</i> cancels it." },
    { term: "Arco", lang: "It.", meaning: "with the bow (strings)", cat: "articulation",
      note: "Literally 'bow', the same word as an archer's bow and an architectural arch: it cancels <i>pizzicato</i>." },
    // Expression & mood.
    { term: "Dolce", lang: "It.", meaning: "sweetly", cat: "expression", same: "sweet",
      note: "'Sweet', the root of 'dulcet': a soft, gentle tone rather than a speed or a volume." },
    { term: "Cantabile", lang: "It.", meaning: "in a singing style", cat: "expression",
      note: "From <i>cantare</i>, to sing: shape the line as a singer would, smoothly and with the melody to the fore." },
    { term: "Espressivo (espress.)", lang: "It.", meaning: "expressively", cat: "expression", same: "expressive",
      note: "'Expressive': play with feeling, letting the line speak more than it would plainly." },
    { term: "Grazioso", lang: "It.", meaning: "gracefully", cat: "expression",
      note: "'Graceful', from <i>grazia</i>, grace: light and elegant." },
    { term: "Maestoso", lang: "It.", meaning: "majestically", cat: "expression",
      note: "From <i>maestà</i>, majesty: stately and dignified, so rarely fast." },
    { term: "Con brio", lang: "It.", meaning: "with vigour and spirit", cat: "expression", same: "vigour",
      note: "<i>Brio</i> is fire or spirit; Beethoven's favourite marking, as in <i>Allegro con brio</i>." },
    { term: "Con moto", lang: "It.", meaning: "with movement", cat: "expression", same: "moving",
      note: "<i>Moto</i> is motion: keep the music moving, usually a little faster than the word before it suggests." },
    { term: "Tranquillo", lang: "It.", meaning: "calmly", cat: "expression", same: "calm",
      note: "'Tranquil': calm and unhurried." },
    { term: "Agitato", lang: "It.", meaning: "agitated and restless", cat: "expression",
      note: "'Agitated' or 'stirred up': restless and urgent." },
    { term: "Giocoso", lang: "It.", meaning: "playfully", cat: "expression",
      note: "From <i>gioco</i>, game, the same root as 'jocular' and 'joke'." },
    { term: "Sotto voce", lang: "It.", meaning: "in an undertone, hushed", cat: "expression",
      note: "Literally 'under the voice': hushed, as if spoken aside." },
    { term: "Sostenuto", lang: "It.", meaning: "sustained", cat: "expression", same: "held",
      note: "'Sustained' (<i>sostenere</i>, to sustain): hold the tone, often with a slight holding back of speed." },
    { term: "Simile (sim.)", lang: "It.", meaning: "continue in the same manner", cat: "expression",
      note: "'Similar': carry on the articulation or pedalling just marked, so it need not be written on every note." },
    // Navigation / structure.
    { term: "Da capo (D.C.)", glyph: "da capo", lang: "It.", meaning: "from the beginning", cat: "navigation",
      note: "Literally 'from the head': go back to the top of the piece, often <i>al Fine</i>, as far as <i>Fine</i>." },
    { term: "Dal segno (D.S.)", glyph: "dal segno", lang: "It.", meaning: "from the sign", cat: "navigation",
      note: `'From the sign': go back to the ${N.glyph("segno")} sign, not to the beginning.` },
    { term: "Fine", lang: "It.", meaning: "the end", cat: "navigation",
      note: "'End', as in 'finish': after a D.C. or D.S., stop here." },
    { term: "Coda", glyph: "coda", lang: "It.", meaning: "a closing section", cat: "navigation",
      note: "Literally 'tail': a section added after the main structure to round the piece off." },
    { term: "Fermata (pause)", glyph: "fermata", lang: "It.", meaning: "hold the note or rest longer than written", cat: "navigation",
      note: "'Stop' (<i>fermare</i>, to stop): the performer decides how long. In concertos it once marked where the soloist improvised a cadenza." },
    { term: "Tacet", lang: "Lat.", meaning: "silent, do not play", cat: "navigation",
      note: "Latin for 'it is silent': the part rests for a whole movement or section." },
    // Qualifying words, which modify the terms around them.
    { term: "Molto", lang: "It.", meaning: "very, much", cat: "qualifier", same: "very", lvl: 1,
      note: "As in <i>molto rit.</i>, 'much slower'. Related to Latin <i>multus</i>, 'many', as in 'multiply'." },
    { term: "Poco", lang: "It.", meaning: "a little", cat: "qualifier", same: "little", lvl: 1,
      note: "As in <i>poco rit.</i>, 'slightly slower'. <i>Poco a poco</i> means 'little by little'." },
    { term: "Con", lang: "It.", meaning: "with", cat: "qualifier", same: "with", lvl: 2,
      note: "As in <i>con moto</i>, 'with movement'. It often combines with the article: <i>col</i>, <i>colla</i>." },
    { term: "Senza", lang: "It.", meaning: "without", cat: "qualifier", same: "without", lvl: 2,
      note: "As in <i>senza rit.</i>, 'without slowing'. The opposite of <i>con</i>." },
    { term: "Più", lang: "It.", meaning: "more", cat: "qualifier", same: "more", lvl: 2,
      note: "As in <i>più forte</i>, 'louder'. Latin <i>plus</i>, the same root as French <i>plus</i>." },
    { term: "Meno", lang: "It.", meaning: "less", cat: "qualifier", same: "less", lvl: 2,
      note: "As in <i>meno mosso</i>, 'less movement', slower. Latin <i>minus</i>." },
    { term: "Sempre", lang: "It.", meaning: "always", cat: "qualifier", same: "always", lvl: 2,
      note: "As in <i>sempre legato</i>, 'smooth throughout': the instruction lasts until something cancels it." },
    { term: "Ma non troppo", lang: "It.", meaning: "but not too much", cat: "qualifier", lvl: 2,
      note: "<i>Ma</i> 'but', <i>non</i> 'not', <i>troppo</i> 'too much': <i>Allegro ma non troppo</i> is quick, but not too quick." },
    { term: "Subito", lang: "It.", meaning: "suddenly, at once", cat: "qualifier", lvl: 3,
      note: "As in <i>subito p</i>, quiet at once with no diminuendo. Related to English 'sudden'." },
    { term: "Assai", lang: "It.", meaning: "very", cat: "qualifier", same: "very", lvl: 3,
      note: "As in <i>Allegro assai</i>, very quick. Related to French <i>assez</i>, which instead means 'rather' or 'enough'." },
    { term: "Quasi", lang: "It.", meaning: "as if, almost", cat: "qualifier", lvl: 3,
      note: "As in <i>quasi recitativo</i>, 'like a recitative'. The same Latin word English borrowed in 'quasi-'." },
    // French.
    { term: "Lent", lang: "Fr.", meaning: "slow", cat: "tempo", same: "slow",
      note: "From Latin <i>lentus</i>, the same root as Italian <i>lento</i>." },
    { term: "Modéré", lang: "Fr.", meaning: "at a moderate speed", cat: "tempo", same: "moderate",
      note: "French for <i>moderato</i>." },
    { term: "Vite", lang: "Fr.", meaning: "quick", cat: "tempo", same: "fast",
      note: "The everyday French word for 'quickly'." },
    { term: "Vif", lang: "Fr.", meaning: "lively", cat: "tempo", same: "lively",
      note: "'Lively' or 'alive', from the same Latin root as Italian <i>vivace</i>." },
    { term: "Animé", lang: "Fr.", meaning: "animated", cat: "tempochange", same: "lively",
      note: "From Latin <i>anima</i>, 'breath' or 'soul': with more life, often a little faster." },
    { term: "Cédez", lang: "Fr.", meaning: "yield, relax the speed", cat: "tempochange", same: "slower",
      note: "'Give way': let the tempo ease off, a French counterpart of <i>rallentando</i>." },
    { term: "Retenu", lang: "Fr.", meaning: "held back", cat: "tempochange", same: "slower-now",
      note: "French for <i>ritenuto</i>, from the same Latin root." },
    { term: "En pressant", lang: "Fr.", meaning: "hurrying on", cat: "tempochange", same: "faster",
      note: "'Pressing': the French counterpart of <i>stringendo</i>." },
    { term: "En retenant", lang: "Fr.", meaning: "holding back, slowing a little", cat: "tempochange", same: "slower",
      note: "'Holding back' as an ongoing action, so a gradual slowing, where <i>retenu</i> is already held back." },
    { term: "Mouvement (mouvt)", lang: "Fr.", meaning: "the speed of the music", cat: "tempochange", same: "return",
      note: "'Movement', meaning tempo; <i>au mouvement</i> means 'back to speed', like <i>a tempo</i>." },
    { term: "Douce", lang: "Fr.", meaning: "sweet", cat: "expression", same: "sweet",
      note: "French for <i>dolce</i>. <i>Douce</i> is the feminine form, <i>doux</i> the masculine; scores use both." },
    { term: "En dehors", lang: "Fr.", meaning: "prominent, brought out", cat: "expression",
      note: "Literally 'outside': this line stands out from the texture around it." },
    { term: "Très", lang: "Fr.", meaning: "very", cat: "qualifier", same: "very",
      note: "As in <i>très lent</i>, very slow. The Italian is <i>molto</i>." },
    { term: "Un peu", lang: "Fr.", meaning: "a little", cat: "qualifier", same: "little",
      note: "As in <i>un peu animé</i>, a little more lively. The Italian is <i>poco</i>." },
    { term: "Assez", lang: "Fr.", meaning: "rather, fairly", cat: "qualifier", same: "rather",
      note: "As in <i>assez vif</i>, fairly lively. A false friend: Italian <i>assai</i> means 'very'." },
    { term: "Avec", lang: "Fr.", meaning: "with", cat: "qualifier", same: "with",
      note: "The French <i>con</i>." },
    { term: "Sans", lang: "Fr.", meaning: "without", cat: "qualifier", same: "without",
      note: "The French <i>senza</i>, borrowed into English in 'sans serif', type without serifs." },
    { term: "Et", lang: "Fr.", meaning: "and", cat: "qualifier", same: "and",
      note: "The same word as Latin <i>et</i>, as in 'et cetera'." },
    { term: "Mais", lang: "Fr.", meaning: "but", cat: "qualifier", same: "but",
      note: "The French <i>ma</i>, as in <i>vif mais pas trop</i>." },
    { term: "Moins", lang: "Fr.", meaning: "less", cat: "qualifier", same: "less",
      note: "The French <i>meno</i>." },
    { term: "Plus", lang: "Fr.", meaning: "more", cat: "qualifier", same: "more",
      note: "The French <i>più</i>, as in <i>plus lent</i>, slower." },
    // German.
    { term: "Langsam", lang: "Ger.", meaning: "slow", cat: "tempo", same: "slow",
      note: "Related to English 'long': the notes are long." },
    { term: "Mässig", lang: "Ger.", meaning: "at a moderate speed", cat: "tempo", same: "moderate",
      note: "From <i>Mass</i>, 'measure': in measure, moderately." },
    { term: "Schnell", lang: "Ger.", meaning: "fast", cat: "tempo", same: "fast",
      note: "The everyday German word for 'fast'." },
    { term: "Lebhaft", lang: "Ger.", meaning: "lively", cat: "tempo", same: "lively",
      note: "From <i>Leben</i>, 'life': full of life." },
    { term: "Bewegt", lang: "Ger.", meaning: "with movement", cat: "tempo", same: "moving",
      note: "'Moved': with motion, a German counterpart of <i>con moto</i>; in a stormy passage it can also mean agitated." },
    { term: "Breit", lang: "Ger.", meaning: "broad", cat: "tempo", same: "broad",
      note: "Related to English 'broad': the German counterpart of <i>largo</i>." },
    { term: "Ruhig", lang: "Ger.", meaning: "calm, peaceful", cat: "expression", same: "calm",
      note: "From <i>Ruhe</i>, 'rest' or 'peace': the German <i>tranquillo</i>." },
    { term: "Zart", lang: "Ger.", meaning: "tender, delicate", cat: "expression", same: "sweet",
      note: "'Tender': a delicate touch, gentler than plain <i>p</i>." },
    { term: "Süss", lang: "Ger.", meaning: "sweet", cat: "expression", same: "sweet",
      note: "Related to English 'sweet': the German <i>dolce</i>." },
    { term: "Kräftig", lang: "Ger.", meaning: "strong, vigorous", cat: "expression", same: "vigour",
      note: "From <i>Kraft</i>, 'strength' (as in English 'craft', once meaning power)." },
    { term: "Fröhlich", lang: "Ger.", meaning: "cheerful, joyful", cat: "expression", same: "cheerful",
      note: "'Happy', from <i>froh</i>, glad: the mood that Italian <i>allegro</i> originally named." },
    { term: "Traurig", lang: "Ger.", meaning: "sad", cat: "expression",
      note: "From <i>Trauer</i>, 'grief' or 'mourning'." },
    { term: "Mit Ausdruck", lang: "Ger.", meaning: "with expression", cat: "expression", same: "expressive",
      note: "<i>Ausdruck</i> is literally 'pressing out', the same image as English 'ex-press'." },
    { term: "Sehr", lang: "Ger.", meaning: "very", cat: "qualifier", same: "very",
      note: "As in <i>sehr langsam</i>, very slow." },
    { term: "Etwas", lang: "Ger.", meaning: "somewhat, rather", cat: "qualifier", same: ["little", "rather"],
      note: "As in <i>etwas bewegt</i>, with some movement." },
    { term: "Wenig", lang: "Ger.", meaning: "little", cat: "qualifier", same: "little",
      note: "As in <i>ein wenig</i>, a little." },
    { term: "Mit", lang: "Ger.", meaning: "with", cat: "qualifier", same: "with",
      note: "The German <i>con</i>, as in <i>mit Ausdruck</i>." },
    { term: "Ohne", lang: "Ger.", meaning: "without", cat: "qualifier", same: "without",
      note: "The German <i>senza</i>." },
    { term: "Und", lang: "Ger.", meaning: "and", cat: "qualifier", same: "and",
      note: "The same word as English 'and': both come from one old Germanic word." },
    { term: "Aber", lang: "Ger.", meaning: "but", cat: "qualifier", same: "but",
      note: "As in <i>lebhaft, aber nicht zu schnell</i>, lively but not too fast." },
    { term: "Nicht", lang: "Ger.", meaning: "not", cat: "qualifier",
      note: "Related to English 'naught' and 'not'." },
    { term: "Immer", lang: "Ger.", meaning: "always", cat: "qualifier", same: "always",
      note: "The German <i>sempre</i>." },
  ];
  // Roughly which grade first expects each term, so lower grades drill a smaller,
  // gentler vocabulary and each grade widens it. Italian terms not listed here
  // are Grade 5, French terms Grade 4 and German terms Grade 5, unless the entry
  // sets its own `lvl`.
  const TERM_LEVEL = {
    1: ["Adagio", "Andante", "Moderato", "Allegro", "Lento", "Largo", "Ritardando (rit.)", "Rallentando (rall.)", "Accelerando (accel.)", "A tempo", "p (piano)", "f (forte)", "mf (mezzo-forte)", "mp (mezzo-piano)", "Crescendo (cresc.)", "Diminuendo (dim.)", "Legato", "Staccato", "Dolce"],
    2: ["Grave", "Vivace", "Presto", "Allegretto", "pp (pianissimo)", "ff (fortissimo)", "Cantabile", "Tenuto (ten.)", "Da capo (D.C.)", "Dal segno (D.S.)", "Fine", "Coda", "Fermata (pause)", "Marcato", "Espressivo (espress.)", "Con moto", "Maestoso", "Più mosso", "Meno mosso", "Sostenuto", "Ritenuto (riten.)", "Simile (sim.)"],
    3: ["Prestissimo", "Larghetto", "Andantino", "sfz (sforzando)", "fp (fortepiano)", "Allargando", "Stringendo", "Rubato", "Grazioso", "Con brio", "Tranquillo", "Agitato", "Pizzicato (pizz.)", "Arco", "Staccatissimo", "Giocoso", "Calando", "Morendo", "Sotto voce"],
    4: ["Smorzando (smorz.)", "Perdendosi", "Tacet"],
  };
  const LANG_LEVEL = { "Fr.": 4, "Ger.": 5 };
  TERMS.forEach((t) => {
    if (t.lvl) return;
    const lvl = [1, 2, 3, 4].find((l) => TERM_LEVEL[l].indexOf(t.term) !== -1);
    t.lvl = lvl || LANG_LEVEL[t.lang] || 5;
  });

  const LANG_NAME = { "It.": "Italian", "Fr.": "French", "Ger.": "German", "Lat.": "Latin" };
  const termsUpTo = (maxLvl) => TERMS.filter((x) => x.lvl <= maxLvl);
  const groupsOf = (t) => [].concat(t.same || []);
  const synonyms = (a, b) => a === b || a.meaning === b.meaning || groupsOf(a).some((g) => groupsOf(b).indexOf(g) !== -1);

  // Closest relatives first: French tempo words beside French tempo words.
  function relatedTerms(t, pool) {
    const others = pool.filter((x) => !synonyms(x, t));
    return [
      others.filter((x) => x.cat === t.cat && x.lang === t.lang),
      others.filter((x) => x.cat === t.cat),
      others.filter((x) => x.lang === t.lang),
      others,
    ];
  }

  // How a term appears on a score: the abbreviation or dynamic letters where
  // there are some, and expression words in lower case.
  function writtenForm(t) {
    const m = /^(.*?) \((.+)\)$/.exec(t.term);
    let word = t.term;
    if (m) {
      if (N.isDynamicLetters(m[1])) return m[1];
      word = /\.$|^mouvt$/.test(m[2]) ? m[2] : m[1];
    }
    return t.cat === "tempo" ? word : word[0].toLowerCase() + word.slice(1);
  }

  const termLabel = (t) => `<b>${t.term}</b> (${LANG_NAME[t.lang]})`;
  const termExplain = (t) => `${termLabel(t)} means <b>${t.meaning}</b>. ${t.note}`;

  function termMeaningQuestion(rng, t, pool) {
    return {
      prompt: `What does <b>${t.term}</b> (${t.lang}) mean?`,
      choices: tieredChoices(rng, t.meaning, relatedTerms(t, pool).map((tier) => tier.map((x) => x.meaning))),
      answer: t.meaning,
      explanation: termExplain(t),
    };
  }

  function meaningTermQuestion(rng, t, pool) {
    return {
      prompt: `Which term means <b>${t.meaning}</b>?`,
      choices: tieredChoices(rng, t.term, relatedTerms(t, pool).map((tier) => tier.map((x) => x.term))),
      answer: t.term,
      explanation: termExplain(t),
    };
  }

  // A short phrase with the term written where a player would meet it:
  // dynamics below the stave, words above.
  const CONTEXT_CATS = ["tempo", "tempochange", "dynamics", "articulation", "expression"];
  function termInContextQuestion(rng, t, pool) {
    const notes = phrase(rng, 4);
    const mark = writtenForm(t);
    notes[0] = Object.assign({}, notes[0], t.cat === "dynamics" ? { dynamic: mark } : { text: mark });
    const spec = { clef: "treble", timeSignature: "4/4", notes };
    const q = termMeaningQuestion(rng, t, pool);
    return Object.assign(q, {
      prompt: `How should this passage be played?` + staffBlock(spec),
      a11yText: a11y("How should this passage be played?", spec),
      explanation: termExplain(t) + (mark.toLowerCase() === t.term.toLowerCase() ? "" : ` On a score it appears as <i>${mark}</i>.`),
    });
  }

  const RANKS = {
    pace: { low: "slowest", high: "fastest", order: "From slow to fast" },
    loud: { low: "quietest", high: "loudest", order: "From quiet to loud" },
  };

  // "Which is the slowest?": four terms of four different ranks.
  function extremeQuestion(rng, pool, key) {
    const ranked = pool.filter((x) => x[key]);
    const byRank = new Map();
    rng.shuffle(ranked).forEach((x) => { if (!byRank.has(x[key])) byRank.set(x[key], x); });
    if (byRank.size < 4) return null;
    const options = rng.shuffle([...byRank.values()]).slice(0, 4).sort((a, b) => a[key] - b[key]);
    const low = rng.bool();
    const answer = low ? options[0] : options[options.length - 1];
    const word = low ? RANKS[key].low : RANKS[key].high;
    const order = RANKS[key].order + ": " + options.map((x) => `<b>${x.term}</b> (${x.meaning})`).join(", ") + ".";
    return {
      prompt: `Which of these is the <b>${word}</b>?`,
      choices: rng.shuffle(options.map((x) => x.term)),
      answer: answer.term,
      explanation: `${order} ${answer.note}`,
    };
  }

  function termQuestion(rng, maxLvl) {
    const pool = termsUpTo(maxLvl);
    const roll = rng.next();
    if (roll < 0.15) {
      const q = extremeQuestion(rng, pool, rng.bool() ? "pace" : "loud");
      if (q) return q;
    }
    const t = pick(rng, pool);
    if (roll < 0.35 && CONTEXT_CATS.indexOf(t.cat) !== -1) return termInContextQuestion(rng, t, pool);
    if (roll < 0.65) return meaningTermQuestion(rng, t, pool);
    return termMeaningQuestion(rng, t, pool);
  }

  function phrase(rng, n, extra) {
    const start = diatonicShift(M.spelled("E", 0, 4), rng.int(0, 5));
    const dir = rng.bool() ? 1 : -1;
    return Array.from({ length: n }, (_, i) => Object.assign(diatonicShift(start, dir * [0, 1, 2, 1, 0, 1][i]), extra ? extra(i) : {}));
  }
  const articulated = (articulation, every = 1) => (rng) =>
    ({ clef: "treble", notes: phrase(rng, 4, (i) => (i % every === 0 ? { articulation } : {})) });
  const SIGNS = [
    { id: "staccato", name: "staccato", glyph: "staccato", lvl: 1, meaning: "play the notes short and detached",
      note: "Italian for 'detached'. The dot shortens the sound, not the beat: the next note still starts on time.",
      spec: articulated("staccato") },
    { id: "accent", name: "accent", glyph: "accent", lvl: 1, meaning: "play the note with extra emphasis",
      note: "From Latin <i>accentus</i>, 'added to the song': the wedge opens like a small hairpin, a burst of extra weight that dies away.",
      spec: articulated("accent", 2) },
    { id: "slur", name: "slur", lvl: 1, meaning: "play the notes smoothly, joined in one gesture",
      note: "A slur joins <b>different</b> notes into one smooth gesture: one bow stroke for strings, one breath for wind, legato for keyboard. A tie looks the same but joins two notes of the <b>same</b> pitch.",
      spec: (rng) => ({ clef: "treble", notes: phrase(rng, 4), slurs: [[0, 3]] }) },
    { id: "tie", name: "tie", lvl: 1, meaning: "hold the note for both values without playing it again",
      note: "A tie joins two notes of the <b>same</b> pitch into one sound, usually because the length crosses a bar line or cannot be written as a single note value.",
      spec: (rng) => tieSpec(rng) },
    { id: "cresc", name: "crescendo hairpin", glyph: "crescendo hairpin", lvl: 1, meaning: "gradually get louder",
      note: "The opening wedge widens as the sound grows, and shows exactly where the change starts and ends, which the word <i>cresc.</i> cannot.",
      spec: (rng) => ({ clef: "treble", notes: phrase(rng, 4), hairpins: [[0, 3, "cresc"]] }) },
    { id: "dim", name: "diminuendo hairpin", glyph: "diminuendo hairpin", lvl: 1, meaning: "gradually get quieter",
      note: "The closing wedge narrows as the sound fades: the sign for <i>diminuendo</i> or <i>decrescendo</i>.",
      spec: (rng) => ({ clef: "treble", notes: phrase(rng, 4), hairpins: [[0, 3, "dim"]] }) },
    { id: "repeat", name: "repeat marks", glyph: ["start repeat", "end repeat"], lvl: 1, meaning: "play the music between the marks twice",
      note: "The dots face the music to be repeated. With no start mark, go back to the beginning. Dance forms played each half twice, and the marks save writing the music out again.",
      spec: (rng) => ({ clef: "treble", timeSignature: "2/4", barlines: [1], startBar: "repeat-begin", endBar: "repeat-end", notes: phrase(rng, 4) }) },
    { id: "tenuto", name: "tenuto", glyph: "tenuto", lvl: 2, meaning: "hold each note for its full value, with slight weight",
      note: "Italian for 'held'. The line asks for the whole length of the note, the opposite of staccato's dot.",
      spec: articulated("tenuto") },
    { id: "fermata", name: "pause (fermata)", glyph: "fermata", lvl: 2, meaning: "hold the note longer than its written value",
      note: "Italian <i>fermata</i>, 'stop'. How long is the performer's choice; in concertos it once marked where the soloist improvised a cadenza.",
      spec: (rng) => {
        const notes = phrase(rng, 4);
        notes[3] = Object.assign({}, notes[3], { duration: "h", articulation: "fermata" });
        return { clef: "treble", timeSignature: "4/4", notes };
      } },
    { id: "voltas", name: "first- and second-time bars", lvl: 2, meaning: "on the repeat, skip the 1st-time bar and play the 2nd-time bar",
      note: "From Italian <i>prima volta</i> and <i>seconda volta</i>, 'first time' and 'second time': two endings for one repeated passage.",
      spec: (rng) => {
        const n = phrase(rng, 4);
        const end = Object.assign({}, n[0], { duration: "h" });
        return { clef: "treble", timeSignature: "2/4", barlines: [1, 3], barStyles: { 3: "repeat-end" }, endBar: "final",
          voltas: [[2, 3, "1."], [4, 4, "2.", true]], notes: [...n, end] };
      } },
    { id: "pedal", name: "pedal marking", glyph: ["pedal", "pedal release"], lvl: 2, meaning: "press the sustaining pedal, releasing where the bracket ends",
      note: "The right pedal lifts every damper, so strings keep sounding after the keys are released. <i>Ped.</i> marks where it goes down; the end of the bracket (or an asterisk) where it comes up.",
      spec: (rng) => {
        const root = pick(rng, [["C", 4], ["D", 4], ["F", 4], ["G", 4]]);
        const r = M.spelled(root[0], 0, root[1]);
        const a = [r, diatonicShift(r, 2), diatonicShift(r, 4)];
        return { clef: "treble", notes: [a, a.map((x) => diatonicShift(x, 1)), a.map((x) => diatonicShift(x, -1)), a], pedal: [[0, 3]] };
      } },
    { id: "staccatissimo", name: "staccatissimo", glyph: "staccatissimo", lvl: 3, meaning: "play the notes very short and detached",
      note: "<i>Staccato</i> with the superlative '-issimo': the wedge asks for even shorter notes than the dot.",
      spec: articulated("staccatissimo") },
    { id: "marcato", name: "marcato", glyph: "marcato", lvl: 3, meaning: "play the note with a strong accent, stronger than >",
      note: "Italian for 'marked'. The upright wedge is a heavier accent than the sideways one.",
      spec: articulated("marcato", 2) },
    { id: "ottava", name: "8va (ottava)", glyph: "ottava", lvl: 3, meaning: "play an octave higher than written",
      note: "Short for <i>all'ottava</i>, 'at the octave'. It spares the reader a ladder of ledger lines; the line shows how far it lasts. Below the notes (<i>8vb</i>) it means an octave lower.",
      spec: (rng) => ({ clef: "treble", notes: phrase(rng, 4).map((n) => diatonicShift(n, 3)), ottava: [[0, 3]] }) },
  ];

  // Two crotchet-minim bars with a curve between bars: a tie (same pitch) or a
  // slur (a step apart).
  function tieSpec(rng, slur) {
    const n = phrase(rng, 3);
    const held = Object.assign({}, n[1], { duration: "h" });
    const next = slur ? diatonicShift(n[1], 1) : n[1];
    return {
      clef: "treble", timeSignature: "3/4", barlines: [1],
      notes: [n[0], slur ? held : Object.assign(held, { tieToNext: true }), next, Object.assign({}, n[2], { duration: "h" })],
      slurs: slur ? [[1, 2]] : [],
      label: `Treble clef, time signature 3/4. A curved line joins ${N.noteName(held)} in the first bar to ${N.noteName(next)} in the second.`,
    };
  }

  const signLabel = (s) => `<b>${cap(s.name)}</b>: ${s.meaning}. ${s.note}`;
  const signsUpTo = (maxLvl) => SIGNS.filter((s) => s.lvl <= maxLvl);

  function slurOrTieQuestion(rng) {
    const slur = rng.bool();
    const spec = tieSpec(rng, slur);
    const s = SIGNS.find((x) => x.id === (slur ? "slur" : "tie"));
    const ask = "Is the curved line between the bars a tie or a slur?";
    return {
      prompt: ask + staffBlock(spec),
      a11yText: a11y(ask, spec),
      choices: ["a tie", "a slur"],
      answer: slur ? "a slur" : "a tie",
      explanation: `The two notes are ${slur ? "a step apart, so this is a <b>slur</b>" : "the same pitch, so this is a <b>tie</b>"}. ${s.note}`,
    };
  }

  function signQuestion(rng, maxLvl) {
    const pool = signsUpTo(maxLvl);
    const roll = rng.next();
    if (roll < 0.2) return slurOrTieQuestion(rng);
    const s = pick(rng, pool);
    if (roll < 0.45) {
      return {
        prompt: `Which sign tells the player to <b>${s.meaning}</b>?`,
        choices: choices(rng, s.name, pool.map((x) => x.name)),
        answer: s.name,
        explanation: signLabel(s),
      };
    }
    const spec = s.spec(rng);
    const named = roll < 0.7;
    const field = named ? "name" : "meaning";
    const ask = named ? "What is the sign marked on this music called?" : "What does the sign marked on this music tell the player?";
    return {
      prompt: ask + staffBlock(spec),
      a11yText: a11y(ask, spec),
      choices: choices(rng, s[field], pool.map((x) => x[field])),
      answer: s[field],
      explanation: signLabel(s),
    };
  }

  // A grade that introduces no signs gets no signs drill of its own: it would
  // only repeat the previous grade's.
  function termsAndSigns(grade) {
    const terms = Q(`terminology.terms.g${grade}`, `Recognise Grade ${grade} terms`, "terminology", "recognise", grade, (rng) => termQuestion(rng, grade));
    if (!SIGNS.some((s) => s.lvl === grade)) return terms;
    return QM([
      terms,
      Q(`terminology.signs.g${grade}`, `Read Grade ${grade} signs`, "terminology", "recognise", grade, (rng) => signQuestion(rng, grade)),
    ], (rng) => (rng.bool(0.6) ? 0 : 1));
  }

  // Instruments & voices: families and SATB ranges.
  const INSTRUMENTS = [
    { name: "oboe", family: "woodwind", clef: "treble", sound: "a double reed" },
    { name: "clarinet", family: "woodwind", clef: "treble", sound: "a single reed" },
    { name: "bassoon", family: "woodwind", clef: "bass", upper: "tenor", sound: "a double reed" },
    { name: "flute", family: "woodwind", clef: "treble", sound: "air blown across an edge" },
    { name: "trumpet", family: "brass", clef: "treble" },
    { name: "trombone", family: "brass", clef: "bass", upper: "tenor" },
    { name: "horn", family: "brass", clef: "treble" },
    { name: "tuba", family: "brass", clef: "bass" },
    { name: "violin", family: "strings", clef: "treble" },
    { name: "viola", family: "strings", clef: "alto" },
    { name: "cello", family: "strings", clef: "bass", upper: "tenor" },
    { name: "double bass", family: "strings", clef: "bass" },
    { name: "timpani", family: "percussion", clef: "bass" },
    { name: "xylophone", family: "percussion", clef: "treble" },
    { name: "snare drum", family: "percussion" },
  ];
  const FAMILY_SOUND = {
    strings: "a bowed or plucked string",
    brass: "the player's lips buzzing in a cup mouthpiece",
    percussion: "being struck",
  };
  const soundOf = (inst) => inst.sound || FAMILY_SOUND[inst.family];
  const SOUNDS = [...new Set(INSTRUMENTS.map(soundOf))];
  const TENOR_CLEF_USERS = INSTRUMENTS.filter((i) => i.upper);
  const TREBLE_CLEF_READERS = INSTRUMENTS.filter((i) => i.clef === "treble").map((i) => i.name);
  const CLEF_READERS = INSTRUMENTS.filter((i) => i.clef);
  const CLEF_WHY = {
    treble: "it suits a part that sits mostly above middle C",
    alto: "the viola's range centres on middle C, the alto clef's middle line, so it needs few ledger lines in either direction",
    bass: "it suits a part that sits mostly below middle C",
  };
  const FAMILIES = ["strings", "woodwind", "brass", "percussion"];
  // What defines each family is how the sound is made, not what the instrument
  // is made of - which is why the (metal) saxophone is woodwind.
  const FAMILY_WHY = {
    strings: "the sound comes from a bowed or plucked string",
    woodwind: "the sound is made by a vibrating reed or by blowing across an edge - the material is irrelevant, which is why the metal saxophone counts as woodwind",
    brass: "the sound comes from the player's own lips buzzing against a cup mouthpiece, not from any reed",
    percussion: "the sound comes from being struck or shaken",
  };
  const VOICES = [
    { name: "soprano", note: "highest female/treble voice", why: "from Italian <i>sopra</i> (above) - the part sitting above the others" },
    { name: "alto", note: "lower female voice", why: "from Italian/Latin <i>altus</i> (high) - originally the high male voice <i>above</i> the tenor, before the term shifted to the low female voice" },
    { name: "tenor", note: "higher male voice", why: "from Latin <i>tenere</i> (to hold) - in early polyphony this part 'held' the main plainchant melody while others decorated around it" },
    { name: "bass", note: "lowest male voice", why: "from Italian <i>basso</i> (low) - the foundation the harmony is built up from" },
  ];
  function instrumentClefQuestion(rng) {
    if (rng.bool(0.3)) {
      const inst = pick(rng, TENOR_CLEF_USERS);
      return {
        prompt: `Which of these instruments regularly switches to the <b>tenor clef</b> for its higher notes?`,
        choices: choices(rng, inst.name, TREBLE_CLEF_READERS),
        answer: inst.name,
        explanation: `The <b>${inst.name}</b> normally reads the ${inst.clef} clef and moves to the tenor clef (a C clef with middle C on the fourth line) for higher passages, so they stay on the stave instead of climbing a ladder of ledger lines. The ${TENOR_CLEF_USERS.map((i) => i.name).join(", ").replace(/, ([^,]*)$/, " and $1")} all do this; the other choices already read the treble clef.`,
      };
    }
    const inst = pick(rng, CLEF_READERS);
    return {
      prompt: `Which clef does the <b>${inst.name}</b> normally read?`,
      choices: choices(rng, inst.clef, CLEFS),
      answer: inst.clef,
      explanation: `The ${inst.name} reads the <b>${inst.clef} clef</b>: ${CLEF_WHY[inst.clef]}.${inst.upper ? ` Its higher passages switch to the ${inst.upper} clef.` : ""} Each instrument uses the clef that keeps its usual range on the stave.`,
    };
  }
  function instrumentSoundQuestion(rng) {
    const inst = pick(rng, INSTRUMENTS);
    return {
      prompt: `How does the <b>${inst.name}</b> produce its sound?`,
      choices: choices(rng, soundOf(inst), SOUNDS),
      answer: soundOf(inst),
      explanation: `The ${inst.name} sounds by <b>${soundOf(inst)}</b>, which places it in the ${inst.family} family. A family is defined by <i>how</i> it makes its sound, not its shape or material${inst.family === "woodwind" ? ": the metal saxophone is woodwind because it uses a reed" : ""}.`,
    };
  }
  function instrumentQuestion(rng) {
    const r = rng.next();
    if (r < 0.25) return instrumentClefQuestion(rng);
    if (r < 0.5) return instrumentSoundQuestion(rng);
    if (r < 0.8) {
      const inst = pick(rng, INSTRUMENTS);
      return {
        prompt: `Which family does the <b>${inst.name}</b> belong to?`,
        choices: choices(rng, inst.family, FAMILIES),
        answer: inst.family,
        explanation: `The ${inst.name} is a <b>${inst.family}</b> instrument: ${FAMILY_WHY[inst.family]}. A family is defined by <i>how</i> it makes its sound, not its shape or material.`,
      };
    }
    const order = rng.bool();
    if (order) {
      return {
        prompt: `Which is the <b>lowest</b> of the four standard voices (SATB)?`,
        choices: choices(rng, "bass", VOICES.map((v) => v.name)),
        answer: "bass",
        explanation: `SATB runs highest to lowest: soprano, alto, tenor, <b>bass</b> - and bass is from Italian <i>basso</i> (low). The names are an old four-voice texture from church choral writing, which is why so much harmony is still taught in four parts.`,
      };
    }
    const v = pick(rng, VOICES);
    return {
      prompt: `In SATB, which voice is the <b>${v.note}</b>?`,
      choices: choices(rng, v.name, VOICES.map((x) => x.name)),
      answer: v.name,
      explanation: `The <b>${v.name}</b> is the ${v.note} - ${v.why}.`,
    };
  }

  // === Grade 6 generators ================================================

  // Dominant 7th and its inversions, plus ii7 - chord identification.
  const FIGURED = [
    { fig: "5/3 (or no figure)", inv: "root-position triad" },
    { fig: "6 (or 6/3)", inv: "first-inversion triad" },
    { fig: "6/4", inv: "second-inversion triad" },
    { fig: "7", inv: "root-position 7th chord" },
    { fig: "6/5", inv: "first-inversion 7th chord" },
    { fig: "4/3", inv: "second-inversion 7th chord" },
    { fig: "4/2 (or 2)", inv: "third-inversion 7th chord" },
  ];
  function figuredBassQuestion(rng) {
    const f = pick(rng, FIGURED);
    const contHist = ` Figured bass developed in early 17th-century Italy for Baroque continuo: the keyboard player (harpsichordist or organist) improvised the middle harmonies from a bass line and these chord-number shorthand symbols, without a fully written-out part.`;
    if (rng.bool()) {
      return {
        prompt: `In figured bass, what does the figure <b>${f.fig}</b> indicate?`,
        choices: choices(rng, f.inv, FIGURED.map((x) => x.inv)),
        answer: f.inv,
        explanation: `<b>${f.fig}</b> indicates a <b>${f.inv}</b>. The figures count the intervals above the bass note.${contHist}`,
      };
    }
    return {
      prompt: `Which figured-bass symbol indicates a <b>${f.inv}</b>?`,
      choices: choices(rng, f.fig, FIGURED.map((x) => x.fig)),
      answer: f.fig,
      explanation: `A ${f.inv} is figured <b>${f.fig}</b>.${contHist}`,
    };
  }

  const V7_LABELS = ["V7", "V7b (first inversion)", "V7c (second inversion)", "V7d (third inversion)"];
  const SEVENTH_FIGURES = ["7", "6/5", "4/3", "4/2"];
  const CHORD_MEMBER = ["root", "3rd", "5th", "7th"];
  const FIGURE_KEYS = { major: ["C", "G", "D", "F", "Bb"], minor: ["A", "E", "D", "G", "C"] };
  function dominant7thQuestion(rng) {
    const key = pick(rng, FIGURE_KEYS.major);
    const inv = pick(rng, [0, 1, 2, 3]);
    const labels = V7_LABELS;
    const figures = SEVENTH_FIGURES;
    const correct = labels[inv];
    return {
      prompt: `In <b>${key} major</b>, a dominant 7th chord is shown with figured bass <b>${figures[inv]}</b>. Which inversion is it?`,
      choices: choices(rng, correct, labels),
      answer: correct,
      explanation: `The figure <b>${figures[inv]}</b> on a dominant 7th means <b>${correct}</b>. V7 has four notes, so it has four positions (root, 1st, 2nd, 3rd inversion).`,
    };
  }

  // Diatonic 7th chord on a scale degree, as four ascending spelled notes, with
  // the same inversion handling as M.triad.
  function diatonicSeventh(key, mode, degree, inversion = 0) {
    const sc = M.scale(key, mode === "minor" ? "harmonicMinor" : "major");
    const at = (k) => {
      const n = sc[k % 7];
      return M.spelled(n.letter, n.accidental, n.octave + Math.floor(k / 7));
    };
    const idx = degree - 1;
    const notes = [at(idx), at(idx + 2), at(idx + 4), at(idx + 6)];
    for (let i = 0; i < inversion; i++) {
      const low = notes.shift();
      notes.push(M.spelled(low.letter, low.accidental, low.octave + 1));
    }
    return notes;
  }

  // Supertonic 7th (ii7): Grade 6 covers root position (figure 7) and first
  // inversion (figure 6/5) only.
  function supertonic7thQuestion(rng) {
    const key = pick(rng, FIGURE_KEYS.major);
    const inv = pick(rng, [0, 1]);
    const figures = ["7", "6/5"];
    const labels = ["ii7 (root position)", "ii7b (first inversion)"];
    const positionPool = ["ii7 (root position)", "ii7b (first inversion)", "ii7c (second inversion)", "ii7d (third inversion)"];
    const figurePool = SEVENTH_FIGURES;
    const notes = diatonicSeventh(key, "major", 2, inv);
    const spec = { clef: "treble", keySignature: M.keySignature(key, "major"), notes: [notes] };
    const bass = M.spelledName(notes[0]);
    if (rng.bool()) {
      return {
        prompt: `In <b>${key} major</b>, this supertonic 7th chord (ii7) is figured <b>${figures[inv]}</b>. Which position is it?` + staffBlock(spec),
        a11yText: a11y(`In ${key} major, a supertonic 7th chord figured ${figures[inv]}.`, spec),
        choices: choices(rng, labels[inv], positionPool),
        answer: labels[inv],
        explanation: `The figure <b>${figures[inv]}</b> on a supertonic 7th means <b>${labels[inv]}</b>, with <b>${bass}</b> in the bass. ii7 adds a minor 7th above the supertonic triad and usually leads to V; at Grade 6 it is met in root position (7) and first inversion (6/5).`,
        audio: () => audio().chord(notes),
      };
    }
    return {
      prompt: `In <b>${key} major</b>, what is the figured bass of this supertonic 7th (<b>${labels[inv]}</b>)?` + staffBlock(spec),
      a11yText: a11y(`In ${key} major, name the figured bass of a supertonic 7th in ${inv === 0 ? "root position" : "first inversion"}.`, spec),
      choices: choices(rng, figures[inv], figurePool),
      answer: figures[inv],
      explanation: `A ${labels[inv]} is figured <b>${figures[inv]}</b>: the figures count the intervals above the bass note <b>${bass}</b>. ii7 most often precedes V.`,
      audio: () => audio().chord(notes),
    };
  }

  // Dominant 7th read from the notes on the stave rather than from its figure.
  function dominant7thNotationQuestion(rng) {
    const mode = rng.bool(0.6) ? "major" : "minor";
    const key = pick(rng, FIGURE_KEYS[mode]);
    const inv = rng.int(0, 3);
    const notes = diatonicSeventh(key, mode, 5, inv);
    const spec = { clef: "treble", keySignature: M.keySignature(key, mode), notes: [notes] };
    const k = `${keyName(key)} ${mode}`;
    return {
      prompt: `This is the dominant 7th of <b>${k}</b>. Which position is it in?` + staffBlock(spec),
      a11yText: a11y(`The dominant 7th of ${k}. Which position is it in?`, spec),
      choices: choices(rng, V7_LABELS[inv], V7_LABELS),
      answer: V7_LABELS[inv],
      explanation: `The lowest note, <b>${M.spelledName(notes[0])}</b>, is the chord's ${CHORD_MEMBER[inv]}, so this is <b>${V7_LABELS[inv]}</b>, figured ${SEVENTH_FIGURES[inv]}. Read the bass first: root, 3rd, 5th or 7th in the bass gives positions a, b, c and d.`,
      audio: () => audio().chord(notes),
    };
  }

  // The figure a bass note carries for a diatonic chord in a key: the usual
  // shorthand, plus an accidental on any note the key signature does not give.
  // An accidental standing alone means the 3rd above the bass.
  const SHORTHAND = { 3: [[], [6], [6, 4]], 4: [[7], [6, 5], [4, 3], [4, 2]] };
  function figureFor(notes, inversion, sig) {
    const bass = notes[0];
    const items = SHORTHAND[notes.length][inversion].map((n) => ({ n, acc: "" }));
    notes.slice(1).forEach((note) => {
      if (note.accidental === M.keyAccidental(sig, note.letter)) return;
      const n = ((M.LETTERS.indexOf(note.letter) - M.LETTERS.indexOf(bass.letter) + 7) % 7) + 1;
      const acc = note.accidental === 0 ? "♮" : M.ACCIDENTAL[String(note.accidental)];
      const item = items.find((x) => x.n === n);
      if (item) item.acc = acc;
      else items.push({ n, acc, bare: n === 3 });
    });
    return items.sort((a, b) => b.n - a.n).map((x) => (x.bare ? x.acc : x.acc + x.n)).join("/");
  }

  const POSITION_LETTER = ["", "b", "c", "d"];
  const FIGURED_CHORDS = {
    major: [[1, "I"], [2, "ii"], [4, "IV"], [5, "V"], [6, "vi"], [5, "V7"], [2, "ii7"]],
    minor: [[1, "i"], [4, "iv"], [5, "V"], [6, "VI"], [5, "V7"]],
  };
  function figuredChordsIn(key, mode) {
    const sig = M.keySignature(key, mode);
    return FIGURED_CHORDS[mode].flatMap(([degree, roman]) => Array.from({ length: roman.endsWith("7") ? 4 : 3 }, (_, inv) => {
      const notes = roman.endsWith("7") ? diatonicSeventh(key, mode, degree, inv) : M.triad(key, mode, degree, inv);
      return { notes, inv, label: roman + POSITION_LETTER[inv], roman, figure: figureFor(notes, inv, sig) };
    }));
  }

  // Grade 7: a bass note and its figure, in a key, name the chord - the step
  // before realising a figured bass in four parts.
  function figuredBassInKeyQuestion(rng) {
    const mode = rng.bool(0.6) ? "major" : "minor";
    const key = pick(rng, FIGURE_KEYS[mode]);
    const all = figuredChordsIn(key, mode);
    const c = pick(rng, all);
    const sig = M.keySignature(key, mode);
    const [bass] = placeFrom([c.notes[0]], M.spelled("D", 0, 3));
    const spec = { clef: "bass", keySignature: sig, notes: [bass] };
    const shown = c.figure || "no figure";
    const k = `${keyName(key)} ${mode}`;
    const sameBass = all.filter((x) => x.notes[0].letter === c.notes[0].letter).map((x) => x.label);
    const sameRoot = all.filter((x) => x.roman === c.roman).map((x) => x.label);
    const altered = c.notes.slice(1).find((n) => n.accidental !== M.keyAccidental(sig, n.letter));
    return {
      prompt: `In <b>${k}</b>, this bass note is figured <b>${shown}</b>. Which chord does it call for?` + staffBlock(spec),
      a11yText: a11y(`In ${k}, a bass note figured ${shown}. Which chord does it call for?`, spec),
      choices: tieredChoices(rng, c.label, [sameBass, sameRoot, all.map((x) => x.label)]),
      answer: c.label,
      explanation: `Counting up from <b>${M.spelledName(c.notes[0])}</b>, the figure ${c.figure || "(none means 5/3)"} gives ${noteList(c.notes)}: <b>${c.label}</b>, with its ${CHORD_MEMBER[c.inv]} in the bass.`
        + (altered ? ` The accidental in the figure raises ${M.spelledName(altered)}, the leading note of ${k}, which the key signature does not give.` : ""),
      audio: () => audio().chord(c.notes),
    };
  }

  // Principles of modulation: reading a move to a closely related key from its
  // tell-tale new accidental, naming the closely related keys, and reading a
  // pivot chord's function in the new key.
  const MOD_KEYS = ["C", "G", "D", "F", "Bb"];
  function modulationQuestion(rng) {
    const home = pick(rng, MOD_KEYS);
    const sc = M.scale(home, "major");
    const dom = M.spelledName(sc[4]);
    const sub = M.spelledName(sc[3]);
    const rel = M.relativeMinorOf(home);
    const shift = (n, by) => M.spelledName(M.spelled(n.letter, n.accidental + by, n.octave));
    const toDom = shift(sc[3], +1);   // raised 4th: leading note of the dominant
    const toSub = shift(sc[6], -1);   // flattened 7th: signals the subdominant
    const toRel = shift(sc[4], +1);   // raised 5th: leading note of the relative minor
    const form = rng.int(0, 2);
    if (form === 0) {
      const targets = [
        { accidental: toDom, key: `${dom} major`, rel: "the dominant" },
        { accidental: toSub, key: `${sub} major`, rel: "the subdominant" },
        { accidental: toRel, key: `${rel} minor`, rel: "the relative minor" },
      ];
      const t = pick(rng, targets);
      return {
        prompt: `A piece in <b>${home} major</b> introduces the note <b>${t.accidental}</b>, not in its key signature. To which closely related key has it most likely modulated?`,
        choices: choices(rng, t.key, [`${dom} major`, `${sub} major`, `${rel} minor`, `${home} major`]),
        answer: t.key,
        meta: { type: "modulation", form: "accidental", accidental: t.accidental, raised: t.accidental !== toSub },
        explanation: `A new <b>${t.accidental}</b> is the tell-tale of a move to <b>${t.rel}</b> (${t.key}). Modulating to the dominant raises the 4th degree (a new leading note); to the subdominant flattens the 7th; to the relative minor raises the 5th (its leading note).`,
      };
    }
    if (form === 1) {
      const rels = [
        { q: "dominant", key: `${dom} major` },
        { q: "subdominant", key: `${sub} major` },
        { q: "relative minor", key: `${rel} minor` },
      ];
      const r = pick(rng, rels);
      const pool = [`${dom} major`, `${sub} major`, `${rel} minor`, `${home} major`, `${M.relativeMinorOf(dom)} minor`];
      return {
        prompt: `Which key is the <b>${r.q}</b> of <b>${home} major</b>?`,
        ...(() => {
          const tagged = r.q === "dominant" ? [[`${sub} major`, "dominant-subdominant"]] : r.q === "subdominant" ? [[`${dom} major`, "dominant-subdominant"]] : [];
          const { choices: list, distractors } = taggedChoices(rng, r.key, tagged, pool);
          return { choices: list, meta: { type: "modulation", form: "relation", dominant: `${dom} major`, subdominant: `${sub} major`, distractors } };
        })(),
        answer: r.key,
        explanation: `The ${r.q} of ${home} major is <b>${r.key}</b>. The dominant lies a 5th above the tonic, the subdominant a 4th above, and the relative minor a minor 3rd below - three of the five most closely related keys (the other two are the relative minors of the dominant and subdominant).`,
      };
    }
    const pivots = [
      { target: `${dom} major`, func: "IV (subdominant)", rel: "the dominant" },
      { target: `${sub} major`, func: "V (dominant)", rel: "the subdominant" },
      { target: `${rel} minor`, func: "III (mediant)", rel: "the relative minor" },
    ];
    const p = pick(rng, pivots);
    const funcPool = ["IV (subdominant)", "V (dominant)", "III (mediant)", "I (tonic)", "ii (supertonic)", "vi (submediant)"];
    return {
      prompt: `A piece modulates from <b>${home} major</b> to <b>${p.target}</b> (${p.rel}), using the <b>${home} major</b> chord as the pivot. What is that chord in the new key?`,
      choices: choices(rng, p.func, funcPool),
      answer: p.func,
      explanation: `${home} major is I in ${home} major, but in ${p.target} the same chord functions as <b>${p.func}</b>. A pivot chord belongs to both keys, so the music can slip from one to the other without a jolt.`,
    };
  }

  // Non-chord (melodic decoration) notes.
  const NON_CHORD = [
    { name: "passing note", desc: "fills the gap between two different chord notes by step", why: "it bridges a leap smoothly, so the line walks rather than jumps - and being unaccented, the ear hears it as melodic motion, not a clash" },
    { name: "auxiliary note", desc: "steps away from a chord note and back to the same note", why: "it decorates a static note by leaning briefly onto a neighbour, adding shape without changing the harmony" },
    { name: "suspension", desc: "a note held over from the previous chord, clashing, then resolving down by step", why: "the held note is consonant in the old chord but dissonant in the new one; the ear wants that tension released, which is what the step-down resolution delivers - the core expressive device of Baroque part-writing" },
    { name: "appoggiatura", desc: "a leaning accented non-chord note approached by leap and resolved by step", why: "it falls on the beat and delays the real chord note, so the dissonance is exposed and expressive (Italian <i>appoggiare</i>, to lean)" },
    { name: "anticipation", desc: "a note of the next chord sounded early, before the chord arrives", why: "it pre-echoes where the harmony is heading, so the arrival feels prepared rather than abrupt" },
    { name: "changing note", desc: "a pair of notes stepping above and below a chord note before resolving", why: "the two neighbours circle the chord note from both sides, decorating it more elaborately than a single auxiliary" },
  ];
  // Two-bar fragments in 2/4: a chord per bar under a melody. Melody tokens are
  // "degree:duration" with degree 0 the tonic (7 its octave), "." dotting the
  // duration, "*" marking the decoration and "~" tying into the next bar.
  const DECORATIONS = [
    { name: "passing note", chords: [1, 5], melody: ["2:q 3:q*", "4:h"] },
    { name: "passing note", chords: [5, 1], melody: ["4:q 3:q*", "2:h"] },
    { name: "auxiliary note", chords: [1, 5], melody: ["4:q 5:q*", "4:h"] },
    { name: "auxiliary note", chords: [1, 6], melody: ["2:q 1:q*", "2:h"] },
    { name: "suspension", chords: [1, 5], melody: ["7:h~", "7:q* 6:q"] },
    { name: "suspension", chords: [4, 1], melody: ["3:h~", "3:q* 2:q"] },
    { name: "appoggiatura", chords: [1, 5], melody: ["4:h", "7:q* 6:q"] },
    { name: "appoggiatura", chords: [5, 1], melody: ["1:h", "3:q* 2:q"] },
    { name: "anticipation", chords: [5, 1], melody: ["6:q. 7:8*", "7:h"] },
    { name: "anticipation", chords: [5, 1], melody: ["1:q. 0:8*", "0:h"] },
    { name: "changing note", chords: [1, 6], melody: ["2:q 3:8* 1:8", "2:h"] },
    { name: "changing note", chords: [1, 4], melody: ["7:q 8:8* 6:8", "7:h"] },
  ];
  const BEATS = { h: 2, q: 1, 8: 0.5 };
  const HARMONY_KEYS = { major: ["C", "G", "D", "A", "F", "Bb", "Eb"], minor: ["A", "E", "B", "D", "G", "C", "F"] };
  const BASS_CHORD_FLOOR = M.spelled("F", 0, 2);

  function parseBar(bar, scaleNote) {
    return bar.split(" ").map((tok) => {
      const m = /^(\d):(h|q|8)(\.?)([*~]*)$/.exec(tok);
      if (!m) throw new Error("Bad melody token: " + tok);
      const [, deg, dur, dot, flags] = m;
      return Object.assign(scaleNote(Number(deg)), {
        duration: dur, dots: dot ? 1 : 0, mark: flags.includes("*"), tieToNext: flags.includes("~"),
      });
    });
  }

  function nonChordToneQuestion(rng) {
    const d = pick(rng, DECORATIONS);
    const key = pick(rng, HARMONY_KEYS.major);
    const sig = M.keySignature(key, "major");
    const tonic = M.parseSpelled(key, 4);
    const scaleNote = (deg) => stepInKey(tonic, deg, sig);
    const bars = d.melody.map((bar) => parseBar(bar, scaleNote));
    // Root-position chords in the bass, leaving out any upper chord note the
    // melody already sounds in that bar so the four parts never double it.
    const chords = d.chords.map((deg, i) => {
      const triad = placeFrom(M.triad(key, "major", deg), BASS_CHORD_FLOOR);
      const sung = new Set(bars[i].map((n) => n.letter));
      return [triad[0], ...triad.slice(1).filter((n) => !sung.has(n.letter))]
        .map((n) => Object.assign(n, { duration: "h" }));
    });
    const melody = bars[0].concat(bars[1]);
    const marked = melody.find((n) => n.mark);
    const quavers = melody.map((n, i) => (n.duration === "8" && !n.dots ? i : -1)).filter((i) => i >= 0);
    const beams = quavers.length === 2 && quavers[1] === quavers[0] + 1 ? [quavers] : [];
    const spec = { brace: true, staves: [
      { clef: "treble", keySignature: sig, timeSignature: "2/4", barlines: [bars[0].length - 1], beams, notes: melody },
      { clef: "bass", keySignature: sig, timeSignature: "2/4", barlines: [0], notes: chords },
    ] };
    const info = NON_CHORD.find((x) => x.name === d.name);
    const barOf = bars[0].includes(marked) ? 0 : 1;
    const roman = ROMAN[d.chords[barOf]];
    const k = `${keyName(key)} major`;
    const pair = d.name === "changing note" ? " (with the note after it)" : "";
    const sound = chords.map((notes, i) => ({ at: 2 * i, beats: 2, notes }));
    let at = 0;
    melody.forEach((n, i) => {
      const beats = BEATS[n.duration] * (n.dots ? 1.5 : 1);
      if (i > 0 && melody[i - 1].tieToNext) sound[sound.length - 1].beats += beats;
      else sound.push({ at, beats, notes: [n] });
      at += beats;
    });
    return {
      prompt: `In <b>${k}</b>, the note marked <b>*</b> is not part of the chord beneath it. What kind of melodic decoration is it?` + staffBlock(spec),
      a11yText: a11y(`In ${k}, the note marked with an asterisk is not part of the chord beneath it. What kind of melodic decoration is it?`, spec),
      choices: choices(rng, d.name, NON_CHORD.map((x) => x.name)),
      answer: d.name,
      explanation: `The marked ${M.spelledName(marked)}${pair} sits over chord <b>${roman}</b> (${noteList(M.triad(key, "major", d.chords[barOf]))}), so it is ${aOrAn(d.name)} <b>${d.name}</b>: ${info.desc}. ${cap(info.why)}.`,
      audio: () => audio().events(sound),
    };
  }

  // === Grade 7-8 drillable identification ================================

  // Suspensions figured by held-interval and its downward step of resolution.
  const SUSPENSIONS = [
    { fig: "4-3", desc: "a 4th above the bass, held over then resolving down by step to the 3rd" },
    { fig: "7-6", desc: "a 7th above the bass, held over then resolving down by step to the 6th" },
    { fig: "9-8", desc: "a 9th above the bass, held over then resolving down by step to the octave" },
  ];
  const NOT_SUSPENSIONS = [
    "a note of the following chord sounded early, before the bass changes",
    "a note filling the gap between two chord notes by step",
  ];
  function suspensionQuestion(rng) {
    const s = pick(rng, SUSPENSIONS);
    const suspHist = " A suspension has three stages: preparation (the note is consonant), suspension (it is held as the harmony changes beneath it, turning dissonant) and resolution (it falls a step to a consonance). The two figures give the held interval above the bass and its resolution.";
    if (rng.bool()) {
      return {
        prompt: `In figured bass, what does the suspension figure <b>${s.fig}</b> indicate?`,
        choices: choices(rng, s.desc, SUSPENSIONS.map((x) => x.desc).concat(NOT_SUSPENSIONS)),
        answer: s.desc,
        explanation: `<b>${s.fig}</b> means ${s.desc}.${suspHist}`,
      };
    }
    return {
      prompt: `Which figured-bass suspension is <b>${s.desc}</b>?`,
      choices: choices(rng, s.fig, SUSPENSIONS.map((x) => x.fig).concat(["5-4", "8-7", "6-5"])),
      answer: s.fig,
      explanation: `That is the <b>${s.fig}</b> suspension.${suspHist}`,
    };
  }

  // Diatonic 7th chords of a major key. The secondary 7ths are all of these
  // except the dominant 7th (V7).
  const DIATONIC_SEVENTHS = [
    { degree: 1, label: "Imaj7", degName: "tonic", quality: "major 7th", make: "a major triad with a major 7th" },
    { degree: 2, label: "ii7", degName: "supertonic", quality: "minor 7th", make: "a minor triad with a minor 7th" },
    { degree: 3, label: "iii7", degName: "mediant", quality: "minor 7th", make: "a minor triad with a minor 7th" },
    { degree: 4, label: "IVmaj7", degName: "subdominant", quality: "major 7th", make: "a major triad with a major 7th" },
    { degree: 5, label: "V7", degName: "dominant", quality: "dominant 7th", make: "a major triad with a minor 7th" },
    { degree: 6, label: "vi7", degName: "submediant", quality: "minor 7th", make: "a minor triad with a minor 7th" },
    { degree: 7, label: "viiø7", degName: "leading note", quality: "half-diminished 7th", make: "a diminished triad with a minor 7th" },
  ];
  const SECONDARY_SEVENTHS = DIATONIC_SEVENTHS.filter((d) => d.degree !== 5);
  function secondarySeventhQuestion(rng) {
    const key = pick(rng, ["C", "G", "D", "F", "Bb"]);
    const d = pick(rng, SECONDARY_SEVENTHS);
    const form = rng.int(0, 2);
    if (form === 0) {
      const notes = diatonicSeventh(key, "major", d.degree, 0);
      const spec = { clef: "treble", keySignature: M.keySignature(key, "major"), notes: [notes] };
      return {
        prompt: `In <b>${key} major</b>, name this diatonic 7th chord by Roman numeral.` + staffBlock(spec),
        a11yText: a11y(`In ${key} major, name this root-position diatonic 7th chord by Roman numeral.`, spec),
        choices: choices(rng, d.label, DIATONIC_SEVENTHS.map((x) => x.label)),
        answer: d.label,
        explanation: `Built on degree ${d.degree} (the ${d.degName}), this is <b>${d.label}</b> - ${d.make}.`,
        audio: () => audio().chord(notes),
      };
    }
    if (form === 1) {
      return {
        prompt: `In a major key, what is the quality of the diatonic 7th chord on the <b>${d.degName}</b> (<b>${d.label}</b>)?`,
        choices: choices(rng, d.quality, DIATONIC_SEVENTHS.map((x) => x.quality)),
        answer: d.quality,
        explanation: `<b>${d.label}</b> is ${d.make}, so it is a <b>${d.quality}</b> chord.`,
      };
    }
    const inv = pick(rng, [1, 2, 3]);
    const figures = ["7", "6/5", "4/3", "4/2"];
    const invNames = ["root position", "first inversion", "second inversion", "third inversion"];
    return {
      prompt: `The diatonic 7th chord <b>${d.label}</b> appears in <b>${invNames[inv]}</b>. What is its figured bass?`,
      choices: choices(rng, figures[inv], figures),
      answer: figures[inv],
      explanation: `Any 7th chord in ${invNames[inv]} is figured <b>${figures[inv]}</b>; the figures count intervals above the bass, whatever degree the 7th is built on.`,
    };
  }

  const CHROMATIC_CHORDS = [
    { name: "diminished 7th", desc: "four notes stacked in minor 3rds, often built on the leading note (vii°7), very tense", why: "stacking equal minor 3rds makes it symmetrical - it divides the octave into four equal parts, so it has no clear root and the same four notes can resolve to several different keys, which is exactly why composers use it to pivot between distant keys" },
    { name: "Neapolitan 6th", desc: "a major triad on the flattened supertonic (♭II), usually in first inversion, with a pre-dominant function", why: "flattening the supertonic puts a strong major chord a semitone above the tonic; in first inversion its bass (the subdominant) rises a step to the dominant while the flattened supertonic sinks toward the leading note, giving the dark colour and the pull toward V" },
    { name: "supertonic 7th", desc: "a 7th chord built on the second degree (ii7), often leading to V", why: "its notes overlap heavily with IV but its root lies a 5th above V, so it sets up the dominant with an even stronger root-motion pull" },
    { name: "dominant 7th", desc: "a major triad on the dominant with a minor 7th added (V7), resolving to the tonic", why: "the added 7th forms a tritone with the chord's 3rd, and that tritone's inward resolution is what drives the chord home to the tonic" },
  ];
  const DOMINANT_7TH = [[3, "major"], [5, "perfect"], [7, "minor"]];
  const about = (table, name) => table.find((x) => x.name === name);

  // A chord drawn in a key, asked both ways: name it, or pick its spelling.
  // Each chord is { name, called, notes, nearMisses? }; `nearMisses` replace
  // most of the other chords as distractors when its spelling is asked.
  // `nameOnly` keeps a chord out of the spelling form.
  function chordInKeyQuestion(rng, { k, sig, chords, c, ask, why, shown, play }) {
    const notes = placeFrom(c.notes, TREBLE_CHORD_FLOOR);
    const spec = { clef: "treble", keySignature: sig, notes: [notes] };
    const explanation = why + staffBlock({ clef: "treble", keySignature: sig, notes: shown || [notes] });
    if (c.nameOnly || rng.bool(0.6)) {
      return {
        prompt: `In <b>${k}</b>, ${ask}` + staffBlock(spec),
        a11yText: a11y(`In ${k}, ${ask}`, spec),
        choices: choices(rng, c.name, chords.map((x) => x.name)),
        answer: c.name,
        explanation,
        audio: play,
      };
    }
    const answer = noteList(c.notes);
    const others = c.nearMisses ? [...c.nearMisses, pick(rng, chords.filter((x) => x !== c)).notes] : chords.map((x) => x.notes);
    return {
      prompt: `In <b>${k}</b>, which notes form <b>${c.called}</b>?`,
      choices: choices(rng, answer, others.map(noteList)),
      answer,
      explanation,
      audio: play,
    };
  }

  // The Grade 7 chords of a key.
  function chromaticChordsIn(key, mode) {
    const tonic = M.parseSpelled(key, 4);
    const lead = M.transpose(tonic, 7, "major");
    const flat2 = M.transpose(tonic, 2, "minor");
    const n6bass = M.transpose(flat2, 3, "major");
    const [dom, sup] = [diatonicSeventh(key, mode, 5), diatonicSeventh(key, mode, 2)];
    const name = M.spelledName;
    const chord = (title, label, notes, how, extra) =>
      Object.assign({ name: title, called: `the ${title} (${label})`, label, notes, how, why: about(CHROMATIC_CHORDS, title).why }, extra);
    return [
      chord("diminished 7th", "vii°7", stack(lead, [[3, "minor"], [5, "diminished"], [7, "diminished"]]),
        `four notes stacked in minor 3rds on the leading note, ${name(lead)}`),
      chord("Neapolitan 6th", "♭IIb", stack(n6bass, [[3, "minor"], [6, "minor"]]),
        `a major triad on the flattened supertonic, ${name(flat2)}, in first inversion with its 3rd, ${name(n6bass)}, in the bass`,
        { nearMisses: [M.chordTriad(flat2, "major"), stack(n6bass, [[3, mode === "major" ? "major" : "minor"], [6, "major"]])] }),
      chord("dominant 7th", "V7", dom, `a major triad on the dominant, ${name(dom[0])}, with a minor 7th added`),
      chord("supertonic 7th", "ii7", sup,
        `the diatonic 7th chord on the supertonic, ${name(sup[0])}${mode === "minor" ? " (half-diminished in a minor key)" : ""}`),
    ];
  }

  function chromaticChordQuestion(rng) {
    const mode = rng.bool(0.6) ? "minor" : "major";
    const key = pick(rng, HARMONY_KEYS[mode]);
    const chords = chromaticChordsIn(key, mode);
    const c = pick(rng, chords);
    const k = `${keyName(key)} ${mode}`;
    const notes = placeFrom(c.notes, TREBLE_CHORD_FLOOR);
    return chordInKeyQuestion(rng, {
      k, sig: M.keySignature(key, mode), chords, c, ask: "which chord is this?",
      why: `${noteList(c.notes)} is <b>${c.called}</b> of ${k}: ${c.how}. ${cap(c.why)}.`,
      play: () => audio().chord(notes),
    });
  }

  const AUG_SIXTHS = [
    { name: "Italian 6th", desc: "augmented 6th + a major 3rd above the bass (three notes)", why: "the leanest of the three - it doubles the 3rd to fill out four-part texture" },
    { name: "French 6th", desc: "augmented 6th + major 3rd + augmented 4th above the bass", why: "the extra augmented 4th adds a second tritone, giving its distinctive tense, whole-tone-flavoured sound" },
    { name: "German 6th", desc: "augmented 6th + major 3rd + perfect 5th above the bass (enharmonically a dominant 7th)", why: "the added perfect 5th makes it sound exactly like a dominant 7th, so it needs careful voice-leading to dodge the parallel 5ths that would otherwise appear as it resolves" },
  ];
  // All three share the augmented 6th interval, which is why they resolve alike.
  const AUG6_RESOLVE = "All three are spelled around an <b>augmented 6th</b> (e.g. A♭ below, F♯ above): that interval strains to expand <i>outward</i> by a semitone in each direction onto the octave of the dominant, which is what gives every augmented 6th chord its strong pull to V.";
  // The three augmented 6ths of a key on the flattened submediant, plus the
  // dominant 7th that sounds like the German 6th but is spelled with a minor 7th.
  function augmentedSixthsIn(key) {
    const bass = M.transpose(M.parseSpelled(key, 4), 6, "minor");
    const sixth = (title, intervals, extra) =>
      Object.assign({ called: `the ${title}`, notes: stack(bass, intervals) }, about(AUG_SIXTHS, title), extra);
    return [
      sixth("Italian 6th", [[3, "major"], [6, "augmented"]],
        { nearMisses: [stack(bass, [[3, "major"], [7, "minor"]]), stack(bass, [[3, "minor"], [6, "augmented"]])] }),
      sixth("French 6th", [[3, "major"], [4, "augmented"], [6, "augmented"]]),
      sixth("German 6th", [[3, "major"], [5, "perfect"], [6, "augmented"]]),
      { name: "dominant 7th", notes: stack(bass, DOMINANT_7TH), nameOnly: true },
    ];
  }

  function augmentedSixthQuestion(rng) {
    const mode = rng.bool(0.6) ? "minor" : "major";
    const key = pick(rng, HARMONY_KEYS[mode]);
    const chords = augmentedSixthsIn(key);
    const c = pick(rng, chords);
    const notes = placeFrom(c.notes, TREBLE_CHORD_FLOOR);
    const bass = M.spelledName(notes[0]);
    let why, play;
    if (c.nameOnly) {
      why = `${noteList(notes)} is a <b>dominant 7th</b>. Its top note, ${M.spelledName(notes[3])}, is a <b>minor 7th</b> above ${bass}, not an augmented 6th: it sounds exactly like a German 6th but is spelled as the dominant 7th of ${bass}, so it resolves to a chord on ${M.spelledName(M.transpose(notes[0], 4, "perfect"))}, not to V.`;
      play = () => audio().chord(notes);
    } else {
      const dominant = stack(M.transpose(notes[0], 2, "minor", -1), [[3, "major"], [5, "perfect"], [8, "perfect"]]);
      why = `${noteList(notes)} is the <b>${c.name}</b>. Above the flattened submediant, ${bass}, it has ${c.desc}: ${c.why}. ${AUG6_RESOLVE}`;
      play = () => audio().events(resolving(notes, dominant));
    }
    return chordInKeyQuestion(rng, {
      k: `${keyName(key)} ${mode}`, sig: M.keySignature(key, mode), chords, c, ask: "which chord is this?", why, play,
    });
  }

  // Secondary dominant 7ths of a major key: V7 of each chord from ii to vi.
  const SECONDARY_TARGETS = [{ degree: 2, label: "ii" }, { degree: 3, label: "iii" }, { degree: 4, label: "IV" }, { degree: 5, label: "V" }, { degree: 6, label: "vi" }];
  function secondaryDominantsIn(key) {
    const scale = M.scale(key, "major");
    return SECONDARY_TARGETS.map((t) => {
      const target = scale[t.degree - 1];
      const name = `V7/${t.label}`;
      return { name, called: name, target, targetLabel: t.label, degree: t.degree, notes: stack(M.transpose(target, 5, "perfect"), DOMINANT_7TH) };
    });
  }

  function secondaryDominantQuestion(rng) {
    const key = pick(rng, HARMONY_KEYS.major);
    const chords = secondaryDominantsIn(key);
    const c = pick(rng, chords);
    const k = `${keyName(key)} major`;
    const sig = M.keySignature(key, "major");
    const notes = placeFrom(c.notes, TREBLE_CHORD_FLOOR);
    const resolution = placeFrom(M.triad(key, "major", c.degree), TREBLE_CHORD_FLOOR);
    const outside = c.notes.filter((n) => n.accidental !== M.keyAccidental(sig, n.letter));
    const chromatic = outside.length ? ` Its ${outside.map((n) => M.spelledName(n)).join(" and ")} ${outside.length > 1 ? "are" : "is"} not in ${k}.` : "";
    const target = M.spelledName(c.target);
    return chordInKeyQuestion(rng, {
      k, sig, chords, c, ask: "this is a secondary dominant 7th. Label it.",
      why: `${noteList(c.notes)} is the dominant 7th of ${target}, so it is <b>${c.name}</b>: its root, ${M.spelledName(c.notes[0])}, is a perfect 5th above ${target}, and it resolves to chord ${c.targetLabel}.${chromatic}`,
      shown: [notes, resolution],
      play: () => audio().events(resolving(notes, resolution)),
    });
  }

  // === Curriculum tree ====================================================

  const grades = [
    {
      grade: 1, title: "Grade 1", role: "practice",
      topics: [
        {
          id: "g1-notes", title: "Reading notes (treble & bass)",
          why: "The two staves are one system split around middle C - learn the landmark lines and you can read either clef without counting up from the bottom every time.",
          what: "<p>Treble lines are <b>E G B D F</b>, spaces <b>F A C E</b>; bass lines are <b>G B D F A</b>, spaces <b>A C E G</b>. Middle C sits one ledger line below the treble staff and one above the bass.</p><p class=\"muted\" style=\"font-size:.9em\"><b>Why those squiggles?</b> Both clefs are stylised letters that medieval scribes wrote on a line to fix its pitch. The treble clef is an ornate <b>G</b> - its curl circles the line that is G; the bass clef is an <b>F</b> - its two dots sit either side of the F line. So each clef literally points at the note it names.</p>",
          questions: QM([
            Q("notation.note.construct", "Construct notes on the staff", "notation", "construct", 1, buildNoteQuestion),
            Q("notation.note.read", "Read notes in treble and bass clef", "notation", "recognise", 1, readNotesQuestion),
          ], (rng) => rng.bool(0.3) ? 0 : 1),
        },
        {
          id: "g1-rhythm", title: "Note values, tones & semitones",
          why: "Everything in rhythm is built by halving: each value splits into two of the next. And every scale is just a pattern of tones and semitones.",
          what: "<p>A semibreve = 2 minims = 4 crotchets = 8 quavers = 16 semiquavers. A <b>semitone</b> is the smallest step (one key on the piano); a <b>tone</b> is two semitones.</p><p class=\"muted\" style=\"font-size:.9em\"><b>Where the names come from:</b> these are medieval fossils. The breve was the original unit; semibreve means half a breve. Minim comes from Latin <i>minima</i> (smallest - it was the shortest note early notation could write). Crotchet is from French <i>crochet</i> (a little hook - the name first described a note with a hooked flag on its stem). Quaver means to shake or tremble (it moves so fast). American names - whole, half, quarter, eighth - just make the halving hierarchy explicit.</p>",
          questions: QM([
            Q("rhythm.note-values.g1", "Relate basic note values", "rhythm", "calculate", 1, noteValueQuestion),
            Q("intervals.tone-semitone", "Distinguish tones and semitones", "intervals", "recognise", 1, toneSemitoneQuestion),
          ], (rng) => rng.bool() ? 0 : 1),
        },
        {
          id: "g1-keys", title: "C, G, D & F major",
          why: "C major uses only the white keys. Start the same tone-tone-semitone pattern on any other note and some notes must be raised or lowered to fit it: from G you need F♯, from F you need B♭. G and F lie a 5th either side of C, and each needs just one accidental, which is where the circle of fifths begins.",
          history: "The flat, natural and sharp signs all began as the letter b. Medieval singers wrote a round b for the 'soft' B (our B♭) and a square b for the 'hard' B (our B♮). The round b became ♭; the square b became both ♮ and ♯.",
          what: "<p>C major (no sharps or flats), then G major (1 sharp) and D major (2 sharps) clockwise, and F major (1 flat) anticlockwise. Plus naming simple intervals by number, and numbering each note of the scale as a degree, counting the tonic as 1.</p>",
          questions: QM([
            Q("keys.signature.g1", "Recognise Grade 1 key signatures", "keys", "recognise", 1, (rng) => keySigSubset(rng, ["C", "G", "D", "F"])),
            Q("intervals.number.g1", "Count intervals by number", "intervals", "calculate", 1, (rng) => intervalNumberQuestion(rng, ["C", "G", "D", "F"])),
            Q("keys.degree-number.g1", "Number the degrees of Grade 1 scales", "keys", "recognise", 1, (rng) => degreeNumberQuestion(rng, ["C", "G", "D", "F"])),
          ], (rng) => { const r = rng.next(); return r < 0.4 ? 0 : r < 0.7 ? 1 : 2; }),
        },
        {
          id: "g1-time", title: "Time signatures & beats",
          why: "Two numbers stacked at the start of a piece tell you how to feel it: how many beats fill a bar, and which note value <i>is</i> the beat. They look like a fraction but aren't one - the bar is a measure of time, not a sum.",
          what: "<p>The <b>top</b> number counts the beats per bar; the <b>bottom</b> names the beat by how many fit a semibreve (2 = minim, 4 = crotchet, 8 = quaver). So <b>2/4</b> is two crotchet beats, <b>3/4</b> three, <b>4/4</b> four. Bar-lines fall after each full group of beats.</p><p class=\"muted\" style=\"font-size:.9em\"><b>Why a bottom number at all?</b> Because every note value is built by halving the semibreve, any beat unit is a power of two - which is exactly what the bottom number reports. Bar-lines came surprisingly late: Renaissance singers read unbarred parts, each in its own part-book. Barring grew out of keyboard and lute tablature and only became regular in the 17th century.</p>",
          questions: QM([
            Q("rhythm.time-signature.simple.g1", "Interpret simple time signatures", "rhythm", "calculate", 1, simpleTimeQuestion),
            Q("rhythm.bar-completion.g1", "Complete a bar with one note or rest", "rhythm", "calculate", 1, barCompletionQuestion),
          ], (rng) => rng.bool() ? 0 : 1),
        },
        {
          id: "g1-triad", title: "The tonic triad",
          why: "Stack a 3rd and a 5th on the key note and you have the tonic triad, the principal point of rest in common-practice tonal music. It is one historically important way to organise harmony, not a physical template for every chord or musical tradition.",
          history: "<i>Triad</i> is from Latin <i>trias</i>, 'a group of three'. The German theorist Johannes Lippius is credited with the term <i>trias harmonica</i>, 'harmonic triad', in 1612.",
          what: "<p>A <b>triad</b> is three notes a 3rd apart: a root, the note a 3rd above, and the note a 5th above. Built on the <b>tonic</b> (the key note), it is the <b>tonic triad</b> - C-E-G in C major. It is the most stable chord in the key, which is why so many pieces begin and end on it.</p>",
          questions: QM([
            Q("harmony.tonic-triad.construct.g1", "Construct tonic triads", "harmony", "construct", 1, (rng) => buildTonicTriadQuestion(rng, ["C", "G", "D", "F"])),
            Q("harmony.tonic-triad.identify.g1", "Identify tonic triads", "harmony", "recognise", 1, (rng) => tonicTriadQuestion(rng, ["C", "G", "D", "F"])),
          ], (rng) => rng.bool(0.35) ? 0 : 1),
        },
        {
          id: "g1-terms", title: "Everyday terms & signs",
          why: "Notes alone don't say how fast, how loud, or how smoothly to play. A shared set of short words lets a composer say that on the page, and any player who knows the words can follow them, whatever language they speak.",
          history: "The words are mostly Italian because opera, the sonata and the concerto took shape in Italy in the 17th and early 18th centuries, and Italian musicians worked all over Europe. Their working vocabulary became everyone's.",
          what: "<p>The common speed words (<i>Adagio, Andante, Allegro</i>), the loud/soft marks (<i>p, f, mf</i>), the gradual changes (<i>crescendo, diminuendo, ritardando</i>), the touch marks (<i>legato, staccato</i>) and the little words <i>molto</i> and <i>poco</i>.</p><p>The signs: staccato dots, accents, slurs and ties, crescendo and diminuendo hairpins, and repeat marks.</p>",
          questions: termsAndSigns(1),
        },
      ],
    },
    {
      grade: 2, title: "Grade 2", role: "practice",
      topics: [
        {
          id: "g2-keys", title: "More keys, major & minor",
          why: "A major key a 5th higher keeps all but one note of the old key, and the one that changes is raised to become its new leading note. So each step round the circle of fifths adds exactly one sharp (or, going the other way, one flat). A relative minor shares its major's signature because it uses the same seven notes, starting from the major's 6th.",
          what: "<p>Major keys out to A, B♭ and E♭, plus the minor keys <b>A, E and D minor</b> - the relative minors of C, G and F major. The minor's signature comes from its <i>relative major</i>.</p>",
          questions: QM([
            Q("keys.signature.major.g2", "Recognise Grade 2 major key signatures", "keys", "recognise", 2, (rng) => keySigSubset(rng, ["G", "D", "A", "F", "Bb", "Eb"])),
            Q("keys.signature.minor.g2", "Recognise Grade 2 minor key signatures", "keys", "recognise", 2, (rng) => keySigSubset(rng, ["A", "E", "D"], "minor")),
            Q("keys.relative.g2", "Pair relative major and minor keys", "keys", "recognise", 2, (rng) => relativeKeyQuestion(rng, ["C", "G", "F"])),
            Q("keys.degree-number.g2", "Number the degrees of Grade 2 scales", "keys", "recognise", 2, (rng) => degreeNumberQuestion(rng, ["A", "Bb", "Eb"], ["A", "E", "D"])),
          ], (rng) => { const r = rng.next(); return r < 0.35 ? 0 : r < 0.55 ? 1 : r < 0.75 ? 2 : 3; }),
        },
        {
          id: "g2-time", title: "Minim-beat & quaver-beat metres, and triplets",
          why: "The beat isn't always a crotchet. A minim can be the beat (2/2, 3/2, 4/2) or a quaver can (3/8) - the bottom number tells you which. And a triplet lets three notes share the space of two, borrowing a moment of the compound feel inside simple time.",
          what: "<p>The <b>bottom</b> number still names the beat by how many fill a semibreve: 2 = minim, 4 = crotchet, 8 = quaver. So <b>2/2</b> is two minim beats, <b>3/2</b> three, <b>4/2</b> four, and <b>3/8</b> three quaver beats. A <b>triplet</b> fits three equal notes into the time of two, marked with a small <b>3</b>.</p>",
          questions: QM([
            Q("rhythm.time-signature.simple.g2", "Interpret Grade 2 time signatures", "rhythm", "calculate", 2, (rng) => simpleTimeQuestion(rng, GRADE2_TIME_SIGS)),
            Q("rhythm.tuplet.triplet", "Recognise triplets", "rhythm", "recognise", 2, (rng) => tupletQuestion(rng, "triplet")),
          ], (rng) => rng.bool(0.75) ? 0 : 1),
        },
        {
          id: "g2-intervals", title: "Intervals by number",
          why: "Counting letter names gives an interval a number that ignores sharps and flats: C-E and C♯-E♭ are both 3rds, though they span different numbers of semitones. The number tells you how the notes sit on the staff; the exact size, the quality, is a separate fact you add later.",
          history: "Interval names are ordinal numbers inherited from Latin (<i>tertia</i>, 'third'; <i>quinta</i>, 'fifth'). Ordinals count positions starting from the first, so both end notes are counted and a note against itself is a unison, 'one', never zero. The older Greek names counted the same way: the 5th was <i>diapente</i>, 'through five'.",
          what: "<p>Count the lower note as 1 and step up the letters to the higher note. C up to G is C-D-E-F-G = a 5th. The same count works regardless of any sharps or flats.</p>",
          questions: Q("intervals.number.g2", "Count Grade 2 intervals by number", "intervals", "calculate", 2, (rng) => intervalNumberQuestion(rng, ["C", "G", "D", "A", "F", "Bb"])),
        },
        {
          id: "g2-rhythm", title: "Note values & rests",
          why: "Rests mirror note values because a player who stops still has to know exactly when to come back in. A dot adds half the value again, which is how a system built entirely by halving gets a note worth three of the next value down.",
          what: "<p>The same halving relationships extend to rests, which mirror the note values. Knowing how many of one value fill another is the key skill.</p><p>A <b>dot</b> adds half the note's value again, so a dotted note holds three of the next value down: a <b>dotted semibreve</b> lasts three minims, a dotted minim three crotchets. Rests take dots too: a <b>dotted crotchet rest</b> is three quavers' silence, a <b>dotted quaver rest</b> three semiquavers'.</p><p class=\"muted\" style=\"font-size:.9em\"><b>Why notate silence at all?</b> Early plainchant had no rests - a single voice simply paused. Rests became essential once medieval polyphony wove several independent lines together: to keep parts lined up, a singer needed to count exactly how long to wait, so each note value was given a matching symbol for its silence. Franco of Cologne's mensural notation (c.1280) already had them.</p>",
          questions: Q("rhythm.note-values.g2", "Relate Grade 2 note values and rests", "rhythm", "calculate", 2, dottedPairQuestion),
        },
        {
          id: "g2-triad", title: "Tonic triads, major & minor",
          why: "Lower the 3rd of a major triad by a semitone and you have a minor triad: the root and 5th stay put and only the 3rd changes. That one note is the whole difference between the two chords.",
          history: "<i>Major</i> and <i>minor</i> are Latin for 'greater' and 'lesser': the major 3rd is the larger of the two 3rds.",
          what: "<p>The tonic triad is still root + 3rd + 5th on the key note. In a <b>minor</b> key the 3rd is a semitone lower than in major (A-C-E, not A-C♯-E), which is the whole difference in colour. The 5th is unchanged.</p>",
          questions: QM([
            Q("harmony.tonic-triad.construct.g2", "Construct Grade 2 tonic triads", "harmony", "construct", 2, (rng) => buildTonicTriadQuestion(rng, ["C", "G", "D", "F", "Bb"])),
            Q("harmony.tonic-triad.identify.g2", "Identify major and minor tonic triads", "harmony", "recognise", 2, (rng) => tonicTriadQuestion(rng, ["C", "G", "D", "F", "Bb", "A", "Eb"], ["A", "E", "D"])),
          ], (rng) => rng.bool(0.3) ? 0 : 1),
        },
        {
          id: "g2-terms", title: "More terms & signs",
          why: "Navigation signs let a repeated section be written once: the player is sent back to the start, or to a sign, and told where to stop. The other new words fill in the extremes of speed and volume and more shades of character.",
          history: "The navigation words are plain Italian: <i>da capo</i> means 'from the head' (the beginning), <i>dal segno</i> 'from the sign', <i>fine</i> 'end' and <i>coda</i> 'tail'.",
          what: "<p>Faster and slower extremes (<i>Presto, Grave, Vivace</i>), the loud/soft extremes (<i>pp, ff</i>), the navigation signs (<i>Da capo, Dal segno, Fine, Coda</i>) expressive words like <i>cantabile</i> and <i>espressivo</i>, and qualifiers like <i>sempre</i>, <i>senza</i> and <i>ma non troppo</i>.</p><p>The signs: tenuto lines, the pause, first- and second-time bars and pedal marks.</p>",
          questions: termsAndSigns(2),
        },
      ],
    },
    {
      grade: 3, title: "Grade 3", role: "practice",
      topics: [
        {
          id: "g3-melodic", title: "The three minor scales",
          why: "Natural minor has no leading note: its 7th sits a whole tone below the tonic, so it lacks the semitone pull into the tonic that makes a cadence sound final. Harmonic minor raises the 7th to get that pull back, which gives the dominant chord its leading note (hence 'harmonic'), but leaves an awkward augmented 2nd between the 6th and 7th. Melodic minor smooths that gap for a tune (hence 'melodic') by raising the 6th too on the way up, then falls back to the natural form on the way down, where no leading note is needed.",
          what: "<p><b>Natural</b> minor uses the key signature as-is; <b>harmonic</b> minor raises the 7th (making an augmented 2nd); <b>melodic</b> minor raises the 6th and 7th ascending, reverting descending.</p>",
          questions: QM([
            Q("keys.minor-scale.construct-leading-note", "Construct the harmonic-minor leading note", "keys", "construct", 3, buildHarmonicSeventhQuestion),
            Q("keys.minor-scale.melodic-descending", "Recognise melodic minor in each direction", "keys", "recognise", 3, melodicMinorQuestion),
            Q("keys.minor-scale.forms", "Distinguish the three minor-scale forms", "keys", "recognise", 3, minorFormQuestion),
          ], (rng) => { const r = rng.next(); return r < 0.25 ? 0 : r < 0.45 ? 1 : 2; }),
        },
        {
          id: "g3-keys", title: "Keys up to 4 sharps and flats",
          why: "Each step further round the circle adds one more accidental, and the new one is always in the same place in the scale: a new sharp is the new key's leading note, and a new flat is the new key's 4th. A relative minor starts on its major's 6th, a minor 3rd below the major's tonic, and borrows its signature.",
          what: "<p>All major and minor keys up to <b>four sharps or flats</b>: the majors C, G, D, A, E and F, B♭, E♭, A♭, and the minors A, E, B, F♯, C♯ and D, G, C, F. A minor key takes the key signature of its relative major, a minor 3rd above it.</p><p>Each new key brings its tonic triad and its scale degrees, numbered from the tonic as 1.</p>",
          questions: QM([
            Q("keys.signature.major.g3", "Recognise Grade 3 major key signatures", "keys", "recognise", 3, (rng) => keySigSubset(rng, GRADE3_MAJOR_KEYS)),
            Q("keys.signature.minor.g3", "Recognise Grade 3 minor key signatures", "keys", "recognise", 3, (rng) => keySigSubset(rng, GRADE3_MINOR_KEYS, "minor")),
            Q("keys.degree-number.g3", "Number the degrees of Grade 3 scales", "keys", "recognise", 3, (rng) => degreeNumberQuestion(rng, GRADE3_NEW_MAJORS, GRADE3_NEW_MINORS)),
            Q("harmony.tonic-triad.identify.g3", "Identify Grade 3 tonic triads", "harmony", "recognise", 3, (rng) => tonicTriadQuestion(rng, GRADE3_NEW_MAJORS, GRADE3_NEW_MINORS)),
            Q("harmony.tonic-triad.construct.g3", "Construct Grade 3 tonic triads", "harmony", "construct", 3, (rng) => buildTonicTriadQuestion(rng, GRADE3_NEW_MAJORS, GRADE3_NEW_MINORS)),
          ], (rng) => { const r = rng.next(); return r < 0.3 ? 0 : r < 0.6 ? 1 : r < 0.75 ? 2 : r < 0.88 ? 3 : 4; }),
        },
        {
          id: "g3-compound", title: "Simple & compound time",
          why: "Whether each beat divides into three or two is what separates 6/8 from 2/4: both have two beats in a bar, but in 6/8 each beat splits into three quavers. How a written metre actually sounds, lilting or marching, still depends on tempo, accent and performance style.",
          history: "Medieval mensural notation called triple division <i>perfect</i> and duple <i>imperfect</i>, and marked them with a full circle and a broken one. That broken circle survives as the C sign for 4/4: it was never a C for 'common time'.",
          what: "<p>In compound time (6/8, 9/8, 12/8) the beat is a dotted note dividing into three; divide the top number by three for the number of beats.</p>",
          questions: Q("rhythm.metre.simple-compound", "Classify simple and compound metre", "rhythm", "recognise", 3, timeClassifyQuestion),
        },
        {
          id: "g3-quality", title: "Interval quality", domain: "Physics",
          why: "Interval numbers count letters, so two 3rds can differ by a semitone: C-E spans four semitones (major), C-E♭ three (minor). Quality names the exact size. 4ths, 5ths and octaves don't come in a major and minor pair the way 3rds do; their usual size is called perfect.",
          history: "'Perfect' and 'imperfect' come from medieval classifications of consonance: the unison, 4th, 5th and octave were the perfect consonances, 3rds and 6ths imperfect. Simple frequency ratios help explain how some of these intervals sound, but how they feel in music also depends on style, timbre, context and learned convention.",
          what: "<p>2nds, 3rds, 6ths and 7ths are major or minor; unisons, 4ths, 5ths and octaves are perfect. One semitone outside gives augmented or diminished.</p>",
          questions: QM([
            Q("intervals.quality.construct.g3", "Construct intervals by quality", "intervals", "construct", 3, (rng) => buildIntervalAboveQuestion(rng, M.LETTERS)),
            Q("intervals.quality.identify.g3", "Identify interval number and quality", "intervals", "calculate", 3, intervalQuestion),
          ], (rng) => rng.bool(0.3) ? 0 : 1),
        },
        {
          id: "g3-notation", title: "Demisemiquavers & octave transposition",
          why: "Note values halve without end, so the demisemiquaver is just the next rung down. An octave line exists because notes far above or below the staff need stacks of ledger lines that are slow to read; moving the line an octave keeps every letter name and changes only the register.",
          history: "<i>Demisemiquaver</i> stacks two 'halves' onto quaver: <i>demi</i> and <i>semi</i> both mean half, so it is half of half a quaver. <i>8va</i> abbreviates Italian <i>ottava</i>, 'octave'.",
          what: "<p>A <b>demisemiquaver</b> is half a semiquaver: two of them fill one semiquaver, 32 fill a semibreve. The halving just continues. <b>Octave transposition</b> rewrites a melody an octave higher or lower; because an octave is the 'same note' higher, every letter name and interval is kept - only the octave number changes, which is how a part hops between treble and bass clef without ledger-line pile-ups.</p>",
          questions: QM([
            Q("rhythm.note-values.demisemiquaver", "Relate demisemiquaver values", "rhythm", "calculate", 3, (rng) => noteValueQuestion(rng, VALUE_PAIRS_DEMI)),
            Q("notation.transpose.octave", "Transpose notation by an octave", "notation", "calculate", 3, octaveTransposeQuestion),
          ], (rng) => rng.bool() ? 0 : 1),
        },
        {
          id: "g3-terms", title: "Terms & signs",
          why: "Once speed and volume are covered, the next things a composer needs to ask for are character (<i>grazioso</i>, <i>agitato</i>), how the sound is made (<i>pizzicato</i>, <i>arco</i>) and sudden stresses (<i>sf</i>, <i>fp</i>).",
          history: "Many terms are everyday Italian words: <i>sforzando</i> means 'forcing', <i>pizzicato</i> 'pinched', <i>arco</i> 'bow' and <i>rubato</i> 'robbed', time taken from one note and given back to another.",
          what: "<p>Character and mood (<i>grazioso, con brio, tranquillo, agitato</i>), string touch (<i>pizzicato, arco</i>), sudden accents (<i>sforzando, fortepiano</i>), the flexible-time word <i>rubato</i>, and <i>subito</i>, <i>assai</i> and <i>quasi</i>.</p><p>The signs: staccatissimo and marcato, and the <i>8va</i> line.</p>",
          questions: termsAndSigns(3),
        },
      ],
    },
    {
      grade: 4, title: "Grade 4", role: "practice",
      topics: [
        {
          id: "g4-degree-names", title: "Technical names of scale degrees",
          why: "Naming a note by its place relative to the tonic, rather than by its letter, works the same in every key, so it describes the note's role. Most names are positional: the dominant is the 5th above the tonic, the subdominant the 5th below it, the mediant halfway (a 3rd) from tonic up to dominant, and the submediant halfway from tonic down to subdominant. The leading note is the one name that describes behaviour: a semitone below the tonic, it leads up into it.",
          history: "<i>Mediant</i> comes from Latin for 'in the middle'. The subdominant ('under-dominant') appears as <i>soudominant</i> in Dandrieu's 1719 treatise on accompaniment, and Rameau took it up in 1726 as the dominant's mirror image a 5th below the tonic.",
          what: "<p>The seven degrees, in order: <b>tonic, supertonic, mediant, subdominant, dominant, submediant, leading note</b>. The subdominant sits a 5th <i>below</i> the tonic (mirroring the dominant a 5th above), and the leading note is only a semitone below the tonic in major and harmonic/melodic (ascending) minor. In natural minor the unraised 7th is a whole tone below the tonic and is called the <i>subtonic</i> instead - it doesn't lean into the tonic the way a true leading note does.</p>",
          questions: Q("keys.scale-degree.names", "Name scale-degree functions", "keys", "recognise", 4, degreeNameQuestion),
        },
        {
          id: "g4-intervals", title: "Intervals by number and quality",
          why: "An interval's <i>number</i> (count the letter names) and its <i>quality</i> (the exact semitone span) are two separate facts. That's why C-E and C-Eb are both 'thirds' yet sound different: same number, different quality.",
          what: "<p>Count letter names inclusively for the number (C up to E = C,D,E = a 3rd). Then size it: major/minor for 2nds 3rds 6ths 7ths, perfect for unison 4th 5th octave, with augmented/diminished one semitone outside.</p><p>Measure between <i>any</i> two notes of a key, not just up from the tonic, and the augmented and diminished intervals appear on their own: the 4th to the 7th of a major scale is an <b>augmented 4th</b> (F up to B in C major), and the raised 7th of harmonic minor gives an <b>augmented 2nd</b> from the 6th and a <b>diminished 7th</b> up to the 6th (G♯ up to F in A minor).</p>",
          questions: QM([
            Q("intervals.quality.construct.g4", "Construct Grade 4 intervals", "intervals", "construct", 4, buildG4IntervalQuestion),
            Q("intervals.quality.identify.g4", "Identify Grade 4 intervals", "intervals", "calculate", 4, g4IntervalQuestion),
          ], (rng) => rng.bool(0.3) ? 0 : 1),
        },
        {
          id: "g4-key-signatures", title: "Keys up to 5 sharps and flats",
          why: "Key signatures aren't arbitrary - they fall straight out of the circle of fifths. Each step clockwise adds one sharp, each step anticlockwise adds one flat, always in a fixed order (FCGDAEB / BEADGCF). That order isn't arbitrary either: each new sharp is a 5th above the previous one (F♯→C♯→G♯→...), and each new flat a 5th below (B♭→E♭→A♭→...). The same interval that generates the keys generates their accidentals.",
          what: "<p>This level covers all major and minor keys up to five sharps and five flats, in both clefs, plus harmonic and melodic minor forms.</p>",
          questions: Q("keys.signature.g4", "Recognise Grade 4 key signatures", "keys", "recognise", 4, keySignatureQuestion),
        },
        {
          id: "g4-alto-clef", title: "The alto (C) clef", domain: "History",
          why: "The viola's range sits between the treble and bass staves, so either of those clefs would need many ledger lines. The alto clef puts middle C on the middle line, which keeps most viola notes on the staff.",
          history: "The clef sign is a stylised letter C. Medieval scribes fixed the pitch of a staff by writing a letter on one of its lines; the treble clef is a stylised G and the bass clef an F. The C clef could sit on different lines for different voices, which is why alto and tenor versions both survive.",
          what: "<p>The alto clef is a <b>C clef</b>: its centre marks <b>middle C (C4)</b>, which sits on the <b>middle line</b>. From there, read up and down in line/space steps just like any clef. The lines from bottom to top are <b>F A C E G</b>; the spaces are <b>G B D F</b>.</p>",
          questions: Q("notation.clef.alto", "Read the alto clef", "notation", "recognise", 4, altoClefQuestion),
        },
        {
          id: "g4-double-acc", title: "Double sharps/flats & enharmonics",
          why: "Double accidentals keep spelling consistent inside a key - the leading note of G# minor is F𝄪, not G, because every scale needs one of each letter name.",
          what: `<p>A <b>double sharp</b> ${N.glyphBeside("double sharp")} raises a note two semitones; a <b>double flat</b> ${N.glyphBeside("double flat")} lowers it two. Two notes that sound identical but are spelled differently - like F𝄪 and G, or G♯ and A♭ - are <b>enharmonic equivalents</b>. Which spelling you use depends on the key and the musical direction.</p>`,
          questions: Q("notation.enharmonic.double-accidentals", "Resolve double accidentals and enharmonics", "notation", "calculate", 4, enharmonicQuestion),
        },
        {
          id: "g4-time", title: "Time, duplets, double dots & the breve",
          why: "Whether a beat splits in two or in three is what gives a march its stride and a jig its lilt - it's the difference between simple and compound time.",
          history: "The breve's name is Latin <i>brevis</i>, 'short'. In medieval notation it was shorter than the long (<i>longa</i>) and the maxima; as music came to be written in ever shorter values, the breve ended up the longest note still in common use.",
          what: "<p>In <b>simple time</b> (2/4, 3/4, 4/4) each beat divides into two. In <b>compound time</b> (6/8, 9/8, 12/8) each beat is a <i>dotted</i> note that divides into three; the top number divided by three gives the number of beats. The same rules cover the other beat lengths: <b>4/8</b> is four quaver beats, <b>6/4</b> and <b>9/4</b> have dotted-minim beats, and <b>6/16</b>, <b>9/16</b> and <b>12/16</b> have dotted-quaver beats. A <b>dot</b> adds half a note's value, a <b>second dot</b> adds half again. A <b>duplet</b> fits two notes into the time of three; a <b>triplet</b> fits three into the time of two. The <b>breve</b> is the longest common value - twice a semibreve.</p>",
          questions: QM([
            Q("rhythm.note-values.breve", "Relate the breve to shorter values", "rhythm", "calculate", 4, breveValueQuestion),
            Q("rhythm.note-values.double-dotted", "Calculate double-dotted note values", "rhythm", "calculate", 4, dottedValueQuestion),
            Q("rhythm.tuplet.duplet", "Recognise duplets", "rhythm", "recognise", 4, (rng) => tupletQuestion(rng, "duplet")),
            Q("rhythm.metre.simple-compound.g4", "Classify stage-four metres", "rhythm", "recognise", 4, (rng) => timeClassifyQuestion(rng, 4)),
          ], (rng) => rng.int(0, 3)),
        },
        {
          id: "g4-triads", title: "Tonic, subdominant & dominant triads",
          why: "I, IV and V between them contain all seven notes of the scale - which is why so much music is built from just these three chords.",
          what: "<p>A <b>triad</b> stacks two 3rds: a root, a 3rd and a 5th, all in <b>root position</b>. The three primary triads are built on the <b>tonic (I)</b>, <b>subdominant (IV)</b> and <b>dominant (V)</b>. Inversions of these chords are a Grade 5 topic.</p>",
          questions: Q("harmony.primary-triads.function", "Identify primary-triad functions", "harmony", "recognise", 4, triadFunctionQuestion),
        },
        {
          id: "g4-ornaments", title: "Ornaments", domain: "History",
          why: "An ornament sign packs a short group of decorating notes into one symbol, so the score stays readable and the player knows which decoration is meant.",
          history: "In the Baroque period singers and players were expected to decorate melodies themselves, and much of this was improvised rather than written. Signs let composers ask for particular decorations, though exactly how each was played varied by country and period. <i>Mordent</i> comes from Italian <i>mordente</i>, 'biting'.",
          what: "<p>The common ornaments: the <b>trill</b> (rapid alternation with the note above), the <b>upper</b> and <b>lower mordent</b> (one quick alternation above or below), the <b>turn</b> (above-note-below-note), and the grace notes - the crushed <b>acciaccatura</b> and the leaning <b>appoggiatura</b>.</p><p>Each has its own sign: <b>tr</b> for the trill, a short zigzag for the upper mordent and the same zigzag with a vertical stroke for the lower, a sideways S for the turn, and a small grace note before the main note - with a stroke through its stem for the acciaccatura, without one for the appoggiatura.</p>",
          questions: Q("terminology.ornaments.sound", "Recognise ornament signs", "terminology", "recognise", 4, ornamentQuestion),
        },
        {
          id: "g4-chromatic", title: "The chromatic scale",
          why: "Major and minor scales pick seven notes and skip the rest. The chromatic scale skips nothing: it walks all twelve semitones in the octave, the complete palette every other scale is carved from.",
          history: "<i>Chromatic</i> comes from Greek <i>chroma</i>, 'colour'. Ancient Greek theory used it as the name of one of its three kinds of tetrachord (a four-note scale segment).",
          what: "<p>A <b>chromatic scale</b> rises or falls entirely by <b>semitones</b>, so it sounds all twelve different pitches before repeating at the octave. The name is from Greek <i>chroma</i> (colour) - the extra notes 'colour' the plain diatonic scale. The seven notes of a major scale plus these five in-between notes make the full twelve.</p><p>Written out, a chromatic scale must move only by semitones, sound each pitch once before the octave, and use no letter name more than twice. One reliable spelling (the 'harmonic' chromatic scale) keeps the tonic and dominant letters once each and uses every other letter twice, the same way up and down: C D♭ D E♭ E F F♯ G A♭ A B♭ B C.</p>",
          questions: Q("keys.scale.chromatic", "Recognise chromatic-scale spelling", "keys", "recognise", 4, chromaticScaleQuestion),
        },
        {
          id: "g4-terms", title: "Terms & signs",
          why: "Composers write directions in whatever language they choose, and from the late 19th century many French composers used French, so reading their scores means knowing the French words too.",
          history: "Debussy and Ravel are well-known examples: Debussy's piano preludes are marked in French, such as <i>Très calme et doucement expressif</i>, rather than in Italian.",
          what: "<p>The remaining everyday Italian terms - the dying-away dynamics (<i>smorzando, perdendosi</i>), <i>tacet</i> ('silent - do not play') and the rest - and the common <b>French</b> terms (<i>lent, vif, cédez, en dehors, très, un peu</i>), with German to follow at Grade 5.</p>",
          questions: termsAndSigns(4),
        },
      ],
    },
    {
      grade: 5, title: "Grade 5", role: "practice",
      topics: [
        {
          id: "g5-key-id", title: "All keys & key identification",
          why: "A key signature lists exactly the notes the key needs, so the key can be read off it. In a sharp key the last sharp is the leading note, a semitone below the major tonic; with two or more flats, the second-to-last flat names the major key. Each signature also stands for a minor key, a minor 3rd below its relative major.",
          what: "<p>All major and minor keys up to <b>six</b> sharps and flats. Recognise a key from its signature, and give the signature of any named key. A minor key borrows the signature of its relative major (a minor 3rd above).</p>",
          questions: Q("keys.identify.g5", "Identify all Grade 5 keys", "keys", "recognise", 5, keyIdQuestion),
        },
        {
          id: "g5-intervals", title: "All intervals, compound & inverted",
          why: "An interval's number follows the spelling and its quality gives the exact size, so C-G♯ (augmented 5th) and C-A♭ (minor 6th) sound the same on a piano but are different intervals: they belong to different keys and move differently. Inverted intervals add up to 9, not 8, because the note the two intervals share is counted in both.",
          what: "<p>Name any simple interval by number and quality, including <b>augmented</b> and <b>diminished</b>. A <b>compound</b> interval is larger than an octave (a 9th, 10th...). To <b>invert</b> an interval, the numbers add to 9 and the quality flips (major↔minor, augmented↔diminished, perfect stays perfect).</p><p>Writing an interval means finding the right letter first (count up the number), then the accidental that gives the quality.</p>",
          questions: QM([
            Q("intervals.quality.g5", "Name all interval qualities", "intervals", "calculate", 5, intervalQualityQuestion),
            Q("intervals.inversion", "Invert intervals", "intervals", "calculate", 5, intervalInversionQuestion),
            Q("intervals.compound", "Name compound intervals", "intervals", "calculate", 5, compoundIntervalQuestion),
            Q("intervals.construct.g5", "Write simple and compound intervals above any note", "intervals", "construct", 5, buildG5IntervalQuestion),
          ], (rng) => { const r = rng.next(); return r < 0.4 ? 0 : r < 0.6 ? 1 : r < 0.8 ? 2 : 3; }),
        },
        {
          id: "g5-chords", title: "Chords & cadences",
          why: "A Roman numeral names a chord by the scale degree of its root, so the label shows the chord's job in the key (I is home, V the dominant) whatever the key. An inversion changes which note is in the bass, and with it how settled the chord sounds, without changing its name. A cadence is the chord pair at a phrase end: V-I sounds closed partly because the leading note in V rises a semitone to the tonic while the bass moves from dominant to tonic.",
          history: "Roman numerals for chord roots appear in Vogler's writing in 1778 and were popularised by Gottfried Weber in 1817-21, who used capitals for major chords and small letters for minor ones. <i>Cadence</i> comes from Latin <i>cadere</i>, 'to fall'.",
          what: "<p>Identify the triads on <b>I, ii, IV and V</b> in root position and first/second inversion. Recognise three cadences in C, G, D and F major: <b>perfect</b> (V-I), <b>plagal</b> (IV-I) and <b>imperfect</b> (ending on V). The <b>interrupted</b> cadence (V-vi) and building the <b>dominant seventh</b> (V7) appear now and then as extras, marked <i>Beyond Grade 5</i>; they do not count toward your Grade 5 level.</p><p class=\"muted\" style=\"font-size:.9em\"><b>Why these names?</b> 'Perfect' (V-I) is the most conclusive landing, ending on the 'perfect' stability of the tonic; it is strongest with both chords in root position, as written here, and an inverted chord weakens it without changing its name. 'Plagal' (IV-I) comes from Greek <i>plagios</i> (oblique); it was the 'Amen' cadence of church music, approaching home from the subdominant below rather than the dominant above - quieter and less forceful. 'Interrupted' (V-vi) tricks the ear: the dominant sets up an expected resolution to I, then goes somewhere else instead.</p>",
          questions: QM([
            Q("harmony.dominant-seventh.construct", "Construct dominant seventh chords (beyond Grade 5)", "harmony", "construct", 5, (rng) => beyondGrade5(buildDominantSeventhQuestion(rng, ALL_MAJOR_KEYS))),
            Q("harmony.chord.function-inversion", "Identify chord function and inversion", "harmony", "calculate", 5, chordIdQuestion),
            Q("harmony.cadence.identify", "Identify cadence types", "harmony", "recognise", 5, g5CadenceQuestion),
            Q("harmony.cadence.choose-chords", "Choose chords at cadence points", "harmony", "calculate", 5, cadenceHarmonyQuestion),
            Q("harmony.cadence.interrupted", "Recognise the interrupted cadence (beyond Grade 5)", "harmony", "recognise", 5, interruptedCadenceQuestion),
          ], (rng) => { const r = rng.next(); return r < 0.23 ? 0 : r < 0.5 ? 1 : r < 0.73 ? 2 : r < 0.92 ? 3 : 4; }),
        },
        {
          id: "g5-ornaments", title: "Ornament signs", domain: "History",
          why: "A single squiggle can stand for a whole flurry of notes. Recognising an ornament from its written-out realisation - and knowing the sign it replaces - lets you read at a glance what a composer wants decorated.",
          what: "<p>The common signs and their realisations: the <b>trill</b> (a long alternation with the note above), the <b>upper</b> and <b>lower mordent</b> (one quick alternation above or below), and the <b>turn</b> (above, main note, below, main note). Grade 5 asks you to recognise the written-out version and name the sign it stands for, and to read a sign and say which notes it plays. The notes above and below come from the key signature, so an upper mordent on E uses F in C major but F♯ in D major.</p>",
          questions: Q("terminology.ornaments.sign", "Match ornaments to their signs", "terminology", "recognise", 5, ornamentSignQuestion),
        },
        {
          id: "g5-clefs", title: "The four clefs", domain: "History",
          why: "Each clef puts a different part of the pitch range on the five lines, so each instrument can use the one that keeps its usual notes on the staff. The tenor clef serves the higher notes of the cello, bassoon and trombone, which would otherwise need ledger lines above the bass staff.",
          history: "All four come from one idea: medieval scribes wrote a letter on a staff line to fix its pitch, and the G, F and C clefs are those letters stylised over centuries. The C clef could be placed on whichever line suited a voice, which is why it survives in two positions, alto and tenor.",
          what: "<p>The <b>tenor clef</b> is a C clef centring middle C on the <b>fourth line up</b> (used for higher cello, bassoon and trombone passages). With the alto clef (middle C on the centre line) you can now read all four common clefs, and compare a melody rewritten from one clef to another at the same pitch or an octave or two away.</p>",
          questions: QM([
            Q("notation.clefs.four", "Read treble, bass, alto and tenor clefs", "notation", "recognise", 5, fourClefQuestion),
            Q("notation.clefs.octave-rewrite", "Recognise a melody rewritten in another clef", "notation", "recognise", 5, clefRewriteQuestion),
          ], (rng) => rng.bool(0.6) ? 0 : 1),
        },
        {
          id: "g5-transposition", title: "Transposition", domain: "History",
          why: "A transposing part is written so that the same written note always takes the same fingering, whatever size the instrument is. A player can switch between B♭ and A clarinets, or between different saxophones, without relearning; working out the gap between written and sounding pitch is the composer's or arranger's job.",
          history: "18th-century natural horns and trumpets had no valves and could play only the notes of one harmonic series. To change key the player swapped a crook, a length of tubing that changed the instrument's pitch, and the part was written as if in C. Clarinettists did the same job by switching between instruments in C, B♭ and A. Valves and keywork removed most of the need, but the notation stayed.",
          what: "<p>Transpose a melody by a named interval, up or down. Know the common transposing instruments: instruments <b>in B♭</b> sound a major 2nd lower than written, <b>in A</b> a minor 3rd lower, <b>in F</b> a perfect 5th lower. To sound a given concert pitch you write that interval <i>higher</i>.</p>",
          questions: QM([
            Q("notation.transpose.instrument", "Transpose for common instruments", "notation", "calculate", 5, transposeInstrumentQuestion),
            Q("notation.transpose.interval", "Transpose notes by a named interval", "notation", "calculate", 5, transposeIntervalQuestion),
          ], (rng) => rng.bool() ? 0 : 1),
        },
        {
          id: "g5-terms", title: "Foreign terms & signs",
          why: "Directions are written in whatever language the composer chooses, so a working vocabulary needs Italian plus the French and German that many 19th- and 20th-century composers used.",
          history: "Italian is the default because opera, the sonata and the concerto took shape in Italy in the 17th and early 18th centuries, and Italian musicians worked all over Europe. Later composers sometimes chose their own language: Beethoven gave German tempo markings in his Piano Sonata Op. 101 (1816), which a reviewer at the time took as a sign of a German-minded style.",
          what: "<p>A working vocabulary of tempo, dynamic and expression terms - mostly <b>Italian</b>, with common <b>French</b> and <b>German</b> equivalents.</p>",
          questions: termsAndSigns(5),
        },
        {
          id: "g5-instruments", title: "Instruments & voices",
          why: "The families group instruments by how they make sound: a vibrating string, a reed or an air edge, the player's lips, or something struck or shaken. That shapes each instrument's tone and range, and scores list the families in a fixed order so a reader always knows where to look.",
          history: "The voice names are older than the modern voice types. <i>Tenor</i> is from Latin <i>tenere</i>, 'to hold': in medieval music the tenor part held the main melody. <i>Alto</i> is Latin <i>altus</i>, 'high', meaning higher than the tenor. <i>Soprano</i> is from Italian <i>sopra</i>, 'above'.",
          what: "<p>The four families - <b>strings, woodwind, brass, percussion</b> - how each produces its sound, the clef each instrument reads, and the four standard voices from highest to lowest: <b>soprano, alto, tenor, bass</b>.</p><p class=\"muted\" style=\"font-size:.9em\"><b>What defines the families?</b> Strings are bowed or plucked (the vibrating string is the source). Woodwind produce sound by a reed (oboe, clarinet, bassoon, saxophone) or an edge-tone across a hole (flute, piccolo) - the material doesn't matter, which is why the saxophone is woodwind despite being metal. Brass use the player's vibrating lips against a cup mouthpiece (trumpet, horn, trombone, tuba). Percussion are struck or shaken.</p>",
          questions: Q("terminology.instruments-voices", "Classify instruments and voices", "terminology", "recognise", 5, instrumentQuestion),
        },
        {
          id: "g5-irregular", title: "Irregular metres & divisions",
          why: "Not every bar splits evenly. A top number of 5 or 7 won't divide into neat 2s or 3s, so the beats fall into unequal groups - the off-kilter drive of a Balkan dance or 'Take Five'. And not every beat splits evenly either: note values only ever halve, so five or seven notes to a beat need a number written over them.",
          what: "<p><b>Unequal</b> (often called irregular, asymmetric or additive) metres such as <b>5/4, 7/8 and 5/8</b> combine longer and shorter beats or pulse groups - 5/8 may be 3+2 or 2+3, while 7/8 may be 2+2+3 or another ordering. Beaming, accents and performance tell you which grouping applies.</p><p>A beat can also be split irregularly. A <b>quintuplet</b>, <b>sextuplet</b> or <b>septuplet</b> fits 5, 6 or 7 equal notes into the time of <b>4</b> of the same value, marked with the number over the group: five semiquavers in the time of a crotchet, say.</p><p class=\"muted\" style=\"font-size:.9em\"><b>Whose history?</b> These metres have long histories in Balkan, Turkish and other performance traditions. They became prominent in twentieth-century Western concert music through composers including Bartók and Stravinsky, but that reception history is not their origin.</p>",
          questions: QM([
            Q("rhythm.metre.irregular", "Interpret irregular metres", "rhythm", "calculate", 5, irregularTimeQuestion),
            Q("rhythm.tuplet.irregular", "Calculate irregular divisions", "rhythm", "calculate", 5, irregularDivisionQuestion),
          ], (rng) => rng.bool() ? 0 : 1),
        },
      ],
    },
    {
      grade: 6, title: "Grade 6", role: "practice",
      topics: [
        {
          id: "g6-figured-bass", title: "Figured bass & inversions", domain: "History",
          why: "The figures count intervals above the bass, so a bass line plus a few numbers fixes the whole chord and its inversion without writing out every part.",
          history: "It comes from Baroque continuo practice (c.1600-1750): keyboard and lute players improvised the harmony from a bass line and these figures, while the composer wrote out the melody and the bass.",
          what: "<p>The figures count intervals above the bass. A triad: <b>5/3</b> (root), <b>6</b> (first inversion), <b>6/4</b> (second inversion). A 7th chord: <b>7</b>, <b>6/5</b>, <b>4/3</b>, <b>4/2</b> for its four positions.</p>",
          questions: QM([
            Q("harmony.figured-bass.positions", "Decode figured-bass positions", "harmony", "calculate", 6, figuredBassQuestion),
            Q("harmony.dominant-seventh.positions", "Identify dominant seventh positions", "harmony", "calculate", 6, dominant7thQuestion),
          ], (rng) => rng.bool() ? 0 : 1),
        },
        {
          id: "g6-chords", title: "Dominant & supertonic 7ths",
          why: "The dominant 7th holds two notes that each lie a semitone from a note of the tonic chord. In C major it is G-B-D-F: B, the leading note, rises to C, and F, the 7th, falls to E. Those two semitone steps, a tritone apart and moving inward, are why V7 resolves so firmly onto I.",
          what: "<p><b>V7</b> adds a minor 7th above the dominant triad (e.g. G-B-D-F in C major). The tritone between the 3rd and 7th of the chord (B-F) resolves inward: B rises to C (the tonic), F falls to E (the 3rd). It has four positions - root position plus three inversions (V7, V7b, V7c, V7d). The <b>supertonic 7th (ii7)</b> commonly precedes V; at Grade 6 it appears in root position (figure 7) and first inversion (figure 6/5).</p>",
          questions: QM([
            Q("harmony.dominant-seventh.identify", "Identify dominant seventh chords", "harmony", "recognise", 6, dominant7thNotationQuestion),
            Q("harmony.supertonic-seventh.identify", "Identify supertonic seventh chords", "harmony", "recognise", 6, supertonic7thQuestion),
          ], (rng) => rng.bool() ? 0 : 1),
        },
        {
          id: "g6-non-chord", title: "Melodic decoration",
          why: "Melodies move by step far more than chords change, so notes between or around the chord notes are unavoidable. Naming them by how they are approached and left tells you whether a clash is a passing colour or a deliberate tension that resolves.",
          history: "Several names describe the gesture: <i>appoggiatura</i> is from Italian <i>appoggiare</i>, 'to lean', and a suspension is a note held over (suspended) from the previous chord.",
          what: "<p>The non-chord notes: <b>passing</b> and <b>auxiliary</b> notes (stepwise), the <b>suspension</b> (held over and resolved down), the <b>appoggiatura</b> (leant on, by leap then step), the <b>anticipation</b> and the <b>changing note</b>.</p>",
          questions: Q("harmony.non-chord-notes", "Identify melodic decoration", "harmony", "recognise", 6, nonChordToneQuestion),
        },
        {
          id: "g6-modulation", title: "Principles of modulation",
          why: "The dominant and subdominant keys each differ from the home key by one note, and the relative minor uses the same notes apart from its raised leading note. So a single new accidental is enough to move to any of them, and a pivot chord that belongs to both keys lets the change happen smoothly.",
          what: "<p>Music most often modulates to <b>closely related keys</b>: the <b>dominant</b> (a 5th above), the <b>subdominant</b> (a 4th above) and the <b>relative minor</b>. A move to the dominant is signalled by a <b>raised 4th</b> (a new leading note); to the subdominant by a <b>flattened 7th</b>; to the relative minor by a <b>raised 5th</b>. A <b>pivot chord</b> belongs to both keys and eases the change - the same chord has a function in each key.</p>",
          questions: Q("harmony.modulation.principles", "Analyse closely related modulations", "harmony", "calculate", 6, modulationQuestion),
        },
        {
          id: "g6-harmony-write", title: "Harmonising a melody",
          why: "Choosing chords for a melody puts the separate rules together: each chord must contain the melody note, the progression must lead convincingly to the cadence, and every part must move smoothly. There are many good answers, which is why it is practised as writing rather than as a single-answer drill.",
          history: "Four-part writing for soprano, alto, tenor and bass is the texture of the Lutheran chorale, and Bach's chorale harmonisations have long been the standard model for it.",
          what: "<p>This is a writing task: given a short melody, choose suitable chords (by Roman numeral) at the cadence points and through the phrase, then voice them in four parts. Drill the building blocks - figured bass, 7th chords, cadences - in the other Grade 6 topics; full harmonisation practice is coming next.</p>",
          questions: null,
          tags: ["comingNext"],
        },
      ],
    },
    {
      grade: 7, title: "Grade 7", role: "practice",
      topics: [
        {
          id: "g7-chromatic", title: "Chromatic chords",
          why: "The diminished 7th is built entirely from minor 3rds, so it divides the octave into four equal parts: there are only three different ones, and each can resolve into several keys, which makes it a useful pivot. The Neapolitan replaces the supertonic chord with a major chord on the flattened 2nd, whose ♭2 falls to the leading note when it moves to V.",
          what: "<p>The <b>diminished 7th</b> stacks minor 3rds and is highly unstable. The <b>Neapolitan 6th</b> is a major triad on the <i>flattened</i> supertonic (♭II), almost always in first inversion, used to approach the dominant. Plus secondary (non-dominant) 7th chords.</p><p class=\"muted\" style=\"font-size:.9em\"><b>Why 'Neapolitan'?</b> The name conventionally links the chord to the Neapolitan opera school of the early 18th century - composers like Alessandro Scarlatti and Pergolesi worked in Naples, then the dominant opera centre of Europe, and made frequent use of this striking ♭II chord. But the chord itself is older: it already appears in Carissimi, Corelli, and Purcell. The name's exact origin is uncertain.</p>",
          questions: Q("harmony.chromatic-chords.g7", "Identify diminished sevenths and Neapolitan sixths", "harmony", "recognise", 7, chromaticChordQuestion),
        },
        {
          id: "g7-secondary-sevenths", title: "Secondary 7th chords",
          why: "Add another 3rd on top of any triad in the key and you get a 7th chord. The added 7th is a dissonance that wants to fall by step, so these chords push forward to the next chord, as in ii7-V7-I. 'Half-diminished' means only the triad is diminished: the 7th above the root is minor, not diminished as in a full diminished 7th.",
          what: "<p>The diatonic 7ths of a major key: <b>Imaj7</b> and <b>IVmaj7</b> (major 7ths); <b>ii7, iii7, vi7</b> (minor 7ths); <b>V7</b> (dominant 7th); and <b>viiø7</b> (half-diminished). All but V7 are the <b>secondary 7ths</b>. Each has four positions, figured <b>7, 6/5, 4/3, 4/2</b> like any 7th chord.</p>",
          questions: Q("harmony.secondary-sevenths", "Identify secondary seventh chords", "harmony", "calculate", 7, secondarySeventhQuestion),
        },
        {
          id: "g7-figured-bass", title: "Suspensions in figured bass",
          why: "Reading the figures for suspensions (4-3, 7-6, 9-8) lets you follow - and realise - the expressive clashes that drive Baroque and Classical part-writing.",
          what: "<p>A suspension is figured by the dissonance resolving to the consonance: <b>4-3</b>, <b>7-6</b>, <b>9-8</b>. The first figure is the held, clashing note; the second is its stepwise resolution. The other c.1620-1790 bass figures give the inversions of triads and 7th chords.</p>",
          questions: QM([
            Q("harmony.figured-bass.suspensions", "Decode figured-bass suspensions", "harmony", "calculate", 7, suspensionQuestion),
            Q("harmony.figured-bass.g7", "Decode figured bass in a key", "harmony", "calculate", 7, figuredBassInKeyQuestion),
          ], (rng) => rng.bool() ? 0 : 1),
        },
        {
          id: "g7-composition", title: "Figured bass & melody writing",
          why: "Realising a figured bass turns the figures into four moving parts, and continuing a melody calls on phrase shape and cadence. Both have many good answers, so they are learned by writing, not by single-answer drills.",
          what: "<p>These are writing tasks: realise a more complex figured bass in four-part harmony, and compose or continue a melodic line with stylistic awareness. The chord-recognition and figured-bass drills here build the toolkit; guided writing practice is coming next.</p>",
          questions: null,
          tags: ["comingNext"],
        },
      ],
    },
    {
      grade: 8, title: "Grade 8", role: "practice",
      topics: [
        {
          id: "g8-aug-sixth", title: "Augmented 6th chords",
          why: "All three chords surround the dominant from both sides: in C, A♭ lies a semitone above G and F♯ a semitone below it. The augmented 6th between them opens out by step to an octave on the dominant, which is why these chords lead so strongly to V.",
          history: "The names Italian, French and German are conventional labels of uncertain origin; they don't describe where the chords were used.",
          what: "<p>All three share an <b>augmented 6th</b> above the bass. The <b>Italian</b> adds a major 3rd; the <b>French</b> adds a major 3rd and an augmented 4th; the <b>German</b> adds a major 3rd and a perfect 5th (and sounds like a dominant 7th).</p><p class=\"muted\" style=\"font-size:.9em\"><b>Why Italian, French, German?</b> These are conventional nicknames of uncertain origin and don't reflect actual national usage - the labels just distinguish the three shapes by ear, not by where composers used them. The structural differences matter more than the names: Italian has three notes (the leanest), French adds a note that creates a whole-tone sonority, German adds a perfect 5th making it enharmonically identical to a dominant 7th - which is why it needs careful voice-leading to avoid parallel 5ths when resolving.</p>",
          questions: Q("harmony.augmented-sixths", "Identify augmented sixth chords", "harmony", "recognise", 8, augmentedSixthQuestion),
        },
        {
          id: "g8-secondary-dominant", title: "Secondary dominants",
          why: "Any major or minor chord in the key can be made to sound like a brief tonic by putting its own dominant before it. The dominant's 3rd becomes a temporary leading note, usually a note outside the key, which is why V/V and the rest add colour without leaving the key.",
          history: "Walter Piston popularised the term 'secondary dominant' in his 1941 textbook <i>Harmony</i>. Hugo Riemann's earlier German term, <i>Zwischendominante</i> ('in-between dominant'), is still used in German.",
          what: "<p>A <b>secondary dominant</b> is the dominant 7th (or triad) of a chord other than I, written V/x, or V7/x with the 7th. V/V resolves to V, V/ii to ii, and so on - a momentary 'mini-key' within the prevailing key. To label one, find its root: it lies a perfect 5th above the chord it resolves to, and its 3rd is usually a note outside the key.</p>",
          questions: Q("harmony.secondary-dominants", "Identify secondary dominants", "harmony", "calculate", 8, secondaryDominantQuestion),
        },
        {
          id: "g8-composition", title: "Stylistic composition & analysis",
          why: "Writing in a period style and commenting on a score both ask you to explain why a passage works, using harmony, texture and form together. That kind of answer is judged rather than marked right or wrong, so it is learned by writing.",
          what: "<p>These are extended written tasks: compose in a defined style (often Baroque), and analyse a substantial score for harmony, modulation, texture and form. The chromatic-chord drills here sharpen the analytical eye; guided composition and analysis practice is coming next.</p>",
          questions: null,
          tags: ["comingNext"],
        },
      ],
    },
  ];

  const explainers = [
    { id: "monochord", title: "A string over a box", blurb: "Where pitch and the intervals come from." },
    { id: "harmonic-series", title: "The harmonic series", blurb: "One string, many notes at once." },
    { id: "consonance", title: "Why some intervals sound sweet", blurb: "Beating, critical bands and the roughness curve." },
    { id: "cents", title: "Pitch is logarithmic", blurb: "Why we hear ratios, and what a cent is." },
    { id: "timbre", title: "Timbre & the missing fundamental", blurb: "Tone colour as a recipe of harmonics." },
    { id: "circle-of-fifths", title: "The circle of fifths", blurb: "Where key signatures come from." },
    { id: "temperament", title: "Why pianos are slightly out of tune", blurb: "Equal temperament vs just intonation." },
    { id: "three-minors", title: "Why minor has three forms", blurb: "Natural, harmonic, melodic - and the awkward gap." },
    { id: "modes", title: "Modes beyond major & minor", blurb: "Dorian, Phrygian and friends." },
    { id: "keyboard", title: "Semitones on a keyboard", blurb: "Count the keys, name the interval." },
    { id: "build-triads", title: "Build a triad", blurb: "Stack thirds yourself and hear the quality change." },
    { id: "four-clefs", title: "The four clefs", blurb: "Same note, four different positions - middle C as your anchor." },
    { id: "note-values", title: "Note values and duration", blurb: "The subdivision hierarchy from semibreve to semiquaver." },
    { id: "metre", title: "How beats group", blurb: "Simple, compound and irregular - hear the pulse split in twos, threes and unequal groups." },
  ];

  // Link topics to a relevant "Why" explainer so the answer reveal can offer a
  // "dig deeper" thread into the science behind the question.
  const EXPLAINER_FOR = {
    "g1-keys": "circle-of-fifths", "g2-keys": "circle-of-fifths", "g3-keys": "circle-of-fifths",
    "g4-key-signatures": "circle-of-fifths", "g5-key-id": "circle-of-fifths",
    "g3-melodic": "three-minors",
    "g1-time": "metre", "g2-time": "metre", "g3-compound": "metre", "g4-time": "metre", "g5-irregular": "metre",
    "g4-chromatic": "keyboard",
    "g2-intervals": "monochord",
    "g3-quality": "consonance", "g4-intervals": "harmonic-series", "g5-intervals": "harmonic-series",
    "g1-notes": "four-clefs", "g4-alto-clef": "four-clefs", "g5-clefs": "four-clefs",
  };
  const LAB_FOR = {
    "g1-time": "metric-entrainment", "g2-time": "metric-entrainment",
    "g3-compound": "metric-entrainment", "g4-time": "metric-entrainment", "g5-irregular": "metric-entrainment",
    "g2-intervals": "string-pitch",
    "g3-quality": "beating",
    "g4-intervals": "frequency-cents",
    "g5-instruments": "harmonic-spectrum",
  };
  grades.forEach((g) => g.topics.forEach((t) => {
    if (EXPLAINER_FOR[t.id]) t.explainer = EXPLAINER_FOR[t.id];
    if (LAB_FOR[t.id]) {
      t.lab = LAB_FOR[t.id];
      const lab = global.MTT.labs && global.MTT.labs.byId(t.lab);
      if (lab) t.explainer = lab.explainer;
    }
  }));

  // === Reference (look-up) tables ========================================
  // A static, searchable reference built from the same data the drills use, so
  // learners can find a fact directly instead of only meeting it in practice.

  function keySignatureRows() {
    return Object.keys(M.MAJOR_SIGNATURES).map((key) => {
      const sig = M.keySignature(key, "major");
      return [key + " major", sigCount(sig), sig.count === 0 ? "-" : sigOrder(sig), M.relativeMinorOf(key) + " minor"];
    });
  }

  const INTERVAL_REF = [
    ["Perfect unison", "0", "C - C"], ["Minor 2nd", "1", "C - D♭"], ["Major 2nd", "2", "C - D"],
    ["Minor 3rd", "3", "C - E♭"], ["Major 3rd", "4", "C - E"], ["Perfect 4th", "5", "C - F"],
    ["Aug 4th / dim 5th (tritone)", "6", "C - F♯ / C - G♭"], ["Perfect 5th", "7", "C - G"],
    ["Minor 6th", "8", "C - A♭"], ["Major 6th", "9", "C - A"], ["Minor 7th", "10", "C - B♭"],
    ["Major 7th", "11", "C - B"], ["Perfect octave", "12", "C - C"],
  ];

  const DEGREE_REF = [
    ["1", "Tonic", "the home note the key is named after"],
    ["2", "Supertonic", "one step above the tonic"],
    ["3", "Mediant", "midway between tonic and dominant"],
    ["4", "Subdominant", "a 5th below the tonic"],
    ["5", "Dominant", "a 5th above the tonic - the strongest pull home"],
    ["6", "Submediant", "midway between tonic and subdominant going down"],
    ["7", "Leading note", "a semitone below the tonic, leaning up into it"],
  ];

  const VALUE_REF = [
    ["Semibreve (whole note)", "4 beats", "= 2 minims = 4 crotchets"],
    ["Minim (half note)", "2 beats", "= 2 crotchets"],
    ["Crotchet (quarter note)", "1 beat", "= 2 quavers"],
    ["Quaver (eighth note)", "½ beat", "= 2 semiquavers"],
    ["Semiquaver (sixteenth)", "¼ beat", "= 2 demisemiquavers"],
    ["Dotted note", "1½ × its value", "a dot adds half the note's value again"],
  ];

  const CLEF_REF = [
    ["Treble (G)", "2nd line up = G4", "violin, flute, oboe, right-hand piano, high voices"],
    ["Bass (F)", "2nd line down = F3", "cello, bassoon, trombone, tuba, left-hand piano, bass voice"],
    ["Alto (C)", "middle line = middle C", "viola"],
    ["Tenor (C)", "4th line up = middle C", "high cello, bassoon & trombone passages"],
  ];

  const scalePat = (type) => M.SCALE_STEPS[type].map((s) => (s === 1 ? "S" : s === 2 ? "T" : "T½")).join(" ");
  const SCALE_REF = [
    ["major", "Major", "bright, resolved"],
    ["naturalMinor", "Natural minor", "uses the key signature as-is"],
    ["harmonicMinor", "Harmonic minor", "raised 7th - an exotic augmented 2nd"],
    ["melodicMinorAsc", "Melodic minor (ascending)", "raised 6th and 7th on the way up"],
    ["dorian", "Dorian", "minor with a raised 6th"],
    ["phrygian", "Phrygian", "minor with a flat 2nd"],
    ["lydian", "Lydian", "major with a sharp 4th"],
    ["mixolydian", "Mixolydian", "major with a flat 7th"],
    ["aeolian", "Aeolian", "the natural minor scale"],
    ["locrian", "Locrian", "diminished and unstable"],
  ].map(([type, name, ch]) => [name, scalePat(type), ch]);

  const CHORD_TYPE_REF = [
    { term: "Major triad", def: "root + major 3rd + perfect 5th (C-E-G)" },
    { term: "Minor triad", def: "root + minor 3rd + perfect 5th (C-E♭-G)" },
    { term: "Diminished triad", def: "root + minor 3rd + diminished 5th (C-E♭-G♭)" },
    { term: "Augmented triad", def: "root + major 3rd + augmented 5th (C-E-G♯)" },
    { term: "Dominant 7th", def: "major triad + a minor 7th (G-B-D-F) - pulls to the tonic" },
    { term: "Major 7th", def: "major triad + a major 7th (C-E-G-B)" },
    { term: "Minor 7th", def: "minor triad + a minor 7th (C-E♭-G-B♭)" },
    { term: "Diminished 7th", def: "four notes stacked in minor 3rds (B-D-F-A♭) - very tense" },
    { term: "Half-diminished 7th", def: "diminished triad + a minor 7th (B-D-F-A)" },
  ];

  const TUPLET_REF = [
    { term: "Triplet", def: "3 equal notes in the time of 2" },
    { term: "Duplet", def: "2 equal notes in the time of 3 (in compound time)" },
    { term: "Quadruplet", def: "4 equal notes in the time of 3" },
    { term: "Quintuplet", def: "5 equal notes in the time of 4 (or 3)" },
    { term: "Sextuplet", def: "6 equal notes in the time of 4" },
  ];

  const ORDER_REF = [
    { term: "Order of sharps", def: "F♯ C♯ G♯ D♯ A♯ E♯ B♯ - each new sharp key adds the next one" },
    { term: "Order of flats", def: "B♭ E♭ A♭ D♭ G♭ C♭ F♭ - the order of sharps reversed" },
  ];

  const glossary = (list, key = "term") => list.map((t) => ({ term: t[key], def: cap(t.meaning) + ". " + t.note, glyph: t.glyph }));
  const termsBy = (cat) => glossary(TERMS.filter((t) => t.cat === cat && (t.lang === "It." || t.lang === "Lat.")));
  const termsIn = (lang) => glossary(TERMS.filter((t) => t.lang === lang));

  // Just (5-limit) ratios vs equal temperament, in cents. Sign of the difference
  // is how far the equal-tempered interval is sharp (+) or flat (-) of pure.
  const RATIO_REF = [
    ["Unison", "1:1", "0", "0", "0"],
    ["Minor 2nd", "16:15", "112", "100", "−12"],
    ["Major 2nd", "9:8", "204", "200", "−4"],
    ["Minor 3rd", "6:5", "316", "300", "−16"],
    ["Major 3rd", "5:4", "386", "400", "+14"],
    ["Perfect 4th", "4:3", "498", "500", "+2"],
    ["Tritone", "45:32", "590", "600", "+10"],
    ["Perfect 5th", "3:2", "702", "700", "−2"],
    ["Minor 6th", "8:5", "814", "800", "−14"],
    ["Major 6th", "5:3", "884", "900", "+16"],
    ["Minor 7th", "9:5", "1018", "1000", "−18"],
    ["Major 7th", "15:8", "1088", "1100", "+12"],
    ["Octave", "2:1", "1200", "1200", "0"],
  ];

  // Equal-tempered frequencies of the octave above middle C (A4 = 440 Hz).
  const FREQ_REF = (() => {
    const names = ["C4", "C♯4", "D4", "D♯4", "E4", "F4", "F♯4", "G4", "G♯4", "A4", "A♯4", "B4", "C5"];
    return names.map((n, i) => {
      const semisFromA = i - 9; // A4 is index 9
      const hz = 440 * Math.pow(2, semisFromA / 12);
      return [n, hz.toFixed(2) + " Hz", (semisFromA >= 0 ? "+" : "") + semisFromA + " from A4"];
    });
  })();

  const ACOUSTICS_CONST = [
    { term: "Octave", def: "frequency ratio 2:1 in the ideal model - commonly heard with strong pitch similarity, and where this notation repeats note names" },
    { term: "Equal semitone", def: "×2^(1/12) ≈ 1.0595 - a 5.95% rise in frequency; twelve of them make an octave" },
    { term: "Cent", def: "1/100 of a semitone, 1/1200 of an octave; cents between two notes = 1200 × log₂(f₂/f₁)" },
    { term: "Just-noticeable difference", def: "the ear detects roughly 5-10 cents of pitch change in this register" },
    { term: "A4 = 440 Hz", def: "the modern concert-pitch standard (ISO 16); orchestras have tuned anywhere from ~415 to ~444 over history" },
    { term: "Pythagorean comma", def: "≈ 23.46 cents - the gap by which twelve pure 5ths overshoot seven octaves" },
    { term: "Syntonic comma", def: "ratio 81:80, ≈ 21.51 cents - the gap between four pure 5ths and a pure major 3rd-plus-two-octaves" },
    { term: "Critical band", def: "the cochlea's analysis window (~a minor 3rd wide mid-range); tones inside one band beat and sound rough" },
    { term: "Human hearing range", def: "≈ 20 Hz to 20,000 Hz; a piano spans about 27.5 Hz (A0) to 4186 Hz (C8)" },
  ];

  const reference = [
    // Pitch & keys
    { id: "keys", group: "Pitch & keys", title: "Key signatures", type: "table", columns: ["Key", "Signature", "Accidentals", "Relative minor"], rows: keySignatureRows() },
    { id: "clefs", group: "Pitch & keys", title: "Clefs", type: "table",
      note: "<b>Clefs are stylised letters.</b> In medieval manuscripts a scribe fixed pitch by writing a plain letter on one staff line. Those letters hardened into today's symbols: the treble clef is an ornate <b>G</b> curling around the G line, the bass clef an <b>F</b> with two dots flanking the F line, and the alto and tenor clefs a <b>C</b> centred on whichever line carries middle C.",
      columns: ["Clef", "Reference point", "Used by"], rows: CLEF_REF,
      glyphs: { "Treble (G)": "treble clef", "Bass (F)": "bass clef", "Alto (C)": "C clef", "Tenor (C)": "C clef" } },
    { id: "order", group: "Pitch & keys", title: "Order of sharps & flats", type: "glossary",
      note: "The order is not arbitrary: each new sharp sits a perfect 5th above the last (F♯→C♯→G♯→D♯…), the very interval that generates the keys around the circle of fifths. The flats run in the exact reverse.",
      items: ORDER_REF },
    { id: "intervals", group: "Pitch & keys", title: "Intervals", type: "table",
      note: "Intervals are counted <i>inclusively</i> by letter name (C up to G counts C-D-E-F-G = a 5th), a habit inherited from medieval theorists who numbered the notes themselves, not the gaps. Unison, 4th, 5th and octave are <b>perfect</b> because their simple ratios (1:1, 4:3, 3:2, 2:1) were the consonances early music resolved its cadences onto. 3rds and 6ths were <b>imperfect</b> consonances, and 2nds and 7ths dissonances.",
      columns: ["Interval", "Semitones", "Example"], rows: INTERVAL_REF },
    { id: "enharmonics", group: "Pitch & keys", title: "Enharmonic equivalents", type: "table", columns: ["Note", "Same pitch as"], rows: ENHARM.map((e) => [e.a, e.b]) },
    { id: "scales", group: "Pitch & keys", title: "Scales & modes", type: "table",
      note: "The mode names are Greek - Dorian, Phrygian, Lydian, Mixolydian - but they are a medieval mislabelling: theorists from around the 9th century borrowed the ancient names and pinned them to the wrong scales. Major and minor are simply two modes (Ionian and Aeolian) that won out as tonal harmony took hold after about 1600.",
      columns: ["Scale", "Pattern (T/S)", "Character"], rows: SCALE_REF },
    { id: "degrees", group: "Pitch & keys", title: "Scale-degree names", type: "table",
      note: "The names describe each note's <i>pull</i>, not its letter. <b>Dominant</b> (a 5th above) and <b>subdominant</b> (a 5th below) mirror the tonic; <b>mediant</b> and <b>submediant</b> sit midway between them; the <b>leading note</b> leans up a semitone into the tonic. <i>Super-</i> means 'above', <i>sub-</i> 'below'. In natural minor the 7th isn't raised, so it sits a whole tone below the tonic and is called the <b>subtonic</b> rather than the leading note.",
      columns: ["Degree", "Name", "Role"], rows: DEGREE_REF },
    // Acoustics & physics
    { id: "ratios", group: "Acoustics & physics", title: "Interval ratios: just vs equal", type: "table",
      note: "No keyboard can sound all these pure (<i>just</i>) ratios at once: tune the 5ths perfectly and the 3rds go sour, and vice versa. Equal temperament resolves the clash by detuning every interval slightly so all keys are equally usable. Earlier 'well' temperaments solved it differently - keeping every key playable but each with its own colour - which is the world of Bach's <i>Well-Tempered Clavier</i> (1722); equal temperament became the keyboard norm only later.",
      columns: ["Interval", "Just ratio", "Just (cents)", "Equal (cents)", "Equal is"], rows: RATIO_REF },
    { id: "frequencies", group: "Acoustics & physics", title: "Note frequencies (A4 = 440 Hz)", type: "table", columns: ["Note", "Frequency", "Distance"], rows: FREQ_REF },
    { id: "constants", group: "Acoustics & physics", title: "Acoustic constants", type: "glossary", items: ACOUSTICS_CONST },
    // Chords & harmony
    { id: "chordtypes", group: "Chords & harmony", title: "Chord types", type: "glossary",
      note: "Building chords by stacking <b>3rds</b> is recent: medieval theory ranked 3rds as unstable <i>imperfect</i> consonances and built on open 4ths and 5ths. Only from the 15th century did the triad become the unit of harmony, and the dominant 7th's urge to resolve made it the engine of tonal music from the Baroque onward.",
      items: CHORD_TYPE_REF },
    { id: "cadences", group: "Chords & harmony", title: "Cadences", type: "glossary", items: CADENCES.map((c) => ({ term: c.name + " cadence", def: cap(c.why) + ". " + c.nameNote })) },
    { id: "figured", group: "Chords & harmony", title: "Figured bass", type: "glossary",
      note: "Figured bass is Baroque shorthand. From roughly 1600 to 1750 a keyboard or lute player (the <i>continuo</i>) improvised the inner harmony live from just the bass line and these numbers; the composer wrote only melody and bass. Fully written-out accompaniments became standard only later.",
      items: FIGURED.map((f) => ({ term: f.fig, def: f.inv })) },
    { id: "suspensions", group: "Chords & harmony", title: "Suspensions", type: "glossary",
      note: "A suspension holds a note over from one chord into the next, where it clashes, then resolves down by step. The pair of figures names the held interval above the bass and its resolution.",
      items: SUSPENSIONS.map((s) => ({ term: s.fig, def: cap(s.desc) })) },
    { id: "diatonic7ths", group: "Chords & harmony", title: "Diatonic 7th chords", type: "glossary",
      note: "Every degree of a major scale carries a 7th chord. All but the dominant 7th (V7) are the secondary 7ths.",
      items: DIATONIC_SEVENTHS.map((d) => ({ term: `${d.label} (on the ${d.degName})`, def: cap(d.make) + `, a ${d.quality} chord` })) },
    { id: "chromatic", group: "Chords & harmony", title: "Chromatic chords", type: "glossary", items: CHROMATIC_CHORDS.concat(AUG_SIXTHS).map((c) => ({ term: c.name, def: c.desc + ". " + cap(c.why) + "." })) },
    // Rhythm & metre
    { id: "values", group: "Rhythm & metre", title: "Note values", type: "table",
      note: "The names are medieval fossils. The <b>breve</b> ('short') was once the basic beat; a <b>semibreve</b> is half of it; the <b>minim</b> took its name from Latin <i>minima</i>, 'the smallest', because it was the shortest note written when it first appeared. <b>Crotchet</b> comes from French <i>crochet</i> (a little hook - the name first described a note with a hooked flag on its stem) and <b>quaver</b> from an old word for trembling. The American names - whole, half, quarter, eighth - just count the halving.",
      columns: ["Note", "Worth (in 4/4)", "Divides into"], rows: VALUE_REF,
      glyphs: { "Semibreve (whole note)": "semibreve", "Minim (half note)": "minim", "Crotchet (quarter note)": "crotchet",
        "Quaver (eighth note)": "quaver", "Semiquaver (sixteenth)": "semiquaver", "Dotted note": "dotted crotchet" } },
    { id: "time", group: "Rhythm & metre", title: "Time signatures", type: "table",
      note: "Medieval notation called triple time <i>tempus perfectum</i> - 'perfect', drawn as a full circle - because three stood for the Holy Trinity; duple time was <i>imperfect</i>, a broken circle. That broken circle survives as the <b>C</b> we still write for 4/4 (it is not an abbreviation for 'common'). Compound metres like 6/8 carry the swing of sung and danced music - the jig, the barcarolle.",
      columns: ["Signature", "Type", "Feel"], rows: TIMES.map((t) => [t.sig, t.cat, t.why]) },
    { id: "tuplets", group: "Rhythm & metre", title: "Tuplets", type: "glossary",
      note: "A tuplet borrows time from the prevailing beat: a triplet squeezes three notes where two belong (simple time), a duplet two where three belong (compound time). They let a composer cut across the metre's natural division without changing the time signature.",
      items: TUPLET_REF },
    // Tempo, dynamics & expression
    { id: "tempo", group: "Tempo & expression", title: "Tempo", type: "glossary",
      note: "Almost all of these are <b>Italian</b>, because Italy led European music when the vocabulary was standardised (roughly 1600-1750): opera, the sonata and the concerto all began there, and Italian publishers spread the notation across the continent. The convention held even after French and German composers came to the fore.",
      items: termsBy("tempo") },
    { id: "tempochange", group: "Tempo & expression", title: "Changing the tempo", type: "glossary", items: termsBy("tempochange") },
    { id: "dynamics", group: "Tempo & expression", title: "Dynamics", type: "glossary", items: termsBy("dynamics") },
    { id: "articulation", group: "Tempo & expression", title: "Articulation & touch", type: "glossary", items: termsBy("articulation") },
    { id: "expression", group: "Tempo & expression", title: "Expression & mood", type: "glossary", items: termsBy("expression") },
    { id: "navigation", group: "Tempo & expression", title: "Navigation & signs", type: "glossary", items: termsBy("navigation") },
    { id: "qualifiers", group: "Tempo & expression", title: "Qualifying words", type: "glossary",
      note: "Small words that modify the terms around them: <i>poco rit.</i>, <i>molto cresc.</i>, <i>Allegro ma non troppo</i>.",
      items: termsBy("qualifier") },
    { id: "signs", group: "Tempo & expression", title: "Signs", type: "glossary",
      items: glossary(SIGNS, "name") },
    { id: "ornaments", group: "Tempo & expression", title: "Ornaments", type: "glossary",
      note: "Ornaments are relics of the harpsichord, whose plucked strings decay at once and cannot swell. Players alternated notes rapidly to keep a long note alive and to mark important beats - decoration the performer once improvised. The piano sustains by itself, so ornaments survive today as purely expressive gestures.",
      items: ORNAMENTS.map((o) => ({ term: o.name, glyph: o.name, def: o.desc + (o.ety ? ` (${o.ety})` : ` (also called ${o.alias})`) })) },
    // French & German
    { id: "french", group: "French & German", title: "French terms", type: "glossary",
      note: "French and German terms appear because not every composer wrote in Italian. Debussy and Ravel marked much of their music in French; Beethoven used German tempo markings in some late works, such as the Piano Sonata Op. 101.",
      items: termsIn("Fr.") },
    { id: "german", group: "French & German", title: "German terms", type: "glossary",
      note: "German markings (in Schumann, Brahms, Mahler, late Beethoven) reflect the same 19th-century turn away from Italian as music's automatic lingua franca.",
      items: termsIn("Ger.") },
    // Instruments & voices
    { id: "instruments", group: "Instruments & voices", title: "Instruments & families", type: "table",
      note: "A family is defined by <b>how</b> the sound is made, not what the instrument is made of. Strings are bowed or plucked; woodwind use a reed or an edge-blown hole (which is why the metal saxophone counts as woodwind); brass use the player's buzzing lips against a cup mouthpiece; percussion are struck or shaken.",
      columns: ["Instrument", "Family"], rows: INSTRUMENTS.map((i) => [i.name, i.family]) },
    { id: "voices", group: "Instruments & voices", title: "Voices (SATB)", type: "glossary",
      note: "The four-part SATB layout is the texture of Renaissance church choral writing, which is why harmony is still taught and written in four voices today.",
      items: VOICES.map((v) => ({ term: v.name, def: v.note + " - " + v.why })) },
    { id: "transposing", group: "Instruments & voices", title: "Transposing instruments", type: "table",
      note: "Why write a part at the 'wrong' pitch? Because 18th-century horns and trumpets were built for a single key; to play in another the performer slotted in a <i>crook</i> - a length of tube that retuned the whole instrument - and kept the same fingerings and the same written notes. Clarinettists switched between instruments in C, B♭ and A for the same reason. Valves and modern keywork made crooks obsolete, but the notation convention stayed.",
      columns: ["Instrument", "Sounds", "Written part"], rows: TRANSPOSERS.map((t) => [t.name, t.blurb, `a ${t.quality} ${M.ordinal(t.number)} higher than concert pitch`]) },
  ];

  grades.forEach((grade) => O.attach(grade.topics));

  const api = {
    grades, explainers, reference,
    helpers: {
      choices, pick, staffBlock,
      buildNoteQuestion, buildTonicTriadQuestion, buildIntervalAboveQuestion,
      buildHarmonicSeventhQuestion, buildDominantSeventhQuestion,
      terms: Object.freeze(TERMS), signs: Object.freeze(SIGNS), synonyms,
    },
  };

  global.MTT = global.MTT || {};
  global.MTT.content = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
