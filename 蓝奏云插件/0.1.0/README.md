# DSH 蓝奏云 0.1.0+1

在 DSH 对话或通过 Codex↔DSH 控制桥查看蓝奏云目录、创建分类目录、按指定目录上传本地文件，以及移动云端已有文件。文件操作由 DSH 后端直接发往蓝奏云。

## 安装与连接

1. 在 DSH 插件管理中添加 [测试版 TGZ](https://github.com/ccl4-56-23-5/DSH-Plugins/releases/tag/lanzou-v0.1.0) 并启用。Windows 也可把 Release 中的 TGZ、安装脚本和 manifest 放在同一文件夹，然后运行 Install-DSH.ps1。
2. 在 [蓝奏云官网](https://pc.woozooo.com/mydisk.php) 登录自己的账号。完成网页要求的验证码或其他验证。
3. 在浏览器开发者工具「网络」中刷新蓝奏云文件管理页，打开对应请求的「请求标头」，复制 Cookie 标头值。
4. 在 DSH「插件 → 蓝奏云 → 设置」粘贴到掩码输入框，点击「验证并连接」。只在这个本机设置页输入 Cookie。Windows 使用当前用户 DPAPI 保存会话，会话过期后可重新导入。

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

蓝奏云官网提供网页端。本插件的 HTTP 调用参考 [OpenList 蓝奏云驱动](https://github.com/OpenListTeam/OpenList/tree/main/drivers/lanzou)，网页接口调整可能影响兼容性。运行 Node 20及以上版本的 node --test test/lanzou.test.mjs 可检查协议、控制桥和文件操作。
