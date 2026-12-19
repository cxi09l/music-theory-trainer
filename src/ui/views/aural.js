/* ui/views/aural.js - focused listening and singing curriculum dashboard. */
(function (global) {
  "use strict";

  function render(main, ctx, arg) {
    const C = ctx.C;
    const auralGrades = (ctx.content && ctx.content.auralGrades) || [];
    if (typeof arg === "string" && global.MTT.ui.views.learn.renderLesson(main, ctx, auralGrades, arg, "aural")) return;
    const view = C.el(`
      <div class="view aural-view">
        <header class="page-heading">
          <p class="eyebrow">Listening curriculum</p>
          <h1 tabindex="-1">Aural Training</h1>
          <p>Practise the listening and singing tasks used in practical exams, separately from written theory.</p>
        </header>
      </div>`);
    main.appendChild(view);

    if (!auralGrades.length) {
      view.appendChild(C.el(`<p class="muted">Aural exercises aren't available right now. Try reloading the page.</p>`));
      return;
    }
    global.MTT.ui.curriculumDashboard.render(view, {
      C,
      kind: "aural",
      grades: auralGrades,
      currentGrade: ctx.store.settings().grade,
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

  global.MTT = global.MTT || {};
  global.MTT.ui = global.MTT.ui || {};
  global.MTT.ui.views = global.MTT.ui.views || {};
  global.MTT.ui.views.aural = { render: render };
  if (typeof module !== "undefined" && module.exports) module.exports = { render: render };
})(typeof globalThis !== "undefined" ? globalThis : this);
