// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { bootApp, buttonByText } from "./app-harness.js";
import { masterUpTo } from "./srs-fixtures.js";

const { session, content } = globalThis.MTT;

function boot() {
  return bootApp({
    seed: "grade-suggest",
    now: () => 1700000000000,
    state: {
      stateVersion: 3,
      srs: masterUpTo(session.quizableTopics(content), 4),
      settings: { grade: 2, gradeChosen: true, sound: false, sessionLength: 5 },
    },
  });
}

function playSession(inst, arg) {
  inst.router.navigate("quiz", arg);
  for (let guard = 0; guard < 30; guard++) {
    if (document.querySelector(".finish-card")) return;
    const choice = document.querySelector(".choice:not(:disabled)");
    const idk = document.querySelector(".idk-btn:not(:disabled)");
    if (choice) choice.click();
    else if (idk) idk.click();
    else break;
    const next = [...document.querySelectorAll("#main .btn")].pop();
    if (next) next.click();
  }
  expect(document.querySelector(".finish-card")).toBeTruthy();
}

let inst;
beforeEach(() => { inst = boot(); });

describe("grade suggestion", () => {
  it("offers to move up at the end of a session, and switches only when accepted", () => {
    playSession(inst);
    const card = document.querySelector(".grade-suggestion");
    expect(card.querySelector("h2").textContent).toBe("Ready for Grade 5?");
    expect(inst.store.settings().grade).toBe(2);

    buttonByText(/Switch to Grade 5/).click();
    expect(inst.store.settings().grade).toBe(5);
    expect(document.getElementById("grade-select").value).toBe("5");
    expect(card.textContent).toMatch(/now working at Grade 5/);
  });

  it("remembers a declined suggestion at session end, but still shows it on Progress", () => {
    playSession(inst);
    buttonByText(/Stay on Grade 2/).click();
    expect(document.querySelector(".grade-suggestion")).toBeNull();
    expect(inst.store.settings().gradeSuggestionDismissed).toEqual({ from: 2, to: 5 });

    playSession(inst);
    expect(document.querySelector(".grade-suggestion")).toBeNull();

    inst.router.navigate("progress");
    expect(document.querySelector(".grade-suggestion h2").textContent).toBe("Ready for Grade 5?");
    buttonByText(/Switch to Grade 5/).click();
    expect(inst.store.settings().grade).toBe(5);
    expect(inst.store.settings().gradeSuggestionDismissed).toBeNull();
    expect(document.querySelector("#main h1").textContent).toBe("Your progress");
    expect(document.querySelector(".grade-suggestion")).toBeNull();
  });

  it("leaves single-topic practice alone", () => {
    const topic = content.grades[0].topics[0];
    playSession(inst, { single: topic });
    expect(document.querySelector(".grade-suggestion")).toBeNull();
  });

  it("links to the placement check from Progress", () => {
    inst.router.navigate("progress");
    buttonByText(/Re-check my level/).click();
    expect(inst.router.getCurrent()).toBe("placement");
  });
});
