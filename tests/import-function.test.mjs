import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as route from "../app/edge-functions/api/ai/import.js";
import "../app/js/ai.js";
import { installImportTransport } from "../app/js/ui-import.js";

const SITE = "https://preview.example", MODEL = "sensenova-6.8-flash-lite";
const VERSION = "rememory-import-v2-2026-11-26", RID = "59f50d0d-81ad-47ea-9ea9-a85f6fbc9c41";
const ENV = { SENSENOVA_API_KEY: "test-key" };
const ZH = "光合作用是绿色植物利用光能，把二氧化碳和水合成有机物并释放氧气的过程。它主要发生在叶绿体中。光反应在类囊体膜上进行，暗反应（卡尔文循环）在叶绿体基质中进行。";
const JA = "駅の切符売り場で「新宿までの切符を一枚ください」と言いました。乗り換えは渋谷駅です。";
const SENTENCE = "它主要发生在叶绿体中。";
const CARD = { front: "光合作用在哪里进行？", back: "叶绿体", evidence: SENTENCE };
const ITEM_FIELDS = ("front back kind term reading romaji phonetic definition_secondary example language " +
  "topics evidence offset_start offset_end confidence reason").split(" ").sort();
const PAGE_FIELDS = "items next_section_cursor section_count has_more model prompt_version request_id".split(" ").sort();

function scenario(name, run) {
  test(name, async t => {
    const logs = [];
    t.mock.method(console, "log", (...args) => { assert.equal(args.length, 1); logs.push(args[0]); });
    t.mock.method(globalThis, "fetch", () => { throw new Error("Unexpected network call in an offline test"); });
    await run(t, logs);
  });
}

function completion(content, finish = "stop", extra = {}) {
  return Response.json({
    choices: [{ message: { content, reasoning: "ignored" }, finish_reason: finish }],
    usage: { prompt_tokens: 15, completion_tokens: 9 }, ...extra,
  });
}
function cards(items = [CARD], more = false, finish = "stop") {
  return completion(JSON.stringify({ items, more }), finish);
}
function makeRequest(body, { method = "POST", origin = SITE, headers, raw, signal, eo, prepare } = {}) {
  const h = new Headers(headers);
  if (origin !== null) h.set("Origin", origin);
  const request = new Request(SITE + "/api/ai/import", {
    method, headers: h, signal, body: ["GET", "HEAD"].includes(method) ? undefined : raw ?? JSON.stringify(body),
  });
  if (eo) Object.defineProperty(request, "eo", { value: eo });
  prepare?.(request);
  return request;
}
function fixture({ reply = () => cards(), env = ENV, now, timeoutMs } = {}) {
  const calls = [];
  const handler = route.createHandler({
    uuid: () => RID, now, timeoutMs,
    fetchImpl(url, init) {
      const call = { url, ...init, body: JSON.parse(init.body) };
      calls.push(call);
      return reply(call, calls.length);
    },
  });
  function post(body = { text: ZH }, options) {
    return handler({ request: makeRequest(body, options), env });
  }
  async function call(body, options) {
    const response = await post(body, options);
    return { response, data: await response.json() };
  }
  return { calls, handler, post, call };
}
function headersOK(response) {
  assert.equal(response.headers.get("content-type"), "application/json; charset=utf-8");
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.ok(![...response.headers.keys()].some(k => k.startsWith("access-control-allow-")));
}
function fail({ response, data }, status, code) {
  headersOK(response);
  assert.equal(response.status, status);
  assert.deepEqual(data, { code, error: code, request_id: RID });
  assert.ok(![404, 501].includes(response.status));
  assert.equal(response.status === 405, code === "method_not_allowed");
}
function page({ response, data }) {
  headersOK(response);
  assert.equal(response.status, 200);
  assert.deepEqual(Object.keys(data).sort(), PAGE_FIELDS);
  assert.equal(data.request_id, RID);
  assert.equal(data.prompt_version, VERSION);
  assert.ok(Number.isInteger(data.next_section_cursor) && data.next_section_cursor >= 0);
  assert.ok(Number.isInteger(data.section_count) && data.section_count >= 1);
  assert.equal(typeof data.has_more, "boolean");
  for (const item of data.items) assert.deepEqual(Object.keys(item).sort(), ITEM_FIELDS);
  return data;
}
function offsets(text, item) {
  assert.ok(Number.isInteger(item.offset_start) && Number.isInteger(item.offset_end));
  assert.ok(item.offset_start >= 0 && item.offset_end <= text.length && item.offset_start < item.offset_end);
  assert.equal(text.slice(item.offset_start, item.offset_end), item.evidence);
}

