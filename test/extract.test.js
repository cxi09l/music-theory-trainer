import { describe, it, expect } from "vitest";
import RM from "../src/rhythm-model.js";
import extractGen from "../src/content/generators/extract.js";
import terminology from "../src/content/generators/terminology.js";
import instruments from "../src/content/data/instruments.js";
import phraseEngine from "../src/content/aural/phrase-engine.js";
import realExtracts from "../src/content/generators/extract-real.js";
import { families } from "./choice-checks.js";
import { staffSpecsIn } from "./staff-specs.js";

const { rng, validate, content, music: M, curriculum } = globalThis.MTT;
const { SECTION } = extractGen;
const { termsUpTo, signsUpTo, writtenForm } = terminology;
const SCOPE = curriculum.WRITTEN_SCOPE;
const SETS = 200;
const BARS = 8;
const POSITION = { first: 0, second: 1, third: 2 };

// One stave's systems as a single stave: notes, bar lines and spans run on.
function joinStave(parts) {
  const out = Object.assign({}, parts[0], { notes: [], barlines: [], slurs: [], hairpins: [], tuplets: [] });
  parts.forEach((p) => {
    const at = out.notes.length;
    if (at) out.barlines.push(at - 1);
    out.notes.push(...p.notes);
    out.barlines.push(...(p.barlines || []).map((i) => i + at));
    ["slurs", "hairpins", "tuplets"].forEach((f) => out[f].push(...(p[f] || []).map((r) => [r[0] + at, r[1] + at].concat(r.slice(2)))));
  });
  return out;
}

const built = new Map();
function sets(grade) {
  if (!built.has(grade)) built.set(grade, buildSets(grade));
  return built.get(grade);
}

function buildSets(grade, seed = `extract-${grade}`, count = SETS) {
  const id = `analysis.extract.g${grade}`;
  const topic = families(content.grades).find((f) => f.id === id).topic;
  const r = rng.create(seed);
  return Array.from({ length: count }, () => {
    const q = topic.questions.forObjective(id, r);
    const systems = staffSpecsIn(q.prompt);
    const staves = (systems[0].staves || [systems[0]]).map((_, k) => joinStave(systems.map((sys) => (sys.staves || [sys])[k])));
    const whole = systems[0].staves ? Object.assign({}, systems[0], { staves }) : staves[0];
    const parts = (kind) => q.extract.parts.filter((p) => p.kind === kind);
    return { q, systems, whole, spec: staves[0], staves, parts };
  });
}

// A column's notes, lowest first for a chord.
const heads = (c) => (Array.isArray(c) ? c : [c]);
const head = (c) => heads(c)[0];

// Note indices bar by bar.
function bars(spec) {
  const out = [[]];
  spec.notes.forEach((n, i) => {
    out[out.length - 1].push(i);
    if (spec.barlines.includes(i)) out.push([]);
  });
  return out;
}

const midi = (n) => M.spelledToMidi(n);
const sounding = (spec, bar) => bar.filter((i) => !head(spec.notes[i]).rest);
const inTuplet = (spec, i) => (spec.tuplets || []).some(([a, b]) => a <= i && i <= b);
const rhythmOf = (spec, bar) => bar.map((i) => `${spec.notes[i].duration}.${spec.notes[i].dots}.${!!spec.notes[i].rest}.${inTuplet(spec, i)}`).join(" ");
const notesOf = (spec, bar) => rhythmOf(spec, bar) + bar.map((i) => (spec.notes[i].rest ? "r" : `${midi(spec.notes[i])}${spec.notes[i].tieToNext ? "~" : ""}`)).join(" ");
const allNotes = (staves) => staves.flatMap((s) => bars(s).flatMap((b, k) => sounding(s, b).flatMap((i) => heads(s.notes[i]).map((n) => ({ n, bar: k + 1 })))));
const degreeOf = (q, n) => M.scale(q.meta.key, "major").findIndex((x) => x.letter === n.letter) + 1;
const keyLabel = (q) => `${M.spelledName(M.parseSpelled(q.meta.key))} ${q.meta.mode}`;

