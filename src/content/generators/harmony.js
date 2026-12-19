/* content/generators/harmony.js - question generators for the harmony strand:
 * triads, chords and inversions, cadences, figured bass, sevenths, melodic
 * decoration, modulation and chromatic chords.
 *
 * A generator takes the seeded rng and returns a fresh Question (see
 * core/validate.js); content/curriculum.js wires it to its topics.
 */
(function (global) {
  "use strict";

  const M = global.MTT.music;
  const audio = () => global.MTT.audio;
  const P = global.MTT.contentParts;
  const { pick, choices, tieredChoices, taggedChoices, staffBlock, a11y, keyName, aOrAn, cap,
    noteList, stack, placeFrom, TREBLE_CHORD_FLOOR, resolving, stepInKey } = P.helpers;
  const { CADENCES, FIGURED, SUSPENSIONS, DIATONIC_SEVENTHS, CHROMATIC_CHORDS, AUG_SIXTHS } = P.data;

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

  // Dominant 7th and its inversions, plus ii7 - chord identification.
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
  // Related-key choices led by the dominant for the subdominant and vice versa.
  function relatedKeyChoices(rng, answer, dominant, subdominant, pool) {
    const mirror = { [dominant]: subdominant, [subdominant]: dominant }[answer];
    const { choices: list, distractors } = taggedChoices(rng, answer, mirror ? [[mirror, "dominant-subdominant"]] : [], pool);
    return { choices: list, answer, meta: { type: "modulation", form: "relation", dominant, subdominant, distractors } };
  }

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
        ...relatedKeyChoices(rng, r.key, `${dom} major`, `${sub} major`, pool),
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

  const api = { triadFunctionQuestion, tonicTriadQuestion, chordIdQuestion, g5CadenceQuestion,
    beyondGrade5, interruptedCadenceQuestion, cadenceHarmonyQuestion, figuredBassQuestion,
    dominant7thQuestion, supertonic7thQuestion, dominant7thNotationQuestion,
    figuredBassInKeyQuestion, modulationQuestion, nonChordToneQuestion, suspensionQuestion,
    secondarySeventhQuestion, chromaticChordQuestion, augmentedSixthQuestion,
    secondaryDominantQuestion };

  Object.assign(P.generators, api);
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
