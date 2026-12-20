import { describe, it, expect } from "vitest";

const { content, validate, rng, music, notation, singGrade } = globalThis.MTT;

const allTopics = content.auralGrades.flatMap((ag) =>
  ag.topics.map((t) => ({ grade: ag.grade, gradeTitle: ag.title, topic: t })));

// Piano Practical Grades specification 2025-26, pp. 48-52: these tests may
// be sung or played; every other sung answer may only be sung.
const MAY_PLAY = ["aural-pitch.memory.perform.g4", "aural-pitch.memory.perform.g5",
  "aural-pitch.echo-upper.perform.g6", "aural-pitch.echo-lower.perform.g7", "aural-pitch.echo-lowest.perform.g8"];

describe("aural content - sing or play", () => {
  it("marks exactly the tests the specification lets a pianist play back", () => {
    const marked = allTopics.filter(({ topic }) => topic.mayPlay).flatMap(({ topic }) => topic.objectives.map((o) => o.id));
    expect(marked.sort()).toEqual(MAY_PLAY.slice().sort());
  });

  for (const { topic } of allTopics) {
    it(`${topic.id}: its sung questions ${topic.mayPlay ? "may" : "may not"} be played back`, () => {
      const r = rng.create("play-" + topic.id);
      for (let i = 0; i < 10; i++) {
        const q = topic.questions(r);
        if (!q.micTask) continue;
        expect(!!q.micTask.mayPlay).toBe(!!topic.mayPlay);
        expect(/or play/i.test(q.prompt)).toBe(!!topic.mayPlay);
      }
      (topic.objectives || []).forEach((o) => {
        const q = topic.questions.forObjective(o.id, r);
        if (q && q.micTask) expect(!!q.micTask.mayPlay).toBe(!!topic.mayPlay);
      });
    });
  }
});

describe("aural content - every generator passes the Question schema", () => {
  for (const { topic } of allTopics) {
    it(`${topic.id}: 80 generated questions are valid`, () => {
      const r = rng.create("aural-" + topic.id);
      for (let i = 0; i < 80; i++) {
        const q = topic.questions(r);
        const res = validate.validateQuestion(q);
        expect(res.ok, `${topic.id} #${i}: ${res.errors.join("; ")}`).toBe(true);
      }
    });
  }
});

describe("aural content - sung pitch tolerance", () => {
  function tolerances(task) {
    const sung = task?.phrases || (["sequence", "single"].includes(task?.type) ? [task] : []);
    return sung.map((t) => t.toleranceSemitones ?? singGrade.DEFAULT_TOLERANCE);
  }

  it("never credits a note nearer a neighbouring semitone, and is tighter at Grades 7-8", () => {
    let seen = 0;
    for (const { grade, topic } of allTopics) {
      const r = rng.create("tolerance-" + topic.id);
      for (let i = 0; i < 40; i++) {
        for (const tol of tolerances(topic.questions(r).micTask)) {
          seen++;
          expect(tol, topic.id).toBeLessThanOrEqual(grade >= 7 ? 0.4 : 0.5);
        }
      }
    }
    expect(seen).toBeGreaterThan(0);
  });
});

