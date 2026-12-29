# BiliCat 开发交接

## 早间第 4 步 · 2026-12-30 收官

当前为 `dev`，基线 `main` 是 `f7dfbea`。下表按 `git log --reverse main..dev` 排列。本轮收官改动留在工作区。下方各轮记录保留当时的测试数量、插件结构和验证边界，以本节及第 3 步真机矩阵为准。

| 提交 | 主要变更 |
| --- | --- |
| `6acc856` | 重排设置目录与折叠项，加入小奶猫成长路径，调整直播净化和快捷键。 |
| `117a52c` | 减少设置重绘，优化搜索收起、趴猫装饰与浅色主题，补充交接说明。 |
| `b0eb59d` | 新增独立内容净化插件，处理充电专属和带货置顶，将悬浮操作迁入侧栏。 |
| `0521cf3` | 修复点外部后搜索不收起、经验跨日缓存，加入首批界面实拍。 |
| `1fbb6d1` | 加入封面查看与复制，完善离页资源释放，压缩预览图。 |
| `f445026` | 净化并入附属插件，内置插件减至 8 个。新增已看、时长过滤、空降、选集搜索和全区广播屏蔽。 |
| `df53855` | 通过 CDP 坐标点击复测，修复已看焦点、时长过滤抖动、短窗侧栏、封面 Esc、直播输入居中与游客草稿。 |

### 安装、还原与发布

- 图形入口 `scripts/installer/BiliCatInstaller.cs` 和命令行向导 `scripts/setup.ps1` 均用客户端的 Node 模式执行 `scripts/install.js`。Windows 注入成功后检查解压目录的旧内置插件，核对 ID 和作者，再移到解压根目录的随机名称 `.bak` 备份。重复安装不会再移一次。联接、同名第三方目录和用户配置目录不处理。移动失败时保留文件，启动扫描仍跳过旧内置副本。旧开关迁移规则见第 2 步。
- `scripts/inject.js` 核对原包备份的版本、文件表和数据，校验文件存在时验证当前摘要。更新时只替换摘要，保留 BOM 和行尾。旧安装器已经改写的历史行尾无法反推。校验替换失败时回滚。仅在临时模拟客户端验证，未对外部客户端执行安装或卸载。
- 三个工作流均使用 SHA-256 格式的 Git 仓库。Tests 核对事件提交，CDN 更新补上分支移动检查，Release 校验标签、推送对象和包版本。ZIP 的 SHA-256 另行计算。使用已有安装器临时执行 `node scripts/pack-release.mjs --tag v1.0.0 --out <临时目录>`，独立核对 SHA256SUMS.txt，逐项解压校验 180 个文件，确认中文安装器入口、8 份插件清单、4 张截图及安装脚本齐全。未运行托管 CI、发布或上传。
- README 的 6 个目录链接、插件名称和路径均已核对，13 个外链本机请求均返回 HTTP 200。未发现指定旧版本残留。旧净化 ID 只用于升级、扫描兼容、配置迁移及相关说明和测试。

### 自动化与实机覆盖

Windows、Node 24.20.0 下 `node --test tests/*.test.cjs` 和 `node scripts/pack-release.mjs --check-only` 两轮均通过 215/215，零跳过。版本 v1.0.0，语法检查 142 个脚本。`git diff --check` 通过。以下 17 个套件均位于 `tests/`，省略 `.test.cjs` 后缀。

| 自动化套件 | 覆盖内容 | 实机证据及边界 |
| --- | --- | --- |
| bilicat-install | 临时发布目录初装、覆盖、第三方保留、校验格式、备份错配、失败回滚、重复卸载、向导与现有 EXE 识别 | 旧代码先复现目录残留和多出换行。外部 ASAR 及原版备份只读比对。 |
| config、plugin-manager、plugin-runtime、updater | 配置、清单、依赖、隔离、生命周期、暂存更新 | 本轮原实例与游客实例均加载 8 个，插件错误和待处理错误表均为空。未在线升级。 |
| bilicat-client、bilicat-ui、bilicat-wallpaper | 主题、布局、侧栏、设置控件、壁纸 | 本轮实拍深色首页、设置，浅色和短窗见第 3 步。 |
| bilicat-companion、bilicat-shortcuts、filter-danmaku | 经验缓存、跨日、按键冲突、录制与输入保护、单视频屏蔽及合并 | 本轮拍摄 22 项管理弹窗。历史改键见夜间第 4 轮。无互动实发。 |
| extension、extension-cards、extension-comments | 旧设置迁移、已看、过滤、评论影子树 | 第 3 步记录实际滚动与样本缺口，构造卡片不计作线上命中。 |
| extension-player、video-cover | 空降整秒、选集过滤与重置、封面、复制失败和清理 | 第 3 步实测分 P、合集、剪贴板与 Esc。 |
| live-cleanup | 直播净化、侧栏、胶囊位置、草稿清空 | 第 3 步测得中心偏差 0 px。本轮游客遇到点选验证，未取得新直播画面。 |

