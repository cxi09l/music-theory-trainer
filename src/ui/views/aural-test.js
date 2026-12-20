/* ui/views/aural-test.js - a grade's aural tests sat as a practical exam
 * gives them.
 *
 * The landing page sets the tests apart from Aural practice, picks the grade,
 * lists that grade's tests and lists past results. A sitting shows the tests
 * from content/aural/exam.js one part at a time, in order and with no way
 * back, as an examiner gives them. Each part's music plays only as often as
 * the specification allows; a further hearing or attempt, where it allows
 * one, is asked for and counted. Sung, clapped and tapped answers are taken
 * once without showing how they went, and nothing is marked until the end.
 * The result (core/aural-test.js) is stored with store.recordAuralTest and
 * reviewed part by part.
 *
 * The sitting is saved under its own resume key after every answer and before
 * every hearing, so a reload carries on with the hearings already spent.
 *
 * Routed as `#aural-test`; `{ resume: true }` carries on the saved sitting and
 * `{ review: i }` opens past result i (newest first).
 *
 * Default export: the module's API object.
 */
import auralTest from "../../core/aural-test.js";
import audioInput from "../../audio-input.js";
import modes from "../quiz/answer-modes.js";
import leadIn from "../quiz/lead-in.js";
import "../quiz/mic-sequence.js";
import "../quiz/multi-echo.js";
import "../quiz/clap.js";
import "../quiz/pulse-tap.js";
import "../quiz/describe.js";
import describe from "../../content/aural/describe.js";

const { AGAIN } = auralTest;
const gradeName = (g) => (g === 0 ? "Initial Grade" : `Grade ${g}`);
const CATEGORY_TITLES = { listening: "Listening", performing: "Singing, clapping and tapping", describing: "Describing the music" };

const isValidSitting = (s, exam) => !!(s && Number.isFinite(s.seed) && Number.isInteger(s.grade) && exam.TESTS[s.grade]
  && Number.isFinite(s.startedAt) && Number.isInteger(s.at) && s.at >= 0
  && Array.isArray(s.responses) && Array.isArray(s.chances));

function screensOf(tests) {
  const out = [];
  tests.forEach((t, ti) => t.parts.forEach((p, pi) => out.push({ ti, pi, test: t, part: p })));
  return out;
}

// What a part's rules allow, in a few words, for the landing page's list.
function rulesText(part) {
  const plays = part.plays === 0 ? "asked about the music just heard" : `played ${part.plays === 1 ? "once" : "twice"}`;
  const again = { [AGAIN.REPLAY]: "one more hearing if needed", [AGAIN.ATTEMPT]: "a second attempt if needed" }[part.again];
  return [plays, again, part.prepare ? "time to prepare" : ""].filter(Boolean).join(", ");
}

const performedItem = (q) => !!q.micTask;
// Modes that play the music themselves while the answer is taken.
const playsItself = (q) => !!q.micTask && (q.micTask.type === "pulse" || q.micTask.type === "multiEcho");
// Modes that play the music and then listen, so the last hearing comes with
// the answer.
const listensAfter = (q) => !!q.micTask && Number.isFinite(q.micTask.autoPlayAndRespondMs);

