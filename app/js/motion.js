/* RE:MEMORY v3 · app/js/motion.js（ESM 版，Codex 直接放进 app/js/）
 * 依赖：app/vendor/gsap/ 下的 GSAP 3.15.1 ESM 文件（见 design-spec.md 第 11.1 节）。
 * 与样稿 mockup/motion.js 逻辑一致，只是把 UMD 全局变量换成 import。 */
import { gsap } from "../vendor/gsap/index.js";
import { CustomEase } from "../vendor/gsap/CustomEase.js";
import { Flip } from "../vendor/gsap/Flip.js";
import { Draggable } from "../vendor/gsap/Draggable.js";
import { InertiaPlugin } from "../vendor/gsap/InertiaPlugin.js";
import { DrawSVGPlugin } from "../vendor/gsap/DrawSVGPlugin.js";
import { ScrollToPlugin } from "../vendor/gsap/ScrollToPlugin.js";

gsap.registerPlugin(CustomEase, Flip, Draggable, InertiaPlugin, DrawSVGPlugin, ScrollToPlugin);

// 1. 统一缓动（全站只用这 4 条）
CustomEase.create("rm.out", "0.22,1,0.36,1");      // 进入、展开：快出慢停
CustomEase.create("rm.inOut", "0.65,0,0.35,1");    // 位置互换、布局变化
CustomEase.create("rm.in", "0.55,0,1,0.45");       // 离场：加速离开
CustomEase.create("rm.spring", "M0,0 C0.18,0 0.28,1.16 0.5,1.06 0.66,0.99 0.8,1 1,1"); // 轻回弹，超调约 6%

// 2. 全局默认 + 时长 token（秒）
const T = { fast: 0.16, base: 0.28, slow: 0.42, page: 0.42, stagger: 0.05 };
gsap.defaults({ duration: T.base, ease: "rm.out", overwrite: "auto" });

// 3. 环境：减弱动效 / 手机 / 桌面
const env = { reduce: false, mobile: true };
const mm = gsap.matchMedia();
mm.add({ all: "all", reduce: "(prefers-reduced-motion: reduce)", desk: "(min-width: 1024px)" }, (ctx) => {
  env.reduce = ctx.conditions.reduce;
  env.mobile = !ctx.conditions.desk;
});
const d = (s) => (env.reduce ? 0 : s); // 所有时长经过它，减弱动效时为 0
const dist = (px) => (env.reduce ? 0 : env.mobile ? px * 0.75 : px); // 手机位移更短

const M = { T, env };

// —— 视图切换：旧视图淡出上移 8px，新视图淡入自下而上 14px，子元素 stagger ——
M.leaveScreen = (el) => gsap.to(el, { autoAlpha: 0, y: -dist(8), duration: d(0.18), ease: "rm.in" });
M.enterScreen = (el) => {
  const tl = gsap.timeline();
  tl.fromTo(el, { autoAlpha: 0, y: dist(14) }, { autoAlpha: 1, y: 0, duration: d(T.page), clearProps: "transform" });
  const kids = el.querySelectorAll("[data-enter]");
  if (kids.length) tl.from(kids, { autoAlpha: 0, y: dist(18), scale: 0.985, duration: d(0.5), stagger: d(T.stagger), clearProps: "transform" }, env.reduce ? 0 : "<0.06");
  return tl;
};

// —— 数字计数（洞察 / 首页大数字）——
M.countUp = (els) => gsap.utils.toArray(els).forEach((el) => {
  const end = +el.dataset.count, o = { v: 0 };
  gsap.to(o, { v: end, duration: d(0.9), ease: "power3.out", onUpdate: () => (el.textContent = Math.round(o.v)) });
});

// —— 曲线绘制 ——
M.drawCurves = (paths) => gsap.fromTo(paths, { drawSVG: "0%" }, { drawSVG: "100%", duration: d(1.1), ease: "power2.inOut", stagger: d(0.12) });

// —— 浮层（空间切换器 / 原文抽屉 / 遮罩 / 提示条）——
M.showBackdrop = (el) => gsap.to(el, { autoAlpha: 1, duration: d(T.base) });
M.hideBackdrop = (el) => gsap.to(el, { autoAlpha: 0, duration: d(0.2) });
M.openSwitcher = (el) => gsap.fromTo(el, { autoAlpha: 0, y: dist(16), scale: 0.97 }, { autoAlpha: 1, y: 0, scale: 1, duration: d(T.slow), ease: "rm.spring" });
M.closeSwitcher = (el) => gsap.to(el, { autoAlpha: 0, y: dist(10), scale: 0.98, duration: d(0.18), ease: "rm.in" });
M.openSheet = (el) => gsap.fromTo(el, { autoAlpha: 1, yPercent: 105 }, { yPercent: 0, duration: d(0.5), ease: "rm.out" });
M.closeSheet = (el) => gsap.to(el, { yPercent: 105, duration: d(0.3), ease: "rm.in", onComplete: () => gsap.set(el, { autoAlpha: 0 }) });
M.toast = (el, show) => show
  ? gsap.fromTo(el, { autoAlpha: 0, y: 16, xPercent: -50 }, { autoAlpha: 1, y: 0, duration: d(T.slow), ease: "rm.spring" })
  : gsap.to(el, { autoAlpha: 0, y: 12, duration: d(0.2), ease: "rm.in" });

