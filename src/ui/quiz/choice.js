/** ui/quiz/choice.js - the multiple-choice answer mode.
 *
 * Answers any question no other mode claims by picking one of q.choices, with
 * the number keys 1-9 as shortcuts, or by saying "I don't know".
 *
 * Registers answer mode "choice" in ui/quiz/answer-modes.js; ui/views/quiz.js
 * imports this file so the registration runs.
 *
 * Default export: the registered mode.
 */
import answerModes from "./answer-modes.js";

const { stripTags, choiceControls, missVerdict, IDK_TEXT } = answerModes;

const mode = answerModes.register({
  id: "choice",
  rank: 100,
  claims: function () { return true; },
  mount: function (view, q, C, ctx, reveal) {
    const { buttons, idkBtn } = choiceControls(view, C, q.choices, (choice, btn) => {
      if (choice == null) reveal("idk", null);
      else reveal(choice === q.answer ? "correct" : "wrong", btn);
    });
    return { stop: null, choiceButtons: buttons, idkBtn };
  },
  slowReplay: false,
  numberKeys: true,
  countsChoices: true,
  unscoredConfidence: null,
  yourAnswer: function (kind, pickedBtn) {
    return kind === "idk" ? IDK_TEXT : stripTags(pickedBtn ? pickedBtn._choice : "");
  },
  correctAnswer: function (q) { return stripTags(q.answer); },
  verdict: function (kind, q) { return missVerdict(kind, q.answer, q.choices); },
  missAnnouncement: function (q) { return "Not quite. The answer is " + stripTags(q.answer) + ". "; },
  revealHtml: function () { return ""; },
});

export default mode;
