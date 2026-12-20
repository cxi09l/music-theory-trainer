/* ui/views/mock.js - mock papers under exam conditions.
 *
 * The landing page sets a mock apart from practice before it starts, picks
 * the grade and whether to sit it to the exam's time limit, and lists past
 * attempts. A sitting shows the paper from core/mock.js a screen at a time,
 * one per question and one per extract part, with the time left on every
 * screen. The candidate moves back and forth, changes any answer, flags
 * screens to come back to, and opens an overview of every screen at any
 * time. The paper is handed in from the overview, after a confirmation, or
 * when the time runs out. Nothing is marked until then; the result is stored
 * with store.recordMock and reviewed question by question.
 *
 * A staff answer, once submitted, is not reopened in the editor: the editor
 * cannot be seeded with all a built answer may hold, such as a written key
 * signature or inserted notes. Coming back shows the question as answered,
 * with a fresh staff on request; the saved answer stands until a new one is
 * submitted.
 *
 * The sitting is saved after every change under its own resume key, with the
 * answers, the flags and the screen, so a reload carries on where it was.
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

const isValidSitting = (s) => !!(s && Number.isFinite(s.seed) && Number.isInteger(s.grade) && mock.BLUEPRINT[s.grade]
  && Number.isFinite(s.startedAt) && [0, mock.BLUEPRINT[s.grade].minutes].includes(s.limitMin)
  && Number.isInteger(s.total) && Number.isInteger(s.at) && s.at >= 0
  && Array.isArray(s.responses) && Array.isArray(s.flags));

const restored = (r) => (r && Array.isArray(r.picks) && Number.isInteger(r.earned)
  ? { picks: r.picks.map((x) => (typeof x === "string" ? x : null)), earned: r.earned } : null);

const deadlineOf = (sitting) => (sitting.limitMin ? sitting.startedAt + sitting.limitMin * 60000 : null);

function clockText(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const pad = (n) => String(n).padStart(2, "0");
  const h = Math.floor(total / 3600);
  const m = Math.floor(total / 60) % 60;
  return h ? `${h}:${pad(m)}:${pad(total % 60)}` : `${m}:${pad(total % 60)}`;
}

function durationText(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h ? `${h} hour${h === 1 ? "" : "s"}` : "", m ? `${m} minutes` : ""].filter(Boolean).join(" ");
}

const tenths = (x) => Math.round(x * 10) / 10;
const marksText = (x) => `${tenths(x)} mark${tenths(x) === 1 ? "" : "s"}`;
// "Question 14, part 3", or out of `count` questions "Question 14 of 14,
// part 3 of 10".
function screenLabel(s, count) {
  const of = (n) => (count ? ` of ${n}` : "");
  return `Question ${s.item + 1}${of(count)}${s.parts > 1 ? `, part ${s.part + 1}${of(s.parts)}` : ""}`;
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
    let timed = 1;

    const view = C.el(`
      <div class="view mock-view">
        <header class="page-heading">
          <p class="eyebrow">Exam practice</p>
          <h1 tabindex="-1">Mock papers</h1>
          <p>One sitting of a grade's written theory, set out and marked the way the online exam is.</p>
        </header>
        <div class="mock-compare">
          <div class="card"><h2 class="card-title">Practice</h2><ul>
            <li>Marks each answer straight away and explains it.</li>
            <li>"I don't know" shows you how.</li>
            <li>Every answer shapes what comes up next.</li>
          </ul></div>
          <div class="card mock-compare-mock"><h2 class="card-title">Mock papers</h2><ul>
            <li>Nothing is marked until you hand the paper in.</li>
            <li>Move back and forth, change any answer, and flag questions to come back to.</li>
            <li>Timed to the exam's limit, unless you choose untimed.</li>
            <li>Marked out of ${mock.TOTAL_MARKS} by section, with the exam's result bands.</li>
            <li>The result is kept on its own and never changes your practice.</li>
          </ul></div>
        </div>
        <div id="mock-resume"></div>
        <div class="card start-card mock-start">
          <p class="muted mock-label">Grade</p>
          <div class="grade-picker mock-grades" role="group" aria-label="Grade of the paper"></div>
          <p class="muted mock-label">Timing</p>
          <div class="seg mock-limits" role="group" aria-label="Timing"></div>
          <div class="mock-paper-size"></div>
          <div class="start-action"></div>
        </div>
        <div id="mock-history"></div>
      </div>`);

    view.prepend(C.button("← Exams", () => ctx.router.navigate("exams"), { className: "ghost back-link", ariaLabel: "Back to Exams" }));
    const gradeRow = view.querySelector(".mock-grades");
    const limitRow = view.querySelector(".mock-limits");
    const size = view.querySelector(".mock-paper-size");
    const markPressed = (row, current) => row.querySelectorAll("button").forEach((b) => {
      const on = Number(b.dataset.value) === current;
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", String(on));
    });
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
    const examTime = option(limitRow, 1, "", "", (v) => { timed = v; });
    option(limitRow, 0, "Untimed", "", (v) => { timed = v; });
    function paint() {
      const plan = mock.planOf(grade);
      markPressed(gradeRow, grade);
      markPressed(limitRow, timed);
      examTime.textContent = `Exam time, ${durationText(plan.minutes)}`;
      size.innerHTML = `<p class="muted">Grade ${grade}: ${plan.sections.length} sections, ${mock.TOTAL_MARKS} marks.</p>`
        + `<ul class="mock-sections">${plan.sections.map((s) => `<li><span>${s.title}</span><span>${s.marks}</span></li>`).join("")}</ul>`;
    }
    paint();
    view.querySelector(".start-action").appendChild(C.button("Start the paper", () => {
      slot.clear(ctx.resumeStore);
      start(grade, ctx.seed, !!timed);
    }));

    const sitting = savedSitting(ctx);
    if (sitting) view.querySelector("#mock-resume").appendChild(resumePanel(ctx, sitting, () => sit(sitting)));

    const records = ctx.store.get().mocks;
    if (records.length) {
      const card = C.el(`<div class="card"><h2 class="card-title">Past papers</h2><div class="breakdown"></div></div>`);
      const list = card.querySelector(".breakdown");
      records.forEach((rec, i) => {
        const when = rec.finishedAt ? new Date(rec.finishedAt).toLocaleDateString() : "";
        const band = mock.isBanded(rec) ? " · " + mock.bandOf(rec.grade, rec.earned).name : "";
        const row = C.el(`<div class="breakdown-row mock-past">`
          + `<span class="breakdown-mark" aria-hidden="true">${percent(rec)}%</span>`
          + `<span class="breakdown-title">Grade ${rec.grade}${band}${when ? " · " + C.escapeHtml(when) : ""}</span>`
          + `<span class="breakdown-score">${rec.earned}/${rec.marks}</span></div>`);
        const actions = C.el(`<span class="mock-past-actions"></span>`);
        actions.appendChild(C.button("Review", () => review(rec), { className: "ghost", ariaLabel: `Review Grade ${rec.grade} paper ${i + 1}` }));
        actions.appendChild(C.button("Sit again", () => start(rec.grade, rec.seed, rec.limitMin > 0), { className: "ghost", ariaLabel: `Sit Grade ${rec.grade} paper ${i + 1} again` }));
        row.appendChild(actions);
        list.appendChild(row);
      });
      view.querySelector("#mock-history").appendChild(card);
    }
    show(view);
  }

  // --- Sitting -------------------------------------------------------------

  function start(grade, seed, timed) {
    const p = mock.paper(ctx.content, grade, seed);
    if (!p) { landing(); return; }
    sit({
      seed: p.seed, corpus: ctx.excerpts.version(), grade, limitMin: timed ? mock.planOf(grade).minutes : 0, startedAt: ctx.now(),
      total: p.items.length, at: 0, responses: [], flags: [],
    }, p);
  }

  function sit(sitting, built) {
    const p = built || mock.paper(ctx.content, sitting.grade, sitting.seed);
    if (!p || p.items.length !== sitting.total) { slot.clear(ctx.resumeStore); landing(); return; }
    const screens = mock.screens(p);
    const overviewAt = screens.length;
    const responses = p.items.map((_, i) => restored(sitting.responses[i]));
    const flags = new Set(sitting.flags.filter((k) => Number.isInteger(k) && k >= 0 && k < overviewAt));
    const deadline = deadlineOf(sitting);
    let at = Math.min(sitting.at, overviewAt);
    let lastScreen = Number.isInteger(sitting.back) && sitting.back >= 0 && sitting.back < overviewAt ? sitting.back : 0;
    if (at < overviewAt) lastScreen = at;
    let leave = null;
    let timer = null;

    stop();
    const leaveScreen = () => { if (leave) { leave(); leave = null; } };
    teardown = () => {
      leaveScreen();
      if (timer) { globalThis.clearInterval(timer); timer = null; }
    };

    const timeUp = () => deadline != null && ctx.now() >= deadline;
    function tick() {
      if (timeUp()) { handIn(true); return; }
      const clock = main.querySelector(".mock-timer");
      if (clock) clock.textContent = deadline == null ? "No time limit" : `${clockText(deadline - ctx.now())} left`;
    }

    function save() {
      slot.save(Object.assign({}, sitting, { savedAt: ctx.now(), at, back: lastScreen, responses, flags: [...flags] }), ctx.resumeStore);
    }

    function handIn(timedOut) {
      stop();
      slot.clear(ctx.resumeStore);
      const rec = mock.record(p, responses, {
        startedAt: sitting.startedAt, finishedAt: ctx.now(), limitMin: sitting.limitMin, timedOut,
      });
      ctx.store.recordMock(rec);
      review(ctx.store.get().mocks[0] || rec, p, true);
    }

    function go(next, opts) {
      if (timeUp()) { handIn(true); return; }
      at = next;
      if (at < overviewAt) lastScreen = at;
      save();
      paint(opts);
    }

    function paint(opts) {
      leaveScreen();
      if (timeUp()) { handIn(true); return; }
      const shown = at < overviewAt ? screen(screens[at], opts || {}) : overview();
      leave = shown.cleanup;
      C.clear(main);
      main.appendChild(shown.view);
      tick();
      C.focus(shown.focus);
    }

    const bar = (where) => C.el(`<div class="mock-bar"><span class="mock-where">${where}</span>`
      + `<span class="mock-timer" role="timer" aria-label="Time left"></span></div>`);

    function setPick(s, choice) {
      const item = p.items[s.item];
      const r = responses[s.item];
      if ((r ? r.picks[s.part] : null) === choice) return;
      const picks = r ? r.picks.slice() : mock.answersOf(item.q).map(() => null);
      picks[s.part] = choice;
      responses[s.item] = mock.respond(item, picks);
      save();
    }

    // Choice buttons that hold the current pick; keys 1-9 pick too.
    function choiceArea(box, s, choices) {
      const r = responses[s.item];
      const current = r ? r.picks[s.part] : null;
      const buttons = modes.choiceButtons(box, C, choices, (choice, b) => select(b));
      const mark = (picked) => buttons.forEach((b) => {
        b.classList.toggle("selected", b === picked);
        b.setAttribute("aria-pressed", String(b === picked));
      });
      function select(b) {
        mark(b);
        setPick(s, b ? b._choice : null);
      }
      buttons.forEach((b) => b.classList.add("mock-choice"));
      mark(buttons.find((b) => b._choice === current) || null);
      const row = C.el(`<div class="mock-actions"></div>`);
      row.appendChild(C.button("Clear answer", () => select(null), { className: "ghost" }));
      box.appendChild(row);
      return modes.numberKeys(buttons, select);
    }

    function buildArea(box, s, item, fresh) {
      const answered = !!responses[s.item];
      if (answered && !fresh) {
        const note = C.el(`<div class="why-box mock-staff-saved" role="note">`
          + `<p>Your answer on the staff is saved. Starting again opens a fresh staff; the saved answer stands until you submit a new one.</p></div>`);
        const row = C.el(`<div class="button-row"></div>`);
        row.appendChild(C.button("Start this answer again", () => paint({ fresh: true }), { className: "ghost" }));
        row.appendChild(C.button("Clear answer", () => { responses[s.item] = null; save(); paint(); }, { className: "ghost" }));
        note.appendChild(row);
        box.appendChild(note);
        return null;
      }
      if (answered) box.appendChild(C.el(`<p class="muted mock-staff-saved">Your saved answer stands until you submit a new one.</p>`));
      return modes.byId("build").render(box, item.q, C, ctx, (correct) => {
        responses[s.item] = mock.respondStaff(correct);
        go(at + 1);
      }, null, { quiet: true });
    }

    function screen(s, opts) {
      const item = p.items[s.item];
      const q = item.q;
      const label = screenLabel(s, p.items.length);
      const view = C.el(`<div class="view mock-sitting"></div>`);
      view.appendChild(bar(`<b>Grade ${p.grade} mock</b> · ${label}`
        + ` · ${mock.sectionTitle(p.grade, item.section)} · ${marksText(item.value / s.parts)}`));
      view.appendChild(C.el(`<h1 class="sr-only" tabindex="-1">${label}</h1>`));
      const prompt = C.el(`<div class="quiz-prompt" tabindex="-1"></div>`);
      prompt.innerHTML = q.prompt;
      if (q.a11yText) { prompt.setAttribute("aria-label", q.a11yText); prompt.setAttribute("role", "group"); }
      view.appendChild(prompt);

      const box = C.el(`<div class="mock-answer"></div>`);
      view.appendChild(box);
      let focus = prompt;
      let stopAnswer;
      if (q.extract) {
        const part = q.extract.parts[s.part];
        const ask = C.el(`<div class="extract-ask" tabindex="-1"></div>`);
        ask.innerHTML = part.prompt;
        const count = `Part ${s.part + 1} of ${s.parts}`;
        const group = C.el(`<div class="extract-part" role="group" aria-label="${count}">`
          + `<p class="extract-count muted">${count}</p></div>`);
        group.appendChild(ask);
        box.appendChild(group);
        stopAnswer = choiceArea(group, s, part.choices);
        if (s.part > 0) focus = ask;
      } else if (q.buildTask) {
        stopAnswer = buildArea(box, s, item, opts.fresh);
      } else {
        stopAnswer = choiceArea(box, s, q.choices);
      }
      view.appendChild(navRow());
      return { view, focus, cleanup: () => { if (stopAnswer) stopAnswer(); } };
    }

    function navRow() {
      const row = C.el(`<div class="button-row mock-nav"></div>`);
      const prev = C.button("← Previous", () => go(at - 1), { className: "ghost" });
      prev.disabled = at === 0;
      const flag = C.button("Flag for review", () => {
        const on = !flags.has(at);
        if (on) flags.add(at); else flags.delete(at);
        paintFlag();
        save();
        C.announce(on ? "Flagged for review." : "Flag removed.");
      }, { className: "ghost mock-flag" });
      const paintFlag = () => {
        flag.setAttribute("aria-pressed", String(flags.has(at)));
        flag.classList.toggle("on", flags.has(at));
      };
      paintFlag();
      row.appendChild(prev);
      row.appendChild(flag);
      row.appendChild(C.button("Overview", () => go(overviewAt), { className: "ghost" }));
      row.appendChild(C.button(at === overviewAt - 1 ? "Overview →" : "Next →", () => go(at + 1), { className: "mock-next" }));
      return row;
    }

    function overview() {
      const view = C.el(`<div class="view mock-overview"></div>`);
      view.appendChild(bar(`<b>Grade ${p.grade} mock</b> · Overview`));
      const blank = screens.filter((s) => !mock.answered(s, responses)).length;
      view.appendChild(C.el(`<header class="page-heading"><h1 tabindex="-1">Check your paper</h1>`
        + `<p>${overviewAt - blank} answered, ${blank} blank, ${flags.size} flagged. Choose a question to go back to it.</p></header>`));
      mock.planOf(p.grade).sections.forEach((sec) => {
        const here = screens.map((s, k) => ({ s, k })).filter(({ s }) => p.items[s.item].section === sec.id);
        if (!here.length) return;
        const card = C.el(`<section class="card mock-overview-section"><h2 class="card-title">${sec.title}`
          + ` <span class="muted">(${sec.marks} marks)</span></h2><div class="mock-jumps"></div></section>`);
        here.forEach(({ s, k }) => {
          const done = mock.answered(s, responses);
          const state = (done ? "answered" : "blank") + (flags.has(k) ? ", flagged" : "");
          const b = C.button("", () => go(k), {
            className: `mock-jump${done ? " answered" : ""}${flags.has(k) ? " flagged" : ""}`,
            ariaLabel: `${screenLabel(s)}: ${state}`,
          });
          b.innerHTML = `<span class="mock-jump-n">${s.item + 1}${s.parts > 1 ? `.${s.part + 1}` : ""}</span>`
            + `<span class="mock-jump-state">${done ? "Answered" : "Blank"}</span>`
            + (flags.has(k) ? `<span class="mock-jump-flag" aria-hidden="true">⚑</span>` : "");
          card.querySelector(".mock-jumps").appendChild(b);
        });
        view.appendChild(card);
      });

      const row = C.el(`<div class="button-row mock-handin"></div>`);
      const back = () => C.button("Back to the paper", () => go(lastScreen), { className: "ghost" });
      row.appendChild(back());
      row.appendChild(C.button("Hand in the paper", () => {
        const warn = [blank ? `${blank} blank ${blank === 1 ? "answer scores" : "answers score"} nothing.` : "Every question has an answer.",
          flags.size ? `${flags.size} flagged.` : "", "Answers cannot be changed after this."].filter(Boolean).join(" ");
        C.clear(row);
        const ask = C.el(`<p class="mock-confirm" tabindex="-1"><b>Hand in the paper now?</b> ${warn}</p>`);
        row.appendChild(ask);
        const yes = C.button("Yes, hand it in", () => handIn(false));
        row.appendChild(yes);
        row.appendChild(back());
        C.focus(ask);
        C.announce(`Hand in the paper now? ${warn}`);
      }));
      view.appendChild(row);
      return { view, focus: view.querySelector("h1"), cleanup: null };
    }

    timer = deadline == null ? null : globalThis.setInterval(tick, 1000);
    save();
    paint();
  }

  // --- Review --------------------------------------------------------------

  function review(rec, built, justFinished) {
    const p = built || mock.paper(ctx.content, rec.grade, rec.seed);
    const full = mock.matches(p, rec);
    const banded = mock.isBanded(rec);
    const band = banded ? mock.bandOf(rec.grade, rec.earned) : null;
    const view = C.el(`<div class="view mock-review"></div>`);
    const taken = rec.startedAt != null && rec.finishedAt != null
      ? ` in ${Math.max(1, Math.round((rec.finishedAt - rec.startedAt) / 60000))} min` : "";
    const timing = rec.timedOut ? "Time ran out, so the paper was handed in as it stood." : `Handed in${taken}.`;
    const bands = banded
      ? `<p class="mock-bands">${mock.planOf(rec.grade).bands.map((b) => {
        const text = `${b.name} ${b.min}-${b.max}`;
        return b === band ? `<b>${text}</b>` : text;
      }).join(" · ")}</p>`
      : `<p class="muted mock-review-note">This paper was marked one mark per question, without result bands.</p>`;
    view.appendChild(C.el(`
      <div class="card finish-card">
        <div class="finish-score"><b>${rec.earned}</b><span>/ ${rec.marks}</span></div>
        <h1 tabindex="-1" class="mock-review-title">Grade ${rec.grade} mock paper: ${band ? band.name : `${percent(rec)}%`}</h1>
        ${bands}
        <p class="muted mock-review-note">${timing} This result is kept apart from your practice.</p>
      </div>`));

    if (banded) {
      const card = C.el(`<div class="card"><h2 class="card-title">By section</h2><div class="breakdown"></div></div>`);
      mock.tally(rec.grade, rec.items).sections.forEach((s) => card.querySelector(".breakdown")
        .appendChild(C.scoreRow(s.title, tenths(s.earned), s.marks)));
      view.appendChild(card);
    }

    const list = C.el(`<div class="card"><h2 class="card-title">Your answers</h2></div>`);
    if (!full) {
      list.appendChild(C.el(`<p class="muted">The questions have changed since this paper was sat, so only the answers are shown.</p>`));
    }
    rec.items.forEach((stored, i) => list.appendChild(reviewItem(i, stored, full ? p.items[i].q : null, banded)));
    view.appendChild(list);

    const row = C.el(`<div class="button-row"></div>`);
    row.appendChild(C.button("Sit this paper again", () => start(rec.grade, rec.seed, rec.limitMin > 0)));
    row.appendChild(C.button("Mock papers", landing, { className: "ghost" }));
    row.appendChild(C.button("Back home", () => ctx.router.navigate("home"), { className: "ghost" }));
    view.appendChild(row);
    show(view);
    if (justFinished) {
      C.announce(`Paper handed in. You scored ${rec.earned} out of ${rec.marks}${band ? `: ${band.name}` : ""}.`, true);
    }
  }

  // A pick is shown as markup only when it is one of the question's own
  // choices; anything else (a stored copy is untrusted) is shown as text.
  function shown(pick, choices) {
    if (pick == null) return `<span class="muted">${BLANK}</span>`;
    return (choices || []).includes(pick) ? pick : C.escapeHtml(stripTags(pick));
  }

  // `q` is the rebuilt question, or null when it does not match the record.
  function reviewItem(i, stored, q, banded) {
    const found = ctx.topics.locate(ctx.content, stored.topicId, { quizable: true });
    const topic = found && found.topic;
    const objective = topic && (topic.objectives || []).find((o) => o.id === stored.objectiveId);
    const title = objective ? objective.title : stored.objectiveId;
    const got = banded && stored.marks
      ? `${tenths(mock.worth(stored))}/${tenths(stored.value)}` : `${stored.earned}/${stored.marks}`;
    const box = C.el(`<section class="mock-item ${stored.earned === stored.marks ? "ok" : "bad"}"></section>`);
    box.appendChild(C.el(`<h3 class="mock-item-head"><span>Question ${i + 1} · ${C.escapeHtml(title)}</span>`
      + `<span class="breakdown-score">${got}</span></h3>`));
    if (q) {
      const prompt = C.el(`<div class="mock-item-prompt"></div>`);
      prompt.innerHTML = q.prompt;
      box.appendChild(prompt);
    }
    const parts = q && q.extract ? q.extract.parts : [q ? { choices: q.choices, explanation: q.explanation } : {}];
    const answers = q ? mock.answersOf(q) : stored.answers.map((a) => C.escapeHtml(stripTags(a)));
    const rightParts = mock.partsRight(stored);
    answers.forEach((answer, k) => {
      const part = parts[k] || {};
      const pick = stored.picks[k];
      const right = rightParts[k];
      const line = C.el(`<div class="mock-part ${right ? "ok" : "bad"}"></div>`);
      if (q && q.extract) line.appendChild(C.el(`<p class="mock-part-ask"><b>${k + 1}.</b> ${part.prompt}</p>`));
      const yours = q && q.buildTask ? C.escapeHtml(stripTags(pick == null ? BLANK : pick)) : shown(pick, part.choices);
      line.appendChild(C.el(`<div class="mock-part-answer"><span aria-hidden="true">${right ? "✓" : "✗"}</span>`
        + `<span class="sr-only">${right ? "Right." : "Wrong."}</span> Your answer: ${yours}`
        + `${right ? "" : ` · Answer: <b>${answer}</b>`}</div>`));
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

/** "Grade 4: 72%, Merit" for the newest finished paper, or null before the first. */
function lastResult(ctx) {
  const rec = ctx.store.get().mocks[0];
  if (!rec) return null;
  const band = mock.isBanded(rec) ? `, ${mock.bandOf(rec.grade, rec.earned).name}` : "";
  return `Grade ${rec.grade}: ${percent(rec)}%${band}`;
}

/** A panel offering to carry on the saved sitting `saved`. */
function resumePanel(ctx, saved, onResume) {
  const C = ctx.C;
  const deadline = deadlineOf(saved);
  const left = deadline != null ? ` · ${clockText(deadline - ctx.now())} left` : "";
  const started = saved.responses.filter(Boolean).length;
  const panel = C.resumeBox("Carry on your mock paper", `Grade ${saved.grade} · ${started} of ${saved.total} questions answered${left}.`, [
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

const api = { render, resumePanel, savedSitting, lastResult };

export default api;
