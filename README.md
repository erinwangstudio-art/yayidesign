# Yayi Design

Yayi Design 是一套面向 **DeepSeek Harness（DSH）** 与 **Antigravity** 的本地设计工作台与离线画布编辑器：把项目管理、版本迭代标记、画板内元素级改动钉、设计规范、组件库与快捷指令整合到同一个本地工作流里，所有数据均保存在本地工作区 `designs/`（本仓库不包含具体业务画板数据）。

---

## 核心能力

### 1. 统一项目管理工作台（DSH + Antigravity 共用）
- **一套服务两端共用**：DSH 插件与 Antigravity 插件共用本地工作台服务（默认 `http://127.0.0.1:4780/`），零重复导航，数据完全一致。
- **极简极客界面**：点阵画布背景、浅色 / 深色主题切换、`⌘K` 快速搜索、`1–4` 快捷键切换页签。
- **真实画板封面预览**：项目卡片自动实时渲染业务画板作为封面，支持悬停随时更换封面画板、重命名与删除。
- **50/50 双入口按钮**：
  - **`⚑ <当前版本>`**：一键进入画布并自动开启「仅看当前版本改动」筛选模式；
  - **`打开画布 →`**：进入完整画布视图。

### 2. 版本管理与改动筛选
- **多版本管理**：在编辑器左上角直接新建、切换、重命名、删除迭代版本（数据按版本隔离存在项目 `project/canvas.json` 的 `yayiVersions` 中）。
- **画板级改动标记（旗帜 `⚑`）**：点击任意画板标题前的旗帜即可纳入/移出当前版本改动；开启「仅看当前版本改动」后，非本次改动页面与画板自动降暗，页面列表同步高亮改动页面。
- **分享链接自动带版本参数**：复制局域网分享链接时自动附加 `?yayiVer=<id>&yayiOnly=1`，研发/测试打开即直达指定版本的改动范围（服务端 303 跳转自动保留参数）。
- **原生导出融合「HTML · 仅本次改动」**：直接复用原生 `Standalone web page` 打包管线，仅导出当前版本标记的画板为离线单文件 HTML；支持评论者/编辑者权限下载，并兼容局域网 HTTP 环境。

### 3. 画板内「元素角落吸附改动钉」（`① ② ③`）
专为迭代后期老页面的局部细微改动设计，评审、交付、验收全程复用：
- **零打字快速落钉**：开启顶栏 **`📍 落钉`** 模式后，鼠标滑过画板内真实 UI 元素（按钮、筛选框、表头、卡片等）会自动高亮边框并在**元素右上角**预览落钉；连续点击即可无打断落上编号钉，同时自动记录元素文案、CSS 选择器与百分比坐标，并自动将该画板标记为本版本改动。
- **拖拽微调与气泡编辑**：画布态支持拖拽钉子微调位置；点击钉子随时补充、修改或删除说明；切换版本时老版本钉子自动隐藏隔离。
- **右侧「改动点清单」与 AI / PRD 联动**：
  - **`✨ 复制给 AI 补全描述`**：平时只管标位置，定稿时一键复制给 AI，AI 读取 `canvas.json` + `.dc.html` 源码批量写回所有空白钉子描述；
  - **`📋 复制为 PRD 改动提纲`**：按「页面 → 画板 → ① ② ③」导出结构化 Markdown，直接贴入飞书 PRD 或交由 AI 扩写。
- **全屏预览（Play 模式）实时贴合**：进入全屏预览或分享给他人只读/评论预览时，改动钉通过实时 DOM 锚点紧贴对应元素右上角（滚动、缩放不漂移），支持顶栏一键显隐与清单跨画板跳转。

### 4. 全局组件页、组件库与设计规范
- **全局组件页视觉分区**：页面下拉列表中自动识别「全局组件 / 组件库」页并视觉分隔沉底，不与业务页面混排。
- **组件库**：工作台直接读取各项目「组件」页下的 `.dc.html` 实时缩放渲染，支持一键复制 `<dc-import name="..." />` 或直达编辑；编辑器内置组件速取面板支持拖拽落地。
- **设计规范工作区**：内置交互式 Live UI Specimen 实时预览、色板在线编辑、一键复制 CSS Variables 以及绑定应用到项目。

### 5. 快捷入口与行内快捷回复条
- 工作台可视化配置常用提示词按钮（新增、编辑、排序、启停），改完即生效。
- Antigravity 插件内置行内快捷回复条与全局规则，一键发送常用回复指令（如「按评论修改 / 推Git / 继续 / OK」）。

---

## 仓库目录结构

```text
yayidesign/
├── yayi-dsh-bundle/          # DeepSeek Harness (DSH) 自包含插件包
│   ├── editor/               # 内置离线画布编辑器（server.mjs / artifact.mjs / kit-tab.js / share-ui.js）
│   ├── workbench/            # 本地项目管理工作台（server.mjs / index.html）
│   ├── client.js             # DSH 侧边栏入口与快捷指令注入
│   └── package.json
├── yayi-agy-plugin/          # Antigravity 插件（共用 4780 工作台 + MCP 工具 + 行内快捷回复条）
│   ├── app.html              # 零多余导航壳层，直接嵌入本地工作台
│   ├── server.py             # MCP Server（open_yayi_design / quick_reply_bar）
│   ├── quick-bar.html        # 行内快捷回复栏 UI
│   ├── rules/AGENTS.md       # 行内快捷回复条全局规则
│   └── plugin.json
├── skills/
│   └── claude-design-yayi/   # Yayi Design 画布生成与编辑 Skill（SKILL.md / 脚本 / 靛紫规范 / 起步模板）
├── yayi-workbench/           # 独立运行的本地工作台副本（与 yayi-dsh-bundle/workbench 同步）
├── README.md
├── CHANGELOG.md
└── LICENSE
```

> 本地业务画板项目默认存放在工作区 `designs/<项目名>/` 目录下，已在 `.gitignore` 中排除，不会随代码提交到仓库。

---

## 快速安装

### 1. 克隆仓库

```bash
git clone https://github.com/erinwangstudio-art/yayidesign.git
```

### 2. 在 DeepSeek Harness (DSH) 中安装
打开 **Plugins → Add plugin**，选择目录：

```text
<仓库目录>/yayi-dsh-bundle
```

启用后左侧导航会出现 **Yayi Design** 入口，自动拉起本地工作台（`http://127.0.0.1:4780/`）。

### 3. 在 Antigravity 中安装
将 `<仓库目录>/yayi-agy-plugin` 链接或安装到 `~/.gemini/config/plugins/yayi-design`，并根据需要调整 `mcp_config.json` 中的 `YAYI_WORKSPACE_ROOT` 指向你的设计工作区目录。

---

## License

参见 [LICENSE](LICENSE) 与 [NOTICE.md](NOTICE.md)。
