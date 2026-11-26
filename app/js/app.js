import M, { gsap } from "./motion.js";
import { createCapture } from "./capture.js";
import { createDashboard } from "./dashboard.js";
import { createTraining } from "./training.js";
import { createViews } from "./views.js";
import { createOverlays } from "./overlays.js";
import { openUIStore, createMemoryStore } from "./ui-store.js";
import { installImportTransport } from "./ui-import.js";
import { esc, icon, loadingHome } from "./ui.js";

const loopback = ["localhost","127.0.0.1","[::1]"].includes(location.hostname);
const params = new URLSearchParams(location.search);
const dev = loopback && params.get("dev") === "mock";
const preview = dev && params.get("preview") === "1";
const themeKey = dev ? "rm-dev-theme" : "rm-theme";
const view = document.querySelector("#view"), dock = document.querySelector("#dock");
const space = route => ["home","home-light","library","library-source","insights"].includes(route);
const readHash = () => location.hash.replace(/^#\/?/,"") || "home";
const title = {empty:"捕获",splitting:"正在拆卡",review:"审核候选卡",home:"今日","home-light":"今日",plan:"本节编排",
  "card-front":"训练","card-back":"训练",summary:"本节收尾",library:"记忆库","library-source":"来源原文",insights:"洞察",settings:"设置"};
let capture, training, views, dashboard, overlay, module, context, listener, getPreviewDraft;
let renderQueue = Promise.resolve(), lastSpace = "home", lastBeforeSettings = "", lastBeforeCard = "";
const state = {cards:[],docs:[],events:[],settings:{retention:.9,dailyGoal:20},route:"",dev,preview,aiStatus:dev ? "可用" : "待检测"};

function setTheme(value, save = true) {
  const theme = value === "light" ? "light" : "dark";
  if (save) localStorage.setItem(themeKey,theme);
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]').content = theme === "light" ? "#F4F3F8" : "#08080B";
}
async function reload() {
  const {cards,docs,events,drafts,kv} = await app.store.snapshot();
  Object.assign(app,{ cards,docs,events,draft:drafts.find(d=>d.id === "smart-import-v2") });
  const settings = kv.find(row=>row.key === "settings")?.value || {};
  const retention = [.85,.9,.95].includes(settings.retention) ? settings.retention : .9;
  app.settings = {...settings,dailyGoal:Math.max(1,Math.min(200,Number(settings.dailyGoal)||20)),retention};
  if (!app.engine || app.engine.retention !== retention) app.engine = RMEngine.createEngine({retention});
  if (!dev) sessionStorage.setItem("rm-has-cards", cards.some(c=>c.status !== "archived") ? "1" : "");
}
function renderDock(route) {
  dock.hidden = !space(route);
  if (dock.hidden) { dock.replaceChildren(); return; }
  const nav = (id,label,selected) => `<button class="nav-item${selected ? " cur" : ""}" ${selected ? 'aria-current="page"' : ""} data-action="go" data-route="${id}"><span class="dot"></span>${label}</button>`;
  dock.innerHTML = nav("home","今日",route.startsWith("home")) + nav("library","记忆库",route.startsWith("library")) +
    `<span class="dock-sep" aria-hidden="true"></span><button class="capture-fab" data-action="go" data-route="empty">${icon("plus")}捕获<span class="kbd k">⌘V</span></button>`;
}
function resolveRoute(requested, internal) {
  let r = requested === "capture" ? "empty" : requested;
  if (preview && ["splitting","review"].includes(r) && !capture.canReview && !capture.canSplit) capture.seedPreview(getPreviewDraft(),r);
  if (!app.cards.some(c=>c.status !== "archived")) {
    if (r === "settings" && (internal || lastBeforeSettings)) return r;
    if (r === "review" && capture.canReview || r === "splitting" && capture.canSplit) return r;
    return "empty";
  }
  if (r === "summary" && !training.session?.finished) return "plan";
  if (r === "review" && !capture.canReview || r === "splitting" && !capture.canSplit) return "empty";
  if (r === "switcher" || Object.hasOwn(title,r)) return r;
  return "home";
}

