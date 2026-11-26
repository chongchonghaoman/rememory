# RE:MEMORY v3 设计规范

> 版本：v3-design-1（2026-11-26）。出稿方是设计负责人，Codex 照本规范实现。
> 本规范以可运行样稿为准：`design/mockup/`（index.html、styles.css、motion.js、app.js）。样稿和本文不一致时，先停下来问，不要自行取舍。
> 引擎层（engine.js、db.js、recommend.js、ai.js、edge-functions 契约）不动，本规范只管界面、交互、动效。

## 0. 文件索引

| 路径 | 内容 |
|---|---|
| `design/mockup/index.html` | 13 个画面的高保真样稿，hash 路由，可直接双击打开 |
| `design/mockup/styles.css` | 全部 token 与组件样式（实现时可直接作为 `app/assets/app.css` 的起点） |
| `design/mockup/motion.js` | 动效层（GSAP UMD 版，供样稿双击可开） |
| `design/reference/js/motion.js` | 同一份动效层的 ESM 版，已在 Chromium 实测可加载，Codex 直接拷进 `app/js/motion.js` |
| `design/reference/vendor/gsap/` | GSAP 3.15.1 的 ESM 源文件（index.js、gsap-core.js、CSSPlugin.js、CustomEase.js、Flip.js、Draggable.js、InertiaPlugin.js、DrawSVGPlugin.js、ScrollToPlugin.js、utils/） |
| `design/mockup/fonts/` | Geist（正体+斜体可变字重）、Geist Mono、Instrument Serif Italic（均为 OFL 授权） |
| `design/shots/` | 每个画面 390×844、430×932、1440×900 三档截图；`full/` 下为整页长图 |
| `design/shots/collage-*.png` | 给用户看的三张拼图 |

画面与样稿 hash 对照：`#empty` 空状态 / `#splitting` 拆卡中 / `#review` 审核 / `#home` 首页 / `#switcher` 空间切换器 / `#plan` 开训编排 / `#card-front` 训练卡正面 / `#card-back` 训练卡揭示 / `#library` 记忆库 / `#library-source` 原文回跳 / `#insights` 洞察 / `#home-light` 浅色首页 / `#settings` 设置。样稿 URL 加 `?shot=1` 会隐藏右上角「样稿目录」并把动效快进 20 倍，只用于截图。

---

## 1. 设计理念

RE:MEMORY 是一台安静的记忆仪器。界面只回答两件事：此刻你还记得多少，接下来该练什么。近黑底色上只有一种电光紫，它只标在需要你动手的地方：开始训练、证据原句、正在变淡的卡。大数字是主角，图表做配角，玻璃只出现在浮在内容上方的控制层。每一次出现和消失都有来处和去处，动效用来解释状态变化，不做表演。

## 2. 与 v2 的差异对照

v2 线上截图：`/workspace/remem-v3/shots/live-v2-*.png`。

| 维度 | v2（被否） | v3 |
|---|---|---|
| 底色 | 白灰中性（#F5F5F3 一类） | 深色优先 #08080B + 顶部紫色光晕；浅色为可切换的第二主题 |
| 强调色 | 黑色主按钮，无强调色 | 唯一电光紫 #7C5CFF（浅色 #5B3DF5），带发光 |
| 分隔方式 | 1px 细灰边框 | 无描边；用表面明度阶梯 s1→s4 + 顶部 1px 内高光区分层级 |
| 导航 | 手机底部五 tab（中枢/训练/捕获/记忆库/洞察）；桌面左侧五项侧栏 | 底部浮动玻璃条「今日 / 记忆库 / 捕获」三项；洞察、设置收进空间切换器（顶栏搜索图标或 ⌘K） |
| 首页 | 一张白卡 + 两个按钮（含旅行日语词包） | 空库时首页就是捕获框；有数据时是 Bento 记忆状态面板，只有一个主按钮「开始」 |
| 字体 | 系统黑体单一字重 | Geist 粗斜体大数字 + 中文系统黑体正文 + Instrument Serif 斜体做日期/点缀 |
| 训练 | 普通页面里的卡片 | 全屏沉浸卡流，倾斜卡堆，每卡显示「为什么现在出现」，左右滑动评分 |
| AI 结果 | 无证据展示 | 每张候选卡带证据原句 + 段/句位置 + 把握度，可合并、整批撤销 |
| 预装内容 | 旅行日语 300 词包、JMdict 子集 | 零预装；示例数据只存在于样稿 |
| 动效 | CSS 过渡零散 | GSAP 统一动效层，4 条缓动、3 档时长 |

---

## 3. 信息架构与导航

### 3.1 空间（不是 tab）

产品只有四个「空间」和两个「流程」：

- 空间：今日（首页）、记忆库、洞察、设置。
- 流程：捕获（输入 → 拆卡中 → 审核 → 入库试背），训练（编排 → 卡流 → 收尾）。

流程是全屏的，进入后隐藏底部操作条，左上角只有 ✕（44×44）返回来处。

### 3.2 底部浮动玻璃操作条（dock）

- 位置：`position:fixed; left:50%; bottom:max(16px, env(safe-area-inset-bottom)); transform:translateX(-50%)`，宽度 `max-content`，内部 `white-space:nowrap`，内边距 6px，按钮间距 6px，胶囊形玻璃底。
- 结构（从左到右）：`[● 今日]` `[● 记忆库]` `|` `[＋ 捕获]`。
  - 「今日」「记忆库」是两个导航项 `.nav-item`：高 52px，左右内边距 16px，17px/600，6px 圆点在文字前。默认文字 t2、圆点 t3；当前所在空间加 `.cur`（并写 `aria-current="page"`）：文字 t1、底色 rgba(255,255,255,.09)（浅色 rgba(20,10,60,.06)），圆点变强调色并发光。
  - 分隔线 `.dock-sep`：1×28px，颜色 --glass-hl，左右外边距 2px。
  - 「捕获」`.capture-fab`：高 52px，--s3 底（浅色 --s2）+ 内高光，＋图标 20px + 「捕获」17px/600；桌面在文字后附 `⌘V` 键帽。它进入捕获流程，不是空间。
- 在洞察页时两个导航项都不加 `.cur`（页面 H1 已写「洞察」）。
- 实测尺寸（样稿）：390 宽时整条 310×64，三个按钮 80 / 97 / 98 × 52，左右各留 40px；430 宽时同为 310 宽；1440 宽时 358×64（捕获含键帽 146 宽）。所有可点目标 ≥44px。
- 理由：用户要求记忆库一点即达，所以它和今日并列成为两个常驻导航项。底栏只放三项，洞察和设置不进底栏，保持「少数常用入口 + 一个捕获」，不会变成五 tab。首页能被点的大目标仍只有 Bento 里的「开始」；底栏属于控制层，按钮都不用强调色底。底部居中便于单手拇指操作。
- 出现范围：今日、记忆库、洞察。流程页和设置页不显示。
- 实现要求：dock 和切换器放在视图容器之外（样稿里 dock 写在各 section 内只是为了静态演示），这样视图切换时它们不随视图位移；点导航项走 11.4 的视图切换。

### 3.3 空间切换器（同时是命令面板）

- 触发：点顶栏右侧搜索图标（今日、记忆库、洞察三页都有，`aria-label="搜索或切换空间"`）、桌面 `⌘K / Ctrl+K`。`Esc` 或点遮罩关闭。洞察和设置只从这里进入。
- 形态：玻璃浮层，`bottom:88px`（桌面 100px），左右各 12px，`max-width:420px` 居中，圆角 28px，内边距 10px。
- 内容：顶部搜索框（52px 高，「搜索卡片或跳转…」+ ⌘K 键帽）；下面 4 行空间项，每行 64px 高：40×40 图标块 + 名称（17px/600）+ 一行实时状态（15px，t2）。
  - 今日：「24 张待训练」
  - 记忆库：「128 张 · 3 份资料」
  - 洞察：「可提取率 87%」
  - 设置：「目标保留率 90%」
- 当前空间行加 `.cur`：底色 rgba(255,255,255,.07)，图标块变强调色并发光。
- 遮罩：`rgba(4,4,8,.55)` 全屏。

### 3.4 顶栏

- 空间页：透明渐变顶栏（从 --bg 渐变到透明），高 64px（桌面 72px）。左：品牌字标（10px 旋转 45° 的紫色方块 + `RE:MEMORY`，冒号用 --acc-hi）；右：搜索图标（44×44，打开空间切换器）。示例数据标签只在样稿出现。
- 流程页：玻璃顶栏 `.flowbar`，高 64px，`✕ + 标题 + 右侧次要动作`（如「停止」「撤销整批」）。

