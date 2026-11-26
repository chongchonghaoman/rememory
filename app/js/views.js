import { esc, icon, topbar, flowbar, sourcePosition, question, kindLabel, langLabel, originLabel, dateLabel, pairsOf } from "./ui.js";
import M from "./motion.js";

const facets = [
  { key: "collection", name: "资料集", css: "k-set", values: c => [c.collection || "未分类"] },
  { key: "topics", name: "主题", css: "k-topic", values: c => c.topics?.length ? c.topics : ["未分类"] },
  { key: "source", name: "来源", css: "k-src", values: c => [originLabel(c.sourceType)] },
  { key: "language", name: "语言", css: "k-lang", values: c => [langLabel(c.language)] },
  { key: "kind", name: "卡型", css: "kind", values: c => [kindLabel(c.kind)] },
];

function ring(rate) {
  const pct = rate == null ? null : Math.round(rate * 100);
  const circle = (color, more = "") => `<circle cx="22" cy="22" r="19" stroke="${color}" stroke-width="4" fill="none" ${more}/>`;
  return `<div class="ring" aria-label="${pct == null ? "尚未复习" : "可提取率 " + pct + "%"}">
    <svg viewBox="0 0 44 44" aria-hidden="true">${circle("var(--s3)")}
    ${pct == null ? "" : circle(pct < 45 ? "var(--danger)" : "var(--acc-hi)", 'pathLength="100" stroke-dasharray="100" stroke-dashoffset="' + (100 - pct) + '" stroke-linecap="round"')}</svg>
    ${pct ?? "新卡"}</div>`;
}

