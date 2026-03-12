# Agent Reader 评审与改进计划（给 Claude 的可执行版本）

## 1) 任务重述（确保对齐）
目标是做一个本地小工具，让 AI Agent 生成的 Markdown 输出对普通用户更友好。用户无需懂技术，Agent 能在任意场景调用（VSCode / OpenClaw 对话框等），输出如下形式之一：
- HTML 预览（默认）
- PDF
- DOCX
- 图片幻灯片（图片播放器 + 丝滑切换）
- （可选）极简 PPTX（面向“可交付/可分享”的办公场景）

核心是：**Agent 一键调用 + 结果人类友好**，同时架构上必须做到**核心渲染能力与交付入口解耦**（Core Library + Thin Wrappers）。

## 2) 对现有计划的尖锐挑战（必须补齐的硬伤）
1. 成功标准缺失，“漂亮”“丝滑”无法验收。
2. HTML / PDF / DOCX 三条输出链路没有统一排版基线，最终样式割裂。
3. Pandoc 强依赖未定义分发策略，跨平台部署会变成支持地狱。
4. PDF 没有明确 print CSS / 分页 / 表格跨页 / 页眉页脚规则。
5. 输入模型只支持文件路径，无法覆盖“对话框直接传 Markdown 字符串”的主场景。
6. Markdown 内嵌 HTML 的安全策略空白，存在 XSS 风险。
7. 本地服务生命周期与端口冲突未定义，容易产生僵尸进程或冲突失败。
8. 幻灯片“丝滑”只是口号，未指定预加载 / 懒加载 / 内存策略。
9. MCP 仅“可选”但无 schema / IO / error 规范，无法稳定集成。
10. 分发与更新策略缺失，导致“普通人可用”难以落地。
11. 交付方式被置于核心能力之上，容易导致架构不可维护（必须先把核心渲染能力沉淀成库）。

## 3) 改进方案（必须做出的关键决策）
### 3.1 架构原则（核心能力先行）
- **Core Library + Thin Wrappers**：核心库负责渲染与导出；CLI/MCP 仅做薄适配。
- **Phase 1 必须打通端到端闭环**：核心库 + 最简 MCP Wrapper 同步交付，避免“闭门造车”。

### 3.2 输出策略（统一视觉源）
- **唯一视觉源：Themed HTML**。HTML 是 PDF 与 DOCX 的视觉基线。
- 所有主题 / 字体 / 排版 / code block / 表格样式先在 HTML 达标，再导出 PDF/DOCX。

### 3.3 输入通道（覆盖真实 Agent 场景）
- 支持 3 类输入：
  - 文件路径
  - `stdin`（对话框里直接送 Markdown）
  - 纯字符串（MCP 调用）

### 3.4 输出策略（默认 + 显式）
- 默认输出：HTML 预览（**不自动打开**，需显式 `--open` 或 `auto_open=true`）。
- PDF / DOCX 仅在显式指定时生成。
- 图片幻灯片输入为目录或 glob。

### 3.5 安全策略（必须默认安全）
- Markdown 渲染默认 sanitize（白名单）。
- 远程图片默认禁用，需显式允许。
- 禁止脚本执行。

### 3.6 服务生命周期
- 默认**无本地常驻服务**：生成 → 输出文件 → 退出。
- 可选 `--serve` 仅用于开发/调试或高频预览。
- 自动端口退避，返回实际端口给调用方。

### 3.7 幻灯片与 PPTX（MVP 约束）
- 必须支持预加载 / 懒加载。
- 支持虚拟化（仅渲染可见/邻近图片）。
- **PPTX 仅做结构化 MVP**：标题 + 图片 + bullet points，黑白两套极简模板，不追求 1:1 还原 HTML。

## 4) 技术选型建议（含 GitHub 可用 OSS）
### Markdown 解析与渲染
- **markdown-it**：高性能 CommonMark 解析器，生态丰富。
- **remark + remark-gfm + remark-rehype + rehype**：若需要 AST 级处理与更深度定制。
- **github-markdown-css**：快速获得 GitHub 风格排版。
- **rehype-sanitize** 或 **sanitize-html**：默认安全渲染。
- **rehype-highlight** 或 **highlight.js**：代码高亮。

### PDF 导出
- **Puppeteer**：用浏览器打印 HTML → PDF，排版可控。
- **md-to-pdf**：现成 CLI（注意安全风险与依赖）。
- **jsPDF-MD**：无浏览器依赖的纯 JS 方案（排版能力较弱）。

### DOCX 导出
- **Pandoc**：最成熟的 Markdown → DOCX 转换器。
- **dolanmiu/docx**：纯 JS 生成 docx（适合做轻量 fallback）。
- **remark-docx**：Unified 生态的 docx 编译器。

