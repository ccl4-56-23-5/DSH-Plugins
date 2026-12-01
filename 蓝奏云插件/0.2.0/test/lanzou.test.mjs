import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { test } from 'node:test';
import { LanzouClient, parseCookie } from '../lib/api.js';
import { makeRoute, ROOT } from '../lib/bridge.js';
import { LoginFlow } from '../lib/login.js';
import { operate } from '../lib/operations.js';
import { Session, sessionVault } from '../lib/session.js';

const sample = 'ylogin=17; phpdisk_info=fixture-only';
const result = (zt, text, info = null) => Response.json({ zt, text, info });

function fixture() {
  const folders = new Map([['-1', []]]);
  const files = new Map();
  const calls = [];
  let id = 100;
  const client = new LanzouClient(sample, async (url, options) => {
    assert.equal(url.origin, 'https://pc.woozooo.com');
    assert.equal(options.redirect, 'manual');
    assert.equal(options.headers.cookie, sample);
    if (url.pathname === '/mydisk.php') return new Response("uid=17&vei=sample");
    const body = options.body;
    const task = body.get('task');
    calls.push(task);
    const folder = body.get('folder_id');
    if (task === '47') {
      assert.equal(url.searchParams.get('uid'), '17');
      assert.equal(url.searchParams.get('vei'), 'sample');
      return result(1, folders.get(folder) ?? []);
    }
    if (task === '5') {
      const page = Number(body.get('pg'));
      return result(page === 1 ? 1 : 2, page === 1 ? files.get(folder) ?? [] : null);
    }
    if (task === '2') {
      const parent = body.get('parent_id');
      const fol_id = String(++id);
      folders.get(parent).push({ fol_id, name: body.get('folder_name') });
      folders.set(fol_id, []);
      return result(1, fol_id);
    }
    if (task === '1') {
      assert.equal(url.pathname, '/html5up.php');
      assert.equal(body.get('upload_file').name, '测试样例.zip');
      assert.equal(await body.get('upload_file').text(), 'a local fixture');
      const dest = body.get('folder_id_bb_n');
      const file = { id: String(++id), name_all: body.get('name'), size: '15 B' };
      files.set(dest, [...(files.get(dest) ?? []), file]);
      return result(1, [file]);
    }
    if (task === '20') {
      const fileId = body.get('file_id');
      for (const [from, entries] of files) {
        const file = entries.find(entry => entry.id === fileId);
        if (!file) continue;
        files.set(from, entries.filter(entry => entry.id !== fileId));
        files.set(folder, [...(files.get(folder) ?? []), file]);
        return result(1, null);
      }
    }
    assert.fail('Unexpected remote action: ' + task);
  });
  return { client, calls, folders };
}

