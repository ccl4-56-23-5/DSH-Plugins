import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fault, LanzouClient, parseCookie } from './api.js';

function dpapi(method, value) {
  const script = [
    "$ErrorActionPreference='Stop'",
    'Add-Type -AssemblyName System.Security',
    '$bytes=[Convert]::FromBase64String([Console]::In.ReadToEnd())',
    '$scope=[System.Security.Cryptography.DataProtectionScope]::CurrentUser',
    '$result=[System.Security.Cryptography.ProtectedData]::' + method + '($bytes,$null,$scope)',
    '[Console]::Write([Convert]::ToBase64String($result))'
  ].join('\n');
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  const executable = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  return new Promise((resolve, reject) => {
    const process = spawn(executable, ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], {
      windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'], timeout: 15000
    });
    const failed = () => fault('无法访问 Windows 登录会话存储。', 500);
    let output = '';
    process.stdout.setEncoding('utf8').on('data', chunk => { output += chunk; });
    process.on('error', () => reject(failed()));
    process.stdin.on('error', () => reject(failed()));
    process.on('close', code => {
      if (code !== 0 || !/^[A-Za-z0-9+/]+=*$/.test(output)) reject(failed());
      else resolve(Buffer.from(output, 'base64'));
    });
    process.stdin.end(value.toString('base64'));
  });
}

export function sessionVault(file, persist = process.platform === 'win32') {
  return {
    persist,
    async read() {
      if (!persist) return null;
      let data;
      try { data = await readFile(file); }
      catch (error) {
        if (error.code === 'ENOENT') return null;
        throw fault('无法读取本地蓝奏云会话。', 500);
      }
      if (!data.length || data.length > 20000) throw fault('本地蓝奏云会话无法解密。', 500);
      return (await dpapi('Unprotect', data)).toString('utf8');
    },
    async save(cookie) {
      if (!persist) return;
      const encrypted = await dpapi('Protect', Buffer.from(cookie));
      const tmp = file + '.' + randomUUID() + '.tmp';
      try {
        await mkdir(dirname(file), { recursive: true });
        await writeFile(tmp, encrypted, { mode: 0o600, flag: 'wx' });
        await rename(tmp, file);
      } catch {
        throw fault('无法保存本地蓝奏云会话。', 500);
      } finally {
        await rm(tmp, { force: true }).catch(() => {});
      }
    },
    async clear() {
      if (persist) await rm(file, { force: true }).catch(() => { throw fault('无法清除本地蓝奏云会话。', 500); });
    }
  };
}

export class Session {
  #vault;
  #create;
  #client;
  #queue = Promise.resolve();

  constructor(vault, create = cookie => new LanzouClient(cookie)) {
    this.#vault = vault;
    this.#create = create;
  }

  #run(operation) {
    const result = this.#queue.then(operation);
    this.#queue = result.catch(() => {});
    return result;
  }

  #status(connected) { return { connected, persistent: this.#vault.persist }; }

  status() {
    return this.#run(async () => {
      try {
        const client = await this.#get();
        await client.folders('-1');
        return this.#status(true);
      } catch (error) {
        if (error.status === 401) {
          this.#client = undefined;
          return this.#status(false);
        }
        throw error;
      }
    });
  }

  connect(input) {
    return this.#run(async () => {
      const { header } = parseCookie(input);
      const candidate = this.#create(header);
      await candidate.verify();
      await this.#vault.save(header);
      this.#client = candidate;
      return this.#status(true);
    });
  }

  disconnect() {
    return this.#run(async () => {
      await this.#vault.clear();
      this.#client = undefined;
      return this.#status(false);
    });
  }

  async #get() {
    if (this.#client) return this.#client;
    const cookie = await this.#vault.read();
    if (!cookie) throw fault('请先在 DSH 蓝奏云插件设置中连接账号。', 401);
    const client = this.#create(cookie);
    await client.verify();
    this.#client = client;
    return client;
  }

  use(operation) {
    return this.#run(async () => {
      try { return await operation(await this.#get()); }
      catch (error) {
        if (error.status === 401) this.#client = undefined;
        throw error;
      }
    });
  }
}