### 幻灯片与播放
- **Swiper**：现代滑动库，支持懒加载、虚拟化、动画。
- **reveal.js**：若未来需要“Markdown→幻灯片”而非图片播放。
- **Marp CLI**：可生成 HTML/PDF/PPTX（但当前需求不需要 PPT）。
- **remark**（gnab/remark）：纯浏览器 Markdown 幻灯片工具（备选）。
 - **pptxgenjs** 或 **python-pptx**：用于受限模板的 PPTX 输出。

### CLI 与调用
- **commander.js**：CLI 命令框架。
- **execa**：安全执行本地命令（调用 Pandoc）。
- **open**：跨平台打开浏览器/文件。

### MCP 参考
- 参考 MCP 官方服务器集合仓库用于规范实现方式。

### OSS 链接清单（供 Claude 引用）
- https://github.com/markdown-it/markdown-it
- https://github.com/remarkjs/remark
- https://github.com/remarkjs/remark-gfm
- https://github.com/remarkjs/remark-rehype
- https://github.com/rehypejs/rehype
- https://github.com/rehypejs/rehype-sanitize
- https://github.com/apostrophecms/sanitize-html
- https://github.com/rehypejs/rehype-highlight
- https://github.com/highlightjs/highlight.js
- https://github.com/sindresorhus/github-markdown-css
- https://github.com/puppeteer/puppeteer
- https://github.com/simonhaenisch/md-to-pdf
- https://github.com/ezpaarse-project/jsPDF-MD
- https://github.com/jgm/pandoc
- https://github.com/dolanmiu/docx
- https://github.com/md2docx/remark-docx
- https://github.com/nolimits4web/swiper
- https://github.com/hakimel/reveal.js
- https://github.com/marp-team/marp-cli
- https://github.com/gnab/remark
- https://github.com/tj/commander.js
- https://github.com/sindresorhus/execa
- https://github.com/sindresorhus/open
- https://github.com/modelcontextprotocol/servers

## 5) 推荐实施方案（决策完成版）
### 架构
- **Core Library**：Markdown 解析 → sanitize → HTML 模板化 → 统一样式。
- **Export**：
  - PDF：Puppeteer 打印 HTML。
  - DOCX：优先 Pandoc（若缺失则 fallback to docx）。
- **Slides**：静态 HTML + Swiper 渲染图片目录。
- **PPTX（可选）**：受限模板导出（标题/图片/要点）。
- **Wrappers**：CLI + MCP，两条入口（均调用 Core）。

### CLI 设计
- `agent-reader render`：生成 HTML（默认不自动打开）。
- `agent-reader export --format pdf|docx`：导出文件。
- `agent-reader slides <dir>`：打开图片幻灯片。
- `agent-reader pptx <dir|md>`：生成 PPTX（受限模板）。
- `agent-reader doctor`：检查 Pandoc / Chromium / 权限。
- 统一支持：`--stdin` / `--out-dir` / `--open` / `--json` / `--theme` / `--auto-open`。

### MCP 设计（最小可用）
- `render_markdown`：输入 Markdown 字符串 → 返回 HTML 路径或 URL（支持 `auto_open`）。
- `export_document`：输入 Markdown + format → 返回输出文件路径。
- `create_slideshow`：输入图片目录 → 返回 HTML 路径或 URL。
- `create_pptx`：输入结构化内容或图片目录 → 返回 PPTX 路径。

### 默认策略
- 默认输出 HTML 预览（不自动打开）。
- PDF/DOCX 需显式指定。
- 图片幻灯片默认自动播放 + 键盘控制 + 全屏。
- PPTX 为可选 MVP 能力，不追求复杂排版。

## 6) 验收标准（可量化）
1. 相同 Markdown 输入在 HTML/PDF/DOCX 三端风格一致（标题层级 / 表格 / 代码块 / 字体）。
2. `stdin` 输入能在无文件的情况下生成输出。
3. 未安装 Pandoc 时必须明确报错并给出安装提示。
4. 50 张 2K 图幻灯片首屏渲染 < 2 秒；切换无明显卡顿。
5. CLI 可返回结构化 JSON；MCP 返回固定 schema。
6. 端口冲突时自动切换或清晰提示，不得挂死。

## 7) 分阶段交付（修订版）
- **Phase 1**：Core Library（HTML 预览 + 统一主题）+ 最简 MCP Wrapper + CLI（用于开发/测试）。
- **Phase 2**：PDF / DOCX 导出（Puppeteer + Pandoc/fallback）。
- **Phase 3**：图片幻灯片（Swiper）+ 可选 PPTX（受限模板）。

## 8) 默认假设（若无反馈即采用）
- 本地工具优先，不做云端服务。
- HTML 预览为默认输出。
- 默认不自动打开输出文件，需显式开启（`--open` / `auto_open=true`）。
- 本地服务仅用于开发/调试（非用户交付物）。
- 暂不开发 VSCode 插件，仅 CLI/MCP 集成。
- PPTX 仅为结构化 MVP（标题/图片/要点），不追求复杂排版。
