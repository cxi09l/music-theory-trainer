// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const { content, session, rng, validate, music: M, notation: N } = globalThis.MTT;
const sp = M.spelled;
const timed = (letter, accidental, octave, extra) => Object.assign(sp(letter, accidental, octave), extra);

function draw(spec) {
  const host = document.createElement("div");
  const layout = N.render(host, spec);
  return { host, layout, count: (sel) => host.querySelectorAll(sel).length };
}

// x of each drawn notehead glyph, in the order the column lists its notes.
function headXs(layout, col = 0) {
  return layout.heads[col].map((h) => Number(h.querySelector("text").getAttribute("x")));
}

describe("notation - placeholder", () => {
  const spec = { clef: "treble", notes: [sp("C", 0, 4), sp("E", 0, 4)] };

  it("is a labelled image carrying its spec, recognised as notation", () => {
    const html = N.staffHTML(spec);
    expect(html).toMatch(/^<div class="staff" role="img" aria-label="Treble clef\. Notes: C4, E4\."/);
    expect(validate.hasStaff(html)).toBe(true);
    const el = document.createElement("div");
    el.innerHTML = html;
    expect(JSON.parse(el.firstChild.getAttribute("data-staff"))).toEqual(spec);
  });

  it("escapes a label so it cannot break out of the attribute", () => {
    expect(N.staffHTML(Object.assign({ label: 'a "quoted" <b>label</b>' }, spec)))
      .toMatch(/aria-label="a &quot;quoted&quot; &lt;b&gt;label&lt;\/b&gt;"/);
  });

  it("hydrate draws each placeholder once", async () => {
    const host = document.createElement("div");
    host.innerHTML = N.staffHTML(spec) + N.staffHTML(spec);
    await N.hydrate(host);
    const first = host.querySelector("svg");
    expect(host.querySelectorAll(".staff[data-rendered] svg").length).toBe(2);
    await N.hydrate(host);
    expect(host.querySelector("svg")).toBe(first);
    expect(host.querySelectorAll("svg").length).toBe(2);
  });

  it("autoHydrate draws staves inserted later", async () => {
    const root = document.createElement("div");
    document.body.appendChild(root);
    const obs = N.autoHydrate(root);
    root.innerHTML = `<p>${N.staffHTML(spec)}</p>`;
    await new Promise((r) => setTimeout(r, 0));
    expect(root.querySelector(".staff svg")).toBeTruthy();
    obs.disconnect();
    root.remove();
  });

  it("staff() returns a drawn placeholder element", () => {
    const el = N.staff(spec);
    expect(el.classList.contains("staff")).toBe(true);
    expect(el.querySelector("svg")).toBeTruthy();
  });

  it("is not loaded by index.html: VexFlow arrives only through hydrate", () => {
    const html = readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
    expect(html).not.toMatch(/vexflow/i);
  });
});

describe("notation - describe", () => {
  it("is unchanged for a plain pitch spec", () => {
    expect(N.describe({ clef: "treble", keySignature: M.keySignature("D", "major"), notes: [sp("D", 0, 4), [sp("F", 1, 4), sp("A", 0, 4)]] }))
      .toBe("Treble clef, key signature 2 sharps. Notes: D4, F sharp 4 and A4.");
  });

  it("states time signature, durations, rests, ties, bar lines and beams", () => {
    const spec = {
      clef: "treble", timeSignature: "3/4", barlines: [2], beams: [[0, 1]],
      notes: [timed("E", 0, 4, { duration: "8" }), timed("F", 0, 4, { duration: "8" }), { rest: true, duration: "h" },
        timed("G", 0, 4, { duration: "h", dots: 1, tieToNext: true }), timed("G", 0, 4, { duration: "q" }), { gap: true, duration: "h" }],
    };
    expect(N.describe(spec)).toBe("Treble clef, time signature 3/4. Notes: E4 quaver, F4 quaver, minim rest, bar line, "
      + "G4 dotted minim tied to the next, G4 crotchet, a gap. Beamed groups: notes 1-2.");
  });

  it("names both staves, both voices and the figures of a grand staff", () => {
    const text = N.describe({ brace: true, staves: [
      { clef: "treble", voices: [[sp("E", 0, 5)], [sp("G", 0, 4)]] },
      { clef: "bass", voices: [[sp("C", 0, 4)], [sp("C", 0, 3)]], figures: [["6", "4"]] },
    ] });
    expect(text).toBe("Grand staff. Upper stave: Treble clef. Upper voice: E5. Lower voice: G4. "
      + "Lower stave: Bass clef. Upper voice: C4. Lower voice: C3 (figures 6 4).");
  });
});