### 3.5 首次打开

库里没有卡时，任何入口都直接落到捕获空状态（`#empty`）。不显示 dock、不显示引导页。右上角只有设置图标。

---

## 4. 设计 token

所有值已写在 `styles.css` 的 `:root` 和 `[data-theme="light"]` 中，直接沿用。

### 4.1 颜色

| token | 深色（默认） | 浅色 | 用途 |
|---|---|---|---|
| --bg | #08080B | #F4F3F8 | 页面底色 |
| --aura | rgba(124,92,255,.22) | rgba(91,61,245,.12) | 顶部径向光晕（body::before，高 70vh） |
| --s1 | #111117 | #FFFFFF | 一级表面：Bento 格、卡片 |
| --s2 | #18181F | #F1EFF7 | 二级表面：卡内块、证据框、安静按钮 |
| --s3 | #22222B | #E7E4F0 | 三级：进度底槽、捕获按钮 |
| --s4 | #2C2C37 | #DAD6E6 | 四级：悬停、拖动条 |
| --hl | rgba(255,255,255,.06) | rgba(255,255,255,.9) | 表面顶部 1px 内高光 `inset 0 1px 0`，替代描边 |
| --t1 | #F3F3F6 | #121218 | 正文、标题 |
| --t2 | #BDBDCA | #43435A | 次要说明（仍是正文级对比度） |
| --t3 | #9191A2 | #5F5F75 | 元信息、占位符（最低一级，不用于正文） |
| --acc | #7C5CFF | #5B3DF5 | 唯一强调色：主按钮、进度、选中 |
| --acc-hi | #A48EFF | #5B3DF5 | 深色下的强调文字、曲线 |
| --acc-ink | #FFFFFF | （同） | 强调色上的文字 |
| --acc-soft | rgba(124,92,255,.16) | rgba(91,61,245,.10) | 强调色淡底：原因条、「原文」按钮、高亮 |
| --glow | 0 0 0 1px rgba(164,142,255,.35), 0 10px 40px -8px rgba(124,92,255,.65) | 0 0 0 1px rgba(91,61,245,.25), 0 12px 32px -10px rgba(91,61,245,.45) | 主按钮发光 |
| --danger | #FF8A7A | #C8412E | 只用于低把握提示、低可提取率环（<45%）、「清空」 |
| 状态绿 | #5EE2A0（带同色 10px 光点） | 同 | 只用于设置页「AI 拆卡 可用」的状态点 |
| --glass | rgba(30,30,40,.58) | rgba(255,255,255,.66) | 控制层玻璃底 |
| --glass-hl | rgba(255,255,255,.10) | rgba(255,255,255,.9) | 玻璃顶部高光 |
| --shadow | 0 24px 60px -24px rgba(0,0,0,.8) | 0 20px 50px -24px rgba(40,30,90,.28) | 浮层投影 |

五维分类色（只做标签文字色 + 14% 同色底，`color-mix(in srgb, 色 14%, transparent)`，不发光，不用于按钮）：

| 维度 | class | 深色 | 浅色 |
|---|---|---|---|
| 资料集 | .k-set | #E8C987 | #8A6410 |
| 主题 | .k-topic | #86D9BF | #11795C |
| 来源 | .k-src | #98BDFF | #2557B8 |
| 语言 | .k-lang | #F2A9C6 | #A8366A |
| 卡型 | .kind | #CDBDFF | #5B3DF5 |

规则：
- 电光紫是全站唯一会发光的颜色。一屏内最多一个 `.btn-primary`。
- 浅色模式的表面用阴影 `0 1px 0 rgba(255,255,255,.9) inset, 0 1px 2px rgba(20,10,60,.05), 0 8px 24px -12px rgba(20,10,60,.12)` 代替深色的内高光。
- 深色下正文 t1 对 --bg 约 18:1，t2 约 11:1，t3 约 6:1，均高于 WCAG AA。

### 4.2 字体

```css
--font-ui:"Geist","PingFang SC","HarmonyOS Sans SC","MiSans","Noto Sans SC","Noto Sans CJK SC","Microsoft YaHei UI","Microsoft YaHei",system-ui,sans-serif;
--font-num:"Geist","PingFang SC","Noto Sans CJK SC",sans-serif;
--font-mono:"Geist Mono","SF Mono",ui-monospace,monospace;
--font-serif:"Instrument Serif","Songti SC","Noto Serif CJK SC",serif;
```

- Geist 放在栈首，只负责拉丁字母和数字；中文自动落到各平台系统黑体（苹方 / 鸿蒙 / MiSans / 思源 / 微软雅黑）。中文不打包字体文件。
- 自托管字体文件（`app/assets/fonts/`，从 `design/mockup/fonts/` 拷贝），`font-display:swap`：
  - `Geist-VariableFont_wght.ttf`（正体 100–900）
  - `Geist-Italic-VariableFont_wght.ttf`（斜体 100–900，大数字用）
  - `GeistMono-VariableFont_wght.ttf`（键帽、序号）
  - `InstrumentSerif-Italic.ttf`（记忆库日期分组、「vs」、空状态的「放进来」）
- 大数字 `.big`：`font-family:var(--font-num); font-style:italic; font-weight:700; letter-spacing:-.05em; line-height:.9`。首页可提取率加渐变文字 `linear-gradient(180deg, var(--t1) 30%, var(--acc-hi) 140%)`。
- 数字一律 `font-variant-numeric: tabular-nums`（`.num`）。
- body：`font-size:17px; line-height:1.65`，开启 `-webkit-font-smoothing:antialiased`。

### 4.3 字号阶梯

| 级别 | 手机 | 桌面 | 字重 | 用在 |
|---|---|---|---|---|
| Hero 数字 | 112px（≥420px 时 124px） | 184px | 700 斜 | 首页可提取率 |
| 大数字 L | 88px | 88px | 700 斜 | 洞察整库可提取率 |
| 大数字 M | 56–64px | 同 | 700 斜 | Bento 统计格、洞察「会变淡的卡」 |
| Display | 34px | 52–56px | 650–700 | 空状态标题、编排页标题 |
| H1 | 26–30px | 34–40px | 650–700 | 页面标题 |
| 训练题面 | 28px（揭示后 22px） | 36px（揭示后 26px） | 650 | 卡片问题 |
| H2 | 22px | 30px | 650 | 首页 CTA 标题 |
| 卡片标题 | 17–19px | 同 | 600–650 | 候选卡、库卡 |
| 正文 | 17px | 17px | 400–500 | 全站正文；训练答案 20px |
| 输入 | 18px | 18px | 400 | 捕获输入框（≥16px，避免 iOS 缩放） |
| 次要 | 15–16px | 同 | 400–500 | t2 说明 |
| 元信息 | 13–14px | 同 | 500–600 | 键帽、示例标签、序号，最小 13px，不用于正文 |

### 4.4 圆角、间距、尺寸

- 圆角：`--r-sm 12` / `--r-md 16` / `--r-lg 20` / `--r-xl 24` / 胶囊 `999`。训练卡、原文抽屉、切换器、捕获框用 28px。
- 间距：4 / 8 / 12 / 16 / 20 / 24 / 32 / 40 / 48 / 64。页面左右边距：手机 20px，桌面 40px，内容最大宽 1240px。Bento 间距：手机 12px，桌面 16px。
- 触控目标 ≥44px：图标按钮 44×44；主按钮 52px，大主按钮 `.btn-lg` 64px；评分按钮 76px 高；dock 按钮 52px。
- 页面：`.page{padding-top:76px; padding-bottom:132px}`（底部给 dock 留位），桌面顶部 96px。

### 4.5 阴影、发光、玻璃

- 发光只有三处：主按钮 `--glow`；紧急 Bento 格 `.urgent`（1px 紫色外圈 + 右下角 220px 径向紫光）；曲线 `.glowline{filter:drop-shadow(0 0 8px rgba(164,142,255,.8))}`。
- 训练卡阴影：`inset 0 1px 0 var(--glass-hl), 0 0 0 1px rgba(255,255,255,.04), 0 40px 80px -30px rgba(0,0,0,.85), 0 0 90px -40px rgba(124,92,255,.6)`。
- 玻璃 `backdrop-filter: blur(28px) saturate(170%)` 只用于：dock、流程顶栏（blur 24 / saturate 160）、底部操作条 `.actionbar`、空间切换器（blur 32 / saturate 180）。Bento 格、卡片、列表一律用实色表面，不用玻璃（iOS 滚动时大面积玻璃会抖）。

### 4.6 断点

