// Manual use after release: node tests/import-smoke.mjs <site URL>
import "../app/js/ai.js";

const samples = {
  zh: "光合作用是绿色植物利用光能，把二氧化碳和水合成有机物并释放氧气的过程。它主要发生在叶绿体中。光反应在类囊体膜上进行，暗反应（卡尔文循环）在叶绿体基质中进行。",
  ja: "駅の切符売り場で「新宿までの切符を一枚ください」と言いました。乗り換えは渋谷駅です。",
};
const kinds = new Set(["qa", "cloze", "contrast", "order", "apply"]);
const version = "rememory-import-v2-2026-11-26";
const networkFetch = globalThis.fetch;

function inspectCard(item, text, language) {
  const { front, back, kind, reading, romaji, evidence, offset_start, offset_end } = item;
  const hasHan = value => typeof value === "string" && /[\u3400-\u9fff]/u.test(value);
  const jp = language === "ja";
  // Allow the dictionary form of a Japanese term even when only its inflection is in the sample.
  const japaneseFront = typeof front === "string" && /[\u3040-\u30ff\u3400-\u9fff]/u.test(front) &&
    (text.includes(front) || (/[\u3040-\u30ff]/u.test(front) && /^[\p{Script=Han}\u3040-\u30ff ]+$/u.test(front)));
  const frontOK = typeof front === "string" && front.trim().length > 0 && front.length <= 200 &&
    (jp ? japaneseFront : hasHan(front));
  const checks = {
    front_ok: frontOK, back_ok: hasHan(back) && back.length <= 500,
    kind_ok: kinds.has(kind) && (kind !== "cloze" || /\{\{c1::[^{}]+\}\}/u.test(front)),
    reading_ok: jp ? typeof reading === "string" && reading.length <= 120 &&
      /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(reading) &&
      /^[\p{Script=Hiragana}\p{Script=Katakana}\u3099\u309aー・ ]+$/u.test(reading) : reading === "",
    romaji_ok: jp ? typeof romaji === "string" && romaji.length <= 160 && /\p{Script=Latin}/u.test(romaji) &&
      /^(?:(?=\p{L})\p{Script=Latin}|[ '-])+$/u.test(romaji) : romaji === "",
    offset_ok: Number.isInteger(offset_start) && Number.isInteger(offset_end) && offset_start >= 0 &&
      offset_start < offset_end && offset_end <= text.length && typeof evidence === "string" &&
      evidence.length >= 4 && evidence.length <= 400 && text.slice(offset_start, offset_end) === evidence,
    language_ok: item.language === language, reason_ok: typeof item.reason === "string" && item.reason.length <= 12,
  };
  console.log(JSON.stringify({ front, back, kind, reading, romaji, offset_start, offset_end, ...checks }));
  return Object.values(checks).every(Boolean);
}

async function exercisePages(origin, language, text, problems) {
  let pages = 0, lastMore, firstSectionCount;
  globalThis.fetch = async (path, init) => {
    const { pageSize, sectionCursor } = JSON.parse(init.body);
    const headers = new Headers(init.headers);
    headers.set("Origin", origin);
    const start = performance.now();
    const res = await networkFetch(new URL(path, origin), { ...init, headers, signal: AbortSignal.timeout(60000) });
    pages++;
    if (res.status !== 200) {
      console.log(JSON.stringify({ language, page: pages, cursor: sectionCursor, status: res.status,
        ms: Math.round(performance.now() - start), cards: 0 }));
      throw new Error("unexpected_status");
    }
    const body = await res.clone().json();
    const ms = performance.now() - start;
    if (!Array.isArray(body.items)) throw new Error("invalid_items");
    console.log(JSON.stringify({ language, page: pages, status: res.status, ms: Math.round(ms),
      cards: body.items.length, cursor: sectionCursor, next: body.next_section_cursor,
      sections: body.section_count, has_more: body.has_more }));
    const prefix = language + " 第 " + pages + " 页";
    if (language === "zh" && ms >= 30000) problems.push(prefix + " 耗时达到 30 秒");
    firstSectionCount ??= body.section_count;
    if (body.section_count !== 1 || body.section_count !== firstSectionCount) problems.push(prefix + " 段数异常");
    if (typeof body.has_more !== "boolean" || !Number.isInteger(body.next_section_cursor) ||
        body.next_section_cursor < sectionCursor || body.items.length > pageSize) problems.push(prefix + " 分页字段异常");
    if (body.prompt_version !== version || !body.request_id || res.headers.get("cache-control") !== "no-store") {
      problems.push(prefix + " 版本、请求 ID 或缓存头异常");
    }
    lastMore = body.has_more;
    body.items.forEach((item, i) => {
      if (!inspectCard(item, text, language)) problems.push(prefix + " 第 " + (i + 1) + " 张卡字段异常");
    });
    return res; // The shipping client consumes the original response and builds the next request.
  };
  try {
    const result = await globalThis.RMAI.cloudImport({ text });
    const count = result.candidates.length;
    if (lastMore !== false || result.cursor !== result.sectionCount) problems.push(language + " 分页提前终止");
    if (language === "zh") {
      if (count < 3 || count > 6) problems.push("中文候选数量超出 3–6 张");
      if (!result.candidates.some(c => c.kind === "contrast" || c.kind === "cloze")) problems.push("中文缺少对比或填空卡");
    } else if (count < 2) problems.push("日语候选少于 2 张");
    console.log(JSON.stringify({ language, pages, candidates: count, final_cursor: result.cursor }));
  } finally { globalThis.fetch = networkFetch; }
}

async function negativeCases(origin, problems) {
  for (const [label, method, requestOrigin, status, code] of [
    ["GET", "GET", origin, 405, "method_not_allowed"],
    ["外站 Origin", "POST", "https://outside.invalid", 403, "cross_origin_request_denied"],
    ["空文本", "POST", origin, 400, "invalid_request"],
  ]) {
    try {
      const response = await networkFetch(new URL("/api/ai/import", origin), {
        method, headers: { Origin: requestOrigin, "Content-Type": "application/json" }, signal: AbortSignal.timeout(60000),
        body: method === "GET" ? undefined : JSON.stringify({ text: label === "空文本" ? "" : samples.zh }),
      });
      const data = await response.json();
      const ok = response.status === status && data.code === code && data.error === code &&
        typeof data.request_id === "string" && !!data.request_id && response.headers.get("cache-control") === "no-store";
      console.log(JSON.stringify({ probe: label, status: response.status, expected_code: code, ok }));
      if (!ok) problems.push(label + " 错误响应不符合契约");
    } catch { problems.push(label + " 请求或 JSON 读取失败"); }
  }
}

async function main() {
  let site;
  try { site = new URL(process.argv[2]); } catch { /* Show usage below. */ }
  if (process.argv.length !== 3 || !site || !["https:", "http:"].includes(site.protocol)) {
    console.error("用法：node tests/import-smoke.mjs <站点 URL>");
    process.exitCode = 2;
    return;
  }
  const problems = [];
  for (const [language, text] of Object.entries(samples)) {
    try { await exercisePages(site.origin, language, text, problems); }
    catch { problems.push(language + " 未完成分页，请核对该页 HTTP 状态及 JSON"); }
  }
  await negativeCases(site.origin, problems);
  for (const problem of problems) console.error(problem);
  console.log("冒烟检查" + (problems.length ? "失败" : "通过"));
  if (problems.length) process.exitCode = 1;
}

if (import.meta.main) await main();