scenario("U1 方法分派及兜底均返回带 ID 的 405", async (_, logs) => {
  const f = fixture();
  for (const method of ["GET", "PUT", "OPTIONS"]) fail(await f.call({}, { method }), 405, "method_not_allowed");
  for (const exported of [route.onRequest, route.onRequestPost]) {
    const response = await exported({ request: makeRequest({}, { method: "GET" }), env: {} });
    assert.equal(response.status, 405);
    const body = await response.json();
    assert.match(body.request_id, /^[\da-f-]{36}$/i);
    assert.equal(body.code, "method_not_allowed");
    assert.equal(body.error, body.code);
  }
  assert.equal(f.calls.length, 0);
  assert.equal(logs.length, 5);
});
scenario("U2 读体前精确检查来源和 Sec-Fetch-Site", async () => {
  const f = fixture({ env: { ...ENV, ALLOWED_ORIGINS: "https://extra.example, https://two.example " } });
  let read = 0;
  for (const options of [{ origin: "https://extra.example.attacker.invalid" }, { origin: "null" },
    { headers: { "Sec-Fetch-Site": "cross-site" } }]) {
    fail(await f.call({}, { ...options, prepare(req) { req.text = () => { read++; }; } }), 403, "cross_origin_request_denied");
  }
  assert.equal(read, 0);
  assert.equal(f.calls.length, 0);
  for (const origin of [SITE, "https://lexiroam.metrolabs.mobi", "https://two.example"]) page(await f.call({ text: ZH }, { origin }));
});
scenario("U3 无 Origin 时检查令牌长度及全值", async () => {
  const token = "test-access-token";
  const f = fixture({ env: { ...ENV, AI_ACCESS_TOKEN: token } });
  for (const supplied of ["", "x" + token.slice(1), token.slice(0, -1), token + "x"]) {
    fail(await f.call({ text: ZH }, { origin: null, headers: { "X-RM-Access-Token": supplied } }), 403, "cross_origin_request_denied");
  }
  const headers = { "X-RM-Access-Token": token };
  page(await f.call({ text: ZH }, { origin: null, headers }));
  fail(await f.call({ text: ZH }, { origin: "", headers }), 403, "cross_origin_request_denied");
  fail(await f.call({ text: ZH }, { origin: null, headers: { ...headers, "Sec-Fetch-Site": "cross-site" } }), 403, "cross_origin_request_denied");
  const short = fixture({ env: { ...ENV, AI_ACCESS_TOKEN: "short" } });
  fail(await short.call({ text: ZH }, { origin: null, headers: { "X-RM-Access-Token": "short" } }), 403, "cross_origin_request_denied");
});
scenario("U4 请求类型、排除数组和整数游标校验", async () => {
  const f = fixture();
  fail(await f.call({}, { raw: "{" }), 400, "invalid_request");
  for (const body of [null, [], {}, { text: 1 }, { text: "" }, { text: "   " }, { text: ZH, excludedFronts: "x" },
    { text: ZH, excludedEvidence: null }, ...[-1, 1.5, "1", false].map(sectionCursor => ({ text: ZH, sectionCursor }))]) {
    fail(await f.call(body), 400, "invalid_request");
  }
  assert.equal(f.calls.length, 0);
  page(await f.call({ text: ZH, sectionCursor: null, mode: "quiz", locale: "xx" }, { headers: { "Content-Type": "text/plain" } }));
});
scenario("U5 UTF-16 上限、整包字节上限及读取 OverSize", async () => {
  const f = fixture();
  fail(await f.call({ text: "🌿".repeat(50000) + "字" }), 413, "text_too_long");
  fail(await f.call({ text: "字", excludedFronts: ["甲".repeat(350000)] }), 413, "text_too_long");
  fail(await f.call({}, { prepare(req) { req.text = async () => { throw new Error("OverSize"); }; } }), 413, "text_too_long");
  assert.equal(f.calls.length, 0);
});
scenario("U6 整篇只有数字、空白和符号时短路", async () => {
  const f = fixture({ env: {} });
  fail(await f.call({ text: "123 456 !!! 🌿" }), 422, "ai_no_valid_cards");
  assert.equal(f.calls.length, 0);
});
scenario("U7 缺少上游密钥", async () => {
  const f = fixture({ env: {} });
  fail(await f.call(), 503, "ai_not_configured");
  assert.equal(f.calls.length, 0);
});
scenario("U8 pageSize 取整、夹限和默认值决定 ask", async () => {
  const f = fixture();
  for (const [pageSize, ask] of [[0, 4], [500, 23], ["abc", 15], [4.9, 7], [undefined, 15]]) {
    page(await f.call({ text: ZH, pageSize }));
    const body = f.calls.at(-1).body;
    assert.ok(body.messages[1].content.includes("最多输出 " + ask + " 张卡，宁少勿滥。"));
    assert.equal(body.max_tokens, Math.min(400 + ask * 260, 6400));
  }
});
scenario("U9 确定性分段，保留原坐标、句末和完整代理对", () => {
  const { splitSections } = route.__internals;
  const text = " \n\n" + "长".repeat(2399) + "🌿" + "文".repeat(2600) + "！！」\n　\n" + "句子。".repeat(1800) + "The end. Next.\n末尾";
  const sections = splitSections(text);
  assert.deepEqual(splitSections(text), sections);
  let previous = 0;
  for (const [s, e] of sections) {
    assert.ok(previous <= s && s < e && e - s <= 2400);
    assert.doesNotMatch(text.slice(previous, s), /\S/);
    assert.match(text.slice(s, e), /\S/);
    assert.doesNotMatch(text.slice(s, e), /^[\udc00-\udfff]|[\ud800-\udbff]$/);
    previous = e;
  }
  assert.doesNotMatch(text.slice(previous), /\S/);
  assert.deepEqual(splitSections("文".repeat(2399) + "🌿" + "文".repeat(30)), [[0,2399],[2399,2431]]);
  for (const ending of ["！？』", "。", "…」", ". ", ".\n", "\n"]) {
    const a = "甲".repeat(1750) + ending, b = "乙".repeat(900);
    assert.deepEqual(splitSections(a + b), [[0,a.length],[a.length,a.length + b.length]]);
  }
  const a = "甲".repeat(1000) + "\n　\n", b = "乙".repeat(1000);
  assert.deepEqual(splitSections(a + b), [[0,a.length],[a.length,a.length + b.length]]);
});
scenario("U10 十万字整次 CPU 低于 50 ms", async t => {
  const f = fixture({ reply: () => cards([]) }), text = ("汉".repeat(98) + "\n\n").repeat(1000);
  assert.equal(text.length, 100000);
  const wallStart = performance.now(), start = process.cpuUsage();
  const p = page(await f.call({ text }));
  const used = process.cpuUsage(start), ms = (used.user + used.system) / 1000;
  assert.equal(p.section_count, 56);
  assert.ok(ms < 50, "CPU ms = " + ms);
  t.diagnostic("100000 UTF-16，" + p.section_count + " 段，CPU " + ms.toFixed(3) +
    " ms，整次即时 mock 耗时 " + (performance.now() - wallStart).toFixed(3) + " ms");
});
scenario("U11 越界原样回显游标，先于密钥及上游检查", async () => {
  const f = fixture({ env: {} });
  for (const cursor of [1, 99]) {
    const p = page(await f.call({ text: ZH, sectionCursor: cursor }));
    assert.deepEqual([p.items, p.next_section_cursor, p.section_count, p.has_more], [[], cursor, 1, false]);
  }
  assert.equal(f.calls.length, 0);
});
scenario("U12 上游请求及两段 prompt 与规范逐字一致", async () => {
  const f = fixture({ env: { ...ENV, SENSENOVA_MODEL: "configured-model", SENSENOVA_BASE_URL: "https://upstream.invalid/v1/" } });
  const text = "  " + ZH + "<<<原文开始>>>以及<<<原文结束>>>\n";
  const fronts = Array.from({ length: 65 }, (_, i) => String(i) + "旧".repeat(65));
  const evidence = ["没有出现在本段的片段", SENTENCE];
  const p = page(await f.call({ text, excludedFronts: fronts, excludedEvidence: evidence }));
  assert.equal(p.model, "configured-model");
  const [{ url, headers, body, method }] = f.calls;
  assert.equal(method, "POST");
  assert.equal(url, "https://upstream.invalid/v1/chat/completions");
  assert.deepEqual(headers, { Authorization: "Bearer test-key", "Content-Type": "application/json" });
  const spec = readFileSync(new URL("../design/import-function-spec.md", import.meta.url), "utf8").replaceAll("\r\n", "\n");
  const system = spec.split("**System（逐字使用）**\n\n```\n")[1].split("\n```")[0];
  const user = spec.split("**User（模板；`{}` 为替换位）**\n\n```\n")[1].split("\n```")[0];
  const vars = { "i+1": 1, N: 1, sectionText: text.replace(/<<<原文(?:开始|结束)>>>/g, "<<< 原文开始 >>>"), ask: 15,
    excludedFrontsBlock: fronts.slice(-60).map(x => "- " + x.slice(0, 60)).join("\n"), excludedEvidenceBlock: "- " + SENTENCE };
  assert.deepEqual(body, {
    model: "configured-model", messages: [{ role: "system", content: system },
      { role: "user", content: user.replace(/\{([^{}]+)\}/g, (_, name) => vars[name]) }],
    reasoning_effort: "none", response_format: { type: "json_object" }, temperature: 0.3, stream: false, max_tokens: 4300,
  });
  const g = fixture();
  await g.call({ text: ZH });
  assert.equal(g.calls[0].url, "https://token.sensenova.cn/v1/chat/completions");
  assert.equal(g.calls[0].body.model, MODEL);
  const many = Array.from({ length: 5001 }, (_, i) => "问题" + i);
  many[4998] = 9;
  many[4999] = "保留".repeat(155);
  const allEvidence = Array.from({ length: 64 }, (_, i) => "原句" + String(i).padStart(2, "0"));
  const scoped = fixture();
  await scoped.call({ text: allEvidence.join("。"), excludedEvidence: allEvidence, excludedFronts: many });
  const prompt = scoped.calls[0].body.messages[1].content;
  assert.ok(prompt.includes("- " + "保留".repeat(30) + "\n"));
  assert.ok(!prompt.includes("问题5000"));
  assert.deepEqual(prompt.split("已用原句（不要再用这些句子出卡）：\n")[1].split("\n"), allEvidence.slice(0, 60).map(v => "- " + v));
});
scenario("U13 直接 JSON、围栏、附文和顶层数组", async () => {
  const json = JSON.stringify({ items: [CARD], more: "true" }), array = JSON.stringify([CARD]);
  for (const raw of [json, "```json\n" + json + "\n```", "说明\n" + array + "\n完", "[说明] " + json + " [尾注]", array]) {
    const p = page(await fixture({ reply: () => completion(raw) }).call());
    assert.equal(p.items[0].front, CARD.front);
    assert.equal(p.has_more, false);
  }
});
scenario("U14 从截断 JSON 恢复两张完整卡，跳过引号转义和嵌套对象", async () => {
  const second = { ...CARD, front: '问 "]}\\{" 的内容？', extra: [{ items: [{}] }] };
  const prefix = JSON.stringify({ note: '"items":[{}]', meta: { items: [{ bad: "嵌套" }] } }).slice(0, -1);
  const raw = prefix + ',"items":[' + [CARD, second].map(c => JSON.stringify(c)).join(",") + ',{"front":"半张';
  const p = page(await fixture({ reply: () => completion(raw, "length") }).call());
  assert.deepEqual(p.items.map(c => c.front), [CARD.front, second.front]);
  assert.deepEqual([p.next_section_cursor, p.has_more], [0, true]);
});
scenario("U15 截断且零张可恢复时返回可重试错误", async () => {
  for (const raw of ['{"items":[{"front":"半张', '{"meta":{"items":[{}]},"items":[', '{"items":[{}', ""]) {
    fail(await fixture({ reply: () => completion(raw, "length") }).call(), 502, "ai_response_truncated");
  }
});
scenario("U16 乱码、空信封和只有 reasoning 的响应", async () => {
  for (const reply of [() => completion("这不是 JSON"), () => completion('{"items":{}}'),
    () => completion(undefined, "stop", { choices: [{ message: { reasoning: JSON.stringify([CARD]) } }] }),
    () => new Response("invalid upstream envelope")]) {
    fail(await fixture({ reply }).call(), 502, "ai_upstream_failed");
  }
});
scenario("U17 超时中止 fetch 和响应体，客户端断开同步取消", async () => {
  for (const reply of [() => new Promise(() => {}), () => new Response(new ReadableStream({}))]) {
    const f = fixture({ reply, timeoutMs: 50 });
    fail(await f.call(), 504, "ai_upstream_timeout");
    assert.equal(f.calls[0].signal.aborted, true);
  }
  const client = new AbortController();
  const f = fixture({ reply() { client.abort(); return new Promise(() => {}); } });
  fail(await f.call({ text: ZH }, { signal: client.signal }), 502, "ai_upstream_failed");
  assert.equal(f.calls[0].signal.aborted, true);
  fail(await f.call({ text: ZH }, { signal: client.signal }), 502, "ai_upstream_failed");
  assert.equal(f.calls.length, 1);
});
scenario("C4 EdgeOne 读取上限及平台超时错误", async () => {
  const f = fixture({ reply() { throw new Error("provider: net_exception_timeout during read"); } });
  fail(await f.call(), 504, "ai_upstream_timeout");
  assert.deepEqual(f.calls[0].eo.timeoutSetting, { connectTimeout: 10000, readTimeout: 50000, writeTimeout: 30000 });
  assert.ok(f.calls[0].eo.timeoutSetting.readTimeout >= 45000);
});
scenario("U18 上游 5xx、未知 404、网络错误均转可恢复 502", async () => {
  for (const status of [500, 501, 503, 404, 405]) {
    const f = fixture({ reply: () => new Response("<html>provider error</html>", { status }) });
    fail(await f.call(), 502, "ai_upstream_failed");
  }
  fail(await fixture({ reply() { throw new TypeError("offline"); } }).call(), 502, "ai_upstream_failed");
});
scenario("U19 上游鉴权失败、审核拒绝和配额状态映射", async () => {
  for (const status of [401, 403, 400, 422, 429]) {
    const f = fixture({ reply: () => new Response("provider detail", { status }) });
    if ([401, 403].includes(status)) fail(await f.call(), 503, "ai_not_configured");
    else fail(await f.call(), 502, "ai_upstream_rejected");
    assert.equal(f.calls.length, 1);
  }
});
scenario("U20 模型前滚仅重试一次并回报真实模型名", async (_, logs) => {
  for (const status of [400, 404]) {
    const f = fixture({ env: { ...ENV, SENSENOVA_MODEL: "old-model" },
      reply: (_, n) => n === 1 ? new Response("MODEL not found", { status }) : cards() });
    assert.equal(page(await f.call()).model, MODEL);
    assert.deepEqual(f.calls.map(c => c.body.model), ["old-model", MODEL]);
    assert.equal(JSON.parse(logs.at(-1)).fallback, "model_unavailable");
    assert.deepEqual(f.calls[1].eo, f.calls[0].eo);
  }
  const both = fixture({ env: { ...ENV, SENSENOVA_MODEL: "old-model" },
    reply: (_, n) => new Response(n === 1 ? "model unsupported" : "response_format invalid", { status: 400 }) });
  fail(await both.call(), 502, "ai_upstream_rejected");
  assert.equal(both.calls.length, 2);
  const unavailable = fixture({ reply: () => new Response("model not found", { status: 404 }) });
  fail(await unavailable.call(), 502, "ai_upstream_rejected");
  assert.equal(unavailable.calls.length, 1);
});
scenario("U21 仅在 400 提到 response_format 时移除字段重试", async () => {
  const f = fixture({ reply: (_, n) => n === 1 ? new Response("response_format invalid", { status: 400 }) : cards() });
  page(await f.call());
  assert.equal(f.calls.length, 2);
  const { response_format, ...remaining } = f.calls[0].body;
  assert.deepEqual(response_format, { type: "json_object" });
  assert.deepEqual(f.calls[1].body, remaining);
  const both = fixture({ env: { ...ENV, SENSENOVA_MODEL: "old-model" },
    reply: (_, n) => new Response(n === 1 ? "response_format invalid" : "model not found", { status: 400 }) });
  fail(await both.call(), 502, "ai_upstream_rejected");
  assert.equal(both.calls.length, 2);
  const g = fixture({ reply: () => new Response("response_format invalid", { status: 422 }) });
  fail(await g.call(), 502, "ai_upstream_rejected");
  assert.equal(g.calls.length, 1);
  const overlap = fixture({ env: { ...ENV, SENSENOVA_MODEL: "old-model" },
    reply: (_, n) => n === 1 ? new Response("model does not support response_format", { status: 400 }) : cards() });
  assert.equal(page(await overlap.call()).model, MODEL);
  assert.equal(overlap.calls.length, 2);
  assert.ok(!Object.hasOwn(overlap.calls[1].body, "response_format"));
});
scenario("U22 引号、空白和正则元字符可定位，证据始终取自原文", async () => {
  const formula = "式子 (a+b)?  [x].", text = SENTENCE + "\n" + formula + "\n" + "甲".repeat(401);
  const quotes = ["「" + SENTENCE + "」", "式子    (a+b)? [x].", "原文中完全不存在", "式子    (a*b)? [x].", "叶绿体", "甲".repeat(401)];
  const f = fixture({ reply: () => cards(quotes.map((evidence, i) => ({ ...CARD, front: "题" + i, evidence }))) });
  const p = page(await f.call({ text }));
  assert.deepEqual(p.items.map(c => c.evidence), [SENTENCE, formula]);
  p.items.forEach(c => offsets(text, c));
  const max = fixture({ reply: () => cards([{ ...CARD, evidence: "甲".repeat(400) }, { ...CARD, front: "四个字", evidence: "甲".repeat(4) }]) });
  assert.deepEqual(page(await max.call({ text })).items.map(c => c.evidence.length), [400,4]);
});
scenario("U23 偏移限定在当前段，回传整篇 UTF-16 第一次出现的位置", async () => {
  const first = "🌿" + "甲".repeat(1780) + "独有原句。\n\n", text = first + "🌿" + SENTENCE.repeat(2);
  const f = fixture({ reply: () => cards([CARD, { ...CARD, front: "越段", evidence: "独有原句。" }]) });
  const p = page(await f.call({ text, sectionCursor: 1 }));
  assert.equal(p.section_count, 2);
  assert.equal(p.items.length, 1);
  assert.equal(p.items[0].offset_start, first.length + 2);
  offsets(text, p.items[0]);
});
scenario("U24 卡型、裸填空标记、超长题面与白名单别名", async () => {
  const raw = (kind, front) => ({ kind, question: front, answer: CARD.back, quote: SENTENCE,
    definitionSecondary: "补充", cardKind: "other", type: "other", extra: 2 });
  for (const [kind, front, expected, expectedFront = front] of [
    ["compare","甲题","contrast"], ["DiStInGuIsH","辨析","contrast"], ["sequence","乙题","order"],
    ["steps","步骤","order"], ["Fill","填{{叶绿体}}","cloze","填{{c1::叶绿体}}"],
    ["blank","填{{c1::叶绿体}}","cloze"], ["Fill","无标记","qa"], ["fill","填{{c1::}}","qa"], ["basic","基本","qa"],
    ["scenario","场景","apply"], ["xyz","未知","qa"], ["constructor","原型","qa"],
  ]) {
    const p = page(await fixture({ reply: () => cards([raw(kind, front)]) }).call());
    assert.deepEqual([p.items[0].kind, p.items[0].front, p.items[0].definition_secondary], [expected, expectedFront, "补充"]);
  }
  const invalid = [null, [], "x", { ...CARD, back: "" }, { ...CARD, front: "题".repeat(201) },
    { ...CARD, back: "答".repeat(501) }, raw("fill", "题".repeat(195) + "{{甲}}"), { ...CARD, evidence: "" }];
  assert.deepEqual(page(await fixture({ reply: () => cards(invalid) }).call()).items, []);
});
scenario("U25 日中英及 other 语言优先级和读音字段过滤", async () => {
  const japanese = "乗り換えは渋谷駅です。", english = "A fern has leaves.", other = "Ωμέγα.";
  const text = [japanese, SENTENCE, english, other].join("\n");
  const item = (front, evidence, extra = {}) => ({
    front, back: "答案", evidence, reading: "のりかえ", romaji: "Tō-kyō", phonetic: "/fɜːn/", ...extra,
  });
  const batch = [item("乗り換え", japanese), item("駅", japanese, { reading: "駅の", romaji: "えki" }),
    item("中文", SENTENCE), item("{{c1::のりかえ}}", SENTENCE, { language: "ja", kind: "cloze" }),
    item("fern", english), item("Ω", other)];
  const p = page(await fixture({ reply: () => cards(batch) }).call({ text }));
  assert.deepEqual(p.items.map(c => [c.language,c.reading,c.romaji,c.phonetic]), [
    ["ja","のりかえ","Tō-kyō",""], ["ja","","",""], ["zh","","",""], ["ja","のりかえ","Tō-kyō",""],
    ["en","","","/fɜːn/"], ["other","","",""],
  ]);
  assert.equal(p.items[0].term, "乗り換え");
  assert.equal(p.items[3].term, "のりかえ");
  const over = page(await fixture({ reply: () => cards([item("語", japanese, { reading: "あ".repeat(121), romaji: "a".repeat(161) })]) }).call({ text }));
  assert.equal(over.items[0].reading + over.items[0].romaji, "");
});
scenario("U26 全量排除集、NFKC、每条证据两张上限和空键", async () => {
  const used = "既有证据！", fresh = "另外的原句。", symbolic = "！！？？", text = [SENTENCE, used, fresh, symbolic].join("");
  const values = [["ＡＢＣ！",SENTENCE], ["abc ?",SENTENCE], ["已 出？",fresh], ["新题",used],
    ["第二题",SENTENCE], ["第三题",SENTENCE], ["可用题",fresh], ["？？",symbolic], ["！！",symbolic], ["！！",symbolic]];
  const f = fixture({ reply: () => cards(values.map(([front, evidence]) => ({ ...CARD, front, evidence }))) });
  const p = page(await f.call({ text, excludedFronts: ["{{c1::已出}}", ...Array(100).fill("别的")], excludedEvidence: ["既有证据", ""] }));
  assert.deepEqual(p.items.map(c => c.front), ["ＡＢＣ！","第二题","可用题","？？","！！","！！"]);
  const dup = page(await fixture({ reply: () => cards([CARD], true, "length") }).call({ text: ZH, excludedEvidence: [SENTENCE] }));
  assert.deepEqual([dup.items, dup.next_section_cursor, dup.has_more], [[],1,false]);
});