export function createViews(app) {
  let query = "", selectedId = "";
  const filters = {};
  const active = () => app.cards.filter(c => c.status !== "archived");
  const docOf = c => app.docs.find(d => d.id === c?.sourceDocId);
  const find = id => app.cards.find(c => c.id === id);
  const desktop = () => matchMedia("(min-width:1024px)").matches;
  const distinct = facet => [...new Set(active().flatMap(facet.values))].sort((a, b) => a.localeCompare(b, "zh"));
  const searchText = (c, doc) => [c.front, c.back, c.term, c.reading, c.romaji, c.evidence, c.collection, ...(c.topics || []), doc?.title, doc?.text].join(" ").toLocaleLowerCase();

  function visibleCards() {
    const q = query.trim().toLocaleLowerCase();
    return active().filter(c => (!q || searchText(c, docOf(c)).includes(q)) &&
      facets.every(f => !filters[f.key] || f.values(c).includes(filters[f.key])))
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }

  function cardRow(c) {
    const pos = sourcePosition(c, docOf(c));
    return `<article class="lcard ${selectedId === c.id ? "sel" : ""}" data-row="${esc(c.id)}">
      ${ring(app.engine.retrievability(c.fsrs, Date.now()))}
      <div class="body"><b>${question(c)}</b><span>${esc(c.back)}</span>
      ${pos ? "" : '<small class="missing">这张卡没有记录原文位置</small>'}</div>
      <button class="jump" data-action="source" data-id="${esc(c.id)}" ${pos ? "" : "disabled"}>${icon("jump")}原文</button></article>`;
  }

  function pairRow(pair) {
    const low = app.events.filter(e => e.mode === "review" && e.rating === 1 && pair.some(c => c.id === e.cardId)).length;
    const sides = pair.map(c => `<div class="side"><b>${question(c)}</b><span>${esc(c.back)}</span>
      <button class="pair-source" data-action="source" data-id="${esc(c.id)}" ${sourcePosition(c, docOf(c)) ? "" : "disabled"}>${icon("jump")}原文</button></div>`);
    const point = pair.find(c => c.contrastNote)?.contrastNote || pair.map(c => c.definitionSecondary || c.back).join(" / ");
    return `<article class="pairbox"><div class="ph"><b>${icon("pair")}易混对</b><span class="chip acc">${low ? "曾忘记 " + low + " 次" : "对照记忆"}</span></div>
      <div class="pair">${sides.join('<div class="vs">vs</div>')}</div><p class="diff"><b>分辨要点：</b>${esc(point)}</p></article>`;
  }

  function groups(cards) {
    if (!cards.length) return `<div class="tile empty-panel"><p>${query ? '没有找到包含“' + esc(query) + '”的卡片或原文' :
      active().length ? "没有符合这些筛选条件的卡片" : "库里还没有卡"}</p>
      ${active().length ? '<button class="btn btn-quiet" data-action="reset-filters">清除筛选</button>' : '<button class="btn btn-primary" data-action="go" data-route="empty">去捕获</button>'}</div>`;
    const pairMap = new Map(pairsOf(cards).flatMap(pair => pair.map(c => [c.id, pair])));
    const dates = new Map(), seen = new Set();
    for (const card of cards) {
      if (seen.has(card.id)) continue;
      const pair = pairMap.get(card.id);
      const members = pair || [card];
      members.forEach(c => seen.add(c.id));
      const key = new Date(card.createdAt || 0).toDateString();
      if (!dates.has(key)) dates.set(key, { ts: card.createdAt, cards: [], rows: [] });
      const group = dates.get(key);
      group.cards.push(...members);
      group.rows.push(pair ? pairRow(pair) : cardRow(card));
    }
    return [...dates.values()].map(g => {
      const titles = [...new Set(g.cards.map(c => docOf(c)?.title || c.collection || "未分类"))];
      const caption = titles.length === 1 ? '从《' + esc(titles[0]) + '》捕获 ' : '从 ' + titles.length + ' 份资料捕获 ';
      return `<section class="group" data-enter><div class="group-h"><span class="serif">${dateLabel(g.ts, true)}</span>
        <span>${caption}${g.cards.length} 张</span></div>${g.rows.join("")}</section>`;
    }).join("");
  }

  function facetButtons() {
    return facets.map(f => `<button class="facet ${f.css}" data-action="facet" data-key="${f.key}" aria-pressed="${Boolean(filters[f.key])}">
      ${f.name}<small>${esc(filters[f.key] || distinct(f).length)}</small></button>`).join("");
  }

  function library() {
    const cards = visibleCards();
    if (!cards.some(c => c.id === selectedId)) selectedId = cards.find(c => sourcePosition(c, docOf(c)))?.id || "";
    const selected = find(selectedId);
    return `<main class="wrap page space-page">${topbar("记忆库")}<div class="lib-layout"><div class="lib-list">
      <div class="lib-head" data-enter><label class="search">${icon("search")}<input type="search" data-library-query
      aria-label="搜索记忆库" placeholder="搜卡片、原文或出处" value="${esc(query)}"></label></div>
      <div class="facets" data-enter>${facetButtons()}</div><div id="library-groups">${groups(cards)}</div></div>
      <aside class="srcpanel" id="srcpanel" aria-label="来源原文">${selected ? sourceHTML(selected, docOf(selected), false) : '<p class="muted">选择一张有出处的卡片，查看原文。</p>'}</aside>
      </div></main>`;
  }

  function related(card, doc) {
    const loc = sourcePosition(card, doc);
    return loc ? active().filter(c => c.id !== card.id && c.sourceDocId === doc.id && sourcePosition(c, doc)?.paragraph === loc.paragraph) : [];
  }

  function sourceHTML(card, doc, close) {
    const pos = sourcePosition(card, doc);
    if (!pos) return '<p class="muted">这张卡没有记录原文位置</p>';
    const text = doc.text, stored = Boolean(find(card.id));
    const others = stored ? related(card, doc) : [];
    return `<div class="src-h${close ? " source-heading" : ""}"><div><h3>${esc(doc.title || "来源资料")}</h3><p>${doc.createdAt ? "捕获于 " + dateLabel(doc.createdAt) + " · " : ""}第 ${pos.paragraph} 段 · 第 ${pos.sentence} 句</p></div>
      ${close ? `<button class="source-close" data-action="close-overlay" aria-label="关闭原文">${icon("x")}</button>` : ""}</div>
      <div class="src-body"><p>${esc(text.slice(0, pos.start))}<mark>${esc(text.slice(pos.start, pos.end))}</mark>${esc(text.slice(pos.end))}</p></div>
      ${stored ? `<div class="src-foot">${others.length ? `<button class="btn btn-quiet" data-action="related" data-id="${esc(card.id)}">这段还有 ${others.length} 张卡</button>` : ""}
      <button class="btn btn-primary" data-action="practice-one" data-id="${esc(card.id)}">试背这张</button></div>` : ""}`;
  }

  function openSource(card, doc, trigger, usePanel = false) {
    if (!sourcePosition(card, doc)) return app.toast("这张卡没有记录原文位置");
    if (usePanel && desktop()) {
      const panel = document.querySelector("#srcpanel");
      if (panel) {
        selectedId = card.id;
        document.querySelectorAll("[data-row]").forEach(row => row.classList.toggle("sel", row.dataset.row === selectedId));
        panel.innerHTML = sourceHTML(card, doc, false);
        app.animate(() => M.jumpToEvidence(panel, panel.querySelector("mark")));
        return;
      }
    }
    app.sheet(doc.title || "来源资料", sourceHTML(card, doc, true), trigger, {
      customHeader: true, focusDialog: true,
      onEntered: sheet => M.jumpToEvidence(sheet, sheet.querySelector("mark")),
    });
  }

  function settings() {
    const segment = (action, options, current) => `<div class="seg">${options.map(([value, label]) =>
      `<button class="${current === value ? "on" : ""}" data-action="${action}" data-value="${value}" aria-pressed="${value === current}">${label}</button>`).join("")}</div>`;
    const row = (title, sub, control) => `<div class="set-row"><div><b>${title}</b><span>${sub}</span></div>${control}</div>`;
    const status = app.aiStatus;
    return `${flowbar("设置")}<main class="wrap page set-wrap">
      <div class="set-group" data-enter>${row("目标保留率", "越高复习越频繁", segment("retention", [[0.85,"85%"],[0.9,"90%"],[0.95,"95%"]], app.settings.retention))}
      ${row("外观", "长文阅读可切到浅色", segment("theme", [["dark","深色"],["light","浅色"]], document.documentElement.dataset.theme))}</div>
      <div class="set-group" data-enter>${row("AI 拆卡", "同源接口 /api/ai/import", `<span class="status-ok ${status === "可用" ? "" : "unavailable"}"><i></i>${esc(status)}</span>`)}
      ${row("导出全部数据", "卡片、复习记录与原文，JSON 格式", '<button class="btn btn-quiet compact" data-action="export">导出</button>')}
      ${row("清空本机数据", "会先让你导出一份", '<button class="btn btn-ghost compact danger" data-action="clear">清空</button>')}</div></main>`;
  }

  async function exportData() {
    const data = await app.store.snapshot();
    const url = URL.createObjectURL(new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), ...data }, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url; a.download = "rememory-" + new Date().toISOString().slice(0, 10) + ".json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function redrawList() {
    const cards = visibleCards();
    if (!cards.some(c => c.id === selectedId)) selectedId = cards.find(c => sourcePosition(c, docOf(c)))?.id || "";
    document.querySelector("#library-groups").innerHTML = groups(cards);
    document.querySelector(".facets").innerHTML = facetButtons();
    const card = find(selectedId);
    document.querySelector("#srcpanel").innerHTML = card ? sourceHTML(card, docOf(card), false) : '<p class="muted">选择一张有出处的卡片，查看原文。</p>';
  }

  async function action(name, b) {
    if (name === "facet") {
      const facet = facets.find(f => f.key === b.dataset.key);
      const options = ["", ...distinct(facet)].map(v => `<button class="row-link choice" data-action="filter" data-key="${facet.key}" data-value="${esc(v)}"
        aria-pressed="${(filters[facet.key] || "") === v}"><span>${esc(v || "全部")}</span>${(filters[facet.key] || "") === v ? icon("check") : ""}</button>`).join("");
      app.sheet(facet.name, options, b);
    } else if (name === "filter" || name === "reset-filters") {
      if (name === "filter") filters[b.dataset.key] = b.dataset.value;
      else {
        for (const k of Object.keys(filters)) delete filters[k];
        document.querySelector("[data-library-query]").value = query = "";
      }
      await app.closeOverlay();
      redrawList();
      if (name === "filter") document.querySelector('[data-action="facet"][data-key="' + b.dataset.key + '"]')?.focus({preventScroll:true});
    } else if (name === "related") {
      const card = find(b.dataset.id), doc = docOf(card);
      app.sheet("同段卡片", related(card, doc).map(c => `<button class="row-link choice" data-action="related-source" data-id="${esc(c.id)}">${question(c)}${icon("jump")}</button>`).join(""), b);
    } else if (name === "source" || name === "related-source") {
      const card = find(b.dataset.id);
      if (!card) return false;
      if (name === "related-source") await app.closeOverlay();
      openSource(card, docOf(card), b, app.route.startsWith("library"));
    } else if (name === "practice-one") {
      const card = find(b.dataset.id);
      if (card) { await app.closeOverlay(); app.practice([card], "source"); }
    } else if (name === "theme") {
      app.setTheme(b.dataset.value);
      document.querySelectorAll('[data-action="theme"]').forEach(el => {
        el.classList.toggle("on", el === b); el.setAttribute("aria-pressed", el === b);
      });
    } else if (name === "retention") {
      await app.setRetention(Number(b.dataset.value));
      document.querySelectorAll('[data-action="retention"]').forEach(el => {
        el.classList.toggle("on", el === b); el.setAttribute("aria-pressed", el === b);
      });
    } else if (name === "export") {
      await exportData();
    } else if (name === "clear") {
      app.sheet("清空本机数据", '<p class="muted">清空后无法恢复。可以先保存一份包含卡片、复习记录和原文的 JSON。</p><div class="src-foot"><button class="btn btn-quiet" data-action="export">导出备份</button><button class="btn btn-ghost danger" data-action="confirm-clear">继续清空</button></div>', b);
    } else if (name === "confirm-clear") {
      app.sheet("确认清空本机数据？", `<p class="muted">将删除本机 ${app.cards.length} 张卡、${app.docs.length} 份资料和 ${app.events.length} 条复习记录。</p>
        <div class="src-foot"><button class="btn btn-quiet" data-action="close-overlay">保留数据</button><button class="btn btn-quiet danger" data-action="clear-now">确认清空</button></div>`, b);
    } else if (name === "clear-now") {
      b.disabled = true;
      try { await app.clearData(); } finally { b.disabled = false; }
    } else return false;
    return true;
  }

  return {
    accepts: r => ["library", "library-source", "settings"].includes(r),
    render: r => r === "settings" ? settings() : library(),
    mount(route, view) {
      view.querySelector("[data-library-query]")?.addEventListener("input", e => { query = e.target.value; redrawList(); }, { signal: app.signal });
      if (route === "library-source") {
        const c = find(selectedId);
        if (c) openSource(c, docOf(c), view.querySelector(".lcard.sel .jump"), true);
      }
    },
    select(id) { selectedId = id; query = ""; for (const k of Object.keys(filters)) delete filters[k]; },
    action, openSource,
  };
}
