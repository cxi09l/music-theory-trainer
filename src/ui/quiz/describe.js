/** ui/quiz/describe.js - the describe-the-music answer mode.
 *
 * Answers a question carrying q.describe (content/aural/describe.js): a
 * category for each feature, answered by picking one of its answers or by
 * typing words, with a line under the field saying how the words read. In an
 * open question the learner describes as many categories as they choose,
 * at least q.describe.require. Nothing is marked until the description is
 * submitted; then each category shows whether it was right, and the
 * explanation gives the model description. The answer counts as correct
 * only if every category asked for was right, and passes the credit as its
 * quality.
 *
 * render() is the builder alone, for the aural test simulation: it reports
 * what each category reads as on every change and never marks. opts.saved
 * (category id -> value) restores earlier answers.
 *
 * Registers answer mode "describe" in ui/quiz/answer-modes.js; ui/views/quiz.js
 * imports this file so the registration runs.
 *
 * Default export: the registered mode.
 */
import describe from "../../content/aural/describe.js";
import answerModes from "./answer-modes.js";

const { IDK_TEXT } = answerModes;

function readText(r) {
  if (r.status === "ok") return `Read as: ${r.value}.`;
  if (r.status === "unknown") return "Not a word this knows: try another, or pick one above.";
  if (r.reason === "negated") return "Say what the music did rather than what it did not.";
  if (r.reason === "ambiguous") return `Could mean ${r.heard.join(" or ")}: say which.`;
  return "";
}

// The categories as fields. Returns { picks, lock, fields }; onChange(picks)
// follows every change.
function builder(view, q, C, onChange, saved) {
  const spec = q.describe;
  const picks = {};
  const box = C.el(`<div class="describe-panel"></div>`);
  const count = spec.open ? C.el(`<p class="describe-count muted" aria-live="polite"></p>`) : null;
  const paintCount = () => {
    if (!count) return;
    const n = Object.values(picks).filter(Boolean).length;
    count.textContent = `${n} described, at least ${spec.require} asked for.`;
  };
  const fields = spec.categories.map((c, i) => {
    picks[c.id] = (saved && c.values.includes(saved[c.id])) ? saved[c.id] : null;
    const field = C.el(`<fieldset class="describe-cat"><legend>${c.label}</legend></fieldset>`);
    const chips = C.el(`<div class="describe-values"></div>`);
    const buttons = c.values.map((v) => {
      const b = C.button(v, () => {
        text.value = "";
        say("");
        set(picks[c.id] === v ? null : v);
      }, { className: "ghost describe-value" });
      chips.appendChild(b);
      return b;
    });
    const inputId = `describe-${i}`;
    const words = C.el(`<label class="describe-words" for="${inputId}">Or describe the ${c.label.toLowerCase()} in your own words</label>`);
    const text = /** @type {HTMLInputElement} */ (C.el(`<input type="text" id="${inputId}" class="describe-text" autocomplete="off" aria-describedby="${inputId}-read">`));
    const read = C.el(`<p class="describe-read muted" id="${inputId}-read" aria-live="polite"></p>`);
    // Announced only when the reading changes, not on every keystroke.
    const say = (line) => { if (read.textContent !== line) read.textContent = line; };
    text.addEventListener("input", () => {
      const r = describe.interpret(text.value, c.values);
      say(readText(r));
      if (r.value !== picks[c.id]) set(r.value);
    });
    field.appendChild(chips);
    field.appendChild(words);
    field.appendChild(text);
    field.appendChild(read);
    box.appendChild(field);
    function paint() {
      buttons.forEach((b, k) => {
        const on = c.values[k] === picks[c.id];
        b.classList.toggle("on", on);
        b.setAttribute("aria-pressed", String(on));
      });
    }
    function set(v) {
      picks[c.id] = v;
      paint();
      paintCount();
      onChange(Object.assign({}, picks));
    }
    paint();
    return { c, field, buttons, text };
  });
  if (count) box.insertBefore(count, box.firstChild);
  paintCount();
  view.appendChild(box);
  return {
    picks: () => Object.assign({}, picks),
    lock: (clear) => fields.forEach((f) => {
      if (clear) {
        f.buttons.forEach((b) => { b.classList.remove("on"); b.setAttribute("aria-pressed", "false"); });
        f.text.value = "";
      }
      f.buttons.forEach((b) => { b.disabled = true; });
      f.text.disabled = true;
    }),
    fields,
  };
}

function mount(view, q, C, ctx, reveal) {
  const spec = q.describe;
  const panel = builder(view, q, C, () => {});
  const row = C.el(`<div class="button-row describe-actions"></div>`);
  const short = C.el(`<p class="describe-short muted" role="alert"></p>`);
  const submit = C.button("Submit description", () => finish(false));
  const idkBtn = C.button("I don't know - show me", () => finish(true), { className: "ghost idk-btn" });
  row.appendChild(submit);
  row.appendChild(idkBtn);
  view.appendChild(row);
  view.appendChild(short);

  function finish(idk) {
    const picks = idk ? {} : panel.picks();
    if (!idk && spec.open && Object.values(picks).filter(Boolean).length < spec.require) {
      short.textContent = `Describe at least ${spec.require} features first.`;
      return;
    }
    short.textContent = "";
    panel.lock(idk);
    submit.disabled = true;
    idkBtn.disabled = true;
    const marked = describe.mark(spec, picks);
    marked.categories.forEach((m, i) => {
      const field = panel.fields[i].field;
      field.classList.add(m.right ? "ok" : "bad");
      let line = `<span aria-hidden="true">✓</span> <span class="sr-only">Right.</span> ${m.answer}`;
      if (!m.right) {
        line = m.given
          ? `<span aria-hidden="true">✗</span> <span class="sr-only">Not right.</span> The answer: <b>${m.answer}</b>`
          : `<span class="muted">Not described.</span> The answer: <b>${m.answer}</b>`;
      }
      field.appendChild(C.el(`<p class="describe-mark">${line}</p>`));
    });
    const detail = { right: marked.right, out: marked.out, yours: describe.summary(marked) || IDK_TEXT };
    if (idk) reveal("idk", null, detail, 0);
    else reveal(marked.credit >= 1 ? "correct" : "wrong", null, detail, marked.credit);
  }

  return { stop: null, choiceButtons: [], idkBtn };
}

function render(view, q, C, ctx, onResult, lockPlayback, opts) {
  builder(view, q, C, onResult, opts && opts.saved);
  return () => {};
}

const mode = answerModes.register({
  id: "describe",
  rank: 30,
  claims: function (q) { return !!q.describe; },
  mount,
  render,
  slowReplay: false,
  numberKeys: false,
  countsChoices: false,
  unscoredConfidence: null,
  yourAnswer: function (kind, pickedBtn, detail) { return detail.yours; },
  correctAnswer: function (q) { return q.answer; },
  verdict: function (kind, q, detail) {
    if (kind === "idk") return `<span class="no">The model description is below.</span> `;
    return `<span class="no">✗ ${detail.right} of ${detail.out} features right.</span> Each feature is marked above. `;
  },
  missAnnouncement: function (q, detail) { return `${detail.right} of ${detail.out} features right. `; },
  revealHtml: function () { return ""; },
});

export default mode;