describe("notation - irregular tuplets", () => {
  const quintuplet = {
    clef: "treble", timeSignature: "2/4", tuplets: [[0, 4, 4]], beams: [[0, 4]],
    notes: [..."CDEFG"].map((l) => timed(l, 0, 4, { duration: "16" })).concat([{ gap: true, duration: "q" }]),
  };

  it("names the tuplet in the text alternative", () => {
    expect(N.describe(quintuplet)).toContain("C4 semiquaver (quintuplet)");
  });

  it("draws a quintuplet in the time of four semiquavers", () => {
    const { count } = draw(quintuplet);
    expect(count(".vf-tuplet")).toBe(1);
    expect(count(".vf-stavenote")).toBe(5);
  });
});

describe("notation - drawing", () => {
  it("puts the two notes of a second on opposite sides of the stem", () => {
    const { layout } = draw({ clef: "treble", notes: [[sp("B", 0, 3), sp("D", 0, 4), sp("F", 0, 4), sp("G", 0, 4)]] });
    const [b, d, f, g] = headXs(layout);
    expect(b).toBe(d);
    expect(f).toBe(b);
    expect(g).not.toBe(f);
  });

  it("staggers the accidentals of a chord so they do not overprint", () => {
    const { layout } = draw({ clef: "treble", accidentals: "all", notes: [[sp("A", -1, 4), sp("B", -1, 4), sp("D", 0, 5), sp("F", 0, 5)]] });
    const accX = layout.heads[0].slice(0, 2).map((h) => Math.min(...[...h.querySelectorAll("text")].map((t) => Number(t.getAttribute("x")))));
    expect(accX[0]).not.toBe(accX[1]);
  });

  it("draws a time signature, beams, dots, rests and a gap", () => {
    const { count } = draw({
      clef: "treble", timeSignature: "4/4", beams: [[0, 1]],
      notes: [timed("E", 0, 4, { duration: "8" }), timed("F", 0, 4, { duration: "8" }), timed("G", 0, 4, { duration: "q", dots: 1 }),
        { rest: true, duration: "8" }, { gap: true, duration: "q" }],
    });
    expect(count(".vf-timesignature")).toBe(1);
    expect(count(".vf-beam")).toBe(1);
    expect(count(".vf-stavenote")).toBe(4);
  });

  it("draws ties, tuplets and bar lines", () => {
    const { count } = draw({
      clef: "treble", timeSignature: "2/4", tuplets: [[0, 2]], beams: [[0, 2]], barlines: [3],
      notes: [timed("C", 0, 5, { duration: "8" }), timed("D", 0, 5, { duration: "8" }), timed("E", 0, 5, { duration: "8" }),
        timed("F", 0, 5, { duration: "q", tieToNext: true }), timed("F", 0, 5, { duration: "h" })],
    });
    expect(count(".vf-tuplet")).toBe(1);
    expect(count(".vf-stavetie")).toBe(1);
    expect(count(".vf-stavebarline")).toBe(3);
  });

  it("draws a braced grand staff with two voices per stave and figures under the bass", () => {
    const { count, host } = draw({ brace: true, staves: [
      { clef: "treble", timeSignature: "4/4", voices: [[sp("E", 0, 5), sp("D", 0, 5)], [sp("G", 0, 4), sp("A", 0, 4)]] },
      { clef: "bass", timeSignature: "4/4", voices: [[sp("C", 0, 4), sp("C", 0, 4)], [sp("C", 0, 3), sp("F", 0, 3)]], figures: [[], ["6", "5"]] },
    ] });
    expect(count(".vf-stave")).toBe(2);
    expect(count(".vf-stavenote")).toBe(8);
    expect(count(".vf-stem")).toBe(8);
    expect(count(".vf-annotation")).toBe(2);
    expect(host.querySelectorAll(".vf-stave")[1].innerHTML).not.toBe("");
  });

  it("draws in the surrounding text colour, never a fixed ink", () => {
    const { host } = draw({ clef: "treble", notes: [sp("A", 0, 3), sp("C", 0, 6)] });
    expect(host.innerHTML).not.toMatch(/(fill|stroke)="(black|#444)"/);
  });
});

