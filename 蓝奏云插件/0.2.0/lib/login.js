import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fault, parseCookie } from './api.js';

const helper = fileURLToPath(new URL('./win-login/LanzouLogin.exe', import.meta.url));
export const supportsLoginWindow = process.platform === 'win32' && process.arch === 'x64';
const CANCELLED = '已关闭蓝奏云登录窗口。';

export async function openLoginWindow(directory, { signal, ready }) {
  await mkdir(directory, { recursive: true });
  const profile = await mkdtemp(join(directory, 'webview-'));
  try {
    signal.throwIfAborted();
    return await new Promise((resolve, reject) => {
      const process = spawn(helper, [profile], {
        cwd: dirname(helper), stdio: ['ignore', 'pipe', 'ignore'], signal
      });
      let pending = '';
      let cookie;
      const timeout = setTimeout(() => {
        process.kill();
        reject(fault('蓝奏云登录窗口已超时，请重新打开。', 408));
      }, 10 * 60 * 1000);
      const invalid = () => {
        process.kill();
        clearTimeout(timeout);
        reject(fault('蓝奏云登录窗口未返回有效会话。', 502));
      };
      process.stdout.setEncoding('utf8').on('data', data => {
        pending += data;
        if (pending.length > 9000) return invalid();
        const lines = pending.split('\n');
        pending = lines.pop();
        for (const raw of lines) {
          const line = raw.trimEnd();
          if (line === 'ready') ready();
          else if (line.startsWith('session ') && !cookie) {
            try { cookie = parseCookie(line.slice(8)).header; }
            catch { return invalid(); }
          } else return invalid();
        }
      });
      process.once('error', () => {
        clearTimeout(timeout);
        reject(signal.aborted ? fault(CANCELLED, 409) :
          fault('无法启动蓝奏云登录窗口。请检查 Microsoft Edge WebView2 运行时。', 503));
      });
      process.once('close', code => {
        clearTimeout(timeout);
        if (signal.aborted || code === 2) reject(fault(CANCELLED, 409));
        else if (code === 0 && cookie && !pending) resolve(cookie);
        else reject(fault('无法完成蓝奏云网页登录。请检查网络和 WebView2 运行时后重试。', 502));
      });
    });
  } finally {
    // Only the private profile created for this invocation is removed.
    await rm(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 125 }).catch(() => {});
  }
}

export class LoginFlow {
  #session;
  #open;
  #controller;
  #state = { phase: 'idle' };
  supported;

  constructor(session, open, supported = supportsLoginWindow) {
    this.#session = session;
    this.#open = open;
    this.supported = supported;
  }

  state() { return this.#state; }

  start() {
    if (!this.supported) throw fault('此系统不支持蓝奏云独立登录窗口。', 501);
    if (this.#controller) return this.#state;
    const controller = new AbortController();
    this.#controller = controller;
    this.#state = { phase: 'opening' };
    const ready = () => {
      if (!controller.signal.aborted) this.#state = { phase: 'waiting' };
    };
    void this.#finish(controller, ready);
    return this.#state;
  }

  async #finish(controller, ready) {
    try {
      const cookie = await this.#open({ ready, signal: controller.signal });
      controller.signal.throwIfAborted();
      this.#state = { phase: 'verifying' };
      await this.#session.connect(cookie);
      this.#state = { phase: 'connected' };
    } catch (error) {
      this.#state = controller.signal.aborted || error.message === CANCELLED
        ? { phase: 'cancelled' }
        : { phase: 'error', message: error.status ? error.message : '蓝奏云网页登录失败，请重试。' };
    } finally {
      this.#controller = undefined;
    }
  }

  cancel() {
    if (this.#controller && this.#state.phase !== 'verifying') {
      this.#controller.abort();
      this.#state = { phase: 'cancelling' };
    }
    return this.#state;
  }
}
