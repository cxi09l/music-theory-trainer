/* ui/micro-lesson.js - the short lesson shown above a learner's first question
 * on a written skill (content/micro-lessons.js).
 *
 * Default export: the module's API object.
 *   card(ctx, { lesson, title, question, open })
 *     -> a disclosure holding the point and its stave. The stave is left out
 *        when it would answer `question`.
 */
import givesAway from "../core/gives-away.js";
import lessonExample from "./lesson-example.js";

function card(ctx, { lesson, title, question, open }) {
  const node = ctx.C.el(`
      <details class="why-box new-topic-banner micro-lesson">
        <summary><strong>New skill</strong> - ${title}</summary>
        <p class="micro-point">${lesson.point}</p>
      </details>`);
  node.open = open;
  if (lesson.example && !givesAway.givesAway(lesson.example, question)) {
    // Drawn on first opening, so a folded card draws no stave.
    const fill = () => {
      if (node.open && !node.querySelector(".lesson-example")) node.querySelector(".micro-point").after(lessonExample.figure(ctx, lesson.example));
    };
    node.addEventListener("toggle", fill);
    fill();
  }
  return node;
}

const api = { card };

export default api;
