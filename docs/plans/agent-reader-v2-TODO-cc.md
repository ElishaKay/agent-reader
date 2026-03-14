# Agent Reader v2 — 可执行步骤清单

> 基于 `agent-reader-v2-PLAN-cc.md`（v6），拆解为可执行的开发步骤。
> 每个步骤前有勾选框，完成后打勾。
> 执行顺序：P0 → P1 → P2 → P4

---

## P0：Puppeteer 云环境自动适配

### P0-A：容器环境检测函数

- [x] P0-A.1 在 `src/core/exporter.js` 中新增 `detectContainerEnv()` 函数
  - 返回 `boolean`，命中任一条件即返回 `true`：
    - 存在 `/.dockerenv` 文件（用 `fs.accessSync` 检测，不读内容）
    - 存在 `/run/.containerenv` 文件
    - 环境变量 `CI` 为 `'true'`（`process.env.CI === 'true'`）
    - 当前用户是 root：`typeof process.getuid === 'function' && process.getuid() === 0`
  - Windows 兼容：`getuid` 检查必须先判断 `typeof`，否则 TypeError 崩溃

- [x] P0-A.2 新增 `getSandboxArgs(sandboxMode)` 函数
  - 参数 `sandboxMode`：`'auto' | 'on' | 'off'`
  - 三态逻辑：
    - `'on'` → 返回空数组 `[]`（强制保留沙盒）
    - `'off'` → 返回 `['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']`
    - `'auto'`（默认）→ 调用 `detectContainerEnv()`，容器内返回上述三参数，否则返回 `[]`
  - 优先级解析（在此函数外部处理）：显式参数 > 环境变量 `AGENT_READER_SANDBOX` > 默认 `'auto'`

- [x] P0-A.3 编写 `detectContainerEnv()` 单元测试
  - 文件：`test/core/exporter.test.js`（在现有文件中追加）
  - 测试用例：
    - mock `CI=true` → 返回 `true`
    - mock 无任何容器标志 → 返回 `false`
    - mock `process.getuid` 不存在（模拟 Windows）→ 不崩溃，正常返回
  - 注意：`/.dockerenv` 检测在非 Docker 环境下天然返回 `false`，不需要 mock 文件系统

- [x] P0-A.4 编写 `getSandboxArgs()` 单元测试
  - `sandbox='on'` → 返回 `[]`
  - `sandbox='off'` → 返回包含三个参数的数组
  - `sandbox='auto'` + 容器环境 → 返回三个参数
  - `sandbox='auto'` + 非容器环境 → 返回 `[]`

### P0-B：修改 exportPDF 接收 sandbox 参数

- [x] P0-B.1 修改 `exportPDF()` 函数签名
  - `options` 增加 `sandbox` 字段（默认 `'auto'`）
  - 在 `puppeteer.launch()` 的 `args` 中合并 `getSandboxArgs(sandbox)` 的结果
  - 现有的 `landscape` 相关 args 保持不变，sandbox args 追加在后面

### P0-C：所有 PDF 入口统一透传

- [x] P0-C.1 `src/cli/commands.js` — 所有涉及 PDF 的子命令增加 `--sandbox` 选项
  - `export` 子命令：增加 `.option('--sandbox <mode>', 'Puppeteer sandbox mode: auto|on|off', 'auto')`
  - `render` 子命令（如果有 PDF 相关路径）：同上
  - `slides` 子命令（`--format pdf` 路径）：同上
  - 解析优先级：CLI 参数 > `process.env.AGENT_READER_SANDBOX` > `'auto'`

- [x] P0-C.2 `src/mcp/server.js` — 内部自动检测，不暴露参数
  - `export_document` tool：调用 `exportPDF()` 时传入 `sandbox: process.env.AGENT_READER_SANDBOX || 'auto'`
  - `open_file` tool：同上
  - `create_slideshow` tool（PDF 导出路径）：同上
  - 不在 MCP tool 的 inputSchema 中增加 sandbox 参数

- [x] P0-C.3 `src/utils/server.js` — `/api/export` 路由透传
  - `server.js:129` 处调用 `exportPDF()` 时，增加 `sandbox: process.env.AGENT_READER_SANDBOX || 'auto'`
  - 同样处理 `exportDOCXFromHTML()` 调用（虽然 DOCX 不需要 sandbox，保持接口一致）