### 当前 README 实拍

本轮用独立游客配置和独立客户端数据目录，经仓库 MCP 的 CDPClient 调用 `Page.captureScreenshot`。仅截客户端内容，拍前隐藏头像与账户区，逐图复核并解码。原实例保持深色，框架和 5 份插件配置的 SHA-256 未变。未发送弹幕、评论、点赞、投币或修改账号。

| 文件 | 尺寸 | 原 KiB → 当前 KiB | 内容 |
| --- | --- | --- | --- |
| home.webp | 1440 × 930 | 406.4 → 387.1 | 星空、趴猫、侧栏默认和刷新、右下角留空 |
| live.webp | 1440 × 810 | 339.9 → 339.9 | 沿用已遮盖房间号的旧图，不能用来证明新版居中 |
| settings.png | 1440 × 1930 | 227.4 → 206.5 | 加高视口，同屏展示弹幕开关、空降、合集搜索和折叠项 |
| shortcuts.png | 1440 × 930 | 167.1 → 210.8 | 快捷键目录选中、管理弹窗和录制入口 |

### 明早 3 分钟快速验收

1. **0:00–0:35** 打开首页，确认深色、原字体和原壁纸范围。查看趴猫、默认与刷新对齐，右下角无遮挡。滚动检查回顶。
2. **0:35–1:10** 打开插件中心核对 8 个内置和 0 异常。查看弹幕卡片、折叠栏，打开 22 项快捷键弹窗后关闭，不改键。
3. **1:10–2:05** 在游客环境打开至少 5 集的合集，搜一个标题片段，核对计数、清空和切集重置。观察空降按钮与已看标记。
4. **2:05–3:00** 在可正常播放的游客直播间收起侧栏，唤起控制条。核对送礼栏消失、画面铺满、胶囊与画面中心重合。全程不输入、不发送。若需补图，拍前遮挡房间号、头像和账号区，仅截播放器并复查。

## 从哪里开始

- `scripts/install.js` 选择平台，`scripts/inject.js` 负责引导。调试已有安装无需重新运行安装脚本。
- `packages/core/src/entry.js` 处理暂存更新，`init/` 管理配置、IPC 和诊断，`hooks/` 接入窗口与客户端生命周期，`plugin_loader/` 校验清单、解析依赖并管理插件。
- `packages/core/src/renderer/` 下的 `components/` 包装 Vue 控件，`views/PluginConfigView.js` 管理目录、筛选和分组，`views/PluginsView.js` 管理插件中心，`assets/styles.css` 定义共享样式。
- `plugins/bilicat-icon-studio/src/` 负责顶栏、侧栏、字体、壁纸和配色。视频侧栏和直播净化在 `plugins/bililoader-extension/src/modules/`，弹幕过滤、快捷键和陪伴功能各有独立插件。
- `packages/mcp/` 连接本机调试端口。只在可信环境启用，日志不记录令牌、网址、用户标识、搜索历史或房间内容。

## 早间第 3 步 · 2026-12-30 真机复测

基线为 `dev` 的 `f445026`。使用已安装客户端 1.16.5、仓库 MCP 主进程处理器和 CDP 客户端。点击用 `Input.dispatchMouseEvent`，直播子帧坐标加上外层窗口偏移。测试使用独立的 `BILILOADER_PROFILE` 和 `--user-data-dir`，沿用已接受的客户端隐私设置，未复制登录凭据。核对游客身份后在测试会话拦截非只读 HTTP 请求和历史上报。直播只输入本地草稿并按 Esc，无线上互动。

### 真机矩阵

