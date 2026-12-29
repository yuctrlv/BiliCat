<div align="center">

<img src="docs/assets/avatar.jpg" width="128" height="128" alt="BiliCat" />

# BiliCat

**让 bilibili 更符合你的心意**

<p align="center">
  <a href="https://github.com/yuctrlv/BiliCat/releases"><img src="https://img.shields.io/github/v/release/yuctrlv/BiliCat?style=flat-square&color=fb7299&label=Release" alt="Release" /></a>
  <a href="https://github.com/yuctrlv/BiliCat/releases"><img src="https://img.shields.io/github/downloads/yuctrlv/BiliCat/total?style=flat-square&color=38bdf8&label=Downloads" alt="Downloads" /></a>
  <a href="https://github.com/yuctrlv/BiliCat/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0-8b5cf6?style=flat-square" alt="License" /></a>
  <a href="https://github.com/yuctrlv/BiliCat/actions/workflows/tests.yml"><img src="https://img.shields.io/github/actions/workflow/status/yuctrlv/BiliCat/tests.yml?style=flat-square&label=Tests" alt="Tests" /></a>
</p>

[下载安装](#快速安装) · [界面预览](#界面预览) · [功能特性](#功能特性) · [内置插件](#内置插件) · [本地开发](#本地开发) · [致谢](#开源协议与致谢)

</div>

---

> [!NOTE]
> BiliCat 是一款面向 **哔哩哔哩 Windows 官方桌面客户端** 的轻量开源增强工具，基于 **[JoinChang/BiliLoader](https://github.com/JoinChang/BiliLoader)** 二次开发，提供界面美化、内容过滤和播放工具，支持一键安装和还原。

## 界面预览

<table>
  <tr>
    <td width="50%"><img src="docs/assets/screenshots/home.webp" alt="星空猫夜首页，趴猫搜索框与侧栏默认布局、刷新按钮" /><br />首页 · 星空猫夜</td>
    <td width="50%"><img src="docs/assets/screenshots/live.webp" alt="侧栏收起后的直播画面与播控条弹幕输入框" /><br />直播 · 收起侧栏</td>
  </tr>
  <tr>
    <td><img src="docs/assets/screenshots/settings.png" alt="设置目录、弹幕开关、空降链接、选集搜索与折叠选项" /><br />设置 · 弹幕与播放工具</td>
    <td><img src="docs/assets/screenshots/shortcuts.png" alt="管理快捷键弹窗，可逐项改键、停用和还原" /><br />快捷键 · 录制与管理</td>
  </tr>
</table>

## 功能特性

- **外观与个性化**
  - 全局主题强调色、自定义系统字体 / 本地字体文件（`.ttf` / `.otf` / `.woff2`）
  - 内置多套侧边栏图标风格包与品牌 Logo，支持自定义侧栏图标及主题包 `.json` 导入导出
  - 7 种首页视频排列方式，布局、刷新和回顶集中在左侧栏。支持顶栏趴猫搜索框智能避让、自定义开屏启动图与全页面磨砂壁纸
- **首页推荐与评论净化**
  - 默认屏蔽首页充电专属视频和评论区置顶带货，保留「抢先看」与普通置顶。可单独关闭首页直播推荐
  - 默认淡化已看卡片，封面左上角显示「已看」，悬停恢复清晰。仅在本机保存最近播放的 2000 个 BV 号，可在「首页」清空
  - 短视频过滤默认关闭。最小时长可选 30、60（默认）、120、180 或 300 秒，等于阈值和时长不明的视频保留
- **播放页工具**
  - 默认在视频标题下提供「复制空降链接」，只带当前整秒，首秒内省略时间参数。剪贴板不可用时可手动复制
  - 默认在当前合集或分 P 列表达到 5 集时显示搜索框，支持中文输入、忽略大小写、匹配计数和一键清空，换片自动重置
  - 右键视频卡片或播放页标题可查看大图、复制封面链接
- **广告拦截与直播间极简净化**
  - 默认屏蔽侧边栏游戏推广、推荐流与播放器右侧推广卡片；支持关闭合集 / 分 P 自动连播
  - 直播间提供居中的胶囊弹幕输入框和 5 项独立净化开关。默认隐藏全区礼物与跨房抽奖广播、底部送礼栏、顶部活动与榜单、画面浮窗，保留主播画面与普通弹幕。右侧高能榜与投喂礼物飘条默认保留
- **弹幕增强过滤**
  - 支持按视频隔离的临时屏蔽词与右键单条屏蔽，不影响其他视频
  - 支持全局关键词 / 正则屏蔽、15 秒相似弹幕自动合并计数（`×N`）、单条复读与钓鱼刷屏治理
- **快捷键管理**
  - 覆盖播放控制、画面弹幕、互动全局、窗口与直播（`A / B / Z / G / P / L / C`）共 22 项预设快捷键
  - 支持单键禁用、冲突检测改键与任意组合键屏蔽，输入框打字及中文输入法自动放行
- **经验进度与实用工具**
  - 账号卡片只读展示等级进度、每日任务完成情况与升级天数预估
  - 内置本地观看时长陪伴、播放页导航辅助、自定义直播 CDN 节点与账号快捷切换

## 快速安装

1. 前往 **[Releases](https://github.com/yuctrlv/BiliCat/releases/latest)** 下载最新版 `BiliLoader-v*.zip`，并**完整解压**到固定目录（使用期间请保留该目录）。
2. 双击运行目录中的 **`BiliCat安装器.exe`**（若未自动识别到客户端，先打开一下哔哩哔哩再切回安装器即可自动识别，或点击「浏览…」手动选择目录）。
3. 点击 **「一键安装 / 更新」**，完成后会自动启动哔哩哔哩。

<details>
<summary>无损卸载与命令行方式</summary>

- **无损卸载**：打开 `BiliCat安装器.exe`，点击 **「一键卸载还原」**。安装器核对备份后恢复原版 `app.asar`，并更新已有的校验文件，个人配置保存在 `%APPDATA%\BiliLoader` 中不会丢失。
- **命令行安装 / 卸载**：也可直接运行根目录的 `setup.cmd` 或 `uninstall.cmd`（支持直接拖入 `哔哩哔哩.exe` 或安装目录）。

</details>

## 内置插件

共 8 个。原「清爽内容净化」已并入 BiliLoader 附属插件，在「首页」和「视频」分组分别管理。覆盖升级时沿用已有开关，保留原配置文件。原内置插件目录会移到解压目录根部，以 `.bak` 结尾。

| 模块 | 路径 | 说明 |
| :--- | :--- | :--- |
| 图标与外观工坊 | `plugins/bilicat-icon-studio` | 强调色、字体、图标包、Logo、顶栏布局、开屏与全局壁纸 |
| BiliLoader 附属插件 | `plugins/bililoader-extension` | 首页与评论净化、已看标记、时长过滤、空降链接、选集搜索、直播净化、侧边栏与 CDN |
| 弹幕屏蔽增强 | `plugins/bilicat-danmaku-filter` | 单视频屏蔽、右键屏蔽、正则屏蔽、相似弹幕折叠与防刷屏 |
| 快捷键管理 | `plugins/bilicat-shortcuts` | 22 项预设改键 / 禁用与自定义按键屏蔽 |
| 哔哩猫趣味工坊 | `plugins/bilicat-fun` | 账号经验与任务面板、播放页导航提示与本地成长彩蛋 |
| 账号切换 | `plugins/account-switcher` | 管理本机登录账号和快捷切换 |
| 下载增强 | `plugins/download-enhance` | 解除同时下载的视频数量限制 |
| 图片浏览增强 | `plugins/image-viewer-enhance` | 缩放、拖动、旋转、保存原图、复制图片和链接 |

## 本地开发

需要 **Node.js 20+**（推荐 Node 24）：

```powershell
# 安装依赖
npm ci --ignore-scripts

# 运行全部回归测试
node --test tests/*.test.cjs

# 发布前完整校验（版本、语法与全量测试）
node scripts/pack-release.mjs --check-only

# 重新编译 Windows 图形安装器（BiliCat安装器.exe）
powershell -ExecutionPolicy Bypass -File scripts/build-installer.ps1

# 构建发布压缩包（输出至 dist/）
node scripts/pack-release.mjs
```

## 开源协议与致谢

- 本项目采用 **[GPL-3.0](https://github.com/yuctrlv/BiliCat/blob/main/LICENSE)** 协议开源。
- 本项目仅提供客户端本地界面美化与体验优化功能，**不包含**任何绕过大会员付费限制、破解版权保护或自动化刷接口的能力。

特别感谢以下优秀开源项目及其作者给予的核心基础与设计启发：

- **[JoinChang/BiliLoader](https://github.com/JoinChang/BiliLoader)**（MIT License）—— 本项目直接基于其桌面端插件加载框架二次开发，上游原始版权与许可声明完整保留于 [THIRD_PARTY_NOTICES.md](https://github.com/yuctrlv/BiliCat/blob/main/THIRD_PARTY_NOTICES.md)。
- **[the1812/Bilibili-Evolved](https://github.com/the1812/Bilibili-Evolved)** —— 账号经验进度条与每日任务看板的功能设计参考了该网页端增强插件。
- **[xmcp/pakku.js](https://github.com/xmcp/pakku.js)** —— 相似弹幕自动合并计数（`×N`）与防刷屏治理思路参考了该项目的弹幕过滤设计。
