import { describe, it, expect } from "vitest";

const { validate, content } = globalThis.MTT;

const good = () => ({
  prompt: "What is 2 + 2?",
  choices: ["3", "4", "5"],
  answer: "4",
  explanation: "Basic arithmetic.",
  meta: { objectiveId: "test.arithmetic", taskKind: "calculate", strand: "notation", difficulty: 1 },
});

describe("validate - question schema", () => {
  it("accepts a well-formed question", () => {
    expect(validate.validateQuestion(good()).ok).toBe(true);
  });

  it("rejects an answer not among the choices", () => {
    const q = good();
    q.answer = "9";
    const r = validate.validateQuestion(q);
    expect(r.ok).toBe(false);
    expect(r.errors.join(" ")).toMatch(/not among choices/);
  });

  it("rejects duplicate choices", () => {
    const q = good();
    q.choices = ["4", "4", "5"];
    expect(validate.validateQuestion(q).ok).toBe(false);
  });

  it("rejects a question without learning-objective metadata", () => {
    const q = good();
    delete q.meta;
    const r = validate.validateQuestion(q);
    expect(r.ok).toBe(false);
    expect(r.errors.join(" ")).toMatch(/objectiveId/);
  });

  it("rejects empty / missing fields", () => {
    expect(validate.validateQuestion({}).ok).toBe(false);
    expect(validate.validateQuestion({ prompt: "", choices: ["a", "b"], answer: "a" }).ok).toBe(false);
    expect(validate.validateQuestion({ prompt: "x", choices: ["a"], answer: "a" }).ok).toBe(false);
  });

  it("rejects a non-function audio or non-string explanation", () => {
    expect(validate.validateQuestion(Object.assign(good(), { audio: 5 })).ok).toBe(false);
    expect(validate.validateQuestion(Object.assign(good(), { explanation: 5 })).ok).toBe(false);
  });

  it("warns when a notation prompt lacks a text alternative", () => {
    const q = Object.assign(good(), { prompt: 'see this <svg class="staff"></svg>' });
    const r = validate.validateQuestion(q);
    expect(r.ok).toBe(true);
    expect(r.warnings.join(" ")).toMatch(/a11yText/);
  });
});

describe("validate - curriculum", () => {
  it("the whole curriculum is structurally valid", () => {
    const r = validate.validateContent(content);
    if (!r.ok) console.error(r.errors);
    expect(r.ok).toBe(true);
  });

  it("topic ids are unique", () => {
    const ids = content.grades.flatMap((g) => g.topics.map((t) => t.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("rejects an empty history or exam note", () => {
    for (const field of ["history", "exam"]) {
      const topic = { id: "x", title: "X", why: "w", what: "w", questions: null, [field]: "" };
      expect(validate.validateTopic(topic).ok).toBe(false);
    }
  });

  it("rejects an example with no caption or no stated sound", () => {
    const topic = (example) => ({ id: "x", title: "X", why: "w", what: "w", questions: null, examples: [example] });
    expect(validate.validateTopic(topic({ caption: "c", spec: {}, sound: null })).ok).toBe(true);
    expect(validate.validateTopic(topic({ caption: "", spec: {}, sound: null })).ok).toBe(false);
    expect(validate.validateTopic(topic({ caption: "c", spec: {} })).ok).toBe(false);
  });

  it("detects a malformed curriculum", () => {
    const bad = { grades: [{ grade: 1, topics: [{ id: "x", title: "", questions: 5 }] }] };
    expect(validate.validateContent(bad).ok).toBe(false);
  });
});
