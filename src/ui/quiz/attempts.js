/* ui/quiz/attempts.js - trying a question again after a wrong answer.
 *
 * After a wrong answer the learner gets a hint and another try, for as long as
 * the answer mode allows (its `retry` and `hint`), or can ask for the answer.
 *
 * Default export: the module's API object.
 *   start({ q, mode, ctx, view, point, controls, onFirst, onHint, onDone })
 *     -> the `reveal` callback for mode.mount(). `controls()` gives what
 *        mount() returned and `point` is the skill's teaching point, if any.
 *        onFirst(kind, pickedBtn, scoreDetail, quality), optional, runs on the
 *        first answer, for a caller that records it; onHint(hintEl) after each
 *        hint is shown; onDone(kind, pickedBtn, scoreDetail, tries, firstBtn)
 *        once, when the answer should be shown, with the first wrong choice's
 *        button.
 */

function start({ q, mode, ctx, view, point, controls: mounted, onFirst, onHint, onDone }) {
  const C = ctx.C;
  let tries = 0;
  let done = false;
  let lastWrong = null;
  let firstBtn = null;
  let hintEl = null;

  function showHint(html) {
    if (hintEl) hintEl.remove();
    // Focus reads it out, so it is not announced as well.
    hintEl = C.el(`<div class="feedback retry-hint" tabindex="-1"><strong>Not quite.</strong> Have another try. <div class="why-line">${html}</div></div>`);
    view.appendChild(hintEl);
    C.focus(hintEl, { preventScroll: true });
    onHint(hintEl);
  }

  return function answer(kind, pickedBtn, scoreDetail, quality) {
    if (done) return;
    if (!lastWrong && onFirst) onFirst(kind, pickedBtn, scoreDetail, quality);
    if (kind !== "idk") tries++;
    if (kind === "wrong") {
      firstBtn = firstBtn || pickedBtn;
      lastWrong = { pickedBtn, scoreDetail };
      const controls = mounted();
      if (mode.retry && mode.retry(controls, pickedBtn)) {
        controls.idkBtn.textContent = "Show me the answer";
        showHint(mode.hint({ q, ctx, controls, pickedBtn, point }));
        return;
      }
    }
    done = true;
    if (hintEl) hintEl.remove();
    if (kind === "idk" && lastWrong) onDone("wrong", lastWrong.pickedBtn, lastWrong.scoreDetail, tries, firstBtn);
    else onDone(kind, pickedBtn, scoreDetail, tries, firstBtn);
  };
}

const api = { start };

export default api;
