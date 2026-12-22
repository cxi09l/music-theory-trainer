/* ui/curriculum-dashboard.js - shared Learn and Aural curriculum navigator. */
import analyticsApi from "../core/analytics.js";
import components from "./components.js";
import icons from "./icons.js";
import visuals from "./progress-visuals.js";

const THEORY_STRANDS = [
  { id: "notation", label: "Notation & clefs" },
  { id: "rhythm", label: "Rhythm & metre" },
  { id: "keys", label: "Keys & scales" },
  { id: "intervals", label: "Intervals" },
  { id: "harmony", label: "Harmony & analysis" },
  { id: "terminology", label: "Terms & instruments" },
];

const AURAL_STRANDS = [
  { id: "pulse-rhythm", label: "Pulse & rhythm" },
  { id: "pitch-memory", label: "Pitch & memory" },
  { id: "sight-singing", label: "Singing from notation" },
  { id: "harmony-tonality", label: "Harmony & tonality" },
  { id: "musical-features", label: "Musical features" },
];

function shortTitle(topic) {
  return topic.title.replace(/^Aural:\s*/i, "");
}

function inferTheoryStrand(topic) {
  const text = `${topic.id} ${topic.title}`.toLowerCase();
  if (/rhythm|time|metre|meter|triplet|duplet|note.value/.test(text)) return "rhythm";
  if (/key|scale|degree/.test(text)) return "keys";
  if (/interval|tone|semitone/.test(text)) return "intervals";
  if (/chord|triad|cadence|harmony|modulation|figured|composition|analysis/.test(text)) return "harmony";
  if (/term|instrument|voice|ornament/.test(text)) return "terminology";
  return "notation";
}

function theoryTopicStrands(topic) {
  const valid = new Set(THEORY_STRANDS.map((strand) => strand.id));
  const ids = (topic.objectives || []).map((objective) => objective.strand).filter((id) => valid.has(id));
  return [...new Set(ids.length ? ids : [inferTheoryStrand(topic)])];
}

function auralTopicStrands(topic) {
  const ids = new Set();
  const objectiveStrands = (topic.objectives || []).map((objective) => objective.strand);
  const title = topic.title.toLowerCase();
  if (objectiveStrands.includes("aural-rhythm")) ids.add("pulse-rhythm");
  if (/sight-sing/.test(topic.id)) ids.add("sight-singing");
  else if (objectiveStrands.includes("aural-pitch")) ids.add("pitch-memory");
  if (objectiveStrands.includes("aural-harmony") || /tonality|major or minor/.test(title)) ids.add("harmony-tonality");
  if (objectiveStrands.includes("aural-features") && !/^aural:\s*major or minor/i.test(topic.title)) {
    ids.add("musical-features");
  }
  return [...ids];
}

// A skill counts once, under its own strand. An aural topic listed under two
// strands splits its skills between them.
function objectiveStrand(kind, topic, objective) {
  if (kind !== "aural") return theoryTopicStrands({ ...topic, objectives: [objective] })[0];
  const strands = auralTopicStrands(topic);
  if (strands.length < 2) return strands[0];
  return /harmony|tonality/.test(objective.id) ? "harmony-tonality" : strands.find((id) => id !== "harmony-tonality");
}

/** Skill counts for all of `topics`' practisable skills and for each strand with any. */
function strandProgress(kind, srsMap, topics, now) {
  const practisable = topics.filter(availableForRecommendation);
  const byId = new Map(practisable.map((topic) => [topic.id, topic]));
  const skills = analyticsApi.uniqueObjectives(practisable)
    .map((skill) => ({ skill, strand: objectiveStrand(kind, byId.get(skill.topicId), skill) }));
  const countsOf = (list) => analyticsApi.skillCounts(srsMap, list.map((entry) => entry.skill), now);
  return {
    all: countsOf(skills),
    strands: (kind === "aural" ? AURAL_STRANDS : THEORY_STRANDS)
      .map((strand) => ({ ...strand, counts: countsOf(skills.filter((entry) => entry.strand === strand.id)) }))
      .filter((strand) => strand.counts.total > 0),
  };
}

function topicFormats(topic, hasLesson) {
  const formats = [];
  if (hasLesson) formats.push("Lesson");
  if (typeof topic.questions === "function") formats.push("Practice");
  if (topic.lab) formats.push("Lab");
  return formats;
}

function availableForRecommendation(topic) {
  return typeof topic.questions === "function";
}

function recommendationScore(entry, currentGrade) {
  const statusScore = { due: 90, "needs-work": 75, "in-progress": 55, new: 35, secure: 0 };
  let score = statusScore[entry.progress.status] || 0;
  if (entry.grade === currentGrade) score += 100;
  else if (entry.grade < currentGrade) score += Math.max(15, 35 - (currentGrade - entry.grade) * 3);
  else if (entry.grade === currentGrade + 1) score += 10;
  score += entry.progress.due * 2 + entry.progress.weak;
  return score;
}

