# Yayi Design

Yayi Design 是一套面向 DeepSeek Harness（DSH）的本地设计工作台：把画布项目、设计规范、组件库和对话快捷入口集中到一个常驻面板里，并自带可离线运行的画布编辑器。

插件在 DSH 左侧导航提供固定入口；点击后，主区域直接嵌入本地工作台 `http://127.0.0.1:4780/`。工作台和编辑器都只监听本机地址，数据保存在本地工作区。

![Yayi Design 功能与问题一览](yayi-feature-map.png)

> 功能示意图：常驻入口 → 本地工作台 → 项目对话与画板联动；下方分别展示项目管理、设计规范、组件库、快捷指令、画布编辑器，以及评论与说明分离各自解决的问题。

## 主要能力

### 1. 常驻入口与本地工作台

- DSH 左侧导航第一项显示「Yayi Design」入口。
- 点击后主区域直接打开本地工作台，不需要中间跳转页。
- 插件随 DSH 启动自动拉起本地服务，默认端口 `4780`。
- 工作台支持浅色 / 深色模式切换，并记住选择。

### 2. 项目管理

「项目」页用于管理画布项目：

- 搜索、新建、重命名、删除项目。
- 自定义项目图标（emoji）。
- 显示项目画板数量、来源路径和设计规范绑定状态。
- 为每个项目指定或取消设计规范。
- 将项目设为“当前项目”，供快捷入口使用。
- 「进入编辑器」会在 DSH 中打开/复用该项目的对话，并在右侧打开对应画板。

项目目录来自工作区 `designs/`，也会读取已有的 WorkBuddy 会话 `designs/`；同名项目优先显示工作区副本。

### 3. 设计规范库

「设计规范」页保存全局设计规范，默认规范来自 `claude-design-yayi/yayi/DESIGN-SPEC.md`。

- 内置靛紫科技规范，包含主色、语义色、中性色、字号、圆角、间距、组件规则和禁止事项。
- 规范以 `tokens.json` 存储在 `designs/.systems/<id>/`。
- 项目通过下拉框绑定规范；绑定时会把 `tokens.json` 复制到项目的 `project/ds/<namespace>/`，并在 `canvas.json.designSystems` 写入符合画布编辑器要求的记录。
- 项目不复制一份独立“规范正文”，只保留画布安装记录和 token 副本。

### 4. 组件库

「组件库」不再维护另一套手工元数据，而是直接读取画布项目里的「组件」页：

- 识别 `canvas.json.pages` 中名称或 id 含“组件 / component / kit”的页面。
- 列出该页面下的 `.dc.html` 画板作为组件。
- 与编辑器里的组件速取面板同源，看到的组件就是能拖用的组件。
- 可直接跳转回对应项目画板。

### 5. 对话快捷入口

「快捷入口」页用于配置 DSH 每条对话输入框上方的按钮，改完立即生效，不需要改代码或重新安装插件。

支持：

- 新增、编辑、删除快捷入口。
- 启停快捷入口。
- 上移、下移排序。
- 自定义名称、图标和提示词。
- 两种动作：
  - **发送提示词到当前对话**
  - **打开指定项目的画板**

配置保存在：

```text
<工作区>/designs/.workbench/shortcuts.json
```

默认提供：

- 📝 根据评论修改
- 👌 确认方案
- 🖥 打开编辑器

### 6. 内置画布编辑器

插件包自带画布编辑器运行文件，安装后无需另行安装 `claude-design-yayi` skill。

编辑器能力包括：

- 画板增删改与页面管理。
- 组件速取面板：组件以独立副本落地，文字、变体等内容可在画板内直接修改。
- 全局模板/导航等可一处修改、多个画板同步。
- 弹窗 / Toast 支持本体编辑与评审陈列。
- 设计规范 token 可供编辑器识别和取用。
- 评论数据保存在项目根目录 `comments.json`，供 AI 读取和处理。

## 安装

先克隆仓库：

```bash
git clone https://github.com/erinwangstudio-art/yayidesign.git
```

然后在 DSH 中打开 **Plugins → Add plugin**，选择：

```text
<仓库目录>/yayi-dsh-bundle
```

启用 `Yayi Design` 插件后刷新 DSH 页面。左侧导航出现「Yayi Design」入口即安装成功。

> 请不要选择仓库根目录，DSH bundle 位于 `yayi-dsh-bundle/` 子目录。

## 工作区配置

插件按以下顺序确定工作区：

1. 插件配置里的 `workspaceRoot`
2. 环境变量 `YAYI_WORKSPACE_ROOT`
3. 插件目录的上一级

默认工作区下的数据目录：

```text
<工作区>/designs/
├── .systems/                 # 全局设计规范
│   └── <id>/tokens.json
├── .workbench/               # 工作台配置
│   └── shortcuts.json
└── <项目>/
    ├── comments.json         # 给 AI 看的评论
    ├── notes.json            # 给开发者看的说明数据
    └── project/
        ├── canvas.json       # 页面、画板与设计系统记录
        ├── *.dc.html         # 画板
        └── ds/<namespace>/   # 安装到画布的规范文件
```

工作台服务默认监听：

```text
http://127.0.0.1:4780
```

可用 `YAYI_WORKBENCH_PORT` 覆盖端口。

## 仓库结构

```text
yayi-dsh-bundle/
├── client.js                 # DSH Web UI：侧栏入口、主面板、对话快捷按钮
├── index.js                  # Host 插件：启动本地工作台
├── workbench/
│   ├── index.html            # 本地工作台页面
│   └── server.mjs            # 工作台 HTTP API
├── editor/                   # 自包含画布编辑器运行文件
├── locale/                   # 插件元数据文案
├── docs/                     # 插件详情与预览图
└── package.json              # DSH bundle manifest
```

## 开发检查

本机如无独立 `node`，可使用 DSH 自带运行时做语法检查：

```bash
ELECTRON_RUN_AS_NODE=1 "$DSH_NODE_EXECUTABLE" --check yayi-dsh-bundle/client.js
ELECTRON_RUN_AS_NODE=1 "$DSH_NODE_EXECUTABLE" --check yayi-dsh-bundle/index.js
ELECTRON_RUN_AS_NODE=1 "$DSH_NODE_EXECUTABLE" --check yayi-dsh-bundle/workbench/server.mjs
```

修改 `client.js`、`package.json` 或工作台代码后，需要重新安装 / 启用 bundle，并刷新 DSH 页面加载新 Client 模块。

## 许可与第三方声明

本仓库自有代码按仓库 `LICENSE` 提供。随包分发的画布编辑器包含由 claude.ai Design artifact 类型改编的代码及第三方依赖；相关版权和许可证声明保留在：

```text
yayi-dsh-bundle/editor/THIRD-PARTY-LICENSES.txt
yayi-dsh-bundle/editor/editor/third-party-licenses.txt
```

发布或再分发时请一并遵守。