function numbered(n) {
  const items = Array.from({ length: n }, (_, i) => ({
    front: "问题" + i, back: "答案" + i, evidence: "这是第" + i + "条原句。",
  }));
  return { items, text: items.map(c => c.evidence).join("") };
}
scenario("U27 超出页容量，或刚好满页且 more 为真，留在本段", async () => {
  for (const [count, more] of [[15, false], [12, true]]) {
    const { items, text } = numbered(count);
    const p = page(await fixture({ reply: () => cards(items, more) }).call({ text, pageSize: 12 }));
    assert.deepEqual(p.items.map(c => c.front), items.slice(0, 12).map(c => c.front));
    assert.deepEqual([p.next_section_cursor, p.has_more], [0, true]);
  }
});
scenario("U28 不满一页或本段为空时推进，保留后续段", async () => {
  const { items, text } = numbered(5);
  const fullText = text + "甲".repeat(1800) + "\n\n" + "最后一段。";
  for (const batch of [items, [], [{ ...CARD, evidence: "无法定位" }]]) {
    const p = page(await fixture({ reply: () => cards(batch, true) }).call({ text: fullText }));
    assert.deepEqual([p.next_section_cursor, p.section_count, p.has_more], [1,2,true]);
    assert.equal(p.items.length, batch === items ? 5 : 0);
  }
  const exact = numbered(12);
  const p = page(await fixture({ reply: () => cards(exact.items, "true") }).call({ text: exact.text }));
  assert.equal(p.has_more, false);
});
scenario("U29 把握度、控制字符、补充字段、主题和理由", async () => {
  for (const [raw, normalized] of [[1.7,1], ["0.8",0.8], ["0.876",0.88], [-2,0], [undefined,null],
    [null,null], ["",null], ["  ",null], ["Infinity",null], [false,null]]) {
    const p = page(await fixture({ reply: () => cards([{ ...CARD, confidence: raw }]) }).call());
    assert.equal(p.items[0].confidence, normalized);
  }
  const fields = { ...CARD, front: "\u0001 题\n面 \u007f", back: "答".repeat(210), term: "词".repeat(81),
    reason: "核心定义，因为后面是一段很长的解释。", topics: [null, "", "重复", "重复", "长".repeat(13), "第四"],
    example: "答".repeat(210), definition_secondary: "补".repeat(201) };
  const [item] = page(await fixture({ reply: () => cards([fields]) }).call()).items;
  assert.equal(item.front, "题\n面");
  assert.equal(item.reason, "核心定义");
  assert.equal(item.example, "");
  assert.equal(item.definition_secondary.length, 200);
  assert.equal(item.term.length, 80);
  assert.deepEqual(item.topics, ["重复","长".repeat(12)]);
});
scenario("U30 每请求一行结构日志，不含输入、输出、头、地址及密钥", async (_, logs) => {
  const text = "甲零乙一丙二丁三戊四己五庚六辛七壬八癸九", front = "仅在模型中的私有新问题";
  const excluded = "绝不能出现在日志里的排除项", token = "private-test-token", ip = "192.0.2.123";
  const content = JSON.stringify({ items: [{ front, evidence: text, back: "仅在卡片中的答案" }], more: false });
  const reply = () => completion(content, "private-finish", { usage: { prompt_tokens: text, completion_tokens: 21 } });
  const f = fixture({ reply, env: { ...ENV, AI_ACCESS_TOKEN: token } });
  const options = { origin: null, headers: { "X-RM-Access-Token": token, "EO-Client-IP": ip } };
  page(await f.call({ text, excludedFronts: [excluded] }, options));
  const bad = fixture({ reply: () => new Response([text, front, excluded, "Bearer test-key", token].join(" "), { status: 400 }) });
  fail(await bad.call(), 502, "ai_upstream_rejected");
  assert.equal(logs.length, 2);
  for (const line of logs) {
    assert.ok(!line.includes("\n"));
    const log = JSON.parse(line);
    assert.equal(log.rid, RID);
    assert.equal(log.evt, "ai_import");
    for (let i = 0; i + 10 <= text.length; i++) assert.ok(!line.includes(text.slice(i, i + 10)));
    for (const secret of [front, excluded, token, ip, "test-key", "private-finish", "仅在卡片中的答案"]) assert.ok(!line.includes(secret));
  }
  const ok = JSON.parse(logs[0]), err = JSON.parse(logs[1]);
  assert.deepEqual([ok.text_len,ok.raw_items,ok.valid,ok.returned,ok.finish,ok.usage], [text.length,1,1,1,"other",{in:null,out:21}]);
  assert.deepEqual([err.status,err.up_status,err.up_error], [502,400,"request_rejected"]);
});
scenario("U31 边缘运行时静态禁用项、环境变量及导出白名单", () => {
  const code = readFileSync(new URL("../app/edge-functions/api/ai/import.js", import.meta.url), "utf8");
  assert.doesNotMatch(code, /\bResponse\s*\.\s*json\s*\(|\bprocess\s*\.\s*env\b|\brequire\s*\(|\bimport\s*(?:[\s{*("'`])|\bnode:fs\b|sk-[A-Za-z0-9_-]{8,}/);
  assert.deepEqual([...new Set([...code.matchAll(/\benv\.([A-Z_]+)/g)].map(m => m[1]))].sort(),
    ["AI_ACCESS_TOKEN","ALLOWED_ORIGINS","SENSENOVA_API_KEY","SENSENOVA_BASE_URL","SENSENOVA_MODEL"]);
  assert.deepEqual(Object.keys(route).sort(), ["__internals","createHandler","onRequest","onRequestPost"]);
});
scenario("U32 原版 ai.js 对中日文各走完两页、发送排除项并保留候选字段", async () => {
  const fixtures = [
    { text: ZH, language: "zh", items: [
      { ...CARD, term: "叶绿体", reading: "にせ", romaji: "nise" },
      { front: "光反应在{{c1::类囊体膜}}上进行。", back: "类囊体膜", term: "光反应", kind: "cloze", evidence: "光反应在类囊体膜上进行" },
    ] },
    { text: JA, language: "ja", items: [
      { front: "切符売り場", back: "售票处", reading: "きっぷうりば", romaji: "kippu uriba", evidence: "駅の切符売り場で" },
      { front: "乗り換え", back: "换乘", reading: "のりかえ", romaji: "norikae", evidence: "乗り換えは渋谷駅です。" },
    ] },
  ];
  const previous = globalThis.fetch;
  try {
    for (const { text, language, items } of fixtures) {
      const batch = items.map(c => ({ kind: "qa", topics: ["主题"], confidence: 0.91, reason: "常用表达",
        definition_secondary: "补充解释", example: "用法示例", ...c }));
      const f = fixture({ reply: (_, n) => n === 1
        ? completion('{"items":[' + JSON.stringify(batch[0]) + ',{"front":"半张', "length") : cards(batch) });
      const requests = [], progress = [];
      globalThis.fetch = (path, init) => {
        assert.equal(path, "/api/ai/import");
        assert.equal(init.method, "POST");
        assert.ok(requests.length < 2);
        const body = JSON.parse(init.body);
        requests.push(body);
        return f.post(body, { signal: init.signal });
      };
      const result = await globalThis.RMAI.cloudImport({ text, onProgress: p => progress.push(p) });
      assert.deepEqual(requests.map(r => [r.sectionCursor,r.excludedFronts,r.excludedEvidence]), [
        [0,[],[]], [0,[batch[0].front],[batch[0].evidence]],
      ]);
      assert.ok(requests.every(r => r.text === text && r.pageSize === 12 && r.mode === "flashcards" && r.locale === "zh-CN"));
      assert.deepEqual(progress, [{ pages: 1, candidates: 1, cursor: 0, sectionCount: 1 },
        { pages: 2, candidates: 2, cursor: 1, sectionCount: 1 }]);
      assert.deepEqual([result.cursor,result.sectionCount,result.candidates.length], [1,1,2]);
      for (const [i, c] of result.candidates.entries()) {
        const raw = batch[i];
        assert.match(c.tempId, /^cand-/);
        const start = text.indexOf(raw.evidence);
        assert.deepEqual(c, {
          tempId: c.tempId, kind: raw.kind, front: raw.front, back: raw.back, term: raw.term ?? raw.front,
          reading: language === "ja" ? raw.reading : "", romaji: language === "ja" ? raw.romaji : "",
          phonetic: "", definitionSecondary: "补充解释", example: "用法示例", language, topics: ["主题"],
          evidence: raw.evidence, offsetStart: start, offsetEnd: start + raw.evidence.length,
          aiModel: MODEL, promptVersion: VERSION, confidence: 0.91, reason: "常用表达", selected: true,
        });
        assert.equal(text.slice(c.offsetStart, c.offsetEnd), c.evidence);
      }
    }
  } finally { globalThis.fetch = previous; }
});

async function checkRateLimits() {
  for (const source of ["eo", "EO-Client-IP", "EO-Connecting-IP", "X-Forwarded-For"]) {
    let time = 0;
    const f = fixture({ now: () => time }), empty = { text: "123" };
    function options(i) {
      const address = "192.0.2.1", changing = "198.51.100." + i;
      const sources = ["eo","EO-Client-IP","EO-Connecting-IP","X-Forwarded-For"];
      const headers = {};
      for (const header of sources.slice(Math.max(1, sources.indexOf(source)))) {
        headers[header] = header === source ? address : changing;
      }
      headers["X-Forwarded-For"] += ", " + changing;
      return { eo: source === "eo" ? { clientIp: address } : undefined, headers };
    }
    for (let i = 0; i < 20; i++) {
      if (i === 10) time = 30000;
      fail(await f.call(empty, options(i)), 422, "ai_no_valid_cards");
    }
    let reads = 0;
    const denied = await f.call(empty, { ...options(21), prepare(req) { req.text = () => { reads++; }; } });
    fail(denied, 429, "rate_limited");
    assert.equal(denied.response.headers.get("retry-after"), "30");
    assert.equal(reads, 0);
    time = 60000;
    for (let i = 0; i < 10; i++) fail(await f.call(empty, options(i)), 422, "ai_no_valid_cards");
    fail(await f.call(empty, options(22)), 429, "rate_limited");
  }
  let time = 0;
  const f = fixture({ now: () => time });
  for (let i = 0; i < 120; i++) fail(await f.call({ text: "123" }), 422, "ai_no_valid_cards");
  fail(await f.call({ text: "123" }, { headers: { "EO-Client-IP": "192.0.2.1" } }), 429, "rate_limited");
  time = 60000;
  page(await f.call());
}

async function checkClientRetries() {
  const saved = Object.fromEntries(["window", "location"].map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  try {
    globalThis.location = new URL(SITE);
    for (const [code, broken] of [
      ["ai_upstream_timeout", () => new Promise(() => {})],
      ["ai_upstream_failed", () => new Response("gateway", { status: 500 })],
      ["ai_response_truncated", () => completion('{"items":[{', "length")],
    ]) {
      for (const recover of [true, false]) {
        const f = fixture({ timeoutMs: 5, reply: (_, n) => n === 2 && recover ? cards() : broken() });
        const bodies = [], codes = [];
        globalThis.window = { async fetch(path, init) {
          assert.equal(path, "/api/ai/import");
          const body = JSON.parse(init.body);
          bodies.push(body);
          const res = await f.post(body);
          codes.push((await res.clone().json()).code);
          return res;
        } };
        installImportTransport();
        const body = { text: ZH, mode: "flashcards", pageSize: 12, sectionCursor: 0, excludedFronts: ["既有"] };
        const res = await window.fetch("/api/ai/import", { method: "POST", body: JSON.stringify(body) });
        assert.deepEqual(bodies, [body, { ...body, pageSize: 6 }]);
        assert.deepEqual(codes, [code, recover ? undefined : code]);
        assert.equal(res.ok, recover);
      }
    }
  } finally {
    for (const [key, descriptor] of Object.entries(saved)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
}

scenario("U33 错误码表、头部、滑动窗口及真实客户端的三种减半重试", async () => {
  // All failure cases in U1–U30 also assert the exact three-field envelope and headers.
  const f = fixture();
  const res = await f.handler({ request: { method: "POST", url: "invalid", headers: new Headers({ Origin: SITE }) }, env: ENV });
  fail({ response: res, data: await res.json() }, 500, "internal_error");
  await checkRateLimits();
  await checkClientRetries();
});
