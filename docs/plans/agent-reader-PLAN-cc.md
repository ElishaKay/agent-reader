# Agent Reader — AI Agent 输出美化阅读器

## 问题

AI Agent（如 OpenClaw、Capy Agent 等）擅长生成 Markdown 文档，但普通非技术用户读 `.md` 文件很痛苦。她们习惯 Word、PDF 这类排版好的文档，以及像 PPT 一样的图片幻灯片。

## 目标

做一个轻量本地工具，让 AI Agent 的输出对普通人友好：

1. **Markdown 美化阅读** — 把 `.md` 渲染成漂亮的网页/文档样式，可导出 Word/PDF
2. **图片幻灯片播放** — 把 Nano Banana 等 AI 生成的图片做成丝滑的幻灯片播放
3. **Agent 可调用** — 提供 CLI + MCP 接口，让任何 Agent 直接调用

## 架构原则

### Core Library + Thin Wrappers

核心渲染能力沉淀为独立库，CLI 和 MCP 只是薄适配层：

```
┌─────────────────────────────────────┐
│           调用入口（Thin Wrappers）    │
│   ┌─────────┐    ┌──────────────┐   │
│   │   CLI   │    │  MCP Server  │   │
│   └────┬────┘    └──────┬───────┘   │
│        │               │            │
│        ▼               ▼            │
│   ┌─────────────────────────────┐   │
│   │      Core Library           │   │
│   │  ┌───────┐ ┌─────┐ ┌────┐  │   │
│   │  │Render │ │Export│ │Slide│  │   │
│   │  │(HTML) │ │(PDF/ │ │Show │  │   │
│   │  │       │ │DOCX) │ │     │  │   │
│   │  └───────┘ └─────┘ └────┘  │   │
│   └─────────────────────────────┘   │
└─────────────────────────────────────┘
```

### 统一视觉源（HTML 为基线，DOCX 为结构一致）

- HTML 是 PDF 的视觉基线：PDF 通过 Puppeteer 打印 HTML 生成，排版完全一致
- DOCX 只保证结构一致（标题层级/表格/代码块/列表），视觉由 reference docx 模板控制
- 原因：Pandoc/docx 库不吃 CSS，强求三端视觉一致不现实

## 核心功能

### 模块 1：Markdown → 美化文档

| 功能 | 说明 |
|------|------|
| 美化渲染 | Markdown → HTML（默认"便携目录"：HTML + assets/；`--inline-all` 时生成真单文件） |
| 导出 PDF | HTML → PDF（Puppeteer 打印，排版准确） |
| 导出 Word | MD → DOCX（Pandoc + reference docx 模板控制样式；缺 Pandoc 时 fallback 到 docx 库） |
| 主题切换 | 内置 2-3 套主题（亮色/暗色/打印友好） |

### 模块 2：图片幻灯片播放器

| 功能 | 说明 |
|------|------|
| 丝滑切换 | 淡入淡出/滑动过渡动画（Swiper 内置效果） |
| 自动播放 | 可设定间隔自动轮播 |
| 手动控制 | 键盘左右键 / 点击 / 触屏滑动 |
| 全屏模式 | 一键全屏，适合展示 |
| 缩略图导航 | 底部缩略图条，快速跳转 |
| 性能优化 | 预加载邻近图片 + 懒加载远处图片 + 虚拟化（仅渲染可见区域） |
| 自然排序 | 图片按自然数排序（1, 2, 10），不是字典序（1, 10, 2） |

### 模块 3：Agent 集成接口

| 接口 | 说明 |
|------|------|
| CLI | 开发者/Agent 通过命令行调用 |
| MCP Server | Agent（Claude Code / OpenClaw 等）通过 MCP 协议调用 |

## 输入通道

覆盖 Agent 的三种真实调用场景：

| 输入方式 | 场景 | 示例 |
|----------|------|------|
| 文件路径 | Agent 已生成 .md 文件 | `agent-reader render report.md` |
| stdin | 对话框直接传 Markdown 字符串 | `echo "# Hello" \| agent-reader render --stdin` |
| MCP 字符串参数 | Agent 通过 MCP 直接传内容 | `render_markdown({ content: "# Hello" })` |

注意：stdin 和 MCP 字符串输入没有源文件路径，Markdown 中的相对路径无法解析。需通过 `--base-dir`（CLI）或 `source_path`（MCP）指定基准目录。只处理图片类相对路径，其他类型（视频/附件/链接）忽略并产生 warning。

## 安全策略

渲染管线顺序：`markdown-it(html=true)` → `sanitize-html` 过滤用户内容 → 注入内置脚本（带 nonce）

