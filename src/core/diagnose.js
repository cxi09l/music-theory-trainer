/* core/diagnose.js - diagnostic feedback from a catalogue of misconceptions.
 *
 * Turns a wrong answer into an explanation of the *likely confusion*, not just
 * "wrong". A question's `meta` describes its structure (`meta.type` plus the
 * facts a diagnosis needs); a generator may also tag the wrong choices it built
 * from a known error in `meta.distractors` ({ choice: misconceptionId }).
 *
 * Each misconception's `check` recomputes the error from the meta and returns
 * advice only when the picked answer is what that error produces, so a tag can
 * never attach advice to an answer it does not explain. Several matches are
 * reported together, because the learner may have made either slip.
 *
 * Public surface: global `MTT.diagnose`.
 */
(function (global) {
  "use strict";

  const M = global.MTT.music;

  // Pattern log entries at or above this count show as a repeated slip.
  const REPEAT_THRESHOLD = 2;

  const withArticle = (word) => M.aOrAn(word) + " " + word;
  const withArticleBold = (word) => M.aOrAn(word) + " <b>" + word + "</b>";

  // "minor 6th", "perfect 5th", "augmented 4th", "octave", "unison" -> { quality, number }.
  function parseIntervalName(s) {
    const str = String(s).trim().toLowerCase();
    if (str === "octave") return { quality: "perfect", number: 8 };
    if (str === "unison") return { quality: "perfect", number: 1 };
    const m = /^(compound\s+)?(perfect|major|minor|augmented|diminished)\s+(\d+|unison|octave)(?:nd|rd|th)?$/.exec(str);
    if (!m) return null;
    let number;
    if (m[3] === "octave") number = 8;
    else if (m[3] === "unison") number = 1;
    else number = parseInt(m[3], 10);
    return { quality: m[2], number };
  }

  // "2nd", "octave", "unison" -> 2, 8, 1.
  function parseOrdinal(s) {
    const str = String(s).trim().toLowerCase();
    if (str === "octave") return 8;
    if (str === "unison") return 1;
    const m = /^(\d+)(?:st|nd|rd|th)$/.exec(str);
    return m ? parseInt(m[1], 10) : null;
  }

  function parseSig(s) {
    if (/^none$/i.test(s)) return { count: 0, type: null };
    const m = /^(\d+)\s+(sharp|flat)/i.exec(s);
    return m ? { count: parseInt(m[1], 10), type: m[2].toLowerCase() } : null;
  }

  function sigText(sig) {
    const n = Math.abs(sig.count);
    return n === 0 ? "none" : `${n} ${sig.type}${n > 1 ? "s" : ""}`;
  }

  function tryParse(name) {
    try { return M.parseSpelled(name); } catch { return null; }
  }

  const pc = (n) => ((M.spelledToMidi(n) % 12) + 12) % 12;
  const samePitchClass = (a, b) => !!a && !!b && pc(a) === pc(b);
  const sameSpelling = (a, b) => !!a && !!b && a.letter === b.letter && a.accidental === b.accidental;
  const name = (n) => M.spelledName(n);

  // "F♯ minor" -> { tonic: spelled, mode }.
  function parseKeyLabel(s) {
    const m = /^(\S+)\s+(major|minor)$/.exec(String(s).trim());
    if (!m) return null;
    const tonic = tryParse(m[1]);
    return tonic ? { tonic, mode: m[2] } : null;
  }

  const VALUE_LADDER = ["breve", "semibreve", "minim", "crotchet", "quaver", "semiquaver", "demisemiquaver"];
  const ladderGap = (a, b) => {
    const i = VALUE_LADDER.indexOf(a), j = VALUE_LADDER.indexOf(b);
    return i < 0 || j < 0 ? null : Math.abs(i - j);
  };

  // Bottom staff line of each clef as a diatonic step (octave * 7 + letter).
  const CLEF_BOTTOM = { treble: ["E", 4], bass: ["G", 2], alto: ["F", 3], tenor: ["D", 3] };
  const bottomStep = (clef) => M.diatonic(M.spelled(CLEF_BOTTOM[clef][0], 0, CLEF_BOTTOM[clef][1]));

  // The letter a note on `clef` would be if its line or space were read in `asClef`.
  function letterInClef(letter, octave, clef, asClef) {
    const step = M.diatonic(M.spelled(letter, 0, octave)) - bottomStep(clef) + bottomStep(asClef);
    return M.fromDiatonic(step).letter;
  }

  const CHORD_INVERSIONS = ["", "first inversion", "second inversion"];
  function parseChordLabel(s) {
    const [numeral, inv = ""] = String(s).split(", ");
    const inversion = CHORD_INVERSIONS.indexOf(inv);
    return inversion < 0 ? null : { numeral, inversion };
  }
  const inversionName = (i) => CHORD_INVERSIONS[i] || "root position";

  const CADENCE_CHORDS = {
    perfect: "V to I", plagal: "IV to I", imperfect: "an approach to V", interrupted: "V to vi",
  };

  /* The catalogue. `label` names the pattern in Progress; `rule` is the
   * general principle, added when the same slip keeps coming back; `check`
   * returns hedged advice for a compatible wrong answer, otherwise null. */
  const MISCONCEPTIONS = {
    "interval-quality": {
      label: "Interval quality: counting the semitones",
      rule: "The letter names give an interval's number; the exact semitone count then gives its quality.",
      check(meta, picked, answer) {
        const p = parseIntervalName(picked), a = parseIntervalName(answer);
        if (!p || !a || p.number !== a.number || p.quality === a.quality) return null;
        const diff = Math.abs(M.intervalSemitones(p.number, p.quality) - M.intervalSemitones(a.number, a.quality));
        return `You may have counted the letters correctly (${withArticle(M.ordinal(a.number))}) but not the semitones: `
          + `${withArticleBold(answer)} and ${withArticleBold(picked)} span the same letter names but differ by `
          + `${diff === 1 ? "a semitone" : M.semitoneCount(diff)}.`;
      },
    },
    "interval-enharmonic": {
      label: "Spelling: same sound, different letter names",
      rule: "Two notes can sound the same yet be spelled differently, and the spelling decides the name.",
      check(meta, picked, answer) {
        const p = parseIntervalName(picked), a = parseIntervalName(answer);
        if (!p || !a || p.number === a.number) return null;
        const semis = M.intervalSemitones(a.number, a.quality);
        if (M.intervalSemitones(p.number, p.quality) !== semis) return null;
        return `You may have named the sound rather than the spelling: ${withArticleBold(answer)} and ${withArticleBold(picked)} are both `
          + `${M.semitoneCount(semis)}. The number comes from the letter names, so count the letters from the lower note to the upper.`;
      },
    },
    "interval-letter-count": {
      label: "Interval number: counting the letter names",
      rule: "Count letter names inclusively: the lower note is 1, so C up to E is C-D-E, a 3rd.",
      check(meta, picked, answer) {
        const p = parseIntervalName(picked), a = parseIntervalName(answer);
        if (!p || !a || p.number === a.number) return null;
        if (M.intervalSemitones(p.number, p.quality) === M.intervalSemitones(a.number, a.quality)) return null;
        return `You may have miscounted the letter names: it is ${withArticleBold(M.ordinal(a.number))}, not ${withArticle(M.ordinal(p.number))}. `
          + "Count the letters inclusively from the lower note (that gives the number), then the semitones (that gives the quality).";
      },
    },
    "interval-exclusive-count": {
      label: "Interval number: counting both end notes",
      rule: "Interval numbers count both end notes, because they come from ordinal positions in a scale, which start at 1, not 0.",
      check(meta, picked) {
        if (meta.number == null || parseOrdinal(picked) !== meta.number - 1) return null;
        return `You may have counted the steps between the notes rather than the letter names: counting the lower note as 1 gives `
          + `${withArticleBold(M.ordinal(meta.number))}. Interval numbers are ordinal (first, second, third...), so there is no zero.`;
      },
    },
    "interval-semitone-count": {
      label: "Interval number: letters, not semitones",
      rule: "An interval's number counts letter names, never semitones: C up to E is a 3rd although it is 4 semitones.",
      check(meta, picked) {
        if (meta.semitones == null || meta.semitones === meta.number) return null;
        if (parseOrdinal(picked) !== meta.semitones) return null;
        return `You may have counted semitones (${meta.semitones} of them) rather than letter names. The interval number counts letters, `
          + `so this is ${withArticleBold(M.ordinal(meta.number))}.`;
      },
    },
    "keysig-direction": {
      label: "Key signatures: sharp keys and flat keys",
      rule: "Sharp keys sit clockwise of C on the circle of fifths, flat keys anticlockwise.",
      check(meta, picked, answer) {
        const p = parseSig(picked), a = parseSig(answer);
        if (!p || !a || !p.type || !a.type || p.type === a.type) return null;
        const swap = `<b>${p.type}s</b> instead of <b>${a.type}s</b>`;
        const lead = p.count === a.count
          ? `You may have counted correctly but gone the wrong way round the circle (${swap}).`
          : `You may have gone the wrong way round the circle (${swap}); it has <b>${a.count}</b>.`;
        return lead + " Sharp keys sit clockwise of C on the circle of fifths, flat keys anticlockwise.";
      },
    },
    "keysig-count": {
      label: "Key signatures: one accidental per step round the circle",
      rule: "Each step round the circle of fifths from C adds one accidental to the key signature.",
      check(meta, picked, answer) {
        const p = parseSig(picked), a = parseSig(answer);
        if (!p || !a || Math.abs(p.count - a.count) !== 1) return null;
        if (p.type && a.type && p.type !== a.type) return null;
        return `You may have stopped one step short of the key, or gone one step past it, on the circle of fifths (${p.count} vs <b>${a.count}</b>). `
          + "Walk the circle from C, adding one accidental per step.";
      },
    },
    "relative-parallel": {
      label: "Relative and parallel minor keys",
      rule: "A minor key shares its key signature with its relative major, a minor 3rd above (A minor and C major), not with the major key on the same note.",
      check(meta, picked, answer) {
        if (meta.mode !== "minor" || !meta.key) return null;
        const relMajor = M.relativeMajorOf(meta.key);
        if (meta.type === "keysig") {
          let parallel;
          try { parallel = M.keySignature(meta.key, "major"); } catch { return null; }
          if (picked !== sigText(parallel)) return null;
          return `You may have given the signature of ${name(M.parseSpelled(meta.key))} <i>major</i>, the major key on the same note (its parallel major). `
            + `A minor key shares its signature with its <b>relative</b> major, a minor 3rd above: ${name(M.parseSpelled(relMajor))} major, with ${answer}.`;
        }
        const p = parseKeyLabel(picked);
        if (!p || p.mode !== "minor" || !sameSpelling(p.tonic, M.parseSpelled(relMajor))) return null;
        return `You may have taken the major key this signature belongs to (${name(M.parseSpelled(relMajor))} major) and made it minor. `
          + `That minor key is its parallel minor, with a different signature. The minor key sharing this signature is its <b>relative</b> minor, `
          + `a minor 3rd below: <b>${answer}</b>.`;
      },
    },
    "keysig-last-accidental": {
      label: "Reading the key from its last sharp or flat",
      rule: "Sharps are always written F C G D A E B and flats B E A D G C F. With sharps, the key note is a semitone above the last sharp; with two or more flats, it is the second-to-last flat.",
      check(meta, picked) {
        if (meta.type !== "keyRead" || meta.mode !== "major" || !meta.key) return null;
        const sig = M.keySignature(meta.key, "major");
        if (sig.count === 0) return null;
        const p = parseKeyLabel(picked);
        if (!p || p.mode !== "major") return null;
        const last = M.spelled(sig.accidentals[sig.accidentals.length - 1], sig.type === "sharp" ? 1 : -1, 4);
        if (!sameSpelling(p.tonic, last)) return null;
        const order = sig.type === "sharp" ? "F C G D A E B" : "B E A D G C F";
        const how = sig.type === "sharp"
          ? `the key note is a semitone <i>above</i> the last sharp (${name(last)})`
          : sig.count === -1 ? "one flat (B♭) is the special case to remember: F major"
            : `the key note is the <i>second-to-last</i> flat`;
        return `You may have named the key after the last ${sig.type} (${name(last)}). ${sig.type === "sharp" ? "Sharps" : "Flats"} are always added `
          + `in the order ${order}, and ${how}.`;
      },
    },
    "timesig-top-bottom": {
      label: "Time signatures: top and bottom numbers",
      rule: "The top number counts the beats in a bar; the bottom number names the beat by how many fit in a semibreve (2 minim, 4 crotchet, 8 quaver).",
      check(meta, picked) {
        if (!meta.sig) return null;
        const [top, bottom] = meta.sig.split("/").map(Number);
        if (top === bottom) return null;
        const UNIT = { 2: "minim", 4: "crotchet", 8: "quaver", 16: "semiquaver" };
        if (meta.ask === "beats" && picked === String(bottom)) {
          return `You may have read the bottom number. The <b>top</b> number counts the beats in a bar (${top}); the bottom names the beat.`;
        }
        if (meta.ask === "unit" && picked === UNIT[top]) {
          return `You may have read the top number as the beat value. The <b>bottom</b> number names the beat (${bottom} = ${UNIT[bottom]}); the top counts how many.`;
        }
        return null;
      },
    },
    "compound-grouping": {
      label: "Compound time: beats grouped in threes",
      rule: "In compound time the top number (6, 9 or 12) counts the small notes, which group in threes: divide it by 3 to get the beats.",
      check(meta, picked, answer) {
        if (!meta.sig || !/^compound/.test(answer) || !/^simple/.test(picked)) return null;
        const top = Number(meta.sig.split("/")[0]);
        return `You may have counted the beats as if this were simple time. In <b>${meta.sig}</b> the top number counts ${top} short notes, which group in threes, `
          + `so the bar has ${top / 3} dotted beats: <b>${answer}</b>.`;
      },
    },
    "compound-top-number": {
      label: "Compound time: what makes a metre compound",
      rule: "A metre is compound when each beat divides into three. Only a top number of 6, 9 or 12 shows that; 3 means three beats, each dividing into two.",
      check(meta, picked, answer) {
        if (!meta.sig || !/^simple/.test(answer) || !/^compound/.test(picked)) return null;
        const top = Number(meta.sig.split("/")[0]);
        if (top % 3 !== 0) return null;
        return `You may have taken a top number of ${top} as a sign of compound time. Compound time shows a top number of 6, 9 or 12 `
          + `(beats dividing into three); ${top} here counts ${top} beats, each dividing into two: <b>${answer}</b>.`;
      },
    },
    "value-halving": {
      label: "Note values: each step halves",
      rule: "Each step from semibreve to minim to crotchet to quaver halves the length, so each step down doubles how many fit.",
      check(meta, picked, answer) {
        if (meta.ask === "count") {
          if (picked !== String(meta.n * 2) && picked !== String(meta.n / 2)) return null;
          return `You may have gone one step too far, or not far enough, down the halving ladder. Each step halves the note, `
            + `so ${meta.n} ${meta.small} fill a ${meta.big}.`;
        }
        if (ladderGap(picked, answer) !== 1) return null;
        return `You may have landed one step away on the halving ladder: <b>${answer}</b>, not ${picked}. Each step halves the length (or doubles it going up).`;
      },
    },
    "dot-ignored": {
      label: "Dotted notes: the dot adds half",
      rule: "A dot adds half the note's own value: a dotted minim is a minim plus a crotchet.",
      check(meta, picked) {
        const ignored = meta.type === "dotted" && meta.ask === "name" ? meta.base : String(meta.plain);
        if (meta.plain == null || picked !== ignored) return null;
        return "You may have left out the dot. A dot adds half the note's value again, so a dotted note lasts half as long again as the plain one.";
      },
    },
    "dot-doubles": {
      label: "Dotted notes: the dot adds half, not double",
      rule: "A dot adds half the note's own value; it never doubles it.",
      check(meta, picked) {
        if (meta.type !== "dotted" || meta.ask !== "count" || picked !== String(meta.plain * 2)) return null;
        return `You may have doubled the note for the dot. The dot adds <i>half</i> as much again: ${meta.plain} + ${meta.plain / 2} = <b>${meta.plain * 1.5}</b>.`;
      },
    },
    "double-dot-one-dot": {
      label: "Double dots: both dots count",
      rule: "A double dot adds half the note and then half of that: a double-dotted crotchet is a crotchet + quaver + semiquaver.",
      check(meta, picked) {
        if (meta.type !== "doubleDotted" || picked !== String(meta.plain * 1.5)) return null;
        return "You may have counted only the first dot. The second dot adds half of what the first dot added.";
      },
    },
    "double-dot-halves": {
      label: "Double dots: the second dot adds half of the first",
      rule: "Each dot adds half of the value just before it, so the second dot adds a quarter of the note, not another half.",
      check(meta, picked) {
        if (meta.type !== "doubleDotted" || picked !== String(meta.plain * 2)) return null;
        return `You may have let each dot add half of the note (${meta.plain} + ${meta.plain / 2} + ${meta.plain / 2}). `
          + `The second dot adds half of the <i>first dot</i>: ${meta.plain} + ${meta.plain / 2} + ${meta.plain / 4}.`;
      },
    },
    "accidental-ignored": {
      label: "Reading sharps and flats on a note",
      rule: "A sharp raises a note a semitone and a flat lowers it a semitone; double sharps and double flats move it two.",
      check(meta, picked) {
        const from = tryParse(meta.from), p = tryParse(picked);
        if (meta.type !== "enharmonic" || !from || !p || from.accidental === 0) return null;
        if (!samePitchClass(p, M.spelled(from.letter, 0, 4))) return null;
        return `You may have read the letter and left out the accidental: ${name(from)} is not ${from.letter}, `
          + `it is ${Math.abs(from.accidental) === 2 ? "two semitones" : "a semitone"} ${from.accidental > 0 ? "higher" : "lower"}.`;
      },
    },
    "double-accidental-single": {
      label: "Double sharps and double flats move two semitones",
      rule: "A double sharp raises a note two semitones and a double flat lowers it two.",
      check(meta, picked) {
        const from = tryParse(meta.from), p = tryParse(picked);
        if (meta.type !== "enharmonic" || !from || !p || Math.abs(from.accidental) !== 2) return null;
        if (!samePitchClass(p, M.spelled(from.letter, from.accidental / 2, 4))) return null;
        return `You may have treated the double ${from.accidental > 0 ? "sharp" : "flat"} as a single one. ${name(from)} is <i>two</i> semitones `
          + `${from.accidental > 0 ? "above" : "below"} ${from.letter}.`;
      },
    },
    "clef-anchor": {
      label: "Reading notes in each clef",
      rule: "Anchor each clef on its own note: treble G on the second line, bass F on the fourth line, alto middle C on the middle line, tenor middle C on the fourth line.",
      check(meta, picked) {
        if (meta.type !== "clefRead" || !meta.clef) return null;
        const as = (meta.otherClefs || []).find((c) => letterInClef(meta.letter, meta.octave, meta.clef, c) === picked);
        if (!as) return null;
        return `You may have read the note as if it were on the <b>${as}</b> clef, where that line or space is ${picked}. `
          + `Find the ${meta.clef} clef's own anchor note first, then count from it.`;
      },
    },
    "transposer-direction": {
      label: "Transposing instruments: which way to write",
      rule: "An instrument that sounds lower than written must be written higher by the same interval.",
      check(meta, picked) {
        if (meta.type !== "transposer") return null;
        const p = tryParse(picked);
        const wrongWay = M.transpose(M.parseSpelled(meta.concert, 4), meta.number, meta.quality, -1);
        if (!samePitchClass(p, wrongWay)) return null;
        return `You may have transposed the wrong way. The ${meta.instrument} sounds <i>lower</i> than written, `
          + `so the written note has to be <i>higher</i> than the sound you want.`;
      },
    },
    "root-vs-bass": {
      label: "Chords: the root is not always the bass note",
      rule: "Name a chord by its root: stack the notes in 3rds and the bottom of that stack is the root, whatever note is in the bass.",
      check(meta, picked) {
        if (meta.type !== "chordId" || !meta.bassNumeral || meta.bassNumeral === meta.numeral) return null;
        const p = parseChordLabel(picked);
        if (!p || p.numeral !== meta.bassNumeral) return null;
        return `You may have named the chord after its bass note. Stack the notes in 3rds to find the root: it is chord <b>${meta.numeral}</b>, `
          + `with its ${meta.inversion === 1 ? "3rd" : "5th"} in the bass.`;
      },
    },
    "inversion-bass": {
      label: "Inversions: read the bass note",
      rule: "The bass note names the inversion: root in the bass is root position, the 3rd is first inversion, the 5th is second inversion.",
      check(meta, picked) {
        if (meta.type !== "chordId") return null;
        const p = parseChordLabel(picked);
        if (!p || p.numeral !== meta.numeral || p.inversion === meta.inversion) return null;
        return `You may have found the right chord but misread its position: you chose ${inversionName(p.inversion)}, `
          + `but it is in <b>${inversionName(meta.inversion)}</b>. Root in the bass is root position, the 3rd first inversion, the 5th second inversion.`;
      },
    },
    "cadence-identity": {
      label: "Telling cadences apart",
      rule: "Name a cadence by its two chords: V-I perfect, IV-I plagal, ending on V imperfect, V-vi interrupted.",
      check(meta, picked, answer) {
        if (meta.type !== "cadence" || !CADENCE_CHORDS[picked] || picked === answer) return null;
        const pair = [picked, answer].sort().join("/");
        const specific = {
          "perfect/plagal": "Both end on I, so look at the chord before it: V makes it perfect, IV makes it plagal.",
          "imperfect/perfect": "A cadence is named by where it ends: ending on I from V is perfect, ending on V is imperfect.",
          "interrupted/perfect": "Both start on V, so look at the last chord: I is perfect, vi is interrupted.",
          "imperfect/interrupted": "An interrupted cadence starts on V; an imperfect cadence ends on it.",
          "imperfect/plagal": "A plagal cadence ends on I; an imperfect cadence ends on V.",
          "interrupted/plagal": "A plagal cadence goes IV to I; an interrupted cadence goes V to vi.",
        }[pair];
        return `You may have mixed up the ${picked} and ${answer} cadences. ${specific} This one is <b>${CADENCE_CHORDS[answer]}</b>.`;
      },
    },
    "modulation-destination": {
      label: "Modulation: what a new accidental points to",
      rule: "A new raised note is usually the new key's leading note, so the new key note is a semitone above it. A new flattened note points to the subdominant.",
      check(meta, picked, answer) {
        if (meta.type !== "modulation" || meta.form !== "accidental" || picked === answer) return null;
        if (!parseKeyLabel(picked)) return null;
        const acc = tryParse(meta.accidental);
        if (!acc) return null;
        if (meta.raised) {
          const tonic = M.transpose(acc, 2, "minor", 1);
          return `You may have missed what the new ${name(acc)} does. A raised note is usually the new key's leading note, `
            + `so the new key note is a semitone above it: ${name(tonic)}, giving <b>${answer}</b>.`;
        }
        return `You may have missed what the new ${name(acc)} does. A flattened 7th cancels the leading note and points flatwards, `
          + `to the subdominant: <b>${answer}</b>, where ${name(acc)} is the 4th.`;
      },
    },
    "dominant-subdominant": {
      label: "Dominant and subdominant",
      rule: "The dominant is a 5th above the tonic and the subdominant a 5th below it (a 4th above): mirror images either side of the tonic.",
      check(meta, picked, answer) {
        if (meta.type !== "modulation" || meta.form !== "relation") return null;
        const pair = [meta.dominant, meta.subdominant];
        if (!pair.includes(picked) || !pair.includes(answer) || picked === answer) return null;
        return "You may have swapped the dominant and subdominant. The dominant lies a 5th <i>above</i> the tonic; the subdominant "
          + "is its mirror image a 5th <i>below</i> (so a 4th above). The names are positional, not about strength: the subdominant is the 'lower dominant'.";
      },
    },
  };

  // Which misconceptions each kind of question can show.
  const BY_TYPE = {
    interval: ["interval-quality", "interval-enharmonic", "interval-letter-count"],
    intervalNumber: ["interval-exclusive-count", "interval-semitone-count"],
    keysig: ["relative-parallel", "keysig-direction", "keysig-count"],
    keyRead: ["relative-parallel", "keysig-last-accidental"],
    timesig: ["timesig-top-bottom"],
    metre: ["compound-grouping", "compound-top-number"],
    noteValue: ["value-halving"],
    dotted: ["dot-ignored", "dot-doubles"],
    doubleDotted: ["dot-ignored", "double-dot-one-dot", "double-dot-halves"],
    enharmonic: ["accidental-ignored", "double-accidental-single"],
    clefRead: ["clef-anchor"],
    transposer: ["transposer-direction"],
    chordId: ["root-vs-bass", "inversion-bass"],
    cadence: ["cadence-identity"],
    modulation: ["modulation-destination", "dominant-subdominant"],
  };

  /**
   * @param {object} question - the generated question (may carry `meta`)
   * @param {string} picked - the answer the learner chose
   * @returns {{ ids: string[], html: string } | null}
   */
  function diagnose(question, picked) {
    if (!question || !question.meta || picked == null || picked === question.answer) return null;
    const meta = question.meta;
    const tagged = meta.distractors && Object.prototype.hasOwnProperty.call(meta.distractors, picked) ? [meta.distractors[picked]] : [];
    const candidates = [...new Set([...tagged, ...(BY_TYPE[meta.type] || [])])];
    const found = [];
    candidates.forEach((id) => {
      const m = MISCONCEPTIONS[id];
      const html = m && m.check(meta, picked, question.answer);
      if (html) found.push({ id, html });
    });
    if (!found.length) return null;
    const html = found.length === 1
      ? found[0].html
      : "This answer could come from more than one slip:<ul>" + found.map((f) => `<li>${f.html}</li>`).join("") + "</ul>";
    return { ids: found.map((f) => f.id), html };
  }

  // HTML advice only, or null.
  function feedback(question, picked) {
    const d = diagnose(question, picked);
    return d ? d.html : null;
  }

  // Shown under a diagnosis once the same slip has come up `count` times.
  function repeatNote(id, count) {
    const m = MISCONCEPTIONS[id];
    if (!m || count < REPEAT_THRESHOLD) return null;
    return `<b>This has come up ${count} times recently.</b> ${m.rule}`;
  }

  // Repeated misconceptions in a pattern log (newest first), most frequent
  // first, each with the objective it last appeared in.
  function patterns(log, { min = REPEAT_THRESHOLD } = {}) {
    const byId = new Map();
    (log || []).forEach((e) => {
      if (!e || !MISCONCEPTIONS[e.id]) return;
      const p = byId.get(e.id) || { id: e.id, label: MISCONCEPTIONS[e.id].label, rule: MISCONCEPTIONS[e.id].rule, count: 0, objectiveId: e.objectiveId };
      p.count++;
      byId.set(e.id, p);
    });
    return [...byId.values()].filter((p) => p.count >= min).sort((a, b) => b.count - a.count);
  }

  const api = { diagnose, feedback, repeatNote, patterns, parseIntervalName, letterInClef, MISCONCEPTIONS, BY_TYPE, REPEAT_THRESHOLD };

  global.MTT = global.MTT || {};
  global.MTT.diagnose = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
