/* The UI modules under the names tests reach them by (`globalThis.MTT.app`,
 * `globalThis.MTT.ui.views.quiz`, ...). Imported by test/setup.js only where a
 * DOM exists. Importing the app also evaluates the answer modes and explainer
 * pages, which register themselves with their owners.
 */
import icons from "../src/ui/icons.js";
import components from "../src/ui/components.js";
import keyboard from "../src/ui/keyboard.js";
import curriculumDashboard from "../src/ui/curriculum-dashboard.js";
import gradeSuggestion from "../src/ui/grade-suggestion.js";
import labVisuals from "../src/ui/lab-visuals.js";
import lab from "../src/ui/lab.js";
import router from "../src/ui/router.js";
import dataView from "../src/ui/views/data.js";
import homeView from "../src/ui/views/home.js";
import learnView from "../src/ui/views/learn.js";
import answerModes from "../src/ui/quiz/answer-modes.js";
import pianoCapture from "../src/ui/quiz/piano-capture.js";
import takes from "../src/ui/quiz/takes.js";
import performedMode from "../src/ui/quiz/performed.js";
import quizView from "../src/ui/views/quiz.js";
import placementView from "../src/ui/views/placement.js";
import mockView from "../src/ui/views/mock.js";
import auralTestView from "../src/ui/views/aural-test.js";
import explainers from "../src/ui/explainers/registry.js";
import explainerView from "../src/ui/views/explainer.js";
import playgroundView from "../src/ui/views/playground.js";
import progressView from "../src/ui/views/progress.js";
import referenceView from "../src/ui/views/reference.js";
import auralView from "../src/ui/views/aural.js";
import header from "../src/ui/app/header.js";
import midi from "../src/ui/app/midi.js";
import theme from "../src/ui/app/theme.js";
import sync from "../src/ui/app/sync.js";
import saveWarning from "../src/ui/app/save-warning.js";
import environment from "../src/ui/app/environment.js";
import app from "../src/ui/app.js";

export default {
  app,
  ui: {
    icons, components, keyboard, curriculumDashboard, gradeSuggestion, labVisuals, lab, router,
    answerModes, pianoCapture, takes, performedMode, explainers,
    views: {
      data: dataView, home: homeView, learn: learnView, quiz: quizView, placement: placementView, mock: mockView, auralTest: auralTestView,
      explainer: explainerView, playground: playgroundView, progress: progressView,
      reference: referenceView, aural: auralView,
    },
    controllers: { header, midi, theme, sync, saveWarning, environment },
  },
};