// —— 训练卡：揭示（答案自下浮现 + 问题缩小，用 Flip 平滑承接布局变化）——
M.reveal = (card, applyDomChange) => {
  const state = Flip.getState(card.querySelectorAll(".prompt-q, .tags, .reason, .hint"));
  applyDomChange();
  const tl = gsap.timeline();
  tl.add(Flip.from(state, { duration: d(0.45), ease: "rm.inOut" }));
  tl.from(card.querySelectorAll(".answer > *"), { autoAlpha: 0, y: dist(14), duration: d(0.4), stagger: d(0.06) }, env.reduce ? 0 : "<0.1");
  return tl;
};
M.ratingIn = (btns) => gsap.from(btns, { autoAlpha: 0, y: dist(20), duration: d(0.4), stagger: d(0.04), ease: "rm.spring", clearProps: "transform" });

// —— 评分后飞出 + 下一张回弹入场 ——
// dirX: -1 向左（忘记）| 1 向右（费力 / 记得 / 秒答）；只有水平方向
M.flyOut = (card, dirX, onDone) => gsap.to(card, {
  x: dirX * innerWidth * 1.1, y: 40, rotation: dirX * 18,
  autoAlpha: 0, duration: d(0.34), ease: "rm.in", onComplete: onDone
});
M.cardIn = (card, behind) => {
  const tl = gsap.timeline();
  tl.fromTo(card, { autoAlpha: 0, y: dist(28), scale: 0.94, rotation: 0, x: 0 }, { autoAlpha: 1, y: 0, scale: 1, duration: d(0.52), ease: "rm.spring", clearProps: "transform" });
  if (behind) tl.from(behind, { y: dist(10), duration: d(0.4), stagger: d(0.05) }, "<");
  return tl;
};

// —— 手势评分：只认水平拖动（左滑忘记 / 右滑记得），Draggable + InertiaPlugin 速度判定 ——
M.swipeRate = (card, { canDrag, onRate }) => {
  const THRESH = 110, VEL = 900; // 位移阈值 px / 甩动速度阈值 px/s
  // Keep the reusable interpolation independent of Draggable's transform cleanup.
  const angle = { value: 0 };
  const setAngle = gsap.quickSetter(card, "rotation", "deg");
  const tilt = gsap.quickTo(angle, "value", { duration: d(0.2), ease: "power3", onUpdate: () => setAngle(angle.value) });
  let moved = false;
  InertiaPlugin.track(card, "x");
  return Draggable.create(card, {
    type: "x", zIndexBoost: false, minimumMovement: 6, allowContextMenu: true, dragClickables: false, allowNativeTouchScrolling: true,
    onPress() { moved = false; if (!canDrag()) { this.endDrag(); return false; } card.classList.add("is-dragging"); },
    onDrag() { moved = true; tilt(gsap.utils.clamp(-14, 14, this.x / 16)); },
    onRelease() {
      card.classList.remove("is-dragging");
      tilt.tween.pause();
      if (!canDrag() || !moved) return;
      const vx = InertiaPlugin.getVelocity(card, "x");
      if (Math.abs(this.x) > THRESH || Math.abs(vx) > VEL) {
        const dirX = Math.sign(this.x || vx);
        return onRate(dirX < 0 ? 1 : 3, dirX);
      }
      angle.value = 0;
      gsap.to(card, { x: 0, rotation: 0, duration: d(0.6), ease: "elastic.out(1, 0.55)" }); // 未过阈值：阻尼回弹
    }
  })[0];
};

// —— 拆卡：候选卡逐条出现 ——
M.streamIn = (el) => gsap.from(el, { autoAlpha: 0, y: dist(12), scale: 0.98, duration: d(0.4), clearProps: "transform" });

// —— 审核：删除一张（其余卡用 Flip 补位）/ 整批通过 / 整批撤销 ——
M.removeCard = (el, container) => {
  const tl = gsap.timeline();
  tl.to(el, { autoAlpha: 0, x: dist(40), duration: d(0.22), ease: "rm.in" });
  tl.add(() => { const st = Flip.getState(container.children); el.remove(); Flip.from(st, { duration: d(0.4), ease: "rm.inOut" }); });
  return tl;
};
M.batchCommit = (cards) => gsap.to(cards, { autoAlpha: 0.35, scale: 0.98, duration: d(0.3), stagger: d(0.03) });
M.batchUndo = (cards) => gsap.to(cards, { autoAlpha: 1, scale: 1, duration: d(0.3), stagger: { each: d(0.03), from: "end" }, clearProps: "transform" });

// —— 记忆库：回跳原文（滚动到证据句 + 光晕脉冲）——
M.jumpToEvidence = (scroller, mark) => {
  const tl = gsap.timeline();
  const heading = scroller.querySelector(".source-heading");
  const offsetY = heading ? Math.max(80, heading.offsetHeight + 16) : 80;
  tl.to(scroller, { scrollTo: { y: mark, offsetY }, duration: d(0.6), ease: "rm.inOut" });
  tl.fromTo(mark, { "--pulse": 0 }, { "--pulse": 1, duration: d(0.35), yoyo: true, repeat: 1, ease: "sine.inOut" }, "-=0.1");
  return tl;
};

// —— 开训编排：构成条与出场序列 ——
M.planIn = (root) => {
  const tl = gsap.timeline();
  tl.from(root.querySelectorAll(".compose i"), { scaleX: 0, transformOrigin: "left center", duration: d(0.6), stagger: d(0.08), ease: "rm.out" });
  tl.from(root.querySelectorAll(".seq i"), { autoAlpha: 0, y: dist(10), duration: d(0.3), stagger: { amount: d(0.5) } }, env.reduce ? 0 : "<0.2");
  return tl;
};

export { gsap, Flip, Draggable, InertiaPlugin };
export const Motion = M;
export default M;
