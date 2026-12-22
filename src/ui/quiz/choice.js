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
import givesAway from "../../core/gives-away.js";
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
  // Down to one choice there is nothing left to work out.
  retry: function ({ choiceButtons }, pickedBtn) {
    pickedBtn.disabled = true;
    pickedBtn.classList.add("wrong");
    return choiceButtons.filter((b) => !b.disabled).length > 1;
  },
  // What the picked choice really is, then how to work out the right one: the
  // rule behind the slip, else the skill's own point. Vocabulary has no method
  // to add, so there the note stands alone.
  hint: function ({ q, ctx, pickedBtn, point }) {
    const picked = pickedBtn._choice;
    const note = (q.meta.choiceNotes || {})[picked];
    const usePoint = point && (!note || (q.meta.strand !== "terminology" && !givesAway.namesAnswer(point, q)));
    const method = ctx.diagnose.hint(q, picked) || (usePoint ? point : "");
    return [note, method].filter(Boolean).join(" ")
      || `${q.audio ? "Listen again" : "Read the question again"}, then choose from the answers that are left.`;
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
