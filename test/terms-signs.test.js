import { describe, it, expect } from "vitest";
import { staffSpecsIn as staves } from "./staff-specs.js";
import { answerable, families } from "./choice-checks.js";
import termsData from "../src/content/data/terms.js";
import signsData from "../src/content/data/signs.js";
import terminology from "../src/content/generators/terminology.js";

const { content, rng } = globalThis.MTT;
const { terms: TERMS, signs: SIGNS, synonyms } = content.helpers;
const { TERM_GRADES, UNLISTED } = termsData;
const { SIGN_GRADES } = signsData;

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

});

// Each grade's Terms list from the specification, plus the words that name
// its Signs (the pause, tenuto, staccatissimo) and the words of its
// instrumental directions.
const SPEC_TERMS = {
  1: ["A tempo", "Accelerando (accel.)", "Adagio", "Allegretto", "Allegro", "Andante", "Cantabile",
    "Crescendo (cresc.)", "Da capo (D.C.)", "Diminuendo (dim.)", "Dolce", "f (forte)", "Fermata (pause)",
    "ff (fortissimo)", "Fine", "Legato", "mf (mezzo-forte)", "Moderato", "mp (mezzo-piano)", "p (piano)",
    "pp (pianissimo)", "Rallentando (rall.)", "Ritardando (rit.)", "Staccato"],
  2: ["Alla marcia", "Allargando", "Con", "Con moto", "Dal segno (D.S.)", "E (ed)", "Espressivo (espress.)",
    "fp (fortepiano)", "Grave", "Grazioso", "Largo", "Lento", "Ma non troppo", "Meno", "Meno mosso", "Molto", "Più",
    "Più mosso", "Poco", "Presto", "Ritenuto (riten.)", "Senza", "Staccatissimo", "Tenuto (ten.)", "Vivace"],
  3: ["Agitato", "Andantino", "Animato", "Ben", "Con forza", "Energico", "Giocoso", "Leggiero", "Maestoso", "Marcato",
    "Pesante", "Prestissimo", "Prima (primo)", "Risoluto", "Scherzando", "Semplice", "Sempre", "sfz (sforzando)",
    "Simile (sim.)", "Sostenuto", "Subito", "Tranquillo", "Triste (tristamente)"],
  4: ["Affettuoso", "Alla breve", "Amabile", "Animé", "Appassionato", "Arco", "Assai", "Come prima",
    "Comodo (tempo comodo)", "Con brio", "Deciso", "Douce", "Larghetto", "Lent", "Mesto", "Misterioso", "Modéré",
    "Pizzicato (pizz.)", "Retenu", "Ritmico", "Rubato", "Stringendo", "Vite", "Con sordino (con sord.)",
    "Senza sordino (senza sord.)", "Avec sourdines", "Sans sourdines", "Sul G"],
  5: ["A niente", "Ad libitum (ad lib.)", "Attacca", "Cantando", "Con dolore", "Con spirito", "Doloroso", "Langsam",
    "Largamente", "Lebhaft", "Mässig", "Morendo", "Perdendosi", "Quasi", "rfz (rinforzando)", "Ruhig", "Schnell",
    "Smorzando (smorz.)", "Sonoro", "Sotto voce", "Traurig", "Una corda", "Tre corde", "Con pedale", "Senza pedale",
    "Mano sinistra (m.s.)", "Mano destra (m.d.)"],
};
// The Signs lists, and the signs among the instrumental directions: the bow
// marks at Grade 4, the pedal marking and arpeggiation at Grade 5.
const SPEC_SIGNS = {
  1: ["accent", "common", "cresc", "dim", "fermata", "metronome", "repeat", "slur", "staccato", "tie"],
  2: ["allabreve", "marcato", "multirest", "ottava", "semistaccato", "staccatissimo", "tenuto", "voltas"],
  3: [],
  4: ["downBow", "upBow"],
  5: ["arpeggio", "pedal"],
};
const GRADES = [1, 2, 3, 4, 5];
const sorted = (list) => [...list].sort((a, b) => a.localeCompare(b));

describe("grade lists follow the specification", () => {
  it.each(GRADES)("Grade %i terms are exactly the specification's", (grade) => {
    expect(sorted(TERMS.filter((t) => t.lvl === grade).map((t) => t.term))).toEqual(sorted(SPEC_TERMS[grade]));
  });

  it.each(GRADES)("Grade %i signs are exactly the specification's", (grade) => {
    expect(sorted(SIGNS.filter((s) => s.lvl === grade).map((s) => s.id))).toEqual(sorted(SPEC_SIGNS[grade]));
  });

  it("places every term in one specification grade or marks it unlisted", () => {
    const placed = Object.values(TERM_GRADES).flat().concat(UNLISTED);
    expect(sorted(placed)).toEqual(sorted(TERMS.map((t) => t.term)));
    expect(new Set(placed).size).toBe(placed.length);
  });

  it("places every sign in one specification grade", () => {
    const placed = Object.values(SIGN_GRADES).flat();
    expect(sorted(placed)).toEqual(sorted(SIGNS.map((s) => s.id)));
  });

  it("keeps terms from no list or a later grade's list out of Grades 1-5", () => {
    TERMS.filter((t) => !Object.values(SPEC_TERMS).flat().includes(t.term))
      .forEach((t) => expect(t.lvl, t.term).toBeGreaterThan(5));
  });
});