describe("Initial Grade registration", () => {
  const initial = content.auralGrades.find((ag) => ag.grade === 0);

  it("exists with the four Initial-Grade tests", () => {
    expect(initial).toBeTruthy();
    expect(initial.title).toBe("Initial Grade");
    expect(initial.topics.map((t) => t.id).sort()).toEqual([
      "g0-aural-clap", "g0-aural-feature", "g0-aural-pulse", "g0-aural-sing",
    ]);
  });

  it("pulse and clap tasks carry the right micTask shape", () => {
    const byId = (id) => initial.topics.find((t) => t.id === id);
    const pulse = byId("g0-aural-pulse").questions(rng.create("p"));
    expect(pulse.micTask.type).toBe("pulse");
    expect(pulse.micTask.beatMs).toBeGreaterThan(0);
    expect(pulse.micTask.totalBeats).toBeGreaterThan(0);
    expect(typeof pulse.micTask.playFn).toBe("function");

    const clap = byId("g0-aural-clap").questions(rng.create("c"));
    expect(clap.micTask.type).toBe("clap");
    expect(Array.isArray(clap.micTask.targetIOIs)).toBe(true);
    expect(clap.micTask.targetIOIs.length).toBeGreaterThan(0);
    expect(clap.micTask.autoPlayAndRespondMs).toBeGreaterThan(0);
    // The clap keeps its match-the-notation fallback choices.
    expect(clap.choices.length).toBeGreaterThanOrEqual(2);
    expect(clap.choices).toContain(clap.answer);
    // A top-level audio thunk lets the mic-unavailable fallback still hear it.
    expect(typeof clap.audio).toBe("function");
  });
});

describe("tap-the-pulse appears in Grade 1A", () => {
  const g1time = content.auralGrades
    .find((ag) => ag.grade === 1).topics.find((t) => t.id === "g1-aural-time");

  it("produces pulse-tap questions across a run of seeds", () => {
    let sawPulse = false;
    const r = rng.create("g1-time-mix");
    for (let i = 0; i < 60 && !sawPulse; i++) {
      if (g1time.questions(r).micTask && g1time.questions(r).micTask.type === "pulse") sawPulse = true;
    }
    // Regenerate deterministically to assert at least one pulse task is reachable.
    const r2 = rng.create("g1-time-mix-2");
    let pulses = 0;
    for (let i = 0; i < 200; i++) {
      const q = g1time.questions(r2);
      if (q.micTask && q.micTask.type === "pulse") pulses++;
    }
    expect(pulses).toBeGreaterThan(0);
  });
});

describe("Grades 1-2 metre offers exactly two time and three time", () => {
  for (const grade of [1, 2]) {
    it(`Grade ${grade}`, () => {
      const topic = content.auralGrades
        .find((ag) => ag.grade === grade).topics.find((t) => t.id === `g${grade}-aural-time`);
      for (let seed = 0; seed < 50; seed++) {
        const q = topic.questions.forObjective(`aural-rhythm.metre.identify.g${grade}`, rng.create(`g${grade}-metre-${seed}`));
        expect([...q.choices].sort()).toEqual(["2", "3"]);
        expect(q.choices).toContain(q.answer);
      }
    });
  }
});

describe("Grades 4-6 drill clap-back and the metre as separate tasks", () => {
  for (const grade of [4, 5, 6]) {
    const topic = content.auralGrades
      .find((ag) => ag.grade === grade).topics.find((t) => t.id === `g${grade}-aural-time`);

    it(`Grade ${grade} clap-back carries a clap micTask and notation fallback in one simple metre`, () => {
      for (let seed = 0; seed < 40; seed++) {
        const q = topic.questions.forObjective(`aural-rhythm.clap-metre.perform.g${grade}`, rng.create(`g${grade}-clap-${seed}`));
        expect(q.micTask.type).toBe("clap");
        expect(q.micTask.targetIOIs.length).toBeGreaterThan(0);
        expect(["2/4", "3/4", "4/4"]).toContain(q.micTask.metre);
        expect(q.choices).toContain(q.answer);
        q.choices.forEach((c) => expect(c.startsWith(`<b>${q.micTask.metre}</b>`)).toBe(true));
      }
    });

    it(`Grade ${grade} metre question always offers two, three and four time`, () => {
      const answers = new Set();
      for (let seed = 0; seed < 60; seed++) {
        const q = topic.questions.forObjective(`aural-rhythm.metre.identify.g${grade}`, rng.create(`g${grade}-metre-${seed}`));
        expect([...q.choices].sort()).toEqual(["2", "3", "4"]);
        expect(typeof q.audio).toBe("function");
        answers.add(q.answer);
      }
      expect([...answers].sort()).toEqual(["2", "3", "4"]);
    });
  }
});

