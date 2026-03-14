---
name: agent_reader
description: 把 Markdown 渲染成漂亮网页、导出 Word/PDF、图片做幻灯片。专为 AI Agent 输出设计。
---

# Agent Reader Skill

## 能力

- Markdown 渲染为可阅读网页（目录、代码高亮、表格样式）
- 导出 PDF / DOCX 文档
- 图片目录生成幻灯片并支持直接导出 PDF

## 触发条件

- 用户要求把 Markdown 输出整理成可交付文档
- 用户需要导出 Word 或 PDF
- 用户希望把图片集合用于展示或汇报

## CLI 调用

```bash
agent-reader render report.md
agent-reader export report.md --format pdf
agent-reader export report.md --format docx
agent-reader slides ./images --auto 5
```

## MCP 调用

- `render_markdown`
- `export_document`
- `create_slideshow`
- `export_slideshow`
- `open_file`

### MCP 参数速查

- `render_markdown`: `content`(必填), `source_path`, `theme`, `return_content`
- `export_document`: `content`(必填), `format`=`pdf|docx`(必填), `source_path`, `return_content`
- `create_slideshow`: `image_dir`(必填), `auto_play`, `return_content`
- `export_slideshow`: `image_dir`(必填), `format`=`pdf|html`, `auto_play`, `return_content`
- `open_file`: `file_path`(必填), `open_as`=`auto|web|word|pdf|ppt`, `theme`, `auto_play`, `return_content`

## 安装

```bash
npm install -g agent-reader
```