| 规则 | 说明 |
|------|------|
| 用户内容 sanitize | 用 sanitize-html 白名单过滤用户 Markdown 中的 HTML，先过滤再拼模板 |
| sanitize 允许列表 | 允许 `class` 属性（代码高亮需要 `hljs-*` 类名）、`data-*` 属性（Swiper 需要）、标准 HTML 标签（p/div/span/table/img/a 等） |
| 内置脚本白名单 | Swiper.js / highlight.js 等内置功能脚本在 sanitize 之后注入，带 nonce 属性 |
| 用户脚本禁止 | 用户内容中的 `<script>` 在 sanitize 阶段全部移除 |
| 远程图片 | 默认下载到本地（保证离线可读）；`--no-fetch-remote` 可禁用 |
| CSP 规则 | `script-src 'nonce-{随机}'`; `style-src 'unsafe-inline'`; `img-src 'self' data:` |

## 使用模式（Profile）

两种预设 profile，让默认行为自动适配调用方：

| Profile | 默认行为 | 适用场景 |
|---------|----------|----------|
| `human` | `--open` 自动打开输出文件，日志输出到 stdout | 小白用户直接使用 |
| `agent` | 不自动打开，`--json` 模式，stdout 仅纯 JSON（任何日志/第三方库输出必须走 stderr） | Agent/MCP 调用 |

- CLI 默认 `--profile human`，MCP 调用固定为 `agent` 模式
- 可通过 `--profile agent` 手动切换

## 服务生命周期

| 模式 | 行为 |
|------|------|
| 默认（一次性） | 生成文件 → 输出路径 → 退出进程。不启动任何服务 |
| `--open` | 生成文件后用系统默认应用打开（浏览器/Word/PDF阅读器） |
| `--serve` | 启动本地 HTTP 服务，用于开发调试或多文档反复预览 |

- `--serve` 模式自动端口退避（默认 3000，被占用则递增），返回实际端口
- `--serve` 强制绑定 `127.0.0.1`，不暴露公网
- 不会产生僵尸进程：Ctrl+C 退出或超时自动关闭

## 资源处理策略

### 本地图片

默认生成"便携目录"（HTML + assets/），`--inline-all` 生成"真单文件"：

| 模式 | 输出形态 | 适用场景 |
|------|----------|----------|
| 默认（便携目录） | `output.html` + `assets/` 目录（大图复制，小图 ≤200KB 内联） | 本地查看 |
| `--inline-all`（真单文件） | 单个 `output.html`（所有资源 base64 内联） | 需要分享给别人 |

- CSS 和内置 JS 始终内联（体积小）

### 远程图片

- 默认行为：自动下载远程图片到本地并内联/落盘（保证离线可读）
- `--no-fetch-remote`：跳过远程图片下载（保留原始 URL，需联网查看）
- 安全限制：
  - 仅允许 `http://` 和 `https://` 协议
  - 禁止内网 IP（127.x / 10.x / 172.16-31.x / 192.168.x），防 SSRF
  - 单文件下载上限 10MB，超时 10 秒
  - 校验响应 `Content-Type` 必须为图片类型（`image/*`），非图片直接跳过 + warning
  - 下载失败时降级为保留原始 URL + 在 warnings 中记录

## 输出文件策略

| 规则 | 说明 |
|------|------|
| 默认输出目录 | 系统临时目录（`os.tmpdir()/agent-reader/`） |
| `--out-dir` | 指定输出目录 |
| 隔离子目录 | 每次调用生成唯一子目录（`<name>-<uuid短码>/`），避免并发冲突和 assets/ 互相污染 |
| 文件命名 | `<原文件名>.<ext>`（在唯一子目录内，无需 timestamp） |
| 清理 | `agent-reader clean` 清理临时目录中超过 7 天的输出文件 |

## PDF 分页规则

| 规则 | 说明 |
|------|------|
| @page | 默认 A4，可通过 `--page-size` 切换（A4/Letter/A3） |
| 页边距 | 上下 2cm，左右 2.5cm（打印友好） |
| 表格跨页 | `thead` 每页重复显示 |
| 避免孤行 | 标题不出现在页面底部（`break-after: avoid`） |
| 代码块 | 长代码块允许跨页，不强制同页 |
| 页眉页脚 | Phase 3 暂不实现，Phase 4 主题系统中支持自定义 |

## CLI 设计

