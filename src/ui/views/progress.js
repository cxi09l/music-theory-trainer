/* ui/views/progress.js - the progress / analytics view.
 *
 * A local-only read of how the learner is doing: estimated level (with any
 * suggested change of working grade and a link to re-run placement), overall
 * accuracy, the last fortnight's practice days, skills by review state for each
 * grade and strand (written up to the current grade, aural kept apart), the
 * weakest learning objectives with one-tap practice, and a recent-misses list for
 * deliberate review, and repeated misconceptions. Derived from the SRS card
 * map via core/analytics.js and the miss and misconception logs in
 * core/state.js - nothing is sent anywhere.
 *
 * Default export: the module's API object.
 */
import autoGrade from "../auto-grade.js";
import gradeSuggestion from "../grade-suggestion.js";
import curriculumDashboard from "../curriculum-dashboard.js";
import visuals from "../progress-visuals.js";
import notation from "../../notation.js";

function pct(x) { return Math.round((x || 0) * 100); }

// A miss's staves go under its prompt, and the learner's own staff, for a
// written answer, under what they said.
function addMissStaves(C, row, m) {
  let after = row.querySelector(".miss-prompt");
  (m.staves || []).forEach((spec) => {
    const staff = notation.staff(spec);
    after.after(staff);
    after = staff;
  });
  if (m.attempt) row.appendChild(C.attemptStaff(m.attempt, m.yourAnswer));
}