| 档位 | 范围 | 主要差异 |
|---|---|---|
| 手机 390 | <420px | 基准布局 |
| 手机 430 | 420–479px | Hero 数字 124px；其余同 390 |
| 平板 | 480–1023px | 捕获框工具按钮显示文字（<480 只显示图标） |
| 桌面 1440 | ≥1024px | 12 栏 Bento、双栏审核/编排/记忆库、dock 结构不变，捕获按钮附 ⌘V 键帽 |

---

## 5. 通用组件

| 组件 | class | 规格 |
|---|---|---|
| 主按钮 | .btn.btn-primary | 高 52，胶囊，--acc 底白字 17px/600，--glow；按下 scale .97 |
| 大主按钮 | .btn-lg | 高 64，19px，左右 32 |
| 安静按钮 | .btn-quiet | --s2 底，内高光 |
| 幽灵按钮 | .btn-ghost | 无底，t2 字，悬停 --s2 |
| 图标按钮 | .iconbtn | 44×44 圆，图标 22px |
| 标签 | .chip | 高 30，14px/600；分类标签叠加 .k-* 色 |
| 表面格 | .tile | --s1，圆角 24，内边距 22 |
| 证据框 | .evidence | --s2，圆角 16，左侧 3px 紫色竖条，16px/1.7 正文 + 「原文 · 第 n 段 · 第 n 句」链接（14px/600，--acc-hi，行高 32） |
| 原因条 | .reason | --acc-soft 底，圆角 16，✦ 图标 + 「为什么现在出现」加粗紫字 + 原因句 |
| 可提取率环 | .ring | 44×44，SVG 圆 r=19、描边 4，底槽 --s3，进度 --acc-hi（<45% 用 --danger），中间 13px 数字 |
| 「原文」按钮 | .jump | 高 44，--acc-soft 底，--acc-hi 字 |
| 分段选择 | .seg | --s2 槽，按钮高 40，选中 --s4 |
| 提示条 | .toast | 居中底部 bottom 96px（桌面 110），--s3 胶囊，含操作按钮 |

图标：全部 24×24 线性图标，描边 2，圆端点（样稿 `<symbol>` 已给出 path，可直接复用）。不使用 emoji。

---

## 6. 逐屏规范

每屏都写：布局、组件、状态（空/加载/错误/有数据）、三档差异。示例文字仅为说明，产品里全部来自真实数据。

### 6.1 捕获 · 空状态 / 输入（`#empty`）

布局（手机）：
- 顶栏：字标 + 设置图标。
- 内容垂直居中，`max-width:760px`，上 96 下 48 内边距：
  1. 标题 34px/650：「把想记住的东西」换行，「放进来」用 Instrument Serif 斜体、--acc-hi、1.08em。
  2. 说明 17px t2：「一段文章、一页笔记、一个刚学到的概念都可以。它会被拆成卡片，由你过目后入库。」
  3. Prompt 框：--s1，圆角 28，内边距 20/20/14，阴影 `inset 0 1px 0 var(--hl), 0 0 0 1px rgba(164,142,255,.22), 0 30px 80px -30px rgba(124,92,255,.55)`。textarea 18px/1.7，最小高 168px（桌面 200px），无边框无外框线；占位「粘贴或输入一段内容…」。
  4. 框底栏：左「粘贴」「导入文件」（44px 高 .toolbtn；<480px 只显示图标，带 aria-label），右主按钮「拆成卡片 →」。
  5. 三步提示：①拆卡 —— ②你来审核 —— ③入库即试背（编号 24px 圆形 Geist Mono）。
- 不是聊天框：没有消息气泡、没有历史对话，提交后整屏切换到拆卡页。

状态：
- 空输入：主按钮置灰（`disabled`），不响应点击（样稿未画此态）。
- 有输入：主按钮可用。
- 字数过长：不拦截，AI 按分段游标分页处理。
- 桌面：标题 52px；支持全局粘贴（任意空间 ⌘V 直接带入此页）。

### 6.2 捕获 · 拆卡中（`#splitting`）

布局：
- 流程顶栏：✕ +「正在拆卡」+ 右侧「停止」（幽灵按钮，44 高）。
- 手机单列：
  1. 进度格：资料标题 + 大数字「7」+「张候选 · 第 2 / 3 段」；下面按 `section_count` 画分段进度条（高 6，间距 6），已完成段 --acc，当前段左 40% 紫色 + 扫光动画（CSS `sweep` 1.4s）。
  2. 原文格：17px/1.85 t2 正文，已拆出的证据句用 `mark`（--acc-soft 底 + 2px 紫色下划线），正在处理的句子 `mark.scan`（渐变底 + 呼吸）。手机上原文格最高 236px，底部渐隐遮罩。
  3. 「逐张出现」+ 右侧「已用 6 秒」；候选卡 `.ghost-card` 逐条淡入，末尾两张骨架卡（shimmer 1.3s）。
- 桌面：两栏 `1.25fr 1fr`，左原文右候选。

状态：
- 加载：如上。
- 错误：在候选列表顶部出现一张错误卡（--s1 + 1px --danger 外圈），文案见第 8.3 节，按钮「重试」「回到输入」。已拆出的卡保留，可直接去审核。
- 完成：自动以视图切换进入审核页。
- 停止：保留已拆出的候选，进入审核。

### 6.3 捕获 · 审核（`#review`）

布局（手机）：
- 流程顶栏：✕ +「审核候选卡」+ 右侧「撤销整批」（带撤销图标）。
- 头部：资料集标签（.k-set）；H1「拆出 8 张，已为你勾选 7 张」；说明「每张都附上原文句子和位置，点「原文」能回到那一句。」
- 合并建议卡 `.merge`：紫色渐变底 + 紫色外圈；标题「这两张在问同一件事」；两张卡的问题并列；按钮「合并为一张」（主）「都保留」（安静）。按钮高 44。
- 候选卡 `.cand`：标签行（卡型 .kind + 主题 .k-topic + 右侧「把握 96%」）；问题 19px/650；答案 17px；证据框；底栏左侧 44×44 勾选圆钮，右侧编辑、删除图标钮。已勾选态 `.is-on`：1.5px 紫色外圈，勾选钮变紫发光。
- 把握度 < 0.7 的卡默认不勾选，把握文字改 --danger 并写「请核对」。
- 底部玻璃操作条 `.actionbar`：「全选」（安静）+「通过 7 张并试背」（主，flex:1）。数字随勾选实时变化。
- 通过后提示条：「已入库 7 张」+「试背 3 张」（主）+「撤销」（安静）。
- 桌面：两栏 `1fr 360px`，右侧粘性侧栏「这一批」列出各卡型数量，并说明「入库后会先给你试背其中 3 张，之后按记忆曲线自动排进训练。」底部操作条宽 640 居中。

状态：
- 空（AI 返回 0 张）：显示 `ai_no_valid_cards` 文案 + 「回到输入」。
- 全部删除：主按钮禁用，文案变「没有要入库的卡」。
- 撤销整批：回到输入页，输入框内容保留。

### 6.4 首页 · 记忆状态 Bento（`#home`）

布局（手机 2 栏，间距 12）：
1. 问候区：H1「下午好，库里有 128 张卡」；副句「今天有 6 张正在变淡，先把它们找回来。」
2. Hero 格（跨 2 栏，最小高 236）：「此刻可提取率」+ 小字「预测值」；超大数字 87%；说明「如果现在随机抽一张，你大约有 87% 的把握答出来。」；底部铺满一条面积 sparkline（高 72，透明度 .75）。
3. CTA 格（跨 2 栏，紫色渐变底）：「开始今天的训练」；「24 张 · 约 9 分钟 · 高风险优先」；整宽大主按钮「开始 →」。这是本页唯一主按钮。
4. 高风险格（1 栏，`.urgent` 发光）：大数字 6；「可提取率低于 55%，最低一张只剩 41%」。
5. 今日待回收格（1 栏）：大数字 18；「今天到期，按时复习间隔会拉长」。
6. 遗忘预测格（跨 2 栏）：7 天曲线（实线：不训练；虚线：今天训练），图例「不训练：7 天后约 71%」「今天训练：保持在 90% 上下」。
7. 易混对格（跨 2 栏）：一对并排卡 + 中间斜体「vs」；下面一行另一对及其可提取率。

动态重排：除 Hero 和 CTA 固定在前，其余四格按紧急度排序，最紧急的一格加 `.urgent`。紧急度：高风险数 > 0 时高风险最前；否则待回收；易混对只有存在时才出现。

