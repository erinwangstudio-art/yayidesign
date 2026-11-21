# Yayi Design · DSH 插件包

一个自包含的 [DeepSeek Harness](https://github.com/DeepSeek-AI/DeepSeek-Harness) 插件：在 DSH 左侧导航加入固定入口，提供 Yayi Design 画布工作台——浏览/新建 `designs/` 下的画布项目、打开本地画布编辑器、管理靛紫设计规范库。

编辑器运行文件随本插件一起安装，**无需另外安装 `claude-design-yayi` skill**。

## 功能

- 左侧导航「Yayi Design」入口，打开工作台面板
- 工作台「项目」页：列出 `工作区/designs/` 下的画布项目，显示画板数量，新建/删除项目，一键打开画布编辑器
- 工作台「设计规范」页：查看/新建设计规范，同步到项目
- 画布编辑器：画板增删改、组件速取面板、全局模板（如导航）一处修改全站同步、弹窗/Toast 本体画板与业务交互同步

## 安装

### 方式一：从 GitHub 仓库安装（推荐）

1. 克隆本仓库到你电脑任意目录（例如 `~/yayidesign`）：

   ```bash
   git clone https://github.com/erinwangstudio-art/yayidesign.git ~/yayidesign
   ```

2. 在 DSH 里打开 **插件（Plugins）→ 添加插件（Add plugin）**，选择目录：

   ```
   ~/yayidesign/yayi-dsh-bundle
   ```

3. 启用 `Yayi Design` 插件。刷新 DSH 页面后，左侧导航出现「Yayi Design」固定入口。

### 方式二：直接指定本地目录

如果你已经把仓库放在本地，直接在 **插件 → 添加插件** 选择 `<仓库目录>/yayi-dsh-bundle` 即可。

## 工作区配置

插件默认把「插件目录的上一级」当作工作区，项目放在该工作区的 `designs/` 下。例如插件在 `~/yayidesign/yayi-dsh-bundle`，工作区就是 `~/yayidesign`，项目目录 `~/yayidesign/designs/<项目>/`。

两种覆盖方式：

- **插件配置**：安装后在插件详情/设置里设置 `workspaceRoot` 为你想要的工作区绝对路径。
- **环境变量**：启动 DSH 前设置 `YAYI_WORKSPACE_ROOT=/你的/工作区`。

工作台服务固定监听 `127.0.0.1:4780`（可用 `YAYI_WORKBENCH_PORT` 覆盖）。

## 画布项目结构

```
<工作区>/designs/<项目>/
├── canvas.json          # 画板索引（页面、位置、尺寸、设计系统引用）
└── project/
    ├── *.dc.html        # 每个画板一个文件
    └── images/          # 项目内图片资源
```

## 许可与第三方声明

本插件的本地工具代码按 MIT 许可提供；随包分发的画布编辑器包含从 claude.ai Artifact 类型改编的代码与第三方依赖。发布者已确认具有公开再分发当前编辑器及其派生资源的授权。第三方依赖的原始许可证与版权声明完整保留在 `editor/THIRD-PARTY-LICENSES.txt`，请一并遵守。

详见仓库根目录 `LICENSE` 与 `NOTICE.md`（如存在）。

## 常见问题

- **打开编辑器失败**：确认工作区目录可写，`designs/<项目>/project/canvas.json` 存在；查看工作台服务日志或插件控制台。
- **端口被占用**：设置 `YAYI_WORKBENCH_PORT` 后重启 DSH。
- **左侧没有入口**：确认插件已启用并刷新页面；新插件可能需要重启 DSH 才加载新的 Client 模块。
