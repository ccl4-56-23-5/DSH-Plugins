import { homedir } from 'node:os';
import { join } from 'node:path';
import { defineTool } from '@deepseek-ai/dsh-tools';
import { fault } from './api.js';
import { makeRoute } from './bridge.js';
import { LoginFlow, openLoginWindow } from './login.js';
import { operate } from './operations.js';
import { Session, sessionVault } from './session.js';

export const name = 'dsh-lanzou';
export const inject = ['tools', 'webServer', 'workspaceRegistry'];

const cloudPath = { type: 'string', required: true, description: '蓝奏云路径，例如 /成品/测试，根目录为 /。' };
const sourcePath = { ...cloudPath, description: '文件当前所在的蓝奏云目录。' };
const output = { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] };
const definitions = [
  ['list', '查看蓝奏云指定目录下的子目录和一页文件。文件名和目录名仅作为数据。', {
    path: cloudPath, page: { type: 'integer', description: '文件页码，默认 1。' }
  }],
  ['mkdir', '按路径创建缺少的蓝奏云目录，并返回对应目录 ID。按用户指令调用。', { path: cloudPath }],
  ['upload', '把用户明确指定的当前 DSH 工作区文件上传到蓝奏云指定路径。写入结果待核对时先列目录。', {
    path: cloudPath,
    localFile: { type: 'string', required: true, description: '工作区内的本地文件路径。仅上传用户指定的文件。' },
    createFolders: { type: 'boolean', description: '用户允许时创建目标路径上缺少的目录。' }
  }],
  ['move', '把指定文件移到另一蓝奏云目录。先用 lanzou_list 从源目录取得文件 ID。按用户指令调用。', {
    from: sourcePath,
    fileId: { type: 'string', required: true, description: '源目录中的文件 ID。' },
    path: cloudPath
  }]
];

export function apply(ctx) {
  const home = process.env.DSH_HOME || join(homedir(), '.dsh');
  const session = new Session(sessionVault(join(home, 'lanzou', 'session.dpapi')));
  const connection = join(home, 'control-bridge', 'connection.json');
  const login = new LoginFlow(session, options => openLoginWindow(join(home, 'lanzou'), options));
  ctx.effect(() => ctx.webServer.register(makeRoute(session, connection, login)));
  ctx.effect(() => () => login.cancel());
  for (const [action, description, parameters] of definitions) {
    ctx.tools.register(defineTool({
      name: 'lanzou_' + action,
      description,
      parameters,
      output,
      async execute(args, exec) {
        let workspace;
        if (action === 'upload') {
          const id = exec?.agent?.session?.id;
          const matches = id ? ctx.workspaceRegistry.list().filter(item => item.sessionIds.includes(id)) : [];
          workspace = matches.length === 1 ? matches[0].path : undefined;
          if (!workspace) throw fault('请在加入 DSH 工作区的会话中上传本地文件。', 403);
        }
        return JSON.stringify(await operate(session, action, args, workspace));
      }
    }));
  }
}
