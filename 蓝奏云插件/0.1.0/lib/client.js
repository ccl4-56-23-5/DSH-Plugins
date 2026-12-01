window.__ModuleLoader__.load({ id: 'dsh-lanzou', factory: require => {
  const React = require('react');
  const h = React.createElement;
  const root = 'dsh-lanzou/api/';

  async function request(action, cookie, signal) {
    const response = await fetch(root + 'account', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-dsh-lanzou': '1' },
      body: JSON.stringify({ action, cookie }),
      signal
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.ok) throw new Error(result.error || '无法连接 DSH 蓝奏云服务。');
    return result.value;
  }

  function Panel() {
    const field = React.useRef(null);
    const id = React.useId();
    const [status, setStatus] = React.useState(null);
    const [busy, setBusy] = React.useState('status');
    const [notice, setNotice] = React.useState('');

    React.useEffect(() => {
      const controller = new AbortController();
      request('status', undefined, controller.signal).then(setStatus).catch(error => {
        if (!controller.signal.aborted) setNotice(error.message);
      }).finally(() => {
        if (!controller.signal.aborted) setBusy('');
      });
      return () => controller.abort();
    }, []);

    async function run(action) {
      if (busy) return;
      const cookie = action === 'connect' ? field.current.value.trim() : undefined;
      if (action === 'connect') field.current.value = '';
      setBusy(action);
      setNotice('');
      try {
        const updated = await request(action, cookie);
        setStatus(updated);
        if (action === 'connect') setNotice('已验证蓝奏云会话。');
        if (action === 'disconnect') setNotice('已清除 DSH 中的蓝奏云会话。');
      } catch (error) {
        setNotice(error.message);
      } finally {
        setBusy('');
      }
    }

    const summary = busy === 'status' ? '正在检查会话…' :
      busy === 'connect' ? '正在验证蓝奏云会话…' :
        busy === 'disconnect' ? '正在断开连接…' :
          notice || (status?.connected ? '已连接蓝奏云。' : '等待连接蓝奏云。');
    return h('section', { 'data-dsh-lanzou': 'panel', style: { padding: 18, maxWidth: 570 } },
      h('div', { style: { display: 'flex', alignItems: 'center', gap: 14 } },
        h('img', { src: root + 'logo', alt: '', width: 60, height: 60 }),
        h('h3', null, '蓝奏云')
      ),
      h('p', { role: 'status' }, summary),
      h('form', { onSubmit: event => { event.preventDefault(); void run('connect'); } },
        h('p', { id: id + '-hint' },
          h('a', { href: 'https://pc.woozooo.com/mydisk.php', target: '_blank', rel: 'noopener noreferrer' }, '在蓝奏云官网登录'),
          '。登录后刷新文件管理页，从浏览器开发者工具的「网络」页复制该管理页请求的 Cookie 请求头。'
        ),
        h('label', { htmlFor: id, style: { display: 'block', marginBottom: 4 } }, '蓝奏云会话 Cookie'),
        h('input', {
          id, ref: field, type: 'password', required: true, maxLength: 8192, spellCheck: false,
          'aria-describedby': id + '-hint', autoComplete: 'off',
          style: { width: '100%', padding: '8px 10px', boxSizing: 'border-box', border: '1px solid currentColor', borderRadius: 8, background: 'transparent', color: 'inherit' }
        }),
        h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 } },
          h('button', { type: 'submit', disabled: !!busy }, status?.connected ? '更换会话' : '验证并连接'),
          h('button', { type: 'button', disabled: !!busy, onClick: () => void run('status') }, '检查状态'),
          h('button', { type: 'button', disabled: !!busy, onClick: () => void run('disconnect') }, '清除本地会话')
        )
      ),
      h('p', null, status?.persistent === false ? '会话保存在本次运行内存中。' : 'Windows 会话由当前系统用户加密保存。'),
      status?.connected && h('p', null, '在 DSH 工作区对话中指定本地文件和云端目录即可上传，也可通过控制桥命令管理目录。')
    );
  }

  return {
    name: 'dsh-lanzou-ui',
    inject: ['slots'],
    apply(ctx) {
      ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
        name: 'plugins.bundle.config', key: 'dsh-lanzou'
      }, Panel));
    }
  };
} });
