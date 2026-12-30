# BiliCat 插件开发与适配指南

想加一个设置开关，从下面三个文件开始。只改界面时用 `renderer` 就够了。需要提前插入样式再加 `preload`，需要文件或系统能力才加 `main`。

## 1. 五分钟做一个「彩色标题」

在 Windows 文件资源管理器地址栏输入 `%APPDATA%\BiliLoader\plugins`，创建下面的目录。若设置了环境变量 `BILILOADER_PROFILE`，改用它指向的目录下的 `plugins`。Linux 和 macOS 默认在 `~/.config/BiliLoader/plugins`。

```text
cat-headings/
├── manifest.json
├── defaults.json
└── renderer.js
```

**manifest.json** 声明入口。三个文件合计 30 行，按文件名分别保存为 UTF-8。

```json
{
  "manifest_version": 1,
  "id": "cat-headings",
  "name": "彩色标题",
  "version": "1.0.0",
  "defaults": "./defaults.json",
  "injects": { "renderer": "./renderer.js" }
}
```

**defaults.json** 给开关一个布尔初值。

```json
{ "colorful": true }
```

**renderer.js** 在哔哩猫设置页创建卡片，让所有设置卡片的标题跟随强调色。

```js
export function onSettingsPageLoaded(view, ctx) {
  const { Checkbox } = window.BiliComponents;
  view.createSettingsItem({
    id: ctx.pluginId,
    name: "彩色标题",
    children: [
      view.bind(ctx.config, "colorful", Checkbox, { label: "标题使用强调色" }),
    ],
  });
  ctx.whileActive(active => {
    const style = document.createElement("style");
    document.head.append(style);
    active.onDispose(() => style.remove());
    const draw = () => {
      style.textContent = active.config.get("colorful")
        ? ".app_settings .bc-root .bc-card .bc-heading { color: var(--bc-accent); }" : "";
    };
    active.config.onChange(draw);
    draw();
  });
}
```

完全退出客户端（包括托盘）再启动，打开「设置 → BiliCat」，搜索「彩色标题」。关掉开关，标题应恢复原色。离开设置再回来，开关应保持关闭，卡片只有一张。

- **配置即时生效**靠 `onChange`。插件中心的开关可让已加载的功能暂停和恢复。没有通用的源码热重载，修改入口、清单或安装更新后请完整重启。
- **找不到卡片**先看「插件中心」中的状态与错误，再检查文件是否多套一层目录、JSON 是否含注释、文件名是否多了 `.txt`。用户目录的同 ID 插件会覆盖内置插件。
- **查报错**可在「关于与诊断」导出脱敏日志。需要看页面控制台时，在「BiliCat 框架设置 → 高级与开发者选项」启用 MCP 调试服务器，重启后按 F12。仅在本机开发时开启，用完关闭并重启。

## 2. 清单字段速查

以 [manifest.schema.json](../packages/core/src/plugin_loader/manifest.schema.json) 和[加载时的文件检查](../packages/core/src/plugin_loader/manifest.js)为准。只有 `id`、`name` 必填，实际运行还要声明入口。顶层和 `injects` 均拒绝未知字段。

| 顶层字段 | 类型与用途 |
| --- | --- |
| `id` | 唯一字符串，最多 128 字符，字母或数字开头，可用 ASCII 字母、数字、点、下划线和短横线。避开连续点、末尾点、系统保留名和对象原型保留名。发布后保持不变 |
| `name`、`description` | 非空白显示名、功能简介，均为字符串 |
| `manifest_version`、`$schema` | 格式版本只能是数字 `1`。后者为编辑器使用的 Schema 地址或相对路径，不改变客户端校验 |
| `version` | 版本字符串，如 `1.2.0` 或 `1.2.0-beta.1`，用于更新检查 |
| `author` | 非空白署名或含 `name` 的对象，可加 `link` 或 `url` |
| `homepage`、`repository` | 主页字符串、仓库字符串或含 `url` 或 `repo` 的对象。GitHub 仓库可用于检查更新 |
| `type`、`icon` | 类型标记字符串，如 `extension`。图标用内置 ID 或插件内相对文件路径 |
| `dependencies` | 必须先启用的插件 ID 数组，如 `["other-plugin"]`，不写版本范围，避免循环依赖 |
| `defaults`、`assets` | 默认配置 JSON 对象的文件路径、静态资源目录路径 |
| `frames` | 只影响 `pageScripts`。默认 `"all"`，只需客户端主帧时显式写 `"main"` |
| `injects` | 入口对象，见下表。文件和目录都相对插件根目录，必须存在且不能越界 |

