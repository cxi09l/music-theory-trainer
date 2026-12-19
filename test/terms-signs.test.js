import { describe, it, expect } from "vitest";
import { staffSpecsIn as staves } from "./staff-specs.js";

const { content, rng } = globalThis.MTT;
const { terms: TERMS, signs: SIGNS, synonyms } = content.helpers;

const family = (grade, kind) => {
  const topic = content.grades.flatMap((g) => g.topics).find((t) => t.id === `g${grade}-terms`);
  const id = `terminology.${kind}.g${grade}`;
  return (r) => topic.questions.forObjective(id, r);
};

function sample(grade, kind, n = 400) {
  const r = rng.create(`terms-${kind}-${grade}`);
  const next = family(grade, kind);
  return Array.from({ length: n }, () => next(r));
}

const byTerm = new Map(TERMS.map((t) => [t.term, t]));
const byMeaning = (m) => TERMS.filter((t) => t.meaning === m);
const strip = (html) => html.replace(/<[^>]+>/g, "");
const forward = (q) => q.prompt.startsWith("What does") || q.prompt.startsWith("How should");
const termOf = (q) => (q.prompt.startsWith("What does")
  ? byTerm.get(strip(q.prompt).match(/^What does (.+) \(\w+\.\) mean\?$/)[1])
  : byMeaning(q.answer)[0]);

describe("terms - vocabulary", () => {
  it("gives every term its own note about the word itself", () => {
    const notes = TERMS.map((t) => t.note);
    notes.forEach((n, i) => expect(n.length, TERMS[i].term).toBeGreaterThan(20));
    expect(new Set(notes).size).toBe(notes.length);
  });

  it("brings French in at Grade 4 and German at Grade 5, each with a working vocabulary", () => {
    const fr = TERMS.filter((t) => t.lang === "Fr.");
    const ger = TERMS.filter((t) => t.lang === "Ger.");
    expect(fr.every((t) => t.lvl === 4)).toBe(true);
    expect(ger.every((t) => t.lvl === 5)).toBe(true);
    expect(fr.length).toBeGreaterThanOrEqual(20);
    expect(ger.length).toBeGreaterThanOrEqual(20);
  });
});

describe("terms - questions", () => {
  it.each([1, 2, 3, 4, 5])("Grade %i asks all four ways round", (grade) => {
    const qs = sample(grade, "terms");
    expect(qs.some((q) => q.prompt.startsWith("What does"))).toBe(true);
    expect(qs.some((q) => q.prompt.startsWith("Which term means"))).toBe(true);
    expect(qs.some((q) => q.prompt.startsWith("How should") && staves(q.prompt).length === 1)).toBe(true);
    expect(qs.some((q) => /Which of these is the <b>(slowest|fastest|quietest|loudest)/.test(q.prompt))).toBe(true);
  });

  it.each([1, 2, 3, 4, 5])("Grade %i never offers a synonym of the answer as a wrong choice", (grade) => {
    for (const q of sample(grade, "terms")) {
      if (/Which of these is/.test(q.prompt)) continue;
      const t = forward(q) ? termOf(q) : byTerm.get(q.answer);
      for (const c of q.choices.filter((x) => x !== q.answer)) {
        const others = forward(q) ? byMeaning(c) : [byTerm.get(c)];
        expect(others.length, c).toBeGreaterThan(0);
        others.forEach((o) => expect(synonyms(o, t), `${t.term} vs ${o.term}`).toBe(false));
      }
    }
  });

  it("draws distractors from the answer's own category while it has enough", () => {
    for (const q of sample(5, "terms").filter((x) => x.prompt.startsWith("What does"))) {
      const t = termOf(q);
      const peers = TERMS.filter((x) => x.cat === t.cat && !synonyms(x, t));
      if (new Set(peers.map((x) => x.meaning)).size < 3) continue;
      for (const c of q.choices) expect(byMeaning(c).some((x) => x.cat === t.cat), `${t.term}: ${c}`).toBe(true);
    }
  });

  it("stays within the grade's vocabulary", () => {
    for (const q of sample(3, "terms")) {
      const named = q.choices.map((c) => byTerm.get(c)).filter(Boolean);
      named.forEach((t) => expect(t.lvl, t.term).toBeLessThanOrEqual(3));
    }
  });

  it("orders slowest, fastest, quietest and loudest correctly", () => {
    const qs = [1, 3, 5].flatMap((g) => sample(g, "terms")).filter((q) => /Which of these is/.test(q.prompt));
    for (const q of qs) {
      const word = q.prompt.match(/<b>(\w+)<\/b>/)[1];
      const key = /slow|fast/.test(word) ? "pace" : "loud";
      const ranks = q.choices.map((c) => byTerm.get(c)[key]);
      expect(new Set(ranks).size).toBe(4);
      const want = /slowest|quietest/.test(word) ? Math.min(...ranks) : Math.max(...ranks);
      expect(byTerm.get(q.answer)[key]).toBe(want);
    }
  });

  it("writes a term in context as a player would see it", () => {
    for (const q of sample(2, "terms").filter((x) => x.prompt.startsWith("How should"))) {
      const first = staves(q.prompt)[0].notes[0];
      const mark = first.dynamic || first.text;
      expect(mark).toBeTruthy();
      expect(q.a11yText).toContain(mark);
    }
  });
});

describe("signs - questions", () => {
  it("Grade 1 draws only Grade 1 signs; Grade 3 reaches all of them", () => {
    const names = (qs) => new Set(qs.map((q) => q.answer));
    const g1 = SIGNS.filter((s) => s.lvl === 1);
    for (const q of sample(1, "signs")) {
      expect(q.choices.every((c) => /^a (tie|slur)$/.test(c) || g1.some((s) => s.name === c || s.meaning === c)), q.prompt).toBe(true);
    }
    const reached = names(sample(3, "signs", 800));
    SIGNS.forEach((s) => expect(reached.has(s.name) || reached.has(s.meaning), s.id).toBe(true));
  });

  it("tells a tie from a slur by the pitches it joins", () => {
    const qs = sample(1, "signs").filter((q) => q.answer === "a tie" || q.answer === "a slur");
    expect(new Set(qs.map((q) => q.answer)).size).toBe(2);
    for (const q of qs) {
      const [, held, next] = staves(q.prompt)[0].notes;
      const same = held.letter === next.letter && held.octave === next.octave;
      expect(q.answer).toBe(same ? "a tie" : "a slur");
      expect(staves(q.prompt)[0].label).not.toMatch(/\btie|slur/);
    }
  });

  it("never names the sign in the text alternative of a drawn sign", () => {
    for (const q of sample(3, "signs").filter((x) => x.a11yText)) {
      const s = SIGNS.find((x) => x.name === q.answer || x.meaning === q.answer);
      if (!s) continue;
      expect(q.a11yText.toLowerCase(), s.id).not.toContain(s.name.toLowerCase());
    }
  });
});
