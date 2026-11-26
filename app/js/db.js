/* RE:MEMORY storage — IndexedDB.
   Stores: cards, docs (source documents), events (append-only review log),
   drafts (smart-import / session drafts), kv (settings).
   The event log is the foundation for future FSRS weight fitting:
   events are never updated or deleted by the app.
*/
(function (global) {
  "use strict";

  const DB_NAME = "rememory-v2";
  const DB_VERSION = 1;
  let dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        db.createObjectStore("cards", { keyPath: "id" });
        db.createObjectStore("docs", { keyPath: "id" });
        const events = db.createObjectStore("events", { keyPath: "id" });
        events.createIndex("ts", "ts");
        events.createIndex("cardId", "cardId");
        db.createObjectStore("drafts", { keyPath: "id" });
        db.createObjectStore("kv", { keyPath: "key" });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  function tx(store, mode, fn) {
    return open().then(
      (db) =>
        new Promise((resolve, reject) => {
          const t = db.transaction(store, mode);
          const s = t.objectStore(store);
          let result;
          Promise.resolve(fn(s))
            .then((r) => { result = r; })
            .catch(reject);
          t.oncomplete = () => resolve(result);
          t.onerror = () => reject(t.error);
        })
    );
  }

  function reqToPromise(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  const api = {
    getAll(store) {
      return tx(store, "readonly", (s) => reqToPromise(s.getAll()));
    },
    get(store, key) {
      return tx(store, "readonly", (s) => reqToPromise(s.get(key)));
    },
    put(store, value) {
      return tx(store, "readwrite", (s) => reqToPromise(s.put(value)));
    },
    putMany(store, values) {
      return tx(store, "readwrite", (s) => {
        for (const v of values) s.put(v);
        return values.length;
      });
    },
    del(store, key) {
      return tx(store, "readwrite", (s) => reqToPromise(s.delete(key)));
    },
    clear(store) {
      return tx(store, "readwrite", (s) => reqToPromise(s.clear()));
    },
    async getSetting(key, fallback) {
      const row = await api.get("kv", key);
      return row ? row.value : fallback;
    },
    setSetting(key, value) {
      return api.put("kv", { key, value });
    },
    /* Events are queried by time window for the recommendation layer. */
    async recentEvents(sinceTs, limit) {
      const all = await api.getAll("events");
      return all
        .filter((e) => e.ts >= sinceTs)
        .sort((a, b) => b.ts - a.ts)
        .slice(0, limit || 500);
    },
  };

  global.RMDB = api;
})(typeof window !== "undefined" ? window : globalThis);
