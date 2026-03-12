# Agent Reader — 开发 TODO（可执行步骤）

> 基于 `agent-reader-PLAN-cc.md`，按 Phase 拆解为可执行的开发步骤。
> 每个步骤前有勾选框，完成后打勾。

---

## Phase 0：项目初始化

- [x] 0.1 初始化 npm 项目
  - 在 `agent-reader/` 根目录执行 `npm init`
  - 设置 `name: "agent-reader"`、`type: "module"`（使用 ESM）
  - 设置 `bin: { "agent-reader": "./bin/agent-reader.js" }`
  - 设置 `engines: { "node": ">=18" }`

- [x] 0.2 安装核心依赖
  ```
  npm install markdown-it sanitize-html highlight.js github-markdown-css commander open execa
  ```

- [x] 0.3 安装开发依赖
  ```
  npm install -D vitest
  ```

- [x] 0.4 创建目录结构
  ```
  agent-reader/
  ├── bin/
  │   └── agent-reader.js
  ├── src/
  │   ├── core/
  │   │   ├── renderer.js
  │   │   ├── sanitizer.js
  │   │   ├── assets.js
  │   │   └── themes/
  │   │       ├── light.css
  │   │       ├── dark.css
  │   │       └── print.css
  │   ├── cli/
  │   │   └── commands.js
  │   ├── mcp/
  │   │   └── server.js
  │   ├── templates/
  │   │   └── document.html
  │   └── utils/
  │       ├── output.js
  │       └── logger.js
  ├── test/
  └── docs/
  ```

- [x] 0.5 创建 `.gitignore`
  - 包含 `node_modules/`、`dist/`、`.DS_Store`、`*.log`

---

## Phase 1：Core Library + CLI + MCP Wrapper

### 1A：Core — Markdown 渲染引擎

- [x] 1A.1 实现 `src/core/sanitizer.js`
  - 导出 `sanitize(htmlString)` 函数
  - 使用 `sanitize-html`，配置白名单：
    - 允许标准 HTML 标签：`h1-h6, p, div, span, a, img, table, thead, tbody, tr, th, td, ul, ol, li, blockquote, pre, code, em, strong, del, hr, br, sup, sub, details, summary`
    - 允许 `class` 属性（highlight.js 需要 `hljs-*` 类名）
    - 允许 `data-*` 属性（Swiper 需要）
    - 允许 `img` 的 `src, alt, width, height` 属性
    - 允许 `a` 的 `href, title, target` 属性
    - 移除所有 `<script>` 和 `<style>` 标签
    - 移除事件属性（`onclick`, `onerror` 等）

- [x] 1A.2 实现 `src/core/renderer.js`
  - 导出 `renderMarkdown(markdownString, options)` 函数
  - 参数 `options`：`{ theme, baseDir, outDir, inlineAll, fetchRemote }`
  - **`outDir` 必须由调用方（CLI/MCP）在调用前创建好并传入**
  - 渲染管线：
    1. `markdown-it` 解析（`html: true` 启用内嵌 HTML）
    2. 配置 `highlight.js` 做代码高亮（通过 markdown-it 的 `highlight` 选项）
    3. 调用 `sanitizer.sanitize()` 过滤用户内容
    4. 调用资源处理（1A.3）— 传入 `outDir`，大图复制到 `outDir/assets/`
    5. 拼装 HTML 模板（注入主题 CSS + **动态生成** CSP meta + nonce 脚本）
       - CSP `img-src`：`fetchRemote=true`（默认）→ `'self' data:`；`fetchRemote=false` → `'self' data: https: http:`
  - 返回 `{ html: string, warnings: string[] }`

