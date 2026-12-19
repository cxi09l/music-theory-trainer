/** ui/quiz/choice.js - the multiple-choice answer mode.
 *
 * Answers any question no other mode claims by picking one of q.choices, with
 * the number keys 1-9 as shortcuts, or by saying "I don't know".
 *
 * Registers answer mode "choice" in ui/quiz/answer-modes.js; ui/views/quiz.js
 * imports this file so the registration runs.
 *
 * Default export: the registered mode.
 *
 * @typedef {HTMLButtonElement & { _choice?: string }} ChoiceButton
 */
import answerModes from "./answer-modes.js";

const { stripTags } = answerModes;

const mode = answerModes.register({
  id: "choice",
  rank: 100,
  claims: function () { return true; },
  mount: function (view, q, C, ctx, reveal) {
    const choiceButtons = [];
    const wrap = C.el(`<div class="choices" role="group" aria-label="Answer choices" style="margin-top:16px"></div>`);

    q.choices.forEach((choice, i) => {
      const btn = /** @type {ChoiceButton} */ (document.createElement("button"));
      btn.className = "choice";
      btn.type = "button";
      // Number prefix doubles as a keyboard shortcut hint.
      btn.innerHTML = `<span class="choice-key" aria-hidden="true">${i + 1}</span> ${choice}`;
      btn._choice = choice;
      btn.addEventListener("click", () => reveal(choice === q.answer ? "correct" : "wrong", btn));
      wrap.appendChild(btn);
      choiceButtons.push(btn);
    });
    view.appendChild(wrap);

    const idkBtn = document.createElement("button");
    idkBtn.className = "idk-btn";
    idkBtn.type = "button";
    idkBtn.textContent = "I don't know - explain";
    idkBtn.addEventListener("click", () => reveal("idk", null));
    view.appendChild(idkBtn);
    return { stop: null, choiceButtons, idkBtn };
  },
  slowReplay: false,
  numberKeys: true,
  countsChoices: true,
  unscoredConfidence: null,
  yourAnswer: function (kind, pickedBtn) {
    return kind === "idk" ? "(said I don't know)" : stripTags(pickedBtn ? pickedBtn._choice : "");
  },
  correctAnswer: function (q) { return stripTags(q.answer); },
  verdict: function (kind, q) {
    return kind === "wrong"
      ? `<span class="no">✗ Not quite</span> - the answer is <b>${q.answer}</b>.`
      : `<span class="idk-label">The answer is <b>${q.answer}</b>.</span>`;
  },
  missAnnouncement: function (q) { return "Not quite. The answer is " + q.answer + ". "; },
  revealHtml: function () { return ""; },
});

export default mode;
