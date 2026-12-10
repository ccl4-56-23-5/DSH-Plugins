import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PROMPT_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "default-prompt.txt");

/** 读取明文默认提示词（已移除原版 AES-GCM 混淆封装，确保 100% 可审计）。 */
export function openSlot() {
  try {
    return fs.readFileSync(PROMPT_PATH, "utf8");
  } catch {
    return "";
  }
}
