/* ui/views/mock.js - mock papers under exam conditions.
 *
 * The landing page sets a mock apart from practice before it starts, picks
 * the grade and an optional time limit, and lists past attempts. A sitting
 * asks the paper from core/mock.js one question at a time and marks nothing
 * until the paper is handed in; the result is then stored with
 * store.recordMock and reviewed question by question.
 *
 * The sitting is saved after every answer under its own resume key, so a
 * reload carries on at the next unanswered question without showing or
 * counting an answer twice. An extract set interrupted part-way starts again
 * from its first part.
 *
 * Routed as `#mock`; `{ resume: true }` carries on the saved sitting and
 * `{ review: i }` opens past attempt i (newest first).
 *
 * Default export: the module's API object.
 */
import mock from "../../core/mock.js";
import modes from "../quiz/answer-modes.js";
import "../quiz/build.js";

const { stripTags } = modes;
const BLANK = "(left blank)";

const limitLabel = (minutes) => (minutes ? `${minutes} minutes` : "No limit");

const isValidSitting = (s) => !!(s && Number.isFinite(s.seed) && Number.isInteger(s.grade)
  && Number.isFinite(s.startedAt) && mock.TIME_LIMITS.includes(s.limitMin)
  && Number.isInteger(s.total) && Number.isInteger(s.idx) && s.idx >= 0 && Array.isArray(s.responses));

const deadlineOf = (sitting) => (sitting.limitMin ? sitting.startedAt + sitting.limitMin * 60000 : null);