桌面（12 栏，间距 16）：Hero 占 1–5 栏、跨 2 行（最小高 420，数字 184px，sparkline 铺底 150 高）；CTA 占 6–12 栏，左文案右按钮；高风险 4 栏、待回收 3 栏（与 Hero 第二行并排）；遗忘预测 7 栏、易混对 5 栏。

状态：
- 空库：不显示首页，直接是 6.1。
- 有卡但今天无到期：CTA 改为「今天没有到期的卡」+ 安静按钮「自由练习」（自由练习不写 FSRS），Hero 照常。
- 加载：各格显示骨架（同 .ghost-card.skeleton 的 shimmer），大数字位置先空，不显示 0。

### 6.5 空间切换器（`#switcher`）

见 3.3。打开时底层页面保留，盖遮罩。

### 6.6 开训编排（`#plan`）

布局（手机）：
- 流程顶栏：✕ +「本节编排」。
- 头部：小标题「今天这一节」（--acc-hi 15px）；Display「24 张，大约 9 分钟」（数字斜体）；说明「按遗忘风险排好了顺序，同一主题不会连着出现。」
- 构成条：高 14，圆角 7，段间 3px：高风险（--acc-hi）、今日到期（--acc）、易混对（斜纹）、新卡（--s4），宽度按数量比例。
- 图例 2×2 格：大数字 + 色块 + 名称（高风险 6 / 今日到期 13 / 易混对 1 对 / 新卡 3）。
- 「出场顺序」：24 个 26×34 小方块，按推荐层给出的真实顺序着色并写序号（高风险块上用深色字 #1A1033）。
- 理由列表（4 条，`.why`：36px 紫色图标块 + 粗标题 + 说明）：
  - 高风险放在前半程：6 张卡的可提取率低于 55%，趁精力好先处理。
  - 易混对隔开出场：「〜たばかり」和「〜たところ」中间隔 3 张，逼你真正区分。
  - 主题交错：经济学、日语语法、产品方法论轮流出现。
  - 累了会提前收尾：连续 3 张答不上来时，本节自动结束，剩下的明天再排。
- 底部：整宽大主按钮「开始训练 →」；下方文字链接「自由练习（不改变复习计划）」（44 高）。
- 桌面：两栏 `1.1fr 1fr`，左构成与顺序，右理由与按钮；标题 56px。

数据来源：全部来自 recommend.js 的候选池与理由，不在界面层计算。

### 6.7 训练卡（`#card-front` / `#card-back`）

布局：
- 全屏，无 dock、无 Bento 元素。
- 顶部 64px：✕（结束本节）+ 分段进度（24 段，高 4，已完成 --acc，当前 --acc-hi 发光）+ 「7 / 24」。
- 卡堆：当前卡 + 后面两张倾斜的影子卡（b1：`translate(10px,14px) rotate(2.4deg) scale(.97)`，透明度 .55；b2：`translate(-8px,26px) rotate(-3deg) scale(.94)`，透明度 .3）。卡宽 100%，`max-width:560px`（桌面 640px），最小高 440（桌面 500），圆角 28，内边距 24（桌面 36）。
- 正面：原因条（「为什么现在出现」+ 理由）→ 标签行（主题/卡型/来源）→ 题面 28px 垂直居中 → 底部提示「先在心里答一遍，再点下方或按空格」。卡下方整宽大主按钮「显示答案」。
- 揭示后：题面缩到 22px 上移；答案 20px/1.6（关键词 --acc-hi 加粗）；证据框（「回到原文 · 资料名 · 第 4 段」）；提示改为「左滑忘记 · 右滑记得 · 费力和秒答点下方按钮」。主按钮替换为 4 个评分按钮。
- 评分按钮：4 等分网格，间距 8，高 76，圆角 20，--s1 底；上行名称 17px/650，下行预计间隔 15px t2（数值来自 engine.js 对四个评分的预览，不写死）。顺序：忘记 / 费力 / 记得 / 秒答。
- 键盘：空格揭示，1–4 评分。
- 手势：揭示后才可拖动，只认水平方向：左滑 = 忘记，右滑 = 记得。费力、秒答只能点按钮（或按 2、4）。竖向手指移动交给页面，卡片不跟随。详见 11.10。
- 自由练习模式：顶栏进度旁加「自由练习」标签；评分只记事件，不写调度状态。

状态：
- 收尾（本节完成或疲劳提前结束）：卡堆位置换成收尾卡，写本节练了几张、可提取率变化，按钮「回到今日」。
- 错误（读写失败）：卡片内显示错误文案 + 「再试一次」，不丢当前进度。

### 6.8 记忆库（`#library` / `#library-source`）

布局（手机）：
- 顶栏 + H1「记忆库」+ 搜索框（52 高胶囊，「搜卡片、原文或出处」，输入 17px）。
- 五维筛选行（横向滚动，左右出血）：资料集 3 / 主题 7 / 来源 3 / 语言 2 / 卡型 5，每个 44 高胶囊，用对应分类色和 14% 底，字 16px/600。点开为该维度的值列表（底部抽屉，结构同原文抽屉）。
- 按捕获时间分组（叙事画廊式）：组头 Instrument Serif 斜体 34px 日期（「今天」「11 月 20 日」）+ 15px 说明「从《经济学：选择的代价》捕获 7 张」。
- 库卡 `.lcard`：可提取率环 + 问题（17/600）+ 答案摘要（15px 单行省略）+ 「原文」按钮。选中态 1.5px 紫色外圈。填空题空格用 `.blank`（3.2em 宽、2px --acc-hi 下划线）。
- 易混对 `.pairbox`：紫色外圈；头部「易混对」+ 右侧标签「上次答反 2 次」；两卡并排 + 「vs」；下面「分辨要点：」一句。成对的两张卡在库中只以成对形式出现一次。
- 原文回跳（手机）：点「原文」从底部升起抽屉（最高 86vh，圆角 28 28 0 0，顶部 40×5 拖动条）：资料名 20px + 「捕获于 11 月 25 日 · 第 1 段 · 第 1 句」+ ✕；原文 17px/1.9，证据句 `mark` 用紫色外圈 + 光晕，并自动滚到可见；底部「这段还有 2 张卡」（安静）「试背这张」（主）。
- 桌面：两栏 `1fr 480px`，右侧常驻原文面板（粘性 top 96，最大高 `calc(100vh - 120px)` 内部滚动）；点任一卡的「原文」时面板内滚动到证据句并脉冲高亮。搜索框 420 宽放在标题右侧。

状态：
- 空库：显示一句「库里还没有卡」+ 主按钮「去捕获」。
- 搜索无结果：「没有找到包含"xx"的卡片或原文」。
- 原文缺失（旧数据无 offset）：「原文」按钮置灰并写「这张卡没有记录原文位置」。

### 6.9 洞察（`#insights`）

只报记忆状态，不出现连胜、打卡、学习时长。

布局（手机单列，所有格跨 2 栏）：
1. H1「洞察」+「这里只看记忆本身：你记住了多少，哪些正在变淡。」
2. 整库可提取率：大数字 88px「87%」+「目标 90%，差 3 个点」；30 天曲线（实线）+ 竖线标「今天」+ 预测（虚线，透明度 .55）；图例。
3. 未来 7 天会变淡的卡：大数字 31 + 7 根发光柱（周几标签）。
4. 主题覆盖 · 平均可提取率：每行「主题名 / 进度条（高 10）/ 百分比」，行高 44。
5. 高风险清单（.urgent）：每行问题 + 可提取率，点击直接进入该卡的训练。
- 桌面 12 栏：整库 8 栏 + 7 天 4 栏；主题覆盖 6 栏 + 高风险 6 栏。标题 40px，曲线高 200。

状态：卡片少于 5 张时，曲线格显示「再积累几次复习，曲线会更准」，大数字照常显示。

### 6.10 设置（`#settings`）

- 流程顶栏 ✕ +「设置」；一句「默认值已经适合大多数人，通常不需要改。」
- 第一组：目标保留率（85% / 90% / 95% 分段，默认 90%）；外观（深色 / 浅色）。
- 第二组：AI 拆卡（右侧绿色状态点 +「可用」/ 未配置时「不可用」）；导出全部数据（卡片、复习记录与原文，JSON）；清空本机数据（--danger 文字按钮，二次确认前先引导导出）。
- 每行最小高 64，内容最大宽 720 居中。

### 6.11 浅色模式（`#home-light`）

由 `<html data-theme="light">` 切换，保存在 localStorage `rm-theme`。所有页面同一套结构，只换 token；浅色下 Bento 用投影代替内高光，大数字渐变改为 --t1 → --acc。

---

## 7. 文案规范

