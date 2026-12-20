/**
 * Every fact a question can ask about an excerpt is checked here against the
 * excerpt's own notes, so a wrong label from the build script (or a corpus
 * error) fails the suite instead of reaching a learner.
 */
import { describe, it, expect, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import excerpts from "../src/content/aural/excerpts.js";
import stimulus from "../src/content/aural/stimulus.js";
import rng from "../src/core/rng.js";
import plainData from "../src/content/aural/excerpts-data.js";
import analysedData from "../src/content/aural/excerpts-analysed.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const TPQ = excerpts.TPQ;
const PLAIN = plainData.EXCERPTS;
const ANALYSED = analysedData.EXCERPTS;
const ALL = PLAIN.concat(ANALYSED);
const withFact = (use) => ALL.filter((ex) => ex.facts[use] != null);

// [beats in a bar, quarter notes in a beat]
const METRES = { "2/4": [2, 1], "3/4": [3, 1], "4/4": [4, 1], "6/8": [2, 1.5] };
const barTicks = (ex) => ex.beatsPerBar * ex.beatUnit * TPQ;

const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function pcOf(name) {
  let pc = PC[name[0].toUpperCase()];
  for (const ch of name.slice(1)) pc += ch === "#" ? 1 : (ch === "b" || ch === "-") ? -1 : 0;
  return ((pc % 12) + 12) % 12;
}
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const HARMONIC_MINOR = [0, 2, 3, 5, 7, 8, 11];
const scale = (key, mode) => new Set((mode === "major" ? MAJOR : HARMONIC_MINOR).map((s) => (pcOf(key) + s) % 12));
const tonicTriad = (key, mode) => [0, mode === "major" ? 4 : 3, 7].map((s) => (pcOf(key) + s) % 12);

// [{ at, length, midi, voice }] in ticks, decoded independently of excerpts.js.
const DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_";
function notes(ex) {
  const nums = ex.n.match(/../g).map((d) => DIGITS.indexOf(d[0]) * 64 + DIGITS.indexOf(d[1]));
  const out = [];
  let at = 0;
  for (let i = 0; i < nums.length; i += 3) {
    at += nums[i];
    out.push({ at, length: nums[i + 1], midi: nums[i + 2] % 128, voice: Math.floor(nums[i + 2] / 128) });
  }
  return out;
}
const sounding = (ns, from, to) => ns.filter((n) => n.at < to && n.at + n.length > from);
const overlap = (n, from, to) => Math.min(n.at + n.length, to) - Math.max(n.at, from);

// Share of the sounding time within a chord span spent on the chord's pitch
// classes, and the lowest note sounding as the chord begins.
function chordFit(ns, span) {
  const inSpan = sounding(ns, span.at, span.at + span.length);
  const total = inSpan.reduce((s, n) => s + overlap(n, span.at, span.at + span.length), 0);
  const fit = inSpan.filter((n) => span.pcs.includes(n.midi % 12)).reduce((s, n) => s + overlap(n, span.at, span.at + span.length), 0);
  const atStart = sounding(ns, span.at, span.at + 1);
  const lowest = atStart.length ? Math.min(...atStart.map((n) => n.midi)) : null;
  return { fit: total ? fit / total : 0, lowest };
}

// The dynamics as heard (rules.written_once): a mark repeated within a beat
// counts once, a level mark restating the level in force not at all, an
// opening accent leaves the level before it in force, and crescendos (or
// diminuendos) starting within a beat of each other are one change.
const LOUDNESS = ["ppp", "pp", "p", "mp", "mf", "f", "ff", "fff"];
const ACCENTS = new Set(["sf", "sfz", "sffz", "fz", "rf", "rfz"]);
function heardDynamics(ex) {
  const beat = ex.beatUnit * TPQ;
  const kept = [];
  for (const [a, v] of ex.marks.dynamics) if (!kept.some(([b, w]) => w === v && a - b <= beat)) kept.push([a, v]);
  const opening = [...new Set(kept.filter(([a, v]) => a <= 0 && !ACCENTS.has(v)).map(([, v]) => v))];
  const level = opening.length === 0 ? ex.marks.before : opening.length === 1 ? opening[0] : null;
  const later = [];
  let current = level;
  for (const [a, v] of kept) {
    if (a > 0 && v !== current) {
      later.push([a, v]);
      if (!ACCENTS.has(v)) current = v;
    }
  }
  const changes = ex.marks.hairpins.map(([a, b, kind]) => [a, b, kind])
    .concat(ex.marks.texts.filter((t) => /\b(cresc|decresc|dim)/i.test(t[1])).map(([a, t]) => [a, null, /\bcresc/i.test(t) ? "cresc" : "dim"]))
    .sort((x, y) => x[0] - y[0]);
  const merged = [];
  for (const [a, b, kind] of changes) {
    const same = merged.find((m) => m[2] === kind && a - m[0] <= beat);
    if (same) same[1] = same[1] == null || b == null ? null : Math.max(same[1], b);
    else merged.push([a, b, kind]);
  }
  return { level, later, changes: merged.map((m) => m[2]) };
}

const monophonic = (ns) => {
  const s = [...ns].sort((a, b) => a.at - b.at);
  return s.every((n, i) => i === 0 || s[i - 1].at + s[i - 1].length <= n.at);
};

describe("excerpt data", () => {
  it("loads, with a version naming both files", () => {
    expect(excerpts.settled()).toBe(true);
    expect(excerpts.version()).toBe(`${plainData.VERSION}+${analysedData.VERSION}`);
    for (const v of [plainData.VERSION, analysedData.VERSION]) expect(v).toMatch(/^[0-9a-f]{12}$/);
  });

  it("encodes notes as six base-64 digits each, in range", () => {
    for (const ex of ALL) {
      expect(ex.n, ex.id).toMatch(/^(?:[0-9A-Za-z_-]{6})+$/);
      for (const n of notes(ex)) {
        expect(n.length, ex.id).toBeGreaterThan(0);
        expect(n.midi >= 21 && n.midi <= 108, ex.id).toBe(true);
        expect([0, 1, 2], ex.id).toContain(n.voice);
      }
      expect(notes(ex).filter((n) => n.voice === 0).length, ex.id).toBeGreaterThanOrEqual(4);
    }
  });

  it("decodes to the same notes in excerpts.js", () => {
    for (const ex of ALL.slice(0, 50)) {
      const mine = notes(ex);
      const theirs = excerpts.events(ex);
      expect(theirs.length).toBe(mine.length);
      theirs.forEach((e, i) => {
        expect(e.at * TPQ).toBe(mine[i].at);
        expect(e.beats * TPQ).toBe(mine[i].length);
        expect(e.notes).toEqual([mine[i].midi]);
        expect(e.voice).toBe(["melody", "inner", "bass"][mine[i].voice]);
      });
    }
  });

  it("has unique ids and full provenance", () => {
    expect(new Set(ALL.map((ex) => ex.id)).size).toBe(ALL.length);
    for (const ex of ALL) {
      expect(ex.composer && ex.work && ex.lifespan, ex.id).toBeTruthy();
      const p = ex.provenance;
      expect(p.corpus && p.file && p.publicDomain, ex.id).toBeTruthy();
      expect(p.licence, ex.id).toBe("CC0-1.0");
    }
    for (const ex of ANALYSED) expect(ex.provenance.analysis, ex.id).toMatch(/CC BY-SA 4\.0/);
  });

  it("uses only composers who died in 1955 or earlier", () => {
    for (const ex of ALL) expect(Number(ex.lifespan.split("-")[1]), ex.id).toBeLessThanOrEqual(1955);
  });

  it("keeps facts from the analyses out of the CC0 file", () => {
    for (const ex of PLAIN) for (const use of ["cadence", "modulation"]) expect(ex.facts[use], ex.id).toBeUndefined();
    for (const ex of withFact("tonality")) expect(ex.facts.key, ex.id).toBeTruthy();
  });

  // The files load in the background once the app is up and the service
  // worker keeps them offline, so neither delays the first page. Raw size
  // bounds parse time and memory on a tablet (a few tens of milliseconds at
  // this size); gzipped size bounds the one-off download.
  it("stays within its size budget", () => {
    const files = ["excerpts-data.js", "excerpts-analysed.js"].map((f) => fs.readFileSync(path.join(root, "src/content/aural", f)));
    const raw = files.reduce((s, b) => s + b.length, 0);
    const gz = files.reduce((s, b) => s + zlib.gzipSync(b).length, 0);
    expect(raw).toBeLessThan(2 * 1024 * 1024);
    expect(gz).toBeLessThan(320 * 1024);
  });

  it("offers enough excerpts for each use to avoid quick repeats", () => {
    const MINIMUM = {
      metre: 40, dynamics: 20, articulation: 15, tempoChange: 8, character: 15, texture: 20, clap: 20, period: 30,
      cadence: 30, tonality: 60, modulation: 8, structure: 30,
    };
    for (const [use, min] of Object.entries(MINIMUM)) expect(withFact(use).length, use).toBeGreaterThanOrEqual(min);
  });
});

describe("excerpt facts match the notes", () => {
  it("metre: the signature matches the stored beats and every note sits inside the bars", () => {
    for (const ex of withFact("metre")) {
      expect(METRES[ex.facts.metre], ex.id).toEqual([ex.beatsPerBar, ex.beatUnit]);
      expect(ex.metre).toBe(ex.facts.metre);
      const span = (ex.last - ex.first + 1) * barTicks(ex);
      const ns = notes(ex);
      expect(Math.min(...ns.map((n) => n.at)), ex.id).toBe(0);
      expect(Math.max(...ns.map((n) => n.at + n.length)), ex.id).toBeLessThanOrEqual(span);
    }
  });

  it("metre: strong beats carry more note onsets than weak ones", () => {
    let strong = 0;
    let weak = 0;
    for (const ex of withFact("metre")) {
      const bar = barTicks(ex);
      for (const n of notes(ex)) {
        if (n.at % bar === 0) strong += 1;
        else if (n.at % (ex.beatUnit * TPQ) === 0) weak += 1 / (ex.beatsPerBar - 1);
      }
    }
    expect(strong).toBeGreaterThan(weak);
  });

  it("cadence: the analysed chords sound in the notes, with the analysed bass", () => {
    for (const ex of withFact("cadence")) {
      const c = ex.facts.cadence;
      const ns = notes(ex);
      expect(c.chords.length).toBe(2);
      for (const span of c.chords) {
        const { fit, lowest } = chordFit(ns, span);
        expect(fit, `${ex.id} ${span.pcs}`).toBeGreaterThanOrEqual(0.6);
        expect(lowest % 12, `${ex.id} bass`).toBe(span.bass);
      }
      const last = c.chords[1];
      expect(Math.max(...ns.map((n) => n.at + n.length)), ex.id).toBeLessThanOrEqual(last.at + last.length);
    }
  });

  it("cadence: the chord before it sounds as analysed and leads straight into the cadence", () => {
    const approached = withFact("cadence").filter((ex) => ex.facts.cadence.approach);
    expect(approached.length).toBeGreaterThan(0);
    for (const ex of approached) {
      const { approach, chords } = ex.facts.cadence;
      expect(approach.roman, ex.id).toBeTruthy();
      expect(approach.at, ex.id).toBeGreaterThanOrEqual(0);
      expect(approach.at + approach.length, ex.id).toBe(chords[0].at);
      const { fit, lowest } = chordFit(notes(ex), approach);
      expect(fit, `${ex.id} ${approach.pcs}`).toBeGreaterThanOrEqual(0.6);
      expect(lowest % 12, `${ex.id} bass`).toBe(approach.bass);
    }
  });

  it("cadence: the chords are the ones the cadence type names", () => {
    const DEGREES = { perfect: [7, 0], plagal: [5, 0], interrupted: [7, null] };
    for (const ex of withFact("cadence")) {
      const c = ex.facts.cadence;
      const tonic = pcOf(c.key);
      const [a, b] = c.chords;
      if (c.type === "imperfect") {
        expect(b.bass, ex.id).toBe((tonic + 7) % 12);
        expect(b.pcs, ex.id).toContain((tonic + 11) % 12);
      } else {
        expect(a.bass, ex.id).toBe((tonic + DEGREES[c.type][0]) % 12);
        if (c.type === "interrupted") expect(b.bass, ex.id).toBe((tonic + (c.mode === "major" ? 9 : 8)) % 12);
        else expect([...b.pcs].sort(), ex.id).toEqual(expect.arrayContaining(tonicTriad(c.key, c.mode)));
      }
      if (a.bass === (tonic + 7) % 12) expect(a.pcs, `${ex.id} V has a leading note`).toContain((tonic + 11) % 12);
    }
  });

  it("tonality: the final tonic chord has the third of the named mode", () => {
    for (const ex of withFact("tonality")) {
      const c = ex.facts.key;
      expect(ex.facts.tonality).toBe(c.mode);
      const third = (pcOf(c.key) + (c.mode === "major" ? 4 : 3)) % 12;
      const wrong = (pcOf(c.key) + (c.mode === "major" ? 3 : 4)) % 12;
      const ns = sounding(notes(ex), c.chords[1].at, c.chords[1].at + c.chords[1].length).map((n) => n.midi % 12);
      expect(ns, ex.id).toContain(third);
      expect(ns, ex.id).not.toContain(wrong);
    }
  });

  it("tonality from the notes: they close on a perfect cadence in the key and keep to its scale", () => {
    for (const ex of PLAIN.filter((e) => e.facts.key)) {
      const { key, mode, chords } = ex.facts.key;
      const tonic = pcOf(key);
      const ns = notes(ex);
      const [v, i] = chords;
      expect(v.bass, ex.id).toBe((tonic + 7) % 12);
      expect(v.pcs, `${ex.id} V has a leading note`).toContain((tonic + 11) % 12);
      expect(i.bass, ex.id).toBe(tonic);
      expect([...i.pcs].sort(), ex.id).toEqual([...tonicTriad(key, mode)].sort());
      expect(v.at + v.length, ex.id).toBe(i.at);
      expect(i.at % barTicks(ex), `${ex.id} the tonic arrives on a downbeat`).toBe(0);
      for (const span of chords) {
        const { fit, lowest } = chordFit(ns, span);
        expect(fit, `${ex.id} ${span.pcs}`).toBeGreaterThanOrEqual(0.75);
        expect(lowest % 12, `${ex.id} bass`).toBe(span.bass);
      }
      const end = Math.max(...ns.map((n) => n.at + n.length));
      const inKey = new Set([...scale(key, mode), ...(mode === "minor" ? [(tonic + 9) % 12, (tonic + 10) % 12] : [])]);
      const { fit } = chordFit(ns, { at: 0, length: end, pcs: [...inKey] });
      expect(fit, `${ex.id} keeps to ${key} ${mode}`).toBeGreaterThanOrEqual(0.9);
      const tonicising = mode === "major" ? [6, 8] : [6];
      expect(ns.filter((n) => tonicising.includes((n.midi - tonic + 120) % 12)), `${ex.id} points to no other key`).toEqual([]);
    }
  });

  it("structure: each A states the same tune, and each B is unlike every A at any transposition", () => {
    const line = (ns, from, to) => {
      const top = new Map();
      for (const n of ns) if (n.voice === 0 && n.at >= from && n.at < to && n.midi > (top.get(n.at) ?? -1)) top.set(n.at, n.midi);
      return [...top].map(([at, midi]) => [at - from, midi]);
    };
    const likeness = (a, b, shift) => {
      const keys = new Set(a.map(([at, m]) => `${at}:${m}`));
      return b.filter(([at, m]) => keys.has(`${at}:${m + shift}`)).length / Math.max(a.length, b.length);
    };
    const FORMS = { AB: "AB", ABA: "ABA", AABA: "AABA" };
    for (const ex of withFact("structure")) {
      const { form, bars } = ex.facts.structure;
      expect(FORMS[form], ex.id).toBe(form);
      expect(excerpts.bars(ex), ex.id).toBe(bars * form.length);
      const ns = notes(ex);
      const length = bars * barTicks(ex);
      const lines = [...form].map((_, k) => line(ns, k * length, (k + 1) * length));
      const as = lines.filter((_, k) => form[k] === "A");
      const bs = lines.filter((_, k) => form[k] === "B");
      for (const a of as.slice(1)) expect(likeness(as[0], a, 0), `${ex.id} A returns`).toBeGreaterThanOrEqual(0.75);
      for (const b of bs) for (const a of as) {
        const most = Math.max(...Array.from({ length: 25 }, (_, k) => likeness(a, b, k - 12)));
        expect(most, `${ex.id} B contrasts`).toBeLessThanOrEqual(0.3);
      }
      if (form === "AB") expect(ex.facts.key, `${ex.id} an AB closes with a perfect cadence`).toBeTruthy();
    }
  });

  it("modulation: the keys relate as named, the music signals the new key, and it cadences there", () => {
    const RELATION = {
      "major>major:7": "dominant", "major>major:5": "subdominant", "major>minor:9": "relative minor",
      "minor>major:3": "relative major", "minor>major:7": "dominant", "minor>minor:7": "dominant", "minor>minor:5": "subdominant",
    };
    for (const ex of withFact("modulation")) {
      const m = ex.facts.modulation;
      const d = (pcOf(m.to.key) - pcOf(m.from.key) + 12) % 12;
      expect(RELATION[`${m.from.mode}>${m.to.mode}:${d}`], ex.id).toBe(m.relation);
      const ns = notes(ex);
      const before = scale(m.from.key, m.from.mode);
      const after = scale(m.to.key, m.to.mode);
      const signal = ns.filter((n) => n.at >= m.changeAt).some((n) => after.has(n.midi % 12) && !before.has(n.midi % 12));
      expect(signal, `${ex.id} has a note of the new key that the old key lacks`).toBe(true);
      const [v, i] = m.cadence;
      expect(v.bass, ex.id).toBe((pcOf(m.to.key) + 7) % 12);
      expect(i.pcs, ex.id).toEqual(expect.arrayContaining(tonicTriad(m.to.key, m.to.mode)));
      for (const span of m.cadence) expect(chordFit(ns, span).fit, ex.id).toBeGreaterThanOrEqual(0.6);
    }
  });

  it("dynamics: the level and any change are what the marks say", () => {
    const LEVEL = { ppp: "p", pp: "p", p: "p", f: "f", ff: "f", fff: "f" };
    for (const ex of withFact("dynamics")) {
      const d = ex.facts.dynamics;
      const { level, later, changes } = heardDynamics(ex);
      expect(LEVEL[level], ex.id).toBe(d.level);
      if (d.change === "sudden") {
        expect(changes, ex.id).toEqual([]);
        expect(later.length, ex.id).toBe(1);
        expect(LEVEL[later[0][1]], ex.id).toBe(d.to);
        expect(d.to, ex.id).not.toBe(d.level);
        expect(d.from >= 0.25 && d.from <= 0.75, ex.id).toBe(true);
      } else if (d.change) {
        expect(changes, ex.id).toEqual([d.change]);
        expect(d.from).toBeGreaterThanOrEqual(0);
        expect(d.from).toBeLessThanOrEqual(0.6);
        const steps = [level, ...later.map(([, v]) => v)].map((v) => LOUDNESS.indexOf(v));
        for (let i = 1; i < steps.length; i += 1) {
          expect(steps[i], `${ex.id} a level mark goes the way of the ${d.change}`).toBeGreaterThanOrEqual(0);
          expect((steps[i] - steps[i - 1]) * (d.change === "cresc" ? 1 : -1), `${ex.id} ${later[i - 1]}`).toBeGreaterThan(0);
        }
      } else {
        expect(changes, ex.id).toEqual([]);
        expect(later, ex.id).toEqual([]);
      }
    }
  });

  it("articulation: the melody's slurs and staccatos make it legato or staccato, over a melody long enough to hear it", () => {
    for (const ex of withFact("articulation")) {
      const melody = notes(ex).filter((n) => n.voice === 0);
      expect(melody.length, ex.id).toBeGreaterThanOrEqual(6);
      // One mark per melody onset: "~" slurred, "." staccato, "+" both, "-" neither.
      const marks = ex.marks.articulation;
      expect(marks, ex.id).toMatch(/^[~.+-]+$/);
      expect(marks.length, ex.id).toBe(new Set(melody.map((n) => n.at)).size);
      const share = (chars) => [...marks].filter((c) => chars.includes(c)).length / marks.length;
      const slur = share("~+");
      const stacc = share(".+");
      const heard = stacc >= 0.7 && slur <= 0.1 ? "staccato" : slur >= 0.85 && stacc === 0 ? "legato" : null;
      expect(heard, ex.id).toBe(ex.facts.articulation);
    }
  });

  it("tempo change: a rit. or accel. is marked in the middle of the excerpt, and nothing after it sets a tempo", () => {
    const WORD = { rit: /\b(rit|ritard|ritardando|riten|ritenuto|rall|rallentando|allarg|allargando)\b/i, accel: /\b(accel|accelerando|stringendo|string)\b/i };
    const PLAYING = /^(?:(?:cresc|decresc|dim|arco|pizz|espr|dolce|marc(?!ia)|legato|stacc|ten|sord|div|unis)\w*|p+|f+|mf|mp|sfz?|fz|poco|molto|sempre|più|piu|un|ben|assai|subito|ma|a|e|ed|und|et|con|senza|sul|il)\.?$/i;
    for (const ex of withFact("tempoChange")) {
      const t = ex.facts.tempoChange;
      const first = ex.marks.texts.find((m) => WORD[t.change].test(m[1]));
      expect(first, ex.id).toBeTruthy();
      expect(first[1], ex.id).toBe(t.marking);
      expect(t.from >= 0.25 && t.from <= 0.75, ex.id).toBe(true);
      const other = t.change === "rit" ? "accel" : "rit";
      for (const [at, text] of ex.marks.texts.filter((m) => m[0] >= first[0])) {
        expect(WORD[other].test(text), `${ex.id} ${text}`).toBe(false);
        if (!WORD[t.change].test(text)) expect(text.split(/[\s,;:()]+/).filter(Boolean).every((w) => PLAYING.test(w)), `${ex.id} ${at} ${text}`).toBe(true);
      }
    }
  });

  it("character: the keyword is in the composer's own heading", () => {
    for (const ex of withFact("character")) {
      const c = ex.facts.character;
      expect(c.marking.toLowerCase(), ex.id).toContain(c.keyword.toLowerCase());
      expect(c.meaning, ex.id).toBeTruthy();
    }
  });

  it("texture: the voices behave as the texture says", () => {
    for (const ex of withFact("texture")) {
      const ns = notes(ex);
      const voices = [...new Set(ns.map((n) => n.voice))];
      if (ex.facts.texture === "single") {
        expect(voices.length, ex.id).toBe(1);
        expect(monophonic(ns), ex.id).toBe(true);
      } else if (ex.facts.texture === "twoLines") {
        expect(voices.length, ex.id).toBe(2);
        for (const v of voices) expect(monophonic(ns.filter((n) => n.voice === v)), ex.id).toBe(true);
        const [a, b] = voices.map((v) => new Set(ns.filter((n) => n.voice === v).map((n) => n.at)));
        const union = new Set([...a, ...b]);
        const shared = [...a].filter((x) => b.has(x)).length;
        expect((union.size - shared) / union.size, `${ex.id} lines move independently`).toBeGreaterThanOrEqual(0.3);
      } else {
        expect(ex.facts.texture, ex.id).toBe("accompanied");
        expect(monophonic(ns.filter((n) => n.voice === 0)), ex.id).toBe(true);
        const onsets = {};
        for (const n of ns.filter((x) => x.voice !== 0)) onsets[n.at] = (onsets[n.at] || 0) + 1;
        const counts = Object.values(onsets);
        expect(counts.filter((c) => c >= 2).length / counts.length, ex.id).toBeGreaterThanOrEqual(0.6);
      }
    }
  });

  it("clap: the rhythm is the melody's first two bars, filling each bar", () => {
    for (const ex of withFact("clap")) {
      const c = ex.facts.clap;
      expect(c.metre, ex.id).toBe(ex.metre);
      const bar = barTicks(ex);
      const top = new Map();
      for (const n of notes(ex).filter((x) => x.voice === 0 && x.at < 2 * bar)) {
        if (!top.has(n.at) || n.midi > top.get(n.at).midi) top.set(n.at, n);
      }
      const melody = [...top.values()].sort((a, b) => a.at - b.at);
      expect(melody.map((n) => n.length / TPQ), ex.id).toEqual(c.bars.flat());
      expect(melody.map((n) => n.midi), ex.id).toEqual(c.notes);
      for (const durations of c.bars) expect(durations.reduce((s, d) => s + d * TPQ, 0), ex.id).toBe(bar);
    }
  });

  it("period: the composer's dates fit the period named", () => {
    const FITS = {
      Baroque: (b, d) => d <= 1770,
      Classical: (b, d) => b >= 1720 && b <= 1790,
      Romantic: (b, d) => b >= 1770 && b <= 1870,
      "Twentieth century": (b, d) => d >= 1910,
    };
    for (const ex of withFact("period")) {
      const [b, d] = ex.lifespan.split("-").map(Number);
      expect(FITS[ex.facts.period.name](b, d), `${ex.id} ${ex.facts.period.name}`).toBe(true);
      expect(ex.facts.period.evidence).toBeTruthy();
    }
  });
});

describe("excerpt loading and choice", () => {
  it("refuses to answer before the data has loaded, so a session cannot be built without it", async () => {
    vi.resetModules();
    const fresh = (await import("../src/content/aural/excerpts.js")).default;
    expect(fresh.settled()).toBe(false);
    expect(() => fresh.matching("metre")).toThrow(/load/);
    await fresh.load();
    expect(fresh.matching("metre").length).toBe(withFact("metre").length);
  });

  it("chooses each well-covered answer about equally often", () => {
    const pool = excerpts.matching("cadence");
    const r = rng.create(7);
    const seen = {};
    for (let i = 0; i < 2000; i += 1) {
      const t = stimulus.pickByAnswer(r, pool, (ex) => ex.facts.cadence.type).facts.cadence.type;
      seen[t] = (seen[t] || 0) + 1;
    }
    const counts = Object.values(seen);
    expect(counts.length).toBeGreaterThanOrEqual(3);
    expect(Math.max(...counts) / Math.min(...counts)).toBeLessThan(1.3);
  });
});
