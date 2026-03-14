# Agent Reader — AI Agent 的文档美化引擎

![Agent Reader Banner](./assets/banner.png)

<p align="center">
  <a href="https://www.npmjs.com/package/agent-reader"><img src="https://img.shields.io/npm/v/agent-reader.svg?style=flat-square&color=cb3837" alt="npm version"></a>
  <a href="https://github.com/ebbfijsf/agent-reader/actions"><img src="https://img.shields.io/github/actions/workflow/status/ebbfijsf/agent-reader/ci.yml?style=flat-square&label=CI" alt="CI"></a>
  <a href="https://opensource.org/licenses/MIT"><img src="https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square" alt="License: MIT"></a>
  <a href="https://nodejs.org"><img src="https://img.shields.io/badge/Node.js-18%2B-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js"></a>
  <a href="https://modelcontextprotocol.io"><img src="https://img.shields.io/badge/MCP-Compatible-8A2BE2?style=flat-square" alt="MCP"></a>
</p>

AI Agent 擅长生成内容，但输出的 Markdown 对普通人不友好。Agent Reader 一键把 Markdown 变成漂亮网页、Word、PDF，还能把图片做成全屏幻灯片。

**专为 AI Agent 时代打造的格式化引擎 — 一条命令，输出即交付。**

## 为什么需要它

- 🤖 AI Agent 输出的 `.md` 文件，非技术用户看不懂
- 📋 手动复制到 Word 排版，格式全乱
- 🖼️ 图片散落在文件夹里，没法像 PPT 一样展示

Agent Reader 解决这三个问题：**一条命令，输出即交付**。

## 核心能力

| 能力 | 说明 |
|------|------|
| 📄 Markdown → 网页 | 带侧边目录导航、代码高亮、表格美化，可一键导出 Word/PDF |
| 📝 Markdown → Word | 智能表格列宽、标题层级、引用块样式，打印友好 |
| 📑 Markdown → PDF | 浏览器引擎打印，和网页视觉一致 |
| 🎞️ 图片 → 幻灯片 | 全屏播放、键盘翻页、自动轮播、缩略图导航 |
| 📦 幻灯片 → PDF | 每张图片一页，适合存档分享 |

## 🎬 幻灯片快速上手

如果你有一组图片要现场展示，直接用这一条命令：

```bash
agent-reader slides ./my-images/
```

常用选项：

```bash
agent-reader slides ./my-images/ --auto 5
agent-reader slides ./my-images/ --format pdf
```

支持格式：`png`、`jpg`、`jpeg`、`gif`、`svg`、`webp`。  
图片按自然顺序排序（例如 `1`、`2`、`10`，不是 `1`、`10`、`2`）。

## 🔌 两种使用方式

- **CLI** — 开发者和 Agent 通过命令行调用
- **MCP Server** — AI Agent（Claude / OpenClaw 等）通过 MCP 协议直接调用

## 📦 安装

### 前提条件

电脑上需要 Node.js 18+。终端输入 `node -v` 检查，没有去 https://nodejs.org 下载。

### 安装步骤

```bash
npm install -g agent-reader
```

验证：`agent-reader doctor`，全是 ✓ 就装好了。

> 开发模式：clone 仓库后 `npm install && npm link`

## 🐣 小白模式（推荐）

只需记住一个命令：

```bash
agent-reader open 文件路径
```

系统按你的偏好自动处理。第一次用先设置偏好：

```bash
# 默认用网页打开（推荐）
agent-reader setup --default-open web

# 或者默认生成 Word
agent-reader setup --default-open word
```

可选值：`web`、`word`、`pdf`、`ppt`。

临时指定格式：

```bash
agent-reader open 报告.md --as word
agent-reader open 报告.md --as pdf
agent-reader open ./图片文件夹/ --as ppt --auto 5
```

## 🛠️ 日常使用

### 预览 Markdown（自动打开浏览器）

```bash
agent-reader render 你的文件.md
```

打开后左侧有可点击目录，右上角有"导出 Word"和"导出 PDF"按钮，直接点击即可下载。

### 换主题

```bash
agent-reader render 你的文件.md --theme light   # 亮色（默认）
agent-reader render 你的文件.md --theme dark    # 暗色
```

### 导出 Word

```bash
agent-reader export 你的文件.md --format docx
```

### 导出 PDF

```bash
agent-reader export 你的文件.md --format pdf
```

### 图片幻灯片

```bash
agent-reader slides ./图片文件夹/           # 手动翻页
agent-reader slides ./图片文件夹/ --auto 5  # 每 5 秒自动切换
```

支持键盘左右键、全屏、缩略图导航、目录跳转。

### 幻灯片导出 PDF

```bash
agent-reader slides ./图片文件夹/ --format pdf
```

每张图片一页，适合打印或分享。

### 指定输出位置

```bash
agent-reader render 你的文件.md --out-dir ~/Desktop
```

### 清理临时文件

```bash
agent-reader clean
```

### 检查环境

```bash
agent-reader doctor
```

## 🦞 OpenClaw 快速接入

> OpenClaw 用户？30 秒接入，立刻获得文档美化能力。

### 一步接入（MCP 直连）

