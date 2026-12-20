// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";

const { app, content, notation, music, rng } = globalThis.MTT;

function scaffold() {
  document.body.innerHTML = `
    <a class="skip-link" href="#main">Skip to content</a>
    <header class="appbar">
      <nav class="tabs" aria-label="Sections">
        <button type="button" data-tab="home" class="active">Home</button>
        <button type="button" data-tab="learn">Learn</button>
        <button type="button" data-tab="explore">Why</button>
        <button type="button" data-tab="play">Playground</button>
        <div class="library-nav">
          <button type="button" id="library-toggle" aria-expanded="false" aria-controls="library-menu">Library</button>
          <div id="library-menu" aria-label="Library" hidden>
            <button type="button" data-tab="reference">Reference</button>
            <button type="button" data-tab="explore">Explainers</button>
            <button type="button" data-tab="play">Playground</button>
          </div>
        </div>
      </nav>
      <select id="grade-select" aria-label="grade"></select>
      <span id="streak">🔥 0</span>
      <div class="settings">
        <button type="button" class="icon-btn" id="settings-toggle" aria-expanded="false" aria-controls="settings-menu" aria-label="Settings">⚙</button>
        <div class="settings-menu" id="settings-menu" role="group" aria-label="Settings" hidden>
          <button type="button" class="menu-row menu-link" id="progress-menu-link">📈 Progress</button>
          <button type="button" class="menu-row menu-link" id="data-menu-link">Your data</button>
          <label class="menu-row sound-label">
            <span>Sound</span>
            <input type="checkbox" id="sound-toggle" checked>
          </label>
          <div class="menu-row">
            <span>Theme</span>
            <button type="button" class="theme-toggle" id="theme-toggle" aria-label="Switch colour theme">🌗</button>
          </div>
        </div>
      </div>
    </header>
    <main id="main" tabindex="-1"></main>`;
}
function fakeStore() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

// The reading-notes topic always renders a staff, so it's a good a11y probe.
const notesTopic = content.grades[0].topics.find((t) => t.id === "g1-notes");

let instance;
beforeEach(() => {
  scaffold();
  instance = app.boot({ document, storage: fakeStore(), now: () => 1700000000000, seed: "a11y" });
});

describe("notation - text alternative", () => {
  it("every staff carries a non-empty aria-label describing it", () => {
    const html = notation.staffHTML({ clef: "treble", notes: [music.spelled("C", 0, 4), music.spelled("E", 0, 4)] });
    expect(html).toMatch(/role="img"/);
    expect(html).toMatch(/aria-label="[^"]+"/);
    expect(notation.describe({ clef: "treble", notes: [music.spelled("C", 0, 4)] })).toMatch(/Treble clef/);
  });
});

describe("notation - inline music glyphs", () => {
  const holder = (html) => globalThis.MTT.ui.components.el(html);

  it("every glyph name gives a labelled image whose fallback is readable text", () => {
    for (const name of notation.glyphNames()) {
      const el = holder(notation.glyph(name));
      expect(el.getAttribute("role")).toBe("img");
      expect(el.getAttribute("aria-label")).toBe(name);
      expect(el.querySelector(".music-glyph-sign").getAttribute("aria-hidden")).toBe("true");
      expect(el.querySelector(".music-glyph-fallback").textContent).toBe(name);
    }
  });

  it("a dotted value adds the augmentation dot and names it", () => {
    const el = holder(notation.glyph("dotted crotchet rest"));
    expect(el.getAttribute("aria-label")).toBe("dotted crotchet rest");
    expect(el.querySelector(".music-glyph-sign").textContent).toBe("\uE4E5\uE1E7");
  });

  it("a sign beside its own name is hidden from screen readers and has no fallback", () => {
    const el = holder(notation.glyphBeside("trill"));
    expect(el.getAttribute("aria-hidden")).toBe("true");
    expect(el.querySelector(".music-glyph-fallback")).toBeNull();
  });

  it("rejects names it cannot draw, so content never ships an empty sign", () => {
    expect(() => notation.glyph("trumpet")).toThrow(/Unknown music glyph/);
    expect(() => notation.glyph("dotted forte")).toThrow(/Unknown music glyph/);
  });

  it("a rhythm choice names every note value it draws", () => {
    const topic = content.auralGrades.find((ag) => ag.grade === 4).topics.find((t) => t.id === "g4-aural-time");
    const q = topic.questions.forObjective("aural-rhythm.clap-metre.perform.g4", rng.create("glyph-labels"));
    for (const choice of q.choices) {
      const labels = [...holder(`<span>${choice}</span>`).querySelectorAll(".music-glyph")].map((g) => g.getAttribute("aria-label"));
      expect(labels.length).toBeGreaterThan(0);
      labels.forEach((l) => expect(l).toMatch(/^(dotted )?(quaver|crotchet|minim)$/));
    }
  });

  it("the Reference shows each ornament, dynamic and articulation sign beside its term", () => {
    instance.router.navigate("reference", "ornaments");
    const terms = [...document.querySelectorAll(".ref-term dt")];
    expect(terms.length).toBeGreaterThan(0);
    terms.forEach((dt) => expect(dt.querySelector(".ref-sign .music-glyph")).toBeTruthy());
    for (const id of ["dynamics", "articulation"]) {
      instance.router.navigate("reference", id);
      expect(document.querySelectorAll(".ref-term dt .music-glyph").length).toBeGreaterThan(0);
    }
  });

  it("a glyph reaching the page loads the font that swaps the sign in for its fallback", async () => {
    const page = holder(`<p>${notation.glyph("trill")}</p>`);
    document.body.appendChild(page);
    notation.hydrate(page);
    await notation.load();
    expect(document.documentElement.classList.contains("music-font")).toBe(true);
  });
});

