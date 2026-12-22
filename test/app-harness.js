// Shared jsdom scaffolding for tests that boot the whole app.
import fs from "node:fs";
import path from "node:path";

const { app, midiInput } = globalThis.MTT;

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
/** The real page's <body> markup (scripts set through innerHTML do not run). */
export const pageBody = html.slice(html.indexOf("<body>") + "<body>".length, html.indexOf("</body>"));

export function scaffold() {
  document.body.innerHTML = `
    <header class="appbar">
      <nav class="tabs"><button type="button" data-tab="home" class="active">Home</button></nav>
      <select id="grade-select"></select>
    </header>
    <main id="main" tabindex="-1"></main>`;
}

export function fakeStore({ sound = false, state } = {}) {
  const seed = state || { stateVersion: 2, srs: {}, settings: { grade: 4, gradeChosen: true, sound } };
  const m = new Map([["mtt.v1", JSON.stringify(seed)]]);
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

export async function connectedPiano() {
  const port = { id: "kbd", name: "Piano", manufacturer: "", state: "connected", onmidimessage: null };
  const midi = midiInput.create({
    navigator: { requestMIDIAccess: () => Promise.resolve({ inputs: new Map([["kbd", port]]), onstatechange: null }) },
  });
  await midi.connect();
  const press = (note, velocity = 70, time = 0) => {
    port.onmidimessage({ data: Uint8Array.from([0x90, note, velocity]), timeStamp: time });
    port.onmidimessage({ data: Uint8Array.from([0x80, note, 0]), timeStamp: time + 100 });
  };
  return { midi, press };
}

export function bootApp({ seed, midi, sound, state, now, body } = {}) {
  if (body) document.body.innerHTML = body;
  else scaffold();
  localStorage.removeItem(globalThis.MTT.quizResume.KEY);
  localStorage.removeItem(globalThis.MTT.quizResume.MOCK_KEY);
  localStorage.removeItem(globalThis.MTT.quizResume.AURAL_TEST_KEY);
  window.location.hash = "";
  return app.boot({ document, storage: fakeStore({ sound, state }), seed, now, midi: midi || midiInput.create({ navigator: {} }) });
}

// Opens a single-question quiz on aural topic `topicId`, with the question
// that `pick(topic)` returns.
export function openQuestion(inst, topicId, pick) {
  const topic = inst.ctx.content.auralGrades.flatMap((ag) => ag.topics).find((t) => t.id === topicId);
  const q = pick(topic);
  inst.router.navigate("quiz", { single: Object.assign({}, topic, { questions: () => q }) });
  return q;
}

export const buttonByText = (re) => [...document.querySelectorAll("button")].find((b) => re.test(b.textContent));

// Asks for the answer after a wrong one, if another try is on offer.
export function giveUp() {
  const button = buttonByText(/^Show me the answer$/);
  if (button && !button.disabled) button.click();
}

// Answers whatever question the quiz is showing: the first choice, or "I don't
// know" on a question answered on the staff or by performing. A wrong choice
// that earns another try is given up, so the answer always shows.
export function answerCurrent() {
  const answer = document.querySelector(".choice:not(:disabled), .idk-btn:not(:disabled), .mic-self-report button:not(:disabled)");
  if (!answer) throw new Error("No way to answer the current question");
  answer.click();
  giveUp();
}

// Answers and moves on until the session summary shows, calling onQuestion
// before each answer.
export function finishSession(onQuestion = () => {}) {
  for (let guard = 0; guard < 150 && !document.querySelector("#main .finish-card"); guard++) {
    onQuestion();
    answerCurrent();
    [...document.querySelectorAll("#main .btn")].pop().click();
  }
}
