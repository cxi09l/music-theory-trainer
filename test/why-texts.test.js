import { describe, it, expect } from "vitest";

const { content } = globalThis.MTT;

const theory = content.grades.flatMap((g) => g.topics);
const aural = content.auralGrades.flatMap((g) => g.topics);
const all = theory.concat(aural);

const EXAM_FRAMING = /\b(exam|examiner|aural test|Test [A-D]|Grade \d|Initial Grade)\b/i;

describe("why texts", () => {
  it.each(all.map((t) => [t.id, t]))("%s gives a reason, not the exam requirement", (_id, t) => {
    expect(t.why).toBeTruthy();
    expect(t.why).not.toMatch(EXAM_FRAMING);
  });

  it.each(aural.map((t) => [t.id, t]))("%s keeps what the exam asks in its exam note", (_id, t) => {
    expect(t.exam).toBeTruthy();
  });

  it("degree names are explained by position, not by the dominant's pull", () => {
    const t = theory.find((x) => x.id === "g4-degree-names");
    expect(t.why).not.toMatch(/pull/i);
  });

  it("the breve's name is explained in its history, not its lesson", () => {
    const t = theory.find((x) => x.id === "g4-time");
    expect(t.history).toMatch(/brevis/);
    expect(t.what).not.toMatch(/brevis/);
  });
});
