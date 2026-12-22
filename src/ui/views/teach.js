/* ui/views/teach.js - guided teaching (core/teach.js), one small step at a time.
 *
 * `#teach/grade-4` lists what a grade adds as chapters, and `#teach/<topic id>`
 * works through one chapter, picking up at the first step not yet taken. A step
 * teaches first, then asks about just that with the lesson folded away. The
 * questions are for learning: nothing here reaches the SRS, the grade, the
 * streak or the record of misses.
 *
 * Default export: the module's API object.
 */
import teach from "../../core/teach.js";
import notation from "../../notation.js";
import gradeIntro from "../grade-intro.js";
import lessonExample from "../lesson-example.js";
import attempts from "../quiz/attempts.js";
import modes from "../quiz/answer-modes.js";
import question from "../quiz/question.js";
import takes from "../quiz/takes.js";

const GRADE_ROUTE = /^grade-([1-8])$/;

function render(main, ctx, arg) {
  const chapter = arg ? teach.chapter(ctx.content, arg) : null;
  if (chapter) return renderChapter(main, ctx, chapter);
  const wanted = GRADE_ROUTE.exec(arg || "");
  return renderGrade(main, ctx, wanted ? Number(wanted[1]) : ctx.store.settings().grade);
}

const openChapter = (ctx, chapter) => ctx.router.navigate("teach", chapter.topic.id);

function renderGrade(main, ctx, grade) {
  const C = ctx.C;
  const { taught } = ctx.store.get();
  const chapters = teach.chapters(ctx.content, grade);
  const { done, total, next } = teach.progress(chapters, taught);
  const view = C.el(`
      <div class="view teach-view">
        <header class="page-heading">
          <p class="eyebrow">Grade intro</p>
          <h1 tabindex="-1">Grade ${grade}: ${next ? "what's new" : "all covered"}</h1>
          <p>${next
    ? "Each chapter teaches a few new things, with a question to try after each. Nothing here is scored, and you can stop and come back at any point."
    : "You've been through everything this grade adds. Practice is what makes it stick."}</p>
        </header>
        <div class="grade-suggestion-actions"></div>
        <p class="muted teach-progress">${done} of ${total} steps done</p>
        <ol class="teach-chapters"></ol>
      </div>`);
  const actions = view.querySelector(".grade-suggestion-actions");
  if (next) actions.appendChild(C.button(`${done ? "Continue" : "Start"}: ${next.topic.title}`, () => openChapter(ctx, next)));
  else if (grade === ctx.store.settings().grade) actions.appendChild(C.button(`Practise Grade ${grade}`, () => ctx.router.navigate("quiz", { curriculum: "written" })));
  else {
    actions.appendChild(C.button(`Make Grade ${grade} my grade and practise`, () => {
      ctx.store.setSetting("grade", grade);
      ctx.store.setSetting("gradeChosen", true);
      ctx.syncHeader();
      ctx.router.navigate("quiz", { curriculum: "written" });
    }));
  }
  const list = view.querySelector("ol");
  chapters.forEach((c) => {
    const p = teach.progress([c], taught);
    const status = !p.next ? "Done" : p.done ? `${p.done} of ${p.total} steps` : p.total === 1 ? "1 step" : `${p.total} steps`;
    const item = C.el(`<li></li>`);
    item.appendChild(C.cardButton(`<span class="teach-chapter-title">${c.topic.title}</span>`
      + `<span class="teach-chapter-status${p.next ? "" : " done"}">${p.next ? "" : `<span aria-hidden="true">✓ </span>`}${status}</span>`,
    () => openChapter(ctx, c), "teach-chapter"));
    list.appendChild(item);
  });
  view.appendChild(gradeIntro.picker(ctx, "Other grades", grade));
  main.appendChild(view);
}

function wordList(C, words) {
  const list = C.el(`<dl class="teach-words"></dl>`);
  words.forEach((w) => list.appendChild(C.el(`<div><dt><b>${w.name}</b>${w.language ? ` <span class="muted">${w.language}</span>` : ""}</dt>`
    + `<dd>${w.meaning}<span class="muted">${w.note}</span>${w.spec ? `<div class="staff-wrap">${notation.staffHTML(w.spec)}</div>` : ""}</dd></div>`)));
  return list;
}

function lessonBody(ctx, step) {
  const C = ctx.C;
  const body = C.el(`<div class="teach-lesson"></div>`);
  if (step.lesson && step.lesson.html) body.appendChild(C.el(`<div>${step.lesson.html}</div>`));
  else if (step.lesson) body.appendChild(C.el(`<p class="teach-point">${step.lesson.point}</p>`));
  if (step.words) body.appendChild(wordList(C, step.words));
  if (step.lesson && step.lesson.example) body.appendChild(lessonExample.figure(ctx, step.lesson.example));
  return body;
}

