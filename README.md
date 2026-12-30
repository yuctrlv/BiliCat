<div align="center">

<img src="docs/assets/avatar.jpg" width="128" height="128" alt="BiliCat" />

# BiliCat

**让 bilibili 更符合你的心意**

<p align="center">
  <a href="https://github.com/yuctrlv/BiliCat/releases"><img src="https://img.shields.io/github/v/release/yuctrlv/BiliCat?style=flat-square&color=fb7299&label=Release" alt="Release" /></a>
  <a href="https://github.com/yuctrlv/BiliCat/releases"><img src="https://img.shields.io/github/downloads/yuctrlv/BiliCat/total?style=flat-square&color=38bdf8&label=Downloads" alt="Downloads" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0-8b5cf6?style=flat-square" alt="License" /></a>
  <a href="https://github.com/yuctrlv/BiliCat/actions/workflows/tests.yml"><img src="https://img.shields.io/github/actions/workflow/status/yuctrlv/BiliCat/tests.yml?style=flat-square&label=Tests" alt="Tests" /></a>
</p>

[下载安装](#快速安装) · [界面预览](#界面预览) · [插件开发](#插件开发) · [本地开发](#本地开发) · [致谢](#开源协议与致谢)

</div>

为 **哔哩哔哩 Windows 官方桌面客户端** 打造的开源增强工具，支持一键安装与还原。

## ⚡ 装完立刻生效（开箱即用）

| 打开哪里 | 马上能看到什么 |
| :--- | :--- |
| 🐾 首页 | 星空猫夜壁纸、居中趴猫搜索框，侧栏一键换布局、刷新、回顶 |
| 🎬 刷推荐 | 过滤广告、推广和充电专属，已看视频淡化标记，保留「抢先看」 |
| ▶️ 看视频 | 一键复制当前时间的空降链接，合集或分 P 满 5 集就能搜，右键看封面 |
| 💬 弹幕与评论 | 15 秒内相似弹幕合并为 ×N，过滤刷屏，隐藏置顶带货 |
| 📺 进直播间 | 隐藏跨房广播、送礼栏、顶部挂件和画面浮窗，播控条直接发弹幕 |
| 🖼️ 看图与互动 | 图片可缩放、旋转、保存原图，点赞和三连有猫爪特效 |

**按需可开**　到「设置 → BiliCat」过滤短视频或首页直播、关闭合集 / 分 P 自动连播、隐藏直播右侧高能榜与礼物飘条，或自定义字体、壁纸、快捷键和弹幕屏蔽词。

> 新装默认启用全部 8 个内置插件，并阻止客户端自动更新，仍可手动检查更新。升级沿用已有设置。

## 快速安装

1. 前往 **[Releases](https://github.com/yuctrlv/BiliCat/releases/latest)** 下载最新版 `BiliLoader-v*.zip`，并**完整解压**到固定目录（使用期间请保留该目录）。
2. 双击运行目录中的 **`BiliCat安装器.exe`**（若未自动识别到客户端，先打开一下哔哩哔哩再切回安装器即可自动识别，或点击「浏览…」手动选择目录）。
3. 点击 **「一键安装 / 更新」**，完成后会自动启动哔哩哔哩。

<details>
<summary>无损卸载与命令行方式</summary>

- **无损卸载**：打开 `BiliCat安装器.exe`，点击 **「一键卸载还原」**。安装器核对备份后恢复原版 `app.asar`，并更新已有的校验文件，个人配置保存在 `%APPDATA%\BiliLoader` 中不会丢失。
- **命令行安装 / 卸载**：也可直接运行根目录的 `setup.cmd` 或 `uninstall.cmd`（支持直接拖入 `哔哩哔哩.exe` 或安装目录）。

</details>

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

<a id="插件开发"></a>

## 🧩 插件开发与适配

第三方插件可以换外观、加播放工具、扩展快捷键。跟着 **[插件开发指南](docs/PLUGIN_GUIDE.md)**，把示例放进用户插件目录，重启后就能试用自己的第一个设置开关。

<details>
<summary>查看 8 个内置插件的源码与默认行为</summary>

| 插件 | 新装时 |
| :--- | :--- |
| [图标与外观工坊](plugins/bilicat-icon-studio) | 星空猫夜开屏与全局柔焦壁纸、粉色强调色、设置美化，首页列数自适应 |
| [BiliLoader 附属插件](plugins/bililoader-extension) | 推荐、评论与直播净化，隐藏侧栏游戏推广。已看标记仅在本机记录最近 2000 个 BV 号 |
| [弹幕屏蔽增强](plugins/bilicat-danmaku-filter) | 合并相似弹幕、过滤复读、拦截「xx是小狗」类弹幕，支持右键屏蔽。右栏弹幕列表默认开启并折叠，可搜索已加载的弹幕、点击跳转或仅本视频屏蔽 |
| [快捷键管理](plugins/bilicat-shortcuts) | 可管理 22 项预设，初始不改键、不屏蔽 |
| [哔哩猫趣味工坊](plugins/bilicat-fun) | 经验与任务看板、播放导航提示、本地陪伴计时与休息提醒 |
| [账号切换](plugins/account-switcher) | 设置页提供切换入口，需先登录账号 |
| [下载增强](plugins/download-enhance) | 可在下载设置中选择同时缓存个数，不自动改数值 |
| [图片浏览增强](plugins/image-viewer-enhance) | 图片预览支持拖动、缩放、旋转、保存与复制 |

</details>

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

采用 [GPL-3.0](LICENSE) 开源，保留[第三方版权与许可声明](THIRD_PARTY_NOTICES.md)。

- [JoinChang/BiliLoader](https://github.com/JoinChang/BiliLoader) · 本项目基于其桌面插件加载框架二次开发（MIT）
- [the1812/Bilibili-Evolved](https://github.com/the1812/Bilibili-Evolved) · 账号经验与每日任务看板的设计参考
- [xmcp/pakku.js](https://github.com/xmcp/pakku.js) · 相似弹幕合并与防刷屏思路
