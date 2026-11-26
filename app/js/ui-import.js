const transient = new Set(["ai_upstream_timeout", "ai_upstream_failed", "ai_response_truncated"]);

export const importErrors = {
  ai_not_configured: "AI 拆卡还没有配置好，可以先手动建卡。",
  ai_no_valid_cards: "这段内容里没有找到适合做成卡片的句子，换一段试试。",
  ai_response_incomplete: "有一部分没拆完，已拆出的卡可以先审核。",
  ai_progress_stalled: "有一部分没拆完，已拆出的卡可以先审核。",
  ai_coverage_unverified: "有一部分没拆完，已拆出的卡可以先审核。",
  cross_origin_request_denied: "当前页面地址无法调用拆卡服务，请从正式网址打开。",
  ai_upstream_rejected: "拆卡服务拒绝了这次请求，稍后再试。",
  ai_upstream_timeout: "拆卡服务暂时没有响应，稍后再试。",
  ai_upstream_failed: "拆卡服务暂时没有响应，稍后再试。",
  ai_response_truncated: "拆卡服务暂时没有响应，稍后再试。",
  text_too_long: "文本太长，请分几次导入。",
};

// ai.js owns pagination, mapping, exclusions and the 200-page cap. Adapt only its HTTP boundary.
export function installImportTransport() {
  const fetchNext = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    if (typeof input !== "string" || new URL(input, location.href).href !== new URL("/api/ai/import", location.origin).href ||
        init?.method !== "POST") return fetchNext(input, init);
    const payload = JSON.parse(init.body);
    if (payload.mode !== "flashcards") return fetchNext(input, init);
    async function post(body) {
      try {
        const response = await fetchNext(input, { ...init, body: JSON.stringify(body) });
        if ([404, 405, 501].includes(response.status) || (response.ok && response.headers.get("content-type")?.includes("text/html"))) {
          return Response.json({ code: "ai_not_configured" }, { status:503 });
        }
        return response;
      } catch (err) {
        if (init.signal?.aborted || err.name === "AbortError") throw err;
        return Response.json({ code:"ai_upstream_failed" }, {status:503});
      }
    }
    const first = await post(payload);
    if (first.ok || init.signal?.aborted) return first;
    const error = await first.clone().json().catch(() => ({}));
    return transient.has(error.code || error.error) ? post({ ...payload, pageSize: Math.max(1, Math.floor(payload.pageSize / 2)) }) : first;
  };
}
