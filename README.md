<p align="center">
  <img src="docs/assets/bilicat.svg" width="570" alt="BiliCat 哔哩猫">
</p>
<p align="center"><strong>给哔哩哔哩 Windows 客户端换上猫耳，留更多空间给视频。</strong></p>
<p align="center">
  <a href="https://github.com/yuctrlv/BiliCat/releases"><img src="docs/assets/release.svg" alt="下载 Releases"></a>
  <a href="LICENSE"><img src="docs/assets/license.svg" alt="许可证 GPLv3"></a>
  <a href="#windows-三步安装"><img src="docs/assets/windows.svg" alt="Windows PC 安装指南"></a>
  <a href="https://github.com/yuctrlv/BiliCat/actions/workflows/tests.yml"><img src="docs/assets/tests.svg" alt="查看 Tests 运行记录"></a>
</p>

## 图标套件与主题预览

![BiliCat 的 12 枚侧栏图标，以及围着粉色围巾的小猫仰望月亮的「星夜守望」开屏图](docs/assets/studio.svg)

打开 **设置 → BiliCat → 图标与外观工坊**，试试猫耳首页、猫咪信封和月亮图标。想留住开屏里的那片星空？在背景预设中选「星空猫夜」，再用「明暗遮罩」调到文字清晰可读。

## Windows 三步安装

先装好哔哩哔哩 PC 客户端。安装 BiliCat 无需另装 Node.js。