- [x] P0-C.4 `src/core/opener.js` — PDF 导出路径透传
  - `openTarget()` 中如果走 PDF 导出路径，确保 sandbox 参数传递到 `exportPDF()`

### P0-D：P0 验收

- [x] P0-D.1 运行全量测试确保不回归
  - `npm test` 全部通过（现有 26 个测试 + 新增测试）

- [x] P0-D.2 手动验证
  - 本地 macOS：`agent-reader export test.md --format pdf` 正常生成 PDF（sandbox=auto，非容器，不加参数）
  - `agent-reader export test.md --format pdf --sandbox off` 强制关闭沙盒也能生成
  - `AGENT_READER_SANDBOX=off agent-reader export test.md --format pdf` 环境变量方式也能生效

---

## P1：Word 导出 fallback 增强

### P1-A：增强 inline token 处理

- [x] P1-A.1 重构 `markdownToDocx()` 中的 inline 渲染逻辑
  - 当前 `inlineToPlainText()` 只提取纯文本，需要改为 `inlineToDocxRuns()` 返回 `TextRun[]` 数组
  - 新函数遍历 `token.children`，按 token type 生成对应的 TextRun：
    - `text` → `new TextRun(content)`
    - `strong_open` / `strong_close` → 设置 `bold: true` 状态
    - `em_open` / `em_close` → 设置 `italics: true` 状态
    - `code_inline` → `new TextRun({ text: content, font: 'Consolas', shading: { type: ShadingType.CLEAR, fill: 'F4F4F5' } })`
    - `link_open` / `link_close` → 收集 href，用 `ExternalHyperlink` 包裹子 TextRun
    - 支持嵌套（如粗体内的代码）：用状态栈追踪当前格式
  - 文件：`src/core/exporter.js`

- [x] P1-A.2 更新 `markdownToDocx()` 中所有调用 `inlineToPlainText()` 的地方
  - heading 段落：改用 `inlineToDocxRuns()` 生成的 children
  - 普通段落：同上
  - 列表项：同上（保留 bullet/number 前缀为普通 TextRun，后面拼接 inline runs）
  - 表格单元格：同上
  - 注意：`docx` 库的 `ExternalHyperlink` 需要从 `docx` 包额外导入

- [x] P1-A.3 保留 `inlineToPlainText()` 用于 TOC 生成
  - TOC 条目只需要纯文本，不需要格式化
  - `collectTocEntries()` 继续使用 `inlineToPlainText()`

- [x] P1-A.4 编写 inline 渲染单元测试
  - 文件：`test/core/exporter.test.js`（追加）
  - 测试用例：
    - `**bold**` → 生成包含 `bold: true` 的 TextRun
    - `*italic*` → 生成包含 `italics: true` 的 TextRun
    - `` `code` `` → 生成包含 `font: 'Consolas'` 的 TextRun
    - `[link](url)` → 生成 ExternalHyperlink
    - `**bold `code` bold**` → 嵌套格式正确（bold + code 同时生效）
    - 纯文本不变 → 普通 TextRun

### P1-B：Warning 文案优化

- [x] P1-B.1 新增平台检测辅助函数 `getPandocInstallHint()`
  - 文件：`src/core/exporter.js`
  - 逻辑：
    - `process.platform === 'darwin'` → `'brew install pandoc'`
    - `process.platform === 'win32'` → `'winget install pandoc（或 choco install pandoc / scoop install pandoc）'`
    - 其他（Linux）→ `'apt-get install pandoc（或 yum install pandoc）'`
  - 返回完整提示字符串

- [x] P1-B.2 修改 `exportDOCX()` 中 Pandoc 不可用时的 warning
  - 当前文案：`'Pandoc not found, using docx fallback. Install Pandoc for better results.'`
  - 新文案：`'⚡ 当前使用基础排版模式。想要更精美的代码高亮和智能表格？一行命令解锁：<平台命令>'`
  - warnings 数组中同时包含机器可读的 `'pandoc_not_found'` 和人类可读的提示