const topics = session.quizableTopics(content).concat((content.auralGrades || []).flatMap((ag) =>
  ag.topics.filter((t) => typeof t.questions === "function")));

// Every placeholder a question can carry: prompt, explanation, choices, and the
// sight-singing notation drawn by the quiz view.
function staffSpecs(q) {
  const html = [q.prompt, q.explanation, ...(q.choices || [])].filter(Boolean).join("");
  const host = document.createElement("div");
  host.innerHTML = html;
  const specs = [...host.querySelectorAll(".staff[data-staff]")].map((el) => JSON.parse(el.getAttribute("data-staff")));
  const sung = q.micTask && q.micTask.notation;
  if (sung) (sung.clefs || ["treble"]).forEach((clef) => specs.push({ clef, keySignature: sung.keySignature || null, notes: sung.notes }));
  return specs;
}

describe("notation - every generated staff draws", () => {
  it.each(topics.map((t) => [t.id, t]))("%s", (id, topic) => {
    const r = rng.create("draw-" + id);
    for (let i = 0; i < 25; i++) {
      for (const spec of staffSpecs(topic.questions(r))) {
        const host = document.createElement("div");
        try {
          N.render(host, spec);
        } catch (err) {
          throw new Error(`${id} #${i}: ${err.message}\n${JSON.stringify(spec)}`);
        }
        expect(host.querySelector("svg .vf-stave"), id).toBeTruthy();
      }
    }
  });
});

describe("notation - ornaments, grace notes, marks and bar accidentals", () => {
  const glyphs = (host) => [...host.querySelectorAll("text")].map((t) => t.textContent.codePointAt(0));
  const FLAT = 0xe260, NATURAL = 0xe261;

  it("describes signs by how they look, not by name", () => {
    const text = N.describe({ clef: "treble", notes: [
      timed("C", 0, 5, { ornament: "lowerMordent" }), timed("D", 0, 5, { grace: { note: sp("C", 0, 5), slash: true } }),
      timed("E", 0, 5, { mark: true }),
    ] });
    expect(text).toBe("Treble clef. Notes: C5 with a short zigzag with a vertical stroke above, "
      + "small grace note C5 with a stroke through its stem, then D5, E5 (marked).");
  });

  it("draws ornament signs, grace notes and marks", () => {
    const { count } = draw({ clef: "treble", notes: [
      timed("C", 0, 5, { ornament: "trill" }), timed("C", 0, 5, { ornament: "turn", mark: true }),
      timed("C", 0, 5, { grace: { note: sp("B", 0, 4), slash: true } }),
    ] });
    expect(count(".vf-ornament")).toBe(2);
    expect(count(".vf-annotation")).toBe(1);
    expect(count(".vf-stavenote")).toBe(4); // the grace note is a stave note too
  });

  it("'bar' carries an accidental to the bar line and cancels it with a natural", () => {
    const { host } = draw({ clef: "treble", accidentals: "bar", barlines: [2], notes: [
      sp("E", -1, 4), sp("E", 0, 4), sp("E", 0, 4), sp("E", -1, 4), sp("E", -1, 4),
    ] });
    expect(glyphs(host).filter((g) => g === FLAT || g === NATURAL)).toEqual([FLAT, NATURAL, FLAT]);
  });
});
