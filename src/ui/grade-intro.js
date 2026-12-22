/* ui/grade-intro.js - the way into a grade's intro (ui/views/teach.js) from
 * other views.
 *
 * Default export: the module's API object.
 *   route(grade)       the intro's route argument, as in #teach/grade-4
 *   gradeOf(content, arg) the grade such an argument names, or null
 *   progressOf(ctx, grade) -> { chapters, done, total, next } (core/teach.js)
 *   card(ctx, grade)   what the intro covers, how far the learner is, and a
 *        button to start or go on
 *   homeCard(ctx)      the same for the working grade, with a way to put it
 *        away; null once it is finished or put away
 *   picker(ctx, label, grade) buttons to every grade's intro, `grade` marked
 *   offer(ctx, parent, grade) adds a button to the intro, unless it is finished
 */
import teach from "../core/teach.js";

const route = (grade) => `grade-${grade}`;

function gradeOf(content, arg) {
  const found = content.grades.find((g) => route(g.grade) === arg);
  return found ? found.grade : null;
}

function progressOf(ctx, grade) {
  const chapters = teach.chapters(ctx.content, grade);
  return { chapters, ...teach.progress(chapters, ctx.store.get().taught) };
}

function offer(ctx, parent, grade) {
  if (!progressOf(ctx, grade).next) return;
  parent.appendChild(ctx.C.button(`Learn what's new at Grade ${grade}`, () => ctx.router.navigate("teach", route(grade))));
}

function card(ctx, grade, progress = progressOf(ctx, grade)) {
  const C = ctx.C;
  const { chapters, done, total, next } = progress;
  const verb = !done ? "Start" : next ? "Continue" : "Look back at";
  const el = C.el(`<section class="card grade-intro" aria-labelledby="grade-intro-heading">`
    + `<h2 class="card-title" id="grade-intro-heading">Grade ${grade}: what's new</h2>`
    + `<p class="muted">Everything this grade adds, taught one small step at a time: ${chapters.length} chapters, ${total} steps.`
    + `${done ? ` You've done ${done}.` : ""}</p><div class="button-row"></div></section>`);
  el.querySelector(".button-row").appendChild(C.button(verb.replace(" at", ""),
    () => ctx.router.navigate("teach", route(grade)), { ariaLabel: `${verb} the Grade ${grade} intro` }));
  return el;
}

function homeCard(ctx) {
  const { grade } = ctx.store.settings();
  if (ctx.store.get().introsHidden.includes(grade)) return null;
  const progress = progressOf(ctx, grade);
  if (!progress.next) return null;
  const el = card(ctx, grade, progress);
  el.querySelector(".button-row").appendChild(ctx.C.button("Hide", () => {
    ctx.store.hideIntro(grade);
    el.remove();
    ctx.C.announce(`Hidden. The Grade ${grade} intro is still in Learn.`);
  }, { className: "ghost", ariaLabel: `Hide the Grade ${grade} intro` }));
  return el;
}

function picker(ctx, label, grade) {
  const el = ctx.C.el(`<div class="intro-picker"><span class="muted">${label}</span></div>`);
  el.appendChild(ctx.C.gradePicker(ctx.content.grades, {
    label: "Grade intros", selected: grade, onPick: (g) => ctx.router.navigate("teach", route(g)),
  }));
  return el;
}

const api = { route, gradeOf, progressOf, card, homeCard, picker, offer };

export default api;