function replaceRoute(route) {
  history.replaceState(null,"","#"+route);
  app.route = route;
  view.dataset.screen = route;
}
async function navigate(requested, mode, force) {
  const route = resolveRoute(requested,mode === "push");
  if (route === "switcher" && space(app.route) && app.route !== "library-source") {
    if (readHash() === "switcher") history.replaceState(null,"","#"+app.route);
    overlay.openSwitcher(document.activeElement);
    return;
  }
  const next = route === "switcher" ? "home" : route, prev = app.route;
  if (mode === "push" && location.hash !== "#"+next) history.pushState(null,"","#"+next);
  else if (location.hash !== "#"+next) history.replaceState(null,"","#"+next);
  if (next === "settings" && prev !== "settings") lastBeforeSettings = prev || "home";
  if (next.startsWith("card-") && !prev.startsWith("card-")) lastBeforeCard = prev || "plan";
  await overlay.close(true,false);
  if (prev === next && !force && route !== "switcher") return;
  if (prev) {
    if (prev !== next) {
      await new Promise(resolve => {
        const tween = M.leaveScreen(view);
        if (!tween.totalDuration() || tween.progress() === 1) resolve();
        else tween.eventCallback("onComplete",resolve);
      });
    }
    module?.leave?.(prev,next);
    listener?.abort(); context?.revert();
    gsap.set(view,{clearProps:"opacity,visibility,transform"});
    if (prev !== next) overlay.hideToast();
  }
  if (space(next)) lastSpace = next === "library-source" ? "library" : next === "home-light" ? "home" : next;
  app.route = next; view.dataset.screen = next;
  setTheme(next==="home-light" ? "light" : localStorage.getItem(themeKey),false);
  module = [capture,training,dashboard,views].find(m=>m.accepts(next));
  training.prepareDirect(next);
  view.innerHTML = module.render(next);
  listener = new AbortController(); app.signal = listener.signal;
  view.setAttribute("aria-busy","false");
  document.title = title[next] + " · RE:MEMORY";
  renderDock(next);
  if (prev !== next) { window.scrollTo(0,0); view.focus({preventScroll:true}); }
  context = gsap.context(() => {
    M.enterScreen(view);
    M.countUp(view.querySelectorAll("[data-count]"));
    const paths = view.querySelectorAll("[data-draw]");
    if (paths.length) M.drawCurves(paths);
  },view);
  module.mount?.(next,view);
  if (route === "switcher") overlay.openSwitcher(view.querySelector('[data-action="switcher"]'));
}
function enqueue(r,mode,force = false) {
  const task = renderQueue.catch(()=>{}).then(()=>navigate(r,mode,force));
  renderQueue = task;
  return task;
}
const app = Object.assign(state,{
  go:r=>enqueue(r,"push"), refresh:()=>enqueue(app.route,"refresh",true), reload, replaceRoute, setTheme,
  plan:()=>RMRecommend.buildSession(app.cards,Date.now(),app.engine,{goal:app.settings.dailyGoal,recentEvents:app.events}),
  animate:fn=>context?.add(fn), toast:(...args)=>overlay.showToast(...args), sheet:(...args)=>overlay.openSheet(...args),
  closeOverlay:()=>overlay.close(), practice:(...args)=>training.practice(...args),
  reviewCards:(...args)=>training.reviewCards(...args), openSource:(...args)=>views.openSource(...args),
  back() {
    let back = lastSpace;
    if (app.route==="settings") back=lastBeforeSettings || lastSpace;
    if (app.route.startsWith("card-")) back=lastBeforeCard === "plan" ? "plan" : lastSpace;
    return app.go(back === app.route ? "home" : back);
  },
  async setRetention(retention) {
    await app.store.put("kv",{key:"settings",value:{...app.settings,retention}}); await reload();
  },
  async clearData() {
    capture.reset(); await capture.flush(); await app.store.clearAll();
    setTheme("dark"); await reload(); await app.go("empty");
  },
});

async function dispatch(e) {
  const b = e.target.closest("[data-action]");
  if (!b || b.disabled || !module || (overlay.active && !overlay.active.contains(b) && b.id!=="backdrop")) return;
  const n = b.dataset.action;
  if (n==="go") return app.go(b.dataset.route);
  if (n==="back") return app.back();
  if (n==="switcher") return overlay.openSwitcher(b);
  if (n==="close-overlay") return overlay.close();
  if (n==="toast-act") return overlay.chooseToast(Number(b.dataset.index));
  if (n==="free-practice") return training.practice();
  if (n==="find-card") {
    views.select(b.dataset.id);
    await overlay.close(true,false);
    return enqueue("library-source","push",true);
  }
  if (await module.action?.(n,b,e)) return;
  if (module !== views) await views.action(n,b,e);
}

function fail(error) {
  if (overlay && app.route) { app.toast("操作未能完成，请再试一次。"); }
  else {
    view.setAttribute("aria-busy","false");
    view.innerHTML = '<main class="capture-page"><h1>记忆库暂时无法打开</h1><p class="sub">' + esc(error?.message || "本机存储读取失败。") +
      '</p><button class="btn btn-quiet" onclick="location.reload()">再试一次</button></main>';
  }
}

async function boot() {
  setTheme(localStorage.getItem(themeKey), false);
  if (sessionStorage.getItem("rm-has-cards") && !dev && ["home","home-light"].includes(readHash())) view.innerHTML=loadingHome();
  if (dev) {
    const mock = await import("./dev-mock.js");
    mock.installMock(); getPreviewDraft = mock.previewDraft;
  }
  installImportTransport();
  if (preview) {
    const {previewLibrary} = await import("./dev-preview.js");
    const initial = previewLibrary(RMEngine.createEngine({fuzz:false}));
    app.store = createMemoryStore(initial);
  } else app.store = await openUIStore(dev);
  await reload();
  capture=createCapture(app); training=createTraining(app); dashboard=createDashboard(app); views=createViews(app); overlay=createOverlays(app);
  document.addEventListener("click",e=>dispatch(e).catch(fail));
  window.addEventListener("hashchange",()=>enqueue(readHash(),"hash").catch(fail));
  document.addEventListener("keydown",e=>{
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase()==="k" && (space(app.route) || overlay.active?.id==="switcher")) {
      e.preventDefault();
      if (overlay.active) overlay.close(); else overlay.openSwitcher(document.activeElement);
      return;
    }
    if (overlay.key(e) || e.target.closest?.("input,textarea,select,[contenteditable=true]")) return;
    training.key(e);
  });
  document.addEventListener("paste",e=>{
    if (overlay.active || !space(app.route) || e.target.closest?.("input,textarea,[contenteditable=true]")) return;
    const text=e.clipboardData?.getData("text/plain");
    if (text) { e.preventDefault(); capture.setText(text); app.go("empty").catch(fail); }
  });
  await enqueue(readHash(),"initial");
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("./service-worker.js").catch(()=>app.toast("离线资源暂时未能保存"));
}
boot().catch(fail);
