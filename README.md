<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/rememory-wordmark-dark.svg">
    <img src="docs/brand/rememory-wordmark-light.svg" width="260" alt="RE:MEMORY">
  </picture>
</p>

<h1 align="center">把读过的文字，变成真正记得住的记忆。</h1>

<p align="center">贴入长文或笔记，由 AI 拆成附带原文出处的卡片，按 FSRS-6 遗忘曲线安排每一次训练。<br>本地优先 · 零预装词包 · PWA · 开源</p>

<p align="center">
  <a href="https://lexiroam.metrolabs.mobi">在线体验</a> ·
  <a href="https://metrolabs.mobi/#/project/rememory">作品集案例</a> ·
  <a href="#核心理念">核心理念</a> ·
  <a href="#主要功能">主要功能</a> ·
  <a href="#技术架构">技术架构</a> ·
  <a href="#快速开始">快速开始</a>
</p>

<p align="center">
  <img src="docs/media/hero.png" alt="RE:MEMORY 界面概览：候选卡审核、今日记忆状态与沉浸式训练" width="960">
</p>

---

## 核心理念

大多数人在使用记忆软件时，并不是输在间隔重复算法本身，而是放弃在**制卡太慢**、**每天不知道先看哪几张**以及**不可信的打卡指标**。RE:MEMORY 围绕三条约束设计：

1. **输入即卡，每张可溯源**：贴入任意中文、英文或跨学科文本，AI 分段提取候选卡；每张卡必须引用原文中的一句证据并记录 UTF-16 偏移位置，在原文里找不到依据的候选卡直接丢弃。审核后即可入库试背，训练时随时跳回原文语境。
2. **少做决定，让推荐说话**：没有牌组、模板和复杂参数设置。打开即可使用；系统根据 FSRS-6 预测可提取率，从「到期、高遗忘风险、新卡、易混对照、目标期限临近」五个候选池组织每一次训练，并在卡片上直接标明「为什么现在出现」。
3. **诚实指标，计划与练习分离**：首页以整库预测可提取率作为核心指标，不设连续打卡或排行榜。只有计划复习才写入 FSRS 调度状态；随手自由练习仅追加事件记录，不会把记忆间隔推远。

---

## 主要功能

<p align="center">
  <img src="docs/media/screens.png" alt="RE:MEMORY 主要流程：捕获、记忆库与原文回跳、洞察统计、浅色主题" width="960">
</p>

- **分段 AI 拆卡与审核合并**：支持最高 10 万字符长文自动分段抽取（问答、填空、对比辨析、顺序流程、场景应用五种卡型）；自动识别重复或近义候选卡并建议合并，支持整批撤销。
- **FSRS-6 间隔调度与四档评分**：基于 `ts-fsrs` 计算记忆稳定性与可提取率，提供「忘记 / 费力 / 记得 / 秒答」四档评分与预计间隔预览，支持手势滑动训练，连续 3 次低分自动触发疲劳收尾。
- **易混对交错训练**：针对容易混淆的概念成对编排并交错出场，并在记忆库中并排呈现分辨要点。
- **五维过滤与原文回跳**：按资料集、主题、来源、语言、卡型筛选，或全文检索卡片与原文；点击「原文」抽屉立即高亮定位到当年捕获的那一句。
- **深浅双主题与本地优先**：默认深色电光紫（`#08080B` / `#7C5CFF`）减少夜间用眼疲劳，支持切换高可读浅色主题；全部卡片、文档与复习事件保存在浏览器 `IndexedDB` 中，支持 JSON 完整导出。

---

## 技术架构

| 层级 | 实现 | 说明 |
| --- | --- | --- |
| **前端应用** | 原生 ES Modules + CSS + GSAP 3.15 | 无构建依赖，离线可安装的 PWA（`app/`） |
| **记忆算法** | `ts-fsrs`（FSRS-6） | 纯函数调度封装于 `app/js/engine.js` 与 `recommend.js` |
| **本地存储** | IndexedDB（`rememory-v2`） | 卡片、文档、不可变复习事件分表存储（`app/js/db.js`） |
| **AI 拆卡服务** | EdgeOne Edge Function | `app/edge-functions/api/ai/import.js`，兼容 OpenAI 接口协议，内置分段游标、证据校验与超时降级重试 |
| **离线测试** | Node.js Test Runner | 覆盖 FSRS 状态边界、推荐交错与 AI 边缘函数契约的 49 项自动化测试 |

---

## 快速开始

### 本地预览与测试

环境要求：Node.js 20+（测试与预览不依赖第三方构建工具）。

```bash
git clone https://github.com/chongchonghaoman/rememory.git
cd rememory

# 运行 49 项核心算法与接口契约测试
npm test

# 启动本地静态预览服务器（支持 ?dev=mock&preview=1 查看示例状态）
npm start
```

在浏览器中打开 `http://127.0.0.1:8743/?dev=mock&preview=1` 即可预览各阶段界面；直接访问 `http://127.0.0.1:8743/` 则是完整的零预装空白起点。

### 部署边缘 AI 拆卡服务

`app/` 目录可直接作为静态站点 + Edge Functions 部署到腾讯云 EdgeOne Makers / Pages。若启用线上 AI 拆卡，请在项目环境变量中配置：

- `SENSENOVA_API_KEY`：模型服务 API 密钥
- `SENSENOVA_MODEL`：模型名称（例如 `sensenova-6.8-flash-lite`）
- `AI_ACCESS_TOKEN`：可选的无 Origin 调用访问令牌

---

## 许可

本项目采用 [MIT License](LICENSE) 开源。第三方组件（`ts-fsrs`、`GSAP`、`Lucide`、`Geist` 与 `Instrument Serif` 字体）保留各自原有许可，详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