```bash
# 渲染 Markdown → HTML（默认 human 模式，自动打开）
agent-reader render report.md                    # 生成 HTML 并打开浏览器
agent-reader render report.md --profile agent    # Agent 模式，不打开，输出 JSON
echo "# Hello" | agent-reader render --stdin     # 从 stdin 读取

# 导出
agent-reader export report.md --format pdf       # 导出 PDF
agent-reader export report.md --format docx      # 导出 Word

# 图片幻灯片
agent-reader slides ./images/                    # 生成幻灯片 HTML 并打开
agent-reader slides ./images/ --auto 5           # 5 秒自动切换

# 环境检查
agent-reader doctor                              # 检查 Pandoc / Chromium 等依赖

# 清理临时文件
agent-reader clean                               # 清理 7 天前的输出文件

# 通用参数
--profile <human|agent>    # 使用模式（默认 human）
--out-dir <dir>            # 输出目录（默认系统临时目录）
--theme <name>             # 主题选择
--json                     # 输出结构化 JSON（给 Agent 解析用）
--open / --no-open         # 是否自动打开（human 默认 open，agent 默认 no-open）
--stdin                    # 从 stdin 读取输入
--base-dir <dir>           # 相对路径基准目录（stdin 模式下必需，文件模式下默认为文件所在目录）
--inline-all               # 强制所有资源 base64 内联（真单文件）
--no-fetch-remote          # 不下载远程图片（默认会下载）
```

### `--json` 输出规范

Agent 模式下（`--profile agent` 或 `--json`），stdout 仅输出 JSON，日志走 stderr：

```json
{
  "path": "/tmp/agent-reader/report-20260311T1430.html",
  "format": "html",
  "size": 45230,
  "warnings": ["Pandoc not found, using docx fallback"]
}
```

固定字段：`path`（输出文件路径）、`format`（输出格式）、`size`（文件大小 bytes）、`warnings`（警告数组，可为空）。

## MCP 设计（最小可用）

三个 tool，覆盖核心场景。每个 tool 支持 `return_content` 参数，解决沙箱/Docker 环境下路径不可达的问题：

```typescript
// Tool 1: 渲染 Markdown
render_markdown({
  content: string,           // Markdown 字符串
  source_path?: string,      // 源文件路径，用于解析相对图片路径（可选）
  theme?: string,            // 主题（可选）
  auto_open?: boolean,       // 是否自动打开（默认 false）
  return_content?: boolean,  // 为 true 时直接返回 HTML 内容（默认 false）
}) → {
  html_path?: string,        // 输出文件路径（return_content=false 时返回）
  content_data?: string,     // 完整 HTML 字符串，含 base64 内联资源（return_content=true 时返回）
  format: string,
  size: number,
  warnings: string[],
}

// Tool 2: 导出文档
export_document({
  content: string,           // Markdown 字符串
  source_path?: string,      // 源文件路径，用于解析相对图片路径（可选）
  format: "pdf" | "docx",   // 输出格式
  return_content?: boolean,  // 为 true 时返回 base64 编码的文件内容
}) → {
  file_path?: string,        // 输出文件路径（return_content=false 时返回）
  content_data?: string,     // base64 编码的文件内容（return_content=true 时返回）
  format: string,
  size: number,
  warnings: string[],
}

// Tool 3: 图片幻灯片
create_slideshow({
  image_dir: string,         // 图片目录路径
  auto_play?: number,        // 自动播放间隔秒数（可选）
  auto_open?: boolean,       // 是否自动打开（默认 false）
  return_content?: boolean,  // 为 true 时返回完整 HTML 内容
}) → {
  html_path?: string,
  content_data?: string,
  format: string,
  size: number,
  warnings: string[],
}
```

### `return_content` 工作原理

- 默认 `false`：生成文件，返回本地路径（最高效，适合同机 Agent）
- 设为 `true`：Core Library 强制 `--inline-all` 模式生成自包含内容，MCP 直接返回内容数据
  - HTML → 返回完整 HTML 字符串（含 base64 图片）
  - PDF/DOCX → 返回 base64 编码的二进制内容
- 这复用了 Core Library 已有的 `--inline-all` 能力，实现成本极低
- 尺寸上限：`content_data` 默认上限 50MB。超过上限时自动降级为返回文件路径 + warning `"content_too_large"`

### 错误处理

错误时返回 `{ error: string, code: string }`。

### 适用范围

- 默认模式（path）：本地 Agent 直接使用
- content 模式：沙箱/Docker/进程隔离环境下的 Agent 使用
- 不做云端服务，不做远端部署

## 技术选型

| 用途 | 选择 | 理由 |
|------|------|------|
| Markdown 解析 | markdown-it | 高性能 CommonMark，插件生态丰富 |
| HTML 样式 | github-markdown-css | GitHub 风格，开箱即用 |
| 安全过滤 | sanitize-html | 白名单 sanitize，与 markdown-it 同体系，防 XSS |
| 代码高亮 | highlight.js | 支持 190+ 语言 |
| PDF 导出 | Puppeteer（可选依赖） | 浏览器引擎打印，排版最准确。体积大，标记为 optionalDependencies，`doctor` 检查安装状态 |
| DOCX 导出 | Pandoc（主）+ docx（fallback） | Pandoc 最成熟 + reference docx 控制样式；docx 库做纯 JS 兜底 |
| 图片幻灯片 | Swiper.js | 懒加载/虚拟化/动画，40k+ stars |
| CLI 框架 | commander.js | Node CLI 标准选择 |
| 打开文件 | open | 跨平台唤醒系统默认应用 |
| 执行外部命令 | execa | 安全调用 Pandoc 等 |

