import { topbar, esc, icon, pairsOf } from "./ui.js";

const DAY = 86400000;
const pct = r => Math.round(r * 100);
const mean = values => values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : null;
const num = value => value == null ? "—" : '<span data-count="' + value + '">' + value + '</span>';
const tile = (cls, html) => '<section class="tile ' + cls + '" data-enter>' + html + '</section>';
const label = text => '<div class="label">' + text + '</div>';

function measured(engine, states, at) {
  return mean(states.map(s => engine.retrievability(s,at)).filter(Number.isFinite));
}

function memory(app) {
  const now = Date.now(), {engine} = app;
  const cards = app.cards.filter(c=>c.status !== "archived");
  const stats = RMRecommend.libraryStats(cards, now, engine);
  const rated = cards.map(card => ({card, r:engine.retrievability(card.fsrs,now)})).filter(x=>x.r != null);
  const risk = rated.filter(x=>x.r < .55).sort((a,b)=>a.r-b.r);
  const plan = app.plan(), planned = new Set(plan.items.map(i=>i.card.id));
  const current = rated.map(x=>x.card.fsrs);
  // Compare the same measured cards. Only this session's cards change in the conditional series.
  const conditional = rated.map(({card}) => planned.has(card.id) ? engine.preview(card.fsrs,now)[3].state : card.fsrs);
  const curve = states => Array.from({length:8}, (_,i) => measured(engine,states,now + i*DAY));
  return { now,cards,rated,stats,risk,plan, base:curve(current), today:curve(conditional), pairs:pairsOf(cards) };
}

function history(app, m) {
  const ids = new Set(m.cards.map(c=>c.id));
  const records = app.events.filter(e=>e.mode === "review" && e.after && ids.has(e.cardId)).sort((a,b)=>a.ts-b.ts);
  const states = new Map(); let cursor = 0;
  return Array.from({length:30}, (_,i) => {
    const at = m.now - (29-i)*DAY;
    while (cursor < records.length && records[cursor].ts <= at) {
      const e = records[cursor++]; states.set(e.cardId,e.after);
    }
    return i === 29 ? m.stats.avgR : measured(app.engine,[...states.values()],at);
  });
}

// Interpolate between daily samples. Missing intervals stay empty.
function curveChart(series, {spark = false, todayAt = null, title = "可提取率预测"} = {}) {
  const w = 600, h = 150, n = series[0].values.length;
  const valid = series.flatMap(s=>s.values.filter(Number.isFinite));
  if (!valid.length) return "";
  const min = Math.min(...valid)-.04, max = Math.max(...valid)+.04;
  const x = i => Math.round(w*i/Math.max(1,n-1));
  const y = v => Math.round(h-12-(h-24)*(v-min)/(max-min));
  const paths = series.map(({values,dashed},s) => {
    const fragments = []; let run = [];
    for (let i = 0; i <= values.length; i++) {
      if (Number.isFinite(values[i])) { run.push([x(i),y(values[i])]); continue; }
      if (run.length) { fragments.push(run); run = []; }
    }
    return fragments.map(points => {
      const [first, ...rest] = points;
      let line = "M" + first.join(" "), prev = first;
      for (const p of rest) { const mid = (prev[0]+p[0])/2; line += ' C' + mid + ' ' + prev[1] + ' ' + mid + ' ' + p[1] + ' ' + p.join(" "); prev=p; }
      const area = s === 0 && rest.length ? '<path fill="url(#g-area)" d="' + line + ' L' + prev[0] + ' ' + h + ' L' + first[0] + ' ' + h + 'Z"/>' : "";
      if (!rest.length) return '<circle cx="' + first[0] + '" cy="' + first[1] + '" r="3" fill="var(--acc-hi)"/>';
      return area + '<path d="' + line + '" fill="none" stroke="' + (dashed ? 'var(--t3)' : 'var(--acc-hi)') + '" stroke-width="' +
        (dashed ? 2 : 3) + '" ' + (dashed ? 'stroke-dasharray="6 6"' : 'class="glowline" data-draw') + '/>';
    }).join("");
  }).join("");
  const marker = todayAt == null ? "" : '<line x1="' + x(todayAt) + '" x2="' + x(todayAt) + '" y1="0" y2="150" stroke="var(--t3)" opacity=".45"/>';
  return '<svg role="img" aria-label="' + esc(title) + '" class="' + (spark ? "hero-spark" : "chart") +
    '" viewBox="0 0 600 150" preserveAspectRatio="none">' + paths + marker + '</svg>';
}

