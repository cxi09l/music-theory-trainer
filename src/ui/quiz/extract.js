/** ui/quiz/extract.js - the extract-set answer mode.
 *
 * Answers a question carrying q.extract.parts: several multiple-choice
 * questions on the one extract its prompt shows. The parts come one at a
 * time under the extract, each marked with its explanation as soon as it is
 * answered; the last one closes the set, which counts as correct only if
 * every part was, and passes the share right as the answer's quality.
 *
 * Registers answer mode "extract" in ui/quiz/answer-modes.js; ui/views/quiz.js
 * imports this file so the registration runs.
 *
 * Default export: the registered mode.
 */
import answerModes from "./answer-modes.js";

const { stripTags, choiceControls, missVerdict, IDK_TEXT } = answerModes;

const FEEDBACK_CLASS = { correct: "good", wrong: "bad", idk: "idk" };

const numbered = (list) => list.map((text, i) => `${i + 1}. ${text}`).join(" · ");

function mount(view, q, C, ctx, reveal) {
  const parts = q.extract.parts;
  const picked = [];
  const panel = C.el(`<div class="extract-panel"></div>`);
  view.appendChild(panel);
  let onKey = null;

  function detachKeys() {
    if (onKey) { document.removeEventListener("keydown", onKey); onKey = null; }
  }

  function finish() {
    const right = picked.filter((p, i) => p === parts[i].answer).length;
    const detail = {
      right,
      total: parts.length,
      yours: numbered(picked.map((p) => (p == null ? IDK_TEXT : stripTags(p)))),
    };
    reveal(right === parts.length ? "correct" : "wrong", null, detail, right / parts.length);
  }

  function show(i) {
    const part = parts[i];
    const box = C.el(`<div class="extract-part" role="group" aria-label="Question ${i + 1} of ${parts.length}"></div>`);
    box.appendChild(C.el(`<p class="extract-count muted">Question ${i + 1} of ${parts.length}</p>`));
    const ask = C.el(`<div class="extract-ask" tabindex="-1"></div>`);
    ask.innerHTML = part.prompt;
    box.appendChild(ask);
    const { buttons, idkBtn } = choiceControls(box, C, part.choices, answer);
    panel.appendChild(box);
    C.focus(ask);

    onKey = function (e) {
      if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      const n = parseInt(e.key, 10);
      if (n >= 1 && n <= buttons.length) {
        e.preventDefault();
        buttons[n - 1].click();
      }
    };
    document.addEventListener("keydown", onKey);

    function answer(choice, btn) {
      detachKeys();
      picked.push(choice);
      let kind = "wrong";
      if (choice === part.answer) kind = "correct";
      else if (choice == null) kind = "idk";
      buttons.forEach((b) => {
        b.disabled = true;
        if (b._choice === part.answer) b.classList.add("correct");
        else if (b === btn) b.classList.add("wrong");
      });
      idkBtn.disabled = true;
      const verdict = kind === "correct" ? `<span class="ok">✓ Correct</span>` : missVerdict(kind, part.answer);
      const why = part.explanation ? `<div class="why-line">${part.explanation}</div>` : "";
      box.appendChild(C.el(`<div class="extract-feedback feedback ${FEEDBACK_CLASS[kind]}">${verdict}${why}</div>`));
      C.announce((kind === "correct" ? "Correct. " : `The answer is ${stripTags(part.answer)}. `) + stripTags(part.explanation || ""));
      if (i === parts.length - 1) {
        finish();
        return;
      }
      const next = C.button(`Question ${i + 2} of ${parts.length} →`, () => {
        next.disabled = true;
        show(i + 1);
      });
      next.classList.add("extract-next");
      box.appendChild(next);
      C.focus(next);
    }
  }

  show(0);
  return { stop: detachKeys, choiceButtons: [], idkBtn: null };
}

const mode = answerModes.register({
  id: "extract",
  rank: 30,
  claims: function (q) { return !!(q.extract && q.extract.parts); },
  mount,
  slowReplay: false,
  numberKeys: false,
  countsChoices: false,
  unscoredConfidence: null,
  yourAnswer: function (kind, pickedBtn, detail) { return detail.yours; },
  correctAnswer: function (q) { return numbered(q.extract.parts.map((p) => stripTags(p.answer))); },
  verdict: function (kind, q, detail) {
    return `<span class="no">✗ ${detail.right} of ${detail.total} right.</span> Each part's answer is marked above. `;
  },
  missAnnouncement: function (q, detail) { return `Set finished: ${detail.right} of ${detail.total} right. `; },
  revealHtml: function () { return ""; },
});

export default mode;
