# BiliCat 开发交接

## 从哪里开始

- `scripts/install.js` 选择平台，`scripts/inject.js` 负责引导。调试已有安装无需重新运行安装脚本。
- `packages/core/src/entry.js` 处理暂存更新，`init/` 管理配置、IPC 和诊断，`hooks/` 接入窗口与客户端生命周期，`plugin_loader/` 校验清单、解析依赖并管理插件。
- `packages/core/src/renderer/` 下的 `components/` 包装 Vue 控件，`views/PluginConfigView.js` 管理目录、筛选和分组，`views/PluginsView.js` 管理插件中心，`assets/styles.css` 定义共享样式。
- `plugins/bilicat-icon-studio/src/` 负责顶栏、侧栏、字体、壁纸和配色。视频侧栏和直播净化在 `plugins/bililoader-extension/src/modules/`，弹幕过滤、快捷键和陪伴功能各有独立插件。
- `packages/mcp/` 连接本机调试端口。只在可信环境启用，日志不记录令牌、网址、用户标识、搜索历史或房间内容。

## 插件如何改 UI

用户插件放在配置目录的 `plugins/<id>/`，同 ID 会覆盖内置插件。新插件请用独立 ID。下面的清单和同目录的 `renderer.js` 共 15 行，启用后进入设置可看到蓝绿色主题和示例分组。

**manifest.json**

```json
{
  "manifest_version": 1,
  "id": "ocean-skin", "name": "海盐换肤", "version": "1.0.0",
  "injects": { "renderer": "./renderer.js" }
}
```

**renderer.js**

```js
export function onSettingsPageLoaded(view, ctx) {
  const style = document.createElement("style");
  style.textContent = ".app_settings .bc-root { --bc-accent:#16877e; --bc-tint:#16877e20; --bc-ink:#125954 }";
  document.head.append(style);
  ctx.onDispose(() => style.remove());
  view.createSettingsItem({
    id: "ocean-skin", name: "海盐换肤",
    children: [Vue.h("p", { class: "bc-muted" }, "青绿色主题已启用")]
  });
}
```

### 推荐的样式接口

以下是本分支优先保持稳定的变量。设置内容使用 `.app_settings .bc-root`，独立弹窗可在自己的 `.bc-scope` 上覆盖。原生客户端类名和 Vue 内部结构可能随版本变化。

| 用途 | 变量 |
| --- | --- |
| 强调色、选中底、浅色主题深色文字 | `--bc-accent`、`--bc-tint`、`--bc-ink` |
| 正文、说明、弱化文字、链接、危险操作 | `--bc-text`、`--bc-secondary`、`--bc-muted`、`--bc-link`、`--bc-danger` |
| 卡片、页面、弱背景、浮层、控件底、分隔线 | `--bc-surface`、`--bc-page`、`--bc-quiet`、`--bc-float`、`--bc-soft`、`--bc-line` |
| 开关圆点、壁纸玻璃底、卡片半径、行间距 | `--bc-knob`、`--bc-glass`、`--bc-card-radius`、`--bc-row-pad` |

- 从 `window.BiliComponents` 取 `SettingCard`、`SettingRow`、`Switch`、`Menu`、`Badge`、`Checkbox`、`Select`、`Button`、`TextInput`、`ContentDialog`、`Toast`。函数组件用 Vue 渲染，类控件可用 `view.bind(ctx.config, "enabled", Checkbox, { label: "启用" })` 加入 children。清单的 defaults 指向含初始值的 JSON 文件。
- `view.createSettingsItem` 支持 id、name、description、order、children。同优先级按 order 和注册顺序排列。折叠项传 `{ disclosure: "更多", children: [...] }`。用 `view.openSection()` 跳到本插件分组。自定义保存逻辑应等待 `ctx.config.set` 或 `patch` 完成并处理失败。
- 主进程在 `onActivate` 同步注册钩子，按需使用 `onBiliAppReady`、`onBrowserWindowCreated` 和 `onDeactivate`。隔离 preload 通过 ctx 调用 IPC。documentStart 和 pageScripts 只提供配置读取和变更通知。
- 渲染进程的 `onReady(ctx)` 管整个插件生命周期，`onPageLoaded(url, ctx)`、`onPageUnloaded(url, ctx)` 和设置钩子管单页。使用 `ctx.onDispose` 释放样式、订阅、定时器和观察器，异步回调先检查 `ctx.signal.aborted`。导航走 Vue Router。避免给每张卡片添加实时模糊。

## 本轮修复