function home(app, m) {
  const {stats, risk, plan, pairs} = m, avg = stats.avgR == null ? null : pct(stats.avgR), count = plan.items.length;
  const dueNow = plan.items.some(({card}) => !card.fsrs || app.engine.isDue(card.fsrs,m.now));
  const hour = new Date(m.now).getHours(), greeting = hour < 6 || hour >= 18 ? "晚上好" : hour < 12 ? "上午好" : "下午好";
  const hero = tile("b-hero", label('此刻可提取率 <span class="mono">预测值</span>') +
    `<div class="big num">${num(avg)}${avg == null ? "" : "<small>%</small>"}</div><p>${avg == null ? "等待首次计划复习" : "已复习 " + stats.reviewedCount + " 张"}</p>` + curveChart([{values:m.base}],{spark:true}));
  const cta = tile("b-cta", dueNow ? `<div><h2>开始今天的训练</h2><p class="meta">${count} 张 · 约 ${Math.max(1,Math.round(count*.35))} 分钟</p></div>
    <button class="btn btn-primary btn-lg" data-action="go" data-route="plan">开始${icon("arrow")}</button>` :
    '<div><h2>今天没有到期的卡</h2><p class="meta">自由练习仅记录评分</p></div><button class="btn btn-quiet btn-lg" data-action="free-practice">自由练习</button>');
  const riskTile = tile("b-stat b-risk" + (risk.length ? " urgent" : ""), label("高风险") + `<div class="big num">${num(risk.length)}</div><p>${risk.length ?
    "低于 55% · 最低 " + pct(risk[0].r) + "%" : "暂无低于 55% 的卡"}</p>`);
  const due = tile("b-stat" + (!risk.length && stats.due ? " urgent" : ""), label("今日待回收") +
    `<div class="big num">${num(stats.due)}</div>`);
  const graph = tile("b-chart" + (pairs.length ? "" : " full-width"), label("未来 7 天的遗忘预测") +
    (avg == null ? '<p class="muted chart-note">暂无复习数据</p>' : curveChart([{values:m.base},{values:m.today,dashed:true}]) +
    `<div class="chart-legend"><span><i></i>不训练 · 第 7 天约 ${pct(m.base.at(-1))}%</span><span><i class="dash"></i>今日本节全评「记得」· 第 7 天约 ${pct(m.today.at(-1))}%</span></div>`));
  const pair = pairs.length ? tile("b-pairs", label("易混对 · " + pairs.length + " 对") + '<div class="pair">' +
    pairs[0].map(c=>`<div class="side"><b>${esc(c.term || c.front)}</b><span>${esc(c.back)}</span></div>`).join('<div class="vs">vs</div>') + '</div>' +
    pairs.slice(1,2).map(p=>{const r=measured(app.engine,p.map(c=>c.fsrs),m.now);return `<div class="row-link"><span>${esc(p.map(c=>c.term || c.front).join(" · "))}</span><span class="r">${r == null ? "新卡" : pct(r) + "%"}</span></div>`;}).join("")) : "";
  const sub = risk.length ? risk.length + " 张高风险卡" : stats.due ? stats.due + " 张今天到期" :
    stats.toLearn ? stats.toLearn + " 张新卡待学" : "暂无到期卡";
  return `<main class="wrap page space-page home-page">${topbar(`${greeting}，库里有 ${stats.active} 张卡`)}<p class="home-status" data-enter>${sub}</p>
    <div class="bento">${hero}${cta}${risk.length ? riskTile+due : due+riskTile}${graph}${pair}</div></main>`;
}