function recommendedEntry(entries, currentGrade) {
  return entries.filter((entry) => availableForRecommendation(entry.topic)).slice().sort((a, b) => {
    const score = recommendationScore(b, currentGrade) - recommendationScore(a, currentGrade);
    return score || a.order - b.order;
  })[0] || null;
}

function recommendationReason(entry) {
  const focus = entry.progress.focus && entry.progress.focus.title;
  if (entry.progress.status === "due") return focus ? `Review ${focus}.` : "This skill is due for review.";
  if (entry.progress.status === "needs-work") return focus ? `Strengthen ${focus}.` : "This topic needs more practice.";
  if (entry.progress.status === "in-progress") return "Continue the skills you have started here.";
  if (entry.progress.status === "secure") return "Keep this secure with a short review.";
  return "Start here for the next useful step at your grade.";
}

function prefersPractice(entry, kind) {
  return availableForRecommendation(entry.topic)
    && (kind === "aural" || entry.progress.status !== "new");
}

function statusDetail(progress) {
  if (progress.focus && (progress.status === "due" || progress.status === "needs-work")) {
    return `${progress.label}: ${progress.focus.title}`;
  }
  if (progress.legacy && progress.total > 1) return `${progress.label}; skill-level detail starts with your next answer`;
  return progress.label;
}