- 用正面陈述说清事实和下一步：「今天有 6 张正在变淡，先把它们找回来。」
- 不用二元对仗句式和口号式排比，不用「赋能」「智能」「一键」这类词。
- 数字用阿拉伯数字，单位前后留空格（「24 张」「约 9 分钟」）。
- 不出现旧名 WordVoyage / LexiRoam。

---

## 8. AI 接口字段映射

### 8.1 请求

`POST /api/ai/import`，body：`{ text, excludedFronts, excludedEvidence, pageSize: 12, sectionCursor, mode: "flashcards", locale: "zh-CN" }`。

| 界面 | 对应 |
|---|---|
| 捕获框内容 | `text` |
| 已审核/已拆出的问题 | `excludedFronts`（避免重复） |
| 已用过的证据句 | `excludedEvidence` |
| 分段进度条当前段 | `sectionCursor`（分段序号） |

### 8.2 响应 → 界面

| 字段 | 界面位置 |
|---|---|
| `section_count` | 拆卡页分段进度条段数、「第 n / N 段」 |
| `next_section_cursor`、`has_more` | 是否继续拉下一页；`has_more=false` 或连续 2 页为空时进入审核 |
| `items.length` 累计 | 拆卡页大数字「7 张候选」 |
| `model` | 不在界面显示，写入文档元数据 |
| `item.front / question / term` | 候选卡问题、训练题面、库卡标题 |
| `item.back / answer / definition` | 候选卡答案、训练答案、库卡摘要 |
| `item.kind` | 卡型标签（问答 / 填空 / 对比辨析 / 顺序流程 / 场景应用） |
| `item.term`、`reading`、`romaji`、`phonetic` | 训练答案区题面下方的读音行（15px t2），有值才显示 |
| `item.definitionSecondary`、`example` | 训练答案区证据框之前的补充行 |
| `item.language` | 五维中的「语言」 |
| `item.topics`（≤3） | 主题标签；首个主题决定交错分组 |
| `item.evidence` | 证据框正文（审核、训练揭示、原文抽屉高亮） |
| `item.offset_start / offset_end` | 原文 `mark` 的起止；换算为「第 n 段 · 第 n 句」显示 |
| `item.confidence` | 「把握 96%」；<0.7 默认不勾选并提示核对 |
| `item.reason` | 审核卡上展开「为什么拆成这张」（点把握度展开，15px t2） |

### 8.3 错误码文案（显示在拆卡页错误卡）

| 错误码 | 文案 | 操作 |
|---|---|---|
| ai_not_configured | AI 拆卡还没有配置好，可以先手动建卡。 | 去设置 |
| ai_no_valid_cards | 这段内容里没有找到适合做成卡片的句子，换一段试试。 | 回到输入 |
| ai_response_incomplete / ai_progress_stalled / ai_coverage_unverified | 有一部分没拆完，已拆出的卡可以先审核。 | 去审核 / 重试 |
| cross_origin_request_denied | 当前页面地址无法调用拆卡服务，请从正式网址打开。 | — |
| ai_upstream_rejected | 拆卡服务拒绝了这次请求，稍后再试。 | 重试 |
| ai_upstream_timeout / ai_upstream_failed / ai_response_truncated | 先自动缩小 pageSize 重试一次，界面只在重试也失败时显示：拆卡服务暂时没有响应，稍后再试。 | 重试 |

---

## 9. 无障碍

- 所有图标按钮带 `aria-label`；切换器 `role="dialog"`；抽屉打开时焦点移入，关闭后回到触发按钮。
- 输入框字号 ≥16px（实际 18px）。
- 颜色之外都有文字：可提取率环中间有数字，分类标签有文字，评分按钮有名称。
- 尊重 `prefers-reduced-motion`：CSS 关闭关键帧动画，GSAP 时长归零（11.3）。

---

## 10. 视图切换与路由

样稿用 hash 路由演示；产品可沿用原有路由，但必须保证：视图切换一律走 11.4 的「先离场后入场」，不能直接 display 切换造成闪现。

---

## 11. GSAP 动效实现指南

本章的代码全部摘自 `design/reference/js/motion.js`（ESM 版）和样稿 `design/mockup/app.js`，与样稿逐行一致。标为 ```js 的代码块是样稿原文，直接复制；标为 ```javascript 的代码块是产品接线说明（样稿是单页演示，没有这部分），只调用本章已有的函数和 GSAP 公开方法，不引入新参数。

GSAP 版本 3.15.1。所有插件（含原 Club 插件）现已免费可商用，无需任何 token 或私有源。

### 11.1 引入方式：本地 vendor + 原生 ESM（推荐）

项目是原生 ES 模块、无构建，所以把 GSAP 的 ESM 源文件放进仓库，用相对路径 import。不用 CDN：国内访问 jsDelivr/unpkg 不稳定，且 PWA 离线时 CDN 资源拿不到。

1. 拷贝文件（已备好，直接整目录拷）：

```text
design/reference/vendor/gsap/  →  app/vendor/gsap/
  index.js  gsap-core.js  CSSPlugin.js
  CustomEase.js  Flip.js  Draggable.js  InertiaPlugin.js  DrawSVGPlugin.js  ScrollToPlugin.js
  utils/VelocityTracker.js  utils/matrix.js  utils/paths.js  utils/strings.js  utils/PathEditor.js
design/reference/js/motion.js  →  app/js/motion.js
```

（如需更新版本：`npm i gsap@3.15.1` 后从 `node_modules/gsap/` 根目录拷同名 `.js` 和 `utils/`。不要拷 `dist/` 下的 UMD 文件；目录也不要叫 dist/build，box 会清掉这类目录。）

2. 在 `app/js/motion.js` 顶部 import 并注册（样稿原文）：

```js
import { gsap } from "../vendor/gsap/index.js";
import { CustomEase } from "../vendor/gsap/CustomEase.js";
import { Flip } from "../vendor/gsap/Flip.js";
import { Draggable } from "../vendor/gsap/Draggable.js";
import { InertiaPlugin } from "../vendor/gsap/InertiaPlugin.js";
import { DrawSVGPlugin } from "../vendor/gsap/DrawSVGPlugin.js";
import { ScrollToPlugin } from "../vendor/gsap/ScrollToPlugin.js";

gsap.registerPlugin(CustomEase, Flip, Draggable, InertiaPlugin, DrawSVGPlugin, ScrollToPlugin);
```

文件末尾导出：

```js
export { gsap, Flip, Draggable, InertiaPlugin };
export const Motion = M;
export default M;
```

其他模块只从 motion.js 拿 GSAP，不各自 import vendor 文件：

```javascript
import M, { gsap, Flip } from "./motion.js";
```

`registerPlugin` 只在 motion.js 里调用一次。ScrollTrigger 本版不用（页面没有滚动驱动动画），不要引入。

3. Service worker 预缓存：`service-worker.js` 的预缓存清单必须加上以下全部文件，并把缓存版本号（如 `rememory-v3-…`）升一级，否则离线时 motion.js 的 import 会失败、整页白屏：

```text
/js/motion.js
/vendor/gsap/index.js /vendor/gsap/gsap-core.js /vendor/gsap/CSSPlugin.js
/vendor/gsap/CustomEase.js /vendor/gsap/Flip.js /vendor/gsap/Draggable.js
/vendor/gsap/InertiaPlugin.js /vendor/gsap/DrawSVGPlugin.js /vendor/gsap/ScrollToPlugin.js
/vendor/gsap/utils/VelocityTracker.js /vendor/gsap/utils/matrix.js /vendor/gsap/utils/paths.js
/vendor/gsap/utils/strings.js /vendor/gsap/utils/PathEditor.js
/assets/fonts/Geist-VariableFont_wght.ttf /assets/fonts/Geist-Italic-VariableFont_wght.ttf
/assets/fonts/GeistMono-VariableFont_wght.ttf /assets/fonts/InstrumentSerif-Italic.ttf
```

（路径前缀按 app/ 实际部署根目录调整。）验证方法：`design/reference/esm-test.html` 用 http 服务打开后 `window.__ok` 应为 `"3.15.1 function 24"`，表示 ESM 链路与 24 个导出项正常。

样稿为了能双击打开，用的是 `mockup/vendor/gsap/*.min.js`（UMD）加 `<script>` 标签，函数体与 ESM 版完全相同，产品不要照搬这种引入方式。

### 11.2 全局缓动与时长

全站只用 4 条自定义缓动、3 档基础时长。CSS 的 `--ease-out / --ease-io / --d-*` 与这里一一对应，只给 hover 这类 CSS 微过渡用。