- [x] 1A.3 实现 `src/core/assets.js` — 资源处理
  - 导出 `processAssets(html, options)` 函数
  - 参数 `options`：`{ baseDir, outDir, inlineAll, fetchRemote }`
  - **`outDir` 必传**：大图需要复制到 `outDir/assets/`，调用方必须先创建输出目录再调用此函数
  - 本地图片处理：
    - 扫描 HTML 中所有 `<img src="...">` 的相对路径
    - 只处理图片（`.png, .jpg, .jpeg, .gif, .svg, .webp`），其他类型跳过 + warning
    - 无 `baseDir` 时：相对路径图片跳过 + warning
    - 有 `baseDir` 时：解析为绝对路径
    - ≤ 200KB：转 base64 内联（`data:image/...;base64,...`）
    - \> 200KB：复制到输出目录的 `assets/` 子目录，HTML 中改为相对路径
    - `--inline-all` 模式：所有图片强制 base64 内联
  - 远程图片处理（`fetchRemote` 默认 true）：
    - 扫描 `http://` 和 `https://` 开头的图片 URL
    - 安全校验（SSRF 防护，完整规则）：
      - 禁止内网 IPv4（`127.x`, `10.x`, `172.16-31.x`, `192.168.x`）
      - 禁止 `localhost`、`0.0.0.0`
      - 禁止 IPv6 本地/链路本地（`::1`, `fe80::/10`, `fc00::/7`）
      - 禁止 IPv4-mapped IPv6（`::ffff:127.0.0.1` 等）
      - 解析域名后检查 IP，防 DNS rebinding
      - **每次 HTTP 重定向后重新解析并校验 IP**（防重定向绕过）
      - 最大重定向次数：5 次
    - 下载限制：单文件 10MB 上限，10 秒超时
    - 校验响应 `Content-Type` 必须为 `image/*`，否则跳过 + warning
    - 下载成功：按本地图片逻辑处理（内联或落盘）
    - 下载失败：保留原始 URL + warning
    - `--no-fetch-remote`：跳过所有远程图片下载
  - 返回 `{ html: string, assets: string[], warnings: string[] }`

- [x] 1A.4 创建 HTML 文档模板 `src/templates/document.html`
  - 包含：
    - `<meta charset="utf-8">`
    - `<meta name="viewport" content="width=device-width, initial-scale=1">`
    - `<meta http-equiv="Content-Security-Policy" content="...">`
    - **CSP 动态生成**（不硬编码）：
      - `script-src 'nonce-{{NONCE}}'`
      - `style-src 'unsafe-inline'`
      - `img-src`：默认 `'self' data:`；当 `--no-fetch-remote` 保留远程 URL 时，改为 `'self' data: https: http:`
    - `<style>` 占位符（内联主题 CSS + github-markdown-css）
    - `<div class="markdown-body">{{CONTENT}}</div>`
    - `<script nonce="{{NONCE}}">` 占位符（highlight.js 初始化）
  - 使用简单的 `{{PLACEHOLDER}}` 模板替换，不引入模板引擎

- [x] 1A.5 创建主题 CSS 文件
  - `src/core/themes/light.css`：亮色主题（白底黑字，基于 github-markdown-css 微调）
  - `src/core/themes/dark.css`：暗色主题（深色背景，浅色文字）
  - `src/core/themes/print.css`：打印友好（无背景色，衬线字体）
  - 所有主题包含中文字体 fallback 链：
    ```css
    font-family: -apple-system, BlinkMacSystemFont, "Noto Sans SC", "Microsoft YaHei", "PingFang SC", sans-serif;
    ```

- [x] 1A.6 编写 Core 单元测试
  - `test/core/renderer.test.js`：
    - 测试基本 Markdown 渲染（标题、列表、表格、代码块）
    - 测试代码高亮（验证输出包含 `hljs-` 类名）
    - 测试 sanitize（验证 `<script>` 被移除，`class` 被保留）
    - 测试 CSP nonce 注入
  - `test/core/assets.test.js`：
    - 测试本地小图 base64 内联
    - 测试本地大图复制到 assets/
    - 测试 `--inline-all` 强制内联
    - 测试无 baseDir 时相对路径跳过 + warning
    - 测试远程图片 SSRF 防护（内网 IPv4 拒绝）
    - 测试远程图片 SSRF 防护（localhost / `::1` / IPv6 链路本地拒绝）
    - 测试远程图片 SSRF 防护（重定向到内网 IP 拒绝）
    - 测试远程图片 MIME 校验（非图片跳过）

### 1B：输出管理

- [x] 1B.1 实现 `src/utils/output.js`
  - 导出 `createOutputDir(name, outDir)` 函数
    - 默认 `outDir` = `os.tmpdir()/agent-reader/`
    - 生成唯一子目录：`<name>-<uuid短码>/`（如 `report-a1b2c3/`）
    - 创建目录并返回路径
  - 导出 `cleanOldOutputs(maxAgeDays = 7)` 函数
    - 扫描临时目录，删除超过 `maxAgeDays` 天的子目录

