import { describe, it, expect } from "vitest";

const { content, topics, session } = globalThis.MTT;

describe("topics - one enumeration across both curricula", () => {
  it("lists written topics, then aural, each with its grade and domain", () => {
    const all = topics.list(content);
    const written = content.grades.flatMap((g) => g.topics);
    const aural = content.auralGrades.flatMap((g) => g.topics);
    expect(all.map((t) => t.id)).toEqual(written.concat(aural).map((t) => t.id));
    expect(all.every((t) => Number.isInteger(t.grade) && typeof t.domain === "string")).toBe(true);
    expect(all.slice(written.length).every((t) => t.domain === "Aural")).toBe(true);
  });

  it("keeps one curriculum or only quizable topics on request", () => {
    expect(topics.list(content, { curriculum: "written" })).toEqual(session.allTopics(content));
    expect(topics.list(content, { curriculum: "aural", quizable: true })).toEqual(session.auralTopics(content));
    expect(topics.list(content, { quizable: true }).every((t) => typeof t.questions === "function")).toBe(true);
  });

  it("finds a topic in either curriculum by id, and says which", () => {
    expect(topics.find(content, "g1-notes").grade).toBe(1);
    expect(topics.locate(content, "g8-aural-cadence")).toMatchObject({ curriculum: "aural", topic: { grade: 8, domain: "Aural" } });
    expect(topics.find(content, "no-such-topic")).toBe(null);
  });

  it("reads content that has no aural tree", () => {
    const own = { grades: [{ grade: 2, topics: [{ id: "x", title: "X", questions: () => ({}) }] }] };
    expect(topics.list(own)).toMatchObject([{ id: "x", grade: 2, domain: "Theory" }]);
    expect(topics.gradeGroups(own)).toEqual(own.grades);
  });
});