```js
// 1. 统一缓动（全站只用这 4 条）
CustomEase.create("rm.out", "0.22,1,0.36,1");      // 进入、展开：快出慢停
CustomEase.create("rm.inOut", "0.65,0,0.35,1");    // 位置互换、布局变化
CustomEase.create("rm.in", "0.55,0,1,0.45");       // 离场：加速离开
CustomEase.create("rm.spring", "M0,0 C0.18,0 0.28,1.16 0.5,1.06 0.66,0.99 0.8,1 1,1"); // 轻回弹，超调约 6%

// 2. 全局默认 + 时长 token（秒）
const T = { fast: 0.16, base: 0.28, slow: 0.42, page: 0.42, stagger: 0.05 };
gsap.defaults({ duration: T.base, ease: "rm.out", overwrite: "auto" });
```

用法约定：
- 进入一律 `rm.out`，离场一律 `rm.in`，布局互换 `rm.inOut`，浮层弹出与卡片入场 `rm.spring`。
- 另外只允许 5 个内置缓动出现在指定位置：数字计数 `power3.out`、曲线绘制 `power2.inOut`、拖拽倾斜 `power3`、未过阈值回弹 `elastic.out(1, 0.55)`、高亮脉冲 `sine.inOut`。
- `overwrite: "auto"` 已全局开启：同一元素被新动画接管时，旧动画的重叠属性自动让位，不会抢帧。

### 11.3 matchMedia：减弱动效与手机/桌面

```js
// 3. 环境：减弱动效 / 手机 / 桌面
const env = { reduce: false, mobile: true };
const mm = gsap.matchMedia();
mm.add({ reduce: "(prefers-reduced-motion: reduce)", desk: "(min-width: 1024px)" }, (ctx) => {
  env.reduce = ctx.conditions.reduce;
  env.mobile = !ctx.conditions.desk;
});
const d = (s) => (env.reduce ? 0 : s); // 所有时长经过它，减弱动效时为 0
const dist = (px) => (env.reduce ? 0 : env.mobile ? px * 0.75 : px); // 手机位移更短
```

规则：
- 每个 tween 的 `duration` 和 `stagger` 都包一层 `d()`；每个位移（x/y 像素值）都包一层 `dist()`。用户开启减弱动效时，所有动画瞬间到位但状态照常切换；手机上位移是桌面的 0.75 倍。
- CSS 侧同时有 `@media (prefers-reduced-motion:reduce){*{animation:none!important;transition-duration:1ms!important}}`，关掉扫光、骨架、呼吸这类 CSS 关键帧。
- 断点与 CSS 一致：1024px。

### 11.4 视图切换（页面/空间/流程之间）

```js
// —— 视图切换：旧视图淡出上移 8px，新视图淡入自下而上 14px，子元素 stagger ——
M.leaveScreen = (el) => gsap.to(el, { autoAlpha: 0, y: -dist(8), duration: d(0.18), ease: "rm.in" });
M.enterScreen = (el) => {
  const tl = gsap.timeline();
  tl.fromTo(el, { autoAlpha: 0, y: dist(14) }, { autoAlpha: 1, y: 0, duration: d(T.page), clearProps: "transform" });
  const kids = el.querySelectorAll("[data-enter]");
  if (kids.length) tl.from(kids, { autoAlpha: 0, y: dist(18), scale: 0.985, duration: d(0.5), stagger: d(T.stagger), clearProps: "transform" }, "<0.06");
  return tl;
};
```

触发时机（样稿 app.js 路由）：先让旧视图离场，离场结束后再显示新视图并入场；入场后执行该视图的专属动效。

```js
function show(route){
  const name=ROUTES[route]||'empty';
  document.documentElement.dataset.theme = route==='home-light' ? 'light' : (localStorage.getItem('rm-theme')||'dark');
  closeAll(true);
  const next=$(`.screen[data-screen="${name}"]`);
  const enter=()=>{
    $$('.screen').forEach(s=>{if(s!==next)s.classList.remove('is-active')});
    next.classList.add('is-active'); scrollTo(0,0);
    M.enterScreen(next); onEnter(name,route,next);
  };
  const prev=current; current=next;
  if(prev&&prev!==next) M.leaveScreen(prev).eventCallback('onComplete',enter); else enter();
}
```

CSS 只负责显隐：`.screen{display:none}` `.screen.is-active{display:block}`。不要再给 .screen 写 opacity/transform 过渡，否则会和 GSAP 打架。

`clearProps: "transform"` 是必须的：入场结束后清掉 transform，视图内 `position:fixed` 的元素（抽屉、提示条）才会相对视口定位。即便如此，dock 和切换器仍要放在视图容器外（3.2）。

### 11.5 Bento 与各页内容的入场 stagger

入场 stagger 由 11.4 的 `enterScreen` 统一完成：给需要逐个浮现的块加 `data-enter` 属性即可，间隔 `T.stagger = 0.05s`，每块 0.5s、上移 18px（手机 13.5px）、从 0.985 放大到 1。样稿用一行选择器批量打标，产品里直接写在模板上：

```js
$$('.bento > .tile, .hello, .ins-head, .ins-grid > .tile, .group, .lib-head, .facets, .why, .legend > div, .plan-hero, .order, .capture-page > *, .review-head, .merge, .cand, .review-side, .set-group, .split-grid > div').forEach(el=>el.setAttribute('data-enter',''));
```

Bento 的出场顺序就是 DOM 顺序，也就是 6.4 的紧急度排序结果：最紧急的格最先出现。

入场后的专属动效（样稿 `onEnter`）：

```js
function onEnter(name,route,el){
  M.countUp($$('[data-count]',el));
  const paths=$$('[data-draw]',el); if(paths.length) M.drawCurves(paths);
  if(name==='plan') M.planIn(el);
  if(name==='splitting') startStream();
  if(route==='switcher') openSwitcher();
  if(route==='card-front') setReveal(false,true);
  if(route==='card-back') setReveal(true,true);
  if(route==='library-source') isDesk()?jumpDesk():openSheet();
}
```

### 11.6 洞察与首页：大数字计数、曲线绘制

```js
// —— 数字计数（洞察 / 首页大数字）——
M.countUp = (els) => gsap.utils.toArray(els).forEach((el) => {
  const end = +el.dataset.count, o = { v: 0 };
  gsap.to(o, { v: end, duration: d(0.9), ease: "power3.out", onUpdate: () => (el.textContent = Math.round(o.v)) });
});

// —— 曲线绘制 ——
M.drawCurves = (paths) => gsap.fromTo(paths, { drawSVG: "0%" }, { drawSVG: "100%", duration: d(1.1), ease: "power2.inOut", stagger: d(0.12) });
```

标记方式：
- 计数：数字本身放在独立元素上并写目标值，单位放在兄弟元素里，例如 `<span data-count="87">87</span><small>%</small>`。HTML 里先写真实值，减弱动效或脚本失败时也是对的。
- 曲线：要绘制的描边 `<path>` 加 `data-draw`。必须有 `stroke` 与 `stroke-width`；不要加 `vector-effect="non-scaling-stroke"`（会让 DrawSVG 计算的长度失真）。面积填充和虚线预测线不加 `data-draw`，随视图淡入即可。
- 触发：视图入场时（11.5 的 onEnter）。数据刷新时可再次调用。

### 11.7 开训编排页

```js
// —— 开训编排：构成条与出场序列 ——
M.planIn = (root) => {
  const tl = gsap.timeline();
  tl.from(root.querySelectorAll(".compose i"), { scaleX: 0, transformOrigin: "left center", duration: d(0.6), stagger: d(0.08), ease: "rm.out" });
  tl.from(root.querySelectorAll(".seq i"), { autoAlpha: 0, y: dist(10), duration: d(0.3), stagger: { amount: d(0.5) } }, "<0.2");
  return tl;
};
```

触发：编排页入场时。构成条各段从左向右展开（scaleX，不改 width）；构成条开始 0.2s 后，24 个序号块在总共 0.5s 内依次浮现（`stagger.amount` 固定总时长，卡数变化时整体节奏不变）。理由列表 `.why` 和图例走 11.5 的 data-enter。

### 11.8 训练卡：揭示

```js
// —— 训练卡：揭示（答案自下浮现 + 问题缩小，用 Flip 平滑承接布局变化）——
M.reveal = (card, applyDomChange) => {
  const state = Flip.getState(card.querySelectorAll(".prompt-q, .tags, .reason, .hint"));
  applyDomChange();
  const tl = gsap.timeline();
  tl.add(Flip.from(state, { duration: d(0.45), ease: "rm.inOut" }));
  tl.from(card.querySelectorAll(".answer > *"), { autoAlpha: 0, y: dist(14), duration: d(0.4), stagger: d(0.06) }, "<0.1");
  return tl;
};
M.ratingIn = (btns) => gsap.from(btns, { autoAlpha: 0, y: dist(20), duration: d(0.4), stagger: d(0.04), ease: "rm.spring", clearProps: "transform" });
```

