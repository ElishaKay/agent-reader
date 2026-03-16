**English | [中文](./README.md)**

# Agent Reader — Document Beautifier for AI Agents

![Agent Reader Banner](./assets/banner.png)

<p align="center">
  <a href="https://www.npmjs.com/package/agent-reader"><img src="https://img.shields.io/npm/v/agent-reader.svg?style=flat-square&color=cb3837" alt="npm version"></a>
  <a href="https://github.com/ebbfijsf/agent-reader/actions"><img src="https://img.shields.io/github/actions/workflow/status/ebbfijsf/agent-reader/ci.yml?style=flat-square&label=CI" alt="CI"></a>
  <a href="https://opensource.org/licenses/MIT"><img src="https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square" alt="License: MIT"></a>
  <a href="https://nodejs.org"><img src="https://img.shields.io/badge/Node.js-18%2B-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js"></a>
  <a href="https://modelcontextprotocol.io"><img src="https://img.shields.io/badge/MCP-Compatible-8A2BE2?style=flat-square" alt="MCP"></a>
  <a href="https://glama.ai/mcp/servers/ebbfijsf/agent-reader"><img src="https://glama.ai/mcp/servers/ebbfijsf/agent-reader/badges/card.svg" alt="agent-reader MCP server"></a>
</p>

AI Agents are great at generating content, but raw Markdown isn't user-friendly. Agent Reader converts Markdown into beautiful webpages, Word docs, PDFs, and full-screen image slideshows — in one call.

**A formatting engine built for the AI Agent era — one call, delivery-ready output.**

## Core Features

| Feature | Description |
|---------|-------------|
| 📄 Markdown → Webpage | Sidebar TOC navigation, code highlighting, table styling, export to Word/PDF |
| 📝 Markdown → Word | Smart table column widths, heading hierarchy, blockquote styles, print-friendly |
| 📑 Markdown → PDF | Browser-engine printing, visually consistent with HTML |
| 🎞️ Images → Slideshow | Full-screen playback, keyboard navigation, auto-play, thumbnail nav |
| 📦 Slideshow → PDF | One image per page, great for archiving and sharing |

![Demo Preview](./assets/demo-preview.png)

---

## 💡 Use Cases

- 🏢 AI Agent generates reports → one-click conversion to client-ready PDF or Word
- 📄 Long docs from Claude / GPT → auto-formatted, no manual copy-paste to Word
- 🎨 Batch AI-generated images → instant full-screen slideshow for presentations
- ⚙️ Internal AI workflows → MCP integration, Agent outputs professional docs automatically

---

## 📦 Installation

Requires Node.js 18+. Check with `node -v`. Download from https://nodejs.org if needed.

> When an AI Agent (e.g. Claude Code) installs for you, prefer Option 1 to avoid permission and PATH issues.

### Option 1: npx — zero install (Recommended)

```bash
npx agent-reader doctor              # verify environment
npx agent-reader open README.md      # instantly see a beautiful webpage
```

No global install needed. No permission or PATH issues. Just works.

### Option 2: Global install

```bash
npm install -g agent-reader
```

Verify: `agent-reader doctor` — all ✓ means you're good.

> Dev mode: clone the repo, then `npm install && npm link`

**Permission error (EACCES)**

```bash
# Method 1: use sudo
sudo npm install -g agent-reader

# Method 2: change npm global directory (recommended)
mkdir -p ~/.npm-global
npm config set prefix '~/.npm-global'
echo 'export PATH=~/.npm-global/bin:$PATH' >> ~/.zshrc
source ~/.zshrc
npm install -g agent-reader
```

**Installed but command not found**

npm global bin directory not in PATH:

```bash
npm bin -g                            # check npm global bin path
echo 'export PATH=$(npm bin -g):$PATH' >> ~/.zshrc
source ~/.zshrc
```

---

## 🦞 OpenClaw Quick Setup

> OpenClaw user? 30-second setup for instant document beautification.

### One-step setup (MCP direct)

Add to your MCP config:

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

After setup, just tell OpenClaw:

| You say | OpenClaw calls | Result |
|---------|---------------|--------|
| "Convert this Markdown to PDF" | `export_document` | PDF file |
| "Make a Word doc for the client" | `export_document` | DOCX file |
| "Show me as a webpage" | `render_markdown` | Styled webpage with TOC |
| "Make a slideshow from these images" | `create_slideshow` | Full-screen slideshow |
| "Export slideshow to PDF" | `export_slideshow` | One image per page PDF |
| "Open this file" | `open_file` | Auto-handled by preference |

