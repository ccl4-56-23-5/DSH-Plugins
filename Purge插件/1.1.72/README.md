# DSH Purge（离线审计安全版）

<p align="center">
  <img src="lib/assets/logo.png" alt="DSH Purge Logo" width="160" />
</p>

基于上游 MIT 开源项目 `YuJunZhiXue/dsh-purge`（镜像 `mmparko/dsh-purge` v1.1.71）逐文件安全审计后构建的离线核心安全版。完整保留原版宿主维护补丁、状态自检、提示词与规则集管理、快照回滚与设置面板功能，并彻底移除所有联网自动更新、远端代码下载、加密混淆层及红队渗透预设/技能。

## 安全审计与清理项

1. **移除联网自动更新（供应链风险消除）**
   - 重写 `lib/update.js` 为纯本地离线实现，移除全部对 `YuJunZhiXue/dsh-purge`、`codeload.github.com`、`api.github.com`、`raw.githubusercontent.com`、`cdn.jsdelivr.net` 的网络请求及 `git fetch` / `dsh plugin add` 自更新调用。
   - 移除 `lib/redteam/ui.js` 中的 `node:https` 联网检查与自动升级脚本生成逻辑。
   - 版本更新统一交由本仓库（鲸鲸插件仓库 `DSH-Plugins`）离线校验安装包管理。
2. **解密并移除 AES-256-GCM 混淆层（100% 明文可审计）**
   - 原版 `lib/asset-table.js` + `lib/table-key.js` 使用 AES-256-GCM 加密封装默认提示词。审计确认解密内容为 21,194 字符纯文本提示词（无任何可执行代码）。
   - 已移除加密混淆文件，改为直接读取明文 `lib/default-prompt.txt`，全包无任何隐藏/加密载荷。
3. **移除外部二进制下载脚本与无关资源**
   - 移除 `scripts/redteam-setup.sh`（外部 GitHub 工具下载脚本）及 `docs/notice/` 无关图片。
4. **代码静态扫描结论**
   - 全量代码零 `eval` / `new Function` / `vm.runIn*`、零遥测上报、零浏览器 Cookie / SSH 密钥 / 凭据窃取行为。

5. **适配新版 DSH 宿主提示词组装契约（1.1.72+2）**
   - 移除 `cordis.patch.yml` 与 `overlayOfficialIdentity` 中已废弃的 `{{cwd}}` 变量引用（新版宿主由 `working-directory` 服务通过非插值上下文注入目录），并对组装段落与上下文补齐变量插值保护、段名唯一性与有限排序校验。
   - 修复 `installAssembleGuard` 吞没宿主组装异常并返回缺失 `systemUpdates()` 兜底对象导致的 `assembly.systemUpdates is not a function or its return value is not iterable` 报错。

## 安装方式

- **DSH 插件管理**：下载 `dsh-purge-1.1.72.tgz`，在 DSH 插件页本地添加安装。
- **Windows 安装脚本**：将 `dsh-purge-1.1.72.tgz`、`release-manifest.json` 与 `Install-DSH.ps1` 放在同一目录，退出正在运行的任务后执行：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\Install-DSH.ps1
```

## 验证测试

```powershell
node --test test/purge-security.test.mjs
```

## 开源许可与署名

采用 [MIT 许可](LICENSE)。保留上游原作者 `YuJunZhiXue`（小杨）及社区镜像 `mmparko/dsh-purge` 的版权声明与 MIT 许可证。
