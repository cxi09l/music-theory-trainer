// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { bootApp, buttonByText, pageBody } from "./app-harness.js";

const NOW = 1700000000000;

let inst;
function boot(settings = {}) {
  inst = bootApp({
    body: pageBody, seed: "nav", now: () => NOW,
    state: { stateVersion: 2, srs: {}, settings: { grade: 4, gradeChosen: true, ...settings } },
  });
}

const main = () => document.getElementById("main");
const heading = () => main().querySelector("h1").textContent;
const current = () => [...document.querySelectorAll('header.appbar [aria-current="page"]')]
  .map((el) => el.dataset.tab || el.id);
const homeCards = () => [...main().querySelectorAll("#home-cards button")];

function finishMock() {
  inst.store.recordMock({
    seed: 1, grade: 4, finishedAt: NOW, limitMin: 90, earned: 60, marks: 75,
    items: [{ section: "Rhythm", value: 1, marks: 1, earned: 1, picks: [], answers: [] }],
  });
}

beforeEach(() => boot());

describe("nav - top-level destinations", () => {
  it("marks one destination current per view, grouping related pages", () => {
    const cases = [
      ["home", ["home"]],
      ["exams", ["exams"]],
      ["mock", ["exams"]],
      ["aural-test", ["exams"]],
      ["progress", ["progress"]],
      ["placement", ["progress"]],
      ["reference", ["library-toggle", "reference"]],
      ["play", ["library-toggle", "play"]],
      ["data", []],
    ];
    cases.forEach(([view, want]) => {
      inst.router.navigate(view);
      expect(current(), view).toEqual(want);
    });
  });

  it("the Exams tab opens a page offering Mock papers and Aural tests", () => {
    document.querySelector('nav.tabs [data-tab="exams"]').click();
    expect(heading()).toBe("Exams");
    const titles = [...main().querySelectorAll(".exam-card h2")].map((h) => h.textContent);
    expect(titles).toEqual(["Mock papers", "Aural tests"]);
    expect([...main().querySelectorAll(".exam-last")].map((p) => p.textContent)).toEqual(["Not tried yet.", "Not tried yet."]);
    buttonByText(/^Set up the tests$/).click();
    expect(heading()).toBe("Aural tests");
  });

  it("shows the latest mock paper result on the Exams page", () => {
    finishMock();
    inst.router.navigate("exams");
    expect(main().querySelector(".exam-last").textContent).toMatch(/^Last result: Grade 4: 80%, /);
  });

  it("Mock papers and Aural tests lead back to Exams", () => {
    ["mock", "aural-test"].forEach((view) => {
      inst.router.navigate(view);
      main().querySelector(".back-link").click();
      expect(inst.router.getCurrent()).toBe("exams");
    });
  });

  it("the settings menu holds settings, with Your data as its one link", () => {
    const links = [...document.querySelectorAll("#settings-menu button.menu-link")];
    expect(links.map((b) => b.textContent.trim())).toEqual(["Your data›"]);
    expect(document.getElementById("level")).toBeNull();
  });
});

describe("nav - automatic grade marker", () => {
  const marker = () => document.getElementById("grade-auto");

  it("shows beside the grade while automatic grading is on, and opens that setting", () => {
    expect(marker().hidden).toBe(false);
    expect(marker().title).toMatch(/moves up or down with your practice results/);
    marker().click();
    expect(document.getElementById("settings-menu").hidden).toBe(false);
    expect(document.activeElement).toBe(document.getElementById("auto-grade-toggle"));
  });

  it("hides when the setting is turned off", () => {
    const toggle = document.getElementById("auto-grade-toggle");
    toggle.checked = false;
    toggle.dispatchEvent(new window.Event("change"));
    expect(marker().hidden).toBe(true);
  });

  it("is absent for a learner who turned automatic grading off", () => {
    boot({ autoGrade: false });
    expect(marker().hidden).toBe(true);
  });
});

describe("nav - grade control before a grade is chosen", () => {
  it("stays hidden through onboarding and appears once a grade is picked", () => {
    boot({ gradeChosen: false });
    const control = document.querySelector("header .grade-select");
    expect(control.hidden).toBe(true);
    expect(document.getElementById("grade-auto").hidden).toBe(true);
    main().querySelector('.grade-picker button[aria-label="Grade 3"]').click();
    expect(control.hidden).toBe(false);
    expect(document.getElementById("grade-select").value).toBe("3");
  });
});

describe("nav - Learn's activity key", () => {
  it("points to the Exams tab rather than promising a simulation", () => {
    inst.router.navigate("learn");
    const key = main().querySelector(".curriculum-activity-key").textContent;
    expect(key).toMatch(/Exams/);
    expect(key).not.toMatch(/coming next/);
  });
});

describe("nav - home dashboard", () => {
  it("prompts for the exams rather than repeating the tabs", () => {
    expect(homeCards().map((b) => b.querySelector("h3").textContent)).toEqual(["Mock papers", "Aural tests"]);
    expect(homeCards()[0].textContent).toMatch(/Try a mock paper/);
    homeCards()[0].click();
    expect(inst.router.getCurrent()).toBe("mock");
  });

  it("shows the last mock paper result once there is one", () => {
    finishMock();
    inst.router.navigate("home", undefined, { force: true });
    expect(homeCards()[0].textContent).toMatch(/Last result: Grade 4: 80%/);
  });

  it("offers the placement check and Your data", () => {
    buttonByText(/^Not sure Grade 4 is right\? Check your level$/).click();
    expect(inst.router.getCurrent()).toBe("placement");
    inst.router.navigate("home");
    buttonByText(/^Your data$/).click();
    expect(inst.router.getCurrent()).toBe("data");
  });
});