## 字体与中英文排版

"小白友好"很大一部分是字体一致，尤其中文场景：

| 输出格式 | 字体策略 |
|----------|----------|
| HTML/PDF | CSS font-family 指定 fallback 链：`-apple-system, "Noto Sans SC", "Microsoft YaHei", sans-serif`。Puppeteer 打印时使用系统字体 |
| DOCX | reference docx 模板中预设中文字体（宋体/微软雅黑） |

- 不内嵌字体文件（避免体积膨胀），依赖系统字体 + fallback 链
- macOS / Windows / Linux 各有 fallback，确保中文不掉字

## 项目结构

```
agent-reader/
├── package.json
├── bin/
│   └── agent-reader.js          # CLI 入口（thin wrapper）
├── src/
│   ├── core/                    # 核心库
│   │   ├── renderer.js          # Markdown → HTML
│   │   ├── exporter.js          # HTML → PDF / DOCX
│   │   ├── slideshow.js         # 图片 → 幻灯片 HTML
│   │   ├── sanitizer.js         # 安全过滤
│   │   └── themes/              # 主题 CSS
│   │       ├── light.css
│   │       ├── dark.css
│   │       └── print.css
│   ├── cli/                     # CLI 适配层
│   │   └── commands.js
│   ├── mcp/                     # MCP Server 适配层
│   │   └── server.js
│   └── templates/               # HTML 模板
│       ├── document.html        # 文档模板
│       └── slideshow.html       # 幻灯片模板
└── docs/
```

## 验收标准（可量化）

| # | 标准 | 如何验证 |
|---|------|----------|
| 1 | HTML 与 PDF 视觉一致（同一 CSS）；DOCX 结构一致（标题/表格/代码块层级正确） | 人工对比截图 |
| 2 | stdin 输入能在无文件的情况下生成 HTML/PDF/DOCX | 自动化测试 |
| 3 | 未安装 Pandoc 时 `export --format docx` 自动 fallback 到 docx 库，并提示安装 Pandoc 可获得更好效果 | `agent-reader doctor` 检查 |
| 4 | 50 张 2K 图幻灯片首屏渲染 < 2 秒，切换无明显卡顿（基准：M1 MacBook Air / Chrome） | 性能测试 |
| 5 | CLI `--json` 返回结构化 JSON；MCP 返回固定 schema | 自动化测试 |
| 6 | `--serve` 模式端口冲突时自动切换，不挂死 | 启动两个实例验证 |
| 7 | 含本地图片的 Markdown 生成的 HTML 图片不断裂（小图内联/大图复制到 assets/） | 将 HTML 移到其他目录后打开验证 |
| 8 | 多次调用输出到独立子目录，互不覆盖 | 连续调用两次，检查两个独立子目录都存在 |

## 开发阶段

| 阶段 | 内容 | 交付物 |
|------|------|--------|
| **Phase 1** | Core Library（MD→HTML）+ CLI + 最简 MCP Wrapper + 统一主题 + 安全过滤 + doctor 命令 + MCP 启动/注册最小示例（README 级别） | 能跑通"Agent 传字符串 → 生成漂亮 HTML → 打开浏览器"的完整闭环 |
| **Phase 2** | 图片幻灯片播放器（Swiper）+ 预加载/懒加载/虚拟化 | 能跑通"指定图片目录 → 全屏丝滑播放"的完整闭环 |
| **Phase 3** | PDF 导出（Puppeteer）+ DOCX 导出（Pandoc + fallback） | 能跑通"MD → PDF/Word 文件"的完整闭环 |
| **Phase 4** | 主题系统完善 + 自定义样式 | 多套主题可选，支持用户自定义 CSS |

### 未来可选（不在当前范围）

- PPTX 导出（Nano Banana 已将内容简化为图片，网页幻灯片足够满足播放需求）
- VSCode 插件
- 云端服务
- npm 发布（`npx agent-reader`）

## 默认假设（若无反馈即采用）

- 本地工具优先，不做云端服务
- HTML 预览为默认输出，默认生成"便携目录"（HTML + assets/）
- CLI 默认 `--profile human`（自动打开），MCP 固定 `agent` 模式
- 支持平台：macOS / Windows，Linux best-effort（未验证）
- 远程图片默认下载到本地（保证离线可读）
- 图片幻灯片按自然数排序
- Node.js 技术栈（用户环境已有）
- 暂不开发 VSCode 插件，仅 CLI + MCP