- [x] 1B.2 实现 `src/utils/logger.js`
  - 导出 `createLogger(profile)` 函数
  - `profile = "human"`：日志输出到 stdout（`console.log`）
  - `profile = "agent"`：日志输出到 stderr（`console.error`），stdout 保留给 JSON
  - 拦截第三方库的 `console.log`：agent 模式下重定向到 stderr

- [x] 1B.3 编写输出管理测试
  - 测试唯一子目录生成（并发调用不冲突）
  - 测试清理逻辑（只删除过期目录）
  - 测试 logger 在 agent 模式下 stdout 为空

### 1C：CLI 适配层

- [x] 1C.1 实现 `bin/agent-reader.js`
  - `#!/usr/bin/env node`
  - 导入 commander，注册子命令
  - 全局参数：`--profile`, `--out-dir`, `--theme`, `--json`, `--open/--no-open`, `--stdin`, `--base-dir`, `--inline-all`, `--no-fetch-remote`

- [x] 1C.2 实现 `render` 子命令（`src/cli/commands.js`）
  - 读取输入：文件路径 或 `--stdin`（从 process.stdin 读取）
  - 确定 baseDir：文件模式用文件所在目录，stdin 模式用 `--base-dir`（未指定则 warning）
  - 调用 `core/renderer.renderMarkdown()`
  - 调用 `utils/output.createOutputDir()` 创建输出目录（**必须在 renderMarkdown 之前**，因为 `processAssets` 需要 `outDir`）
  - 写入 HTML 文件（+ assets/ 如有）
  - 根据 profile / `--json` 决定行为：
    - **行为优先级矩阵**：
      - `--json` 标志 → 强制 JSON-only 输出（stdout 仅 JSON，日志走 stderr），无论 profile 是什么
      - `--open` / `--no-open` → 显式指定时覆盖 profile 默认值
      - `--profile agent` → 默认 `--no-open` + JSON 输出
      - `--profile human`（默认）→ 默认 `--open` + 日志输出到 stdout
    - 优先级：`--json` > `--open/--no-open` > profile 默认值

- [x] 1C.3 实现 `doctor` 子命令
  - 检查项：
    - Node.js 版本 ≥ 18
    - Pandoc 是否安装（`pandoc --version`）
    - Puppeteer/Chromium 是否可用（尝试 `await import('puppeteer')`，ESM 项目不能用 `require`）
  - 输出格式：每项显示 ✓ / ✗ + 版本号或安装提示
  - `--json` 模式下输出结构化 JSON

- [x] 1C.4 实现 `clean` 子命令
  - 调用 `utils/output.cleanOldOutputs()`
  - 输出清理了多少个目录、释放了多少空间

- [x] 1C.5 验证 CLI 可执行
  - `chmod +x bin/agent-reader.js`
  - 测试 `node bin/agent-reader.js render test.md`
  - 测试 `echo "# Hello" | node bin/agent-reader.js render --stdin`
  - 测试 `node bin/agent-reader.js render test.md --profile agent --json`
  - 测试 `node bin/agent-reader.js doctor`

- [x] 1C.6 在 package.json 中配置 `npm link` 可用
  - 执行 `npm link` 后，`agent-reader` 命令全局可用

### 1D：MCP Server 适配层

- [x] 1D.1 安装 MCP SDK
  ```
  npm install @modelcontextprotocol/sdk
  ```

- [x] 1D.2 实现 `src/mcp/server.js`
  - 使用 MCP SDK 创建 Server
  - 注册 Tool 1：`render_markdown`
    - 入参：`content`（必填）、`source_path`、`theme`、`auto_open`、`return_content`
    - 调用 `core/renderer.renderMarkdown()`
    - `return_content=false`：返回 `{ html_path, format, size, warnings }`
    - `return_content=true`：强制 `inlineAll=true`，返回 `{ content_data, format, size, warnings }`
    - 尺寸上限 50MB，超限降级为返回 path + warning `"content_too_large"`
  - 注册 Tool 2：`export_document`（Phase 3 实现，Phase 1 先返回 "not yet implemented"）
  - 注册 Tool 3：`create_slideshow`（Phase 2 实现，Phase 1 先返回 "not yet implemented"）
  - 错误处理：返回 `{ error: string, code: string }`

