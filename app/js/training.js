import M, { gsap, InertiaPlugin } from "./motion.js";
import { esc, icon, flowbar, kindLabel, evidence, question } from "./ui.js";

const colors = { due:"c-due", risk:"c-risk", confusable:"c-mix", fresh:"c-new", target:"c-target" };
const names = { due:"今日到期", risk:"高风险", confusable:"易混对", fresh:"新卡", target:"目标临近" };
const reasonLabels = { due:"到期", risk:"遗忘风险", confusable:"易混", fresh:"新卡", target:"目标临近", practice:"自由练习", source:"原文试背" };
const isCard = r => r === "card-front" || r === "card-back";
const band = item => item.pool === "due" && item.R != null && item.R < .55 ? "risk" : item.pool;
const reasonLabel = item => reasonLabels[band(item)];
const meanRecall = (cards,engine) => RMRecommend.libraryStats(cards,Date.now(),engine).avgR;

function planHTML(plan) {
  const {items} = plan, counts = {risk:0,due:0,confusable:0,fresh:0,target:0};
  items.forEach(it => counts[band(it)]++);
  const poolNames = items.some(it => it.pool === "risk" && it.R >= .55)
    ? {...names, risk:"遗忘风险"} : names;
  const pools = ["risk","due","confusable","fresh", ...(counts.target ? ["target"] : [])];
  const mixGroups = new Set(items.filter(it=>it.pool === "confusable").map(it=>it.card.interferenceGroup).filter(Boolean));
  const collections = new Set(items.map(it => it.card.collection).filter(Boolean));
  const partners = new Map();
  items.forEach((it,i) => { if (it.card.interferenceGroup) {
    if (!partners.has(it.card.interferenceGroup)) partners.set(it.card.interferenceGroup,[]);
    partners.get(it.card.interferenceGroup).push(i);
  }});
  const pair = [...partners.values()].find(g=>g.length > 1);
  const detail = (glyph,title,text) => `<div class="why" data-enter><span class="ic">${icon(glyph)}</span><div><b>${title}</b><span>${esc(text)}</span></div></div>`;
  const risks = items.filter(it=>band(it)==="risk").map(it=>it.R).filter(Number.isFinite);
  return `${flowbar("本节编排")}<main class="wrap page"><div class="plan-wrap"><div>
    <div class="plan-hero" data-enter><div class="k">今天这一节</div><h1><span class="num">${items.length}</span> 张，大约 <span class="num">${items.length ? Math.max(1,Math.round(items.length*.35)) : 0}</span> 分钟</h1>
    ${items.length ? "" : "<p>暂无待训练卡</p>"}</div>
    <div class="compose" aria-label="本节构成">${pools.filter(k=>counts[k]).map(k=>`<i class="${colors[k]}" style="flex:${counts[k]}" title="${poolNames[k]} ${counts[k]} 张"></i>`).join("")}</div>
    <div class="legend">${pools.map(k=>`<div data-enter><b>${k==="confusable" ? mixGroups.size+' <small>对</small>' : counts[k]}</b><span><i class="${colors[k]}"></i>${poolNames[k]}</span></div>`).join("")}</div>
    <div class="order" data-enter><h3>出场顺序</h3><div class="seq">${items.map((it,i)=>`<i class="${colors[band(it)]}" title="${reasonLabel(it)}" aria-label="第 ${i+1} 张，${reasonLabel(it)}">${i+1}</i>`).join("")}</div></div></div>
    <div><div class="why-list">${risks.length ? detail("clock","风险卡最低可提取率",Math.round(Math.min(...risks)*100) + "%") : detail("clock","到期卡",counts.due + " 张")}
    ${detail("pair","易混卡",pair ? `第 ${pair[0]+1}、${pair[1]+1} 张` : counts.confusable ? counts.confusable + " 张" : "本节暂无")}
    ${detail("shuffle","本节资料集",collections.size + " 个")}
    ${detail("battery","提前收尾条件","连续 3 张评为「忘记」或「费力」")}</div>
    <div class="plan-actions"><button class="btn btn-primary btn-lg" data-action="start-plan" ${items.length ? "" : "disabled"}>开始训练${icon("arrow")}</button>
    <button class="free" data-action="free-practice">自由练习（不改变复习计划）</button></div></div></div></main>`;
}

