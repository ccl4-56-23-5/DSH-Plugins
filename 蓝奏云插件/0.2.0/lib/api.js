const ORIGIN = 'https://pc.woozooo.com';
const DISK = '/mydisk.php';
const ROOT = '-1';

export function fault(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

export function parseCookie(input) {
  if (typeof input !== 'string' || input.length > 8192 || /[\r\n]/.test(input)) {
    throw fault('请粘贴蓝奏云管理页的单行 Cookie 请求头。');
  }
  const values = new Map();
  for (const segment of input.trim().replace(/^cookie:\s*/i, '').split(';')) {
    const equals = segment.indexOf('=');
    if (equals < 0) continue;
    const name = segment.slice(0, equals).trim();
    const value = segment.slice(equals + 1).trim();
    if (!['ylogin', 'phpdisk_info', 'PHPSESSID', 'acw_sc__v2'].includes(name)) continue;
    if (!/^[\x21\x23-\x2B\x2D-\x3A\x3C-\x5B\x5D-\x7E]+$/.test(value) || values.has(name)) {
      throw fault('Cookie 格式不正确，请重新从蓝奏云管理页复制。');
    }
    values.set(name, value);
  }
  if (!values.has('ylogin') || !values.has('phpdisk_info')) {
    throw fault('Cookie 需要包含 ylogin 和 phpdisk_info。');
  }
  return {
    header: [...values].map(([name, value]) => name + '=' + value).join('; '),
    uid: /^\d+$/.test(values.get('ylogin')) ? values.get('ylogin') : ''
  };
}

export function remoteId(value, allowRoot = false) {
  const id = typeof value === 'string' || Number.isSafeInteger(value) ? String(value) : '';
  if (allowRoot && id === ROOT || /^[1-9]\d{0,19}$/.test(id)) return id;
  throw fault('文件或目录 ID 无效。');
}

function decodedName(name) {
  const entities = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' };
  return name.replace(/&(amp|quot|apos|lt|gt|#39);/g, (_, key) => key === '#39' ? "'" : entities[key]);
}

function item(entry, folder) {
  const id = entry?.[folder ? 'fol_id' : 'id'];
  const name = folder ? entry?.name : entry?.name_all ?? entry?.name;
  if (typeof name !== 'string' || !name || !/^[1-9]\d{0,19}$/.test(String(id))) {
    throw fault('蓝奏云返回的目录或文件条目无法识别。', 502);
  }
  return { id: remoteId(id), name: decodedName(name), ...(!folder && typeof entry.size === 'string' ? { size: entry.size } : {}) };
}

export class LanzouClient {
  #fetch;
  #cookie;
  #uid;
  #vei = '';

  constructor(cookie, fetchImpl = fetch) {
    this.#fetch = fetchImpl;
    const { header, uid } = parseCookie(cookie);
    this.#cookie = header;
    this.#uid = uid;
  }

  async #request(path, { body, query, write = false, html = false, timeout = 15000 } = {}) {
    const url = new URL(path, ORIGIN);
    if (query) url.search = new URLSearchParams(query);
    const uncertain = () => fault('蓝奏云写入结果待核对。请先查看目标目录，再决定是否重试。', 409);
    let reply;
    try {
      const response = await this.#fetch(url, {
        method: body ? 'POST' : 'GET',
        body,
        headers: {
          accept: html ? 'text/html' : 'application/json, text/javascript, */*; q=0.01',
          cookie: this.#cookie,
          referer: ORIGIN + DISK,
          ...(body ? { origin: ORIGIN, 'x-requested-with': 'XMLHttpRequest' } : {})
        },
        redirect: 'manual',
        signal: AbortSignal.timeout(timeout)
      });
      if ([401, 403].includes(response.status) || /\/(?:acc|account)\.php\b/.test(response.headers.get('location') ?? '')) {
        await response.body?.cancel();
        throw fault('蓝奏云登录已失效或需要网页验证。请在插件设置中重新登录。', 401);
      }
      if (!response.ok) {
        await response.body?.cancel();
        throw fault('蓝奏云请求失败。', 502);
      }
      const raw = await response.text();
      if (html) return raw;
      reply = JSON.parse(raw.replace(/^\uFEFF/, '').trim());
      if (!reply || typeof reply !== 'object' || !/^\d+$/.test(String(reply.zt))) throw fault('蓝奏云响应格式无法识别。', 502);
    } catch (error) {
      if (error.status === 401) throw error;
      throw write ? uncertain() : fault('暂时无法读取蓝奏云，请检查网络或重新登录后验证。', 502);
    }
    if (Number(reply.zt) === 9) throw fault('蓝奏云登录已失效，请在插件设置中重新登录。', 401);
    return reply;
  }

  async verify() {
    const html = await this.#request(DISK, { query: { item: 'files', action: 'index' }, html: true });
    if (/网盘用户登录|退出中\.\.\./.test(html) && !/\bdoupload\.php\b/.test(html)) {
      throw fault('蓝奏云登录已失效，请在插件设置中重新登录。', 401);
    }
    this.#uid = html.match(/\buid=(\d+)(?=[^0-9]|$)/)?.[1] ?? this.#uid;
    this.#vei = html.match(/['"]?vei['"]?\s*:\s*['"]([\w-]{1,200})['"]/)?.[1]
      ?? html.match(/[?&]vei=([\w-]{1,200})/)?.[1] ?? '';
    await this.folders(ROOT);
  }

  #operation(params, write = false) {
    const query = {};
    if (this.#uid) query.uid = this.#uid;
    if (this.#vei) query.vei = this.#vei;
    return this.#request('/doupload.php', { query, body: new URLSearchParams(params), write });
  }

  #rows(reply, folder) {
    const code = Number(reply.zt);
    if (![1, 2].includes(code)) throw fault('蓝奏云拒绝列出该目录。', 422);
    if (Array.isArray(reply.text)) return reply.text.map(value => item(value, folder));
    if (folder && Array.isArray(reply.info) && reply.info.length && reply.info.every(entry => entry?.fol_id)) {
      return reply.info.map(value => item(value, folder));
    }
    if (reply.text == null || reply.text === '' || String(reply.text) === '0') return [];
    throw fault('蓝奏云目录响应格式无法识别。', 502);
  }

  async folders(folderId) {
    return this.#rows(await this.#operation({ task: 47, folder_id: remoteId(folderId, true) }), true);
  }

  async files(folderId, page) {
    return this.#rows(await this.#operation({ task: 5, folder_id: remoteId(folderId, true), pg: page }), false);
  }

  async mkdir(parent, name) {
    const result = await this.#operation({ task: 2, parent_id: parent, folder_name: name, folder_description: '' }, true);
    if (Number(result.zt) !== 1) throw fault('蓝奏云拒绝创建该目录。', 422);
  }

  async move(fileId, folderId) {
    const result = await this.#operation({ task: 20, file_id: fileId, folder_id: folderId }, true);
    if (Number(result.zt) !== 1) throw fault('蓝奏云拒绝移动该文件。', 422);
  }

  async upload(folderId, filename, blob) {
    const form = new FormData();
    for (const [key, value] of Object.entries({ task: '1', vie: '2', ve: '2', id: 'WU_FILE_0', name: filename, folder_id_bb_n: folderId })) {
      form.set(key, value);
    }
    form.set('upload_file', blob, filename);
    const result = await this.#request('/html5up.php', { body: form, write: true, timeout: 120000 });
    if (Number(result.zt) !== 1) {
      throw fault('蓝奏云拒绝上传。请检查当前账号的文件格式、单文件大小和配额。', 422);
    }
    try { return item(result.text?.[0], false); }
    catch { return null; }
  }
}