- [x] 1D.3 在 package.json 中添加 MCP 启动脚本
  ```json
  "scripts": {
    "mcp": "node src/mcp/server.js"
  }
  ```

- [x] 1D.4 编写 MCP 启动/注册最小示例
  - 在 README.md 中写明：
    - 如何启动 MCP Server（`npm run mcp` 或 `node src/mcp/server.js`）
    - Claude Code 配置示例（`claude_desktop_config.json` 中添加 server）
    - 最小调用示例（`render_markdown` 的输入输出）

- [x] 1D.5 手动测试 MCP Server
  - 启动 server，用 MCP Inspector 或 curl 测试 `render_markdown`
  - 验证 `return_content=true` 返回完整 HTML
  - 验证 `return_content=false` 返回文件路径

### 1E：Phase 1 集成测试与验收

- [x] 1E.1 创建测试用 Markdown 文件
  - `test/fixtures/basic.md`：包含标题、列表、表格、代码块、图片
  - `test/fixtures/with-images.md`：包含本地图片引用（大图 + 小图）
  - `test/fixtures/with-remote-images.md`：包含远程图片 URL
  - `test/fixtures/xss-test.md`：包含 `<script>alert(1)</script>` 等恶意内容
  - 准备对应的测试图片文件

- [x] 1E.2 端到端测试
  - 文件输入 → HTML 输出 → 浏览器打开（human 模式）
  - stdin 输入 → HTML 输出 → JSON 返回（agent 模式）
  - 含图片的 Markdown → 验证图片不断裂
  - XSS 测试 → 验证 `<script>` 被移除
  - 多次调用 → 验证输出到不同子目录

- [x] 1E.3 验收检查清单
  - [x] `agent-reader render basic.md` 生成漂亮 HTML 并打开浏览器
  - [x] `echo "# Test" | agent-reader render --stdin --profile agent` 输出纯 JSON
  - [x] `agent-reader render with-images.md` 图片正常显示
  - [x] `agent-reader render xss-test.md` 无 script 执行
  - [x] `agent-reader doctor` 正确显示依赖状态
  - [x] MCP `render_markdown` 返回正确 schema

---

## Phase 2：图片幻灯片播放器

### 2A：Core — 幻灯片引擎

- [x] 2A.1 安装 Swiper
  ```
  npm install swiper
  ```

- [x] 2A.2 实现 `src/core/slideshow.js`
  - 导出 `createSlideshow(imageDir, options)` 函数
  - 参数 `options`：`{ autoPlay, inlineAll, theme }`
  - 逻辑：
    1. 扫描 `imageDir` 中的图片文件（`.png, .jpg, .jpeg, .gif, .svg, .webp`）
    2. 自然排序（`1.png, 2.png, 10.png`，不是字典序）
    3. 按资源策略处理图片（内联 or 复制到 assets/）
    4. 生成幻灯片 HTML（使用 Swiper）
  - 返回 `{ html: string, imageCount: number, warnings: string[] }`

- [x] 2A.3 创建幻灯片 HTML 模板 `src/templates/slideshow.html`
  - 包含：
    - CSP meta（同文档模板）
    - 内联 Swiper CSS + JS（带 nonce）
    - Swiper 容器结构
    - 配置项：
      - 自动播放（可配间隔）
      - 键盘左右键控制
      - 触屏滑动
      - 淡入淡出过渡效果
      - 全屏按钮
      - 底部缩略图导航条
    - 性能优化：
      - `lazy: true`（Swiper 内置懒加载）
      - `virtual: true`（仅渲染可见 + 邻近 slides）
      - 预加载前后各 2 张

- [x] 2A.4 实现自然排序工具函数
  - 在 `src/utils/` 中添加 `naturalSort.js`
  - 实现 `naturalCompare(a, b)` — 按数字大小而非字典序排列
  - 测试：`["1.png", "10.png", "2.png", "20.png"]` → `["1.png", "2.png", "10.png", "20.png"]`

### 2B：CLI — slides 子命令