做法：不做 3D 翻面。揭示是一次布局变化（题面变小上移、答案出现），用 Flip 记录变化前位置 → 改 DOM → 从旧位置过渡到新位置，答案各段随后依次浮现；同时「显示答案」按钮换成 4 个评分按钮并以回弹逐个升起。

调用方（样稿原文）：

```js
function setReveal(v,instant){
  const apply=()=>{revealed=v;$('#ans').hidden=!v;$('#q').classList.toggle('small',v);$('#hint').textContent=v?'左滑忘记 · 右滑记得 · 费力和秒答点下方按钮':'先在心里答一遍，再点下方或按空格'};
  $('#rate').hidden=!v; $('#reveal').hidden=v;
  if(v&&!instant){M.reveal(card,apply);M.ratingIn($$('#rate button'))} else apply();
}
```

触发：点「显示答案」、点卡片本身、按空格。`instant=true` 用于直接进入某张卡的初始态（换下一张卡时也用它复位）。CSS 需要 `[hidden]{display:none!important}`，否则带 `display:grid` 的评分区不会隐藏。

### 11.9 评分：飞出与下一张回弹入场

```js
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
```

调用方：

```js
const DIR={1:-1,2:1,3:1,4:1}; // 只有「忘记」向左飞出，其余三档向右
function rate(r,dirX=DIR[r]){M.flyOut(card,dirX,()=>{setReveal(false,true);M.cardIn(card,$$('.deck .behind'))})}
$$('#rate button').forEach(b=>b.onclick=()=>rate(+b.dataset.r));
```

方向约定：卡片只做水平飞出，没有上下飞出。「忘记」向左；「费力」「记得」「秒答」都向右（都算想起来了）。点按钮和滑动的飞出方向一致。飞出时旋转 ±18° 并下坠 40px，0.34s，`rm.in`。

飞出结束的回调里：先写评分（产品里在这里调用 engine 的评分接口；计划复习才写 FSRS，自由练习只记事件），再把同一个卡片元素换成下一张内容、复位为正面，最后 `cardIn` 回弹入场，后面两张影子卡同时轻微上移 10px 再回位，形成「卡堆往前递」的感觉。

### 11.10 手势评分：只认左右，Draggable + InertiaPlugin

```js
// —— 手势评分：只认水平拖动（左滑忘记 / 右滑记得），Draggable + InertiaPlugin 速度判定 ——
M.swipeRate = (card, { canDrag, onRate }) => {
  const THRESH = 110, VEL = 900; // 位移阈值 px / 甩动速度阈值 px/s
  const tilt = gsap.quickTo(card, "rotation", { duration: 0.2, ease: "power3" });
  InertiaPlugin.track(card, "x");
  return Draggable.create(card, {
    type: "x", zIndexBoost: false, minimumMovement: 6, allowContextMenu: true,
    onPress() { if (!canDrag()) { this.endDrag(); return false; } card.classList.add("is-dragging"); },
    onDrag() { tilt(gsap.utils.clamp(-14, 14, this.x / 16)); },
    onRelease() {
      card.classList.remove("is-dragging");
      if (!canDrag()) return;
      const vx = InertiaPlugin.getVelocity(card, "x");
      if (Math.abs(this.x) > THRESH || Math.abs(vx) > VEL) {
        const dirX = Math.sign(this.x || vx);
        return onRate(dirX < 0 ? 1 : 3, dirX);
      }
      gsap.to(card, { x: 0, rotation: 0, duration: d(0.6), ease: "elastic.out(1, 0.55)" }); // 未过阈值：阻尼回弹
    }
  })[0];
};
```

绑定（样稿原文）：

```js
card.addEventListener('click',()=>{if(!revealed)setReveal(true)});
M.swipeRate(card,{canDrag:()=>revealed,onRate:(r,dirX)=>rate(r,dirX)});
```

参数说明：
- 只有揭示后可拖（`canDrag`）；揭示前按下等同点击揭示。
- 只认 x 轴：`type: "x"`，速度也只追踪 x（`InertiaPlugin.track(card, "x")`）。卡片不会上下移动，竖向手指移动交给页面。
- 判定：水平位移超过 110px，或水平甩动速度超过 900px/s，即评分。向左 → 1（忘记），向右 → 3（记得），方向取位移的符号，位移为 0 时取速度的符号。
- 费力（2）和秒答（4）没有手势，只能点按钮或按键盘 2、4。
- 拖动中卡片按 `x / 16` 倾斜，最多 ±14°，用 `quickTo` 复用同一个 tween（不要在 onDrag 里每帧 `gsap.to`）。
- 松手未过阈值：`elastic.out(1, 0.55)`、0.6s 回到 x=0、旋转归零，这就是阻尼回弹；振幅 1、周期 0.55 已调好，不要换成 bounce。
- `minimumMovement: 6` 避免轻点被当成拖动；`zIndexBoost: false` 防止卡片盖过顶栏。
- 拖动时卡片加 `.is-dragging`，CSS 只在这时给 `will-change:transform`。
- 已在 390 宽实测：竖向拖 200px 卡片位置不变、仍停在揭示态；左拖 200px 触发「忘记」，卡片飞出后下一张以正面回弹入场。

### 11.11 捕获：拆卡进度与候选卡逐条出现

```js
// —— 拆卡：候选卡逐条出现 ——
M.streamIn = (el) => gsap.from(el, { autoAlpha: 0, y: dist(12), scale: 0.98, duration: d(0.4), clearProps: "transform" });
```

样稿用定时模拟到达：

```js
function startStream(){ if(streamed) return; streamed=true;
  $$('[data-screen="splitting"] .ghost-card:not(.skeleton)').forEach((c,i)=>gsap.delayedCall(0.35+i*0.45,()=>M.streamIn(c)));
}
```

```javascript
// 产品接线：每收到一页 items，就为每个 item 生成卡片 DOM、插到骨架卡之前，然后对每张新卡调用一次 M.streamIn(cardEl)。
// 不再用 delayedCall 模拟；同一页内多张卡依次调用即可。
```

进度条与扫光、骨架 shimmer、原文 `mark.scan` 呼吸是 CSS 关键帧（`sweep` 1.4s、`shimmer` 1.3s、`pulse` 1.6s），不走 GSAP；分段完成时把该段 class 从 `now` 改为 `done` 即可。

### 11.12 审核：删除补位、合并、批量通过与撤销

```js
// —— 审核：删除一张（其余卡用 Flip 补位）/ 整批通过 / 整批撤销 ——
M.removeCard = (el, container) => {
  const tl = gsap.timeline();
  tl.to(el, { autoAlpha: 0, x: dist(40), duration: d(0.22), ease: "rm.in" });
  tl.add(() => { const st = Flip.getState(container.children); el.remove(); Flip.from(st, { duration: d(0.4), ease: "rm.inOut" }); });
  return tl;
};
M.batchCommit = (cards) => gsap.to(cards, { autoAlpha: 0.35, scale: 0.98, duration: d(0.3), stagger: d(0.03) });
M.batchUndo = (cards) => gsap.to(cards, { autoAlpha: 1, scale: 1, duration: d(0.3), stagger: { each: d(0.03), from: "end" }, clearProps: "transform" });
```

调用方（样稿原文）：

```js
$$('.cand').forEach(c=>{
  $('.check',c).onclick=()=>{c.classList.toggle('is-on');gsap.fromTo($('.check',c),{scale:.85},{scale:1,duration:.4,ease:'rm.spring'});updateCount()};
  $('[data-del]',c).onclick=()=>M.removeCard(c,list).eventCallback('onComplete',updateCount);
});
const dismiss=el=>{const st=Flip.getState(list);gsap.to(el,{autoAlpha:0,scale:.98,duration:.22,ease:'rm.in',onComplete(){el.style.display='none';Flip.from(st,{duration:.4,ease:'rm.inOut'})}})};
$('#do-merge').onclick=()=>dismiss($('#merge')); $('#keep-both').onclick=()=>dismiss($('#merge'));
$('#commit').onclick=()=>{M.batchCommit($$('.cand.is-on'));M.toast(toast,true)};
$('#toast-undo').onclick=()=>{M.batchUndo($$('.cand'));M.toast(toast,false)};
```

