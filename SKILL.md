---
name: agent_reader
description: 把 Markdown 渲染成漂亮网页、导出 Word/PDF、图片做幻灯片。专为 AI Agent 输出设计。
---

# Agent Reader Skill

## 你是什么

Agent Reader 是一个文档美化引擎。你（AI Agent）生成的 Markdown 内容，通过它可以一键变成：漂亮网页、Word 文档、PDF 文件、全屏幻灯片。

## 能力清单

| 能力 | 工具 | 说明 |
|------|------|------|
| Markdown → 网页 | `render_markdown` | 带目录导航、代码高亮、表格美化 |
| Markdown → PDF | `export_document` | 浏览器引擎打印，视觉一致 |
| Markdown → Word | `export_document` | 智能表格列宽，打印友好 |
| 图片 → 幻灯片 | `create_slideshow` | 全屏播放、键盘翻页、自动轮播 |
| 图片 → 幻灯片 PDF/HTML | `export_slideshow` | 每张图一页，适合存档分享 |
| 智能打开 | `open_file` | 按用户偏好自动选格式 |

## 什么时候该调用我

- 用户说"帮我把这个整理成文档" → `export_document`
- 用户说"做成网页给我看看" → `render_markdown`
- 用户说"导出 Word / PDF" → `export_document`
- 用户说"把这些图片做成幻灯片" → `create_slideshow` 或 `export_slideshow`
- 用户说"打开这个文件" → `open_file`
- 用户没指定格式 → `open_file`（自动按偏好处理）

## OpenClaw 接入方式

### 方式 1：MCP 直连（推荐）

在 MCP 配置中添加：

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

接入后你可以直接调用下面的 MCP 工具，无需 CLI。

### 方式 2：CLI 调用

```bash
# 先确保已安装
npm install -g agent-reader

# Agent 模式输出纯 JSON
agent-reader render report.md --profile agent --json
agent-reader export report.md --format pdf --profile agent --json
agent-reader export report.md --format docx --profile agent --json
agent-reader slides ./images --profile agent --json
agent-reader open report.md --profile agent --json
```

## MCP 工具详细说明

### render_markdown — 渲染网页

```json
{
  "content": "# 标题\n\n正文内容...",
  "theme": "light",
  "source_path": "/path/to/original.md",
  "return_content": false
}
```

返回示例：

```json
{
  "html_path": "/tmp/agent-reader/render-markdown-xxx/rendered.html",
  "format": "html",
  "size": 12345,
  "warnings": []
}
```

- `theme`：可选 `light`（默认）或 `dark`
- `source_path`：如果 Markdown 里有相对路径图片，传原始文件路径
- `return_content: true`：直接返回 HTML 字符串（适合沙箱/Docker 环境）

### export_document — 导出 PDF / Word

```json
{
  "content": "# 报告标题\n\n报告内容...",
  "format": "pdf",
  "source_path": "/path/to/original.md",
  "return_content": false
}
```

返回示例：

```json
{
  "file_path": "/tmp/agent-reader/export-document-xxx/export.pdf",
  "format": "pdf",
  "size": 54321,
  "warnings": []
}
```

- `format`：必填，`pdf` 或 `docx`
- `return_content: true`：返回 base64 编码的文件内容

### create_slideshow — 生成幻灯片网页

```json
{
  "image_dir": "/path/to/images",
  "auto_play": 5,
  "return_content": false
}
```

返回示例：

```json
{
  "html_path": "/tmp/agent-reader/create-slideshow-xxx/slideshow.html",
  "format": "html",
  "size": 98765,
  "warnings": [],
  "image_count": 12
}
```

### export_slideshow — 导出幻灯片为 PDF 或 HTML

```json
{
  "image_dir": "/path/to/images",
  "format": "pdf",
  "auto_play": 5,
  "return_content": false
}
```

返回示例：

```json
{
  "file_path": "/tmp/agent-reader/export-slideshow-xxx/images.pdf",
  "format": "pdf",
  "size": 234567,
  "warnings": [],
  "image_count": 12
}
```

- `format`：`pdf`（默认）或 `html`

### open_file — 智能打开文件

```json
{
  "file_path": "/path/to/report.md",
  "open_as": "auto",
  "theme": "light"
}
```

返回示例：

```json
{
  "path": "/tmp/agent-reader/open-xxx/report.html",
  "format": "html",
  "size": 12345,
  "warnings": [],
  "resolved_mode": "web"
}
```

- `open_as`：`auto`（按用户偏好）、`web`、`word`、`pdf`、`ppt`

## 错误处理

所有工具在出错时返回统一格式：

```json
{
  "error": "具体错误信息",
  "code": "render_failed"
}
```

常见错误码：
- `render_failed` — 渲染失败（检查 Markdown 内容）
- `export_failed` — 导出失败（PDF 需要 Puppeteer，Word 需要 Pandoc 或自动降级）
- `slideshow_failed` — 幻灯片生成失败（检查图片目录是否存在）
- `open_failed` — 打开失败（检查文件路径）

## 注意事项

1. PDF 导出需要 Puppeteer（可选依赖），未安装时会报错
2. Word 导出没有 Pandoc 也能用，只是排版会简单一些
3. `return_content: true` 适合沙箱环境，但大文件会自动降级为文件路径
4. 图片路径支持 png、jpg、jpeg、gif、svg、webp