function render(main, ctx, arg) {
  const C = ctx.C;
  const exam = ctx.content.auralExam;
  const slot = ctx.auralTestResume;
  let teardown = null;
  const stop = () => { if (teardown) { teardown(); teardown = null; } };

  const saved = arg && arg.resume ? savedSitting(ctx) : null;
  const past = arg && Number.isInteger(arg.review) ? ctx.store.get().auralTests[arg.review] : null;
  if (saved) sit(saved);
  else if (past) review(past);
  else landing();
  return stop;

  function show(view) {
    stop();
    C.clear(main);
    main.appendChild(view);
    const h = view.querySelector("h1");
    if (h) C.focus(h);
  }

  // --- Landing -------------------------------------------------------------

  function landing() {
    const grades = exam.grades();
    const wanted = ctx.store.settings().grade;
    let grade = grades.includes(wanted) ? wanted : grades[grades.length - 1];

    const view = C.el(`
      <div class="view aural-test-view">
        <header class="page-heading">
          <p class="eyebrow">Exam practice</p>
          <h1 tabindex="-1">Aural tests</h1>
          <p>A grade's aural tests in the order and form a practical exam gives them, marked at the end.</p>
        </header>
        <div class="mock-compare">
          <div class="card"><h2 class="card-title">Aural practice</h2><ul>
            <li>One skill at a time, as often as you like.</li>
            <li>Replay the music and retry as much as you want.</li>
            <li>Each answer is marked and explained straight away, and shapes what comes up next.</li>
          </ul></div>
          <div class="card mock-compare-mock"><h2 class="card-title">Aural tests</h2><ul>
            <li>Every test for the grade, in order, with no going back.</li>
            <li>The music plays only as often as the exam allows. A further hearing or attempt, where the exam allows one, is yours to ask for and is noted.</li>
            <li>Singing and clapping are taken once, without showing how they went.</li>
            <li>An estimated mark out of ${auralTest.TOTAL_MARKS} at the end, with the exam's result bands.</li>
            <li>The result is kept on its own and never changes your Aural practice.</li>
          </ul></div>
        </div>
        <div id="aural-test-resume"></div>
        <div class="card start-card mock-start">
          <p class="muted mock-label">Grade</p>
          <div class="grade-picker mock-grades" role="group" aria-label="Grade of the tests"></div>
          <div class="aural-test-rules"></div>
          <p class="muted aural-test-mic">Singing and clapping use the microphone. Without one, you report how each went yourself.</p>
          <div class="start-action"></div>
        </div>
        <div id="aural-test-history"></div>
      </div>`);

    view.prepend(C.button("← Exams", () => ctx.router.navigate("exams"), { className: "ghost back-link", ariaLabel: "Back to Exams" }));
    const gradeRow = view.querySelector(".mock-grades");
    const rules = view.querySelector(".aural-test-rules");
    grades.forEach((g) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "grade-pick";
      b.dataset.value = String(g);
      b.textContent = g === 0 ? "Initial" : String(g);
      b.setAttribute("aria-label", gradeName(g));
      b.addEventListener("click", () => { grade = g; paint(); });
      gradeRow.appendChild(b);
    });
    function paint() {
      gradeRow.querySelectorAll("button").forEach((b) => {
        const on = Number(b.dataset.value) === grade;
        b.classList.toggle("on", on);
        b.setAttribute("aria-pressed", String(on));
      });
      const { tests } = exam.build(grade, 1);
      rules.innerHTML = `<p class="muted">${gradeName(grade)}: ${tests.length} tests.</p><ol class="aural-test-list">`
        + tests.map((t) => `<li><b>Test ${t.id}: ${t.title}.</b> `
          + t.parts.map((p) => `${p.task} (${rulesText(p)})`).join("; ") + ".</li>").join("") + "</ol>";
    }
    paint();
    view.querySelector(".start-action").appendChild(C.button("Start the tests", () => {
      slot.clear(ctx.resumeStore);
      start(grade, ctx.seed);
    }));

    const sitting = savedSitting(ctx);
    if (sitting) view.querySelector("#aural-test-resume").appendChild(resumePanel(ctx, sitting, () => sit(sitting)));

    const records = ctx.store.get().auralTests;
    if (records.length) {
      const card = C.el(`<div class="card"><h2 class="card-title">Past results</h2><div class="breakdown"></div></div>`);
      const list = card.querySelector(".breakdown");
      records.forEach((rec, i) => {
        const when = rec.finishedAt ? new Date(rec.finishedAt).toLocaleDateString() : "";
        const row = C.el(`<div class="breakdown-row mock-past">`
          + `<span class="breakdown-title">${gradeName(rec.grade)} · ${rec.band}${when ? " · " + C.escapeHtml(when) : ""}</span>`
          + `<span class="breakdown-score">${rec.mark}/${auralTest.TOTAL_MARKS}</span></div>`);
        const actions = C.el(`<span class="mock-past-actions"></span>`);
        actions.appendChild(C.button("Review", () => review(rec), { className: "ghost", ariaLabel: `Review ${gradeName(rec.grade)} result ${i + 1}` }));
        row.appendChild(actions);
        list.appendChild(row);
      });
      view.querySelector("#aural-test-history").appendChild(card);
    }
    show(view);
  }

  // --- Sitting -------------------------------------------------------------

  function start(grade, seed) {
    const built = exam.build(grade, seed);
    sit({ seed: built.seed, corpus: ctx.excerpts.version(), grade, startedAt: ctx.now(), at: 0, responses: [], chances: [] }, built.tests);
  }

  function sit(sitting, built) {
    const tests = built || exam.build(sitting.grade, sitting.seed).tests;
    const screens = screensOf(tests);
    if (sitting.at > screens.length) { slot.clear(ctx.resumeStore); landing(); return; }
    const responses = tests.map((t, ti) => t.parts.map((p, pi) => p.items.map((q, ii) => {
      const r = sitting.responses[ti] && sitting.responses[ti][pi] && sitting.responses[ti][pi][ii];
      if (!r || !Number.isFinite(r.credit)) return null;
      const kept = { given: String(r.given == null ? "" : r.given), credit: r.credit, self: !!r.self };
      return r.picks && typeof r.picks === "object" ? Object.assign(kept, { picks: r.picks }) : kept;
    })));
    const chances = tests.map((t, ti) => t.parts.map((p, pi) => {
      const c = sitting.chances[ti] && sitting.chances[ti][pi];
      return { plays: c && Number.isInteger(c.plays) ? c.plays : 0, again: !!(c && c.again) };
    }));
    let at = sitting.at;
    let leave = null;

    stop();
    teardown = () => { if (leave) { leave(); leave = null; } };

    function save() {
      slot.save(Object.assign({}, sitting, { savedAt: ctx.now(), at, responses, chances }), ctx.resumeStore);
    }

    function finish() {
      stop();
      if (ctx.audio && ctx.audio.cancel) ctx.audio.cancel();
      slot.clear(ctx.resumeStore);
      const rec = auralTest.record(Object.assign({}, sitting, { finishedAt: ctx.now() }), tests, responses, chances);
      review(ctx.store.recordAuralTest(rec) || rec, true);
    }

    function next() {
      at += 1;
      save();
      if (at >= screens.length) finish(); else paint();
    }

    function paint() {
      if (leave) { leave(); leave = null; }
      if (ctx.audio && ctx.audio.cancel) ctx.audio.cancel();
      const shown = partScreen(screens[at]);
      leave = shown.cleanup;
      C.clear(main);
      main.appendChild(shown.view);
      C.focus(shown.view.querySelector("h1"));
    }

    function partScreen({ ti, pi, test, part }) {
      const used = chances[ti][pi];
      // Each phrase of a set of echoes is a playing of its own.
      const phrases = part.items.reduce((n, q) => n + (q.micTask && q.micTask.phrases ? q.micTask.phrases.length : 1), 0);
      const allowed = () => part.plays * phrases + (used.again ? 1 : 0);
      const left = () => Math.max(0, allowed() - used.plays);
      const stops = [];
      const view = C.el(`<div class="view mock-sitting aural-test-sitting"></div>`);
      const where = `Test ${test.id}${test.parts.length > 1 ? `, part ${pi + 1} of ${test.parts.length}` : ""}`;
      view.appendChild(C.el(`<div class="mock-bar"><span class="mock-where"><b>${gradeName(sitting.grade)} aural</b> · ${where}</span>`
        + `<span class="muted">${at + 1} of ${screens.length}</span></div>`));
      view.appendChild(C.el(`<header class="page-heading"><p class="eyebrow">Test ${test.id}: ${test.title}</p>`
        + `<h1 tabindex="-1">${part.task}</h1></header>`));
      if (part.features) {
        view.appendChild(C.el(`<p class="why-box aural-test-features" role="note">The questions will be about `
          + `<b>${part.features.map((f) => exam.FEATURE_NAMES[f].toLowerCase()).join("</b> and then <b>")}</b>.</p>`));
      }
      if (part.prepare) {
        view.appendChild(C.el(`<p class="why-box" role="note">Take a moment to look the music over, and try it aloud if you like, before you sing it for the examiner.</p>`));
      }

      // Every playing of the part's music goes through here, so a hearing is
      // counted and saved before it sounds. The lead comes before the first,
      // and { leadMs } tells a mode that listens afterwards to wait for it.
      function hear(play) {
        if (left() <= 0) return null;
        const first = used.plays === 0;
        used.plays += 1;
        save();
        paintHearings();
        const leadMs = first && part.lead && lead ? leadIn.play(ctx.audio, lead) : 0;
        if (leadMs) ctx.audio.after(play, leadMs); else play();
        return { leadMs };
      }
      const lead = part.items.map((q) => q.lead).find(Boolean);
      const audioOf = (q) => (q.micTask ? q.audio : part.audio);

      const hearingsEl = C.el(`<p class="aural-test-hearings muted" aria-live="polite"></p>`);
      const playBtn = C.button("▶ Play", () => {
        const q = part.items[0];
        const play = audioOf(q);
        if (play) hear(() => play());
      });
      const againBtn = part.again === AGAIN.REPLAY ? C.button("Ask to hear it again", () => {
        used.again = true;
        save();
        paintHearings();
        C.announce("One more hearing allowed.");
      }, { className: "ghost" }) : null;
      const answerPlays = part.items.some(listensAfter) && audioInput.isAvailable();
      function paintHearings() {
        const n = left();
        hearingsEl.textContent = n ? `${n} ${n === 1 ? "hearing" : "hearings"} left${answerPlays ? ", the last as you answer" : ""}.` : "No hearings left.";
        playBtn.disabled = n <= (answerPlays ? 1 : 0);
        if (againBtn) againBtn.hidden = used.again || n > 0;
      }
      const offerPlay = part.plays > 0 && !part.items.some(playsItself) && part.items.some(audioOf);
      if (offerPlay) {
        const row = C.el(`<div class="button-row aural-test-play"></div>`);
        row.appendChild(playBtn);
        if (againBtn) row.appendChild(againBtn);
        row.appendChild(hearingsEl);
        view.appendChild(row);
      }

      part.items.forEach((q, ii) => {
        let area = choiceArea;
        if (performedItem(q)) area = performedArea;
        else if (q.describe) area = describeArea;
        view.appendChild(area(q, ii));
      });

      function respond(ii, r) {
        responses[ti][pi][ii] = r;
        save();
      }

      function choiceArea(q, ii) {
        const box = C.el(`<div class="aural-test-item"></div>`);
        const prompt = C.el(`<div class="quiz-prompt"></div>`);
        prompt.innerHTML = q.prompt;
        box.appendChild(prompt);
        const current = responses[ti][pi][ii];
        const buttons = modes.choiceButtons(box, C, q.choices, (choice, b) => select(b));
        const mark = (picked) => buttons.forEach((b) => {
          b.classList.toggle("selected", b === picked);
          b.setAttribute("aria-pressed", String(b === picked));
        });
        function select(b) {
          mark(b);
          respond(ii, auralTest.chose(q, b._choice));
        }
        buttons.forEach((b) => b.classList.add("mock-choice"));
        mark(buttons.find((b) => current && b._choice === current.given) || null);
        if (part.items.length === 1) stops.push(modes.numberKeys(buttons, select));
        return box;
      }

      // Nothing is marked until the end, so each change is kept as it reads.
      function describeArea(q, ii) {
        const box = C.el(`<div class="aural-test-item"></div>`);
        const prompt = C.el(`<div class="quiz-prompt"></div>`);
        prompt.innerHTML = q.prompt;
        box.appendChild(prompt);
        const current = responses[ti][pi][ii];
        const stopMode = modes.forQuestion(q).render(box, q, C, ctx, (picks) => {
          const marked = describe.mark(q.describe, picks);
          respond(ii, auralTest.described(marked, describe.summary(marked), picks));
        }, null,
          { quiet: true, saved: current && current.picks });
        stops.push(stopMode);
        return box;
      }

      // The microphone panel, with a self-report under it for when the
      // microphone cannot take the answer.
      function performedArea(q, ii) {
        const box = C.el(`<div class="aural-test-item"></div>`);
        const prompt = C.el(`<div class="quiz-prompt"></div>`);
        prompt.innerHTML = q.prompt;
        box.appendChild(prompt);
        const host = C.el(`<div></div>`);
        box.appendChild(host);
        const status = C.el(`<p class="muted aural-test-taken" aria-live="polite"></p>`);
        box.appendChild(status);
        const self = C.el(`<details class="aural-test-self"><summary>Report how it went yourself</summary></details>`);
        modes.choiceButtons(self, C, q.choices, (choice) => {
          respond(ii, auralTest.selfReported(q, choice));
          taken();
        });
        box.appendChild(self);

        let stopMode = null;
        function mount() {
          if (stopMode) stopMode();
          C.clear(host);
          stopMode = modes.forQuestion(q).render(host, limited(q), C, ctx, (detected, detail, quality) => {
            respond(ii, auralTest.performed(q, detected, detail, quality));
            taken();
          }, null, { quiet: true });
        }
        function taken() {
          status.textContent = "Answer recorded.";
          self.hidden = true;
          if (part.again === AGAIN.ATTEMPT && !used.again) {
            const ask = C.button("Ask for a second attempt", () => {
              used.again = true;
              save();
              ask.remove();
              status.textContent = "";
              self.hidden = false;
              paintHearings();
              mount();
            }, { className: "ghost aural-test-again" });
            status.appendChild(document.createTextNode(" "));
            status.appendChild(ask);
          }
        }
        if (responses[ti][pi][ii]) {
          host.appendChild(C.el(`<p class="muted">Your answer here is recorded.</p>`));
          taken();
        } else mount();
        stops.push(() => { if (stopMode) stopMode(); });
        return box;
      }

      // The question as its answer mode sees it, with its music played
      // through hear().
      function limited(q) {
        const out = Object.assign({}, q);
        if (q.audio) out.audio = () => hear(() => q.audio());
        if (q.micTask && q.micTask.phrases) {
          out.micTask = Object.assign({}, q.micTask, {
            phrases: q.micTask.phrases.map((ph) => Object.assign({}, ph, { audioFn: () => hear(() => ph.audioFn()) })),
          });
        }
        return out;
      }

      paintHearings();
      const nav = C.el(`<div class="button-row mock-nav"></div>`);
      nav.appendChild(C.button(at === screens.length - 1 ? "Finish the tests" : "Next →", next, { className: "mock-next" }));
      view.appendChild(nav);
      return { view, cleanup: () => stops.forEach((f) => { try { f(); } catch { /* ok */ } }) };
    }

    if (at >= screens.length) { finish(); return; }
    save();
    paint();
  }

  // --- Review --------------------------------------------------------------

  function review(rec, justFinished) {
    const band = auralTest.bandOf(rec.mark);
    const view = C.el(`<div class="view mock-review"></div>`);
    const bands = `<p class="mock-bands">${auralTest.BANDS.map((b) => {
      const text = `${b.name} ${b.min}-${b.max}`;
      return b.name === band.name ? `<b>${text}</b>` : text;
    }).join(" · ")}</p>`;
    view.appendChild(C.el(`
      <div class="card finish-card">
        <div class="finish-score"><b>${rec.mark}</b><span>/ ${auralTest.TOTAL_MARKS}</span></div>
        <h1 tabindex="-1" class="mock-review-title">${gradeName(rec.grade)} aural: ${band.name}</h1>
        ${bands}
        <p class="muted mock-review-note">An estimate only: examiners mark the aural tests as a whole, and a further hearing or attempt may lower the mark. Each test counts equally here. This result is kept apart from your Aural practice.</p>
      </div>`));

    const cats = C.el(`<div class="card"><h2 class="card-title">By kind of task</h2><div class="breakdown"></div></div>`);
    auralTest.CATEGORIES.forEach((c) => {
      const [earned, total] = rec.categories[c];
      if (total) cats.querySelector(".breakdown").appendChild(C.scoreRow(CATEGORY_TITLES[c], Math.round(earned * 10) / 10, total));
    });
    view.appendChild(cats);

    const list = C.el(`<div class="card"><h2 class="card-title">Your answers</h2></div>`);
    rec.items.forEach((it) => list.appendChild(reviewItem(it)));
    view.appendChild(list);

    const row = C.el(`<div class="button-row"></div>`);
    row.appendChild(C.button("Aural tests", landing));
    row.appendChild(C.button("Aural practice", () => ctx.router.navigate("aural"), { className: "ghost" }));
    view.appendChild(row);
    show(view);
    if (justFinished) C.announce(`Tests finished. Estimated mark ${rec.mark} out of ${auralTest.TOTAL_MARKS}: ${band.name}.`, true);
  }

  function reviewItem(it) {
    const right = it.credit >= 1;
    const chancesText = [it.plays ? `heard ${it.plays === 1 ? "once" : `${it.plays} times`}` : "", it.again ? "further chance used" : "", it.self ? "self-reported" : ""]
      .filter(Boolean).join(", ");
    const box = C.el(`<section class="mock-item ${right ? "ok" : "bad"}"></section>`);
    box.appendChild(C.el(`<h3 class="mock-item-head"><span>Test ${C.escapeHtml(it.test)} · ${C.escapeHtml(it.task)}</span>`
      + `<span class="breakdown-score">${Math.round(it.credit * 100)}%</span></h3>`));
    box.appendChild(C.el(`<p class="mock-item-prompt">${C.escapeHtml(it.prompt)}</p>`));
    box.appendChild(C.el(`<p class="mock-part-answer"><span aria-hidden="true">${right ? "✓" : "✗"}</span>`
      + `<span class="sr-only">${right ? "Right." : "Not right."}</span> Your answer: ${it.given == null ? "<span class=\"muted\">(none)</span>" : C.escapeHtml(it.given)}`
      + `${right ? "" : ` · Answer: <b>${C.escapeHtml(it.answer)}</b>`}</p>`));
    if (chancesText) box.appendChild(C.el(`<p class="muted aural-test-chances">${chancesText}</p>`));
    const found = ctx.topics.locate(ctx.content, it.topicId, { quizable: true });
    if (!right && found) {
      const objective = (found.topic.objectives || []).find((o) => o.id === it.objectiveId);
      if (objective) {
        const study = C.el(`<div class="mock-study"></div>`);
        study.appendChild(C.button(`Practise: ${objective.title}`, () => ctx.router.navigate("quiz", {
          single: Object.assign({}, found.topic, { scheduledObjectiveId: objective.id, scheduledObjective: objective }),
        }), { className: "ghost" }));
        box.appendChild(study);
      }
    }
    return box;
  }
}

/** A panel offering to carry on the saved sitting `saved`. */
function resumePanel(ctx, saved, onResume) {
  const C = ctx.C;
  const panel = C.resumeBox("Carry on your aural tests", `${gradeName(saved.grade)} · part ${saved.at + 1}.`, [
    ["Carry on", onResume],
    ["Abandon", () => { ctx.auralTestResume.clear(ctx.resumeStore); panel.remove(); }, "ghost"],
  ]);
  panel.classList.add("mock-resume");
  return panel;
}

/** "Grade 4: 14/18, Merit" for the newest finished sitting, or null before the first. */
function lastResult(ctx) {
  const rec = ctx.store.get().auralTests[0];
  return rec ? `${gradeName(rec.grade)}: ${rec.mark}/${auralTest.TOTAL_MARKS}, ${rec.band}` : null;
}

/** The saved sitting, or null when there is none worth carrying on. */
function savedSitting(ctx) {
  const saved = ctx.auralTestResume.load(ctx.resumeStore, ctx.now());
  return isValidSitting(saved, ctx.content.auralExam) && saved.corpus === ctx.excerpts.version() ? saved : null;
}

const api = { render, resumePanel, savedSitting, lastResult };

export default api;