在你的 MCP 配置中添加：

```json
{
  "mcpServers": {
    "agent-reader": {
      "command": "npx",
      "args": ["-y", "agent-reader", "mcp"]
    }
  }
}
```

接入后你可以直接对 OpenClaw 说：

| 你说 | OpenClaw 调用 | 结果 |
|------|--------------|------|
| "帮我把这个 Markdown 做成 PDF" | `export_document` | 生成 PDF 文件 |
| "整理成 Word 发给客户" | `export_document` | 生成 DOCX 文件 |
| "做成网页给我看看" | `render_markdown` | 生成带目录的网页 |
| "把这些图片做成幻灯片" | `create_slideshow` | 生成全屏幻灯片 |
| "幻灯片导出 PDF" | `export_slideshow` | 每张图一页 PDF |
| "打开这个文件" | `open_file` | 按偏好自动处理 |

### Skill 文档

完整的工具参数、输入输出示例、错误处理说明见 [`SKILL.md`](./SKILL.md)。

OpenClaw 专用 schema 见 [`openclaw-skill/`](./openclaw-skill/)。

---

## 🤖 给 AI Agent 用

### CLI Agent 模式

加 `--profile agent`，输出纯 JSON：

```bash
agent-reader render report.md --profile agent
# {"path":"...","format":"html","size":12345,"warnings":[]}

agent-reader export report.md --format docx --profile agent
# {"path":"...","format":"docx","size":8765,"warnings":[]}
```

### 🔧 MCP Server

兼容 Claude Desktop、OpenClaw、Cline 等所有支持 MCP 协议的 AI Agent 框架。Agent 调用一次即学会"输出排版技能"。

启动：`npm run mcp`

Claude Desktop 配置（`claude_desktop_config.json`）：

```json
{
  "mcpServers": {
    "agent-reader": {
      "command": "node",
      "args": ["/path/to/agent-reader/src/mcp/server.js"]
    }
  }
}
```

提供 7 个工具：

| 工具 | 功能 |
|------|------|
| `render_markdown` | Markdown → 网页预览 |
| `export_document` | Markdown → PDF / Word |
| `create_slideshow` | 图片目录 → 幻灯片 |
| `export_slideshow` | 图片目录 → 幻灯片 HTML / PDF |
| `open_file` | 智能打开（按偏好自动选格式） |
| `configure_user_preferences` | 设置默认偏好 |
| `get_user_preferences` | 读取当前偏好 |

所有工具支持 `return_content` 参数，可直接返回文件内容（适合沙箱/Docker 环境）。

## 💡 适用场景

- 🏢 AI Agent 生成报告/方案 → 直接交付给客户看
- 📄 Claude / GPT 输出的长文档 → 不用手动复制到 Word 调格式
- 🎨 AI 生图工具（Nano Banana 等）批量出图 → 一键做成幻灯片展示
- ⚙️ 团队内部 AI 工作流 → MCP 接入后 Agent 自动输出专业文档

## ✨ 技术亮点

- 🎯 **统一视觉源**：HTML 是 PDF 的视觉基线（Puppeteer 打印），DOCX 保证结构一致
- 📊 **智能表格列宽**：根据内容长度自动计算比例，中文不会被挤压断行
- 🔒 **安全默认**：HTML sanitize 防 XSS、CSP 策略、SSRF 防护（禁止内网 IP）
- 🚀 **零配置可用**：Pandoc 缺失自动降级、端口冲突自动递增、临时文件自动隔离
- 🔄 **双模式输出**：human 模式自动打开 + 本地服务；agent 模式纯 JSON 输出

## 📋 依赖说明

| 依赖 | 必需？ | 用途 |
|------|--------|------|
| Node.js 18+ | 是 | 运行环境 |
| Puppeteer | 否（按需） | PDF 导出（可选依赖；未安装时仅影响 PDF） |
| Pandoc | 否 | Word 导出更好看（没有会自动降级为纯 JS 方案） |

## ☁️ 云环境部署

在 Docker/CI 中，Agent Reader 会自动检测环境并在需要时为 Puppeteer 关闭沙盒参数（`--no-sandbox` 等）。
在部分非标准云环境里，`auto` 模式首次失败时也会自动重试一次 `no-sandbox`，减少手动排障。

手动覆盖方式：

```bash
# auto | on | off
AGENT_READER_SANDBOX=off agent-reader export report.md --format pdf
```

Docker 环境建议预装 Chromium 依赖（示例）：

```bash
apt-get update && apt-get install -y chromium-browser
```

## ❓ FAQ：没有 Pandoc 怎么办？

- 不装 Pandoc 也能导出 DOCX，只是排版会使用基础模式
- 装 Pandoc 后，代码块和复杂表格的效果更稳定

常见安装命令：

```bash
# macOS
brew install pandoc

# Linux
apt-get install pandoc

# Windows
winget install pandoc
# or: choco install pandoc
# or: scoop install pandoc
```

## 🧩 Puppeteer 进阶安装

如果你已经有可用浏览器，想减少安装体积：

```bash
PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true npm install -g agent-reader
PUPPETEER_EXECUTABLE_PATH=/path/to/chrome agent-reader export report.md --format pdf
```
