import M, { gsap, Flip } from "./motion.js";
import { esc, icon, topbar, flowbar, kindLabel, KIND_LABEL, evidence, sourcePosition, question } from "./ui.js";
import { importErrors } from "./ui-import.js";

const DRAFT = "smart-import-v2";
const fresh = () => ({ id:DRAFT, batchId:crypto.randomUUID(), text:"", title:"", origin:"ai", candidates:[], cursor:0, sectionCount:0, pages:0, dismissed:[], complete:false });
const titleFor = text => (text.trim().split(/[\r\n。！？]/)[0] || "未命名资料").slice(0, 36);
const button = (name, label, cls = "btn-quiet") => `<button class="btn compact ${cls}" data-action="${name}">${label}</button>`;

function nearPair(cards, dismissed) {
  const normalize = s => String(s || "").toLowerCase().replace(/[\s\p{P}]/gu, "");
  const grams = s => new Set(Array.from({length:Math.max(0,s.length - 1)}, (_, i) => s.slice(i, i + 2)));
  const fronts = cards.map(c => grams(normalize(c.front)));
  for (let i = 0; i < cards.length; i++) {
    for (let j = i + 1; j < cards.length; j++) {
      const a = cards[i], b = cards[j], key = JSON.stringify([a.tempId, b.tempId]);
      if (dismissed.includes(key)) continue;
      const identical = (a.evidence && a.evidence === b.evidence && normalize(a.back) === normalize(b.back));
      const common = [...fronts[i]].filter(g => fronts[j].has(g)).length;
      if (identical || common >= 3 && common / new Set([...fronts[i], ...fronts[j]]).size >= 0.72) return { a,b,key };
    }
  }
  return null;
}

function highlightStream(draft) {
  const spans = draft.candidates.map(c => sourcePosition(c, draft)).filter(Boolean).sort((a,b) => a.start - b.start);
  let at = 0, html = "";
  for (const pos of spans) {
    if (pos.start < at) continue;
    html += esc(draft.text.slice(at, pos.start)) + '<mark' + (pos.end === spans.at(-1)?.end ? ' class="scan"' : "") + '>' +
      esc(draft.text.slice(pos.start, pos.end)) + '</mark>';
    at = pos.end;
  }
  return html + esc(draft.text.slice(at));
}

