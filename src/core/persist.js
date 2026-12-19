/* core/persist.js - durable, backup-free persistence.
 *
 * localStorage (in core/storage.js) gives an instant synchronous load, but it can
 * be evicted by the browser and never leaves the device. This layer makes saved
 * progress sturdier and portable WITHOUT a backend:
 *
 *   1. navigator.storage.persist() - asks the browser not to evict our data.
 *   2. An IndexedDB mirror - larger, sturdier site storage than localStorage.
 *   3. An optional LINKED FILE (File System Access API): the learner picks a file
 *      once and every change auto-saves to it. Point it at a synced folder
 *      (Drive/Dropbox) and progress follows them across devices - no manual
 *      backups. The file handle is itself persisted in IndexedDB so the link
 *      survives reloads.
 *
 * On load, the best copy across localStorage / IndexedDB / the linked file wins
 * (see storage.outranks: a blank copy never beats one with history, otherwise
 * the newest `savedAt` wins), so a wiped localStorage recovers from IndexedDB
 * or the file. Everything degrades gracefully where an API is missing (e.g. Node,
 * Safari for the file API), falling back to the existing local store + manual
 * backup/restore.
 *
 * Backends are injectable so the reconciliation logic is unit-testable without a
 * real browser.
 *
 * Default export: the module's API object.
 */
import storage from "./storage.js";

// Results of writing the linked file.
const FILE_WRITE = { OK: "ok", UNLINKED: "unlinked", NEEDS_PERMISSION: "needsPermission", ERROR: "error" };

// Pure: choose the copy that outranks the rest (see storage.outranks).
function pickBest(states) {
  let best = null;
  for (const s of states) {
    if (s && storage.outranks(s, best)) best = s;
  }
  return best;
}

// --- Default real backends (browser) ------------------------------------

