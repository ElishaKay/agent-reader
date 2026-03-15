# Changelog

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
