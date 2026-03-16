# Changelog

## 1.3.1 - 2026-03-16

- Fixed ClawHub display name from "Openclaw Skill" to "Agent Reader".

## 1.3.0 - 2026-03-16

- Fixed file:// protocol export buttons failing without a local server.
- Added `pre_export` parameter to `render_markdown` MCP tool — pre-generates PDF/DOCX alongside HTML.
- MCP defaults to pre-generating PDF for file-output calls; `return_content` mode remains backward-compatible.
- Frontend detects file:// protocol and uses manifest for local download, falls back to window.print() for PDF.
- CLI gains `--pre-export` flag for explicit pre-generation.
- Added @media print styles to document template.

## 1.1.5 - 2026-03-15

- Restructured README: OpenClaw/Agent integration first, manual CLI second.
- Rewrote SKILL.md with detailed OpenClaw integration guide, usage examples, error handling.
- Added GitHub Actions CI (Node 18/20/22).
- Fixed CI test timeout for server tests.
- Updated banner image.

## 1.1.4 - 2026-03-14

- Fixed slideshow landscape PDF crash by removing unstable in-page canvas recompression.
- Improved custom theme error message (`theme not found`) for better novice UX.
- Added MCP `export_slideshow` tool to export image directories directly to HTML/PDF.
- Expanded OpenClaw skill docs/schema to include slideshow export tool and parameter hints.

## 1.1.2 - 2026-03-14

- Added auto fallback retry (`--no-sandbox`) for PDF export in `sandbox=auto` mode.

## 1.1.1 - 2026-03-14

- Fixed PDF export stability (`networkidle0` to `domcontentloaded` + font/image readiness wait).
- Registered `mcp` command in CLI.
- Fixed stdin TTY handling.

## 1.1.0 - 2026-03-14

- Implemented v2 plan: sandbox modes, DOCX fallback quality upgrades, path guard, skill/schema packaging, tests, and docs updates.
