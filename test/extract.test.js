import { describe, it, expect } from "vitest";
import RM from "../src/rhythm-model.js";
import extractGen from "../src/content/generators/extract.js";
import { families } from "./choice-checks.js";
import { staffSpecsIn } from "./staff-specs.js";

const { rng, validate, content, music: M } = globalThis.MTT;
const KIND_ORDER = extractGen.KINDS.map((k) => k.id);
const SETS = 150;
const POSITION = { first: 0, second: 1, third: 2 };

function sets(grade) {
  const id = `analysis.extract.g${grade}`;
  const topic = families(content.grades).find((f) => f.id === id).topic;
  const r = rng.create(`extract-${grade}`);
  return Array.from({ length: SETS }, () => {
    const q = topic.questions.forObjective(id, r);
    const spec = staffSpecsIn(q.prompt)[0];
    const part = (kind) => q.extract.parts.find((p) => p.kind === kind);
    return { q, spec, part };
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

function noteAt(spec, place) {
  const [, which, barNo] = /the (first|second|third|last) note of bar (\d+)/.exec(place);
  const notes = sounding(spec, bars(spec)[barNo - 1]);
  return spec.notes[which === "last" ? notes[notes.length - 1] : notes[POSITION[which]]];
}

describe.each([1, 2, 3, 4, 5])("Grade %i extract sets", (grade) => {
  const all = sets(grade);

  it("are valid sets of five different parts in a fixed order", () => {
    all.forEach(({ q }) => {
      expect(validate.validateQuestion(q).errors).toEqual([]);
      const kinds = q.extract.parts.map((p) => p.kind);
      expect(kinds).toHaveLength(5);
      expect([...kinds].sort((a, b) => KIND_ORDER.indexOf(a) - KIND_ORDER.indexOf(b))).toEqual(kinds);
      expect(new Set(kinds).size).toBe(5);
      if (kinds.includes("degree")) expect(kinds).toContain("key");
      q.extract.parts.forEach((p) => expect(p.explanation, p.kind).toBeTruthy());
    });
  });

  it("asks every kind of part the grade supports", () => {
    const seen = new Set(all.flatMap(({ q }) => q.extract.parts.map((p) => p.kind)));
    const expected = KIND_ORDER.filter((k) => grade >= 4 || !["instrument", "ornament"].includes(k));
    expect([...seen].sort()).toEqual([...expected].sort());
  });

  it("asks about the instrument whenever the extract is for one", () => {
    all.forEach(({ q, part }) => {
      const forInstrument = /This passage is for the <b>/.test(q.prompt);
      expect(forInstrument).toBe(grade >= 4);
      expect(!!part("instrument")).toBe(grade >= 4);
    });
  });

  it("fills every bar and ends on the key note, from the leading note", () => {
    all.forEach(({ q, spec }) => {
      const { bar } = RM.metre(spec.timeSignature);
      bars(spec).forEach((b) => {
        expect(b.reduce((sum, i) => sum + RM.valueTicks(spec.notes[i].duration, spec.notes[i].dots), 0)).toBe(bar);
      });
      const scale = M.scale(q.meta.key, q.meta.mode === "minor" ? "harmonicMinor" : "major");
      const [last, before] = [spec.notes[spec.notes.length - 1], spec.notes[spec.notes.length - 2]];
      expect(M.spelledName(last)).toBe(M.spelledName(scale[0]));
      expect(M.spelledName(before)).toBe(M.spelledName(scale[6]));
      expect(M.diatonic(last) - M.diatonic(before)).toBe(1);
    });
  });

  it("names the key the extract is in", () => {
    all.forEach(({ q, part }) => {
      const p = part("key");
      if (p) expect(p.answer).toBe(`${M.spelledName(M.parseSpelled(q.meta.key))} ${q.meta.mode}`);
    });
  });

  it("ties notes of one pitch and slurs different ones, and says which", () => {
    all.forEach(({ spec, part }) => {
      spec.notes.forEach((n, i) => { if (n.tieToNext) expect(midi(spec.notes[i + 1])).toBe(midi(n)); });
      (spec.slurs || []).forEach(([a, b]) => expect(midi(spec.notes[a])).not.toBe(midi(spec.notes[b])));
      const p = part("curve");
      if (p) expect(p.answer).toBe(spec.notes.some((n) => n.tieToNext) ? "a tie" : "a slur");
    });
  });

  it("marks the two notes of an interval part, and no others", () => {
    all.forEach(({ q, spec, part }) => {
      const marked = spec.notes.map((n, i) => (n.mark ? i : -1)).filter((i) => i >= 0);
      const p = part("interval");
      if (!p) {
        expect(marked).toEqual([]);
        return;
      }
      expect(marked).toHaveLength(2);
      expect(marked[1] - marked[0]).toBe(1);
      const [a, b] = marked.map((i) => spec.notes[i]);
      const [low, high] = midi(a) <= midi(b) ? [a, b] : [b, a];
      const iv = M.interval(low, high);
      expect(p.answer).toBe(grade < 3 ? M.ordinal(iv.number) : iv.name);
      if (grade <= 3) expect(M.spelledName(low)).toBe(M.spelledName(M.parseSpelled(q.meta.key)));
    });
  });

  it("names the note it points at, with the key signature applied", () => {
    all.forEach(({ spec, part }) => {
      const p = part("name");
      if (p) expect(p.answer).toBe(M.spelledName(noteAt(spec, p.prompt)));
    });
  });

  it("finds the bar with the highest note", () => {
    all.forEach(({ spec, part }) => {
      const p = part("highest");
      if (!p) return;
      const top = Math.max(...spec.notes.filter((n) => !n.rest).map(midi));
      const bar = bars(spec)[Number(p.answer.split(" ")[1]) - 1];
      expect(sounding(spec, bar).some((i) => midi(spec.notes[i]) === top)).toBe(true);
    });
  });

  it("describes a compound metre by its dotted beat", () => {
    all.forEach(({ spec, part }) => {
      const p = part("time");
      if (p) expect(/dotted/.test(p.answer)).toBe(RM.metre(spec.timeSignature).compound);
    });
  });
});
