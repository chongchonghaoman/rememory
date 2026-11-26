/* RE:MEMORY engine — FSRS scheduling core.
   Pure logic, no DOM. Runs in the browser (window.FSRS from vendor/ts-fsrs)
   and in Node tests (FSRS injected via RMEngine._setFSRS).

   Semantics enforced here:
   - mode "review" (scheduled) writes FSRS state.
   - mode "practice" (free) NEVER touches FSRS state; it only produces an event.
   - Every grade produces an immutable review event via the caller's sink.
*/
(function (global) {
  "use strict";

  let FSRSlib = global.FSRS || null;

  const Rating = { Again: 1, Hard: 2, Good: 3, Easy: 4 };
  const RATING_LABEL = { 1: "忘记", 2: "费力", 3: "记得", 4: "秒答" };

  function serializeCard(card) {
    return {
      due: card.due ? new Date(card.due).getTime() : null,
      stability: card.stability || 0,
      difficulty: card.difficulty || 0,
      elapsed_days: card.elapsed_days || 0,
      scheduled_days: card.scheduled_days || 0,
      reps: card.reps || 0,
      lapses: card.lapses || 0,
      learning_steps: card.learning_steps || 0,
      state: card.state || 0,
      last_review: card.last_review ? new Date(card.last_review).getTime() : null,
    };
  }

  function reviveCard(state) {
    return {
      due: state.due ? new Date(state.due) : new Date(),
      stability: state.stability || 0,
      difficulty: state.difficulty || 0,
      elapsed_days: state.elapsed_days || 0,
      scheduled_days: state.scheduled_days || 0,
      reps: state.reps || 0,
      lapses: state.lapses || 0,
      learning_steps: state.learning_steps || 0,
      state: state.state || 0,
      last_review: state.last_review ? new Date(state.last_review) : undefined,
    };
  }

  function formatInterval(days) {
    if (days <= 0) return "1分钟";
    if (days < 1) {
      const mins = Math.max(1, Math.round(days * 24 * 60));
      if (mins < 60) return `约${mins}分钟`;
      return `约${Math.round(mins / 60)}小时`;
    }
    if (days < 30) return `约${Math.round(days)}天`;
    if (days < 365) return `约${(days / 30).toFixed(1).replace(/\.0$/, "")}个月`;
    return `约${(days / 365).toFixed(1).replace(/\.0$/, "")}年`;
  }

  function createEngine(options) {
    const opts = options || {};
    if (!FSRSlib) throw new Error("FSRS library not loaded");
    const params = FSRSlib.generatorParameters({
      request_retention: opts.retention || 0.9,
      enable_fuzz: opts.fuzz !== false,
      enable_short_term: true,
    });
    const scheduler = FSRSlib.fsrs(params);

    return {
      retention: params.request_retention,

      emptyState(now) {
        return serializeCard(FSRSlib.createEmptyCard(new Date(now)));
      },

      /* All four grade outcomes for button labels: {1:{state,intervalDays,label}, ...} */
      preview(state, now) {
        const card = reviveCard(state);
        const out = scheduler.repeat(card, new Date(now));
        const result = {};
        for (const r of [1, 2, 3, 4]) {
          const item = out[r];
          const next = serializeCard(item.card);
          const days = Math.max(0, (next.due - now) / 86400000);
          result[r] = { state: next, intervalDays: days, label: formatInterval(days) };
        }
        return result;
      },

      grade(state, rating, now) {
        const card = reviveCard(state);
        const out = scheduler.repeat(card, new Date(now));
        const item = out[rating];
        return serializeCard(item.card);
      },

      /* Predicted probability of recall right now, 0..1. New cards: null. */
      retrievability(state, now) {
        if (!state || !state.last_review || !state.stability) return null;
        const card = reviveCard(state);
        const r = scheduler.get_retrievability(card, new Date(now), false);
        return typeof r === "number" ? Math.min(1, Math.max(0, r)) : null;
      },

      isDue(state, now) {
        return state && state.due !== null && state.due <= now;
      },
    };
  }

  const api = {
    Rating,
    RATING_LABEL,
    serializeCard,
    reviveCard,
    formatInterval,
    createEngine,
    _setFSRS(lib) { FSRSlib = lib; },
  };

  global.RMEngine = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
