# Yayi Design

面向 **DeepSeek Harness（DSH）** 与 **Antigravity** 的本地设计工作台与离线画布编辑器：把项目管理、版本迭代筛选、元素级改动钉、设计规范、组件库与快捷指令整合到同一套本地工作流。

![Yayi Design 本地设计工作台与离线画布编辑器概览](assets/yayi-design-overview.svg)

---

## 核心功能

### 1. 统一项目管理工作台（DSH + Antigravity 共用）

![Yayi Design 统一项目管理工作台与双端共用示意图](assets/feature-workbench.svg)

- 🖥️ **一套本地服务，双端共用**：DSH 插件与 Antigravity 插件直连同一本地工作台（`http://127.0.0.1:4780/`），无重复导航，项目与配置完全同步。
- 🖼️ **真实画板封面预览**：卡片自动实时渲染画板作为封面，支持悬停更换封面画板、重命名与删除，并提供浅/深色切换、`⌘K` 快速搜索和 `1–4` 页签快捷键。
- ⚡ **50/50 双入口操作**：点击 **`⚑ <当前版本>`** 直达该版本的「仅看改动」视图；点击 **`打开画布 →`** 进入完整画布。

---

### 2. 版本管理、改动筛选与离线单文件导出

![Yayi Design 版本管理、分享参数与原生 HTML 仅本次改动导出示意图](assets/feature-version-export.svg)

- ⚑ **多版本与旗帜标记**：在编辑器左上角新建、切换、重命名、删除版本；点击画板标题前的旗帜即可标记本次改动，开启「仅看当前版本改动」后无关画板自动降暗。
- 🔗 **分享链接自动带版本参数**：复制局域网分享链接时自动附加 `?yayiVer=<id>&yayiOnly=1`（服务端 303 跳转自动保留参数），研发与测试打开即直达当前版本改动范围。
- 📦 **原生导出融合「HTML · 仅本次改动」**：直接复用原生 `Standalone web page` 管线，仅导出当前版本标记的画板为离线单文件 HTML；支持评论者/编辑者权限下载，并兼容局域网 HTTP 环境。

---

### 3. 画板内「元素角落吸附改动钉」（① ② ③）与 AI / PRD 联动

![Yayi Design 元素角落吸附改动钉、全屏贴合与 AI PRD 联动示意图](assets/feature-change-pins.svg)

- 📍 **选元素零打字落钉**：开启 **`📍 落钉`** 模式后，鼠标滑过按钮、筛选框、表头等真实 UI 元素自动高亮并在**元素右上角**预览落钉；连续点击即可无打断落上虚线草稿钉，同时自动记录元素文案、CSS 选择器与百分比坐标，并自动将该画板纳入当前版本改动。
- 🎯 **全屏预览实时 DOM 贴合**：在全屏预览（Play 模式）及分享给他人只读/评论预览时，改动钉通过实时 DOM 锚点紧贴对应元素右上角（滚动、缩放不漂移），顶栏支持一键显隐与清单跨画板跳转。
- ✨ **定稿一键补全描述与 PRD 提纲**：右侧「改动点清单」提供 **`✨ 复制给 AI 补全空白描述`**（AI 读取画板源码写回 `canvas.json`）和 **`📋 复制为 PRD 改动提纲`**（按「页面 → 画板 → ① ② ③」输出 Markdown）。

---

### 4. 全局组件页、实时组件库与交互式设计规范

![Yayi Design 全局组件分区、实时组件库与交互式设计规范示意图](assets/feature-kit-design-system.svg)

- 🧩 **全局组件页视觉分区**：页面下拉列表自动识别「全局组件 / 组件库」页并视觉分隔沉底，不与业务页面混排。
- 🧱 **实时组件库与一键引用**：直接渲染各项目组件页下的 `.dc.html`，支持一键复制 `<dc-import name="..." />` 或直达编辑；编辑器内置组件速取面板支持拖拽落地独立副本。
- 🎨 **交互式设计规范**：内置 Live UI Specimen 实时预览、色板在线编辑、一键复制 CSS Variables 与一键应用到项目。

---

### 5. 快捷入口与行内快捷回复条

- ⚙️ 工作台可视化配置常用提示词按钮（新增、编辑、排序、启停），改完立即生效。
- 💬 Antigravity 插件内置行内快捷回复条与全局规则，在对话底部一键发送常用指令（如「按评论修改 / 推Git / 继续 / OK」）。

---

## 隐私与本地数据说明

- 🛡️ **纯本地运行**：工作台与编辑器仅监听本机（默认 `4780` 及项目独立端口），不向任何外部云端上传设计稿或评论数据。
- 📁 **业务数据完全隔离**：所有画板项目、评论与版本记录保存在本地工作区 `designs/`，已在 `.gitignore` 中排除，本仓库不包含任何业务画板数据。

---

## 仓库目录结构

```text
yayidesign/
├── assets/                   # README 矢量概览与功能示意图（SVG）
├── yayi-dsh-bundle/          # DeepSeek Harness (DSH) 自包含插件包（工作台 + 离线编辑器）
├── yayi-agy-plugin/          # Antigravity 插件（共用 4780 工作台 + MCP 工具 + 行内快捷回复条）
├── skills/
│   └── claude-design-yayi/   # Yayi Design 画布生成与编辑 Skill（SKILL.md / 编辑器脚本 / 规范与模板）
├── yayi-workbench/           # 独立运行的本地工作台副本（与 yayi-dsh-bundle/workbench 同步）
├── README.md
├── CHANGELOG.md
└── LICENSE
```

---

## 快速安装

### 1. 克隆仓库

```bash
git clone https://github.com/erinwangstudio-art/yayidesign.git
```

### 2. 在 DeepSeek Harness (DSH) 中安装

打开 **Plugins → Add plugin**，选择本地目录：

```text
<仓库目录>/yayi-dsh-bundle
```

启用后左侧导航出现 **Yayi Design** 入口，自动拉起本地工作台（`http://127.0.0.1:4780/`）。

### 3. 在 Antigravity 中安装

将 `<仓库目录>/yayi-agy-plugin` 链接或安装到 `~/.gemini/config/plugins/yayi-design`，按需调整 `mcp_config.json` 中的 `YAYI_WORKSPACE_ROOT` 指向你的设计工作区目录。

---

## License

参见 [LICENSE](LICENSE) 与 [NOTICE.md](NOTICE.md)。
