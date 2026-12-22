/* ui/app/header.js - header controls: tabs, library menu, grade select, settings menu and brand.
 *
 * Wires the header bar's DOM controls and returns `syncHeader`, which reflects
 * the store's grade, automatic grading, sound, session length and streak back
 * into them, plus `setLibraryOpen` for the router's navigation hook.
 *
 * Default export: a factory, `{ create(deps) }`.
 */
import audio from "../../audio.js";
import quizResume from "../../core/quiz-resume.js";
import content from "../../content/index.js";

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
  const gradeControl = gradeSelect && gradeSelect.closest(".grade-select");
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
      // snapshot, which a session for the new grade overwrites on its first
      // question. Confirm first so the learner isn't surprised into losing it.
      const inQuiz = router.getCurrent() === "quiz";
      if (inQuiz) {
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
      if (inQuiz) router.navigate("quiz", { curriculum: (router.getArg() || {}).curriculum });
      else router.refresh();
    });
  }

  // Settings menu (sound + theme live here to keep the bar light).
  const settingsToggle = doc.getElementById("settings-toggle");
  const settingsMenu = doc.getElementById("settings-menu");
  function setSettingsOpen(open, focusEl) {
    if (!settingsToggle || !settingsMenu) return;
    settingsMenu.hidden = !open;
    settingsToggle.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) {
      const first = focusEl || settingsMenu.querySelector("input, button, select, [tabindex]");
      if (first) first.focus();
    }
  }
  if (settingsToggle && settingsMenu) {
    settingsToggle.addEventListener("click", (e) => {
      e.stopPropagation();
      setSettingsOpen(settingsMenu.hidden);
    });
    closeOnOutsidePress(doc, settingsMenu, settingsToggle, () => setSettingsOpen(false));
    doc.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !settingsMenu.hidden) {
        setSettingsOpen(false);
        settingsToggle.focus();
      }
    });
  }

  const dataMenuLink = doc.getElementById("data-menu-link");
  if (dataMenuLink) {
    dataMenuLink.addEventListener("click", () => {
      setSettingsOpen(false);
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
  const gradeAuto = doc.getElementById("grade-auto");
  if (gradeAuto) {
    gradeAuto.addEventListener("click", (e) => {
      e.stopPropagation();
      setSettingsOpen(true, autoGradeToggle);
    });
  }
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
  const gradeStaff = doc.getElementById("grade-staff");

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

  function syncHeader() {
    const grade = store.settings().grade;
    if (gradeSelect) gradeSelect.value = String(grade);
    if (gradeStaff) {
      gradeStaff.style.setProperty("--grade-index", String(grade - 1));
      gradeStaff.dataset.grade = String(grade);
    }
    if (soundToggle) soundToggle.checked = store.settings().sound;
    const { autoGrade: auto, gradeChosen } = store.settings();
    if (autoGradeToggle) autoGradeToggle.checked = auto;
    if (gradeControl) gradeControl.hidden = !gradeChosen;
    if (gradeAuto) gradeAuto.hidden = !auto || !gradeChosen;
    if (sessionLengthSelect) sessionLengthSelect.value = String(store.settings().sessionLength || 10);
    if (streakChip) streakChip.textContent = "🔥 " + store.get().streak;
  }

  return { syncHeader, setLibraryOpen };
}

const api = { create };

export default api;