| 范围 | 观察结果 |
| --- | --- |
| 插件中心和设置 | 8 个内置、8 个启用、0 异常。未见旧插件条目或报错。原生浅色、深色模式下逐组检查首页、视频和直播，开关、时长下拉和清空按钮可见可点。1080 × 869 主窗内开关右缘为 x=974。 |
| 已看 | 点击推荐视频并等到实际播放。链接保留焦点时出现「已看」，移出、悬停、再移出时透明度为 0.72、1、0.72。清空后本地键为 null，回首页无标记。 |
| 300 秒过滤 | 28 张中 12 张短视频被隐藏，连续 6 次采样一致，剩余 16 张排满 4 行。滚动追加后 39 张中隐藏 17 张，关闭后隐藏数为 0。 |
| 侧栏 | 官方默认下拉、刷新换卡、滚动后回顶均由坐标点击。1080 × 658 下三个中心均为 x=33，原生悬浮组为 display:none。 |
| 充电和直播推荐 | 双开时滚动检查 127 张普通投稿，未误隐藏。游客流未自然返回两类目标。另在真实推荐行加入临时节点，直播频道卡片副本和充电专属角标卡随开关隐藏或恢复，抢先看卡保留。此项仍缺自然正样本。 |
| 空降和封面 | 1086 × 660 播放窗的空降按钮在详情列，示例中心 (1017, 251)。21.87 秒点击后系统剪贴板为标准 BV 地址加 `?t=21`，提示显示 00:21。首页卡片与详情标题右键均能复制无缩略参数的原图地址、打开原图并用 Esc 关闭。播放器画面保留原生菜单。已恢复剪贴板图片。 |
| 合集与分 P | 164 P 中「第一章」匹配 28 项，「初识Python」匹配 1 项，输入 f 未触发全屏。290 集合集「餐厅」匹配 66 项，逐标题核对一致。清空恢复列表和滚动位置，切集、切 P 均重置。 |
| 视频侧栏 | 普通和 1920 × 1080 系统全屏均可用 27 × 52 箭头开合 380 px 详情栏。 |
| 直播净化 | 逐个点击开关，送礼栏 99 → 0 px，视频高 461 → 560 px，顶部挂件、小橙车容器、高能榜可隐藏和还原。未等到自然全区广播，真实房间内临时 `.announcement-wrapper` 的 display 随开关从 block 变为 none。未验证真实广播动画或小橙车促销弹出过程。 |
| 直播布局与输入 | 标题栏中央命中 drag，侧栏收起后头部和画面同宽 1120 px。全屏聊天展开时为 1620 + 300 px。普通收起和全屏下胶囊中心分别为 x=560、960，蓝框隐藏，4 字草稿经 Esc 清空失焦。关闭输入功能后胶囊移除。登录态发送未实测。 |

### 修复和验收

- `feed-filter/cards.js` 去掉焦点对淡化的干扰。生产版没有卡片的 `__vueParentComponent`，隐藏后又卸载时长节点，曾导致卡片反复出现。现按批索引 Vue 组件，读取最新投稿属性，用 DOM 作为后备。
- `bilicat-icon-studio/src/layout.js` 在短窗收紧上下两组的间距，避免只剩 29 px，导致操作消失和原生悬浮组回弹。
- `videoCover.js` 在弹窗打开时捕获 Esc，关闭后解绑，避免播放器取消默认关闭。
- `live-cleanup/playerInput.js` 识别游客提示，提供禁发的本地草稿，身份切换时清空。原先按剩余空间居中偏左 63 或 78 px，现以画面为准，并保留相邻按钮的空间。
- 6 个回归场景在原提交副本上均失败，修复后通过。新增 4 项、扩展 2 项。`node --test tests/*.test.cjs` 和 `node scripts/pack-release.mjs --check-only` 各通过 212/212，零跳过。版本 v1.0.0、142 个脚本语法检查与 `git diff --check` 均通过。
- 主进程插件错误表为空，测试日志未见插件报错。全部插件停用后，原生直播仍报 `bili-mirror not initialized`、`ReporterPb` 和请求失败。测试网络拦截也会导致上报失败。保留原始报错，不把全控制台计为零错误。
- 退出隔离实例后用原配置冷启动。核验深色主题、已看键为空、8 个插件加载。框架和 5 份插件配置、EXE、安装 ASAR 与原版 ASAR 的文件哈希均与测试前一致。

## 早间第 2 步 · 合并净化与播放工具

当前内置 8 个插件。插件目录与清单 ID 一致，清单回归同时校验完整列表和入口文件。

