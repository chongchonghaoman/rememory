// UI operations spanning more than one v2 object store must commit together.
// The existing database and its schema remain authoritative for product data.
const TABLES = ["cards", "docs", "events", "drafts", "kv"];
const keyOf = (name, row) => name === "kv" ? row.key : row.id;

function request(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function createStore(run) {
  function allowEdit(name) {
    if (!TABLES.includes(name) || name === "events") throw new Error("此记录仅可追加");
  }

  return {
    get: (name, key) => run([name], false, tx => tx.get(name, key)),
    getAll: name => run([name], false, tx => tx.all(name)),
    put(name, row) {
      allowEdit(name);
      return run([name], true, tx => tx.put(name, row));
    },
    del(name, key) {
      allowEdit(name);
      return run([name], true, tx => tx.del(name, key));
    },
    snapshot() {
      return run(TABLES, false, async tx => Object.fromEntries(
        await Promise.all(TABLES.map(async name => [name, await tx.all(name)]))
      ));
    },
    clearAll() {
      return run(TABLES, true, tx => Promise.all(TABLES.map(name => tx.clear(name))));
    },
    commitBatch(cards, doc, draftId) {
      return run(["docs", "cards", "drafts"], true, async tx => {
        if (!cards.length) throw new Error("没有要入库的卡");
        if (doc) await tx.add("docs", doc);
        for (const card of cards) await tx.add("cards", card);
        if (draftId) await tx.del("drafts", draftId);
      });
    },
    undoBatch(cardIds, docId, draft) {
      return run(["docs", "cards", "drafts"], true, async tx => {
        for (const id of cardIds) {
          const card = await tx.get("cards", id);
          if (card && card.sourceDocId === docId) await tx.del("cards", id);
        }
        if (docId && !(await tx.all("cards")).some(c => c.sourceDocId === docId)) {
          await tx.del("docs", docId);
        }
        if (draft) await tx.put("drafts", draft);
      });
    },
    recordGrade(input, engine) {
      const { eventId, cardId, sessionId, mode, rating, ts, latencyMs } = input;
      if (!eventId || !cardId || ![1, 2, 3, 4].includes(rating) ||
          !["practice", "review"].includes(mode) || !Number.isFinite(ts)) {
        throw new Error("评分信息不完整");
      }
      return run(["events", "cards"], true, async tx => {
        const existing = await tx.get("events", eventId);
        if (existing) {
          if (existing.cardId !== cardId || existing.sessionId !== sessionId ||
              existing.mode !== mode || existing.rating !== rating) throw new Error("评分编号已使用");
          return existing;
        }
        const card = await tx.get("cards", cardId);
        if (!card || card.status === "archived") throw new Error("这张卡已移出训练");
        const before = card.fsrs ?? null;
        const after = mode === "review" ? engine.grade(before || engine.emptyState(ts), rating, ts) : null;
        const event = { id: eventId, cardId, sessionId, mode, rating, ts, latencyMs, before, after };
        await tx.add("events", event);
        if (after) await tx.put("cards", { ...card, fsrs: after, updatedAt: ts });
        return event;
      });
    },
  };
}

export async function openUIStore(mock = false) {
  // Let db.js create/upgrade the production stores before obtaining our transaction handle.
  if (!mock) await globalThis.RMDB.getSetting("settings", null);
  const opening = indexedDB.open(mock ? "rememory-v3-local-mock" : "rememory-v2", 1);
  if (mock) opening.onupgradeneeded = () => {
    for (const name of TABLES) {
      const store = opening.result.createObjectStore(name, { keyPath: name === "kv" ? "key" : "id" });
      if (name === "events") {
        store.createIndex("ts", "ts");
        store.createIndex("cardId", "cardId");
      }
    }
  };
  const db = await request(opening);
  db.onversionchange = () => db.close();
  return createStore((names, write, operation) => new Promise((resolve, reject) => {
    const txn = db.transaction(names, write ? "readwrite" : "readonly");
    let result, failure;
    txn.oncomplete = () => resolve(result);
    txn.onabort = () => reject(failure || txn.error || new Error("存储事务已中断"));
    const table = name => txn.objectStore(name);
    const api = {
      get: (name, key) => request(table(name).get(key)),
      all: name => request(table(name).getAll()),
      put: (name, row) => request(table(name).put(row)),
      add: (name, row) => request(table(name).add(row)),
      del: (name, key) => request(table(name).delete(key)),
      clear: name => request(table(name).clear()),
    };
    Promise.resolve().then(() => operation(api)).then(value => { result = value; }, error => {
      failure = error;
      try { txn.abort(); } catch { reject(error); }
    });
  }));
}

// Direct previews and offline tests use detached records, including on readback.
export function createMemoryStore(initial = {}) {
  const tables = Object.fromEntries(TABLES.map(name => [name,
    new Map((initial[name] || []).map(row => [keyOf(name, row), structuredClone(row)]))
  ]));
  let pending = Promise.resolve();
  return createStore((names, write, operation) => {
    const task = pending.then(async () => {
      const working = Object.fromEntries(names.map(name => [name, write ? new Map(tables[name]) : tables[name]]));
      const put = (name, row) => {
        const key = keyOf(name, row);
        if (key == null) throw new Error("缺少记录编号");
        working[name].set(key, structuredClone(row));
        return key;
      };
      const result = await operation({
        get: (name, key) => structuredClone(working[name].get(key)),
        all: name => structuredClone([...working[name].values()]),
        put,
        add(name, row) {
          if (working[name].has(keyOf(name, row))) throw new Error("记录编号已使用");
          return put(name, row);
        },
        del: (name, key) => working[name].delete(key),
        clear: name => working[name].clear(),
      });
      if (write) Object.assign(tables, working);
      return result;
    });
    pending = task.catch(() => {});
    return task;
  });
}
