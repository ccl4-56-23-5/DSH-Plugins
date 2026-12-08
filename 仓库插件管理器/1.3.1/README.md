# 鲸鲸插件仓库1.3.1+11测试版

在DSH中管理DSH-Plugins的插件。入口位于左上角「使用统计」下方。[DSH-Plugins](https://github.com/ccl4-56-23-5/DSH-Plugins)

## 功能

“接收测试版更新”开关默认关闭，仅检查稳定版；开启后把测试版也纳入检查，选取可用的较新版本。偏好保存在本机，稳定版与测试版目录分别缓存。关闭开关不会自动降级已经安装的测试版。

支持测试版更新开关的仓库管理器可直接更新。首次使用测试版可通过DSH原生插件管理添加TGZ。[测试版安装包](https://github.com/ccl4-56-23-5/DSH-Plugins/releases/download/repo-manager-v1.3.1/dsh-repo-manager-1.3.1.tgz) · [1.2.3稳定版](https://github.com/ccl4-56-23-5/DSH-Plugins/releases/tag/repo-manager-v1.2.3)

- 用卡片查看 GitHub 仓库已发布插件及本地已安装插件的名称、图标、说明和版本。
- 卡片图标随安装包提供。关闭测试版更新后，仍可查看和管理已安装的蓝奏云、DSH Purge等仓库插件。
- 发现未安装插件，安装、更新、停用和卸载插件，保留已有配置与停用状态。
- 检测宿主入口与安装版本，显示运行状态。
- 先显示本地缓存，再从 GitHub 刷新目录；断网时继续查看缓存。
- 展示最近操作、完整诊断与安装结果。

目录缓存保存在 `$DSH_HOME/repo-manager/catalog-v1.json`，安装源包也保存在 `repo-manager` 目录。已安装插件可能依赖这些源包，请保留正在使用的文件。

## 安装与更新

首次安装时，在DSH插件管理中添加TGZ。Windows ZIP含TGZ、安装说明和SHA-256清单。[Release](https://github.com/ccl4-56-23-5/DSH-Plugins/releases/tag/repo-manager-v1.3.1)

更新插件：打开仓库，点击“检测状态与更新”，找到插件卡片，选择“更新插件”并确认。确认内容直接显示在该插件卡片内；操作区依次显示下载、安装与结果核对。

安装完成后，管理器读取宿主版本和本地源包哈希。结果暂时无法核实时显示“待核对”，可查看操作记录和诊断。自更新导致页面重载后，管理器会根据目标版本与哈希恢复操作结果。

## 状态说明

| 状态 | 含义 |
| --- | --- |
| 绿色 | 已核对当前发布版本，所有宿主入口 active |
| 黄色 | 运行正常，有可用更新 |
| 红色 | 宿主入口缺失或处于非 active 状态 |
| 灰色 | 未安装、已停用或状态尚未确认 |

下载来源为本仓库的正式 Release，安装前核对版本，下载后检查大小、哈希与包身份。宿主要求重启时，界面会提示安排重启。控制桥和仓库管理器自身的停用请在 DSH 原生插件页操作。

## 故障处理

提示本地安装源不存在时，按诊断中的路径恢复源包，或通过 DSH 重新安装对应插件。展开完整日志可查看 ENOENT 等错误的具体位置。

## 卡片资源

`assets/plugin-icons.json`记录卡片名称、说明及原图哈希。`node scripts/build-release.mjs`使用这份资料生成界面与离线目录。仓库检查逐一核对各插件的256px原图与打包的卡片图标。

## 开发

要求 Node.js 22 或以上。客户端源文件为 `src/client.js`，构建时加入图标并生成 `lib/client.js`。

```sh
node --test test/manager.test.mjs test/cache.test.mjs test/health.test.mjs test/operations.test.mjs
node scripts/build-release.mjs
```

[验证记录](VALIDATION.md)。界面设计参考 [dsh-market](https://github.com/dsh-market/dsh-market)。

## 发现与卸载

打开页面会在后台检查指定 GitHub 仓库的全部正式 Release；新发布的合规插件也会自动出现，无需更新内置名单。选择“仓库未安装”查看可安装插件，只有通过发布清单与 SHA-256 验证的安装包可安装。缓存或网络失败会明确显示检查状态。

市场只展示 ccl4-56-23-5/DSH-Plugins 的插件，已安装、仓库未安装、可更新、已启用的计数与筛选均限定在此仓库。其他本地或第三方插件不会进入列表，也不能通过此市场启停或卸载；请在 DSH 原生插件页管理。旧版页面缓存中的“仅本地安装”条目在读取时自动排除。仓库新发布的合规插件仍通过 Release 动态发现，无需写入内置名单。卸载仍保留用户数据，保护管理器及控制桥。