| 插件 | ID |
| --- | --- |
| BiliLoader 附属插件 | `bililoader-extension` |
| 图标与外观工坊 | `bilicat-icon-studio` |
| 弹幕屏蔽增强 | `bilicat-danmaku-filter` |
| 快捷键管理 | `bilicat-shortcuts` |
| 哔哩猫趣味工坊 | `bilicat-fun` |
| 账号切换 | `account-switcher` |
| 下载增强 | `download-enhance` |
| 图片浏览增强 | `image-viewer-enhance` |

以下模块位于 `plugins/bililoader-extension/src/modules/`。主进程启动时由 `feed-filter/migrate.js` 读取旧配置 `data/bilicat-clean-feed/config.json`，只补齐新配置尚未保存的布尔字段。若用户原先已停用独立插件，未配置的三项沿用关闭状态。旧配置文件不删除。覆盖解压时，清单扫描忽略已合并的内置插件残留，用户目录仍照常识别。首页的充电专属和直播推荐分别默认屏蔽、保留，视频组的置顶带货默认屏蔽。`feed-filter/pinnedGoods.js` 保留页面脚本入口以处理评论组件的开放影子树。

### 本机只读核对与行为

- 原版 ASAR 的 `MoreFeedback` 脚本和样式确认推荐卡使用 `.bili-video-card`、`info.cardType === "video"`、`info.goto === "av"` 和 `info.bvid`。`feed-filter/cards.js` 只处理推荐流非测量行，按帧合并新增、移除和原位变化。已看默认开启，给 `.bili-video-card__image` 加左上角伪元素，避开右上角原生角标。短视频过滤默认关闭，仅读 `.bili-video-card__stats__duration` 的分秒或时分秒，保留未知时长、等长、非投稿。阈值 30 / 60 / 120 / 180 / 300 秒，默认 60。
- `watched.js` 将最近 2000 个去重 BV 保存在客户端同源 localStorage 的 `bilicat.watched.v1`，同一客户端存储区内共享，跨窗用 storage 事件刷新。只在实际播放时记录，不查询或写入账号历史，不经网络或网页子帧配置分发。关闭停止记录并移除标记，清空按钮只删除此键。
- 原版 `player` 和 `lib/core.js` 确认 `.app_video--detail .video-data`、`.item.bvid` 和 `.bpx-player-video-wrap` 中的 `video` 及 `bwp-video`。`playerTools.js` 优先读 `useUgcStore`，切片时 BV 不一致则等待。`timestamp.js` 默认在标题下插入按钮，点击按当前时间向下取整，首秒内省略 t。按钮原位提示，拒绝写入时用只读弹窗。
- `episodeSearch.js` 默认处理 `.app_sections--area .video-section-content-list` 中的 `.video-episode-card`，以及 `.app_ugc--page .cur-list` 中的 `.list-box > li` 和 `.module-box > li`。按当前渲染的列表计数，至少 5 集时显示。数字网格补读 pages 的分 P 名称，嵌套分 P 用临时样式展开，清空时恢复原折叠。输入框隔离键盘事件，中文合成结束后再筛选。BV 或分 P 的 CID 变化时清空。
- 本机直播 Cache 中的 `NOTICE_MSG` 分发及 Code Cache 中的 `DanmakuAnnouncementController` 模板确认 `.announcement-wrapper` 和 `.gift-prefix`。全区横幅默认隐藏，通过 `live-cleanup/inject.js` 主进程同步到独立窗、内嵌房间和跨源 `/blanc/` 帧。新规则不隐藏 `#gift-screen-animation-vm`，该容器还负责本房礼物与 SC 动画。原有榜单和礼物开关保持独立。

### 验证边界

`node --test tests/*.test.cjs` 与 `node scripts/pack-release.mjs --check-only` 各通过 208/208，零跳过，版本 v1.0.0 和 142 个脚本语法检查通过。`git diff --check` 通过。Node 输出实验性 VM 加载器与模块类型警告，未见插件报错。

本轮只读核对本机原版 ASAR 和直播缓存，回归使用临时配置、离线 DOM、模拟媒体事件及剪贴板。未操作真实客户端界面，仍需在 Electron 中确认最终视觉位置、系统剪贴板授权、实际中文选字和横幅动画。未发送互动或更改账号数据。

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

## 夜间第 3 轮 · 清爽内容净化与侧栏操作

