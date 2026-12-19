import { describe, expect, it } from "vitest";
import { families, plain } from "./choice-checks.js";

const { content, rng } = globalThis.MTT;

function objectivesAt(grade) {
  const group = content.auralGrades.find((candidate) => candidate.grade === grade);
  return new Set(group.topics.flatMap((topic) => (topic.objectives || []).map((objective) => objective.id)));
}

const { LISTENING } = globalThis.MTT.curriculum;
const SAMPLES = 150;

const normalise = (label) => plain(label).replace(/\s*\([^)]*\)/g, "").replace(/^modulates to the /, "");
const chordsIn = (label) => plain(label).split(" - ").map((part) => part.split(" ")[0].toUpperCase());
const topicOf = new Map(families(content.auralGrades).map((family) => [family.id, family.topic]));

function samples(task) {
  const topic = topicOf.get(task.id);
  const r = rng.create(`listening-${task.id}`);
  return Array.from({ length: SAMPLES }, () => topic.questions.forObjective(task.id, r));
}

function sungLines(question) {
  const task = question.micTask;
  if (task.type === "multiEcho") return task.phrases.map((phrase) => phrase.targets.map((target) => target.midi));
  return [task.targets.map((target) => target.midi)];
}

describe("listening tasks match the practical specification", () => {
  it("lists every aural question family exactly once", () => {
    const listed = LISTENING.map((task) => task.id);
    expect(new Set(listed).size).toBe(listed.length);
    content.auralGrades.forEach((group) => {
      expect(objectivesAt(group.grade)).toEqual(new Set(LISTENING.filter((task) => task.grade === group.grade).map((task) => task.id)));
    });
  });

  const withParams = LISTENING.filter((task) => Object.keys(task.params).length);

  it.each(withParams.map((task) => [task.id, task]))("%s keeps to its parameters", (id, task) => {
    const { params } = task;
    const questions = samples(task);
    if (params.phrases) questions.forEach((q) => expect(q.micTask.phrases).toHaveLength(params.phrases));
    if (params.notes) questions.forEach((q) => sungLines(q).forEach((line) => expect(line).toHaveLength(params.notes)));
    if (params.maxRange) {
      questions.forEach((q) => sungLines(q).forEach((line) =>
        expect(Math.max(...line) - Math.min(...line), line.join(" ")).toBeLessThanOrEqual(params.maxRange)));
    }
    if (params.metres) {
      expect(new Set(questions.map((q) => q.micTask.metre))).toEqual(new Set(params.metres));
    }
    if (params.answers) {
      const offered = new Set(questions.flatMap((q) => q.choices.map(normalise)));
      expect(offered).toEqual(new Set(params.answers));
    }
    if (params.chords) {
      const allowed = new Set(params.chords.map((chord) => chord.toUpperCase()));
      questions.forEach((q) => q.choices.flatMap(chordsIn).forEach((chord) => expect(allowed.has(chord), chord).toBe(true)));
    }
  });
});

describe("current practical listening curriculum", () => {
  it("uses two echo phrases at Initial Grade and three at Grades 1 to 3", () => {
    const cases = [
      [0, "g0-aural-sing", 2],
      [1, "g1-aural-sing", 3],
      [2, "g2-aural-sing", 3],
      [3, "g3-aural-sing", 3],
    ];
    cases.forEach(([grade, topicId, count]) => {
      const topic = content.auralGrades.find((group) => group.grade === grade).topics
        .find((candidate) => candidate.id === topicId);
      const question = topic.questions(rng.create(`echo-count-${grade}`));
      expect(question.micTask.type).toBe("multiEcho");
      expect(question.micTask.phrases).toHaveLength(count);
      if (grade === 0) question.micTask.phrases.forEach((phrase) => expect(phrase.durationBeats).toBe(4));
    });
  });

  it("models the Initial Grade rhythm tasks without adding later-grade requirements", () => {
    const grade = content.auralGrades.find((group) => group.grade === 0);
    const pulse = grade.topics.find((topic) => topic.id === "g0-aural-pulse")
      .questions(rng.create("initial-pulse"));
    expect(pulse.micTask.gradeAccents).toBe(false);

    for (let seed = 0; seed < 20; seed++) {
      const clap = grade.topics.find((topic) => topic.id === "g0-aural-clap")
        .questions(rng.create(`initial-clap-${seed}`));
      expect([3, 4]).toContain(clap.micTask.beatsPerBar);
      expect(clap.micTask.bars).toBe(2);
    }
  });

  it("keeps the longer Grade 3 change task separate from musical-feature practice", () => {
    const grade = content.auralGrades.find((group) => group.grade === 3);
    const change = grade.topics.find((topic) => topic.id === "g3-aural-change");
    const features = grade.topics.find((topic) => topic.id === "g3-aural-features");
    expect(change.objectives.map((objective) => objective.id)).toEqual(["aural-pitch.change-type.g3"]);
    expect(features.objectives.every((objective) => objective.strand === "aural-features")).toBe(true);
  });

  it("includes clap-back practice in every Grade 7 metre, including compound time", () => {
    const topic = content.auralGrades.find((group) => group.grade === 7).topics
      .find((candidate) => candidate.id === "g7-aural-time");
    const metres = new Set();
    for (let seed = 0; seed < 100; seed++) {
      const question = topic.questions.forObjective(
        "aural-rhythm.clap-metre.perform.g7",
        rng.create(`grade-7-metre-${seed}`),
      );
      expect(question.micTask.type).toBe("clap");
      expect(question.micTask.bars).toBe(2);
      metres.add(question.micTask.metre);
    }
    expect([...metres].sort()).toEqual(["2/4", "3/4", "4/4", "6/8"]);
  });
});
