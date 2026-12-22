import { describe, it, expect } from "vitest";
import givesAwayApi from "../src/core/gives-away.js";

const { content, notation: N, session, rng, validate } = globalThis.MTT;
const { givesAway } = givesAwayApi;
const units = session.scheduleUnits(session.quizableTopics(content));
const lessonOf = (unit) => (unit.microLessons || {})[unit.scheduledObjectiveId];

describe("micro-lessons", () => {
  it.each(units.map((u) => [u.scheduledObjectiveId, lessonOf(u)]))("teach %s, with any stave described", (_id, lesson) => {
    expect(N.plainText(lesson.point)).toBeTruthy();
    if (lesson.example) expect(lesson.example.spec.label || N.describe(lesson.example.spec)).toBeTruthy();
  });

  it("are checked against their topic's skills and for length", () => {
    const topic = units[0];
    const [id, lesson] = Object.entries(topic.microLessons)[0];
    const errorsWith = (changes) => validate.validateTopic({ ...topic, microLessons: { ...topic.microLessons, ...changes } }).errors.join();
    expect(errorsWith({})).toBe("");
    expect(errorsWith({ [id]: undefined })).toMatch(/no lesson for/);
    expect(errorsWith({ "keys.other": lesson })).toMatch(/not one of the topic's objectives/);
    expect(errorsWith({ [id]: { ...lesson, point: "word ".repeat(80) } })).toMatch(/not 80/);
    expect(errorsWith({ [id]: { ...lesson, example: { caption: "" } } })).toMatch(/needs a caption/);
  });
});

describe("a stave that gives the answer away", () => {
  const ask = (objectiveId, wanted) => {
    const unit = units.find((u) => u.scheduledObjectiveId === objectiveId);
    const r = rng.create("gives-away");
    for (let i = 0; i < 300; i++) {
      const q = unit.questions.forObjective(objectiveId, r);
      if (wanted(q)) return q;
    }
    throw new Error("no such question");
  };
  const example = (objectiveId) => lessonOf(units.find((u) => u.scheduledObjectiveId === objectiveId)).example;

  it("is the triad to be built, whatever its octave", () => {
    const id = "harmony.tonic-triad.construct.g1";
    expect(givesAway(example(id), ask(id, (q) => /C major/.test(q.prompt)))).toBe(true);
    expect(givesAway(example(id), ask(id, (q) => /D major/.test(q.prompt)))).toBe(false);
  });

  it("is the scale to be written, in either direction", () => {
    const id = "keys.scale.construct.major.g1";
    expect(givesAway(example(id), ask(id, (q) => /F major/.test(q.prompt) && /descending/.test(q.prompt)))).toBe(true);
    expect(givesAway(example(id), ask(id, (q) => /G major/.test(q.prompt)))).toBe(false);
  });

  it("is the key signature asked about, on any clef", () => {
    const id = "keys.signature.construct.g4";
    expect(givesAway(example(id), ask(id, (q) => /D♭ major/.test(q.prompt)))).toBe(true);
    expect(givesAway(example(id), ask(id, (q) => /B major/.test(q.prompt)))).toBe(false);
  });
});
