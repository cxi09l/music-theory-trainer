/* ui/views/aural.js - focused listening and singing curriculum dashboard. */
import curriculumDashboard from "../curriculum-dashboard.js";
import learnView from "./learn.js";
import auralTestView from "./aural-test.js";

function render(main, ctx, arg) {
  const C = ctx.C;
  const auralGrades = (ctx.content && ctx.content.auralGrades) || [];
  if (typeof arg === "string" && learnView.renderLesson(main, ctx, auralGrades, arg, "aural")) return;
  const view = C.el(`
      <div class="view aural-view">
        <header class="page-heading">
          <p class="eyebrow">Listening curriculum</p>
          <h1 tabindex="-1">Aural</h1>
          <p>Practise the listening and singing tasks used in practical exams, separately from written theory.</p>
        </header>
      </div>`);
  main.appendChild(view);

  if (!auralGrades.length) {
    view.appendChild(C.el(`<p class="muted">Aural exercises aren't available right now. Try reloading the page.</p>`));
    return;
  }
  const grade = ctx.store.settings().grade;
  const practice = C.el(`<div class="card aural-practice-entry"><h2 class="card-title">Aural practice</h2>`
    + `<p>A session of Grade ${grade} listening, singing and clapping tasks${grade > 1 ? ", with some from the grades beneath it" : ""}. New and weaker skills come first.</p></div>`);
  practice.appendChild(C.button("Practise aural", () => ctx.router.navigate("quiz", { curriculum: "aural" })));
  view.appendChild(practice);

  const sim = C.el(`<div class="card aural-test-entry"><h2 class="card-title">Aural tests</h2>`
    + `<p>Aural tests, under Exams, give a grade's tests in order, with the exam's limits on hearings and attempts, and an estimated mark at the end.</p></div>`);
  const saved = auralTestView.savedSitting(ctx);
  if (saved) sim.appendChild(auralTestView.resumePanel(ctx, saved, () => ctx.router.navigate("aural-test", { resume: true })));
  sim.appendChild(C.button("Sit the aural tests", () => ctx.router.navigate("aural-test"), { className: "ghost" }));
  view.appendChild(sim);

  curriculumDashboard.render(view, {
    C,
    kind: "aural",
    grades: auralGrades,
    currentGrade: grade,
    srsMap: ctx.store.srsMap(),
    now: ctx.now ? ctx.now() : Date.now(),
    onLesson: function (topic) {
      ctx.router.navigate("aural", topic.id);
    },
    onPractice: function (topic, grade) {
      ctx.router.navigate("quiz", { single: Object.assign({}, topic, { grade }) });
    },
  });
}

export default { render: render };