1. **下载压缩包**　打开 [BiliCat 发布页](https://github.com/yuctrlv/BiliCat/releases)，展开目标版本的 **Assets**，下载 `BiliLoader-v版本号.zip`。为兼容自动更新，文件名沿用 BiliLoader。跳过 GitHub 自动生成的 `Source code`。
2. **完整解压**　解压到准备长期保留的文件夹，双击里面的 **`BiliCat安装器.exe`**。保留同目录下的脚本和插件，客户端启动时还会用到它们。
3. **一键安装**　核对哔哩哔哩的安装目录，未识别时点「浏览…」手动选择。点 **「一键安装 / 更新」**，启动客户端，在设置里找到 **BiliCat** 即可。

> **无损卸载**　重新打开同一个安装器，核对目录，点 **「一键卸载还原」**。安装器会用匹配的原版备份还原客户端，保留个人配置和本地素材。若提示备份不匹配，请保留现有文件，使用官方安装包恢复客户端。请先还原，再移走解压目录。

## 按你的习惯看视频

| 功能 | 可以做什么 |
| --- | --- |
| **BiliCat UI 与外观工坊** | 自选侧栏图标、品牌标志、开屏、字体和背景，调整圆角与界面密度，也可以导入或分享主题。 |
| **广告过滤与直播间精简** | 过滤推荐流推广和播放器右侧广告，单独隐藏直播送礼栏、活动挂件、榜单和小橙车弹窗。 |
| **弹幕增强过滤** | 为单个视频或全局添加关键词、正则表达式，过滤短时间内重复刷屏的弹幕。 |
| **快捷键管理中心** | 逐项修改或禁用播放、弹幕和互动快捷键，给常用操作留出顺手的按键。 |
| **经验面板与猫猫陪伴** | 在趣味工坊查看账号经验、陪伴时长和猫友称号，设置休息提醒。经验面板只查询进度，不代做任务。 |

还可以切换账号、放大查看评论图片、选择视频与直播 CDN 线路，或在插件管理中按需停用功能。

<details>
<summary>陪伴计时、评论认亲与隐私</summary>

陪伴时长只统计前台的主窗口或播放窗口，清零会重置称号。评论认亲和自动上报分别控制，默认均关闭。可以只填好友 UID，也可以按 [Cloudflare 部署指南](server/cloudflare-worker/README.md) 自建公开名单。开启上报后，服务会收到当前账号的公开 UID 和称号。关闭上报不会删除已发布的记录。

</details>

<details>
<summary>数据目录、更新与其他平台</summary>

Windows 默认数据目录为 `%APPDATA%\BiliLoader`，Linux 和 macOS 为 `~/.config/BiliLoader`。可用环境变量 `BILILOADER_PROFILE` 自定义路径。备份时请保留 `config.json`、插件数据 `data/` 和用户插件 `plugins/`。同 ID 的用户插件优先于内置插件。

Windows 也可双击 `setup.cmd` 安装或 `uninstall.cmd` 还原。客户端内置更新后会自动恢复注入，使用独立安装包覆盖安装后请重新运行安装器。

其他平台请先完全退出客户端，再在解压目录执行命令。

| 平台 | 安装命令 | 启动入口 |
| --- | --- | --- |
| Linux（msojocs/bilibili-linux 解压版） | `sh setup.sh "/路径/到/bilibili"`，选择含 `app` 和 `electron` 的目录 | 应用菜单中的「哔哩哔哩 (BiliLoader)」 |
| macOS（实验性） | `sh setup.sh "/Applications/哔哩哔哩.app"` | 本地签名副本 `~/Applications/哔哩哔哩 (BiliLoader).app` |

移动 Linux 客户端或更新 macOS 原版后，请重新执行安装命令。

</details>

## 开发与测试

从源码开发时，建议使用 **Node.js 24**。在仓库根目录依次运行以下命令。

```bash
npm ci --ignore-scripts
node --test tests/*.test.cjs
node scripts/pack-release.mjs --check-only
```

最后一条命令会核对版本和安装器，检查脚本语法并重新运行测试，不生成压缩包。需要本地打包时去掉 `--check-only`，产物位于 `dist/`。

<details>
<summary>插件开发示例与接口</summary>

插件目录结构：

```text
example-plugin/
    ├─src/
    │   ├─main.js           // 运行在 Electron 主进程下的插件入口
    │   ├─preload.js        // Electron 主进程与渲染进程交互的桥梁
    │   └─renderer.js       // 运行在 Electron 渲染进程下的页面脚本
    ├─defaults.json         // 可选，跨进程共用的默认配置
    └─manifest.json         // 存放插件信息
```

在 `manifest.json` 中按需声明入口，路径相对于插件目录。安装和启动时都会使用 BiliLoader 随附的 Schema 校验清单。可选的 `$schema` 让编辑器提供字段补全和校验。

```json
{
  "$schema": "https://raw.githubusercontent.com/yuctrlv/BiliCat/main/packages/core/src/plugin_loader/manifest.schema.json",
  "manifest_version": 1,
  "id": "example-plugin",
  "name": "示例插件",
  "version": "1.0.0",
  "defaults": "./defaults.json",
  "injects": { "renderer": "./src/renderer.js" }
}
```

- `version` 用于检查更新，采用 `1.2.3` 或 `1.2.3-beta.1` 这样的版本号。GitHub 标签可带 `v` 前缀，包内版本应与发布版本一致，包括 `+` 后的构建标识。
- `dependencies` 是必需插件的 ID 数组。依赖缺失、已禁用或循环依赖时，插件管理会显示原因。
- `injects` 支持 `main`、`preload`、`renderer` 三个入口，以及脚本数组 `documentStart` 和 `pageScripts`。前者在客户端主界面尽早运行，后者默认还会注入哔哩哔哩网页帧。只需要客户端主帧时，在清单顶层设置 `"frames": "main"`。
- 主进程入口具有 Node.js 权限，请只安装可信插件。运行中的插件更新和卸载在下次启动生效。通过 GitHub 指定标签或分支安装时固定该引用。

插件通过 `ctx` 访问自己的配置和 IPC。Main、Preload 和 Renderer 使用 `ctx.config.get(key)` 读取配置。用 `await ctx.config.set(key, value)` 保存单个字段，或用 `await ctx.config.patch(changes)` 一次保存多个字段。保存失败时 Promise 会拒绝。默认值由清单的 `defaults` 文件提供。Preload 和 Renderer 用 `ctx.ipc.invoke(name, ...args)` 调用本插件在 Main 注册的方法。

| 环境 | 可用接口 |
| --- | --- |
| Main | 在 `onActivate(ctx)` 中一次性注册 `ctx.ipc.handle(name, handler)` 和 `ctx.webRequest.addRule({ patterns, enabled, handler })`。客户端服务就绪时触发 `onBiliAppReady(app, ctx)`，创建窗口时触发 `onBrowserWindowCreated(window, ctx)`，退出时调用 `onDeactivate(ctx)`。主进程钩子同步调用，异步工作不会阻塞窗口创建。 |
| Preload | 每个插件在独立的 JavaScript 上下文中运行，通过 `ctx` 访问框架能力。`ctx.insertCSS(css)` 返回移除样式的函数，插件停止时自动清理。用 `ctx.signal` 和 `ctx.onDispose(fn)` 管理其他资源。 |
| Renderer | 在 `onReady(ctx)`、`onPageLoaded(url, ctx)`、`onPageUnloaded(url, ctx)` 和 `onSettingsPageLoaded(view, ctx)` 中使用 `ctx.config`、`ctx.ipc` 和 `ctx.assets`。设置页提供 `view.bind` 和 `view.createSettingsItem`。 |
| documentStart / pageScripts | 通过 `ctx.config.get(key)` 和 `ctx.config.onChange(listener)` 只读访问本插件配置。 |

各环境统一使用 `ctx.config.onChange((key, value) => …)` 监听配置。每个实际变化的字段触发一次回调，返回值是取消订阅的函数。页面脚本与客户端网页共享执行环境，适合处理可公开的配置。

渲染端的 `ctx.signal` 和 `ctx.onDispose(fn)` 跟随当前钩子的作用域。位置变化时释放页面资源，窗口离开时释放 `onReady` 注册的资源。设置控件可以直接绑定配置，保存失败时恢复原值。

```js
export function onSettingsPageLoaded(view, { config }) {
  view.createSettingsItem({
    id: "example-plugin",
    name: "示例插件",
    children: [
      view.bind(config, "enabled", BiliComponents.Checkbox, { label: "启用功能" }),
    ],
  });
}
```

</details>

## 许可与致谢

BiliCat 哔哩猫采用 [GNU GPL v3.0](LICENSE)（GPL-3.0-only）。感谢上游 [JoinChang/BiliLoader](https://github.com/JoinChang/BiliLoader) 以 MIT 协议开放源码。原始版权声明和许可文本见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。感谢 [LiteLoaderQQNT](https://github.com/LiteLoaderQQNT/LiteLoaderQQNT) 带来的灵感。