function noteAt(spec, place) {
  const [, which, barNo] = /the (first|second|third|last) note of bar (\d+)/i.exec(place);
  const notes = sounding(spec, bars(spec)[barNo - 1]);
  return spec.notes[which === "last" ? notes[notes.length - 1] : notes[POSITION[which]]];
}

// The value a part offers: the one a true-or-false statement claims, or
// each choice in turn.
function offered(p, pattern) {
  if (p.format !== "trueFalse") return p.choices.map((c) => [c, c === p.answer]);
  const m = pattern.exec(p.prompt);
  expect(m, p.prompt).toBeTruthy();
  return [[m[m.length - 1], p.answer === "True"]];
}

// Every value a part offers is true exactly when the part says it is.
function checkAgainst(p, pattern, isTrue) {
  offered(p, pattern).forEach(([value, claimed]) => expect(isTrue(value), `${p.prompt} [${value}]`).toBe(claimed));
}

describe.each([1, 2, 3, 4, 5])("Grade %i extract sets", (grade) => {
  const all = sets(grade);
  const section = SECTION[grade];

  it("ask one part per mark, in the section's formats and order", () => {
    expect(section.formats).toHaveLength(grade >= 4 ? 10 : 5);
    all.forEach(({ q }) => {
      expect(validate.validateQuestion(q).errors).toEqual([]);
      expect(q.extract.parts.map((p) => p.format)).toEqual(section.formats);
      q.extract.parts.forEach((p) => expect(p.explanation, p.kind).toBeTruthy());
    });
  });

  it("never ask two parts on one topic, or give the key away", () => {
    all.forEach(({ q, whole }) => {
      const kinds = q.extract.parts.map((p) => p.kind);
      expect(new Set(kinds).size).toBe(kinds.length);
      const marked = (whole.staves || [whole]).flatMap((s) => s.notes.map(head).filter((n) => n.mark));
      expect(marked.length === 2).toBe(kinds.includes("marked"));
      if (kinds.includes("key")) {
        q.extract.parts.filter((p) => p.kind !== "key").forEach((p) => expect(p.prompt).not.toContain(keyLabel(q)));
      }
    });
  });

  it("offer true or false evenly, and every format a grade's section uses", () => {
    const tf = all.flatMap(({ q }) => q.extract.parts.filter((p) => p.format === "trueFalse"));
    tf.forEach((p) => expect(p.choices).toEqual(["True", "False"]));
    const share = tf.filter((p) => p.answer === "True").length / tf.length;
    expect(share).toBeGreaterThan(0.4);
    expect(share).toBeLessThan(0.6);
    all.forEach(({ q }) => q.extract.parts.filter((p) => p.format === "number").forEach((p) => {
      p.choices.forEach((c) => expect(c).toMatch(/^\d+$/));
    }));
  });

  it("print each kind of extract the grade allows, and ask about its instrument", () => {
    const seen = new Set();
    all.forEach(({ q, whole, staves, parts }) => {
      const kind = q.meta.kind;
      seen.add(kind);
      expect(section.kinds).toContain(kind);
      expect(/This passage is for the <b>/.test(q.prompt)).toBe(kind === "passage");
      expect(staves.map((s) => s.clef).join()).toBe(kind === "piano" ? "treble,bass" : staves[0].clef);
      if (kind === "piano") expect(whole.brace).toBe(true);
      expect(parts("instrument").length).toBe(kind === "melody" ? 0 : 1);
    });
    expect([...seen].sort()).toEqual([...section.kinds].sort());
  });

  it("print eight full bars as two numbered systems of four, the melody's last note the key note", () => {
    all.forEach(({ q, systems, spec, staves }) => {
      const { bar } = RM.metre(spec.timeSignature);
      expect(systems).toHaveLength(2);
      const tops = systems.map((sys) => (sys.staves || [sys])[0]);
      expect(tops[0].timeSignature).toBe(spec.timeSignature);
      expect(tops[1].timeSignature).toBeUndefined();
      expect(tops[1].barNumber).toBe(5);
      expect(tops.map((t) => t.endBar)).toEqual([undefined, "final"]);
      staves.forEach((s) => {
        expect(bars(s)).toHaveLength(BARS);
        const spans = RM.spans({ events: s.notes.map(head), tuplets: s.tuplets });
        bars(s).forEach((b) => expect(spans[b[b.length - 1]][1] - spans[b[0]][0]).toBe(bar));
        s.notes.forEach((c, i) => { if (head(c).tieToNext) expect(heads(s.notes[i + 1]).map(midi)).toEqual(heads(c).map(midi)); });
      });
      const last = q.meta.excerpt ? spec.notes.filter((n) => !n.rest).pop() : spec.notes[spec.notes.length - 1];
      expect(M.spelledName(last)).toBe(M.spelledName(M.parseSpelled(q.meta.key)));
    });
  });

  it("print a melody free of awkward intervals, in the key", () => {
    all.forEach(({ q, spec }) => {
      const notes = spec.notes.filter((n) => !n.rest).map(midi);
      expect(phraseEngine.melodicFaults(notes, M.pitchClass(q.meta.key), q.meta.mode), JSON.stringify(spec.notes.map((n) => M.spelledName(n)))).toEqual([]);
    });
  });

  it("keep generated notes beside the stave, and real ones within the ledger lines the grade reads", () => {
    all.forEach(({ q, staves }) => staves.forEach((s) => {
      const middle = { treble: 34, alto: 28, tenor: 26, bass: 22 }[s.clef];
      const most = q.meta.excerpt ? realExtracts.reach(grade) : 5;
      s.notes.forEach((c) => heads(c).forEach((n) => { if (!n.rest) expect(Math.abs(M.diatonic(n) - middle), M.spelledName(n)).toBeLessThanOrEqual(most); }));
    }));
  });

  it("write only tuplets and note values the grade knows", () => {
    const words = { 3: "triplet", 2: "duplet" };
    all.forEach(({ staves }) => staves.forEach((s) => {
      (s.tuplets || []).forEach(([a, b]) => expect(SCOPE[grade].tuplets).toContain(words[b - a + 1]));
      s.notes.forEach((c) => {
        const n = head(c);
        expect(SCOPE[grade][n.rest ? "rests" : "noteValues"], RM.valueName(n)).toContain(RM.valueName(n));
      });
    }));
  });

  it("show the raised 7th of a minor key it asks for", () => {
    all.forEach(({ q, staves, parts }) => {
      if (q.meta.mode !== "minor" || !parts("key").some((p) => !/scale of/.test(p.prompt))) return;
      const raised = M.spelledName(M.scale(q.meta.key, "harmonicMinor")[6]);
      expect(allNotes(staves).some(({ n }) => M.spelledName(n) === raised), raised).toBe(true);
    });
  });

  it("name the key the extract is in", () => {
    all.forEach(({ q, parts }) => parts("key").forEach((p) => {
      const scale = q.meta.mode === "minor" ? keyLabel(q).replace("minor", "harmonic minor") : keyLabel(q);
      checkAgainst(p, /(?:is in|scale of) ([^.]+)\.$/, (v) => v === keyLabel(q) || v === scale);
    }));
  });

  it("tie notes of one pitch and slur different ones, and say which", () => {
    all.forEach(({ spec, parts }) => {
      expect(spec.notes.every((n) => !Array.isArray(n))).toBe(true);
      spec.notes.forEach((n, i) => { if (n.tieToNext) expect(midi(spec.notes[i + 1])).toBe(midi(n)); });
      (spec.slurs || []).forEach(([a, b]) => expect(midi(spec.notes[a])).not.toBe(midi(spec.notes[b])));
      const tie = spec.notes.some((n) => n.tieToNext);
      parts("curve").forEach((p) => checkAgainst(p, /is an? (tie|slur)\.$/, (v) => v === (tie ? "tie" : "slur")));
    });
  });

  it("star the two notes of an interval part, and name their interval", () => {
    all.forEach(({ q, staves, parts }) => {
      const p = parts("marked")[0];
      if (!p) return;
      const marked = staves.flatMap((s) => s.notes.filter((n) => head(n).mark));
      marked.forEach((c) => expect(heads(c)).toHaveLength(1));
      const [low, high] = marked.sort((a, b) => midi(a) - midi(b));
      const iv = M.interval(low, high);
      checkAgainst(p, /is an? (.+)\.$/, (v) => v === (grade < 3 ? M.ordinal(iv.number) : iv.name));
      if (grade <= 3) expect(M.spelledName(low)).toBe(M.spelledName(M.parseSpelled(q.meta.key)));
    });
  });

  it("name the note it points at, with the key signature applied", () => {
    all.forEach(({ spec, parts }) => parts("name").forEach((p) => {
      checkAgainst(p, /is (.+)\.$/, (v) => M.spelledPitchClass(v) === M.spelledPitchClass(M.spelledName(noteAt(spec, p.prompt))));
    }));
  });

  it("find the highest and lowest notes and the bars they are in", () => {
    all.forEach(({ staves, parts }) => ["highest", "lowest"].forEach((end) => parts(end).forEach((p) => {
      const notes = allNotes(staves);
      const target = (end === "highest" ? Math.max : Math.min)(...notes.map(({ n }) => midi(n)));
      const at = notes.filter(({ n }) => midi(n) === target);
      if (/bar/.test(p.prompt)) checkAgainst(p, /bar (\d+)\.$/, (v) => at.some(({ bar }) => bar === Number(v)));
      else checkAgainst(p, /is (.+)\.$/, (v) => M.spelledPitchClass(v) === M.spelledPitchClass(M.spelledName(at[0].n)));
    })));
  });

  it("find the bar that repeats the first bar's rhythm", () => {
    all.forEach(({ spec, parts }) => parts("rhythm").forEach((p) => {
      const b = bars(spec);
      checkAgainst(p, /bar (\d+)\.$/, (v) => rhythmOf(spec, b[Number(v) - 1]) === rhythmOf(spec, b[0]));
    }));
  });

  it("count the notes it names", () => {
    all.forEach(({ staves, parts }) => parts("count-pitch").forEach((p) => {
      const m = /(?:does|times) (\S+) appears? in the (right-hand part|left-hand part|melody|passage)/.exec(p.prompt);
      if (!m) return;
      const s = m[2] === "left-hand part" ? staves[1] : staves[0];
      const n = s.notes.flatMap(heads).filter((x) => !x.rest && M.spelledName(x) === m[1]).length;
      checkAgainst(p, /is (\d+)\.$/, (v) => Number(v) === n);
    }));
  });

  it("say which hand plays a note", () => {
    all.forEach(({ staves, parts }) => parts("hand").forEach((p) => {
      const [, bar, name] = /In bar (\d+), (?:which hand plays )?(\S+?)[?, ]/.exec(p.prompt);
      const has = (s) => sounding(s, bars(s)[bar - 1]).some((i) => heads(s.notes[i]).some((n) => M.spelledName(n) === name));
      expect(has(staves[0])).not.toBe(has(staves[1]));
      checkAgainst(p, /by the (.+)\.$/, (v) => v === (has(staves[0]) ? "right hand" : "left hand"));
    }));
  });

  it("offer one instrument that can play a phrase at pitch, and others well out of range", () => {
    all.forEach(({ staves, parts }) => parts("instrument").forEach((p) => {
      const m = /the (right-hand|left-hand) part of bars (\d+)-(\d+)/.exec(p.prompt);
      if (!m) return;
      const s = m[1] === "left-hand" ? staves[1] : staves[0];
      const notes = [m[2], m[3]].flatMap((b) => sounding(s, bars(s)[b - 1])).flatMap((i) => heads(s.notes[i]).map(midi));
      const [lo, hi] = [Math.min(...notes), Math.max(...notes)];
      checkAgainst(p, /on an? (.+)\.$/, (v) => {
        const [a, b] = instruments.SOUNDING_RANGES[v].map(([n, o]) => midi(M.parseSpelled(n, o)));
        if (a <= lo && hi <= b) return true;
        expect(lo < a - 2 || hi > b + 2, v).toBe(true);
        return false;
      });
    }));
  });

  it("end the first phrase in bar 4, short of the key note", () => {
    all.forEach(({ q, spec, parts }) => parts("phrase").forEach((p) => {
      const tonic = M.spelledPitchClass(M.spelledName(M.parseSpelled(q.meta.key)));
      const last = (b) => { const notes = sounding(spec, bars(spec)[b - 1]); return M.spelledPitchClass(M.spelledName(spec.notes[notes[notes.length - 1]])); };
      expect(last(4)).not.toBe(tonic);
      expect(last(BARS)).toBe(tonic);
      checkAgainst(p, /bar (\d+)\.$/, (v) => Number(v) === 4);
    }));
  });

  it("name a cadence from the bass of its two bars, in a key the grade names cadences in", () => {
    const seen = new Set();
    const check = ({ q, staves, parts }) => parts("cadence").forEach((p) => {
      expect(grade).toBe(5);
      expect(q.meta.mode).toBe("major");
      expect(SCOPE[grade].cadenceKeys).toContain(q.meta.key);
      const [, from, to] = /bars (\d+)-(\d+)/.exec(p.prompt).map(Number);
      const root = (b) => degreeOf(q, head(staves[1].notes[bars(staves[1])[b - 1][0]]));
      const name = { "5-1": "perfect", "4-1": "plagal" }[`${root(from)}-${root(to)}`] || (root(to) === 5 ? "imperfect" : null);
      seen.add(name);
      checkAgainst(p, /is an? (.+)\.$/, (v) => v === `${name} cadence`);
    });
    all.forEach(check);
    if (grade !== 5) return;
    // A set asks a cadence only now and then, so more are drawn until every
    // cadence the grade names has been asked.
    for (let batch = 0; seen.size < 3 && batch < 12; batch++) buildSets(grade, `extract-cadences-${batch}`, 50).forEach(check);
    expect([...seen].sort()).toEqual(["imperfect", "perfect", "plagal"]);
  });

  it("compare the second phrase's opening with the first's, and find a bar repeated note for note", () => {
    all.forEach(({ spec, parts }) => {
      const b = bars(spec);
      parts("repeat").forEach((p) => checkAgainst(p, /bar (\d+)\.$/, (v) => notesOf(spec, b[Number(v) - 1]) === notesOf(spec, b[0])));
      parts("halves").forEach((p) => checkAgainst(p, /have (.+)\.$/, (v) => {
        if (notesOf(spec, b[0]) === notesOf(spec, b[4])) return v === "the same notes and rhythm";
        return v === (rhythmOf(spec, b[0]) === rhythmOf(spec, b[4]) ? "the same rhythm with different notes" : "different rhythms");
      }));
    });
  });

  it("describe a compound metre by its dotted beat", () => {
    all.forEach(({ spec, parts }) => parts("time").forEach((p) => {
      if (p.format !== "trueFalse") expect(/dotted/.test(p.answer)).toBe(RM.metre(spec.timeSignature).compound);
    }));
  });

  it("keep every key, metre, clef, interval, term and sign within the grade's written scope", () => {
    const scope = SCOPE[grade];
    const terms = termsUpTo(grade);
    const signs = signsUpTo(grade);
    const signIds = new Set(signs.map((s) => s.id));
    const KEY = /([A-G][♯♭]?) (harmonic minor|major|minor)/gu;
    const INTERVAL = /(major|minor|perfect|augmented|diminished) (\d+(?:st|nd|rd|th)|octave)/g;
    all.forEach(({ q, staves, parts }) => {
      expect(scope.timeSignatures).toContain(staves[0].timeSignature);
      expect(scope[q.meta.mode === "minor" ? "minorKeys" : "majorKeys"]).toContain(q.meta.key);
      staves.forEach((s) => {
        expect(scope.clefs).toContain(s.clef);
        s.notes.forEach((n) => {
          if (n.text) expect(terms.some((t) => writtenForm(t) === n.text), n.text).toBe(true);
          if (n.dynamic) expect(terms.some((t) => writtenForm(t) === n.dynamic), n.dynamic).toBe(true);
          if (n.articulation) expect(signIds.has(n.articulation), n.articulation).toBe(true);
          if (n.ornament || n.grace) expect(grade).toBeGreaterThanOrEqual(4);
        });
        (s.hairpins || []).forEach(([, , kind]) => expect(signIds.has(kind)).toBe(true));
      });
      q.extract.parts.forEach((p) => {
        const text = [p.prompt, ...p.choices].join(" | ");
        for (const [, tonic, mode] of text.matchAll(KEY)) {
          const key = M.spelledName(M.parseSpelled(tonic), { unicode: false });
          expect(scope[mode === "major" ? "majorKeys" : "minorKeys"], `${tonic} ${mode}`).toContain(key);
        }
        for (const [name] of text.matchAll(INTERVAL)) {
          expect(grade, name).toBeGreaterThanOrEqual(3);
          expect(scope.intervals, name).toContain(name);
        }
        if (grade < 4) M.DEGREE_NAMES.forEach((d) => expect(text, d).not.toMatch(new RegExp(`\\b${d}\\b`)));
        const meanings = { tempo: terms, dynamic: terms, articulation: signs, hairpin: signs }[p.kind];
        if (meanings && p.format !== "trueFalse" && p.choices.some((c) => !/^\d+$/.test(c))) {
          p.choices.forEach((c) => expect(meanings.some((t) => t.meaning === c), c).toBe(true));
        }
        const sign = /marked (\w+)\?/.exec(p.prompt);
        if (sign) expect(signs.some((s) => s.name === sign[1]), sign[1]).toBe(true);
      });
    });
  });
});