describe("a11y - live region & landmarks", () => {
  it("an ARIA-live region exists for announcements", () => {
    instance.router.navigate("quiz");
    const live = document.getElementById("a11y-live");
    expect(live).toBeTruthy();
    expect(live.getAttribute("aria-live")).toBe("polite");
  });

  it("a skip link is present", () => {
    expect(document.querySelector(".skip-link")).toBeTruthy();
  });
});

describe("a11y - settings menu focus management", () => {
  it("opening the menu moves focus to its first control", () => {
    document.getElementById("settings-toggle").click();
    expect(document.getElementById("settings-menu").hidden).toBe(false);
    expect(document.activeElement).toBe(document.getElementById("progress-menu-link"));
  });

  it("Escape closes the menu and returns focus to the toggle", () => {
    const toggle = document.getElementById("settings-toggle");
    toggle.click();
    expect(document.getElementById("settings-menu").hidden).toBe(false);
    document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(document.getElementById("settings-menu").hidden).toBe(true);
    expect(document.activeElement).toBe(toggle);
  });

  it("the Progress link in the menu navigates to the progress view and closes the menu", () => {
    document.getElementById("settings-toggle").click();
    document.getElementById("progress-menu-link").click();
    expect(document.getElementById("settings-menu").hidden).toBe(true);
    expect(instance.router.getCurrent()).toBe("progress");
  });

  it("the Data link opens the data controls and closes the menu", () => {
    document.getElementById("settings-toggle").click();
    document.getElementById("data-menu-link").click();
    expect(document.getElementById("settings-menu").hidden).toBe(true);
    expect(instance.router.getCurrent()).toBe("data");
    expect(document.querySelector("#main h1").textContent).toBe("Your data");
  });
});

describe("a11y - library menu focus management", () => {
  it("opens on its first destination and closes with Escape", () => {
    const toggle = document.getElementById("library-toggle");
    const menu = document.getElementById("library-menu");
    toggle.click();
    expect(menu.hidden).toBe(false);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(menu.querySelector("button"));

    document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(menu.hidden).toBe(true);
    expect(document.activeElement).toBe(toggle);
  });

  it("closes on a press outside it, and stays open for one inside it or on its toggle", () => {
    const toggle = document.getElementById("library-toggle");
    const menu = document.getElementById("library-menu");
    const press = (target) => target.dispatchEvent(new window.MouseEvent("pointerdown", { bubbles: true }));
    toggle.click();
    press(menu.querySelector("button"));
    expect(menu.hidden).toBe(false);
    press(toggle.firstElementChild || toggle);
    expect(menu.hidden).toBe(false);
    press(document.getElementById("main"));
    expect(menu.hidden).toBe(true);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
  });

  it("navigates from a library destination and closes the menu", () => {
    document.getElementById("library-toggle").click();
    document.querySelector('#library-menu [data-tab="reference"]').click();
    expect(instance.router.getCurrent()).toBe("reference");
    expect(document.getElementById("library-menu").hidden).toBe(true);
  });
});

describe("a11y - home focus", () => {
  const returning = () => {
    const storage = fakeStore();
    storage.setItem("mtt.v1", JSON.stringify({ stateVersion: 2, srs: {}, settings: { grade: 1, gradeChosen: true, mode: "daily" } }));
    window.location.hash = "";
    scaffold();
    return app.boot({ document, storage, now: () => 1700000000000, seed: "a11y" });
  };

  it("keeps focus on the practice-mode toggle after switching mode", () => {
    returning();
    document.querySelector('.mode-toggle button[data-mode="path"]').click();
    const active = document.activeElement;
    expect(active.dataset.mode).toBe("path");
    expect(active.getAttribute("aria-pressed")).toBe("true");
  });

  it("renders Home once on boot, repainting only the save status after storage settles", async () => {
    returning();
    const heading = document.querySelector("#main h1");
    expect(heading).toBeTruthy();
    await new Promise((r) => setTimeout(r, 0));
    expect(document.querySelector("#main h1")).toBe(heading);
  });
});

