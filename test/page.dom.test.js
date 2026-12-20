// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { fakeStore, pageBody } from "./app-harness.js";

const { app, midiInput, quizResume } = globalThis.MTT;


beforeEach(() => {
  document.body.innerHTML = pageBody;
  localStorage.removeItem(quizResume.KEY);
  window.location.hash = "";
});

describe("index.html fallback message", () => {
  it("is in <main> until the app boots", () => {
    expect(document.querySelector("#main .boot-fallback")).not.toBeNull();
  });

  it("is replaced by the home view on boot, which takes focus as usual", () => {
    app.boot({ document, storage: fakeStore(), midi: midiInput.create({ navigator: {} }) });
    const main = document.getElementById("main");
    expect(main.querySelector(".boot-fallback")).toBeNull();
    expect(main.querySelector(".view")).not.toBeNull();
    expect(document.activeElement).toBe(main.querySelector("h1, h2"));
  });
});