| `injects` 子字段 | 值 | 执行位置 |
| --- | --- | --- |
| `main` | `"./main.js"` | Electron 主进程，CommonJS |
| `preload` | `"./preload.js"` | 每个插件独立的隔离环境，脚本直接使用 `ctx` |
| `renderer` | `"./renderer.js"` | 客户端页面的 ES 模块，使用命名导出 |
| `documentStart` | `["./early.js"]` | 客户端 index 页早期，在插件 preload 之前 |
| `pageScripts` | `["./page.js"]` | 客户端主帧及允许的哔哩哔哩网页帧，在客户端等待本插件 preload |

**迁移旧插件时**，把顶层 `main`、`preload`、`renderer` 移入 `injects`。当前不支持 `minCoreVersion`，写入会导致校验失败。请在插件说明中标注实测版本，并在调用可选 API 前检查其是否存在。保留原 ID 和配置键，先用独立配置目录验证升级。

## 3. 三层环境如何协作

三个入口都能读 `ctx.pluginId`、`ctx.manifest`，用 `ctx.onDispose(fn)` 登记清理。用 `console.error("[cat-headings]", error)` 记录必要的失败信息，框架会报告钩子异常。没有通用的 `ctx.logger`。不要输出账号信息、请求头或完整配置。

### 共享配置

`ctx.config.get("colorful")` 同步读取当前值。用 `await ctx.config.set("colorful", false)` 写一项，或 `await ctx.config.patch({ colorful: true, size: 16 })` 一次写多项。只存 JSON 数据，自行保存时捕获错误并恢复界面。默认值补齐缺失字段，用户值保存在配置目录的 `data/<id>/config.json`。

`const off = ctx.config.onChange((key, value) => { /* 更新界面 */ })` 按字段通知，调用 `off()` 可提前取消。订阅后主动绘制一次初始状态。preload 的读取涉及同步进程通信，避免在滚动或逐帧回调中反复读取。

### 主进程与 IPC

[主进程](../packages/core/src/plugin_loader/main.js)可用 Node.js 和 `ctx.dataPath`。IPC 是进程间通信，适合把能力收窄到一个明确的方法。比如给示例的 `injects` 加上 `"main": "./main.js"`，再创建该文件。

```js
exports.onActivate = ctx => {
  ctx.ipc.handle("getVersion", () => ctx.manifest.version);
};
```

在 renderer 钩子或 preload 内用 `const version = await ctx.ipc.invoke("getVersion")` 取值。通道按插件隔离，处理函数直接收到调用参数。只接受可信客户端主帧调用，仍要校验参数，避免开放任意文件读写或命令执行。

- `onActivate(ctx)` 中同步注册启动钩子。客户端不会等异步初始化完成。
- `onBiliAppReady(app, ctx)` 接入客户端服务，`onBrowserWindowCreated(window, ctx)` 按窗口注册监听，窗口关闭时释放引用。
- `onDeactivate(ctx)` 处理停用，框架会移除已注册的 IPC 处理器。需要首屏样式可参考[外观工坊的 setStartupCSS](../plugins/bilicat-icon-studio/src/main.js)。

### 预加载、页面脚本与直播 iframe

[preload](../packages/core/src/plugin_loader/preload.js) 直接执行脚本体，可用 `await import("./module.js")`。例如让已有的提示元素在插件暂停时恢复原样。

```js
let remove;
ctx.onActiveChange(active => {
  remove?.();
  remove = active ? ctx.insertCSS(".cat-headings-note { font-weight: 600; }") : null;
});
ctx.onDispose(() => remove?.());
```

`onActiveChange` 注册时立即给出当前状态。`insertCSS` 返回撤销函数，停止时框架也会清理。普通 renderer 样式可照第一节创建和移除 `style`。

- [页面脚本](../packages/core/src/hooks/preload.js)只提供配置读取和订阅（`config.get/onChange`）以及 `onActiveChange`、`onDispose`，没有配置写入和插件 IPC。同组脚本共用作用域，可用立即执行函数包住各文件。
- `frames: "main"` 限制帧类型，仍可能有多个窗口。只做设置时用设置钩子。直播 iframe 中按当前帧的域名、路径和目标元素判断是否运行，每帧独立防重、清理。不要依赖跨域读取父页面 DOM。
- 页面脚本会接触网页环境，配置里只放适合公开给该页面的数据。涉及管理操作时交给可信客户端页面。

### 渲染进程与页面切换

[renderer](../packages/core/src/plugin_loader/renderer.js) 等待自身 preload 和声明的依赖。资源目录中的 `icon.svg` 可用 `ctx.assets.url("icon.svg")` 获取地址，或用 `await ctx.assets.text("icon.svg")` 读取文本。