function minutesAndSeconds(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

function render(main, ctx, arg) {
  const C = ctx.C;
  const slot = ctx.mockResume;
  let teardown = null;
  const stop = () => { if (teardown) { teardown(); teardown = null; } };

  const saved = arg && arg.resume ? savedSitting(ctx) : null;
  const past = arg && Number.isInteger(arg.review) ? ctx.store.get().mocks[arg.review] : null;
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
    const grades = mock.grades(ctx.content);
    const wanted = ctx.store.settings().grade;
    let grade = grades.includes(wanted) ? wanted : grades.filter((g) => g <= wanted).pop() || grades[0];
    let limitMin = 0;
    const marksFor = new Map();

    const view = C.el(`
      <div class="view mock-view">
        <header class="page-heading">
          <p class="eyebrow">Exam practice</p>
          <h1 tabindex="-1">Mock paper</h1>
          <p>One sitting of a grade's written theory, answered the way an exam is.</p>
        </header>
        <div class="mock-compare">
          <div class="card"><h2 class="card-title">Practice</h2><ul>
            <li>Marks each answer straight away and explains it.</li>
            <li>"I don't know" shows you how.</li>
            <li>Every answer shapes what comes up next.</li>
          </ul></div>
          <div class="card mock-compare-mock"><h2 class="card-title">Mock paper</h2><ul>
            <li>Nothing is marked until you hand the paper in.</li>
            <li>One answer per question, with no going back.</li>
            <li>The result is kept on its own and never changes your practice.</li>
          </ul></div>
        </div>
        <div id="mock-resume"></div>
        <div class="card start-card mock-start">
          <p class="muted mock-label">Grade</p>
          <div class="grade-picker mock-grades" role="group" aria-label="Grade of the paper"></div>
          <p class="muted mock-label">Time limit</p>
          <div class="seg mock-limits" role="group" aria-label="Time limit"></div>
          <p class="muted mock-paper-size"></p>
          <div class="start-action"></div>
        </div>
        <div id="mock-history"></div>
      </div>`);

    const gradeRow = view.querySelector(".mock-grades");
    const limitRow = view.querySelector(".mock-limits");
    const size = view.querySelector(".mock-paper-size");
    const markPressed = (row, current) => row.querySelectorAll("button").forEach((b) => {
      const on = Number(b.dataset.value) === current;
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", String(on));
    });
    function paint() {
      markPressed(gradeRow, grade);
      markPressed(limitRow, limitMin);
      if (!marksFor.has(grade)) marksFor.set(grade, mock.score(mock.paper(ctx.content, grade, 0), []).marks);
      size.textContent = `Grade ${grade}: ${mock.SECTIONS.length} sections and a set of questions on a printed extract, ${marksFor.get(grade)} marks.`;
    }
    const option = (row, value, label, className, onPick) => {
      const b = document.createElement("button");
      b.type = "button";
      if (className) b.className = className;
      b.dataset.value = String(value);
      b.textContent = label;
      b.addEventListener("click", () => { onPick(value); paint(); });
      row.appendChild(b);
      return b;
    };
    grades.forEach((g) => option(gradeRow, g, String(g), "grade-pick", (v) => { grade = v; }).setAttribute("aria-label", "Grade " + g));
    mock.TIME_LIMITS.forEach((m) => option(limitRow, m, limitLabel(m), "", (v) => { limitMin = v; }));
    paint();
    view.querySelector(".start-action").appendChild(C.button("Start the paper", () => {
      slot.clear(ctx.resumeStore);
      start(grade, ctx.seed, limitMin);
    }));

    const sitting = savedSitting(ctx);
    if (sitting) view.querySelector("#mock-resume").appendChild(resumePanel(ctx, sitting, () => sit(sitting)));

    const records = ctx.store.get().mocks;
    if (records.length) {
      const card = C.el(`<div class="card"><h2 class="card-title">Past papers</h2><div class="breakdown"></div></div>`);
      const list = card.querySelector(".breakdown");
      records.forEach((rec, i) => {
        const when = rec.finishedAt ? new Date(rec.finishedAt).toLocaleDateString() : "";
        const row = C.el(`<div class="breakdown-row mock-past">`
          + `<span class="breakdown-mark" aria-hidden="true">${percent(rec)}%</span>`
          + `<span class="breakdown-title">Grade ${rec.grade}${when ? " · " + C.escapeHtml(when) : ""}</span>`
          + `<span class="breakdown-score">${rec.earned}/${rec.marks}</span></div>`);
        const actions = C.el(`<span class="mock-past-actions"></span>`);
        actions.appendChild(C.button("Review", () => review(rec), { className: "ghost", ariaLabel: `Review Grade ${rec.grade} paper ${i + 1}` }));
        actions.appendChild(C.button("Sit again", () => start(rec.grade, rec.seed, rec.limitMin), { className: "ghost", ariaLabel: `Sit Grade ${rec.grade} paper ${i + 1} again` }));
        row.appendChild(actions);
        list.appendChild(row);
      });
      view.querySelector("#mock-history").appendChild(card);
    }
    show(view);
  }

  // --- Sitting -------------------------------------------------------------

  function start(grade, seed, limitMin) {
    const p = mock.paper(ctx.content, grade, seed);
    if (!p) { landing(); return; }
    sit({ seed: p.seed, corpus: ctx.excerpts.version(), grade, limitMin: mock.TIME_LIMITS.includes(limitMin) ? limitMin : 0, startedAt: ctx.now(), total: p.items.length, idx: 0, responses: [] }, p);
  }

  function sit(sitting, built) {
    const p = built || mock.paper(ctx.content, sitting.grade, sitting.seed);
    if (!p || p.items.length !== sitting.total) { slot.clear(ctx.resumeStore); landing(); return; }
    const responses = sitting.responses.slice(0, sitting.idx);
    const deadline = deadlineOf(sitting);
    let idx = Math.min(sitting.idx, p.items.length);
    let timer = null;
    let detachKeys = null;

    function save() {
      slot.save(Object.assign({}, sitting, { savedAt: ctx.now(), idx, responses }), ctx.resumeStore);
    }
    function cleanUpKeys() {
      if (detachKeys) { detachKeys(); detachKeys = null; }
    }
    function cleanUp() {
      cleanUpKeys();
      if (timer) { globalThis.clearInterval(timer); timer = null; }
    }
    const timeUp = () => deadline != null && ctx.now() >= deadline;

    function handIn(timedOut) {
      stop();
      slot.clear(ctx.resumeStore);
      const rec = mock.record(p, responses, {
        startedAt: sitting.startedAt, finishedAt: ctx.now(), limitMin: sitting.limitMin, timedOut,
      });
      ctx.store.recordMock(rec);
      review(ctx.store.get().mocks[0] || rec, p, true);
    }

    function commit(response) {
      responses[idx] = response;
      idx++;
      save();
      question();
    }

    // Choice buttons that select rather than answer: "Next" hands in the
    // selection, "Leave blank" hands in nothing.
    function pickOne(box, choices, nextLabel, onDone) {
      let picked = null;
      const buttons = modes.choiceButtons(box, C, choices, (choice, b) => select(b));
      buttons.forEach((b) => { b.classList.add("mock-choice"); b.setAttribute("aria-pressed", "false"); });
      const row = C.el(`<div class="button-row mock-actions"></div>`);
      const next = C.button(nextLabel, () => done(picked));
      next.disabled = true;
      row.appendChild(next);
      row.appendChild(C.button("Leave blank", () => done(null), { className: "ghost" }));
      box.appendChild(row);

      function select(b) {
        picked = b._choice;
        buttons.forEach((x) => {
          x.classList.toggle("selected", x === b);
          x.setAttribute("aria-pressed", String(x === b));
        });
        next.disabled = false;
      }
      function done(choice) {
        cleanUpKeys();
        buttons.concat([...row.querySelectorAll("button")]).forEach((b) => { b.disabled = true; });
        onDone(choice);
      }
      cleanUpKeys();
      detachKeys = modes.numberKeys(buttons, select);
    }

    function askExtract(view, q, nextLabel) {
      const parts = q.extract.parts;
      const picks = [];
      let box = null;
      const askPart = (k) => {
        if (box) box.remove();
        box = C.el(`<div class="extract-part" role="group" aria-label="Part ${k + 1} of ${parts.length}"></div>`);
        box.appendChild(C.el(`<p class="extract-count muted">Part ${k + 1} of ${parts.length}</p>`));
        const ask = C.el(`<div class="extract-ask" tabindex="-1"></div>`);
        ask.innerHTML = parts[k].prompt;
        box.appendChild(ask);
        view.insertBefore(box, view.querySelector(".mock-early"));
        const lastPart = k === parts.length - 1;
        pickOne(box, parts[k].choices, lastPart ? nextLabel : `Part ${k + 2} →`, (choice) => {
          picks.push(choice);
          if (!lastPart) { askPart(k + 1); C.focus(box.querySelector(".extract-ask")); return; }
          commit({ earned: picks.filter((c, i) => c === parts[i].answer).length, picks });
        });
      };
      askPart(0);
    }

    function question() {
      stop();
      cleanUp();
      if (timeUp()) { handIn(true); return; }
      if (idx >= p.items.length) { handIn(false); return; }
      const item = p.items[idx];
      const q = item.q;
      const nextLabel = idx === p.items.length - 1 ? "Hand in the paper" : "Next question →";
      const view = C.el(`<div class="view mock-sitting"></div>`);
      const bar = C.el(`
        <div class="mock-bar">
          <span class="mock-where"><b>Grade ${p.grade} mock</b> · Question ${idx + 1} of ${p.items.length} · ${mock.SECTION_TITLES[item.section]}</span>
          <span class="mock-timer" role="timer" aria-label="Time left"></span>
        </div>`);
      view.appendChild(bar);
      view.appendChild(C.el(`<h1 class="sr-only" tabindex="-1">Question ${idx + 1} of ${p.items.length}</h1>`));
      const prompt = C.el(`<div class="quiz-prompt" tabindex="-1"></div>`);
      prompt.innerHTML = q.prompt;
      if (q.a11yText) { prompt.setAttribute("aria-label", q.a11yText); prompt.setAttribute("role", "group"); }
      view.appendChild(prompt);
      const early = C.button("Hand in early", () => {
        if (early.dataset.armed) { handIn(false); return; }
        early.dataset.armed = "1";
        early.textContent = "Hand in now? Unanswered questions score nothing";
      }, { className: "ghost mock-early" });
      view.appendChild(early);

      let stopBuild = null;
      if (q.extract) {
        askExtract(view, q, nextLabel);
      } else if (q.buildTask) {
        const panel = C.el(`<div></div>`);
        view.insertBefore(panel, early);
        stopBuild = modes.byId("build").render(panel, q, C, ctx, (correct) => {
          commit({ earned: correct ? 1 : 0, picks: [mock.ON_STAFF] });
        }, null, { quiet: true });
        const row = C.el(`<div class="button-row mock-actions"></div>`);
        row.appendChild(C.button("Leave blank", () => commit({ earned: 0, picks: [null] }), { className: "ghost" }));
        panel.appendChild(row);
      } else {
        const box = C.el(`<div></div>`);
        view.insertBefore(box, early);
        pickOne(box, q.choices, nextLabel, (choice) => commit({ earned: choice === q.answer ? 1 : 0, picks: [choice] }));
      }

      C.clear(main);
      main.appendChild(view);
      C.focus(prompt);
      teardown = () => { cleanUp(); if (stopBuild) stopBuild(); };

      const clock = bar.querySelector(".mock-timer");
      if (deadline == null) {
        clock.textContent = "No time limit";
        return;
      }
      const tick = () => {
        if (timeUp()) { handIn(true); return; }
        clock.textContent = `${minutesAndSeconds(deadline - ctx.now())} left`;
      };
      tick();
      timer = globalThis.setInterval(tick, 1000);
    }

    save();
    question();
  }

  // --- Review --------------------------------------------------------------

  function review(rec, built, justFinished) {
    const p = built || mock.paper(ctx.content, rec.grade, rec.seed);
    const full = mock.matches(p, rec);
    const view = C.el(`<div class="view mock-review"></div>`);
    const taken = rec.startedAt != null && rec.finishedAt != null
      ? ` in ${Math.max(1, Math.round((rec.finishedAt - rec.startedAt) / 60000))} min` : "";
    const timing = rec.timedOut ? "Time ran out, so the paper was handed in as it stood." : `Handed in${taken}.`;
    view.appendChild(C.el(`
      <div class="card finish-card">
        <div class="finish-score"><b>${rec.earned}</b><span>/ ${rec.marks}</span></div>
        <h1 tabindex="-1" class="mock-review-title">Grade ${rec.grade} mock paper: ${percent(rec)}%</h1>
        <p class="muted mock-review-note">${timing} This result is kept apart from your practice.</p>
      </div>`));

    if (full) {
      const card = C.el(`<div class="card"><h2 class="card-title">By section</h2><div class="breakdown"></div></div>`);
      mock.score(p, rec.items).sections.forEach((s) => card.querySelector(".breakdown").appendChild(C.scoreRow(s.title, s.earned, s.marks)));
      view.appendChild(card);
    }

    const list = C.el(`<div class="card"><h2 class="card-title">Your answers</h2></div>`);
    if (!full) {
      list.appendChild(C.el(`<p class="muted">The questions have changed since this paper was sat, so only the answers are shown.</p>`));
    }
    rec.items.forEach((stored, i) => list.appendChild(reviewItem(i, stored, full ? p.items[i].q : null)));
    view.appendChild(list);

    const row = C.el(`<div class="button-row"></div>`);
    row.appendChild(C.button("Sit this paper again", () => start(rec.grade, rec.seed, rec.limitMin)));
    row.appendChild(C.button("Mock papers", landing, { className: "ghost" }));
    row.appendChild(C.button("Back home", () => ctx.router.navigate("home"), { className: "ghost" }));
    view.appendChild(row);
    show(view);
    if (justFinished) C.announce(`Paper handed in. You scored ${rec.earned} out of ${rec.marks}.`, true);
  }

  // A pick is shown as markup only when it is one of the question's own
  // choices; anything else (a stored copy is untrusted) is shown as text.
  function shown(pick, choices) {
    if (pick == null) return `<span class="muted">${BLANK}</span>`;
    return (choices || []).includes(pick) ? pick : C.escapeHtml(stripTags(pick));
  }

  // `q` is the rebuilt question, or null when it no longer matches the record.
  function reviewItem(i, stored, q) {
    const found = ctx.topics.locate(ctx.content, stored.topicId, { quizable: true });
    const topic = found && found.topic;
    const objective = topic && (topic.objectives || []).find((o) => o.id === stored.objectiveId);
    const title = objective ? objective.title : stored.objectiveId;
    const box = C.el(`<section class="mock-item ${stored.earned === stored.marks ? "ok" : "bad"}"></section>`);
    box.appendChild(C.el(`<h3 class="mock-item-head"><span>Question ${i + 1} · ${C.escapeHtml(title)}</span>`
      + `<span class="breakdown-score">${stored.earned}/${stored.marks}</span></h3>`));
    if (q) {
      const prompt = C.el(`<div class="mock-item-prompt"></div>`);
      prompt.innerHTML = q.prompt;
      box.appendChild(prompt);
    }
    const parts = q && q.extract ? q.extract.parts : [q ? { choices: q.choices, explanation: q.explanation } : {}];
    const answers = q ? mock.answersOf(q) : stored.answers.map((a) => C.escapeHtml(stripTags(a)));
    answers.forEach((answer, k) => {
      const part = parts[k] || {};
      const pick = stored.picks[k];
      const right = answers.length === 1 ? stored.earned >= stored.marks : pick != null && pick === stored.answers[k];
      const line = C.el(`<div class="mock-part ${right ? "ok" : "bad"}"></div>`);
      if (q && q.extract) line.appendChild(C.el(`<p class="mock-part-ask"><b>${k + 1}.</b> ${part.prompt}</p>`));
      const yours = q && q.buildTask ? C.escapeHtml(stripTags(pick == null ? BLANK : pick)) : shown(pick, part.choices);
      line.appendChild(C.el(`<p class="mock-part-answer"><span aria-hidden="true">${right ? "✓" : "✗"}</span>`
        + `<span class="sr-only">${right ? "Right." : "Wrong."}</span> Your answer: ${yours}`
        + `${right ? "" : ` · Answer: <b>${answer}</b>`}</p>`));
      if (part.explanation) line.appendChild(C.el(`<div class="why-line">${part.explanation}</div>`));
      box.appendChild(line);
    });
    if (stored.earned < stored.marks && found) box.appendChild(studyLinks(found, objective));
    return box;
  }

  function studyLinks(found, objective) {
    const { topic } = found;
    const row = C.el(`<div class="mock-study"></div>`);
    if (found.curriculum === "written") {
      row.appendChild(C.button(`Lesson: ${topic.title}`, () => ctx.router.navigate("learn", topic.id), { className: "ghost" }));
    }
    if (objective) {
      row.appendChild(C.button(`Practise: ${objective.title}`, () => ctx.router.navigate("quiz", {
        single: Object.assign({}, topic, { scheduledObjectiveId: objective.id, scheduledObjective: objective }),
      }), { className: "ghost" }));
    }
    return row;
  }
}

function percent(rec) {
  return rec.marks ? Math.round(100 * rec.earned / rec.marks) : 0;
}

/** A panel offering to carry on the saved sitting `saved`. */
function resumePanel(ctx, saved, onResume) {
  const C = ctx.C;
  const deadline = deadlineOf(saved);
  const left = deadline != null ? ` · ${minutesAndSeconds(deadline - ctx.now())} left` : "";
  const panel = C.resumeBox("Carry on your mock paper", `Grade ${saved.grade} · question ${Math.min(saved.idx + 1, saved.total)} of ${saved.total}${left}.`, [
    ["Carry on", onResume],
    ["Abandon", () => { ctx.mockResume.clear(ctx.resumeStore); panel.remove(); }, "ghost"],
  ]);
  panel.classList.add("mock-resume");
  return panel;
}

/** The saved sitting, or null when there is none worth carrying on. */
function savedSitting(ctx) {
  const saved = ctx.mockResume.load(ctx.resumeStore, ctx.now());
  return isValidSitting(saved) && saved.corpus === ctx.excerpts.version() ? saved : null;
}

const api = { render, resumePanel, savedSitting };

export default api;