export function createTraining(app) {
  let session, displayedPlan, root, drag, tracked;
  const current = () => session?.items[session.idx];
  const currentCard = () => app.cards.find(c=>c.id === current()?.card.id) || current()?.card;
  const included = items => app.cards.filter(c=>items.some(it=>it.card.id===c.id));
  function begin(mode,items) {
    if (!items.length) return false;
    session = { id:crypto.randomUUID(), mode, items:[...items], idx:0, ratings:[], shownAt:Date.now(),
      before:meanRecall(included(items),app.engine), revealed:false, busy:false, finished:false, failure:"", pending:null };
    return true;
  }
  function enter(mode,items) { if (begin(mode,items)) return app.go("card-front"); }
  function practice(cards,pool = "practice") {
    const list = cards || app.cards.filter(c=>c.status !== "archived");
    const selection = list.slice();
    if (!cards) for (let i=selection.length-1;i>0;i--) {
      const j=Math.floor(Math.random()*(i+1)); [selection[i],selection[j]]=[selection[j],selection[i]];
    }
    return enter("practice",selection.slice(0,app.settings.dailyGoal).map(card=>({card,pool})));
  }
  function prepareDirect(route) {
    if (!isCard(route)) return;
    if (!current() || session.finished) {
      const items=app.plan().items;
      if (items.length) begin("review",items);
      else begin("practice",app.cards.filter(c=>c.status!=="archived").slice(0,app.settings.dailyGoal).map(card=>({card,pool:"practice"})));
    }
    if (session) session.revealed = route === "card-back";
  }

  function answerHTML(card) {
    const doc = app.docs.find(d=>d.id===card.sourceDocId);
    const reading = [...new Set([card.term,card.reading,card.romaji,card.phonetic].filter(Boolean))].join(" · ");
    const fill = card.kind === "cloze" ? card.front.replace(/\{\{(?:c\d+::)?(.+?)\}\}/g,"$1") : "";
    return `<div class="a"><b>${esc(card.back)}</b></div>
      ${reading ? `<p class="pronunciation" lang="${esc(card.language || "zh")}">${esc(reading)}</p>` : ""}
      ${[fill,card.definitionSecondary,card.example].filter(v=>v && v !== card.back).map(v=>`<p class="answer-note">${esc(v)}</p>`).join("")}
      ${evidence(card,doc,true)}`;
  }
  function controls(card) {
    const values = session.mode === "review" ? app.engine.preview(card.fsrs || app.engine.emptyState(session.shownAt),session.shownAt) : null;
    return [1,2,3,4].map(r=>`<button data-action="rate" data-rating="${r}" aria-keyshortcuts="${r}">
      <b>${RMEngine.RATING_LABEL[r]}</b><span>${values ? esc(values[r].label) : "不改计划"}</span></button>`).join("");
  }
  const hint = back => back ? "左滑忘记 · 右滑记得 · 费力和秒答点下方按钮" : "先在心里答一遍，再点下方或按空格";
  function stage() {
    const card = currentCard(), {idx,items,revealed} = session;
    return `<div class="train"><div class="train-top"><button class="iconbtn" data-action="end-training" aria-label="结束本节">${icon("x")}</button>
      <div class="segs" role="progressbar" aria-label="训练进度" aria-valuemin="0" aria-valuemax="${items.length}" aria-valuenow="${idx+1}" aria-valuetext="第 ${idx+1} 张，共 ${items.length} 张">${items.map((_,i)=>'<span class="' + (i<idx?"done":i===idx?"now":"") + '"></span>').join("")}</div>
      ${session.mode === "practice" ? '<span class="chip practice">自由练习</span>' : ""}<div class="count num" aria-hidden="true">${idx+1} / ${items.length}</div></div>
      <div class="stage"><div class="deck"><div class="behind b2"></div><div class="behind b1"></div>
      <article class="card" data-action="card-surface"><span class="chip acc reason">${reasonLabel(current())}</span>
      <div class="tags">${(card.topics || []).slice(0,1).map(t=>`<span class="chip k-topic">${esc(t)}</span>`).join("")}
      <span class="chip kind">${esc(kindLabel(card.kind))}</span>${card.collection ? `<span class="chip k-src">${esc(card.collection)}</span>` : ""}</div>
      <div class="prompt-q${revealed ? " small" : ""}">${question(card)}</div><div class="answer" ${revealed ? "" : "hidden"}>${answerHTML(card)}</div>
      <div class="training-error" role="alert" hidden></div><div class="hint">${hint(revealed)}</div></article></div></div>
      <div class="reveal-btn" ${revealed ? "hidden" : ""}><button class="btn btn-primary btn-lg" data-action="reveal">显示答案</button></div>
      <div class="rate" ${revealed ? "" : "hidden"}>${controls(card)}</div></div>`;
  }
  function summary() {
    const after = meanRecall(included(session.items),app.engine), before = session.before;
    const outcome = after == null ? "暂无可提取率预测" : before == null ? "首次预测可提取率 " + Math.round(after*100) + "%" :
      `本节可提取率 ${Math.round(before*100)}% → ${Math.round(after*100)}%`;
    return `${flowbar("本节收尾","","finish-training")}<main class="capture-page"><div class="tile summary" data-enter>
      <div class="label">${session.mode === "practice" ? "自由练习" : "计划复习"}</div><h1>${session.fatigued ? "今天先练到这里" : "本节训练结束"}</h1>
      <div class="big num">${session.ratings.length}<small> 张</small></div><p>${session.mode === "practice" ? "练习评分已记录" : outcome}</p>
      ${session.fatigued ? `<p class="muted">本节剩余 ${session.items.length-session.ratings.length} 张</p>` : ""}
      <button class="btn btn-primary" data-action="finish-training">回到今日${icon("arrow")}</button></div></main>`;
  }
  function cleanupDrag() {
    drag?.kill(); drag = null;
    if (tracked) { InertiaPlugin.untrack(tracked,"x"); tracked = null; }
  }
  function bindDrag() {
    if (drag || !root || !session.revealed) return;
    tracked = root.querySelector(".card");
    app.animate(() => {
      drag = M.swipeRate(tracked,{canDrag:()=>session.revealed && !session.busy && !session.failure,
        onRate:(r,dir)=>rate(r,dir)});
    });
  }
  function reveal() {
    if (!isCard(app.route) || session.revealed || session.busy || session.finished) return;
    const card = root.querySelector(".card");
    const change = () => {
      session.revealed = true;
      card.querySelector(".answer").hidden = false;
      card.querySelector(".prompt-q").classList.add("small");
      card.querySelector(".hint").textContent = hint(true);
      root.querySelector(".reveal-btn").hidden = true;
      root.querySelector(".rate").hidden = false;
    };
    app.animate(() => { M.reveal(card,change); M.ratingIn(root.querySelectorAll(".rate button")); });
    app.replaceRoute("card-back");
    bindDrag();
  }
  function showFailure() {
    const message = root?.querySelector(".training-error");
    if (!message) return;
    message.hidden = false;
    message.innerHTML = '<p>评分未能保存。再试一次会从这张卡继续。</p><button class="btn btn-quiet compact" data-action="retry-grade">再试一次</button>';
    root.querySelectorAll(".rate button").forEach(b=>{b.disabled=true;});
    message.querySelector("button").focus();
  }
  async function persist(own) {
    try {
      await app.store.recordGrade(own.pending,app.engine);
      await app.reload();
      if (session !== own || !root || !isCard(app.route)) return;
      own.ratings.push(own.pending.rating); own.pending = null; own.idx++;
      own.fatigued = RMRecommend.shouldSuggestBreak(own.ratings) && own.idx < own.items.length;
      own.finished = own.fatigued || own.idx >= own.items.length;
      own.revealed = false; own.shownAt = Date.now(); own.failure = "";
      cleanupDrag();
      if (own.finished) { await app.go("summary"); return; }
      app.replaceRoute("card-front");
      root.innerHTML = stage();
      app.animate(() => M.cardIn(root.querySelector(".card"),root.querySelectorAll(".behind")));
    } catch (err) {
      if (session === own && root && isCard(app.route)) {
        own.failure = err.message;
        app.animate(() => gsap.set(root.querySelector(".card"),{autoAlpha:1,x:0,y:0,rotation:0}));
        showFailure();
      }
    } finally { own.busy=false; }
  }
  function rate(r, dir = r===1 ? -1 : 1) {
    if (!session?.revealed || session.busy || session.finished || session.failure || ![1,2,3,4].includes(r)) return;
    session.busy = true;
    const own = session, ts = Date.now();
    own.pending = {eventId:own.id + "-" + own.idx, cardId:currentCard().id, sessionId:own.id, mode:own.mode, rating:r, ts, latencyMs:ts-own.shownAt};
    const card = root.querySelector(".card");
    gsap.killTweensOf(card);
    app.animate(() => M.flyOut(card,dir,()=>persist(own)));
  }

  return {
    accepts:r => r==="plan" || r==="summary" || isCard(r),
    prepareDirect, get session() { return session; }, practice,
    reviewCards:(cards,pool) => enter("review",cards.map(card=>({card,pool}))),
    render(route) {
      if (route==="plan") { displayedPlan=app.plan(); return planHTML(displayedPlan); }
      return route==="summary" ? summary() : stage();
    },
    mount(route,view) {
      root=view;
      if (route==="plan" && displayedPlan.items.length) app.animate(()=>M.planIn(view));
      if (isCard(route) && session.revealed) bindDrag();
    },
    leave(route,next) {
      cleanupDrag(); root=null;
      if (isCard(route) && !isCard(next) && next !== "summary") session = null;
    },
    action(name,b) {
      if (name==="start-plan") enter("review",displayedPlan.items);
      else if (name==="free-practice") practice();
      else if (name==="card-surface" || name==="reveal") reveal();
      else if (name==="rate") rate(Number(b.dataset.rating));
      else if (name==="retry-grade" && session.pending && !session.busy) { session.busy=true; persist(session); }
      else if (name==="end-training") {
        if (session.busy) return true;
        if (session.ratings.length) { session.finished=true; app.go("summary"); } else app.back();
      } else if (name==="finish-training") { session=null; app.go("home"); }
      else return false;
      return true;
    },
    key(e) {
      if (!isCard(app.route) || !session || e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.code==="Space" && !session.revealed) {e.preventDefault();reveal();}
      else if (/^[1-4]$/.test(e.key) && session.revealed) {e.preventDefault();rate(+e.key);}
    },
  };
}