describe("notated choices", () => {
  const NOTATED = ["same-sound", "octave", "scaled-rhythm"];
  const sound = (notes, shift = 0) => notes.map((c) => `${head(c).rest ? "r" : midi(head(c)) + shift}`).join(" ");
  const ticks = (notes, factor = 1) => notes.map((c) => RM.valueTicks(head(c).duration, head(c).dots) * factor).join(" ");
  const onlyStaff = (html) => {
    const specs = staffSpecsIn(html);
    expect(specs).toHaveLength(1);
    return specs[0].notes;
  };

  it.each([1, 2, 3])("are not asked at Grade %i", (grade) => {
    sets(grade).forEach(({ q }) => q.extract.parts.forEach((p) => expect(NOTATED).not.toContain(p.kind)));
  });

  describe.each([4, 5])("at Grade %i", (grade) => {
    const all = sets(grade);
    const asked = all.flatMap(({ q, spec }) => q.extract.parts.filter((p) => NOTATED.includes(p.kind)).map((p) => ({ p, spec })));

    it("ask every kind, one per set at most for the bar rewrites", () => {
      NOTATED.forEach((kind) => expect(asked.some(({ p }) => p.kind === kind), kind).toBe(true));
      all.forEach(({ q }) => {
        expect(q.extract.parts.filter((p) => p.kind === "same-sound" || p.kind === "octave").length).toBeLessThanOrEqual(1);
      });
    });

    it("hold exactly one choice that does what the part asks of the bar it names", () => {
      asked.forEach(({ p, spec }) => {
        const b = Number(/bar (\d+) of the/.exec(p.prompt)[1]);
        const score = bars(spec)[b - 1].map((i) => spec.notes[i]);
        const scaled = /every note value (doubled|halved)/.exec(p.prompt);
        const octave = /an octave (higher|lower)/.exec(p.prompt);
        let right;
        if (p.kind === "same-sound") right = (notes) => sound(notes) === sound(score) && ticks(notes) === ticks(score);
        else if (p.kind === "octave") {
          const shift = octave[1] === "higher" ? 12 : -12;
          right = (notes) => sound(notes) === sound(score, shift) && ticks(notes) === ticks(score);
        } else {
          right = (notes) => sound(notes) === sound(score) && ticks(notes) === ticks(score, scaled[1] === "doubled" ? 2 : 0.5);
        }
        expect(p.choices.length).toBeGreaterThanOrEqual(3);
        expect(p.choices.filter((c) => right(onlyStaff(c))), p.prompt).toEqual([p.answer]);
      });
    });

    it("write the bar a new way: another clef for the same sound, the grade's clefs and values throughout", () => {
      asked.forEach(({ p, spec }) => {
        if (p.kind === "same-sound") expect(staffSpecsIn(p.answer)[0].clef).not.toBe(spec.clef);
        p.choices.forEach((c) => {
          const s = staffSpecsIn(c)[0];
          expect(SCOPE[grade].clefs).toContain(s.clef);
          expect(s.timeSignature).toBeUndefined();
          s.notes.forEach((n) => expect(SCOPE[grade][head(n).rest ? "rests" : "noteValues"]).toContain(RM.valueName(head(n))));
        });
      });
    });
  });
});
