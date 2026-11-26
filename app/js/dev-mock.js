// Deterministic local fixtures, loaded only by an explicitly enabled loopback preview.
export const mockTexts = {
  zh: "树叶通过气孔释放水汽。气孔的开闭由保卫细胞调节。\n空气越干燥，水分通常散失得越快。根吸收的水沿木质部向上运输。",
  ja: "木漏れ日は、葉の間から差し込む日の光です。若葉は春に出た新しい葉です。\n紅葉は秋に葉の色が変わることです。落葉は木から葉が落ちることです。",
};
const zhRows = [
  ["树叶通过气孔释放水汽。", "树叶主要通过什么释放水汽？", "气孔。", "气孔", "qa"],
  ["气孔的开闭由保卫细胞调节。", "什么细胞调节气孔开闭？", "保卫细胞。", "气孔", "qa"],
  ["气孔的开闭由保卫细胞调节。", "气孔开闭由哪类细胞调节？", "保卫细胞。", "气孔", "qa"],
  ["空气越干燥，水分通常散失得越快。", "空气变干时，叶片水分散失会怎样变化？", "水分通常散失得更快。", "蒸腾", "apply"],
  ["根吸收的水沿木质部向上运输。", "从根到叶的水沿什么组织运输？", "木质部。", "水分运输", "order"],
];
const jaRows = [
  ["木漏れ日は、葉の間から差し込む日の光です。", "透过叶隙洒下的阳光，用日语怎么说？", "木漏れ日", "树木", "qa", "こもれび", "komorebi"],
  ["若葉は春に出た新しい葉です。", "日语里怎样称呼春天长出的新叶？", "若葉", "季节", "qa", "わかば", "wakaba"],
  ["紅葉は秋に葉の色が変わることです。", "秋天叶片变色，原文用了哪个词？", "紅葉", "季节", "contrast", "こうよう", "kōyō"],
  ["落葉は木から葉が落ちることです。", "原文中「叶子从树上落下」对应哪个词？", "落葉", "树木", "qa", "らくよう", "rakuyō"],
];

function rowsFor(text) {
  const japanese = /[ぁ-ヿ]/.test(text);
  const language = japanese ? "ja" : "zh";
  let rows = (japanese ? jaRows : zhRows).filter(([quote]) => text.includes(quote));
  if (!rows.length) {
    rows = Array.from(text.matchAll(/[^。！？!?\r\n]+[。！？!?]?/gu), ([s]) => s.trim()).filter(Boolean).map((s, i) =>
      [s, "第 " + (i + 1) + " 句记录了什么？", s, "原文摘记", "qa"]);
  }
  return rows.map(([evidence, front, back, topic, kind, reading = "", romaji = ""], i) => {
    const offset = text.indexOf(evidence);
    return {
      front, back, kind, term: japanese ? back : "", language, reading, romaji, phonetic:"",
      definitionSecondary:"", example: japanese ? evidence : "", topics:[topic], evidence,
      offset_start:offset, offset_end:offset + evidence.length, confidence:i === rows.length - 1 ? 0.66 : 0.96 - i * 0.02,
      reason:"原句给出了可以单独回忆的事实。",
    };
  });
}

export function mockPage(body) {
  const items = rowsFor(body.text);
  const size = Math.min(body.pageSize || 12, 3);
  const count = Math.max(1, Math.ceil(items.length / size));
  const cursor = body.sectionCursor || 0;
  const next = Math.min(cursor + 1, count);
  const page = items.slice(cursor * size, next * size).filter(item =>
    !body.excludedFronts.includes(item.front) && !body.excludedEvidence.includes(item.evidence));
  return { items:page, next_section_cursor:next, section_count:count, has_more:next < count,
    model:"local-contract-fixture", prompt_version:"v3-dev" };
}

export function installMock() {
  if (!["localhost","127.0.0.1","[::1]"].includes(location.hostname) ||
      new URLSearchParams(location.search).get("dev") !== "mock") return;
  const nativeFetch = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    if (typeof input !== "string" || new URL(input, location.href).href !== location.origin + "/api/ai/import" || init?.method !== "POST") {
      return nativeFetch(input, init);
    }
    const signal = init.signal;
    signal?.throwIfAborted();
    await new Promise((resolve, reject) => {
      const stop = () => { clearTimeout(id); reject(new DOMException("已停止", "AbortError")); };
      const id = setTimeout(() => { signal?.removeEventListener("abort", stop); resolve(); }, 380);
      signal?.addEventListener("abort", stop, { once:true });
    });
    return Response.json(mockPage(JSON.parse(init.body)));
  };
}

export function previewDraft() {
  const text = mockTexts.zh;
  const candidates = rowsFor(text).map((row, i) => ({
    ...row, tempId:"preview-candidate-" + i, offsetStart:row.offset_start, offsetEnd:row.offset_end,
    selected:row.confidence >= 0.7, aiModel:"local-contract-fixture", promptVersion:"v3-dev",
  }));
  return { id:"smart-import-v2", text, title:"叶片的水分交换", candidates, cursor:1, sectionCount:2, origin:"ai" };
}