// What a learner reads or picks from, mapped back to the terms and signs it
// could stand for: a choice may name one or give its meaning, and a staff may
// carry a written term or draw a sign.
const termsBy = new Map();
const signsBy = new Map();
const index = (map, key, entry) => map.set(key, (map.get(key) || []).concat(entry));
TERMS.forEach((t) => { [t.term, t.meaning, terminology.writtenForm(t)].forEach((k) => index(termsBy, k, t)); });
SIGNS.forEach((s) => { [s.name, s.meaning].forEach((k) => index(signsBy, k, s)); });
const signById = (id) => SIGNS.find((s) => s.id === id);

const TIME_SIGNS = { C: "common", "C|": "allabreve" };
const heads = (spec) => (spec.notes || []).map((c) => [].concat(c)[0]);

function signsDrawn(spec) {
  const ids = heads(spec).map((n) => n.articulation).filter(Boolean);
  (spec.hairpins || []).forEach((h) => ids.push(h[2]));
  if ((spec.slurs || []).some(([a, b]) => heads(spec).slice(a, b + 1).some((n) => n.articulation === "staccato"))) ids.push("semistaccato");
  if (heads(spec).some((n) => n.arpeggio)) ids.push("arpeggio");
  if (TIME_SIGNS[spec.timeSignature]) ids.push(TIME_SIGNS[spec.timeSignature]);
  if (spec.tempo) ids.push("metronome");
  if (spec.multiRest) ids.push("multirest");
  if (spec.pedal) ids.push("pedal");
  if (spec.ottava) ids.push("ottava");
  if (spec.voltas) ids.push("voltas");
  if (spec.startBar === "repeat-begin" || spec.endBar === "repeat-end") ids.push("repeat");
  return ids.map(signById);
}

const TERMINOLOGY_FAMILY = /^(terminology\.(terms|signs)|analysis\.extract)\.g\d$/;

describe("nothing a question asks comes from a later grade", () => {
  it.each(GRADES)("Grade %i terms, signs and extract questions", (grade) => {
    const grades = content.grades.filter((g) => g.grade === grade);
    const fams = families(grades).filter((f) => TERMINOLOGY_FAMILY.test(f.id));
    expect(fams.length).toBeGreaterThan(0);
    const r = rng.create(`grade-scope-${grade}`);
    const fits = (entries, what) => {
      if (entries) expect(entries.some((e) => e.lvl <= grade), `Grade ${grade}: ${what}`).toBe(true);
    };
    for (const f of fams) {
      for (let i = 0; i < 300; i++) {
        const q = f.topic.questions.forObjective(f.id, r);
        for (const spec of staves(q.prompt).flatMap((sp) => sp.staves || [sp])) {
          heads(spec).forEach((n) => [n.text, n.dynamic].filter(Boolean).forEach((mark) => fits(termsBy.get(mark), mark)));
          signsDrawn(spec).forEach((s) => expect(s.lvl, `Grade ${grade}: ${s.id}`).toBeLessThanOrEqual(grade));
        }
        for (const part of answerable(q)) {
          const asked = /<b>([^<]+)<\/b>/.exec(part.prompt);
          if (asked) fits(termsBy.get(asked[1]), asked[1]);
          part.choices.forEach((c) => { fits(termsBy.get(c), c); fits(signsBy.get(c), c); });
        }
      }
    }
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
  it("Grade 1 draws only Grade 1 signs; Grade 5 reaches all of them", () => {
    const names = (qs) => new Set(qs.map((q) => q.answer));
    const g1 = SIGNS.filter((s) => s.lvl === 1);
    for (const q of sample(1, "signs")) {
      expect(q.choices.every((c) => /^a (tie|slur)$/.test(c) || g1.some((s) => s.name === c || s.meaning === c)), q.prompt).toBe(true);
    }
    const reached = names(sample(5, "signs", 800));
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
    for (const q of sample(5, "signs").filter((x) => x.a11yText)) {
      const s = SIGNS.find((x) => x.name === q.answer || x.meaning === q.answer);
      if (!s) continue;
      expect(q.a11yText.toLowerCase(), s.id).not.toContain(s.name.toLowerCase());
    }
  });
});