function render(main, ctx) {
  const C = ctx.C;
  const store = ctx.store;
  const A = ctx.analytics;
  const topics = ctx.session.quizableTopics(ctx.content);
  const auralTopics = ctx.session.auralTopics(ctx.content);
  const srsMap = store.srsMap();
  const st = store.get();
  const now = ctx.now();

  const view = C.el(`<div class="view"><h1 tabindex="-1">Your progress</h1></div>`);
  const recheckButton = () => C.button("Re-check my level", () => ctx.router.navigate("placement"), { className: "ghost" });
  const dataButton = () => C.button("Your data", () => ctx.router.navigate("data"), { className: "ghost" });
  main.appendChild(view);

  const overall = A.overall(srsMap);
  if (!overall.evidence) {
    view.appendChild(C.el(`<div class="card"><p class="muted" style="margin:0">No data yet. Once you've answered a few questions, this shows your estimated level, accuracy by grade, and the topics worth more practice.</p></div>`));
    const row = C.el(`<div class="button-row"></div>`);
    row.appendChild(C.button("Start practising", () => ctx.router.navigate("quiz")));
    row.appendChild(recheckButton());
    row.appendChild(dataButton());
    view.appendChild(row);
    return;
  }

  const est = A.estimatedLevel(srsMap, topics);
  const auralGm = A.gradeMastery(srsMap, auralTopics);
  const acc = overall.accuracy == null ? "—" : pct(overall.accuracy) + "%";

  view.appendChild(C.el(`
      <div class="stats-row">
        <div class="stat"><div class="stat-num">${est.label}</div><div class="stat-lbl">estimated level</div></div>
        <div class="stat"><div class="stat-num">${acc}</div><div class="stat-lbl">overall accuracy</div></div>
        <div class="stat"><div class="stat-num">🔥 ${C.escapeHtml(st.streak)}</div><div class="stat-lbl">day streak</div></div>
        <div class="stat"><div class="stat-num">${C.escapeHtml(st.totalAnswered || 0)}</div><div class="stat-lbl">answered</div></div>
      </div>`));
  view.appendChild(C.el(`<p class="muted" style="margin:-8px 0 18px">${est.detail}</p>`));
  view.appendChild(visuals.dayGrid(st.practiceDays, now));

  const suggestion = !autoGrade.on(ctx) && gradeSuggestion.card(ctx, { onAccept: () => ctx.router.refresh() });
  if (suggestion) view.appendChild(suggestion);
  const autoStatus = autoGrade.status(ctx);
  const recheck = C.el(`<p class="muted" style="margin:0 0 18px"></p>`);
  recheck.textContent = `Working at Grade ${st.settings.grade}. ${autoStatus ? autoStatus + " " : ""}`;
  recheck.appendChild(recheckButton());
  view.appendChild(recheck);

  const maxGrade = st.settings.grade || 4;
  const upToGrade = (list) => list.filter((topic) => topic.grade >= 1 && topic.grade <= maxGrade);
  view.appendChild(gradeCard("By grade", topics, est.grades, maxGrade,
    (m) => `${m.secure}/${m.total} curriculum objectives demonstrated`));
  view.appendChild(strandCard("By strand", "written", topics));

  // Aural is a distinct exam component with its own pace, so its grades are
  // not cut off at the chosen theory grade.
  if (Object.values(auralGm).some((m) => m.attempted > 0)) {
    view.appendChild(gradeCard("Aural, by grade", auralTopics, auralGm, 8,
      (m) => `${m.seen}/${m.total} objectives demonstrated`));
    view.appendChild(strandCard("Aural, by strand", "aural", auralTopics));
  }

  function barCard(title, note, rows) {
    const card = C.el(`<div class="card"><h2 class="card-title">${title}</h2><p class="muted" style="margin-top:0">${note}</p></div>`);
    rows.forEach(({ name, detail, counts }) => {
      const row = C.el(`
          <div class="grade-row">
            <div class="grade-row-head">
              <span class="grade-row-name">${name}</span>
              <span class="muted grade-row-detail">${detail}</span>
            </div>
          </div>`);
      row.appendChild(visuals.skillBar(`${title}, ${name}`, counts));
      card.appendChild(row);
    });
    return card;
  }

  function gradeCard(title, list, grades, last, demonstrated) {
    const rows = [];
    for (let g = 1; g <= last; g++) {
      const m = grades[g];
      if (!m) continue;
      const skills = A.uniqueObjectives(list.filter((topic) => topic.grade === g));
      rows.push({
        name: `Grade ${g}`,
        detail: m.attempted > 0 ? `${demonstrated(m)} · ${pct(m.mastery)}% mastery` : "not started",
        counts: A.skillCounts(srsMap, skills, now),
      });
    }
    return barCard(title, "Every skill you can practise, by where it stands: secure, still learning, due for review, or not seen yet.", rows);
  }

  function strandCard(title, kind, list) {
    const { strands } = curriculumDashboard.strandProgress(kind, srsMap, upToGrade(list), now);
    return barCard(title, maxGrade > 1 ? `Skills from Grades 1 to ${maxGrade}.` : "Skills from Grade 1.",
      strands.map(({ label, counts }) => ({ name: label, detail: `${counts.secure}/${counts.total} skills secure`, counts })));
  }

  // Weakest objectives, with one-tap practice of their parent topic.
  const allTopics = ctx.topics.list(ctx.content, { quizable: true });
  const weak = A.weakAreas(srsMap, allTopics, 5);
  if (weak.length) {
    const fc = C.el(`<div class="card focus-card"><h2 class="card-title">Focus areas</h2><p class="muted" style="margin-top:0">Your weakest skills - tap to practise the related topic.</p></div>`);
    const row = C.el(`<div class="focus-chips"></div>`);
    weak.forEach((w) => {
      const topic = allTopics.find((t) => t.id === w.topicId);
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "focus-chip";
      const a = w.accuracy == null ? "" : ` · ${pct(w.accuracy)}%`;
      chip.innerHTML = `${w.title} <span class="muted">(G${w.grade}${a})</span>`;
      chip.setAttribute("aria-label", `Practise ${w.title}, Grade ${w.grade}`);
      chip.addEventListener("click", () => ctx.router.navigate("quiz", { single: ctx.session.objectiveUnit(topic, w.id) }));
      row.appendChild(chip);
    });
    fc.appendChild(row);
    view.appendChild(fc);
  }

  const patterns = ctx.diagnose.patterns(st.misconceptionLog);
  if (patterns.length) {
    const pc = C.el(`<div class="card patterns-card"><h2 class="card-title">Patterns in your mistakes</h2><p class="muted" style="margin-top:0">Slips that keep coming back, and the rule that fixes each.</p></div>`);
    patterns.forEach((p) => {
      const row = C.el(`
          <div class="miss-row">
            <div class="miss-row-head"><span><b>${C.escapeHtml(p.label)}</b> · ${p.count} times recently</span></div>
            <p class="miss-answers">${p.rule}</p>
          </div>`);
      const topic = allTopics.find((t) => (t.objectives || []).some((o) => o.id === p.objectiveId));
      const unit = topic && ctx.session.objectiveUnit(topic, p.objectiveId);
      if (unit) {
        row.appendChild(C.button(`Practise ${unit.scheduledObjective.title}`,
          () => ctx.router.navigate("quiz", { single: unit }), { className: "ghost" }));
      }
      pc.appendChild(row);
    });
    view.appendChild(pc);
  }

  // Recent misses: a small bounded review list (core/state.js recordMiss),
  // newest first, so the learner can go back over exactly what they got
  // wrong rather than just an aggregate accuracy number.
  const misses = st.misses || [];
  if (misses.length) {
    const mc = C.el(`<div class="card misses-card"><h2 class="card-title">Recent misses</h2><p class="muted" style="margin-top:0">Questions you got wrong recently - worth another look.</p></div>`);
    const list = C.el(`<div class="miss-list"></div>`);
    misses.forEach((m) => {
      const title = m.objectiveTitle || m.topicTitle;
      const row = C.el(`
          <div class="miss-row">
            <div class="miss-row-head"><span>Grade ${C.escapeHtml(m.grade)} · ${C.escapeHtml(title)}</span></div>
            <p class="miss-prompt">${C.escapeHtml(m.prompt)}</p>
            <p class="miss-answers">You said: <b>${C.escapeHtml(m.yourAnswer)}</b> · Correct: <b>${C.escapeHtml(m.correctAnswer)}</b></p>
          </div>`);
      addMissStaves(C, row, m);
      const unit = ctx.session.unitFor(ctx.content, m);
      if (unit) {
        row.appendChild(C.button("Drill", () => ctx.router.navigate("quiz", { single: unit }),
          { className: "ghost", ariaLabel: `Drill ${title}` }));
      }
      list.appendChild(row);
    });
    mc.appendChild(list);
    view.appendChild(mc);
  }

  const footer = view.appendChild(C.el(`<div class="button-row"></div>`));
  footer.appendChild(C.button("Back home", () => ctx.router.navigate("home"), { className: "ghost" }));
  footer.appendChild(dataButton());
}

const api = { render };

export default api;