function makeIdbBackend() {
  const DB = "mtt";
  const STORE = "kv";
  const idb = () => globalThis.indexedDB;
  let connection = null;
  const forget = () => { connection = null; };
  function open() {
    if (connection) return connection;
    connection = new Promise((resolve, reject) => {
      if (!idb()) return reject(new Error("no indexedDB"));
      const req = idb().open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => {
        const db = req.result;
        // Another tab upgrading the database waits until this connection closes.
        db.onversionchange = () => { db.close(); forget(); };
        db.onclose = forget;
        resolve(db);
      };
      req.onerror = () => reject(req.error);
    });
    connection.catch(forget);
    return connection;
  }
  function tx(mode, fn, retried) {
    return open().then((db) => new Promise((resolve, reject) => {
      let t;
      try {
        t = db.transaction(STORE, mode);
      } catch (error) {
        // WebKit can drop a backgrounded page's connection without firing close.
        forget();
        if (retried) return reject(error);
        return resolve(tx(mode, fn, true));
      }
      const store = t.objectStore(STORE);
      const r = fn(store);
      t.oncomplete = () => resolve(r && r.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    }));
  }
  return {
    available: () => !!idb(),
    get: (key) => tx("readonly", (s) => s.get(key)).catch(() => null),
    set: (key, val) => tx("readwrite", (s) => s.put(val, key)).then(() => true).catch(() => false),
    del: (key) => tx("readwrite", (s) => s.delete(key)).then(() => true).catch(() => false),
  };
}

function makeFileBackend(idbBackend) {
  const supported = () => typeof globalThis.showSaveFilePicker === "function";
  const openSupported = () => typeof globalThis.showOpenFilePicker === "function";
  const HANDLE_KEY = "fileHandle";

  async function perm(handle, request) {
    if (!handle || !handle.queryPermission) return "granted";
    const opts = { mode: "readwrite" };
    let state = await handle.queryPermission(opts);
    if (state !== "granted" && request && handle.requestPermission) {
      state = await handle.requestPermission(opts);
    }
    return state;
  }
  async function readHandle(handle) {
    const file = await handle.getFile();
    const text = await file.text();
    return text ? JSON.parse(text) : null;
  }
  async function writeHandle(handle, text) {
    const w = await handle.createWritable();
    await w.write(text);
    await w.close();
  }

  const TYPES = [{ description: "Progress", accept: { "application/json": [".json"] } }];

  return {
    supported,
    openSupported,
    async getHandle() {
      return idbBackend.available() ? idbBackend.get(HANDLE_KEY) : null;
    },
    // Pick a file (an existing one with `existing`, else a new one) and
    // remember it. Nothing is written here: the caller decides what to do
    // with any progress the file already holds.
    async link(existing) {
      let handle;
      if (existing) {
        [handle] = await globalThis.showOpenFilePicker({ types: TYPES });
        if ((await perm(handle, true)) !== "granted") throw new Error("Permission to save to that file was refused.");
      } else {
        handle = await globalThis.showSaveFilePicker({ suggestedName: "music-theory-progress.json", types: TYPES });
      }
      let content = null;
      try { content = await readHandle(handle); } catch { /* empty or not JSON */ }
      await idbBackend.set(HANDLE_KEY, handle);
      return { name: handle.name, content };
    },
    async unlink() {
      await idbBackend.del(HANDLE_KEY);
    },
    // Read the linked file if we already have permission (no prompt).
    async read(requestPermission) {
      const handle = await this.getHandle();
      if (!handle) return { state: null, linked: false };
      const state = await perm(handle, requestPermission);
      if (state !== "granted") return { state: null, linked: true, name: handle.name, needsPermission: true };
      try {
        return { state: await readHandle(handle), linked: true, name: handle.name };
      } catch {
        return { state: null, linked: true, name: handle.name };
      }
    },
    async write(text) {
      const handle = await this.getHandle();
      if (!handle) return FILE_WRITE.UNLINKED;
      const state = await perm(handle, false);
      if (state !== "granted") return FILE_WRITE.NEEDS_PERMISSION;
      try { await writeHandle(handle, text); return FILE_WRITE.OK; } catch { return FILE_WRITE.ERROR; }
    },
  };
}

/**
 * Create a persistence manager.
 * @param {{ serialize?: Function, idb?, file?, persistFn? }} opts
 */
function create(opts) {
  opts = opts || {};
  const serialize = opts.serialize || ((s) => JSON.stringify(s));
  const idb = opts.idb || makeIdbBackend();
  const file = opts.file || makeFileBackend(idb);
  const requestPersistent = opts.persistFn || (async () => {
    try {
      if (globalThis.navigator && globalThis.navigator.storage && globalThis.navigator.storage.persist) {
        return await globalThis.navigator.storage.persist();
      }
    } catch { /* ignore */ }
    return false;
  });

  // Ask the browser to keep our data; report current capabilities.
  async function init() {
    const persisted = await requestPersistent();
    let fileLinked = false, fileName = null, needsPermission = false;
    try {
      if (file.supported()) {
        const r = await file.read(false);
        fileLinked = !!r.linked;
        fileName = r.name || null;
        needsPermission = !!r.needsPermission;
      }
    } catch { /* ignore */ }
    return {
      persisted, idb: idb.available(), fileSupported: file.supported(),
      fileOpenSupported: !!(file.openSupported && file.openSupported()),
      fileLinked, fileName, needsPermission,
    };
  }

  // Read the best stored copy across IndexedDB + linked file. Returns the
  // candidate state if it outranks `localState`, else null.
  async function readBest(localState) {
    const candidates = [localState];
    try { if (idb.available()) candidates.push(await idb.get("state")); } catch { /* ignore */ }
    try { if (file.supported()) { const r = await file.read(false); if (r && r.state) candidates.push(r.state); } } catch { /* ignore */ }
    const best = pickBest(candidates.filter((c) => c === localState || !storage.validateImport(c)));
    if (best && best !== localState) return best;
    return null;
  }

  // Write-through to the sturdy sinks (called on every save). Never throws;
  // resolves to the linked file's FILE_WRITE result.
  async function mirror(state) {
    const text = serialize(state);
    try { if (idb.available()) await idb.set("state", state); } catch { /* ignore */ }
    let fileResult = FILE_WRITE.UNLINKED;
    try { if (file.supported()) fileResult = await file.write(text); } catch { fileResult = FILE_WRITE.ERROR; }
    return { file: fileResult };
  }

  // Link a save file. When the chosen file already holds progress with
  // history, it is returned as `existing` and left untouched so the caller
  // can ask which copy to keep; otherwise `state` is written to it at once.
  async function linkFile(state, opts) {
    const r = await file.link(!!(opts && opts.existing));
    const content = r.content;
    if (storage.isFromNewerVersion(content)) {
      await file.unlink();
      throw new Error(storage.NEWER_VERSION_MESSAGE);
    }
    if (content && storage.holdsProgress(content)) {
      return { name: r.name, existing: content };
    }
    await mirror(state);
    return { name: r.name };
  }

  async function unlinkFile() { await file.unlink(); }

  // Re-grant permission to the linked file (must be called from a user gesture).
  async function reconnectFile() {
    return file.read(true);
  }

  function fileStatus() {
    return { supported: file.supported() };
  }

  return { init, readBest, mirror, linkFile, unlinkFile, reconnectFile, fileStatus, pickBest };
}

const api = { create, pickBest, makeIdbBackend, makeFileBackend, FILE_WRITE };

export default api;