function render(root, options) {
  const C = options.C;
  const analytics = analyticsApi;
  const srsMap = options.srsMap || {};
  const now = options.now == null ? Date.now() : options.now;
  const kind = options.kind;
  const strands = kind === "aural" ? AURAL_STRANDS : THEORY_STRANDS;
  const topicStrands = kind === "aural" ? auralTopicStrands : theoryTopicStrands;
  const entries = [];

  (options.grades || []).forEach((gradeGroup) => {
    (gradeGroup.topics || []).forEach((topic) => {
      entries.push({
        topic,
        grade: gradeGroup.grade,
        order: entries.length,
        strands: topicStrands(topic),
        progress: analytics.topicProgress(srsMap, topic, now),
      });
    });
  });

  let selectedGrade = entries.some((entry) => entry.grade === options.currentGrade)
    ? options.currentGrade
    : (options.grades[0] && options.grades[0].grade);
  let selectedStrand = "all";
  let query = "";

  const dashboard = C.el(`
      <div class="curriculum-dashboard">
        <section class="curriculum-cue" aria-labelledby="curriculum-recommendation-heading">
          <div class="curriculum-cue-copy">
            <p class="eyebrow">Recommended next</p>
            <h2 id="curriculum-recommendation-heading"></h2>
            <p class="curriculum-cue-reason"></p>
            <p class="curriculum-cue-meta"></p>
          </div>
          <div class="curriculum-cue-action"></div>
        </section>

        <section class="curriculum-priorities" aria-labelledby="curriculum-priorities-heading">
          <div class="section-heading">
            <div><p class="eyebrow">Practice signals</p><h2 id="curriculum-priorities-heading">Your next steps</h2></div>
            <p>Based only on practice saved on this device.</p>
          </div>
          <div class="curriculum-priority-grid">
            <section aria-labelledby="curriculum-due-heading">
              <h3 id="curriculum-due-heading">Due for review</h3>
              <div class="curriculum-priority-list" data-priority-list="due"></div>
            </section>
            <section aria-labelledby="curriculum-weak-heading">
              <h3 id="curriculum-weak-heading">Needs work</h3>
              <div class="curriculum-priority-list" data-priority-list="needs-work"></div>
            </section>
          </div>
        </section>

        <section class="curriculum-browser" aria-labelledby="curriculum-browser-heading">
          <div class="section-heading curriculum-browser-heading">
            <div><p class="eyebrow">Curriculum</p><h2 id="curriculum-browser-heading">Choose what to study</h2></div>
            <label class="curriculum-search"><span>Search</span><input type="search" autocomplete="off"></label>
          </div>
          <div class="grade-rail" role="group"></div>
          <div class="curriculum-strands" role="group" aria-label="Filter by strand"></div>
          <p class="curriculum-strands-note"></p>
          <div class="curriculum-results" aria-live="polite"></div>
        </section>

        <div class="curriculum-activity-key" aria-label="Activity types">
          <span><b>Lesson</b> explanation</span>
          <span><b>Practice</b> immediate feedback</span>
          <span><b>Lab</b> hands-on experiment</span>
          <span><b>Exams</b> mock papers and aural tests under exam conditions, in the Exams tab</span>
        </div>
      </div>`);
  root.appendChild(dashboard);

  const recommendation = recommendedEntry(entries, options.currentGrade);
  const recommendationHeading = dashboard.querySelector("#curriculum-recommendation-heading");
  const recommendationReasonEl = dashboard.querySelector(".curriculum-cue-reason");
  const recommendationMeta = dashboard.querySelector(".curriculum-cue-meta");
  const recommendationAction = dashboard.querySelector(".curriculum-cue-action");
  if (recommendation) {
    recommendationHeading.textContent = shortTitle(recommendation.topic);
    recommendationReasonEl.textContent = recommendationReason(recommendation);
    recommendationMeta.textContent = `${components.gradeLabel(recommendation.grade)} · ${statusDetail(recommendation.progress)}`;
    const practise = prefersPractice(recommendation, kind);
    recommendationAction.appendChild(C.button(
      practise ? "Start practice" : "Open lesson",
      () => (practise ? options.onPractice : options.onLesson)(recommendation.topic, recommendation.grade),
    ));
  } else {
    recommendationHeading.textContent = "Choose a curriculum topic";
    recommendationReasonEl.textContent = "Select a grade below to begin.";
  }

  // A topic is listed under each signal it shows: one with a weak skill that
  // is also due appears in both lists.
  function renderPriority(status, emptyText) {
    const list = dashboard.querySelector(`[data-priority-list="${status}"]`);
    const count = status === "due" ? "due" : "weak";
    const matches = entries.filter((entry) => entry.progress[count] > 0)
      .sort((a, b) => {
        const gradeOrder = Math.abs(a.grade - options.currentGrade) - Math.abs(b.grade - options.currentGrade);
        return gradeOrder || b.progress[count] - a.progress[count] || a.order - b.order;
      }).slice(0, 3);
    if (!matches.length) {
      list.appendChild(C.el(`<p class="curriculum-priority-empty">${emptyText}</p>`));
      return;
    }
    matches.forEach((entry) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "curriculum-priority-item";
      const detail = count === "weak" && entry.progress.status !== "needs-work"
        ? (entry.progress.weak === 1 ? "1 skill needs work" : `${entry.progress.weak} skills need work`)
        : statusDetail(entry.progress);
      button.innerHTML = `<span><b>${shortTitle(entry.topic)}</b><small>${detail}</small></span><span>${components.gradeLabel(entry.grade)} <span aria-hidden="true">→</span></span>`;
      button.addEventListener("click", () => {
        const open = availableForRecommendation(entry.topic) ? options.onPractice : options.onLesson;
        open(entry.topic, entry.grade);
      });
      list.appendChild(button);
    });
  }
  renderPriority("due", "Nothing is due. New review items appear after practice.");
  renderPriority("needs-work", "No weak skills in this section yet. This fills in as you practise.");

  const gradeRail = dashboard.querySelector(".grade-rail");
  gradeRail.setAttribute("aria-label", kind === "aural" ? "Choose listening curriculum by grade" : "Choose lessons by grade");
  (options.grades || []).forEach((gradeGroup) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "grade-rail-button";
    button.dataset.curriculumGrade = String(gradeGroup.grade);
    button.setAttribute("aria-label", `Show ${components.gradeLabel(gradeGroup.grade)} curriculum`);
    button.innerHTML = `<span>${gradeGroup.grade === 0 ? "I" : gradeGroup.grade}</span>${gradeGroup.grade === options.currentGrade ? "<small>Your grade</small>" : ""}`;
    button.addEventListener("click", () => {
      selectedGrade = gradeGroup.grade;
      query = "";
      dashboard.querySelector(".curriculum-search input").value = "";
      renderResults(true);
    });
    gradeRail.appendChild(button);
  });

  const strandControls = dashboard.querySelector(".curriculum-strands");
  [{ id: "all", label: "All strands" }].concat(strands).forEach((strand) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "curriculum-strand-button";
    button.dataset.strand = strand.id;
    button.innerHTML = `<span>${strand.label}</span><span class="curriculum-strand-ring"></span>`;
    button.addEventListener("click", () => {
      selectedStrand = strand.id;
      renderResults(false);
    });
    strandControls.appendChild(button);
  });

  const search = dashboard.querySelector(".curriculum-search input");
  search.placeholder = kind === "aural" ? "Find a listening skill" : "Find a lesson";
  search.addEventListener("input", () => {
    query = search.value.trim().toLowerCase();
    renderResults(false);
  });

  function cardFor(entry) {
    const topic = entry.topic;
    const coming = !availableForRecommendation(topic);
    const formats = topicFormats(topic, Boolean(options.onLesson));
    const icon = icons.iconHtml(topic.id);
    const progress = coming
      ? `<span class="pill outline curriculum-progress">Coming next</span>`
      : `<span class="pill curriculum-progress status-${entry.progress.status}">${entry.progress.label}</span>`;
    const card = C.el(
      `<article class="card topic curriculum-topic-card" data-curriculum-topic="${topic.id}">`
      + `<div class="topic-head">${icon}<h3>${shortTitle(topic)}</h3>${progress}</div>`
      + `<div class="curriculum-card-meta"><span>${components.gradeLabel(entry.grade)}</span><span>${formats.join(" · ")}</span></div>`
      + `<div class="why">${topic.why || ""}</div>`
      + `<div class="curriculum-objective-progress">${coming ? "Guided practice is planned." : statusDetail(entry.progress)}</div>`
      + `<div class="curriculum-card-actions" role="group" aria-label="Study ${shortTitle(topic)}"></div>`
      + `</article>`,
    );
    const actions = card.querySelector(".curriculum-card-actions");
    const primaryIsPractice = prefersPractice(entry, kind);

    function addAction(label, handler, primary) {
      const button = C.button(label, () => handler(topic, entry.grade, button), {
        className: `curriculum-card-action${primary ? " primary" : ""}`,
        ariaLabel: `${label}: ${shortTitle(topic)}`,
      });
      actions.appendChild(button);
    }

    if (options.onLesson) addAction(coming ? "Preview lesson" : "Lesson", options.onLesson, !primaryIsPractice);
    if (!coming) addAction("Practice", options.onPractice, primaryIsPractice);
    if (topic.lab && options.onLab) addAction("Lab", options.onLab, false);
    return card;
  }

  function renderStrandRings(shown) {
    const { all, strands: rows } = strandProgress(kind, srsMap, shown.map((entry) => entry.topic), now);
    const counts = Object.fromEntries([["all", all], ...rows.map((row) => [row.id, row.counts])]);
    strandControls.querySelectorAll(".curriculum-strand-button").forEach((button) => {
      const own = counts[button.dataset.strand];
      button.querySelector(".curriculum-strand-ring").innerHTML = own && own.total ? visuals.secureRing(own) : "";
    });
    dashboard.querySelector(".curriculum-strands-note").textContent =
      `Rings show how many skills are secure ${query ? "in these results" : `at ${components.gradeLabel(selectedGrade)}`}.`;
  }

  function renderResults(moveFocus) {
    gradeRail.querySelectorAll(".grade-rail-button").forEach((button) => {
      const on = Number(button.dataset.curriculumGrade) === selectedGrade;
      button.classList.toggle("on", on);
      button.setAttribute("aria-pressed", on ? "true" : "false");
    });
    strandControls.querySelectorAll(".curriculum-strand-button").forEach((button) => {
      const on = button.dataset.strand === selectedStrand;
      button.classList.toggle("on", on);
      button.setAttribute("aria-pressed", on ? "true" : "false");
    });

    let matches = query ? entries : entries.filter((entry) => entry.grade === selectedGrade);
    if (query) {
      matches = matches.filter((entry) => `${entry.topic.title} ${entry.topic.why || ""} ${entry.topic.history || ""}`.toLowerCase().includes(query));
    }
    renderStrandRings(matches);
    if (selectedStrand !== "all") matches = matches.filter((entry) => entry.strands.includes(selectedStrand));

    const results = dashboard.querySelector(".curriculum-results");
    C.clear(results);
    const heading = C.el(`<div class="learn-grade-heading"><div><p class="eyebrow"></p><h2 tabindex="-1"></h2></div><p></p></div>`);
    heading.querySelector(".eyebrow").textContent = query ? "Across every grade" : "Selected curriculum";
    heading.querySelector("h2").textContent = query ? "Search results" : components.gradeLabel(selectedGrade);
    heading.lastElementChild.textContent = `${matches.length} ${matches.length === 1 ? "topic" : "topics"}`;
    results.appendChild(heading);
    if (!matches.length) {
      results.appendChild(C.el(`<div class="card curriculum-empty"><h3>No matching topics</h3><p>Try another strand or a broader search.</p></div>`));
    } else {
      const grid = C.el(`<div class="grid learn-grid curriculum-grid"></div>`);
      matches.forEach((entry) => grid.appendChild(cardFor(entry)));
      results.appendChild(grid);
    }
    if (moveFocus) {
      C.focus(heading.querySelector("h2"));
      C.announce(`${components.gradeLabel(selectedGrade)} curriculum shown.`);
    } else if (query || selectedStrand !== "all") {
      C.announce(`${matches.length} curriculum ${matches.length === 1 ? "topic" : "topics"} shown.`);
    }
  }

  renderResults(false);
  return dashboard;
}

const api = {
  THEORY_STRANDS,
  AURAL_STRANDS,
  theoryTopicStrands,
  auralTopicStrands,
  strandProgress,
  topicFormats,
  recommendedEntry,
  render,
};

export default api;
