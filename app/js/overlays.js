import M, { gsap } from "./motion.js";
import { esc, icon } from "./ui.js";

const focusable = 'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [href], [tabindex="0"]';

export function createOverlays(app) {
  const view = document.querySelector("#view"), dock = document.querySelector("#dock");
  const sheet = document.querySelector("#sheet"), switcher = document.querySelector("#switcher");
  const backdrop = document.querySelector("#backdrop"), toast = document.querySelector("#toast");
  let active = null, trigger = null, context, closing, actions = [], timer, toastTween, toastGeneration = 0;
  gsap.set(sheet, { yPercent:105, autoAlpha:0 });
  gsap.set([switcher, backdrop], { autoAlpha:0 });
  gsap.set(toast, { xPercent:-50, autoAlpha:0 });

  function done(restore) {
    const old = active;
    context?.revert();
    active = context = null;
    if (old) old.hidden = true;
    gsap.set(backdrop, { autoAlpha:0 });
    view.inert = false; dock.inert = false; toast.inert = false;
    document.body.classList.remove("modal-open");
    if (restore && trigger?.isConnected) trigger.focus({ preventScroll:true });
    trigger = null;
    closing?.(); closing = null;
  }
  function close(immediate = false, restore = true) {
    if (!active) return Promise.resolve();
    if (immediate || closing || M.env.reduce) { done(restore); return Promise.resolve(); }
    return new Promise(resolve => {
      closing = resolve;
      context.add(() => {
        M.hideBackdrop(backdrop);
        (active === switcher ? M.closeSwitcher(active) : M.closeSheet(active))
          .eventCallback("onComplete", () => done(restore));
      });
    });
  }
  function open(el, html, opener, onEntered, focusDialog = false) {
    const origin = active ? trigger : opener || document.activeElement;
    if (active) done(false);
    active = el; trigger = origin;
    el.innerHTML = html; el.scrollTop = 0; el.hidden = false;
    view.inert = true; dock.inert = true; toast.inert = true;
    document.body.classList.add("modal-open");
    context = gsap.context(() => {
      M.showBackdrop(backdrop);
      const tween = el === switcher ? M.openSwitcher(el) : M.openSheet(el);
      const after = () => {
        if (active === el && onEntered) context.add(() => onEntered(el));
      };
      // A zero-duration tween may have completed synchronously.
      if (!tween.totalDuration() || tween.progress() === 1) queueMicrotask(after);
      else tween.eventCallback("onComplete", after);
    }, el);
    const initial = focusDialog ? el : el.querySelector("[autofocus],input:not([type=hidden]),textarea") || el.querySelector(focusable) || el;
    initial.focus({preventScroll:true});
  }
  function openSheet(title, body, opener, options = {}) {
    sheet.setAttribute("aria-label", title);
    const header = options.customHeader ? "" : `<div class="src-h"><h3>${esc(title)}</h3><button class="iconbtn" data-action="close-overlay" aria-label="关闭">${icon("x")}</button></div>`;
    open(sheet, '<div class="grab" aria-hidden="true"></div>' + header + body, opener, options.onEntered, options.focusDialog);
  }
  function spaces(q) {
    const stats = RMRecommend.libraryStats(app.cards, Date.now(), app.engine);
    const current = app.route === "home-light" ? "home" : app.route;
    const rows = [
      ["home", "今日", "home", app.plan().items.length + " 张待训练"],
      ["library", "记忆库", "lib", stats.active + " 张 · " + app.docs.length + " 份资料"],
      ["insights", "洞察", "chart", stats.avgR == null ? "等待首次复习" : "可提取率 " + Math.round(stats.avgR * 100) + "%"],
      ["settings", "设置", "gear", "目标保留率 " + Math.round(app.settings.retention * 100) + "%"],
    ];
    const spaceRows = rows.filter(([,label]) => label.includes(q)).map(([route, label, glyph, sub]) =>
      `<button class="sw-item ${current === route ? "cur" : ""}" data-action="go" data-route="${route}">
       <span class="ic">${icon(glyph)}</span><span><b>${label}</b><span>${esc(sub)}</span></span></button>`);
    const found = q ? app.cards.filter(c => c.status !== "archived" && [c.front,c.back,c.evidence,c.collection].join(" ").toLowerCase().includes(q.toLowerCase())).slice(0,20) : [];
    const cardRows = found.map(c => `<button class="sw-item" data-action="find-card" data-id="${esc(c.id)}"><span class="ic">${icon("lib")}</span><span><b>${esc(c.front)}</b><span>${esc(c.collection)}</span></span></button>`);
    return [...spaceRows, ...cardRows].join("") || '<p class="muted empty-panel">没有找到相符的卡片或空间</p>';
  }
  function openSwitcher(opener) {
    open(switcher, `<label class="sw-search">${icon("search")}<input type="search" aria-label="搜索卡片或跳转" placeholder="搜索卡片或跳转…" autocomplete="off"><span class="kbd">⌘K</span></label>
      <div class="sw-results">${spaces("")}</div>`, opener);
    switcher.querySelector("input").oninput = e => { switcher.querySelector(".sw-results").innerHTML = spaces(e.target.value.trim()); };
  }
  function hideToast() {
    clearTimeout(timer);
    actions = [];
    const generation = ++toastGeneration;
    toastTween?.kill();
    if (!toast.hidden) {
      toastTween = M.toast(toast, false);
      const hide = () => { if (generation === toastGeneration) toast.hidden = true; };
      if (!toastTween.totalDuration() || toastTween.progress() === 1) hide();
      else toastTween.eventCallback("onComplete", hide);
    }
  }
  function showToast(message, options = []) {
    ++toastGeneration;
    clearTimeout(timer); toastTween?.kill();
    actions = options;
    toast.innerHTML = `<span>${esc(message)}</span>` + options.map((a,i) =>
      `<button class="btn ${a.primary ? "btn-primary" : "btn-quiet"}" data-action="toast-act" data-index="${i}">${esc(a.label)}</button>`).join("");
    toast.hidden = false;
    toastTween = M.toast(toast, true);
    if (!options.length) timer = setTimeout(hideToast, 3600);
  }
  return {
    openSheet, openSwitcher, close, showToast, hideToast,
    get active() { return active; },
    async chooseToast(index) {
      const act = actions[index];
      if (act) { hideToast(); await act.run(); }
    },
    key(e) {
      if (!active) return false;
      if (e.key === "Escape") { e.preventDefault(); close(); }
      if (e.key === "Tab") {
        const nodes = [...active.querySelectorAll(focusable)].filter(el => el.getClientRects().length);
        const first = nodes[0], last = nodes.at(-1);
        if (e.shiftKey && (document.activeElement === first || document.activeElement === active)) { e.preventDefault(); last?.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
      }
      return true;
    },
  };
}
