/* ui/app/header.js - header controls: tabs, library menu, grade select, settings menu, brand and level chip.
 *
 * Wires the header bar's DOM controls and returns `syncHeader`, which reflects
 * the store's grade, sound, session length, streak and estimated level back
 * into them, plus the library menu helpers the router's navigation hook uses.
 *
 * Default export: a factory, `{ create(deps) }`.
 */
import audio from "../../audio.js";
import analytics from "../../core/analytics.js";
import quizResume from "../../core/quiz-resume.js";
import content from "../../content/index.js";
import session from "../../core/session.js";

// WebKit on iOS and iPadOS can skip the click for a tap on plain content, so
// an open menu closes on a pointerdown anywhere outside it and its toggle.
function closeOnOutsidePress(doc, menu, toggle, close) {
  doc.addEventListener("pointerdown", (e) => {
    if (!menu.hidden && !menu.contains(e.target) && !toggle.contains(e.target)) close();
  });
}

function create({ doc, store, router, navButtons, getResumeStore }) {
  const libraryToggle = doc.getElementById("library-toggle");
  const libraryMenu = doc.getElementById("library-menu");

  function setLibraryOpen(open) {
    if (!libraryToggle || !libraryMenu) return;
    libraryMenu.hidden = !open;
    libraryToggle.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) {
      const first = libraryMenu.querySelector("button");
      if (first) first.focus();
    }
  }

  function setLibraryCurrent(name) {
    if (!libraryToggle) return;
    const current = name === "reference" || name === "explore" || name === "play";
    libraryToggle.classList.toggle("active", current);
    if (current) libraryToggle.setAttribute("aria-current", "page");
    else libraryToggle.removeAttribute("aria-current");
  }

  navButtons.forEach((b) => b.addEventListener("click", () => {
    router.navigate(b.dataset.tab);
    if (libraryMenu && libraryMenu.contains(b)) setLibraryOpen(false);
  }));

  if (libraryToggle && libraryMenu) {
    libraryToggle.addEventListener("click", (e) => {
      e.stopPropagation();
      setLibraryOpen(libraryMenu.hidden);
    });
    closeOnOutsidePress(doc, libraryMenu, libraryToggle, () => setLibraryOpen(false));
    doc.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !libraryMenu.hidden) {
        setLibraryOpen(false);
        libraryToggle.focus();
      }
    });
  }

  // Grade selector.
  const gradeSelect = doc.getElementById("grade-select");
  if (gradeSelect && !gradeSelect.options.length) {
    content.grades.forEach((g) => {
      const o = doc.createElement("option");
      o.value = String(g.grade);
      o.textContent = String(g.grade);
      gradeSelect.appendChild(o);
    });
  }
  if (gradeSelect) {
    gradeSelect.value = String(store.settings().grade);
    gradeSelect.addEventListener("change", () => {
      const newGrade = parseInt(gradeSelect.value, 10);
      // A quiz in progress (including a resumed one) has its own resume
      // snapshot; router.refresh() would silently rebuild it for the new
      // grade and overwrite that snapshot on the first question. Confirm
      // first so the learner isn't surprised into losing the session.
      if (router.getCurrent() === "quiz") {
        const ok = typeof confirm === "function"
          ? confirm("Changing grade now will end your current quiz session. Continue?")
          : true;
        if (!ok) {
          gradeSelect.value = String(store.settings().grade);
          return;
        }
        quizResume.clear(getResumeStore());
      }
      store.setSetting("grade", newGrade);
      store.setSetting("gradeChosen", true); // changing grade is a deliberate choice
      router.refresh();
    });
  }

  // Settings menu (sound + theme live here to keep the bar light).
  const settingsToggle = doc.getElementById("settings-toggle");
  const settingsMenu = doc.getElementById("settings-menu");
  if (settingsToggle && settingsMenu) {
    const setOpen = (open) => {
      settingsMenu.hidden = !open;
      settingsToggle.setAttribute("aria-expanded", open ? "true" : "false");
      if (open) {
        const first = settingsMenu.querySelector("input, button, select, [tabindex]");
        if (first) first.focus();
      }
    };
    settingsToggle.addEventListener("click", (e) => {
      e.stopPropagation();
      setOpen(settingsMenu.hidden);
    });
    closeOnOutsidePress(doc, settingsMenu, settingsToggle, () => setOpen(false));
    doc.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !settingsMenu.hidden) {
        setOpen(false);
        settingsToggle.focus();
      }
    });
  }

  // Progress view: also reachable from the settings menu (the level chip that
  // links to it in the header is hidden on narrow/mobile layouts).
  const progressMenuLink = doc.getElementById("progress-menu-link");
  if (progressMenuLink) {
    progressMenuLink.addEventListener("click", () => {
      if (settingsMenu) settingsMenu.hidden = true;
      if (settingsToggle) settingsToggle.setAttribute("aria-expanded", "false");
      router.navigate("progress");
    });
  }

  const dataMenuLink = doc.getElementById("data-menu-link");
  if (dataMenuLink) {
    dataMenuLink.addEventListener("click", () => {
      if (settingsMenu) settingsMenu.hidden = true;
      if (settingsToggle) settingsToggle.setAttribute("aria-expanded", "false");
      router.navigate("data");
    });
  }

  // Sound toggle.
  const soundToggle = doc.getElementById("sound-toggle");
  if (soundToggle) {
    soundToggle.checked = store.settings().sound;
    soundToggle.addEventListener("change", () => {
      store.setSetting("sound", soundToggle.checked);
      audio.setEnabled(soundToggle.checked);
    });
  }

  const autoGradeToggle = doc.getElementById("auto-grade-toggle");
  if (autoGradeToggle) {
    autoGradeToggle.checked = store.settings().autoGrade;
    autoGradeToggle.addEventListener("change", () => {
      store.setSetting("autoGrade", autoGradeToggle.checked);
    });
  }

  // Session length selector.
  const sessionLengthSelect = doc.getElementById("session-length-select");
  if (sessionLengthSelect) {
    sessionLengthSelect.value = String(store.settings().sessionLength || 10);
    sessionLengthSelect.addEventListener("change", () => {
      store.setSetting("sessionLength", parseInt(sessionLengthSelect.value, 10));
    });
  }

  const streakChip = doc.getElementById("streak");
  const levelChip = doc.getElementById("level");
  const gradeStaff = doc.getElementById("grade-staff");
  const allTopics = session.quizableTopics(content);

  // The brand navigates home.
  const brand = doc.querySelector(".brand");
  if (brand) {
    brand.setAttribute("role", "button");
    brand.setAttribute("tabindex", "0");
    brand.setAttribute("aria-label", "Motif - go to home");
    const goHome = () => router.navigate("home");
    brand.addEventListener("click", goHome);
    brand.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); goHome(); }
    });
  }

  // The level chip opens the progress view.
  if (levelChip) {
    levelChip.setAttribute("role", "button");
    levelChip.setAttribute("tabindex", "0");
    const openProgress = () => router.navigate("progress");
    levelChip.addEventListener("click", openProgress);
    levelChip.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openProgress(); }
    });
  }

  function syncHeader() {
    const grade = store.settings().grade;
    if (gradeSelect) gradeSelect.value = String(grade);
    // Until the learner picks a grade, the default would read as their choice.
    const gradePicker = gradeSelect && gradeSelect.closest(".grade-select");
    if (gradePicker) gradePicker.hidden = !store.settings().gradeChosen;
    if (gradeStaff) {
      gradeStaff.style.setProperty("--grade-index", String(grade - 1));
      gradeStaff.dataset.grade = String(grade);
    }
    if (soundToggle) soundToggle.checked = store.settings().sound;
    if (autoGradeToggle) autoGradeToggle.checked = store.settings().autoGrade;
    if (sessionLengthSelect) sessionLengthSelect.value = String(store.settings().sessionLength || 10);
    if (streakChip) streakChip.textContent = "🔥 " + store.get().streak;
    if (levelChip) {
      const est = analytics.estimatedLevel(store.srsMap(), allTopics);
      levelChip.textContent = est.level ? "Lvl " + est.level : est.label;
      levelChip.title = est.detail;
      levelChip.setAttribute("aria-label", "Estimated level: " + est.label + ". " + est.detail);
    }
  }

  return { syncHeader, setLibraryOpen, setLibraryCurrent };
}

const api = { create };

export default api;