- [x] P1-B.3 确保 Warning 仅在 docx 导出时触发
  - 检查 `renderMarkdown()` 和 `exportPDF()` 中没有 Pandoc 相关 warning
  - 只有 `exportDOCX()` 和 `exportDOCXFromHTML()` 中才检查 Pandoc

- [x] P1-B.4 编写 Warning 文案测试
  - 文件：`test/core/exporter.test.js`（追加）
  - mock `checkPandoc()` 返回 `{ available: false }`
  - 验证 warnings 数组包含 `'pandoc_not_found'`
  - 验证 warnings 中包含平台对应的安装命令字符串

### P1-C：P1 验收

- [x] P1-C.1 运行全量测试
  - `npm test` 全部通过

- [x] P1-C.2 手动验证 fallback 效果
  - 临时将 Pandoc 从 PATH 中移除（或 mock）
  - `agent-reader export test.md --format docx` 生成 Word 文件
  - 打开 Word 验证：粗体、斜体、代码、链接格式正确
  - 验证 CLI 输出包含引导式 Warning

---

## P2：OpenClaw Skill 格式 + 路径穿越防护

### P2-A：路径穿越防护（pathGuard）

- [x] P2-A.1 新建 `src/utils/pathGuard.js`
  - 导出 `async function assertWithinBase(targetPath, baseDir)` 函数
  - 校验逻辑：
    1. 对 `baseDir` 做 `fs.realpath()` 得到真实路径 `realBase`
    2. 对 `targetPath` 做 `fs.realpath()`：
       - 文件存在 → 得到 `realTarget`
       - 文件不存在（ENOENT）→ 对最近存在的父目录做 `realpath`，拼接剩余路径后得到 `realTarget`
       - 父目录也不存在 → 直接返回 `false`
    3. `const rel = path.relative(realBase, realTarget)`
    4. 判定：`!rel.startsWith('..') && !path.isAbsolute(rel)` → 安全，返回 `true`
    5. 否则返回 `false`
  - 不抛异常，返回 boolean，由调用方决定跳过还是报错

- [x] P2-A.2 编写 pathGuard 单元测试
  - 文件：`test/utils/pathGuard.test.js`（新建）
  - 测试用例：
    - 正常子路径 → 返回 `true`
    - `../../etc/passwd` 穿越 → 返回 `false`
    - `../sibling-dir/file` 穿越 → 返回 `false`
    - 同名前缀目录（如 base=`/app/workspace`，target=`/app/workspace_hacked/x`）→ 返回 `false`
    - 目标文件不存在但父目录在 base 内 → 返回 `true`
    - 目标文件不存在且父目录也不存在 → 返回 `false`
    - （如果测试环境支持）symlink 指向 base 外 → 返回 `false`

- [x] P2-A.3 在 `src/core/assets.js` 中集成 pathGuard
  - `processLocalImage()` 函数中，`path.resolve(baseDir, cleanSrc)` 之后：
    - 调用 `assertWithinBase(resolvedPath, baseDir)`
    - 返回 `false` 时：跳过该图片 + `warnings.push('path traversal blocked: <cleanSrc>')`
  - 仅在有 `baseDir` 时才做校验（无 baseDir 的场景已经在前面跳过了）

- [x] P2-A.4 在 `src/core/assets.js` 中补充路径穿越测试
  - 文件：`test/core/assets.test.js`（追加）
  - 测试用例：含 `../../etc/passwd` 的图片 src → 被跳过 + 产生 warning

### P2-B：OpenClaw SKILL.md

- [x] P2-B.1 在仓库根目录创建 `SKILL.md`
  - YAML frontmatter：
    ```yaml
    ---
    name: agent_reader
    description: 把 Markdown 渲染成漂亮网页、导出 Word/PDF、图片做幻灯片。专为 AI Agent 输出设计。
    ---
    ```
  - Markdown 正文：
    - 功能概述（渲染、导出、幻灯片）
    - 触发条件（用户要求美化文档、导出 Word/PDF、展示图片时）
    - CLI 调用方式（`agent-reader render`、`agent-reader export`、`agent-reader slides`）
    - MCP 调用方式（tool 名称 + 简要参数说明）
    - 安装方式（`npm install -g agent-reader`）

