/* ui/views/exams.js - the Exams landing: Mock papers and Aural tests.
 *
 * Both sit a whole grade under exam conditions and mark it at the end, apart
 * from practice. This page offers each with its newest result and any sitting
 * left unfinished; `kinds` gives Home the same summary for its exam prompts.
 *
 * Default export: the module's API object.
 */
import icons from "../icons.js";
import mockView from "./mock.js";
import auralTestView from "./aural-test.js";

/**
 * Mock papers and Aural tests, each with its latest result and, when a sitting
 * was left unfinished, `resume()` building the panel that carries it on.
 */
function kinds(ctx) {
  const resumer = (view, route) => {
    const saved = view.savedSitting(ctx);
    return saved ? () => view.resumePanel(ctx, saved, () => ctx.router.navigate(route, { resume: true })) : null;
  };
  return [
    {
      route: "mock",
      icon: "mock",
      title: "Mock papers",
      blurb: "A grade's written theory paper, timed to the exam and marked by section.",
      start: "Set up a paper",
      invite: "Try a mock paper, timed and marked like the exam.",
      last: mockView.lastResult(ctx),
      resume: resumer(mockView, "mock"),
    },
    {
      route: "aural-test",
      icon: "aural",
      title: "Aural tests",
      blurb: "A grade's aural tests in exam order, with the exam's limits on hearings and attempts.",
      start: "Set up the tests",
      invite: "Try the aural tests, in exam order and marked at the end.",
      last: auralTestView.lastResult(ctx),
      resume: resumer(auralTestView, "aural-test"),
    },
  ];
}

function render(main, ctx) {
  const C = ctx.C;
  const view = C.el(`
      <div class="view exams-view">
        <header class="page-heading">
          <p class="eyebrow">Exam practice</p>
          <h1 tabindex="-1">Exams</h1>
          <p>Practice marks each answer as you go. These sit a whole grade the way the exam does and mark it at the end, kept apart from your practice.</p>
        </header>
        <div class="grid exams-grid"></div>
      </div>`);
  const grid = view.querySelector(".exams-grid");
  kinds(ctx).forEach((k) => {
    const card = C.el(`
        <section class="card exam-card">
          <div class="topic-head exam-card-head">${icons.appIconHtml(k.icon)}<h2 class="card-title">${k.title}</h2></div>
          <p>${k.blurb}</p>
          <p class="muted exam-last"></p>
        </section>`);
    card.querySelector(".exam-last").textContent = k.last ? "Last result: " + k.last : "Not tried yet.";
    if (k.resume) card.appendChild(k.resume());
    card.appendChild(C.button(k.start, () => ctx.router.navigate(k.route)));
    grid.appendChild(card);
  });
  main.appendChild(view);
}

const api = { render, kinds };

export default api;
