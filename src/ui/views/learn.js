/* ui/views/learn.js - focused lesson dashboard and topic detail. */
(function (global) {
  "use strict";

  function isComingNext(t) {
    return typeof t.questions !== "function" || (t.tags && t.tags.indexOf("comingNext") !== -1);
  }

  function openLab(ctx, topic, trigger) {
    const lab = topic.lab && global.MTT.labs.byId(topic.lab);
    if (!lab) return false;
    const modal = ctx.C.openExplainerModal(trigger);
    modal.body.appendChild(global.MTT.ui.lab.render(lab, ctx));
    return true;
  }

  // Renders the lesson for `topicId` from `grades` and returns true, or false
  // when no topic has that id. `home` is the view the Back button returns to.
  function renderLesson(main, ctx, grades, topicId, home) {
    for (const g of grades) {
      const t = g.topics.find((x) => x.id === topicId);
      if (t) {
        renderTopic(main, ctx, Object.assign({}, t, { grade: g.grade }), home);
        return true;
      }
    }
    return false;
  }

  function render(main, ctx, arg) {
    const C = ctx.C;

    if (typeof arg === "string" && renderLesson(main, ctx, ctx.content.grades, arg, "learn")) return;

    const view = C.el(`
      <div class="view learn-view">
        <header class="page-heading">
          <p class="eyebrow">Curriculum</p>
          <h1 tabindex="-1">Learn</h1>
          <p>Follow the next useful step, revisit a weak skill, or browse the curriculum by grade and strand.</p>
        </header>
      </div>`);
    main.appendChild(view);
    global.MTT.ui.curriculumDashboard.render(view, {
      C,
      kind: "theory",
      grades: ctx.content.grades,
      currentGrade: ctx.store.settings().grade,
      srsMap: ctx.store.srsMap(),
      now: ctx.now ? ctx.now() : Date.now(),
      onLesson: (topic) => ctx.router.navigate("learn", topic.id),
      onPractice: (topic, grade) => ctx.router.navigate("quiz", { single: Object.assign({}, topic, { grade }) }),
      onLab: (topic, grade, trigger) => openLab(ctx, topic, trigger),
    });
  }

  function renderTopic(main, ctx, t, home) {
    const C = ctx.C;
    C.clear(main);
    const v = C.el(`<div class="view"></div>`);
    v.appendChild(C.button("← Back", () => ctx.router.navigate(home), { className: "ghost" }));
    v.appendChild(C.el(`<h1 tabindex="-1" style="margin-top:14px">${t.title}</h1>`));
    if (t.why || t.history) {
      v.appendChild(C.el(`<div class="why-box">`
        + (t.why ? `<p class="why-reason"><strong>Why:</strong> ${t.why}</p>` : "")
        + (t.history ? `<p class="why-history"><strong>History:</strong> ${t.history}</p>` : "")
        + `</div>`));
    }
    v.appendChild(C.el(`<div class="card">${t.what || ""}</div>`));
    if (t.exam) v.appendChild(C.el(`<p class="muted exam-note"><strong>In the exam:</strong> ${t.exam}</p>`));
    if (!isComingNext(t)) {
      v.appendChild(C.button("Practise this topic", () => ctx.router.navigate("quiz", { single: t })));
    } else {
      v.appendChild(C.el(`<p class="muted">This is an open-ended writing topic - guided practice for it is coming next. The related drillable topics in this grade build the underlying skills.</p>`));
    }
    // Thread into the science behind the topic.
    if (t.explainer) {
      const ex = (ctx.content.explainers || []).find((e) => e.id === t.explainer);
      if (ex) {
        const lab = t.lab && global.MTT.labs.byId(t.lab);
        const dig = document.createElement("button");
        dig.type = "button";
        dig.className = "dig-deeper";
        dig.style.marginLeft = "12px";
        dig.innerHTML = `${lab ? "Try lab: " + lab.title : "Dig deeper: " + ex.title} <span aria-hidden="true">→</span>`;
        dig.addEventListener("click", () => {
          if (lab && openLab(ctx, t, dig)) return;
          const m = ctx.C.openExplainerModal(dig);
          const modalCtx = Object.assign({}, ctx, {
            router: Object.assign({}, ctx.router, {
              navigate: function (view, arg) {
                m.close();
                if (view !== "explore" || arg) ctx.router.navigate(view, arg);
              },
            }),
          });
          global.MTT.ui.views.explainer.render(m.body, modalCtx, t.explainer);
        });
        v.appendChild(dig);
      }
    }
    main.appendChild(v);
    C.focus(v.querySelector("h1"));
  }

  const api = { render, renderLesson };

  global.MTT = global.MTT || {};
  global.MTT.ui = global.MTT.ui || {};
  global.MTT.ui.views = global.MTT.ui.views || {};
  global.MTT.ui.views.learn = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
