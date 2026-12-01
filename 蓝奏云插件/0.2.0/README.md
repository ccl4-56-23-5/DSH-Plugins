# DSH蓝奏云0.2.0+2

在 DSH 对话或通过 Codex↔DSH 控制桥查看蓝奏云目录、创建分类目录、按指定目录上传本地文件，以及移动云端已有文件。文件操作由 DSH 后端直接发往蓝奏云。

## 安装与连接

1. 在DSH插件管理中添加 [测试版TGZ](https://github.com/ccl4-56-23-5/DSH-Plugins/releases/tag/lanzou-v0.2.0) 并启用。Windows也可把Release中的TGZ、安装脚本和manifest放在同一文件夹，然后运行Install-DSH.ps1。
2. 在DSH「插件 → dsh-lanzou」点击「登录蓝奏云」。Windows x64会打开隔离的WebView2窗口，并加载[蓝奏云官网登录页](https://accounts.woozooo.com/accounts.php?action=login&ref=pc.woozooo.com)。
3. 在官网窗口输入账号和密码，按网页要求完成验证码或其他验证。完成后窗口关闭，插件核验会话并显示「已连接蓝奏云」。

账号密码在官网页面提交。插件在Windows中使用当前用户DPAPI保存核验通过的会话。会话过期时重新登录，也可通过「切换蓝奏云账号」替换现有会话。Windows登录窗口需要Microsoft Edge WebView2运行时。其他平台沿用会话导入。

## 在 DSH 里用

在加入工作区的对话中，可以说“把工作区的 release/工具.zip 上传到蓝奏云 /软件/工具，缺少目录就创建”或“把蓝奏云 /待整理 下的 工具.zip 移到 /软件/工具”。工具依次提供目录查询、建目录、上传和移动。上传以当前工作区为文件范围。已有同名文件会返回冲突。蓝奏云的账号权限、文件类型、大小与配额仍由服务端执行。

## 通过 Codex 控制桥用

安装并运行 [DSH Control Bridge](https://github.com/ccl4-56-23-5/DSH-Plugins/releases/tag/dsh-control-v1.0.1) 后，从蓝奏云插件源码或解包目录运行命令。CLI 读取本机已有的控制桥会话，蓝奏云 Cookie 由 DSH 后端管理。

~~~powershell
node lib/cli.js status
node lib/cli.js list /软件
node lib/cli.js mkdir /软件/工具
node lib/cli.js upload 'D:\构建\工具.zip' /软件/工具 --mkdir
node lib/cli.js move /待整理 123456789 /软件/工具
~~~

写入结果待核对时先列出目标目录。只有在目标目录中重新查到文件，工具才报告上传或移动成功。

## 协议与测试

蓝奏云的文件HTTP调用参考 [OpenList蓝奏云驱动](https://github.com/OpenListTeam/OpenList/tree/main/drivers/lanzou)，网页接口调整可能影响兼容性。运行 `node --test test/lanzou.test.mjs` 可检查协议、控制桥、登录状态和文件操作。运行 `scripts/build-login.ps1` 可在Windows x64重编独立登录窗口，脚本会校验微软WebView2 SDK包的SHA-256。然后运行 `node scripts/build-release.mjs` 打包。
