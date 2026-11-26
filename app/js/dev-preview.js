// Independent, transient visual fixture. Never persist it to either IndexedDB database.
export function previewLibrary(engine) {
  const day = 86400000, now = Date.now();
  const books = [
    ["溪流观察手记", "水文", "zh", [
      ["一条河流的水位每天都可能变化。","水位描述河流的什么？","水面相对于基准面的高度。","qa"],
      ["流量指单位时间通过河流横断面的水量。","怎样定义河流的流量？","单位时间通过横断面的水量。","qa"],
      ["河床较窄时，相同的流量常对应较快的流速。","河床变窄，流速通常如何变化？","在流量相同时，流速升高。","apply"],
      ["测量前先固定标尺，再连续读取水位。","记录水位的两个步骤是什么？","先固定标尺，再连续读数。","order"],
    ]],
    ["和纸工房笔记", "日语工艺词", "ja", [
      ["紙をすく工程では、繊維を水に散らす。","「紙をすく」描述哪一道工序？","抄纸，让分散在水中的纤维成形。","contrast","かみをすく","kami o suku"],
      ["紙を干す工程では、濡れた紙を板に張る。","「紙を干す」描述哪一道工序？","晾纸，将湿纸贴在板上干燥。","contrast","かみをほす","kami o hosu"],
      ["和紙には長い繊維が使われる。","和紙には{{長い繊維}}が使われる。","长纤维。","cloze","ながいせんい","nagai sen'i"],
      ["楮の皮は和紙の材料になる。","「楮」的哪一部分可用来造纸？","楮的树皮。","qa","こうぞ","kōzo"],
    ]],
    ["印相室记录", "银盐摄影", "zh", [
      ["放大机把底片上的影像投射到相纸上。","放大机如何把影像转移到相纸？","把底片上的影像投射到相纸上。","qa"],
      ["试条用不同曝光时长比较画面密度。","印相前做试条的目的是什么？","比较不同曝光时长的画面密度。","apply"],
      ["印相依次经过显影、停显和定影。","印相的三个处理步骤如何排序？","显影、停显、定影。","order"],
      ["定影后需要水洗，去除残留药液。","相纸定影以后为什么水洗？","去除相纸表面残留的药液。","qa"],
    ]],
  ];
  const cards = [], docs = [], events = [];
  books.forEach(([title, topic, language, entries], book) => {
    const midnight = new Date(now).setHours(0,0,0,0);
    const date = midnight - [0, 42, 46][book] * day;
    const sentences = entries.map(r=>r[0]);
    const doc = { id:"preview-doc-" + book, title, text:sentences.slice(0,2).join("") + "\n\n" + sentences.slice(2).join(""), createdAt:date };
    docs.push(doc);
    entries.forEach(([evidence, front, back, kind, reading = "", romaji = ""], i) => {
      const id = "preview-card-" + book + "-" + i;
      const offsetStart = doc.text.indexOf(evidence);
      const history = [
        [[[0,2]], [[0,3]], [], []],
        [[[38,2],[35,1],[0,1]], [[3,4]], [[5,4]], [[7,4]]],
        [[[38,2],[35,1]], [[31,2],[29,1]], [[6,4]], [[4,4]]],
      ][book][i];
      let state = engine.emptyState(history.length ? now - (history[0][0] + 1) * day : date);
      for (const [ago, rating] of history) {
        const ts = ago ? now - ago * day : Math.max(midnight + 10, now - 3600000);
        const after = engine.grade(state, rating, ts);
        events.push({ id:id + "-event-" + ago, cardId:id, sessionId:"preview-" + ago,
          ts, mode:"review", rating, latencyMs:5200, before:state, after });
        state = after;
      }
      cards.push({ id, front, back, kind, reading, romaji, term:"", language, topics:[topic],
        collection:title, sourceDocId:doc.id, sourceType:book === 1 ? "file" : "ai", evidence, offsetStart, offsetEnd:offsetStart+evidence.length,
        interferenceGroup:book === 1 && i < 2 ? "washi-process" : "",
        contrastNote:book === 1 && i < 2 ? "すく是让纸成形，干す是让湿纸变干。" : "",
        status:"active", fsrs:state, createdAt:date + (4-i), updatedAt:now });
    });
  });
  return { cards, docs, events };
}