说明：
- 勾选：勾选钮从 0.85 回弹到 1（0.4s，rm.spring）。
- 删除：卡片向右滑出 40px 并淡出 0.22s，随后其余卡用 Flip 在 0.4s 内补位，不会跳动。
- 合并/都保留：合并建议卡淡出缩小，下面的列表 Flip 上移补位。注意 `dismiss` 里在补位前对 `list` 取状态（样稿写法），产品里合并后若替换了卡片内容，也在改 DOM 前 `Flip.getState`。
- 整批通过：已勾选的卡依次变暗到 0.35、缩到 0.98（每张间隔 0.03s），提示条以回弹升起。产品里此刻真正写库。
- 撤销：所有卡从最后一张往前依次恢复，提示条下沉淡出；产品里同时删除刚写入的这批卡。
- 顶栏「撤销整批」：直接回到输入页（走 11.4 视图切换），输入内容保留。

### 11.13 浮层：空间切换器、原文抽屉、遮罩、提示条

```js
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
```

初始状态必须由 GSAP 设置，CSS 里不要写 transform（GSAP 会把 CSS 里的 `translateY(105%)` 读成像素 y，再叠加 yPercent，抽屉就永远出不来）：

```js
gsap.set(sheet,{yPercent:105,autoAlpha:0}); gsap.set([sw,swb,sheetB],{autoAlpha:0}); gsap.set('#toast',{xPercent:-50,autoAlpha:0});
```

CSS 侧这几个元素只写 `visibility:hidden`（遮罩再加 `opacity:0`），居中用 GSAP 的 `xPercent:-50`。切换器从 dock 上方以轻回弹弹出（transform-origin `50% 100%`），关闭时向下收 0.18s。

### 11.14 记忆库：回跳原文的滚动与高亮

```js
// —— 记忆库：回跳原文（滚动到证据句 + 光晕脉冲）——
M.jumpToEvidence = (scroller, mark) => {
  const tl = gsap.timeline();
  tl.to(scroller, { scrollTo: { y: mark, offsetY: 80 }, duration: d(0.6), ease: "rm.inOut" });
  tl.fromTo(mark, { "--pulse": 0 }, { "--pulse": 1, duration: d(0.35), yoyo: true, repeat: 1, ease: "sine.inOut" }, "-=0.1");
  return tl;
};
```

高亮由 CSS 变量驱动，GSAP 只动 `--pulse` 一个数：

```css
.src-body mark{--pulse:0;box-shadow:0 0 0 calc(1.5px + var(--pulse) * 2px) var(--acc),0 0 calc(24px + var(--pulse) * 30px) rgba(124,92,255,calc(.45 + var(--pulse) * .4))}
```

触发（样稿原文）：

```js
function openSheet(){sheet.innerHTML=$('#tpl-src').innerHTML;sheetOpen=true;M.showBackdrop(sheetB);M.openSheet(sheet).eventCallback('onComplete',()=>M.jumpToEvidence(sheet,$('mark',sheet)))}
function jumpDesk(){M.jumpToEvidence($('#srcpanel'),$('#srcpanel mark'))}
```

- 手机：点「原文」→ 抽屉升起 0.5s → 结束后在抽屉内滚到证据句上方 80px 处，光晕放大再收回一次。
- 桌面：右侧原文面板本身就是滚动容器，点「原文」直接滚动并脉冲。
- 产品里打开不同资料时，先按 `offset_start/offset_end` 用 `<mark>` 包住证据句再调用。

### 11.15 性能规则

1. 只动 transform 和 opacity：用 `x / y / xPercent / yPercent / scale / scaleX / rotation / autoAlpha`。构成条展开用 `scaleX`，不用 `width`；抽屉用 `yPercent`，不用 `bottom`。
2. 显隐用 `autoAlpha`（到 0 时自动 `visibility:hidden`，不会挡点击）。
3. `will-change` 只给正在拖动的卡（`.card.is-dragging{will-change:transform}`），其余元素默认 `will-change:auto`，不要全局开。
4. 高频更新用 `gsap.quickTo`（拖拽倾斜已示范），不在 `onDrag` / `pointermove` 里新建 tween。
5. 同一组相同动画用 `stagger`，不要循环建多个带 delay 的 tween；多步顺序用 timeline 的位置参数（`"<0.06"`、`"<0.2"`、`"-=0.1"`、`"<"`），不用 delay 串联。
6. Flip：先 `Flip.getState` 再改 DOM 再 `Flip.from`，读写分开，避免布局抖动。
7. 入场结束 `clearProps: "transform"`，让元素回到纯 CSS 状态。
8. 玻璃（backdrop-filter）只在控制层。带玻璃的元素只做短时显隐动画（最长是切换器 0.42s 的弹出），不做循环或跟手动画。
9. 不引入 ScrollTrigger / ScrollSmoother，页面滚动保持原生。

### 11.16 清理：kill 与 revert

样稿是单页演示，元素常驻，没有做销毁。产品里视图会重新渲染，必须按下面清理（都是 GSAP 公开方法，不新增参数）：

```javascript
// 1) 每个视图的动画收进一个 context，视图卸载时一次 revert
const ctx = gsap.context(() => { M.enterScreen(viewEl); /* 该视图的其余动效 */ }, viewEl);
// 卸载时：
ctx.revert();

// 2) 训练卡：Draggable 实例在离开训练页时销毁
const drag = M.swipeRate(card, { canDrag, onRate });
// 离开时：
drag.kill();

// 3) 换卡或用户连点评分时，先结束卡片上正在跑的动画
gsap.killTweensOf(card);

// 4) 拆卡流程中途停止：取消尚未执行的逐条出现
gsap.killTweensOf(M.streamIn);   // 若沿用 delayedCall 模拟；接真实数据后无需
```

注意：
- `matchMedia` 自己就是一个 context，不要把它嵌进 `gsap.context()`；motion.js 里的 `mm` 全局只建一次，不需要 revert。
- 不要对整个 document 调 `gsap.killTweensOf("*")`。
- 开发期可用 GSDevTools 调时间轴，提交前删掉。

---

## 12. 验收对应（交接文档第 8 节）

| # | 验收项 | 设计如何满足 |
|---|---|---|
| 1 | 与旧版并排一眼是两个产品 | 深色+电光紫替代白灰黑；无描边表面阶梯替代细边框；三项浮动底栏（今日 / 记忆库 / 捕获）+ 空间切换器替代五 tab/左侧栏；Bento 大数字首页替代单白卡；全屏倾斜卡堆替代页面内卡片。对照见第 2 节和 `shots/` 与 `live-v2-*`。 |
| 2 | 零预装，首次打开是空白 + 捕获框 | 6.1：空库时任何入口落到捕获空状态；示例数据只在样稿并带「示例数据」标签；产品不得出现词包、示例卡、「示例数据」标签。 |
| 3 | 首页一个核心动作；编排与每卡理由可见；捕获不是聊天框 | 6.4：唯一主按钮「开始」；6.6 编排页展示构成、顺序、4 条理由；6.7 每卡顶部「为什么现在出现」；6.1 Prompt 框无气泡无对话历史，提交后整屏进入流程。 |
| 4 | 五条差异化可演示 | 输入即卡：6.1→6.2→6.3→入库试背提示条。可溯源回跳：审核/训练证据框 + 6.8 原文抽屉与 11.14 滚动高亮。训练组织：6.6 编排 + 6.7 理由 + 疲劳收尾。零配置：无牌组/模板，设置仅 2 项偏好（6.10）。诚实指标：6.4/6.9 只有可提取率、遗忘预测、高风险，无连胜打卡。 |
| 5 | 引擎语义不破坏 | 评分只在 11.9 回调里调用引擎；自由练习入口与标签单独标明（6.6、6.7），只记事件；界面层不计算间隔，评分按钮间隔来自引擎预览。实现后复跑 11 项核心测试。 |
| 6 | AI 导入端到端可用 | 第 8 节字段映射与错误码文案；拆卡页按分段游标循环取页。需上线后中日各测一段（设计侧无法代测）。 |
| 7 | 390/430/1440 三档；触控≥44；输入≥16 | 4.6 断点表与各屏三档差异；4.4 触控尺寸；输入 18px。`shots/` 三档截图均已检查。 |

---

## 13. 样稿未画、实现时按本文补的状态

- 拆卡错误卡、审核空结果、训练收尾卡、训练读写错误、记忆库空/无结果/原文缺失、洞察数据不足、首页加载骨架与「今天没有到期」态。
- 五维筛选的值列表抽屉（结构复用原文抽屉）。
- 自由练习时训练页顶部的「自由练习」标签。
- 浅色模式下的训练、记忆库等页面（只换 token，结构不变）。

这些状态的布局都复用已有组件和 token，动效复用第 11 章已有函数，不新增缓动和时长。