Full tool parameters, I/O examples, and error handling in [`SKILL.md`](./SKILL.md). OpenClaw schema in [`openclaw-skill/`](./openclaw-skill/).

---

## 🤖 For Other AI Agents

### MCP Server

Compatible with Claude Desktop, Cline, and any MCP-compatible AI Agent framework.

Claude Desktop config (`claude_desktop_config.json`):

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

7 MCP tools available:

| Tool | Function |
|------|----------|
| `render_markdown` | Markdown → webpage preview |
| `export_document` | Markdown → PDF / Word |
| `create_slideshow` | Image directory → slideshow |
| `export_slideshow` | Image directory → slideshow HTML / PDF |
| `open_file` | Smart open (auto-selects format by preference) |
| `configure_user_preferences` | Set default preferences |
| `get_user_preferences` | Read current preferences |

All tools support `return_content` to return file content directly (ideal for sandbox/Docker environments). `render_markdown` also supports `pre_export`, and defaults to pre-generating PDF at runtime for MCP file-output calls.

### CLI Agent Mode

Add `--profile agent` for pure JSON output:

```bash
agent-reader render report.md --profile agent
# {"path":"...","format":"html","size":12345,"warnings":[]}

agent-reader export report.md --format docx --profile agent
# {"path":"...","format":"docx","size":8765,"warnings":[]}
```

---

## 🛠️ Manual Usage (Optional)

> These are manual CLI commands. In most cases, your Agent will call them automatically.

### Quick Start

Just remember one command: `agent-reader open <file>`

```bash
agent-reader setup --default-open web    # set default to open as webpage
agent-reader open report.md              # auto-handled by preference
agent-reader open report.md --as word    # override to Word
agent-reader open ./images/ --as ppt --auto 5
```

### Common Commands

```bash
agent-reader render your-file.md              # preview as webpage
agent-reader render your-file.md --theme dark # dark theme
agent-reader render your-file.md --pre-export pdf,docx # webpage + pre-generated PDF/Word
agent-reader export your-file.md --format docx # export to Word
agent-reader export your-file.md --format pdf  # export to PDF
agent-reader slides ./images/                  # slideshow
agent-reader slides ./images/ --auto 5         # auto-play slideshow
agent-reader slides ./images/ --format pdf     # slideshow to PDF
agent-reader clean                             # clean temp files
agent-reader doctor                            # check environment
```

### Pre-generate export files during render

`render` only creates HTML by default. If you want a double-clicked `file://` page to offer ready-made PDF / Word files, add `--pre-export`:

```bash
agent-reader render report.md --pre-export pdf
agent-reader render report.md --pre-export pdf,docx
```

For MCP, `render_markdown` defaults to pre-generating PDF at runtime when it returns a file path. If you pass `return_content: true`, it keeps the original inline HTML behavior unless you explicitly set `pre_export`.

---

## ✨ Technical Highlights

- 🎯 **Unified visual source**: HTML is the visual baseline for PDF (Puppeteer print), DOCX maintains structural consistency
- 📊 **Smart table column widths**: Auto-calculated proportions based on content length, CJK text won't get squeezed
- 🔒 **Secure by default**: HTML sanitize against XSS, CSP policies, SSRF protection (blocks private IPs)
- 🚀 **Zero-config**: Auto-fallback when Pandoc is missing, auto port increment on conflict, isolated temp files
- 🔄 **Dual-mode output**: Human mode auto-opens + local server; Agent mode outputs pure JSON

## 📋 Dependencies

| Dependency | Required? | Purpose |
|-----------|-----------|---------|
| Node.js 18+ | Yes | Runtime |
| Puppeteer | No (on demand) | PDF export (optional; only PDF is affected without it) |
| Pandoc | No | Better Word export (auto-fallback to pure JS without it) |

## ☁️ Cloud Deployment

In Docker/CI, Agent Reader auto-detects the environment and disables Puppeteer sandbox when needed. `auto` mode retries with `no-sandbox` on first failure.

```bash
# Manual override: auto | on | off
AGENT_READER_SANDBOX=off agent-reader export report.md --format pdf
```

## ❓ FAQ

### No Pandoc?

DOCX export still works without it, just simpler formatting. Install for better results:

```bash
brew install pandoc        # macOS
apt-get install pandoc     # Linux
winget install pandoc      # Windows
```

### Puppeteer too heavy?

Skip Chromium download and use your system browser:

```bash
PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true npm install -g agent-reader
PUPPETEER_EXECUTABLE_PATH=/path/to/chrome agent-reader export report.md --format pdf
```
