const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = value => String(value ?? "").replace(/[&<>"']/g, ch => entities[ch]);
export const icon = name => `<svg aria-hidden="true" focusable="false" width="20" height="20"><use href="#i-${esc(name)}"/></svg>`;
export const KIND_LABEL = { qa: "问答", cloze: "填空", contrast: "对比辨析", order: "顺序流程", apply: "场景应用" };
export const kindLabel = key => KIND_LABEL[key] || ({ basic: "问答", comparison: "对比辨析", sequence: "顺序流程", application: "场景应用" })[key] || key || "问答";
export const langLabel = key => ({ zh: "中文", ja: "日语", en: "英语", other: "其他" })[key] || key || "未分类";
export const originLabel = key => ({ ai: "AI 拆卡", file: "文件导入", manual: "手动创建", local: "本地解析" })[key] || key || "未记录";

export function topbar(heading = "", settings = false) {
  return `<header class="topbar${heading ? "" : " topbar-solo"}">
    ${heading ? `<h1>${esc(heading)}</h1>` : ""}
    ${settings ? `<button class="iconbtn" aria-label="设置" data-action="go" data-route="settings">${icon("gear")}</button>` :
      `<button class="iconbtn" aria-label="搜索或切换空间" data-action="switcher">${icon("search")}</button>`}
  </header>`;
}

export function flowbar(title, right = "", action = "back") {
  return `<header class="flowbar"><button class="iconbtn" aria-label="返回" data-action="${esc(action)}">${icon("x")}</button>
    <div class="title">${esc(title)}</div>${right}</header>`;
}

export function sourcePosition(card, doc) {
  const text = doc?.text;
  let start = card?.offsetStart ?? card?.offset_start, end = card?.offsetEnd ?? card?.offset_end;
  if (typeof text !== "string" || !Number.isInteger(start) || !Number.isInteger(end) ||
      start < 0 || end <= start || end > text.length) return null;
  // Some producers count Unicode code points. Only convert when the actual quote agrees.
  const quote = card.evidence;
  if (quote && text.slice(start, end) !== quote) {
    const points = Array.from(text);
    if (points.slice(start, end).join("") !== quote) return null;
    start = points.slice(0, start).join("").length;
    end = start + quote.length;
  }
  const prefix = text.slice(0, start).split(/\r\n|\r|\n/);
  const line = prefix.pop();
  const paragraph = prefix.filter(part => part.trim()).length + 1;
  const sentence = 1 + (line.match(/[。！？!?]+|[.]+(?=\s|$)/g) || []).length;
  return { start, end, paragraph, sentence };
}

export function evidence(card, doc, training = false) {
  const pos = sourcePosition(card, doc);
  if (!card.evidence && !pos) return "";
  const where = pos ? `${training ? "回到原文 · " + (doc.title || "来源资料") : "原文"} · 第 ${pos.paragraph} 段 · 第 ${pos.sentence} 句` :
    "这张卡没有记录原文位置";
  return `<div class="evidence">“${esc(card.evidence || doc.text.slice(pos.start, pos.end))}”
    <button class="where" data-action="source" data-id="${esc(card.tempId || card.id)}" ${pos ? "" : "disabled"}>
      ${icon("jump")}${esc(where)}</button></div>`;
}

export const question = card => esc(card.front || card.term || "").replace(/\{\{(?:c\d+::)?[^{}]+?\}\}/g,
  '<span class="blank" aria-label="填空"></span>');

export function pairsOf(cards) {
  const groups = new Map();
  for (const card of cards) {
    if (!card.interferenceGroup) continue;
    if (!groups.has(card.interferenceGroup)) groups.set(card.interferenceGroup, []);
    groups.get(card.interferenceGroup).push(card);
  }
  const pairs = [];
  for (const group of groups.values()) {
    for (let i = 0; i + 1 < group.length; i += 2) pairs.push(group.slice(i, i + 2));
  }
  return pairs;
}

export function dateLabel(timestamp, today = false) {
  if (!Number.isFinite(timestamp)) return "日期未记录";
  const d = new Date(timestamp);
  if (today && d.toDateString() === new Date().toDateString()) return "今天";
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
}

export function loadingHome() {
  return `${topbar()}<main class="wrap page" aria-label="正在读取记忆库"><div class="bento">
    ${["b-hero", "b-cta", "b-stat b-risk", "b-stat"].map(cls =>
      `<div class="tile ghost-card skeleton ${cls}"><div class="q"></div><div class="a"></div></div>`).join("")}
  </div></main>`;
}