function insights(app,m) {
  const {stats, rated, risk} = m, target = pct(app.settings.retention), avg = stats.avgR == null ? null : pct(stats.avgR);
  const past = history(app,m);
  const curves = m.cards.length < 5 || past.filter(Number.isFinite).length < 2 ?
    '<p class="chart-note muted">复习记录不足</p>' :
    curveChart([{values:[...past,...Array(7).fill(null)]},{values:[...Array(29).fill(null),...m.base],dashed:true}],{todayAt:29,title:"过去 30 天和未来 7 天的可提取率"}) +
    '<div class="chart-legend"><span><i></i>过去 30 天</span><span>竖线为今天</span><span><i class="dash"></i>不训练时的预测</span></div>';
  const recall = tile("wide", label("整库可提取率") + `<div class="ins-number"><span class="big num">${num(avg)}${avg == null ? "" : "<small>%</small>"}</span>
    <span>目标 ${target}%${avg == null ? "" : avg < target ? "，差 " + (target - avg) + " 个点" : "，已达到目标"}</span></div>${curves}`);
  const bars = Array(7).fill(0);
  for (const {card} of rated) {
    for (let i=0; i<7; i++) {
      const at = new Date(m.now); at.setHours(23,59,59,999); at.setDate(at.getDate()+i);
      if (app.engine.retrievability(card.fsrs,+at) < app.settings.retention) { bars[i]++; break; }
    }
  }
  const max = Math.max(1,...bars);
  const fading = tile("side", label("未来 7 天会变淡的卡") + `<div class="big num fading-count">${num(bars.reduce((a,b)=>a+b,0))}</div>
    <div class="bars">${bars.map((n,i)=>{const at=new Date(m.now);at.setDate(at.getDate()+i);const d="日一二三四五六"[at.getDay()];
      return '<div aria-label="周'+d+'，'+n+' 张"><i style="height:'+n/max*79+'%"></i><span>'+d+'</span></div>';}).join("")}</div>
    <p class="chart-caption">低于目标 ${target}% · 含今天</p>`);
  const topics = new Map();
  for (const card of m.cards) for (const t of new Set(card.topics?.length ? card.topics : ["未分类"])) {
    if (!topics.has(t)) topics.set(t,[]);
    topics.get(t).push(card.fsrs);
  }
  const coverage = tile("half", label("主题覆盖 · 平均可提取率") + '<div class="topic-list">' +
    [...topics.entries()].map(([t,states]) => {const r=measured(app.engine,states,m.now);
      return `<div class="topic"><span class="t">${esc(t)}</span><span class="track"><i style="width:${r == null ? 0 : pct(r)}%"></i></span><span class="v">${r == null ? "—" : pct(r)+"%"}</span></div>`;}).join("") + '</div>');
  const list = tile("half" + (risk.length ? " urgent" : ""), label("高风险清单") + (risk.length ? risk.map(({card,r}) =>
    `<button class="row-link choice" data-action="risk-review" data-id="${esc(card.id)}"><span>${esc(card.front)}</span><span class="r">${pct(r)}%</span></button>`).join("") :
    '<p class="muted chart-note">暂无低于 55% 的卡</p>'));
  return `<main class="wrap page space-page">${topbar("洞察")}
    <div class="ins-grid">${recall}${fading}${coverage}${list}</div></main>`;
}

export function createDashboard(app) {
  return {
    accepts:r => ["home","home-light","insights"].includes(r),
    render:r => r === "insights" ? insights(app,memory(app)) : home(app,memory(app)),
    action(name, b) {
      if (name !== "risk-review") return false;
      const card = app.cards.find(c=>c.id === b.dataset.id);
      if (card) app.reviewCards([card], "risk");
      return true;
    },
  };
}