- [x] 2B.1 实现 `slides` 子命令
  - 参数：`agent-reader slides <dir> [--auto <seconds>] [--open] [--inline-all] [--theme <name>]`
  - 调用 `core/slideshow.createSlideshow()`
  - 写入 HTML 到输出目录
  - 根据 profile 打开浏览器或输出 JSON

- [x] 2B.2 测试 slides 命令
  - 准备 20+ 张测试图片（不同尺寸）
  - 测试自动播放
  - 测试键盘控制
  - 测试全屏模式
  - 测试自然排序

### 2C：MCP — create_slideshow

- [x] 2C.1 在 MCP Server 中实现 `create_slideshow` tool
  - 替换 Phase 1 的 "not yet implemented" 占位
  - 入参：`image_dir`、`auto_play`、`auto_open`、`return_content`
  - 调用 `core/slideshow.createSlideshow()`
  - 返回 schema 同 plan 定义

- [x] 2C.2 测试 MCP create_slideshow
  - 验证返回正确的 HTML 路径
  - 验证 `return_content=true` 返回完整 HTML

### 2D：Phase 2 验收

- [x] 2D.1 验收检查清单
  - [x] `agent-reader slides ./test-images/` 生成幻灯片并打开
  - [x] 自动播放正常工作
  - [x] 键盘左右键切换正常
  - [x] 全屏模式正常
  - [x] 缩略图导航正常
  - [x] 50 张 2K 图首屏渲染 < 2 秒（M1 MacBook Air / Chrome）
  - [x] 图片按自然数排序

---

## Phase 3：PDF + DOCX 导出

### 3A：PDF 导出

- [x] 3A.1 安装 Puppeteer（可选依赖）
  - 在 `package.json` 的 `optionalDependencies` 中添加 `puppeteer`
  - 或使用 `puppeteer-core` + 系统 Chromium

- [x] 3A.2 实现 `src/core/exporter.js` — PDF 部分
  - 导出 `exportPDF(html, options)` 函数
  - 参数 `options`：`{ pageSize, outDir, htmlPath }`
  - **`htmlPath`**：已落盘的 HTML 文件路径，Puppeteer 通过 `file://` 协议加载，确保相对路径图片（`assets/`）能正确解析
  - 逻辑：
    1. 启动 Puppeteer（headless）— **ESM 项目必须用 `await import('puppeteer')`，不能用 `require`**
    2. 通过 `file://` + `htmlPath` 加载已落盘的 HTML（不是直接 `setContent`，否则相对路径图片会丢失）
    3. 注入 print CSS（@page 规则）：
       - 默认 A4，支持 `--page-size`（A4/Letter/A3）
       - 页边距：上下 2cm，左右 2.5cm
       - `thead { display: table-header-group; }`（表格跨页重复表头）
       - `h1,h2,h3,h4,h5,h6 { break-after: avoid; }`（标题不出现在页底）
       - `pre { break-inside: auto; }`（长代码块允许跨页）
    4. 调用 `page.pdf()` 生成 PDF
    5. 关闭浏览器
  - 返回 `{ pdfPath: string, size: number, warnings: string[] }`
  - Puppeteer 未安装时抛出明确错误 + 安装提示

- [x] 3A.3 测试 PDF 导出
  - 测试基本 Markdown → PDF
  - 测试含表格的 Markdown（验证表头跨页重复）
  - 测试含代码块的 Markdown
  - 测试 Puppeteer 未安装时的错误提示

### 3B：DOCX 导出

- [x] 3B.1 安装 docx 库（JS fallback）
  ```
  npm install docx
  ```

- [x] 3B.2 实现 `src/core/exporter.js` — DOCX 部分
  - 导出 `exportDOCX(markdownString, options)` 函数
  - 参数 `options`：`{ baseDir, outDir }`
  - 逻辑：
    1. 检查 Pandoc 是否可用（`execa('pandoc', ['--version'])`）
    2. Pandoc 可用：
       - 将 Markdown 写入临时文件
       - 调用 `pandoc input.md -o output.docx --reference-doc=<项目>/src/templates/reference.docx --resource-path=<baseDir>`
       - **`--resource-path`** 指向 `baseDir`，确保 Markdown 中的相对路径图片能被 Pandoc 找到
       - reference.docx 统一放在 `src/templates/reference.docx`（与 PLAN 的模板目录一致）
    3. Pandoc 不可用（fallback）：
       - 使用 `docx` 库从 Markdown AST 生成 DOCX
       - 只保证结构一致（标题/表格/代码块/列表）
       - 输出 warning："Pandoc not found, using docx fallback. Install Pandoc for better results."
  - 返回 `{ docxPath: string, size: number, warnings: string[] }`

