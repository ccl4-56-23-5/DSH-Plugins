import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PLUGIN_ROOT = path.resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
const DISABLED_REASON =
  "本版本为离线审计安全版，已移除联网自动更新与远端代码下载。请通过鲸鲸插件仓库（DSH-Plugins）管理版本更新。";

export function pluginRoot() {
  return PLUGIN_ROOT;
}

export function localVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(PLUGIN_ROOT, "package.json"), "utf8"));
    return String(pkg.version || "");
  } catch {
    return "";
  }
}

export function normalizeChannel(value) {
  return String(value || "").toLowerCase() === "beta" ? "beta" : "stable";
}

function splitVersion(raw) {
  const text = String(raw || "").trim().replace(/^v/i, "");
  const cut = text.split("-");
  const core = String(cut[0] || "").split(".").map((n) => parseInt(n, 10) || 0);
  return { core: [core[0] || 0, core[1] || 0, core[2] || 0], pre: cut.slice(1).join("-") };
}

export function versionIsNewer(remote, local) {
  if (!remote) return false;
  if (!local) return true;
  if (String(remote) === String(local)) return false;
  const a = splitVersion(remote);
  const b = splitVersion(local);
  for (let i = 0; i < 3; i += 1) {
    if (a.core[i] !== b.core[i]) return a.core[i] > b.core[i];
  }
  if (a.pre && !b.pre) return false;
  if (!a.pre && b.pre) return true;
  return a.pre > b.pre;
}

export async function latestStableVersion() {
  return localVersion();
}

export function hideListedVersion() {
  return false;
}

export function readChannelState() {
  return { channel: "stable", ref: "local", pinned: null };
}

export function channelPublic() {
  const ver = localVersion();
  return {
    channel: "stable",
    channel_label: "本地安全版",
    update_disabled: true,
    update_disabled_reason: DISABLED_REASON,
    version_history: ver ? [{ version: ver, ref: "local", current: true }] : [],
  };
}

export function realPath(p) {
  try {
    return fs.realpathSync(p);
  } catch {
    return path.resolve(String(p || ""));
  }
}

export function isLinkSpec(spec) {
  return /^(?:link|file):/i.test(String(spec || "").trim());
}

export function resolveLinkDir(profileDir, spec) {
  const raw = String(spec || "").trim().replace(/^(?:link|file):/i, "");
  if (!raw) return "";
  return path.isAbsolute(raw) ? raw : path.resolve(profileDir, raw);
}

export function findPurgeProfiles() {
  return [];
}

export function profilePluginDir(profileDir) {
  return path.join(profileDir, "node_modules", "dsh-purge");
}

export function safeUpdateRef(ref) {
  const clean = String(ref || "").trim();
  return /^[A-Za-z0-9._/-]+$/.test(clean) && !clean.includes("..") ? clean : "";
}

export function markCurrent() {
  return { ok: true, local: localVersion(), disabled: true };
}

export function lastUpdateResult() {
  return {
    ok: true,
    checked: false,
    updated: false,
    disabled: true,
    local: localVersion(),
    remote: localVersion(),
    message: DISABLED_REASON,
  };
}

export async function checkUpdate() {
  const ver = localVersion();
  return {
    ok: true,
    disabled: true,
    local: ver,
    remote: ver,
    hasUpdate: false,
    message: DISABLED_REASON,
    error: "",
  };
}

export async function applyUpdate() {
  return {
    ok: false,
    disabled: true,
    updated: false,
    restartAfter: false,
    error: DISABLED_REASON,
  };
}

export async function switchChannel() {
  return {
    ok: false,
    disabled: true,
    restartAfter: false,
    error: DISABLED_REASON,
  };
}

export async function switchVersion() {
  return {
    ok: false,
    disabled: true,
    restartAfter: false,
    error: DISABLED_REASON,
  };
}

export async function handleUpdateOp() {
  return {
    ok: false,
    disabled: true,
    updated: false,
    restartAfter: false,
    error: DISABLED_REASON,
  };
}

export async function autoUpdateIfNeeded() {
  return lastUpdateResult();
}