- 当时新增的清爽内容净化已并入附属插件的「首页」和「视频」分组。默认屏蔽充电专属、置顶商品推广，直播推荐默认保留。
- 首页仅处理 `.home_recommends .app_home--video.row:not(.p_absolute) > .app_home--video-item`，排除测量行。原版 ASAR、缓存及运行中 Vue 组件显示，`info.elec_arc_type` 为 1 表示充电专属，2 表示抢先看。读不到字段时只认 `.bili-video-card__icon-charge` 的完整角标文字。直播使用 `.bili-live-card` 或卡片的 live 类型。标题、作者和一般链接不参与匹配。
- 主评论沿 `bili-comments`、`bili-comment-thread-renderer`、`bili-comment-renderer#comment` 的开放影子树检查。要求 `reply_control.is_up_top` 或 `is_admin_top`，再查 `content.jump_url[*].extra.goods_item_id`、`goods_prefetched_cache` 或主楼内容区的商品元素。普通文字置顶、搜索蓝链和回复里的商品不触发。按帧合并增量更新，关闭时清除标记、样式和观察器。
- 图标工坊新增 `sidebar-page-actions`，默认开启，不随主题包导入。仅隐藏主窗 `.app_layout > .app_layout--content > .app_container > .fixed_buttons > .fixed_buttons--wrapper > .fixed_buttons--wrapper-btns`。新版刷新按钮在 `.fixed-button-tip--trigger` 下，有 `svg.pe_none` 和 `[data-tp="fixedBtn"]`，排除 `.fixed-player-btn`。旧版识别「刷新页面」。回顶跟随 `button[title="回到顶部"]` 的挂载，调用客户端原有滚动逻辑。按实际可用高度压缩间距，极短窗口收起放不下的末项。

### 验证范围

- 命令行调用仓库 MCP 的 `connect_page` 和 `execute_js`，读取运行中客户端的组件、侧栏尺寸和原生按钮结构。隔离帧中使用客户端 BiliVideoCard、BiliLiveCard 的渲染函数和构造数据，确认只隐藏充电专属，抢先看、普通视频保留，直播开关两态正确。用构造的置顶数据验证商品隐藏和普通置顶保留。
- 真实按钮组副本中，刷新和回顶分别命中对应按钮，未命中听视频。按实测侧栏尺寸，默认和刷新中心纵坐标为 390.75、458.25 px。三项同时显示时压缩到 385.83、448.42、511 px。关闭后原组恢复显示，清理后隔离帧移除、标记及测试样式归零，原按钮组 HTML 未变。
- 未切换用户路由、提交互动或写入账号及客户端配置。未在真实推荐流和评论区遇到线上目标样本，未触发实际联网刷新或实测滚动动画。商品卡独立标签为兼容匹配，本机客户端可确认的是商品蓝链字段。未改安装目录或 ASAR，未构建 exe。
- 新增推荐卡和评论区净化回归，扩展 `tests/bilicat-client.test.cjs`、`tests/bilicat-ui.test.cjs`。`node --test tests/*.test.cjs` 和 `node scripts/pack-release.mjs --check-only` 各通过 155/155，零跳过，版本校验与 136 个脚本语法检查通过。

## 夜间第 4 轮 · 搜索失焦、经验跨日与界面预览

### 源码审计与修复

