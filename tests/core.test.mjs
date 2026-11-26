import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createMemoryStore } from "../app/js/ui-store.js";
import { sourcePosition } from "../app/js/ui.js";
import { mockPage, mockTexts } from "../app/js/dev-mock.js";

const require = createRequire(import.meta.url);
const core = require("../app/js/engine.js");
core._setFSRS(require("../app/vendor/ts-fsrs.umd.js"));
const engine = core.createEngine({fuzz:false});
const rec = require("../app/js/recommend.js");
require("../app/js/ai.js");
const ai = globalThis.RMAI;
const instant = Date.UTC(2026,10,20,8), day = 86400000;
const card = (id="c",extra={}) => ({id,status:"active",topics:[],createdAt:instant,fsrs:engine.emptyState(instant),...extra});
const grade = (extra={}) => ({eventId:"e",cardId:"c",sessionId:"session",ts:instant,latencyMs:800,mode:"review",rating:3,...extra});
const store = () => createMemoryStore({cards:[card()]});

test("引擎四档预览均来自 FSRS，预览不修改原状态", () => {
  const before=engine.emptyState(instant), snapshot=structuredClone(before), result=engine.preview(before,instant);
  assert.deepEqual(before,snapshot);
  for (const r of [1,2,3,4]) {
    assert.equal(result[r].state.due,engine.grade(before,r,instant).due);
    assert.equal(typeof result[r].label,"string"); assert.ok(result[r].intervalDays>0);
  }
});
test("计划复习原子写入调度与含前后快照的事件",async()=>{
  const db=store(), before=await db.get("cards","c");
  const event=await db.recordGrade(grade(),engine);
  const after=await db.get("cards","c");
  assert.deepEqual(event.before,before.fsrs); assert.deepEqual(after.fsrs,event.after);
  assert.equal(after.fsrs.reps,1); assert.equal(after.fsrs.last_review,instant);
  assert.deepEqual(await db.get("events","e"),event);
});
test("自由练习只追加事件，整张卡及其 FSRS 字段保持逐值相同",async()=>{
  const db=store(), before=await db.get("cards","c");
  const ev=await db.recordGrade(grade({mode:"practice"}),{grade(){throw new Error("自由练习调用了调度");}});
  assert.equal(ev.after,null); assert.deepEqual(ev.before,before.fsrs);
  assert.deepEqual(await db.get("cards","c"),before); assert.equal((await db.getAll("events")).length,1);
});
test("后续评分、返回对象和外部写入都不能覆盖既有事件",async()=>{
  const db=store(), first=await db.recordGrade(grade(),engine), copy=structuredClone(first);
  first.after.reps=999;
  await db.recordGrade(grade({eventId:"second",rating:4,ts:instant+day}),engine);
  assert.deepEqual(await db.get("events","e"),copy);
  assert.throws(()=>db.put("events",first)); assert.throws(()=>db.del("events","e"));
  assert.equal((await db.getAll("events")).length,2);
});
test("相同评分并发重试只提交一次，冲突评分被拒绝",async()=>{
  const db=store();
  const [a,b]=await Promise.all([db.recordGrade(grade(),engine),db.recordGrade(grade(),engine)]);
  assert.deepEqual(a,b); assert.equal((await db.get("cards","c")).fsrs.reps,1);
  await assert.rejects(db.recordGrade(grade({rating:1}),engine));
  assert.equal((await db.getAll("events")).length,1);
});
test("写入失败不会留下半条成绩，原事件编号可重试",async()=>{
  const db=store();
  await assert.rejects(db.recordGrade(grade(),{grade(){throw new Error("读写错误");}}));
  assert.deepEqual(await db.get("cards","c"),card()); assert.equal((await db.getAll("events")).length,0);
  await db.recordGrade(grade(),engine); assert.equal((await db.getAll("events")).length,1);
});
test("推荐仅选有效卡，每卡有理由，新卡按配额加入",()=>{
  const list=Array.from({length:10},(_,i)=>card("new"+i));
  const scheduled=card("reviewed",{fsrs:{...engine.grade(engine.emptyState(instant-day),3,instant-day),due:instant-1}});
  const plan=rec.buildSession([...list,scheduled,card("archive",{status:"archived"})],instant,engine,{goal:5});
  assert.equal(plan.items[0].card.id,"reviewed"); assert.equal(plan.items.filter(i=>i.pool==="fresh").length,2);
  assert.ok(plan.items.every(i=>i.reason && i.card.id!=="archive"));
});
test("严格分组交错，同组仅在没有其他候选时连续",()=>{
  const queue=["甲","甲","甲","乙","丙"].map((collection,i)=>({card:card(String(i),{collection})}));
  assert.deepEqual(rec.interleave(queue).map(i=>i.card.collection),["甲","乙","甲","丙","甲"]);
});
test("疲劳收尾只由末尾三次连续低分触发",()=>{
  assert.equal(rec.shouldSuggestBreak([1,2]),false);
  assert.equal(rec.shouldSuggestBreak([3,1,2,1]),true);
  assert.equal(rec.shouldSuggestBreak([1,2,3]),false);
});
test("新卡可提取率未知，统计忽略归档、预测可随时间变化",()=>{
  const c=card(); assert.equal(engine.retrievability(c.fsrs,instant),null);
  const s=engine.grade(c.fsrs,4,instant); assert.ok(engine.retrievability(s,instant+10*day)<engine.retrievability(s,instant));
  const stats=rec.libraryStats([c,card("r",{fsrs:s}),card("a",{status:"archived"})],instant,engine);
  assert.equal(stats.active,2); assert.equal(stats.reviewedCount,1); assert.equal(stats.toLearn,1);
});
test("批量通过遇到 ID 冲突整批回滚，撤销只影响指定资料和卡",async()=>{
  const db=store(), draft={id:"draft",text:"摘录"};
  await db.put("drafts",draft);
  await assert.rejects(db.commitBatch([card("x"),card()],{id:"doc"},draft.id));
  assert.equal(await db.get("docs","doc"),undefined); assert.equal(await db.get("cards","x"),undefined);
  assert.deepEqual(await db.get("drafts",draft.id),draft);
  await db.commitBatch([card("x",{sourceDocId:"doc"})],{id:"doc"},draft.id);
  await db.undoBatch(["x"],"doc",draft); assert.deepEqual(await db.getAll("cards"),[card()]);
  assert.deepEqual(await db.get("drafts",draft.id),draft); assert.equal(await db.get("docs","doc"),undefined);
});
test("证据回跳认准重复句偏移，兼容 Unicode 码点，旧卡缺位置时返回空",()=>{
  const doc={text:"🌿第一句。\n同一句。同一句。"};
  const c={evidence:"同一句。",offsetStart:doc.text.lastIndexOf("同一句。"),offsetEnd:doc.text.length};
  assert.deepEqual(sourcePosition(c,doc),{start:c.offsetStart,end:c.offsetEnd,paragraph:2,sentence:2});
  assert.deepEqual(sourcePosition({...c,offsetStart:c.offsetStart-1,offsetEnd:c.offsetEnd-1},doc),sourcePosition(c,doc));
  assert.equal(sourcePosition({evidence:c.evidence},doc),null);
});
for (const language of ["zh","ja"]) test(language+" 拆卡使用原客户端分页、排除项、证据与读音契约",async()=>{
  const native=globalThis.fetch, text=mockTexts[language], requests=[];
  try {
    globalThis.fetch=async (url,init)=>{
      assert.equal(url,"/api/ai/import"); assert.equal(init.method,"POST");
      const body=JSON.parse(init.body); requests.push(body);
      assert.equal(body.mode,"flashcards"); assert.equal(body.locale,"zh-CN"); assert.equal(body.pageSize,12);
      return Response.json(mockPage(body));
    };
    const candidates=[];
    const result=await ai.cloudImport({text,resume:{cursor:0,candidates}});
    assert.ok(requests.length>=2); assert.equal(requests[1].sectionCursor,1);
    assert.ok(requests[1].excludedFronts.length>0 && requests[1].excludedEvidence.length>0);
    assert.equal(result.candidates,candidates); assert.equal(result.cursor,result.sectionCount);
    for (const c of candidates) {
      assert.equal(text.slice(c.offsetStart,c.offsetEnd),c.evidence);
      assert.ok(c.reason && Number.isFinite(c.confidence)); assert.equal(c.language,language);
      if (language==="ja") assert.ok(c.reading && c.romaji);
    }
  } finally {globalThis.fetch=native;}
});
test("拆卡连续两页无候选即止",async()=>{
  let n=0; const native=globalThis.fetch;
  try {
    globalThis.fetch=async()=>Response.json({items:[],next_section_cursor:++n,section_count:9,has_more:true});
    await ai.cloudImport({text:"原文"}); assert.equal(n,2);
  } finally {globalThis.fetch=native;}
});