export function createCapture(app) {
  let draft = { ...fresh(), ...app.draft }, view, controller, error = "", startTime = 0, elapsed = 0;
  let timer, saveTimer, saving = Promise.resolve(), committed = null, locked = false, suggestion;
  let previewOnly = false;
  const doc = () => ({ text:draft.text, title:draft.title || titleFor(draft.text) });
  const selected = () => draft.candidates.filter(c => c.selected !== false);
  const candidate = id => draft.candidates.find(c => c.tempId === id);

  function save() {
    clearTimeout(saveTimer);
    const snapshot = structuredClone(draft);
    saving = saving.catch(() => {}).then(() => app.store.put("drafts", snapshot));
    return saving;
  }
  function queueSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => save().catch(() => app.toast("草稿未能保存，请检查本机存储。")), 220);
  }
  function setText(text, title = "", origin = "ai") {
    if (text !== draft.text || committed) {
      draft = { ...fresh(), text, title, origin };
      error = ""; committed = null; previewOnly = false;
      queueSave();
    }
  }
  function renderEmpty() {
    const header = !app.preview && app.cards.some(c => c.status !== "archived") ? flowbar("捕获") : topbar("", true);
    return `${header}<main class="capture-page">
      <h1 data-enter>把想记住的东西<br><span class="serif">放进来</span></h1>
      <p class="sub" data-enter>一段文章、一页笔记、一个刚学到的概念都可以。它会被拆成卡片，由你过目后入库。</p>
      <div class="prompt" data-enter><textarea id="capture-text" aria-label="要记住的内容" placeholder="粘贴或输入一段内容…">${esc(draft.text)}</textarea>
      <div class="prompt-foot"><div class="tools"><button class="toolbtn" data-action="paste-text" aria-label="粘贴">${icon("paste")}<span class="tl">粘贴</span></button>
      <button class="toolbtn" data-action="choose-file" aria-label="导入文件">${icon("file")}<span class="tl">导入文件</span></button>
      <input type="file" accept=".txt,.md,.csv,.tsv,text/plain,text/markdown" hidden id="capture-file"></div>
      <button class="btn btn-primary" data-action="split" ${draft.text.trim() ? "" : "disabled"}>${draft.complete && draft.candidates.length ? "继续审核" : "拆成卡片"}${icon("arrow")}</button></div></div>
      <div class="steps" data-enter><span><b>1</b>拆卡</span><i class="sep"></i><span><b>2</b>你来审核</span><i class="sep"></i><span><b>3</b>入库即试背</span></div></main>`;
  }

  function splitProgress() {
    const total = draft.sectionCount || 0, current = Math.min((draft.cursor || 0) + 1, total || 1);
    return `<div class="label">${esc(doc().title)}</div><div class="split-number"><span class="big num">${draft.candidates.length}</span>
      <span>张候选 · ${total ? "第 " + current + " / " + total + " 段" : "正在读取第一段"}</span></div>
      <div class="seg-progress">${Array.from({length:total || 1}, (_,i) =>
        '<span class="' + (i < draft.cursor ? "done" : i === draft.cursor ? "now" : "") + '"></span>').join("")}</div>`;
  }
  function errorCard() {
    if (!error) return "";
    const configured = error === "ai_not_configured", denied = error === "cross_origin_request_denied";
    return `<div class="tile error-card" role="alert"><p>${esc(importErrors[error] || importErrors.ai_upstream_failed)}</p><div class="acts">
      ${draft.candidates.length ? button("stop-split","去审核") : ""}
      ${configured ? button("ai-settings","去设置") + button("manual-card","手动建卡") : ""}
      ${denied || configured ? "" : button("retry-split","重试")}
      ${button("back-input","回到输入","btn-ghost")}</div></div>`;
  }
  function ghost(c) {
    return `<div class="ghost-card" data-ghost="${esc(c.tempId)}"><div class="q">${question(c)}</div><div class="a">${esc(c.back)}</div></div>`;
  }
  function renderSplit() {
    const bone = '<div class="ghost-card skeleton" aria-hidden="true"><div class="q"></div><div class="a"></div></div>';
    return `${flowbar("正在拆卡", button("stop-split","停止","btn-ghost"), "back-input")}<main class="wrap page split-page"><div class="split-grid">
      <div data-enter><div class="tile progress-tile" id="split-progress" aria-live="polite">${splitProgress()}</div>
      <div class="tile source" id="split-source"><p>${highlightStream(draft)}</p></div></div>
      <div data-enter><h2 class="sec-h">逐张出现 <span id="elapsed">已用 ${elapsed} 秒</span></h2>
      <div id="stream">${errorCard()}${draft.candidates.map(ghost).join("")}${error ? "" : bone + bone}</div></div></div></main>`;
  }

  function candidateHTML(c) {
    const conf = Number.isFinite(c.confidence);
    return `<article class="cand ${c.selected === false ? "" : "is-on"}" data-candidate="${esc(c.tempId)}" data-enter>
      <div class="top"><span class="chip kind">${esc(kindLabel(c.kind))}</span>${(c.topics || []).map(t => `<span class="chip k-topic">${esc(t)}</span>`).join("")}
      <span class="conf num ${conf && c.confidence < .7 ? "danger" : ""}">${conf ? "把握 " + Math.round(c.confidence * 100) + "%" : "把握待核对"}${conf && c.confidence < .7 ? " · 请核对" : ""}</span></div>
      <div class="q">${question(c)}</div><div class="a">${esc(c.back)}</div>${evidence(c, doc())}
      <div class="bar"><button class="check" data-action="pick" aria-label="通过候选卡" aria-pressed="${c.selected !== false}">${icon("check")}</button>
      <span class="sp"></span><button class="iconbtn" data-action="edit-candidate" aria-label="编辑候选卡">${icon("edit")}</button>
      <button class="iconbtn" data-action="delete-candidate" aria-label="删除候选卡">${icon("trash")}</button></div></article>`;
  }
  function mergeHTML() {
    suggestion = nearPair(draft.candidates, draft.dismissed);
    if (!suggestion) return "";
    return `<div class="merge" data-enter><h3>${icon("merge")}这两张在问同一件事</h3><div class="mini"><div>${esc(suggestion.a.front)}</div><div>${esc(suggestion.b.front)}</div></div>
      <div class="acts">${button("merge-cards","合并为一张","btn-primary")}${button("keep-both","都保留")}</div></div>`;
  }
  function statsHTML() {
    const counts = new Map();
    for (const c of draft.candidates) { const kind = kindLabel(c.kind); counts.set(kind, (counts.get(kind) || 0) + 1); }
    return [...counts].map(([k,n]) => `<div class="row-link"><span>${esc(k)}</span><span class="r">${n}</span></div>`).join("");
  }
  const heading = () => `拆出 ${draft.candidates.length} 张，已为你勾选 ${selected().length} 张`;
  const trialCount = () => `待试背 ${Math.min(3, selected().length)} 张`;
  const commitLabel = () => committed ? "已入库 " + committed.cards.length + " 张" : selected().length ? "通过 " + selected().length + " 张并试背" : "没有要入库的卡";
  function renderReview() {
    const right = button("discard-batch", icon("undo") + "撤销整批", "btn-ghost");
    const intro = draft.candidates.length || draft.hadCards ? "每张都附上原文句子和位置，点「原文」能回到那一句。" : importErrors.ai_no_valid_cards;
    return `${flowbar("审核候选卡", right, "back-input")}<main class="wrap page review-wrap"><div class="review-cols"><div>
      <div class="review-head" data-enter><span class="chip k-set"><span class="d"></span>${esc(doc().title)}</span><h1 id="review-count">${heading()}</h1>
      <p>${intro}</p>${!draft.candidates.length ? button("back-input","回到输入") : ""}</div>
      <div id="merge-slot">${mergeHTML()}</div><div id="cands">${draft.candidates.map(candidateHTML).join("")}</div></div>
      <aside class="review-side" data-enter><div class="tile"><div class="label">这一批</div><div id="batch-stats">${statsHTML()}</div>
      <p class="muted small">${trialCount()}</p></div></aside></div></main>
      <div class="actionbar"><button class="btn btn-quiet" data-action="pick-all">全选</button>
      <button class="btn btn-primary" id="commit" data-action="commit-batch" ${!selected().length || committed ? "disabled" : ""}>${commitLabel()}</button></div>`;
  }
  function updateReview(rebuild = false) {
    if (app.route !== "review" || !view) return;
    if (rebuild) {
      const list = view.querySelector("#cands");
      const nodes = new Map([...list.children].map(el=>[el.dataset.candidate,el]));
      for (const item of draft.candidates) {
        const old = nodes.get(item.tempId);
        const template = document.createElement("template");
        template.innerHTML = candidateHTML(item);
        const freshCard = template.content.firstElementChild;
        if (old) {
          old.replaceChildren(...freshCard.childNodes);
          nodes.delete(item.tempId);
        } else list.append(freshCard);
      }
      for (const removed of nodes.values()) removed.remove();
      view.querySelector("#merge-slot").innerHTML = mergeHTML();
    }
    view.querySelector("#review-count").textContent = heading();
    view.querySelector("#batch-stats").innerHTML = statsHTML();
    const detail = view.querySelector(".review-side p");
    if (detail) detail.textContent = trialCount();
    const commit = view.querySelector("#commit");
    commit.textContent = commitLabel(); commit.disabled = !selected().length || Boolean(committed) || locked;
    view.querySelectorAll(".cand").forEach(el => {
      const on = candidate(el.dataset.candidate)?.selected !== false;
      el.classList.toggle("is-on", on); el.querySelector(".check").setAttribute("aria-pressed", on);
    });
  }

  function stream() {
    if (!view || app.route !== "splitting" || !view.querySelector("#stream")) return;
    view.querySelector("#split-progress").innerHTML = splitProgress();
    view.querySelector("#split-source p").innerHTML = highlightStream(draft);
    const list = view.querySelector("#stream"), seen = new Set([...list.querySelectorAll("[data-ghost]")].map(el => el.dataset.ghost));
    const anchor = list.querySelector(".skeleton");
    for (const c of draft.candidates) if (!seen.has(c.tempId)) {
      const row = document.createElement("div"); row.innerHTML = ghost(c);
      const node = row.firstElementChild;
      list.insertBefore(node, anchor);
      app.animate(() => M.streamIn(node));
    }
  }

  async function runSplit() {
    if (controller || !draft.text.trim()) return;
    if (draft.complete && !error) { await app.go("review"); return; }
    clearTimeout(saveTimer); previewOnly = false; error = ""; committed = null;
    const own = new AbortController();
    controller = own; startTime = Date.now(); elapsed = 0;
    if (app.route === "splitting") await app.refresh(); else await app.go("splitting");
    if (controller !== own) return;
    try {
      let previous = draft.candidates.length;
      const result = await RMAI.cloudImport({
        text:draft.text, signal:own.signal, resume:{ cursor:draft.cursor, candidates:draft.candidates },
        onProgress(p) {
          if (controller !== own) return;
          for (const c of draft.candidates.slice(previous)) c.selected = c.confidence == null || c.confidence >= .7;
          previous = draft.candidates.length;
          draft.cursor = p.cursor; draft.sectionCount = p.sectionCount; draft.pages = p.pages;
          draft.hadCards ||= previous > 0;
          stream(); queueSave();
        },
      });
      if (controller !== own) return;
      draft.cursor = result.cursor; draft.complete = true;
      app.aiStatus = "可用";
      await save();
      controller = null;
      if (app.route === "splitting") await app.go("review");
    } catch (err) {
      if (controller !== own || own.signal.aborted) return;
      controller = null; error = err.code || "ai_upstream_failed";
      if (error === "ai_no_valid_cards") app.aiStatus = "可用";
      else if (["ai_response_incomplete","ai_progress_stalled","ai_coverage_unverified"].includes(error)) app.aiStatus = "上次未完成";
      else app.aiStatus = "不可用";
      if (error === "ai_no_valid_cards" && !draft.candidates.length) { draft.complete = true; await save(); await app.go("review"); }
      else { await save(); await app.refresh(); }
    }
  }

  function stop() { controller?.abort(); controller = null; }
  async function discard() {
    if (committed) await undo();
    stop();
    draft = { ...fresh(), text:draft.text, title:draft.title, origin:draft.origin };
    error = ""; await save(); await app.go("empty");
  }
  function edit(c, trigger, manual = false) {
    const opts = Object.entries(KIND_LABEL).map(([key,label]) => `<option value="${key}" ${c.kind === key ? "selected" : ""}>${label}</option>`).join("");
    app.sheet(manual ? "手动建卡" : "编辑候选卡", `<div class="edit-form" data-edit-id="${esc(c.tempId)}"><label>问题<textarea id="edit-front">${esc(c.front)}</textarea></label>
      <label>答案<textarea id="edit-back">${esc(c.back)}</textarea></label><label>卡型<select id="edit-kind">${opts}</select></label>
      <button class="btn btn-primary" data-action="${manual ? "save-manual" : "save-candidate"}">保存</button></div>`, trigger);
  }
  async function commit() {
    if (locked || committed || !selected().length) return;
    locked = true; updateReview(); clearTimeout(saveTimer);
    try {
      await saving;
      const now = Date.now(), items = selected();
      const info = { ...doc(), id:"doc-" + draft.batchId, createdAt:now, model:items.find(c=>c.aiModel)?.aiModel || "",
        prompt_version:items.find(c=>c.promptVersion)?.promptVersion || "" };
      const cards = items.map(({tempId, selected:checked, ...c}) => ({
        ...c, id:"card-" + draft.batchId + "-" + tempId, sourceDocId:info.id, sourceType:draft.origin, collection:info.title,
        status:"active", fsrs:app.engine.emptyState(now), importance:2, createdAt:now, updatedAt:now,
      }));
      await app.store.commitBatch(cards, info, DRAFT);
      committed = { cards, docId:info.id, draft:structuredClone(draft) };
      await app.reload();
      if (app.route !== "review") return;
      app.animate(() => M.batchCommit(view.querySelectorAll(".cand.is-on")));
      app.toast("已入库 " + cards.length + " 张", [
        { label:"试背 " + Math.min(3,cards.length) + " 张", primary:true, run:() => app.practice(cards.slice(0,3), "fresh") },
        { label:"撤销", run:undo },
      ]);
    } finally { locked = false; updateReview(); }
  }
  async function undo() {
    if (!committed || locked) return;
    locked = true;
    try {
      const batch = committed;
      await app.store.undoBatch(batch.cards.map(c=>c.id),batch.docId,batch.draft);
      committed = null; draft = batch.draft;
      await app.reload();
      if (app.route === "review" && view) {
        app.animate(() => M.batchUndo(view.querySelectorAll(".cand"))); updateReview();
      } else await app.go("review");
      app.toast("已撤销本批入库");
    } finally { locked = false; updateReview(); }
  }

  async function action(name, b) {
    const el = b.closest(".cand"), c = el ? candidate(el.dataset.candidate) : null;
    if ((committed || locked) && (c || ["pick-all","merge-cards","keep-both"].includes(name))) return true;
    if (name === "split" || name === "retry-split") await runSplit();
    else if (name === "paste-text") {
      try {
        const text = await navigator.clipboard.readText();
        if (text) { setText(text); applyInput(); } else app.toast("剪贴板里没有文字");
      } catch { view.querySelector("textarea")?.focus(); app.toast("请在输入框中粘贴文字"); }
    } else if (name === "choose-file") view.querySelector("#capture-file").click();
    else if (name === "back-input") { stop(); if (!committed) await save(); await app.go("empty"); }
    else if (name === "stop-split") { stop(); await save(); await app.go(draft.candidates.length ? "review" : "empty"); }
    else if (name === "ai-settings") await app.go("settings");
    else if (name === "discard-batch") await discard();
    else if (name === "source" && c) app.openSource(c,doc(),b);
    else if (name === "pick" || name === "pick-all") {
      if (c) {
        c.selected = c.selected === false;
        app.animate(() => gsap.fromTo(b,{scale:.85},{scale:1,duration:M.env.reduce ? 0 : .4,ease:"rm.spring"}));
      } else draft.candidates.forEach(item => { item.selected = true; });
      updateReview(); queueSave();
    } else if (name === "edit-candidate" && c) edit(c,b);
    else if (name === "manual-card") edit({tempId:RMAI.uid("cand"),kind:"qa",front:"",back:""},b,true);
    else if (name === "save-candidate" || name === "save-manual") {
      const form = b.closest(".edit-form"), front = form.querySelector("#edit-front").value.trim(), back = form.querySelector("#edit-back").value.trim();
      if (!front || !back) { app.toast("请填写问题和答案"); return true; }
      const manual = name === "save-manual";
      const item = manual ? { tempId:form.dataset.editId, topics:[], evidence:draft.text, offsetStart:0, offsetEnd:draft.text.length,
        selected:true, language:RMAI.inferLanguage(draft.text), confidence:null, reason:"手动创建" } : candidate(form.dataset.editId);
      Object.assign(item,{front,back,kind:form.querySelector("select").value});
      if (manual) { draft.candidates.push(item); draft.origin = "manual"; draft.complete = true; }
      await app.closeOverlay(); await save();
      if (manual) await app.go("review"); else updateReview(true);
    } else if (name === "delete-candidate" && c) {
      draft.candidates = draft.candidates.filter(item=>item !== c); queueSave();
      if (M.env.reduce) updateReview(true);
      else app.animate(() => {
        const anim = M.removeCard(el, view.querySelector("#cands"));
        anim.eventCallback("onComplete", () => { if (view?.querySelector("#merge-slot")) { view.querySelector("#merge-slot").innerHTML = mergeHTML(); updateReview(); } });
      });
    } else if ((name === "merge-cards" || name === "keep-both") && suggestion) {
      const {a,b:other,key} = suggestion;
      const box = view.querySelector(".merge");
      if (!M.env.reduce && box) {
        const mounted = view;
        const finished = await new Promise(resolve => {
          app.signal.addEventListener("abort",()=>resolve(false),{once:true});
          box.inert = true;
          app.animate(()=>gsap.to(box,{autoAlpha:0,scale:.98,duration:.22,ease:"rm.in",onComplete:()=>resolve(true)}));
        });
        if (!finished || view !== mounted) return true;
      }
      const before = Flip.getState(view.querySelectorAll(".cand,.review-side"));
      if (name === "merge-cards") {
        if (a.back !== other.back) a.back += "\n" + other.back;
        a.topics = [...new Set([...(a.topics || []),...(other.topics || [])])].slice(0,3);
        if (a.evidence !== other.evidence) (a.additionalEvidence ||= []).push({evidence:other.evidence,offsetStart:other.offsetStart,offsetEnd:other.offsetEnd});
        a.selected = a.selected !== false || other.selected !== false;
        draft.candidates = draft.candidates.filter(item=>item !== other);
      } else draft.dismissed.push(key);
      updateReview(true); queueSave();
      app.animate(() => Flip.from(before,{duration:M.env.reduce ? 0 : .4,ease:"rm.inOut"}));
    } else if (name === "commit-batch") await commit();
    else return false;
    return true;
  }
  function applyInput() {
    const input = view?.querySelector("#capture-text");
    if (!input) return;
    input.value = draft.text;
    view.querySelector('[data-action="split"]').disabled = !draft.text.trim();
    input.focus({preventScroll:true});
  }

  return {
    accepts:r => ["empty","splitting","review"].includes(r),
    render:r => r === "empty" ? renderEmpty() : r === "splitting" ? renderSplit() : renderReview(),
    mount(r, root) {
      view = root;
      if (r === "empty") {
        root.querySelector("#capture-text").addEventListener("input", e => {
          setText(e.target.value);
          const submit = root.querySelector('[data-action="split"]');
          submit.disabled = !draft.text.trim();
          submit.innerHTML = "拆成卡片" + icon("arrow");
        }, {signal:app.signal});
        root.querySelector("#capture-file").addEventListener("change", async e => {
          const file = e.target.files[0];
          if (file) {
            try { const text = await file.text(); if (app.route === "empty") { setText(text, file.name.replace(/\.[^.]+$/, ""), "file"); applyInput(); } }
            catch { app.toast("文件读取失败，请重新选择。"); }
          }
        }, {signal:app.signal});
      }
      if (r === "splitting" && controller) {
        timer = setInterval(() => {
          elapsed = Math.floor((Date.now() - startTime) / 1000);
          const label = view?.querySelector("#elapsed"); if (label) label.textContent = "已用 " + elapsed + " 秒";
        }, 500);
      }
    },
    leave(r, next) {
      clearInterval(timer);
      if (r === "splitting" && next !== "splitting") stop();
      if (r === "review" && next !== "review" && committed) { draft = fresh(); committed = null; }
      view = null;
    },
    seedPreview(input, route) {
      draft = { ...fresh(), ...structuredClone(input) };
      if (route === "splitting") draft.candidates = draft.candidates.slice(0,3);
      previewOnly = true;
    },
    get canReview() { return Boolean(draft.candidates.length || draft.complete || previewOnly); },
    get canSplit() { return Boolean(controller || error || previewOnly); },
    action, setText,
    reset() { stop(); clearTimeout(saveTimer); clearInterval(timer); draft = fresh(); committed = null; error = ""; previewOnly = false; },
    flush() { clearTimeout(saveTimer); return saving.catch(() => {}); },
  };
}
