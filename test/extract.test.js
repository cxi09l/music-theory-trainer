import { describe, it, expect } from "vitest";
import RM from "../src/rhythm-model.js";
import extractGen from "../src/content/generators/extract.js";
import terminology from "../src/content/generators/terminology.js";
import intervals from "../src/content/generators/intervals.js";
import instruments from "../src/content/data/instruments.js";
import { families } from "./choice-checks.js";
import { staffSpecsIn } from "./staff-specs.js";

const { rng, validate, content, music: M, curriculum } = globalThis.MTT;
const { SECTION, G5_INTERVAL_POOL } = extractGen;
const { termsUpTo, signsUpTo, writtenForm } = terminology;
const SCOPE = curriculum.WRITTEN_SCOPE;
const SETS = 200;
const POSITION = { first: 0, second: 1, third: 2 };
const INTERVAL_POOL = { 3: intervals.INTERVAL_NAME_POOL, 4: intervals.G4_INTERVAL_POOL, 5: G5_INTERVAL_POOL };

function sets(grade) {
  const id = `analysis.extract.g${grade}`;
  const topic = families(content.grades).find((f) => f.id === id).topic;
  const r = rng.create(`extract-${grade}`);
  return Array.from({ length: SETS }, () => {
    const q = topic.questions.forObjective(id, r);
    const whole = staffSpecsIn(q.prompt)[0];
    const staves = whole.staves || [whole];
    const parts = (kind) => q.extract.parts.filter((p) => p.kind === kind);
    return { q, whole, spec: staves[0], staves, parts };
  });
}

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
const sounding = (spec, bar) => bar.filter((i) => !spec.notes[i].rest);
const rhythmOf = (spec, bar) => bar.map((i) => `${spec.notes[i].duration}.${spec.notes[i].dots}.${!!spec.notes[i].rest}`).join(" ");
const allNotes = (staves) => staves.flatMap((s) => bars(s).flatMap((b, k) => sounding(s, b).map((i) => ({ n: s.notes[i], bar: k + 1 }))));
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
      const marked = (whole.staves || [whole]).flatMap((s) => s.notes.filter((n) => n.mark));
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

  it("fill every bar of every stave and end the melody on the key note, from the leading note", () => {
    all.forEach(({ q, spec, staves }) => {
      const { bar } = RM.metre(spec.timeSignature);
      staves.forEach((s) => {
        expect(bars(s)).toHaveLength(bars(spec).length);
        bars(s).forEach((b) => expect(b.reduce((sum, i) => sum + RM.valueTicks(s.notes[i].duration, s.notes[i].dots), 0)).toBe(bar));
      });
      const scale = M.scale(q.meta.key, q.meta.mode === "minor" ? "harmonicMinor" : "major");
      const [last, before] = [spec.notes[spec.notes.length - 1], spec.notes[spec.notes.length - 2]];
      expect(M.spelledName(last)).toBe(M.spelledName(scale[0]));
      expect(M.spelledName(before)).toBe(M.spelledName(scale[6]));
      expect(M.diatonic(last) - M.diatonic(before)).toBe(1);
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
      const marked = staves.flatMap((s) => s.notes.filter((n) => n.mark));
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
      const n = s.notes.filter((x) => !x.rest && M.spelledName(x) === m[1]).length;
      checkAgainst(p, /is (\d+)\.$/, (v) => Number(v) === n);
    }));
  });

  it("say which hand plays a note", () => {
    all.forEach(({ staves, parts }) => parts("hand").forEach((p) => {
      const [, bar, name] = /In bar (\d+), (?:which hand plays )?(\S+?)[?, ]/.exec(p.prompt);
      const has = (s) => sounding(s, bars(s)[bar - 1]).some((i) => M.spelledName(s.notes[i]) === name);
      expect(has(staves[0])).not.toBe(has(staves[1]));
      checkAgainst(p, /by the (.+)\.$/, (v) => v === (has(staves[0]) ? "right hand" : "left hand"));
    }));
  });

  it("offer one instrument that can play a phrase at pitch, and others well out of range", () => {
    all.forEach(({ staves, parts }) => parts("instrument").forEach((p) => {
      const m = /the (right-hand|left-hand) part of bars (\d+)-(\d+)/.exec(p.prompt);
      if (!m) return;
      const s = m[1] === "left-hand" ? staves[1] : staves[0];
      const notes = [m[2], m[3]].flatMap((b) => sounding(s, bars(s)[b - 1])).map((i) => midi(s.notes[i]));
      const [lo, hi] = [Math.min(...notes), Math.max(...notes)];
      checkAgainst(p, /on an? (.+)\.$/, (v) => {
        const [a, b] = instruments.SOUNDING_RANGES[v].map(([n, o]) => midi(M.parseSpelled(n, o)));
        if (a <= lo && hi <= b) return true;
        expect(lo < a - 2 || hi > b + 2, v).toBe(true);
        return false;
      });
    }));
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
          expect(INTERVAL_POOL[grade], name).toContain(name);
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
