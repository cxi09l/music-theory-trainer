/* ui/grade-intro.js - the way into a grade's intro (ui/views/teach.js) from
 * other views.
 *
 * Default export: the module's API object.
 *   route(grade)       the intro's route argument, as in #teach/grade-4
 *   card(ctx, grade)   what the intro covers, how far the learner is, and a
 *        button to start or go on
 *   homeCard(ctx)      the same for the working grade, with a way to put it
 *        away; null once it is finished or put away
 *   picker(ctx, label, grade) buttons to every grade's intro, `grade` marked
 *   button(ctx, grade) a button to an unfinished intro, or null
 */
import teach from "../core/teach.js";

const route = (grade) => `grade-${grade}`;

function progressOf(ctx, grade) {
  const chapters = teach.chapters(ctx.content, grade);
  return { chapters, ...teach.progress(chapters, ctx.store.get().taught) };
}

function button(ctx, grade) {
  if (!progressOf(ctx, grade).next) return null;
  return ctx.C.button(`Learn what's new at Grade ${grade}`, () => ctx.router.navigate("teach", route(grade)));
}

function card(ctx, grade) {
  const C = ctx.C;
  const { chapters, done, total, next } = progressOf(ctx, grade);
  const el = C.el(`<section class="card grade-intro" aria-labelledby="grade-intro-heading">`
    + `<h2 class="card-title" id="grade-intro-heading">Grade ${grade}: what's new</h2>`
    + `<p class="muted">Everything this grade adds, taught one small step at a time: ${chapters.length} chapters, ${total} steps.`
    + `${done ? ` You've done ${done}.` : ""}</p><div class="grade-suggestion-actions"></div></section>`);
  el.querySelector("div").appendChild(C.button(!done ? "Start" : next ? "Continue" : "Look back",
    () => ctx.router.navigate("teach", route(grade)), { ariaLabel: `${!done ? "Start" : next ? "Continue" : "Look back at"} the Grade ${grade} intro` }));
  return el;
}

function homeCard(ctx) {
  const { grade } = ctx.store.settings();
  if (ctx.store.get().introsHidden.includes(grade) || !progressOf(ctx, grade).next) return null;
  const el = card(ctx, grade);
  el.querySelector("div").appendChild(ctx.C.button("Hide", () => {
    ctx.store.hideIntro(grade);
    el.remove();
    ctx.C.announce(`Hidden. The Grade ${grade} intro is still in Learn.`);
  }, { className: "ghost", ariaLabel: `Hide the Grade ${grade} intro` }));
  return el;
}

function picker(ctx, label, grade) {
  const el = ctx.C.el(`<div class="intro-picker"><span class="muted">${label}</span><div class="grade-picker" role="group" aria-label="Grade intros"></div></div>`);
  ctx.content.grades.forEach((g) => {
    const b = ctx.C.button(String(g.grade), () => ctx.router.navigate("teach", route(g.grade)), { ariaLabel: `Grade ${g.grade} intro` });
    b.className = "grade-pick" + (g.grade === grade ? " on" : "");
    if (g.grade === grade) b.setAttribute("aria-current", "true");
    el.lastElementChild.appendChild(b);
  });
  return el;
}

const api = { route, card, homeCard, picker, button };

export default api;
