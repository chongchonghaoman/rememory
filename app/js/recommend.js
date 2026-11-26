/* RE:MEMORY recommendation layer — composes each training session.
   FSRS decides WHEN a single card is due. This layer decides WHICH cards
   make up a session, in what order, and can say why for every card.
   Pure logic, no DOM. Depends on RMEngine for retrievability.
*/
(function (global) {
  "use strict";

  const DAY = 86400000;

  function groupKey(card) {
    return card.collection || (card.topics && card.topics[0]) || card.language || "misc";
  }

  /* Classify every active card into at most one pool and score it. */
  function classify(cards, now, engine, recentEvents) {
    const failedRecently = new Map(); // interferenceGroup -> front of failed card
    for (const ev of recentEvents || []) {
      if (ev.mode === "review" && ev.rating === 1 && now - ev.ts < DAY) {
        const c = cards.find((x) => x.id === ev.cardId);
        if (c && c.interferenceGroup) failedRecently.set(c.interferenceGroup, c.front || c.term || "");
      }
    }

    const pools = { due: [], risk: [], confusable: [], target: [], fresh: [] };
    for (const card of cards) {
      if (card.status === "archived") continue;
      const st = card.fsrs;
      const R = engine.retrievability(st, now);
      const isNew = !st || !st.last_review;
      const importance = card.importance || 2;

      if (!isNew && st.due !== null && st.due <= now) {
        const overdueDays = (now - st.due) / DAY;
        pools.due.push({
          card, pool: "due", R,
          priority: 100 + overdueDays * 8 + (R !== null ? (1 - R) * 40 : 0) + (st.lapses || 0) * 3 + importance * 2,
          reason: overdueDays >= 1 ? `已逾期 ${Math.floor(overdueDays)} 天` : "到期复习",
        });
        continue;
      }
      if (!isNew && R !== null && R < 0.8 && st.due !== null && st.due - now < 2 * DAY) {
        pools.risk.push({
          card, pool: "risk", R,
          priority: 60 + (0.8 - R) * 60 + importance,
          reason: `记忆强度降到 ${Math.round(R * 100)}%`,
        });
        continue;
      }
      if (card.interferenceGroup && failedRecently.has(card.interferenceGroup) && !isNew) {
        pools.confusable.push({
          card, pool: "confusable", R,
          priority: 55 + importance,
          reason: `与「${failedRecently.get(card.interferenceGroup)}」易混`,
        });
        continue;
      }
      if (card.targetDate && card.targetDate - now < 7 * DAY && card.targetDate > now - DAY && (isNew || (R !== null && R < 0.92))) {
        pools.target.push({
          card, pool: "target", R,
          priority: 50 + importance * 2,
          reason: "目标日期临近",
        });
        continue;
      }
      if (isNew) {
        pools.fresh.push({
          card, pool: "fresh", R: null,
          priority: 40 - (card.createdAt || 0) / 1e13,
          reason: "新卡",
        });
      }
    }
    for (const key of Object.keys(pools)) pools[key].sort((a, b) => b.priority - a.priority);
    return pools;
  }

  /* Greedy interleave: never repeat a group while another group remains.
     Priority order is respected inside each group, so the strongest card
     of every group surfaces early, and same-group runs only happen when
     a single group is all that is left. */
  function interleave(items) {
    const remaining = items.slice();
    const out = [];
    let lastGroup = null;
    while (remaining.length) {
      let idx = remaining.findIndex((it) => groupKey(it.card) !== lastGroup);
      if (idx < 0) idx = 0;
      const [picked] = remaining.splice(idx, 1);
      lastGroup = groupKey(picked.card);
      out.push(picked);
    }
    return out;
  }

  /* Compose a session of at most `goal` cards. New cards are capped so a
     session never becomes a cram of unseen material. */
  function buildSession(cards, now, engine, options) {
    const opts = options || {};
    const goal = opts.goal || 20;
    const maxNew = Math.max(1, Math.ceil(goal * 0.35));
    const pools = classify(cards, now, engine, opts.recentEvents || []);

    const merged = [
      ...pools.due,
      ...pools.risk,
      ...pools.confusable,
      ...pools.target,
      ...pools.fresh.slice(0, maxNew),
    ];
    const ordered = interleave(merged).slice(0, goal);
    return {
      items: ordered,
      counts: {
        due: pools.due.length,
        risk: pools.risk.length,
        confusable: pools.confusable.length,
        target: pools.target.length,
        fresh: pools.fresh.length,
        total: ordered.length,
      },
    };
  }

  /* Fatigue signal for a live session: 3 low grades in a row. */
  function shouldSuggestBreak(sessionRatings) {
    if (!sessionRatings || sessionRatings.length < 3) return false;
    const last3 = sessionRatings.slice(-3);
    return last3.every((r) => r <= 2);
  }

  function forecast(cards, now, engine, days) {
    const n = days || 7;
    const out = new Array(n).fill(0);
    const startOfDay = new Date(now);
    startOfDay.setHours(0, 0, 0, 0);
    const base = startOfDay.getTime();
    for (const card of cards) {
      if (card.status === "archived" || !card.fsrs || card.fsrs.due === null) continue;
      const idx = Math.floor((card.fsrs.due - base) / DAY);
      if (idx < 0) out[0] += 1;
      else if (idx < n) out[idx] += 1;
    }
    return out;
  }

  function libraryStats(cards, now, engine) {
    let toLearn = 0, due = 0, stable = 0, archived = 0, rSum = 0, rCount = 0;
    for (const card of cards) {
      if (card.status === "archived") { archived += 1; continue; }
      const st = card.fsrs;
      const R = engine.retrievability(st, now);
      if (!st || !st.last_review) { toLearn += 1; continue; }
      if (st.due !== null && st.due <= now) due += 1;
      if (R !== null) {
        rSum += R; rCount += 1;
        if (R >= 0.9 && st.state === 2) stable += 1;
      }
    }
    return {
      toLearn, due, stable, archived,
      avgR: rCount ? rSum / rCount : null,
      reviewedCount: rCount,
      active: cards.length - archived,
    };
  }

  const api = { classify, buildSession, interleave, shouldSuggestBreak, forecast, libraryStats, groupKey };
  global.RMRecommend = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