- 搜索失焦原本要等客户端 200 ms 定时器。现在在 focusout 先隐藏弹层，重新聚焦恢复，保留弹层内点击机会。原有搜索和历史处理仍由客户端负责。
- 去掉趴猫的首页路由限制，复用单个装饰节点。非设置页按可见标签、窗口按钮和剩余宽度排版，避免激活时原生输入框移位。
- 保留固定壁纸的模糊和卡片半透明底色，移除滚动卡片、动态卡片和折叠区的逐层实时模糊。浅色文字按主题色生成深色版本，改善折叠标题、按钮、成长路径、插件简介和快捷键弹窗。用 Chromium 108 支持的颜色替换 color-mix。
- 将目录从设置控件树中拆出。滚动按帧合并，用二分查找定位当前分组，离页撤销帧任务。折叠内容直接读取 scrollHeight。限制顶栏属性观察范围，跳过搜索联想变化，合并侧栏、推荐菜单和直播播控的重复刷新。字体和快捷键入口已挂载时跳过无关扫描。
- 直播输入框按 Esc 清空并失焦，保留输入法合成保护。全屏聊天栏展开时同样隐藏重复的原生输入框，关闭功能时恢复。

## MCP 实测记录

客户端 1.16.5，Electron 22.3.27，Chromium 108。主窗口 1080 × 869。使用仓库 MCP、CDP 和主进程调试接口，以下像素来自 DOM 布局，未做物理鼠标测试。

| 范围 | 结果和限制 |
| --- | --- |
| 首页、动态、精选、我的 | 四页聚焦后弹窗与输入框左边缘偏差 0 px，趴猫宽 50 px，失焦后首帧均隐藏。精选一次首帧等待 91 ms。全局壁纸均挂载。 |
| 推荐布局 | 默认、3 至 6 列、双列横排、单列均改变了实际卡宽，切回默认后移除覆盖。默认按钮与侧栏图标中心同为 x=33 px。 |
| 设置 | 14 个分组有序，5 处折叠逐个展开和收起，弹幕组 4 个 Switch、成长 5 阶。最右卡片距窗口右缘 85 px。 |
| 字体、诊断 | 文件选择器用 CDP 注入测试 TTF，FontFace 已加载，点击恢复后移除，再恢复原字体。导出用临时路径代替系统保存对话框，实际文件未匹配常见路径、网址和凭据标记。 |
| 日间样式 | 临时切换渲染主题类检查计算样式。设置正文、折叠、弹幕卡为深色，成长锁定文字为 #565b65，插件说明为 #484d56，快捷键弹窗能打开关闭。恢复深色。 |
| 设置和插件中心滚动 | 可见设置实时模糊层从 17 降至 0。每轮 60 次帧回调，设置滚动 3835 px。旧进程约 36 次/秒，重启新版后 3 轮为 192、191、192 次/秒。插件中心约 195 次/秒。旧进程还缺少此前的界面更新，结果包含版本差异。回调频率不能证明显示器持续 60 fps。 |
| 视频窗口 | 普通、系统全屏均唤起 27 × 52 px 箭头并反复开合 380 px 侧栏。弹幕面板可展开并滚到最后一个开关。该版本未发现独立网页全屏按钮，web 模式仅通过模拟回归。 |
| 在线直播 | 4 类净化目标隐藏，礼物栏高 0，普通模式视频铺满剩余 560 px。侧栏关闭时标题与播放器宽度均为 1120 px，标题栏中部计算值为 drag。系统全屏 1920 × 1080，聊天展开后占 300 px，画面宽 1620 px。新版复测开关两态原生蓝框均隐藏。胶囊可聚焦，Esc 将 4 字清至 0、失焦，父级收到 0 次按键。未触发任何线上提交。 |
| 清理与启停 | 设置、BiliCat、插件中心来回切 5 轮，回收后每轮相同，15 个 MutationObserver、3 个 ResizeObserver、4126 个全页事件监听器、1 个本轮跟踪的插件间隔计时器。外观插件配置关开 3 轮，待重启标记随之切换。另做全插件关闭和恢复的冷启动对照。 |

### 未归零的项目

1. 设置与首页跨路由往返 5 轮，观察器稳定，回到首页跟踪到的新增插件间隔计时器为 0。但每轮仍多约 384 个事件监听器。堆中有 80 张脱离文档的推荐卡片，部分引用来自客户端 LazyLoad、内联播放器与图标缓存。全插件关闭冷启动后，MutationObserver 为 0，仍每轮增长 336 个监听器。尚未定位所有保留链，不宜直接删除客户端缓存或清空原生监听器。
2. 观察期间主窗和视频窗未捕获 console.error、未处理异常或拒绝。首次直播页捕获 3 条 console.error、1 次未处理的 Promise 拒绝，后者无可用栈。第二次直播页仍有 1 条客户端脚本的 bili-mirror not initialized。未屏蔽控制台输出。

### 验证与人工复核

- `node --test tests/*.test.cjs` 和 `node scripts/pack-release.mjs --check-only` 均通过 146/146，版本与 133 个脚本语法检查通过。`git diff --check` 通过。
- 人工确认冷启动开屏、浅色壁纸下的实际观感、物理鼠标拖动直播标题栏的手感。在提供独立网页全屏入口的客户端补测视频 web 模式。
