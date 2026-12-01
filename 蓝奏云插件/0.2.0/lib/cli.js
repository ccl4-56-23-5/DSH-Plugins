import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { readBridge, ROOT } from './bridge.js';

const help = [
  'node lib/cli.js status',
  'node lib/cli.js list <蓝奏云目录> [页码]',
  'node lib/cli.js mkdir <蓝奏云目录>',
  'node lib/cli.js upload <本地文件> <蓝奏云目录> [--mkdir]',
  'node lib/cli.js move <源目录> <文件ID> <目标目录>'
].join('\n');

function parse([action, ...args]) {
  if (action === 'status' && args.length === 0) return { action };
  if (action === 'list' && [1, 2].includes(args.length) && (!args[1] || /^\d+$/.test(args[1]))) {
    return { action, path: args[0], ...(args[1] ? { page: Number(args[1]) } : {}) };
  }
  if (action === 'mkdir' && args.length === 1) return { action, path: args[0] };
  if (action === 'upload' && (args.length === 2 || args.length === 3 && args[2] === '--mkdir')) {
    return { action, localFile: resolve(args[0]), path: args[1], createFolders: args[2] === '--mkdir' };
  }
  if (action === 'move' && args.length === 3) return { action, from: args[0], fileId: args[1], path: args[2] };
  throw new Error(help);
}

async function main(argv) {
  if (!argv.length || ['--help', '-h'].includes(argv[0])) {
    console.log(help);
    return;
  }
  const body = parse(argv);
  const home = process.env.DSH_HOME || join(homedir(), '.dsh');
  const { url, token } = await readBridge(join(home, 'control-bridge', 'connection.json'));
  let response;
  try {
    response = await fetch(new URL(ROOT + '/bridge', url), {
      method: 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(180000)
    });
  } catch {
    throw new Error('无法取得 DSH 蓝奏云回执。若刚执行写入，请先列出目标目录核对。');
  }
  let reply;
  try { reply = await response.json(); }
  catch { throw new Error('DSH 蓝奏云插件未加载或未返回有效回执。'); }
  if (!response.ok || !reply.ok) throw new Error(typeof reply.error === 'string' ? reply.error : 'DSH 蓝奏云请求失败。');
  console.log(JSON.stringify(reply.value, null, 2));
}

main(process.argv.slice(2)).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