describe("a11y - explainer modal focus trap", () => {
  it("Tab wraps from the last focusable element back to the first", () => {
    instance.router.navigate("learn", "g1-notes");
    document.querySelector(".dig-deeper").click();
    const panel = document.querySelector(".explainer-modal-panel");
    expect(panel).toBeTruthy();
    const focusable = [...panel.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')];
    expect(focusable.length).toBeGreaterThan(1);
    const first = focusable[0], last = focusable[focusable.length - 1];
    last.focus();
    document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(first);
  });

  it("Shift+Tab wraps from the first focusable element back to the last", () => {
    instance.router.navigate("learn", "g1-notes");
    document.querySelector(".dig-deeper").click();
    const panel = document.querySelector(".explainer-modal-panel");
    const focusable = [...panel.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')];
    const first = focusable[0], last = focusable[focusable.length - 1];
    first.focus();
    document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(last);
  });

  it("focus opens inside the panel and Escape restores it to the opener even when focus has drifted out", () => {
    instance.router.navigate("learn", "g1-notes");
    const dig = document.querySelector(".dig-deeper");
    dig.click();
    expect(document.querySelector(".explainer-modal-panel").contains(document.activeElement)).toBe(true);
    document.body.focus(); // simulate focus escaping the dialog
    document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(document.querySelector(".explainer-modal-overlay")).toBeFalsy();
    expect(document.activeElement).toBe(dig);
  });
});

describe("a11y - explainer modal lifetime", () => {
  it("makes the page behind inert while open, but not the live region", () => {
    instance.router.navigate("learn", "g1-notes");
    document.querySelector(".dig-deeper").click();
    expect(document.getElementById("main").hasAttribute("inert")).toBe(true);
    expect(document.querySelector("header.appbar").hasAttribute("inert")).toBe(true);
    expect(document.getElementById("a11y-live").hasAttribute("inert")).toBe(false);
    document.querySelector(".explainer-modal-close").click();
    expect(document.querySelectorAll("body > [inert]")).toHaveLength(0);
  });

  it("closes when the learner navigates away, along with its key handler", () => {
    instance.router.navigate("learn", "g1-notes");
    document.querySelector(".dig-deeper").click();
    const removed = vi.spyOn(document, "removeEventListener");
    instance.router.navigate("home");
    expect(document.querySelector(".explainer-modal-overlay")).toBeNull();
    expect(document.querySelectorAll("body > [inert]")).toHaveLength(0);
    expect(removed).toHaveBeenCalledWith("keydown", expect.any(Function));
    removed.mockRestore();
  });
});

describe("a11y - quiz interactivity", () => {
  it("a notation prompt has a text alternative and choices are real buttons", () => {
    instance.router.navigate("quiz", { single: notesTopic });
    const staff = document.querySelector('#main .staff[role="img"]');
    expect(staff).toBeTruthy();
    expect(staff.getAttribute("aria-label")).toBeTruthy();
    const prompt = document.querySelector(".quiz-prompt");
    expect(prompt.getAttribute("aria-label")).toBeTruthy();
    expect([...document.querySelectorAll(".choice")].every((c) => c.tagName === "BUTTON")).toBe(true);
  });

  it("number keys select a choice even when focus is not on the view", () => {
    instance.router.navigate("quiz", { single: notesTopic });
    // Dispatch on document (not the view): the listener must live there, since
    // focus is rarely on the view element itself between questions.
    document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "1", bubbles: true }));
    expect(document.querySelector(".reveal")).toBeTruthy();
  });

  it("focus moves to the question prompt on each question", () => {
    instance.router.navigate("quiz", { single: notesTopic });
    const prompt = document.querySelector(".quiz-prompt");
    expect(prompt.getAttribute("tabindex")).toBe("-1");
    expect(document.activeElement).toBe(prompt);
  });

  it("the verdict is announced once and focus moves to the Next control", async () => {
    instance.router.navigate("quiz", { single: notesTopic });
    document.querySelector(".choice").click();
    const reveal = document.querySelector(".reveal");
    expect(reveal.closest("[role=status], [aria-live]")).toBeNull();
    await new Promise((r) => requestAnimationFrame(r));
    expect(document.getElementById("a11y-live").textContent).toMatch(/^(Correct|Not quite)/);
    const next = [...document.querySelectorAll("#main .btn")].pop();
    expect(document.activeElement).toBe(next);
  });
});

describe("a11y - playground keyboard", () => {
  it("keys are labelled with note names, not raw MIDI numbers", () => {
    instance.router.navigate("play");
    const keys = [...document.querySelectorAll("#pg-kb .kb-key")];
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.every((k) => !/MIDI note/.test(k.getAttribute("aria-label")))).toBe(true);
    expect(keys.some((k) => /^C4$/.test(k.getAttribute("aria-label")))).toBe(true);
  });

  it("keys that are part of the built structure expose aria-pressed, not just a colour class", () => {
    instance.router.navigate("play");
    const active = document.querySelectorAll("#pg-kb .kb-key.active");
    const inactive = document.querySelectorAll("#pg-kb .kb-key:not(.active)");
    expect(active.length).toBeGreaterThan(0);
    expect(inactive.length).toBeGreaterThan(0);
    expect([...active].every((k) => k.getAttribute("aria-pressed") === "true")).toBe(true);
    expect([...inactive].every((k) => k.getAttribute("aria-pressed") === "false")).toBe(true);
  });
});
