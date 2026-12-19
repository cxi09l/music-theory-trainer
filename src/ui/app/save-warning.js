/* ui/app/save-warning.js - banner for problems that mean progress may not be kept.
 *
 * Shows one alert banner when saving fails, the save is from a newer app
 * version, a linked save file needs attention, or Gist sync is rejected, and
 * keeps it current as state and sync status change.
 *
 * Public surface: global `MTT.ui.controllers.saveWarning` (a factory: create(deps)).
 */
(function (global) {
  "use strict";

  function create({ doc, store, gist, router, subscribeSync, notifySync }) {
    const components = global.MTT.ui.components;
    const FILE_WRITE = global.MTT.persist.FILE_WRITE;

    let fileWarning = null;
    function setFileWarning(kind) {
      if (fileWarning === kind) return;
      fileWarning = kind;
      notifySync();
    }
    const saveWarningEl = doc.body ? doc.createElement("div") : null;
    if (saveWarningEl) {
      saveWarningEl.className = "save-warning";
      saveWarningEl.setAttribute("role", "alert");
      saveWarningEl.hidden = true;
      doc.body.appendChild(saveWarningEl);
    }
    function saveWarningText() {
      if (store.readOnly) return global.MTT.storage.NEWER_VERSION_MESSAGE + " Changes made here won't be saved.";
      if (store.storageOK && !store.saveOK) return "Your latest progress couldn't be saved in this browser (storage may be full or blocked). Make a backup before you close the app.";
      if (fileWarning === FILE_WRITE.NEEDS_PERMISSION) return "Your linked save file needs permission again before it can be updated.";
      if (fileWarning === FILE_WRITE.ERROR) return "Your linked save file couldn't be updated.";
      if (gist && gist.isConnected() && gist.getStatus().authError) return "GitHub sync has stopped: the token was rejected. Connect again with a new token.";
      return "";
    }
    function renderSaveWarning() {
      if (!saveWarningEl) return;
      const text = saveWarningText();
      saveWarningEl.hidden = !text;
      if (!text || saveWarningEl.dataset.text === text) return;
      saveWarningEl.dataset.text = text;
      components.clear(saveWarningEl);
      const p = doc.createElement("span");
      p.textContent = text + " ";
      saveWarningEl.appendChild(p);
      if (!store.readOnly) saveWarningEl.appendChild(components.button("Your data", () => router.navigate("data"), { className: "ghost" }));
    }
    store.subscribe(renderSaveWarning);
    subscribeSync(renderSaveWarning);

    return { setFileWarning, getFileWarning: () => fileWarning, renderSaveWarning };
  }

  const api = { create };

  global.MTT = global.MTT || {};
  global.MTT.ui = global.MTT.ui || {};
  global.MTT.ui.controllers = global.MTT.ui.controllers || {};
  global.MTT.ui.controllers.saveWarning = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
