# [BiliCat 哔哩猫](https://github.com/yuctrlv/BiliCat)

BiliCat 基于 BiliLoader 改版，沿用原插件接口与配置目录，采用 [GPLv3](LICENSE)。上游 MIT 署名见 [第三方声明](THIRD_PARTY_NOTICES.md)。更新包见 [GitHub Releases](https://github.com/yuctrlv/BiliCat/releases)。

BiliLoader 是一款为哔哩哔哩 PC 客户端实现的插件加载器。

纯个人兴趣项目，仅供学习交流使用。同时该项目处于早期开发阶段，部分接口随时可能会变更。

## 功能

- 插件管理
- 过滤广告 / 推广视频
- 过滤播放器右侧广告
- 视频高级过滤
- 图片浏览增强（动态 / 视频评论）
- 自定义视频 / 直播 CDN 线路
- 隐身进入直播间
- 多账号切换
- 解锁同时下载数量
- 自定义客户端休眠时间
- 禁用客户端自动更新
- 精简页面功能
- 显示 AV 号
- 去除分享链接跟踪参数

## 哔哩猫趣味工坊

在设置 → BiliCat → 哔哩猫趣味工坊中管理账号经验看板、灰色箭头、合集切集、陪伴时长和提醒。切集接管默认关闭。陪伴时长只计算处于前台的主窗口或播放窗口，清零会重置称号。经验看板仅查询官方接口，不代做任务。

评论认亲与自动上报分别开关，默认关闭。可只填好友 UID，也可使用 [Cloudflare 部署指南](server/cloudflare-worker/README.md) 自建公开名单。参与后，服务会收到当前账号的公开 UID 和称号。关闭上报不会删除已发布的记录。

## 安装方法

将 BiliCat 解压到固定目录并保留。Windows 双击 `BiliCat安装器.exe`，核对目录后选择安装或还原。请保留同目录的脚本和插件，也可使用 `setup.cmd` 安装。双击 `uninstall.cmd` 可从匹配的原版备份还原，个人配置和本地素材会保留。其他平台请先完全退出客户端。安装脚本会自动查找客户端，使用客户端自带的运行环境离线安装。

| 平台 | 在 BiliLoader 目录中安装 | 安装后启动 |
| --- | --- | --- |
| Windows | 双击 `setup.cmd`，也可将客户端目录或 `哔哩哔哩.exe` 拖到脚本上 | 原来的哔哩哔哩快捷方式 |
| Linux（msojocs/bilibili-linux 解压版） | `sh setup.sh`，或 `sh setup.sh "/路径/到/bilibili"` 指定含 `app` 和 `electron` 的目录 | 应用菜单中的「哔哩哔哩 (BiliLoader)」 |
| macOS（实验性） | `sh setup.sh`，或 `sh setup.sh "/Applications/哔哩哔哩.app"` | 本地签名的副本 `~/Applications/哔哩哔哩 (BiliLoader).app` |

启动后在设置中查看 BiliLoader 标签页。已安装 Node.js 的用户也可以运行 `npm run setup`，或用 `npm run setup -- --app "客户端路径"` 指定安装位置。

Windows 通过客户端内置更新器安装新版后会自动恢复注入。独立安装包覆盖安装或 macOS 原版更新后，请重新运行安装脚本。Linux 移植版的启动入口直接加载原目录中的客户端，移动客户端后请重新运行脚本。

## 数据目录

BiliLoader 的用户数据目录：

- Windows: `%APPDATA%\BiliLoader`
- Linux / macOS: `~/.config/BiliLoader`

修改环境变量 `BILILOADER_PROFILE` 可以自定义数据目录。

```text
%APPDATA%\BiliLoader/
    ├─plugins/              // 用户插件目录
    ├─data/                 // 插件数据目录
    └─config.json           // BiliLoader 配置文件
```

> 内置插件位于代码目录的 `plugins/` 下，用户插件放在数据目录的 `plugins/` 下。同 ID 的用户插件会覆盖内置插件。

## 插件开发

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

## 特别鸣谢

感谢 [JoinChang/BiliLoader](https://github.com/JoinChang/BiliLoader) 以 MIT 协议开源原项目，BiliCat 在此基础上开发。

[LiteLoaderQQNT](https://github.com/LiteLoaderQQNT/LiteLoaderQQNT) - 该项目受到了 LiteLoaderQQNT 的启发，感谢他们的开源工作。
