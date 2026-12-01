import { timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fault } from './api.js';
import { operate } from './operations.js';

export const ROOT = '/dsh-lanzou/api';

export async function readBridge(file) {
  try {
    const config = JSON.parse(await readFile(file, 'utf8'));
    const url = new URL(config.endpoint);
    if (config.packageName !== 'dsh-control-bridge' || url.protocol !== 'http:' ||
      url.hostname !== '127.0.0.1' || !url.port || url.username || url.password || url.search || url.hash ||
      url.pathname !== '/dsh-control/api' || !/^[0-9a-f]{64}$/.test(config.token)) throw new Error();
    return { url, token: config.token };
  } catch {
    throw fault('DSH Control Bridge 未连接。请启动 DSH 和控制桥。', 503);
  }
}

function local(req) {
  if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket?.remoteAddress)) return false;
  try {
    const url = new URL('http://' + req.headers.host);
    return ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) &&
      req.headers['sec-fetch-site'] !== 'cross-site' &&
      ['origin', 'referer'].every(key => !req.headers[key] || new URL(req.headers[key]).host === url.host);
  } catch {
    return false;
  }
}

async function json(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw fault('需要 JSON 请求。', 415);
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > 16384) {
      req.resume();
      throw fault('请求过长。', 413);
    }
    chunks.push(chunk);
  }
  try {
    const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error();
    return data;
  } catch { throw fault('JSON 请求格式无效。'); }
}

export function makeRoute(session, bridgeFile, login) {
  const logo = new URL('./assets/logo.png', import.meta.url);
  return {
    kind: 'prefix',
    path: ROOT,
    auth: ({ url }) => url.pathname === ROOT + '/bridge' ? 'anonymous' : 'required',
    async handler(req, res) {
      const send = (code, value) => {
        res.statusCode = code;
        res.setHeader('content-type', 'application/json; charset=utf-8');
        res.end(JSON.stringify(value));
      };
      res.setHeader('cache-control', 'no-store');
      res.setHeader('x-content-type-options', 'nosniff');
      try {
        if (!local(req)) throw fault('仅允许本机同源连接。', 403);
        const path = new URL(req.url, 'http://localhost').pathname;
        if (path === ROOT + '/logo' && req.method === 'GET') {
          const bytes = await readFile(logo);
          res.setHeader('content-type', 'image/png');
          res.end(bytes);
          return;
        }
        if (req.method !== 'POST') throw fault('需要 POST 请求。', 405);
        let value;
        if (path === ROOT + '/bridge') {
          const bridge = await readBridge(bridgeFile);
          const got = Buffer.from(req.headers.authorization ?? '');
          const expected = Buffer.from('Bearer ' + bridge.token);
          if (got.length !== expected.length || !timingSafeEqual(got, expected)) {
            throw fault('控制桥授权无效。', 401);
          }
          const { action, ...args } = await json(req);
          value = action === 'status' ? await session.status() : await operate(session, action, args);
        } else if (path === ROOT + '/account') {
          if (req.headers['x-dsh-lanzou'] !== '1') throw fault('需要 DSH 插件设置页请求。', 403);
          const { action, cookie } = await json(req);
          if (action === 'connect' && !login?.supported) value = await session.connect(cookie);
          else if (action === 'status') {
            const options = { loginSupported: login?.supported ?? false, login: login?.state() };
            try { value = { ...options, ...await session.status() }; }
            catch (error) {
              value = { ...options, connected: null, message: error.status ? error.message : '无法核对蓝奏云登录状态。' };
            }
          } else if (action === 'disconnect') {
            login?.cancel();
            value = await session.disconnect();
          }
          else if (action === 'login-start' && login) value = login.start();
          else if (action === 'login-state' && login) value = login.state();
          else if (action === 'login-cancel' && login) value = login.cancel();
          else throw fault('账户操作不存在。', 404);
        } else throw fault('接口不存在。', 404);
        send(200, { ok: true, value });
      } catch (error) {
        if (!req.complete) req.resume();
        send(error.status ?? 500, { ok: false, error: error.status ? error.message : 'DSH 蓝奏云请求失败。' });
      }
    }
  };
}
