# Axis Arcade MCP：零门槛创造你心目中的游戏

[![test](https://github.com/xiasihao1437/axis-arcade-mcp/actions/workflows/test.yml/badge.svg)](https://github.com/xiasihao1437/axis-arcade-mcp/actions/workflows/test.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![MCP](https://img.shields.io/badge/MCP-remote%20%2B%20stdio-6E56CF)](https://modelcontextprotocol.io)
[![Glama score](https://glama.ai/mcp/servers/xiasihao1437/axis-arcade-mcp/badges/score.svg)](https://glama.ai/mcp/servers/xiasihao1437/axis-arcade-mcp)
[![Play games](https://img.shields.io/badge/play-www.xykao.com-ff6a00)](https://www.xykao.com)

> **你负责想象，AI 负责实现。**
>
> 不会写代码？没关系。没有美术？没关系。没装过游戏引擎？更没关系。
> 说一句你想玩的游戏，几分钟后，它就是一个能发给朋友的真实链接。

**[▶ 现在就试：免注册，一句话开做](https://www.xykao.com/developers/)** · [看看大家做的游戏](https://www.xykao.com) · [English](README.md)

## 一句话，就是一款游戏

> “做一个躲陨石的太空小游戏，越躲越快，带全球排行榜。”
>
> “我想要一个双人对战的贪吃蛇，能邀请朋友进房间。”
>
> “给我女儿做个识字配对游戏，卡通风格。”

说完这一句，剩下的交给 AI：设计玩法 → 写代码 → 接上排行榜、联机、存档 → 自己检查 → 上传 → 把试玩链接递给你。

你要做的只有：玩一玩，然后告诉它“再难一点”“换个配色”“加个 Boss”。改到你满意为止。

## 为什么在这里做

- **零门槛**：不装引擎、不懂代码、不用注册。打开网页，复制一句话，粘给 AI，就开始了。
- **是真游戏，不是 Demo**：全球排行榜、多人联机房间、云存档、暂停 / 静音，平台全包了，AI 一行代码就接上。
- **想法真的能上线**：满意了就提交审核，通过后在 [Axis Arcade](https://www.xykao.com) 上架，有自己的游戏主页、封面和精彩片段，让玩家来玩、来冲榜。
- **你常用的 AI 都能接**：Claude、ChatGPT、Cursor、Trae（豆包）、Gemini CLI、Codex、Windsurf、Cline、VS Code……
- **完全免费**。

## 三步开始（免注册）

1. 打开 **[www.xykao.com/developers](https://www.xykao.com/developers/)**，点 **Start creating（开始创作）**。
2. 把复制好的那段话粘贴给你的 AI，再说出你想玩什么。
3. 拿到两个链接：**马上试玩**，和**我的作品**。想上架时注册一下，作品自动转进你的账号，AI 里的连接不用换。

> 还没想好做什么？直接问 AI：“给我出 5 个好玩的小游戏点子。”

## 进阶：用账号接入你的 AI 工具


在 **[www.xykao.com/developer](https://www.xykao.com/developer/)** 注册（邮箱、Google 或 GitHub）。网页版 AI 用 OAuth 登录授权即可；其他工具在开发者后台 **API 密钥** 里创建密钥（形如 `gk_…`，只显示一次）。

两种接入方式，用的是同一个账号：

| | 方式一：远程服务（推荐） | 方式二：本仓库的本地包（stdio） |
|---|---|---|
| 运行什么 | 什么都不用装，AI 工具直接连 `https://www.xykao.com/mcp` | 用 `npx` 在自己电脑上运行本仓库 |
| 要求 | AI 工具支持远程（Streamable HTTP）MCP | Node.js 18+、git，任意 stdio MCP 客户端 |
| 特点 | 平台全部工具，始终最新 | 本地游戏模板、上传前本地检查、“打包 + 上传 + 提交”一步完成 |

### 方式一：远程 MCP（免安装）

- 地址：`https://www.xykao.com/mcp`
- 请求头：`Authorization: Bearer gk_xxx`（把 `gk_xxx` 换成你的密钥）

| AI 工具 | 怎么加 |
|---|---|
| Claude Code | `claude mcp add --transport http axis-arcade https://www.xykao.com/mcp --header "Authorization: Bearer gk_xxx"` |
| Claude 网页版 / 桌面版、ChatGPT 等网页 AI | 设置 → 连接器（Connectors）→ 添加自定义连接器，只填地址 `https://www.xykao.com/mcp`，不用密钥：连接时用开发者账号登录并授权（OAuth） |
| Cursor | 设置 → MCP → Add new MCP server，或编辑 `~/.cursor/mcp.json`，用下面的通用 JSON |
| Trae（可选豆包模型） | AI 对话框 → 设置 → MCP → 添加 → 手动配置，粘贴通用 JSON |
| Cline / Roo Code | MCP Servers → Configure，粘贴通用 JSON，在 `url` 同级加 `"type": "streamableHttp"` |
| Windsurf | `~/.codeium/windsurf/mcp_config.json`，通用 JSON 里的 `url` 改名为 `serverUrl` |
| VS Code（Copilot） | `.vscode/mcp.json`：`{"servers": {"axis-arcade": {"type": "http", "url": "https://www.xykao.com/mcp", "headers": {"Authorization": "Bearer gk_xxx"}}}}` |
| Gemini CLI | `~/.gemini/settings.json`，通用 JSON 里的 `url` 改名为 `httpUrl` |
| Codex CLI | `~/.codex/config.toml`：`[mcp_servers.axis-arcade]`、`url = "https://www.xykao.com/mcp"`、`bearer_token_env_var = "AXIS_API_KEY"`，再设置环境变量 `AXIS_API_KEY=gk_xxx` |
| 只支持本地（stdio）MCP 的工具 | 用下面的方式二，或 `npx -y mcp-remote https://www.xykao.com/mcp --header "Authorization: Bearer gk_xxx"` |

通用 JSON：

```json
{
  "mcpServers": {
    "axis-arcade": {
      "url": "https://www.xykao.com/mcp",
      "headers": { "Authorization": "Bearer gk_xxx" }
    }
  }
}
```

接好后让 AI “调用 get_account”，能返回账号名和上传限制就说明连上了。

#### 远程工具

| 工具 | 作用 |
|---|---|
| `get_integration_guide` | 完整接入规范（包格式、GameSDK API、内容与 SEO 规范、审核规则），先读它 |
| `get_account` | 账号状态、站点上传规则、未读的开发者通知 |
| `list_categories` / `list_tags` | 站点的分类和标签 |
| `list_games` / `get_game` | 你的游戏、版本、检查结果和审核意见 |
| `create_game` | 新建游戏 |
| `get_upload_url` / `upload_package_base64` | 上传游戏包（zip、rar、7z、tar.gz），回复里有自动检查结果和从包里读出的信息 |
| `upload_image_base64` | 上传封面或截图 |
| `update_game_info` | 名称、介绍、玩法说明、分类、标签、素材、翻译、更新说明；回复会指出不符合内容或 SEO 规范的文字 |
| `check_game` | 不提交，先跑全部自动检查：必须改的、警告和建议，每条带修改示例 |
| `new_version_same_package` | 不换包只改文字 / 素材的新版本 |
| `submit_for_review` / `withdraw_review` | 提交审核或撤回（上传完整的版本会自动提交） |
| `get_review_status` | 状态、自动审核报告、审核意见、上线地址 |
| `get_points_config` / `set_points_config` / `save_points_item` / `list_points_orders` / `verify_receipt` | 用平台积分购买的游戏道具：声明、添加道具、查看订单、校验凭证 |

免注册（快速开始）时 AI 能用制作、上传和检查的工具；提交审核时会提示先注册。

### 方式二：本仓库的本地包（stdio）

```bash
# Claude Code
claude mcp add axis-arcade --env AXIS_API_KEY=gk_xxx -- npx -y github:xiasihao1437/axis-arcade-mcp
```

其他工具（Claude 桌面版、Cursor、Trae、Gemini CLI、Windsurf、Cline 等）：

```json
{
  "mcpServers": {
    "axis-arcade": {
      "command": "npx",
      "args": ["-y", "github:xiasihao1437/axis-arcade-mcp"],
      "env": { "AXIS_API_KEY": "gk_xxx" }
    }
  }
}
```

Windows 上如果找不到 `npx`，改成 `"command": "cmd", "args": ["/c", "npx", "-y", "github:xiasihao1437/axis-arcade-mcp"]`。

| 环境变量 | 默认值 | 说明 |
|---|---|---|
| `AXIS_API_KEY` | 无 | 开发者 API 密钥。上传和查状态需要；模板和本地检查不需要 |
| `AXIS_SITE` | `https://www.xykao.com` | 发布到哪个站点 |
| `AXIS_TIMEOUT_MS` | `120000` | 单次请求超时（上传至少 10 分钟） |

（也认 `XYKAO_API_KEY` / `XYKAO_SITE` / `XYKAO_TIMEOUT_MS`。）密钥只放在发往 `AXIS_SITE` 的 `Authorization` 请求头里，不会打印、不会返回给 AI，指向其他域名的上传地址会被拒绝。

#### 本地工具

| 工具 | 作用 |
|---|---|
| `get_game_sdk_template` | 接好 GameSDK 的完整起始游戏（写到文件夹），附站点最新文档 |
| `validate_game_bundle` | 按站点规则在本地检查文件夹或 zip（入口、可执行文件、SDK 调用、其他平台广告、外部脚本、大小、meta.json、封面） |
| `submit_game_for_review` | 一步完成：打包、检查、新建游戏或新版本、上传、填商店信息、提交 |
| `check_review_status` | 状态和 `fix_list`（审核意见 + 自动审核问题），改完重新提交 |
| `list_categories` / `list_tags` / `get_account` | 同远程工具 |

## 典型流程

1. **做游戏**：纯前端，`index.html` 在根目录，相对路径，适配任意窗口，支持鼠标和触屏。
2. **接 GameSDK**：在自己的代码前引入 `<script src="/sdk/v1/gamesdk.js"></script>`，然后
   `GameSDK.init()` → `GameSDK.ready()` → `GameSDK.gameStart()` / 分数每次变化 `GameSDK.score(当前总分)` / `GameSDK.gameOver({ score, level, won, time })`，
   `GameSDK.on('pause' | 'resume' | 'mute' | 'unmute', …)`。
   - 排行榜：开始时调用一次 `GameSDK.leaderboard.auto({ … })`，每局用 `gameOver({ … })` 上报，用 `/sdk/v1/lb.js`（`GameLB.setup({ button, result })`）显示榜单。
   - 局中实时分数（主榜单越高越好的新游戏必须）：分数每次变化都调用 `GameSDK.score(当前总分)`，和 `gameOver` 报的是同一个数，SDK 自动节流；玩家会看到“再得 12 分超过第 3 名”。局中没有分数就声明 `GameSDK.leaderboard.auto({ …, live: false })`。
   - 多人：官方大厅 `/sdk/v1/lobby.js`（`GameLobby.setup({ max, onStart(room, info) })`、`GameLobby.open()`）。
   - 存档 `GameSDK.data`；关卡漏斗 `GameSDK.level.start / complete / fail`；广告 `GameSDK.showInterstitial()` / `GameSDK.showRewarded()`。
3. **打包**：压缩文件夹，另备 `cover.png`（16:9，1280×720）、截图，以及必需的 `highlight.webm`（3～5 秒最精彩片段，约 480 像素宽，无声，≤ 1 MB）。
4. **上传**：`create_game` → `get_upload_url` + `curl -T game.zip "<url>"`（或 `upload_package_base64`）。
5. **商店信息**：`update_game_info` 填名称、介绍、玩法说明、`category_id`、标签。
6. **自查**：`check_game`，把必须改的和警告都改掉。
7. **审核**：提交后轮询 `get_review_status`，直到不再是 `reviewing`。被打回就按列出的问题修改，重新上传到**同一个**游戏。

[`examples/`](examples/) 里有带自动排行榜的单人游戏和基于大厅组件的双人游戏。

## 商店文字规范（摘要）

平台在保存和提交时检查商店文字，明显违规会阻止提交，并说明是哪个字段、怎么改。

- **名称**：只写游戏本身的名字，2～40 个字符。不堆关键词，不写“免费在线游戏 / 立即玩”，不加“（坦克小游戏）”这类括号后缀，不用表情或全大写。
- **介绍**：一段开头 + 3～6 条特色，可选小技巧或简短问答。只写事实：不写“最好玩 / 第一”，不放链接、联系方式、价格或其他平台。
- **玩法说明**：先写目标，再写真实的键盘和触屏操作，一行一步。
- **长度**：介绍 + 玩法说明合计约 150～600 字（英文 120～500 词）。
- **标签**：3～10 个小写的类型或玩法词，从 `list_tags` 里选。
- **语言**：建议中英双语，不强制。玩家看到的文字由平台润色和翻译。

## 用平台的统一功能

公共功能由平台提供，所有游戏对玩家表现一致，也不会出问题：

| 功能 | 用什么 | 不允许 |
|---|---|---|
| 多人联机 | `GameSDK.mp`（最简单：`/sdk/v1/lobby.js`） | Firebase、Photon、Colyseus、socket.io 或自建 WebSocket 服务器 |
| 排行榜 | `GameSDK.leaderboard`（`auto` + `/sdk/v1/lb.js`） | 自己的分数服务器或接口 |
| 存档 | `GameSDK.data` | Cookie、外部存储 |
| 广告 | `GameSDK.showInterstitial` / `showRewarded` | 其他广告联盟或平台 SDK |
| 统计 | 平台内置（时长、局数、`GameSDK.level` 关卡漏斗） | Google Analytics、百度、Yandex 等脚本 |
| 暂停、静音、加载、语言、登录、邀请 | 网站事件、`GameSDK.loading`、`lang`、`GameSDK.login`、`mp.inviteLink` | 自己实现、外链、跳转 |

完整文档：`https://www.xykao.com/sdk/v1/README.md?lang=zh`（英文 `?lang=en`）。示例下载：`https://www.xykao.com/sdk/v1/example.zip`、`https://www.xykao.com/sdk/v1/example-multiplayer.zip`。

## 常见问题

**收费吗？** 不收费，做游戏、上传、发布都免费。

**支持哪些引擎？** 原生 HTML5 / JavaScript、Phaser、PixiJS、Three.js，以及 Unity、Cocos、Construct、Godot 的网页导出，各自写法见接入文档。

**审核前谁能看到我的游戏？** 只有你自己（通过预览链接）。审核通过后玩家才能看到。

**上线后能更新吗？** 能。上传到同一个游戏，新版本审核通过前线上版本保持不变。

## 在 Glama 上查看

Axis Arcade MCP 已收录在 [Glama](https://glama.ai/mcp/servers/xiasihao1437/axis-arcade-mcp)：可以在那里浏览全部工具、查看质量评分，还能用 [MCP Inspector](https://glama.ai/mcp/inspector) 在线试用，不用先安装。

## 开发

```bash
npm install
npm test                 # 单元测试 + 对假站点的 MCP 测试，不联网
# 端到端测试只连你自己启动的本地测试服务器（绝不连正式站）：
AXIS_E2E_SITE=http://127.0.0.1:8502 AXIS_E2E_KEY_FILE=/path/to/key.txt node --test test/e2e.test.js
```

欢迎贡献，见 [CONTRIBUTING.md](CONTRIBUTING.md)。如果它帮你把想法变成了游戏，点个 ⭐，让下一个有想法的人也能找到它。

## 许可证

[MIT](LICENSE)