describe("Grade 8 minor-start modulation", () => {
  const topic = content.auralGrades
    .find((ag) => ag.grade === 8).topics.find((t) => t.id === "g8-aural-modulation");
  const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const ALTER = { "♯": 1, "♭": -1 };
  const pitchClass = (name) => (PC[name[0]] + (ALTER[name[1]] || 0) + 12) % 12;
  const MOVES = ["Modulates to the dominant", "Modulates to the relative major", "Modulates to the subdominant"];
  const TONIC = { A: 9, E: 4, B: 11, D: 2, G: 7 };

  it("reaches every destination the specification allows, with a correctly spelled signal", () => {
    const answers = new Set();
    const starts = new Set();
    for (let seed = 0; seed < 300; seed++) {
      const q = topic.questions(rng.create(`g8-mod-${seed}`));
      const start = q.prompt.match(/<b>([A-G]) minor<\/b>/);
      if (!start) continue;
      starts.add(start[1]);
      answers.add(q.answer);
      expect([...q.choices].sort()).toEqual(MOVES);
      const tonic = TONIC[start[1]];
      const signal = q.explanation.match(/<b>([A-G][♯♭♮]?)<\/b>/);
      if (q.answer === "Modulates to the dominant") expect(pitchClass(signal[1])).toBe((tonic + 6) % 12);
      if (q.answer === "Modulates to the subdominant") expect(pitchClass(signal[1])).toBe((tonic + 4) % 12);
    }
    expect([...answers].sort()).toEqual(MOVES);
    expect(starts.size).toBeGreaterThan(3);
  });
});

describe("Grades 6-8 sight-singing matches the practical-test constraints", () => {
  for (const grade of [6, 7, 8]) {
    it(`Grade ${grade} reaches both modes and supplies treble notation and bass notation an octave lower`, () => {
      const topic = content.auralGrades
        .find((ag) => ag.grade === grade).topics.find((t) => t.id === `g${grade}-aural-sight-sing`);
      const r = rng.create(`upper-sight-content-${grade}`);
      const modes = new Set();
      let sawFlatSpelling = false;
      let sawSharpSpelling = false;

      for (let i = 0; i < 500; i++) {
        const q = topic.questions(r);
        const task = q.micTask;
        const spec = task.reading.written;
        const mode = /\bminor\b/.test(q.prompt) ? "minor" : "major";
        modes.add(mode);

        expect(spec.clefs).toEqual(["treble", "bass"]);
        expect(Math.abs(spec.keySignature.count)).toBeLessThanOrEqual(grade === 6 ? 3 : 4);
        expect(spec.notes.map(music.spelledToMidi)).toEqual(task.targets.map((target) => target.midi));

        const { treble, bass } = task.reading.byClef;
        expect(bass.targets.map((target) => target.midi)).toEqual(treble.targets.map((target) => target.midi - 12));
        for (const clef of spec.clefs) {
          const { notes, targets } = task.reading.byClef[clef];
          expect(notes.map(music.spelledToMidi)).toEqual(targets.map((target) => target.midi));
          const html = notation.staffHTML({
            clef,
            keySignature: spec.keySignature,
            notes,
          });
          expect(html).toContain(`${clef.charAt(0).toUpperCase() + clef.slice(1)} clef`);
        }

        const names = task.targets.map((target) => target.name).join(" ");
        if (spec.keySignature.type === "flat" && spec.keySignature.count < 0) {
          expect(names).not.toContain("♯");
          sawFlatSpelling ||= names.includes("♭");
        }
        if (spec.keySignature.type === "sharp" && spec.keySignature.count > 0) {
          expect(names).not.toContain("♭");
          sawSharpSpelling ||= names.includes("♯");
        }
      }

      expect(modes).toEqual(new Set(["major", "minor"]));
      expect(sawFlatSpelling).toBe(true);
      expect(sawSharpSpelling).toBe(true);
    });
  }
});
