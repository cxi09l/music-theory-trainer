/* ui/views/learn.js - focused lesson dashboard and topic detail. */
import notation from "../../notation.js";
import labs from "../../labs.js";
import curriculumDashboard from "../curriculum-dashboard.js";
import labApi from "../lab.js";
import explainerView from "./explainer.js";

function isComingNext(t) {
  return typeof t.questions !== "function" || (t.tags && t.tags.indexOf("comingNext") !== -1);
}

function openLab(ctx, topic, trigger) {
  const lab = topic.lab && labs.byId(topic.lab);
  if (!lab) return false;
  const modal = ctx.C.openExplainerModal(trigger);
  modal.body.appendChild(labApi.render(lab, ctx));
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
  curriculumDashboard.render(view, {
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

// Each objective of the topic with its review status, to drill on its own or
// together with the same skill at the learner's lower grades.
function skillsCard(ctx, t) {
  const C = ctx.C;
  const srsMap = ctx.store.srsMap();
  const now = ctx.now();
  const grade = ctx.store.settings().grade;
  const card = C.el(`<section class="card skills-card"><h2 class="card-title">Skills in this topic</h2><ul class="skill-list"></ul></section>`);
  const list = card.querySelector("ul");
  ctx.session.scheduleUnits([t]).forEach((unit) => {
    const objective = unit.scheduledObjective;
    const status = ctx.analytics.objectiveStatus(srsMap, objective, now);
    const row = C.el(`<li class="miss-row skill-row"><span class="skill-title"></span>`
      + `<span class="pill curriculum-progress status-${status.status}">${status.label}</span>`
      + `<span class="skill-actions"></span></li>`);
    row.querySelector(".skill-title").textContent = objective.title;
    const actions = row.querySelector(".skill-actions");
    actions.appendChild(C.button("Drill", () => ctx.router.navigate("quiz", { single: unit }),
      { className: "ghost", ariaLabel: `Drill ${objective.title}` }));
    const ladder = ctx.session.gradeLadder(ctx.content, unit, grade);
    if (ladder.length > 1) {
      actions.appendChild(C.button("Across grades", () => ctx.router.navigate("quiz", { single: ladder }),
        { className: "ghost", ariaLabel: `${ctx.session.drillLabel(ladder)}: drill across grades` }));
    }
    list.appendChild(row);
  });
  return card;
}

// Each example's stave under its caption, with a button to hear it.
function examplesList(ctx, examples) {
  const C = ctx.C;
  const list = C.el(`<div class="lesson-examples"></div>`);
  examples.forEach(({ caption, spec, sound, beatSec }) => {
    const figure = C.el(`<figure class="lesson-example"><figcaption>${caption}</figcaption>`
      + `<div class="staff-wrap">${notation.staffHTML(spec)}</div></figure>`);
    if (sound) {
      const play = C.playButton("Hear it", () => { ctx.audio.cancel(); ctx.audio.events(sound, beatSec); });
      play.setAttribute("aria-label", `Hear it: ${notation.plainText(caption)}`);
      figure.appendChild(play);
    }
    list.appendChild(figure);
  });
  return list;
}

function renderTopic(main, ctx, t, home) {
  const C = ctx.C;
  C.clear(main);
  const v = C.el(`<div class="view"></div>`);
  v.appendChild(C.button("← Back", () => ctx.router.navigate(home), { className: "ghost" }));
  v.appendChild(C.el(`<h1 tabindex="-1" style="margin-top:14px">${t.title}</h1>`));
  if (t.why) v.appendChild(C.el(`<div class="why-box"><p class="why-reason"><strong>Why:</strong> ${t.why}</p></div>`));
  const lesson = C.el(`<div class="card">${t.what || ""}</div>`);
  if (t.examples) lesson.appendChild(examplesList(ctx, t.examples));
  v.appendChild(lesson);
  if (t.history) v.appendChild(C.el(`<p class="muted why-history"><strong>History:</strong> ${t.history}</p>`));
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
      const lab = t.lab && labs.byId(t.lab);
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
        explainerView.render(m.body, modalCtx, t.explainer);
      });
      v.appendChild(dig);
    }
  }
  if (!isComingNext(t) && (t.objectives || []).length) v.appendChild(skillsCard(ctx, t));
  main.appendChild(v);
  C.focus(v.querySelector("h1"));
}

const api = { render, renderLesson };

export default api;
