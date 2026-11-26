/* RE:MEMORY smart import.
   Cloud path talks to the project's own AI route (same contract as the
   previous version): POST /api/ai/import, paginated by section cursor,
   with excluded fronts/evidence so resumed runs never regenerate cards.
   Local path is an offline fallback: line-pair parsing only (no bundled
   dictionaries or word packs).
*/
(function (global) {
  "use strict";

  const ENDPOINT = "/api/ai/import";
  const PAGE_SIZE = 12;
  const MAX_PAGES = 200;

  function uid(prefix) {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
  }

  function inferLanguage(text) {
    if (/[\u3040-\u30ff]/.test(text)) return "ja";
    if (/[\u3400-\u9fff]/.test(text)) return "zh";
    if (/[A-Za-z]/.test(text)) return "en";
    return "other";
  }

  function mapItem(item, ctx) {
    const front = item.front ?? item.question ?? item.term ?? "";
    const back = item.back ?? item.answer ?? item.definition ?? "";
    if (!front || !back) return null;
    return {
      tempId: uid("cand"),
      kind: item.kind ?? item.cardKind ?? item.type ?? "qa",
      front: String(front),
      back: String(back),
      term: item.term ?? (item.language === "ja" || ctx.language === "ja" ? String(front) : ""),
      reading: item.reading ?? "",
      romaji: item.romaji ?? "",
      phonetic: item.phonetic ?? "",
      definitionSecondary: item.definitionSecondary ?? item.definition_secondary ?? "",
      example: item.example ?? "",
      language: item.language ?? ctx.language,
      topics: Array.isArray(item.topics) ? item.topics.slice(0, 3) : [],
      evidence: item.evidence ?? item.quote ?? "",
      offsetStart: typeof item.offsetStart === "number" ? item.offsetStart : (item.offset_start ?? null),
      offsetEnd: typeof item.offsetEnd === "number" ? item.offsetEnd : (item.offset_end ?? null),
      aiModel: ctx.model || "",
      promptVersion: ctx.promptVersion || "",
      confidence: typeof item.confidence === "number" ? item.confidence : null,
      reason: item.reason ?? "AI 生成",
      selected: true,
    };
  }

  /* Paginated cloud generation. onProgress({pages, candidates, cursor, sectionCount}).
     resume: {cursor, candidates} to continue an interrupted run. */
  async function cloudImport({ text, onProgress, signal, resume }) {
    const language = inferLanguage(text);
    let cursor = resume ? resume.cursor || 0 : 0;
    const candidates = resume ? resume.candidates : [];
    const seenFronts = new Set(candidates.map((c) => c.front));
    let sectionCount = 0;
    let pages = 0;
    let emptyPages = 0;

    while (pages < MAX_PAGES) {
      const res = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          excludedFronts: candidates.map((c) => c.front),
          excludedEvidence: candidates.map((c) => c.evidence).filter(Boolean),
          pageSize: PAGE_SIZE,
          sectionCursor: cursor,
          mode: "flashcards",
          locale: "zh-CN",
        }),
        signal,
      });
      if (!res.ok) {
        let code = `http_${res.status}`;
        try {
          const err = await res.json();
          if (err && (err.code || err.error)) code = err.code || err.error;
        } catch (_) { /* keep http code */ }
        const e = new Error(code);
        e.code = code;
        throw e;
      }
      const payload = await res.json();
      const ctx = { language, model: payload.model || "", promptVersion: payload.prompt_version || "" };
      let added = 0;
      for (const item of payload.items || []) {
        const cand = mapItem(item, ctx);
        if (cand && !seenFronts.has(cand.front)) {
          seenFronts.add(cand.front);
          candidates.push(cand);
          added += 1;
        }
      }
      pages += 1;
      const nextCursor = Number(payload.next_section_cursor);
      if (Number.isFinite(nextCursor)) cursor = Math.max(cursor, nextCursor);
      const sc = Number(payload.section_count);
      if (Number.isFinite(sc) && sc > 0) sectionCount = sc;
      emptyPages = added === 0 ? emptyPages + 1 : 0;
      if (onProgress) onProgress({ pages, candidates: candidates.length, cursor, sectionCount });
      if (!payload.has_more || emptyPages >= 2) break;
    }
    return { candidates, cursor, sectionCount };
  }

  /* ---- Local offline fallback ---- */

  function localParse(text) {
    const out = [];
    const seen = new Set();
    for (const rawLine of text.split("\n")) {
      const line = rawLine.trim();
      if (!line) continue;
      const parts = line.split(/\t|=>|->|[|｜]/).map((p) => p.trim()).filter(Boolean);
      if (parts.length < 2) continue;
      const kanaPart = parts.find((p) => /[\u3040-\u30ff]/.test(p));
      const termPart = kanaPart || parts[0];
      const found = null;
      const back = parts.find((p) => p !== termPart) || "";
      const front = found ? found.term || termPart : termPart;
      if (seen.has(front)) continue;
      seen.add(front);
      out.push({
        tempId: uid("cand"),
        kind: "qa",
        front,
        back: found ? found.definition || back : back,
        term: front,
        reading: found ? found.reading || "" : "",
        romaji: found ? found.romaji || "" : "",
        phonetic: "",
        definitionSecondary: found ? found.definitionSecondary || "" : "",
        example: found ? found.example || "" : "",
        language: /[\u3040-\u30ff]/.test(front) ? "ja" : inferLanguage(line),
        topics: [],
        evidence: line,
        offsetStart: null,
        offsetEnd: null,
        aiModel: "",
        promptVersion: "",
        confidence: found ? 0.99 : 0.8,
        reason: found ? "词典匹配" : "双栏内容",
        selected: true,
      });
    }
    return out;
  }

  const api = { cloudImport, localParse, inferLanguage, uid };
  global.RMAI = api;
})(typeof window !== "undefined" ? window : globalThis);