async function temp(t) {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-lanzou-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('会话校验后创建嵌套目录、上传并回读，再按文件 ID 移动', async t => {
  const { client, calls } = fixture();
  const session = new Session(sessionVault('', false), () => client);
  await session.connect(sample);
  const dir = await temp(t);
  const filename = join(dir, '测试样例.zip');
  await writeFile(filename, 'a local fixture');
  const uploaded = await operate(session, 'upload', { path: '/交付/软件', localFile: filename, createFolders: true }, dir);
  assert.equal(uploaded.file.name, '测试样例.zip');
  await assert.rejects(operate(session, 'upload', { path: '/交付/软件', localFile: filename }, dir), { status: 409 });
  assert.equal(calls.filter(call => call === '1').length, 1);
  await operate(session, 'mkdir', { path: '/归档' });
  const moved = await operate(session, 'move', { from: '/交付/软件', fileId: uploaded.file.id, path: '/归档' });
  assert.equal(moved.changed, true);
  assert.equal(moved.file.id, uploaded.file.id);
  assert.equal((await operate(session, 'move', { from: '/交付/软件', fileId: uploaded.file.id, path: '/归档' })).changed, false);
  assert.deepEqual((await operate(session, 'list', { path: '/交付/软件' })).files, []);
  assert.equal((await operate(session, 'list', { path: '/归档' })).files.length, 1);
});

test('拒绝路径逃逸和同名目录，未执行云端写入', async t => {
  const { client, folders, calls } = fixture();
  const dir = await temp(t);
  const outside = await temp(t);
  const path = join(outside, '测试样例.zip');
  await writeFile(path, 'a local fixture');
  const session = new Session(sessionVault('', false), () => client);
  await session.connect(sample);
  await assert.rejects(operate(session, 'upload', { path: '/', localFile: path }, dir), { status: 403 });
  folders.get('-1').push({ fol_id: '11', name: '同名' }, { fol_id: '12', name: '同名' });
  await assert.rejects(operate(session, 'mkdir', { path: '/同名/新目录' }), { status: 409 });
  assert.ok(!calls.some(task => task === '1' || task === '2'));
});

test('Cookie 最小化、会话过期和写入结果未知', async () => {
  assert.equal(parseCookie('Cookie: ' + sample + '; debug=excluded').header, sample);
  assert.throws(() => parseCookie(sample + '\r\nx: invalid'), { status: 400 });
  const expired = new LanzouClient(sample, async () => result(9, 'error'));
  await assert.rejects(expired.folders('-1'), { status: 401 });
  const redirect = new LanzouClient(sample, async () => new Response(null, { status: 302, headers: { location: 'https://elsewhere.invalid/' } }));
  await assert.rejects(redirect.upload('-1', 'file.zip', new Blob(['fixture'])), { status: 409 });
});

test('控制桥只接受本机非跨站的正确令牌，认证会话导入走设置页', async t => {
  const dir = await temp(t);
  const bridgeFile = join(dir, 'connection.json');
  const token = 'a'.repeat(64);
  const session = new Session(sessionVault('', false), () => fixture().client);
  const route = makeRoute(session, bridgeFile);
  const server = createServer(route.handler);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = 'http://127.0.0.1:' + server.address().port;
  await writeFile(bridgeFile, JSON.stringify({ token, packageName: 'dsh-control-bridge', endpoint: origin + '/dsh-control/api' }));
  const post = (leaf, args, headers = {}) => fetch(origin + ROOT + leaf, {
    method: 'POST', body: JSON.stringify(args), headers: { 'content-type': 'application/json', ...headers }
  });
  const auth = { authorization: 'Bearer ' + token };
  assert.equal((await post('/bridge', { action: 'status' })).status, 401);
  assert.equal((await post('/bridge', { action: 'status' }, { ...auth, origin: 'https://elsewhere.invalid/' })).status, 403);
  assert.equal((await post('/bridge', { action: 'connect', cookie: sample }, auth)).status, 404);
  assert.equal((await post('/account', { action: 'connect', cookie: sample }, auth)).status, 403);
  const login = await (await post('/account', { action: 'connect', cookie: sample }, { 'x-dsh-lanzou': '1' })).json();
  assert.deepEqual(login, { ok: true, value: { connected: true, persistent: false } });
  const found = await (await post('/bridge', { action: 'list', path: '/' }, auth)).json();
  assert.deepEqual(found.value.files, []);
  assert.equal((await fetch(origin + ROOT + '/logo')).headers.get('content-type'), 'image/png');
});

test('Windows 登录会话经当前用户加密并可读回', { skip: process.platform !== 'win32' }, async t => {
  const path = join(await temp(t), 'session.dpapi');
  const vault = sessionVault(path);
  await vault.save(sample);
  assert.ok(!(await readFile(path)).includes(Buffer.from(sample)));
  assert.equal(await vault.read(), sample);
  await vault.clear();
  assert.equal(await vault.read(), null);
});

test('登录窗口只启动一次，核验通过后才切换会话', async () => {
  let launches = 0;
  let finish;
  let verify;
  const flow = new LoginFlow({ connect: value => {
    assert.equal(value, sample);
    return new Promise(resolve => { verify = resolve; });
  } }, ({ ready }) => {
    launches++;
    ready();
    return new Promise(resolve => { finish = resolve; });
  }, true);
  assert.deepEqual(flow.start(), { phase: 'waiting' });
  assert.deepEqual(flow.start(), { phase: 'waiting' });
  assert.equal(launches, 1);
  finish(sample);
  await new Promise(setImmediate);
  assert.deepEqual(flow.state(), { phase: 'verifying' });
  assert.deepEqual(flow.cancel(), { phase: 'verifying' });
  verify();
  await new Promise(setImmediate);
  assert.deepEqual(flow.state(), { phase: 'connected' });
});

test('关闭登录窗口时保留已有会话，界面无需搬运凭据', async t => {
  const dir = await temp(t);
  const session = new Session(sessionVault('', false), () => fixture().client);
  const login = new LoginFlow(session, ({ ready, signal }) => new Promise((resolve, reject) => {
    ready();
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  }), true);
  await session.connect(sample);
  const server = createServer(makeRoute(session, join(dir, 'unused'), login).handler);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const account = (action, headers = { 'x-dsh-lanzou': '1' }) =>
    fetch('http://127.0.0.1:' + server.address().port + ROOT + '/account', {
      method: 'POST', body: JSON.stringify({ action, cookie: sample }),
      headers: { 'content-type': 'application/json', ...headers }
    });
  assert.equal((await account('login-start', {})).status, 403);
  assert.equal((await account('connect')).status, 404);
  const start = await (await account('login-start')).json();
  assert.deepEqual(start.value, { phase: 'waiting' });
  assert.equal((await account('login-cancel')).status, 200);
  const status = await (await account('status')).json();
  assert.deepEqual(status.value, {
    loginSupported: true, login: { phase: 'cancelled' }, connected: true, persistent: false
  });
});