- 图标工坊隐藏了原生搜索遮罩，原先只靠 focusout，外部按下不一定产生失焦事件。现在在捕获阶段处理 pointerdown、mousedown 与 Esc，排除输入区、候选面板和输入法组合中的 Esc。立即 blur 并禁用收起时的边框过渡，保留原生候选项交互。停用时移除监听和收起标记。
- 趣味与陪伴的经验卡原先只看 5 分钟期限，且优先沿用客户端等级。现按本地 YYYY-MM-DD 和账号隔离内存缓存，午夜定时失效，轮询和可见性变化补查。重进设置距上次成功请求不足 90 秒复用，超过后保留同日卡片并静默刷新。手动刷新有旋转反馈、请求互斥和 2 秒节流。超时 9.5 秒，离页或切号取消旧请求，账号不符不展示任务。
- 同时只读请求 /x/web-interface/nav 和 /x/member/web/exp/reward。按[每日奖励字段说明](https://github.com/renovate-bot/catlair-_-bilibili-API-collect/blob/master/login/member_center.md)，coins 为当日投币经验，直接显示 0–50。本机 reward.coins 与 /x/web-interface/coin/today/exp 均为 0，非零值用模拟响应验证。未投币。
- 另复现 clock 为 null 时设置卡报错、字符串参与累加和误升级，已在计时和展示处校验非负整数。损坏项按零处理。
- 核心检查配置解析、保存及页面卸载，损坏的主配置会停用加载器，插件配置读取回退默认值，保存时不覆盖损坏文件。清爽内容净化检查影子树观察器和标记回收，弹幕过滤检查 15 秒去重与离页清理，快捷键检查录制取消与配置保存，扩展检查直播侧栏、全屏输入框和计时器清理。这些路径未发现需额外修改的可复现问题。

### 本机客户端验证

通过仓库 MCP 的 CDPClient 连接冷启动的 Windows 客户端。鼠标使用 Input.dispatchMouseEvent，按键使用 Input.dispatchKeyEvent。展示时用临时 BILILOADER_PROFILE，沿用客户端登录态。没有发送弹幕、评论、点赞、投币或执行账号写操作。

- 1080 × 869 首页聚焦后在 (97, 147) 按下，命中左侧真实视频卡片的内边距，避免启动播放。外部点击、Esc 均从 INPUT 切到 BODY，面板立即 hidden，边框立即透明，原生 search_active 随后清除。可再次聚焦。
- 侧栏「默认」打开 7 个排列选项。刷新触发推荐请求，首卡变化。滚动后点击回顶部，按钮消失。普通高度三项最下沿与头像上沿均为 533 px。CDP 模拟 850 × 710 视口时隐藏放不下的回顶，刷新下沿和头像上沿均为 409 px。切到设置后布局选择器撤下，离开设置后经验卡和设置壁纸移除。
- 5 个折叠栏逐个展开收起，4 个弹幕开关逐个关开。点击小奶猫节点后核对五阶列表，节点为静态展示。播放暂停录制并保存 Ctrl+Alt+J，随后还原 Space。经验手动刷新观察到按钮禁用和任务重新显示，短时间内重进没有重复请求，超过 90 秒再进时 nav 和 reward 各请求一次。
- 在线直播间正常窗口侧栏收起、展开、再收起，宽度 0 / 300 / 0 px。唤起播控条后胶囊输入区宽 328 px，发送按钮为樱粉色，原生蓝框、送礼栏和购物浮层宽高为零。未输入或发送。网页全屏与系统全屏、跨午夜、断网超时、账号切换和坏配置依靠自动化场景，未在真实账号上切换或改变系统时钟。
- 恢复原配置冷启动并回到「稍后再看」。深色主题、仅设置页星空壁纸已核对，原字体和开关未在原配置中改动。安装目录未写入，app.asar 和 app.asar.original 前后 SHA-256 一致。未构建 exe、提交或推送。

### README 界面预览（历史版本）

仅用 Page.captureScreenshot 捕获客户端内部页面，拍摄前隐藏个人头像和账号区域。直播图只截播放器。逐张人工查看，未收录账号卡、私人搜索记录或桌面内容。以下路径相对 docs/assets/screenshots/。

| 文件 | 内容 | 尺寸 | KiB |
| --- | --- | --- | ---: |
| home.webp | 星空首页、猫猫图标、布局与刷新 | 1440 × 930 | 406.4 |
| live.webp | 收起侧栏、播控条弹幕胶囊 | 1440 × 810 | 339.9 |
| settings.png | 设置目录、弹幕与净化开关 | 1440 × 930 | 227.4 |
| shortcuts.png | 管理快捷键 | 1440 × 930 | 167.1 |

## 夜间第 5 轮 · 早间收尾

- 「视频 → 视频封面右键菜单」默认开启（`video-cover`）。右键视频卡片或播放页详情标题可查看大图、复制原图链接。剪贴板不可用时可手动复制。关闭开关、停用插件或离页时释放菜单、样式、弹窗与监听，即使全局 document 已移除也能解绑。
- 陪伴计时随插件及计时开关启停，暂停期间不累计时长。封面菜单、原生弹窗和剪贴板仍需在真实 Electron 客户端验证。
- 首页和直播图以原尺寸转为 WebP（质量 100，有损），遮盖直播图左上角的数字标识。已检查四张图的内容、元数据、解码和 README 路径。
- `node --test tests/*.test.cjs` 与 `node scripts/pack-release.mjs --check-only` 各 191/191 通过，零跳过。版本 v1.0.0 和 137 个脚本语法检查通过。
