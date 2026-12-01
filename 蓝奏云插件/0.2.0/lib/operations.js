import { openAsBlob } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { basename, isAbsolute, relative, resolve, sep } from 'node:path';
import { fault, remoteId } from './api.js';

export const ACTIONS = ['list', 'mkdir', 'upload', 'move'];
const ROOT = '-1';

function parts(path) {
  if (typeof path !== 'string' || !path.startsWith('/') || path.length > 1024) {
    throw fault('蓝奏云目录须使用 / 开头的路径，例如 /软件/测试。');
  }
  if (path === '/') return [];
  const names = path.split('/').slice(1);
  if (names.length > 10 || names.some(name => !name || name !== name.trim() ||
    name.length > 150 || name === '.' || name === '..' || /[\\\u0000-\u001F\u007F]/.test(name))) {
    throw fault('蓝奏云目录路径含有无效的名称或层级。');
  }
  return names;
}

function unique(entries, name) {
  const matches = entries.filter(entry => entry.name === name);
  if (matches.length > 1) throw fault('蓝奏云目录中存在多个同名文件夹，请先在官网区分。', 409);
  return matches[0];
}

async function folder(client, names, create = false) {
  let id = ROOT;
  for (const name of names) {
    let target = unique(await client.folders(id), name);
    if (!target && create) {
      await client.mkdir(id, name);
      try { target = unique(await client.folders(id), name); }
      catch { throw fault('目录已提交创建，结果待核对。请先查看父目录。', 409); }
      if (!target) throw fault('目录已提交创建，结果待核对。请先查看父目录。', 409);
    }
    if (!target) throw fault('云端目录不存在。可先创建目录，再上传或移动文件。', 404);
    id = target.id;
  }
  return id;
}

async function localFile(path, workspace) {
  if (typeof path !== 'string' || !path || path.includes('\0') ||
    (process.platform === 'win32' && /^[/\\]{2}/.test(path)) ||
    (!workspace && !isAbsolute(path))) throw fault('请指定有效的本地文件路径。');
  let file;
  let metadata;
  try {
    file = await realpath(workspace ? resolve(workspace, path) : path);
    if (workspace) {
      const inside = relative(await realpath(workspace), file);
      if (!inside || inside === '..' || inside.startsWith('..' + sep) || isAbsolute(inside)) {
        throw fault('DSH 只能上传当前会话所在工作区内的文件。', 403);
      }
    }
    if (process.platform === 'win32' && (!/^[a-z]:\\/i.test(file) || file.slice(2).includes(':'))) {
      throw fault('请选用普通本地文件。');
    }
    metadata = await stat(file);
  } catch (error) {
    if (error.status) throw error;
    throw fault('无法读取指定的本地文件。', 404);
  }
  if (!metadata.isFile() || !metadata.size) throw fault('请选择非空的普通文件。');
  const name = basename(path);
  if (/[\\\u0000-\u001F\u007F]/.test(name)) throw fault('文件名包含无法上传的字符。');
  let blob;
  try { blob = await openAsBlob(file, { type: 'application/octet-stream' }); }
  catch { throw fault('无法打开指定的本地文件。', 404); }
  return { name, blob };
}

async function searchFiles(client, id, match) {
  const seen = new Set();
  for (let page = 1; page <= 100; page++) {
    const items = await client.files(id, page);
    const found = items.find(match);
    if (found) return found;
    if (!items.length) return undefined;
    if (items.some(entry => seen.has(entry.id))) break;
    items.forEach(entry => seen.add(entry.id));
  }
  throw fault('无法完整核对目录中的文件。请先用 list 查看目录。', 409);
}

async function verifyFile(client, id, match) {
  try {
    const result = await searchFiles(client, id, match);
    if (result) return result;
  } catch {}
  throw fault('蓝奏云已接受写入，暂未在目标目录核对到文件。请先刷新目录。', 409);
}

export async function operate(session, action, args = {}, workspace) {
  if (!ACTIONS.includes(action)) throw fault('蓝奏云操作不存在。', 404);
  const names = parts(args.path);
  const local = action === 'upload' ? await localFile(args.localFile, workspace) : undefined;
  const from = action === 'move' ? parts(args.from) : undefined;
  const fileId = action === 'move' ? remoteId(args.fileId) : undefined;
  const page = args.page ?? 1;
  if (action === 'list' && (!Number.isSafeInteger(page) || page < 1 || page > 1000)) {
    throw fault('页码必须是 1 至 1000 的整数。');
  }
  return session.use(async client => {
    if (action === 'move') {
      const toId = await folder(client, names);
      const matchId = entry => entry.id === fileId;
      const already = await searchFiles(client, toId, matchId);
      if (already) return { path: args.path, folderId: toId, file: already, changed: false };
      const fromId = await folder(client, from);
      const source = await searchFiles(client, fromId, matchId);
      if (!source) throw fault('源目录中找不到指定文件 ID。', 404);
      if (await searchFiles(client, toId, entry => entry.name === source.name)) {
        throw fault('目标目录已有同名文件。', 409);
      }
      await client.move(fileId, toId);
      const moved = await verifyFile(client, toId, matchId);
      return { path: args.path, folderId: toId, file: moved, changed: true };
    }

    const id = await folder(client, names, action === 'mkdir' || action === 'upload' && args.createFolders === true);
    const destination = { path: args.path, folderId: id };
    if (action === 'mkdir') return destination;
    if (action === 'list') {
      return { ...destination, page, folders: await client.folders(id), files: await client.files(id, page) };
    }
    const matchName = entry => entry.name === local.name;
    if (await searchFiles(client, id, matchName)) throw fault('目标目录已有同名文件。', 409);
    const response = await client.upload(id, local.name, local.blob);
    const uploaded = await verifyFile(client, id, response ? entry => entry.id === response.id : matchName);
    return { ...destination, file: uploaded };
  });
}
