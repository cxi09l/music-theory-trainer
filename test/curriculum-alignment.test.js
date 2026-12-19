import { describe, expect, it } from "vitest";

const { content, rng } = globalThis.MTT;

function objectivesAt(grade) {
  const group = content.auralGrades.find((candidate) => candidate.grade === grade);
  return new Set(group.topics.flatMap((topic) => (topic.objectives || []).map((objective) => objective.id)));
}

const REQUIRED_LISTENING_OBJECTIVES = {
  0: [
    "aural-rhythm.pulse.perform.g0",
    "aural-rhythm.echo.perform.g0",
    "aural-pitch.echo.perform.g0",
    "aural-features.identify.g0",
  ],
  1: [
    "aural-rhythm.pulse.perform.g1",
    "aural-rhythm.metre.identify.g1",
    "aural-pitch.echo.perform.g1",
    "aural-pitch.change-location.g1",
    "aural-features.dynamics.g1",
    "aural-features.articulation.g1",
  ],
  2: [
    "aural-rhythm.pulse.perform.g2",
    "aural-rhythm.metre.identify.g2",
    "aural-pitch.echo.perform.g2",
    "aural-pitch.change-type.g2",
    "aural-features.dynamics.g2",
    "aural-features.articulation.g2",
    "aural-features.tempo.g2",
  ],
  3: [
    "aural-rhythm.pulse.perform.g3",
    "aural-rhythm.metre.identify.g3",
    "aural-pitch.echo.perform.g3",
    "aural-pitch.change-type.g3",
    "aural-features.dynamics.g3",
    "aural-features.articulation.g3",
    "aural-features.tempo.g3",
    "aural-features.tonality.g3",
  ],
  4: [
    "aural-pitch.memory.perform.g4",
    "aural-pitch.sight-sing.perform.g4",
    "aural-rhythm.clap-metre.perform.g4",
    "aural-rhythm.metre.identify.g4",
    "aural-features.dynamics.g4",
    "aural-features.articulation.g4",
    "aural-features.tempo.g4",
    "aural-features.tonality.g4",
    "aural-features.character.g4",
  ],
  5: [
    "aural-pitch.memory.perform.g5",
    "aural-pitch.sight-sing.perform.g5",
    "aural-rhythm.clap-metre.perform.g5",
    "aural-rhythm.metre.identify.g5",
    "aural-features.dynamics.g5",
    "aural-features.articulation.g5",
    "aural-features.tempo.g5",
    "aural-features.tonality.g5",
    "aural-features.character.g5",
    "aural-features.style-devices.g5",
  ],
  6: [
    "aural-pitch.echo-upper.perform.g6",
    "aural-pitch.sight-sing.perform.g6",
    "aural-harmony.cadence.identify.g6",
    "aural-rhythm.clap-metre.perform.g6",
    "aural-rhythm.metre.identify.g6",
    "aural-features.texture.g6",
    "aural-features.structure.g6",
    "aural-features.dynamics.g6",
    "aural-features.articulation.g6",
    "aural-features.tempo.g6",
    "aural-features.tonality.g6",
    "aural-features.character.g6",
    "aural-features.style-devices.g6",
  ],
  7: [
    "aural-pitch.echo-lower.perform.g7",
    "aural-pitch.sight-sing-upper.perform.g7",
    "aural-harmony.cadence.identify.g7",
    "aural-harmony.cadence-chords.g7",
    "aural-harmony.modulation.g7",
    "aural-rhythm.clap-metre.perform.g7",
    "aural-rhythm.metre-six-eight.g7",
    "aural-features.texture.g7",
    "aural-features.structure.g7",
    "aural-features.dynamics.g7",
    "aural-features.articulation.g7",
    "aural-features.tempo.g7",
    "aural-features.tonality.g7",
    "aural-features.character.g7",
    "aural-features.style-devices.g7",
  ],
  8: [
    "aural-pitch.echo-lowest.perform.g8",
    "aural-pitch.sight-sing-lower.perform.g8",
    "aural-harmony.cadence.identify.g8",
    "aural-harmony.cadential-progression.g8",
    "aural-harmony.modulation.g8",
    "aural-features.describe-multiple.g8",
  ],
};

describe("current practical listening curriculum", () => {
  it.each(Object.entries(REQUIRED_LISTENING_OBJECTIVES))(
    "Grade %s exposes every required task family",
    (grade, required) => {
      const actual = objectivesAt(Number(grade));
      required.forEach((objectiveId) => expect(actual.has(objectiveId), objectiveId).toBe(true));
    },
  );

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