- [x] P2-B.2 创建 `openclaw-skill/` 目录
  - 复制 `SKILL.md` 到 `openclaw-skill/SKILL.md`（不用 symlink）

### P2-C：JSON Schema

- [x] P2-C.1 创建 `openclaw-skill/schema.json`
  - 手写 JSON Schema，覆盖三个核心 MCP tool：
  - `render_markdown`：
    - `content`（string，必填）
    - `source_path`（string，可选，描述中注明"仅允许在源文件所在目录内解析相对路径"）
    - `theme`（string，可选）
    - `auto_open`（boolean，可选）
    - `return_content`（boolean，可选）
  - `export_document`：
    - `content`（string，必填）
    - `source_path`（string，可选）
    - `format`（enum: pdf/docx，必填）
    - `return_content`（boolean，可选）
  - `create_slideshow`：
    - `image_dir`（string，必填）
    - `auto_play`（number，可选）
    - `auto_open`（boolean，可选）
    - `return_content`（boolean，可选）
  - 每个 tool 的输出结构也写入 schema（`html_path`/`file_path`/`content_data`/`format`/`size`/`warnings`）

- [x] P2-C.2 创建 schema 一致性自动化测试
  - 文件：`test/mcp/schema.test.js`（新建）
  - 逻辑：
    - 读取 `openclaw-skill/schema.json`
    - 读取 `src/mcp/server.js` 中注册的 tool 定义（通过导入或正则提取）
    - 对比每个 tool 的参数名、类型、必填项是否一致
    - 不一致则测试失败，CI 门禁级别

### P2-D：P2 验收

- [x] P2-D.1 运行全量测试
  - `npm test` 全部通过（含新增的 pathGuard + schema 一致性测试）

- [x] P2-D.2 手动验证
  - `SKILL.md` 格式符合 OpenClaw 规范（frontmatter + markdown body）
  - `openclaw-skill/schema.json` 可被 JSON Schema 验证器解析
  - 路径穿越防护：构造含 `../../` 的 Markdown 图片路径，验证被拦截

---

## P4：README 和文档完善

### P4-A：README 内容补充

- [x] P4-A.1 增加醒目的幻灯片使用示例
  - 在"核心能力"表格后增加独立的"快速上手"章节
  - 包含 `agent-reader slides ./my-images/` 的完整示例
  - 说明支持的图片格式和自动排序规则

- [x] P4-A.2 增加"云环境部署"章节
  - Docker 注意事项：
    - Puppeteer 在容器内自动检测并关闭沙盒
    - 如需手动控制：`AGENT_READER_SANDBOX=off`
    - 建议 Dockerfile 安装 Chrome 依赖：`apt-get install -y chromium-browser`
  - CI 环境：`CI=true` 时自动适配

- [x] P4-A.3 增加"没有 Pandoc 怎么办"FAQ
  - 说明：不装 Pandoc 也能导出 Word，只是格式稍简单
  - 安装命令：macOS / Linux / Windows 三平台
  - 效果对比：有 Pandoc vs 无 Pandoc

- [x] P4-A.4 增加 Puppeteer 进阶安装说明
  - 跳过 Chromium 下载：`PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true npm install -g agent-reader`
  - 指定浏览器路径：`PUPPETEER_EXECUTABLE_PATH=/path/to/chrome`
  - 适用场景：已有 Chrome 的环境、CI 缓存优化

### P4-B：测试图片目录

- [x] P4-B.1 创建 `test/fixtures/images/` 目录
  - 放入 2-3 张小测试图片（< 100KB 每张）
  - 命名：`1-sample.png`、`2-sample.png`、`10-sample.png`（验证自然排序）

### P4-C：P4 验收

- [x] P4-C.1 README 可读性检查
  - 新用户能在 30 秒内找到安装和使用方法
  - 幻灯片功能有独立、醒目的示例
  - 云环境部署有清晰的指引

- [x] P4-C.2 运行全量测试确保不回归
  - `npm test` 全部通过

---

## 最终验收

- [x] 全量测试通过（`npm test`）
- [x] `agent-reader doctor` 输出正确
- [x] 版本号更新（`package.json` version bump 到 `1.1.0`）
- [x] git commit + tag
