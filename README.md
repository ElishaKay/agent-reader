# Agent Reader — 把 Markdown 变成好看的文档

AI Agent 生成的 Markdown 文件，普通人看着头疼。这个工具帮你一键转成漂亮网页、Word、PDF，还能把图片做成幻灯片播放。文档页和幻灯片都内置目录导航，能快速跳转任意章节/页。

## 安装（只需要做一次）

### 前提条件

电脑上需要有 Node.js（18 或更高版本）。打开终端，输入 `node -v` 看看有没有。没有的话去 https://nodejs.org 下载安装。

### 安装步骤

打开终端（Mac 上按 `Cmd + 空格`，输入"终端"，回车），然后逐行复制粘贴：

```bash
# 1. 进入项目目录
cd /Users/clare/Desktop/Claude/agent-reader

# 2. 安装依赖
npm install

# 3. 让 agent-reader 命令全局可用
npm link
```

装完后输入 `agent-reader doctor` 验证一下，看到全是 ✓ 就说明装好了。

## 小白模式（推荐）

你只需要记住两句话：

1. 第一次设置偏好（网页 / Word / PDF / PPT 展示）
```bash
agent-reader setup --default-open web
```

可选值：`web`、`word`、`pdf`、`ppt`。

2. 以后直接说“帮我打开它”对应的命令就是：
```bash
agent-reader open 文件路径
```

系统会自动按你的偏好打开，不用再记 `render/export/slides`。

如果临时指定格式：
```bash
agent-reader open 文件路径 --as word
agent-reader open 文件路径 --as pdf
agent-reader open 图片目录 --as ppt --auto 5
```

## 日常使用（进阶）

### 看 Markdown 文档（自动弹出浏览器）

```bash
agent-reader render 你的文件.md
```

默认会在左侧生成可点击目录，方便快速切换到任意部分。

比如：
```bash
agent-reader render "/Users/clare/Desktop/抖音热点创作/【总控】抖音爆款歌曲创作全流程_2.0.md"
```

### 换主题

```bash
# 亮色（默认）
agent-reader render 你的文件.md --theme light

# 暗色（适合晚上看）
agent-reader render 你的文件.md --theme dark

# 打印友好（没有背景色，省墨）
agent-reader render 你的文件.md --theme print
```

### 导出 Word（可以发给别人）

```bash
agent-reader export 你的文件.md --format docx
```

### 导出 PDF（适合存档）

```bash
agent-reader export 你的文件.md --format pdf
```

### 图片做成幻灯片

把一堆图片放在一个文件夹里，然后：

```bash
# 手动翻页
agent-reader slides ./图片文件夹/

# 每 5 秒自动切换
agent-reader slides ./图片文件夹/ --auto 5
```

打开后可以用键盘左右键翻页，也可以点全屏按钮。
如果图片很多，可以点右上角“目录”按钮，从目录里直接跳到任意一页。

### 指定输出位置

默认文件存在系统临时目录。想存到指定位置：

```bash
agent-reader render 你的文件.md --out-dir ~/Desktop
```

### 清理临时文件

用久了临时目录会积累文件，清理一下：

```bash
agent-reader clean
```

### 检查环境

```bash
agent-reader doctor
```

会告诉你 Node.js、Pandoc、Puppeteer 是否正常。

## 给 AI Agent 用（开发者）

### CLI Agent 模式

Agent 调用时加 `--profile agent`，输出变成纯 JSON，方便程序解析：

```bash
agent-reader render report.md --profile agent --json
# 输出: {"path":"...","format":"html","size":12345,"warnings":[]}
```

### MCP Server

启动：

```bash
npm run mcp
```

Claude Desktop 配置（`claude_desktop_config.json`）：

```json
{
  "mcpServers": {
    "agent-reader": {
      "command": "node",
      "args": ["/Users/clare/Desktop/Claude/agent-reader/src/mcp/server.js"]
    }
  }
}
```

提供三个工具：
- `render_markdown` — Markdown 转网页
- `export_document` — 导出 PDF/Word
- `create_slideshow` — 图片幻灯片
- `open_file` — 一句话打开（按偏好自动选择 web/word/pdf/ppt）
- `configure_user_preferences` — 设置默认偏好
- `get_user_preferences` — 读取当前偏好

## 依赖说明

- Pandoc：Word 导出更好看（可选，没有也能用，会自动降级）
- Puppeteer：PDF 导出需要（安装时自动下载）