- [x] 3B.3 创建 reference.docx 模板
  - 预设字体：正文宋体/微软雅黑，标题黑体
  - 预设样式：标题层级、表格边框、代码块背景色
  - 放在 `src/templates/reference.docx`（与 PLAN 项目结构一致，不放在 `src/core/templates/`）

- [x] 3B.4 测试 DOCX 导出
  - 测试 Pandoc 路径（验证结构正确）
  - 测试 fallback 路径（验证 docx 库生成的文件可用）
  - 测试 `doctor` 命令正确显示 Pandoc 状态

### 3C：CLI — export 子命令

- [x] 3C.1 实现 `export` 子命令
  - 参数：`agent-reader export <file> --format <pdf|docx> [--page-size <A4|Letter|A3>]`
  - 支持 `--stdin` 输入
  - 调用对应的 exporter 函数
  - 根据 profile 输出结果

- [x] 3C.2 测试 export 命令
  - `agent-reader export test.md --format pdf`
  - `agent-reader export test.md --format docx`
  - `echo "# Test" | agent-reader export --stdin --format pdf`
  - `echo "# Test" | agent-reader export --stdin --format docx`（补充：PLAN 要求 stdin 支持所有格式）

### 3D：MCP — export_document

- [x] 3D.1 在 MCP Server 中实现 `export_document` tool
  - 替换 Phase 1 的占位
  - 入参：`content`、`source_path`、`format`、`return_content`
  - PDF：`return_content=true` 时返回 base64 编码
  - DOCX：`return_content=true` 时返回 base64 编码
  - 尺寸上限 50MB 检查

- [x] 3D.2 测试 MCP export_document
  - 验证 PDF 和 DOCX 两种格式
  - 验证 `return_content` 两种模式

### 3E：Phase 3 验收

- [x] 3E.1 验收检查清单
  - [x] `agent-reader export basic.md --format pdf` 生成可打开的 PDF
  - [x] PDF 中表格表头跨页重复
  - [x] PDF 中标题不出现在页底
  - [x] `agent-reader export basic.md --format docx` 生成可打开的 DOCX
  - [x] 未安装 Pandoc 时自动 fallback + 提示
  - [x] HTML 与 PDF 视觉基本一致
  - [x] DOCX 结构正确（标题/表格/代码块层级）

---

## Phase 4：主题系统完善

- [x] 4.1 支持自定义 CSS
  - `--theme <path-to-css>` 支持传入自定义 CSS 文件路径
  - 自定义 CSS 覆盖内置主题

- [x] 4.2 完善内置主题
  - 优化亮色/暗色/打印主题的细节
  - 确保表格、代码块、引用块在所有主题下美观

- [x] 4.3 PDF 页眉页脚支持
  - 通过主题 CSS 或配置文件定义页眉页脚内容
  - 支持页码、文档标题、日期

- [x] 4.4 `--serve` 开发预览模式
  - 启动本地 HTTP 服务（绑定 `127.0.0.1`）
  - 自动端口退避（默认 3000，被占用则递增）
  - 返回实际端口
  - Ctrl+C 退出，超时自动关闭
  - 支持文件变更自动刷新（可选）
  - **验收测试**：启动两个实例，验证端口冲突时自动切换到不同端口，两个实例都能正常服务

---

## 贯穿所有 Phase 的注意事项

> 以下不是独立步骤，而是每个 Phase 开发时都必须遵守的规则。

- [x] 所有 `console.log` 在 agent 模式下必须走 stderr，stdout 仅 JSON
- [x] 所有文件输出使用 uuid 子目录隔离
- [x] 所有用户内容经过 sanitize-html 过滤后才能进入 HTML
- [x] 所有生成的 HTML 包含 CSP meta 标签
- [x] 远程图片下载必须经过 SSRF 防护 + MIME 校验
- [x] `--serve` 模式必须绑定 `127.0.0.1`
- [x] 每个 Phase 完成后运行全量测试，确保不回归
