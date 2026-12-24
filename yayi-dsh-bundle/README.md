# Yayi Design · DSH Bundle

Yayi Design 是本仓库中的 DeepSeek Harness（DSH）插件包。安装后，DSH 左侧导航第一项出现固定入口；点击后，主区域直接嵌入本地工作台。工作台负责管理 Yayi 画布项目、设计规范、组件库和对话快捷入口，并调用随包分发的本地画布编辑器。

![Yayi Design 功能与问题一览](../yayi-feature-map.png)

## 功能

### 工作台

本地工作台监听 `127.0.0.1:4780`，包含四个 Tab：

- **项目**：搜索、新建、重命名、删除项目；自定义 emoji 图标；指定设计规范；设为当前项目；进入项目编辑器。
- **设计规范**：查看和保存全局 `tokens.json`，默认规范来自 `claude-design-yayi/yayi/DESIGN-SPEC.md`。
- **组件库**：直接读取画布项目「组件」页中的 `.dc.html` 画板，与编辑器组件速取面板同源。
- **快捷入口**：配置 DSH 对话输入框上方的按钮，可新增、编辑、启停、排序；支持“发送提示词”和“打开指定项目画板”。
- **版本变更**：每个项目卡片进入项目版本列表；以正式版本为基准对比 History，自动生成改动页面和差异；点击改动点可在右侧固定画板区域定位元素，逐条填写最终实现效果并复制变动 Markdown。

配置保存在工作区：

```text
designs/.workbench/shortcuts.json
```

### 对话快捷入口

插件在 `conversation.input.dock` 注册快捷按钮。按钮配置从工作台读取，无需重新安装插件即可增删改。

- 提示词类按钮：把配置内容发送到当前对话。
- 打开编辑器类按钮：按配置的项目目录打开右侧画板。

### 项目与编辑器

点击项目「进入编辑器」会：

1. 优先复用该项目的 DSH 对话；没有则新建。
2. 项目目录作为对话工作区。
3. 右侧打开画布编辑器。

工作台服务通过同源 iframe 代理调用本地 API，避免 DSH Web 页面 CSP 拦截跨源 fetch。

### 设计规范

设计规范存储为：

```text
<工作区>/designs/.systems/<id>/tokens.json
```

项目指定规范时：

- 复制 `tokens.json` 到 `project/ds/<namespace>/tokens.json`
- 在 `project/canvas.json.designSystems` 写入符合画布编辑器格式的记录

项目不保存独立规范副本，只保存安装记录和 token 副本。

### 内置编辑器

编辑器运行文件随本 bundle 一起安装，无需另行安装 `claude-design-yayi` skill。

包含：

- 画板增删改与页面管理
- 组件速取面板
- 线性 SVG 图标
- 设计规范 token 读取
- 评论数据（`comments.json`）供 AI 读取和处理

## 安装

在 DSH 中打开 **Plugins → Add plugin**，选择本目录：

```text
<仓库目录>/yayi-dsh-bundle
```

启用 `Yayi Design` 插件后刷新 DSH 页面。左侧导航第一项出现「Yayi Design」入口即安装成功。

不要选择仓库根目录；DSH bundle 位于 `yayi-dsh-bundle/`。

## 工作区配置

插件按以下顺序确定工作区：

1. 插件配置 `workspaceRoot`
2. 环境变量 `YAYI_WORKSPACE_ROOT`
3. 插件目录的上一级

工作台默认地址：

```text
http://127.0.0.1:4780
```

可用 `YAYI_WORKBENCH_PORT` 覆盖端口。

## 目录结构

```text
.
├── client.js                 # DSH Web UI：侧栏、主面板、对话快捷按钮
├── index.js                  # Host 插件：启动本地工作台
├── workbench/
│   ├── index.html
│   └── server.mjs
├── editor/                   # 自包含画布编辑器
├── locale/
├── docs/
└── package.json
```

## 许可

本 bundle 自有代码按仓库 `LICENSE` 提供。随包分发的编辑器及其第三方依赖的许可声明见：

```text
editor/THIRD-PARTY-LICENSES.txt
editor/editor/third-party-licenses.txt
```