| 钩子 | 适合做什么 |
| --- | --- |
| `onReady(ctx)` | 当前窗口内跨页面的功能。用 `ctx.whileActive(active => …)` 包住监听和样式，每次恢复都用新的 active 上下文 |
| `onPageLoaded(url, ctx)` | 先匹配路由，再挂载页面工具。监听事件时传 `{ signal: ctx.signal }`，异步返回后检查 `ctx.signal.aborted` |
| `onPageUnloaded(url, ctx)` | 处理旧页面离开，此时信号可能已取消。资源在创建时就登记清理 |
| `onSettingsPageLoaded(view, ctx)` | 注册设置分组。离开后框架移除分组和绑定，下一次进入重新创建 |

## 4. 让设置卡片跟随主题

[设置视图](../packages/core/src/renderer/views/PluginConfigView.js)会把 `view.createSettingsItem({ id, name, description, order, children })` 加入目录。用稳定的分组 ID，`description` 补充搜索词，`order` 默认 0，小值在前。`view.openSection()` 可在用户点击入口后定位本插件。

把第一节的 `children` 换成下面的内容，就能练习折叠区和按钮。

```js
children: [{
  disclosure: "标题外观",
  children: [
    view.bind(ctx.config, "colorful", Checkbox, { label: "标题使用强调色" }),
    new window.BiliComponents.Button({
      text: "恢复默认",
      onClick: () => ctx.config.set("colorful", true).catch(error =>
        window.BiliComponents.Toast.show({ content: error.message })),
    }),
  ],
}],
```

- **开关行**用 `view.bind(config, key, Control, props)` 绑定初值、写回和跨窗口同步。布尔值配 `Checkbox` 或 `Switch`，框架生成 `.bc-row` 与 `.bc-switch`。确需重启才加 `restart: true`。
- **组合控件**可用 `window.BiliComponents` 中的 `SettingRow(label, description, vnode)`、`SettingCard(title, children)`。普通分组已有卡片，无需再套一层。折叠区自动使用 `.bc-disclosure`，自绘原生按钮和输入框可用 `.bc-btn`、`.bc-input`。
- **主题**优先复用[框架样式](../packages/core/src/renderer/assets/styles.css)中的 `.bc-root` 和 `.bc-card`。壁纸模式会调整卡片背景，子元素保留透明，避免固定白底、黑字或重复叠加模糊。作用域外给变量加回退值，如 `color: var(--bc-text, CanvasText)`。

| 用途 | CSS 变量 |
| --- | --- |
| 正文、次要文字、辅助提示 | `--bc-text`、`--bc-secondary`、`--bc-muted` |
| 强调色、浅色高亮、链接、危险操作 | `--bc-accent`、`--bc-tint`、`--bc-link`、`--bc-danger` |
| 卡片、页面、浮层、浅底、分隔线 | `--bc-surface`、`--bc-page`、`--bc-float`、`--bc-soft`、`--bc-line` |
| 圆角、行间距 | `var(--bc-card-radius, 12px)`、`var(--bc-row-pad, 12px)` |

## 5. 发布前自测

- [ ] 连续进出页面、停用再启用、关闭副窗口。检查按钮只有一个、快捷键只响应一次、样式能撤销。用 `active.onDispose` 断开观察器、清定时器、移除节点和事件，避免只依赖卸载钩子。
- [ ] 试浅色、深色、无壁纸和自定义毛玻璃。用键盘操作开关。不要自动抢焦点，输入框、可编辑区域和中文输入法组合期间放行按键。
- [ ] 给 DOM 观察限定范围并合并高频更新。避免同步磁盘操作、忙等和含嵌套重复的危险正则。限制输入长度，捕获无效表达式。
- [ ] 官方更新可能替换 DOM 或服务。检查目标存在再调用，缺失时只跳过相关功能。勿改写官方文件或覆盖原有更新流程。用隔离客户端副本、临时 `BILILOADER_PROFILE` 和独立 `--user-data-dir` 测试更新前后冷启动与旧配置。

## 6. 从内置插件找实例

| 想实现的功能 | 参考入口 |
| --- | --- |
| 账号弹窗、加载 SVG | [账号切换](../plugins/account-switcher/src/renderer.js) |
| 按视频管理规则与开关 | [弹幕屏蔽增强](../plugins/bilicat-danmaku-filter/src/renderer.js) |
| 按启用状态挂载、回收特效 | [趣味工坊](../plugins/bilicat-fun/src/renderer.js) |
| 主题与布局设置 | [图标与外观工坊](../plugins/bilicat-icon-studio/src/renderer.js) |
| 网页帧按键处理、输入法放行 | [快捷键管理](../plugins/bilicat-shortcuts/src/inject.js) |
| 按配置插入和撤销样式 | [附属插件](../plugins/bililoader-extension/src/preload.js) |
| 仅在客户端主帧注入 | [下载增强清单](../plugins/download-enhance/manifest.json) |
| 图片工具栏与交互 | [图片浏览增强](../plugins/image-viewer-enhance/src/renderer.js) |