function renderChapter(main, ctx, chapter) {
  const C = ctx.C;
  const { topic, grade, steps } = chapter;
  const chapters = teach.chapters(ctx.content, grade);
  const number = chapters.findIndex((c) => c.topic.id === topic.id) + 1;
  const rng = ctx.rng.create(ctx.seed != null ? ctx.seed : undefined);
  let teardown = () => {};

  showStep(teach.nextStep(chapter, ctx.store.get().taught));
  return () => teardown();

  // An empty screen with the chapter's name and place, after what the last one
  // left running is stopped.
  function screen(at) {
    teardown();
    teardown = () => {};
    takes.silence(ctx);
    C.clear(main);
    const view = C.el(`<div class="view teach-view"></div>`);
    view.appendChild(C.button(`← Grade ${grade} chapters`, () => ctx.router.navigate("teach", gradeIntro.route(grade)), { className: "ghost" }));
    view.appendChild(C.el(`<div class="topic-label">Grade ${grade} · Chapter ${number} of ${chapters.length} · ${topic.title}</div>`));
    const dots = steps.map((_, i) => `<span class="${i < at ? "done" : i === at ? "now" : ""}"></span>`).join("");
    if (at < steps.length) {
      view.appendChild(C.el(`<div class="progress-row" role="img" aria-label="Step ${at + 1} of ${steps.length}">`
        + `<div class="progress-dots" aria-hidden="true">${dots}</div><span class="progress-count">${at + 1} / ${steps.length}</span></div>`));
    }
    main.appendChild(view);
    return view;
  }

  function show(heading) {
    C.scrollToTop();
    C.focus(heading, { preventScroll: true });
  }

  function goOn(at) {
    ctx.store.markTaught(steps[at].id);
    if (at + 1 < steps.length) showStep(at + 1);
    else showEnd();
  }

  function showStep(at) {
    const step = steps[at];
    const view = screen(at);
    const heading = view.appendChild(C.el(`<h1 class="teach-title" tabindex="-1">${step.title}</h1>`));
    if (!at && topic.why) view.appendChild(C.el(`<div class="why-box"><p><strong>Why:</strong> ${topic.why}</p></div>`));
    if (step.recap) {
      view.appendChild(C.el(`<details class="teach-recap"><summary>Builds on Grade ${step.recap.grade}: ${step.recap.title}</summary><p>${step.recap.point}</p></details>`));
    }
    const card = view.appendChild(C.el(`<div class="card"></div>`));
    card.appendChild(lessonBody(ctx, step));
    const actions = view.appendChild(C.el(`<div class="grade-suggestion-actions"></div>`));
    if (step.check) actions.appendChild(C.button("Try a question", () => showCheck(at)));
    actions.appendChild(C.button(step.check ? "Skip the question" : "Next", () => goOn(at), { className: step.check ? "ghost" : "" }));
    if (at) actions.appendChild(C.button("Previous step", () => showStep(at - 1), { className: "ghost" }));
    show(heading);
  }

  function showCheck(at) {
    const step = steps[at];
    const q = step.check(rng);
    const mode = modes.forQuestion(q);
    const view = screen(at);
    const heading = view.appendChild(C.el(`<h1 class="teach-title" tabindex="-1">Try it: ${step.title}</h1>`));
    const folded = view.appendChild(C.el(`<details class="teach-recap"><summary>Show the lesson again</summary></details>`));
    folded.addEventListener("toggle", () => {
      if (folded.open && !folded.querySelector(".teach-lesson")) folded.appendChild(lessonBody(ctx, step));
    });
    const area = view.appendChild(C.el(`<div></div>`));
    const actions = view.appendChild(C.el(`<div class="grade-suggestion-actions teach-check-actions"></div>`));
    const prompt = area.appendChild(question.promptEl(C, q));
    const replays = question.playback(ctx, area, q, mode);

    let slip = null;
    let detachKeys = () => {};
    const answered = attempts.start({
      q, mode, ctx, view: area,
      point: step.lesson && step.lesson.point,
      controls: () => answer,
      onFirst: (kind, btn) => { slip = question.slip(ctx, q, kind === "wrong" && btn ? btn._choice : null); },
      onHint: (hintEl) => C.scrollToShow(hintEl, hintEl, answer.keep || prompt),
      onDone: (kind, _btn, scoreDetail, tries) => {
        teardown();
        const revealEl = area.appendChild(question.reveal({ C, q, mode, answer, kind, tries, scoreDetail, slipHtml: slip.html }));
        C.clear(actions);
        const next = actions.appendChild(C.button(at + 1 < steps.length ? "Next step" : "Finish the chapter", () => goOn(at)));
        actions.appendChild(C.button("Another question", () => showCheck(at), { className: "ghost" }));
        C.focus(next, { preventScroll: true });
        C.scrollToShow(revealEl, next, answer.keep || prompt);
      },
    });
    const answer = mode.mount(area, q, C, ctx, answered, (locked) => replays.forEach((b) => { b.disabled = locked; }));
    if (mode.numberKeys) detachKeys = modes.numberKeys(answer.choiceButtons, (b) => answered(b._choice === q.answer ? "correct" : "wrong", b));
    teardown = () => {
      teardown = () => {};
      detachKeys();
      if (answer.stop) answer.stop();
    };
    actions.appendChild(C.button("Skip this question", () => goOn(at), { className: "ghost" }));
    show(heading);
  }

  function showEnd() {
    const view = screen(steps.length);
    const next = teach.nextChapter(chapters, topic.id, ctx.store.get().taught);
    const card = view.appendChild(C.el(`<div class="card"><h1 class="teach-title" tabindex="-1">Chapter done: ${topic.title}</h1>`
      + `<p>You've covered:</p><ul>${steps.map((s) => `<li>${s.title}</li>`).join("")}</ul><div class="grade-suggestion-actions"></div></div>`));
    const actions = card.querySelector(".grade-suggestion-actions");
    if (next) actions.appendChild(C.button(`Next chapter: ${next.topic.title}`, () => openChapter(ctx, next)));
    else actions.appendChild(C.button(`Finish Grade ${grade}`, () => ctx.router.navigate("teach", gradeIntro.route(grade))));
    if (typeof topic.questions === "function") {
      actions.appendChild(C.button("Practise this topic", () => ctx.router.navigate("quiz", { single: topic }), { className: "ghost" }));
    }
    actions.appendChild(C.button("Stop here", () => ctx.router.navigate("home"), { className: "ghost" }));
    show(view.querySelector("h1"));
  }
}

const api = { render };

export default api;
