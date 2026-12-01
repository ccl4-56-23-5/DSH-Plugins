window.__ModuleLoader__.load({ id: 'dsh-lanzou', factory: require => {
  const React = require('react');
  const h = React.createElement;
  const root = 'dsh-lanzou/api/';
  const active = new Set(['opening', 'waiting', 'verifying', 'cancelling']);
  const messages = {
    opening: '正在打开蓝奏云登录窗口…',
    waiting: '请在登录窗口输入蓝奏云账号和密码，并按网页提示完成验证。',
    verifying: '正在核验蓝奏云会话…',
    cancelling: '正在关闭登录窗口…',
    cancelled: '已关闭蓝奏云登录窗口。'
  };

  async function request(action, options = {}) {
    const response = await fetch(root + 'account', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-dsh-lanzou': '1' },
      body: JSON.stringify({ action, cookie: options.cookie }),
      signal: options.signal
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.ok) throw new Error(result.error || '无法连接 DSH 蓝奏云服务。');
    return result.value;
  }

  function Panel() {
    const fallback = React.useRef(null);
    const id = React.useId();
    const [status, setStatus] = React.useState(null);
    const [flow, setFlow] = React.useState({ phase: 'idle' });
    const [busy, setBusy] = React.useState('status');
    const [notice, setNotice] = React.useState('');
    const polling = active.has(flow.phase);

    function acceptStatus(updated) {
      setStatus(updated);
      setFlow(updated.login || { phase: 'idle' });
      if (updated.message) setNotice(updated.message);
    }

    React.useEffect(() => {
      const controller = new AbortController();
      request('status', { signal: controller.signal }).then(acceptStatus).catch(error => {
        if (!controller.signal.aborted) setNotice(error.message);
      }).finally(() => {
        if (!controller.signal.aborted) setBusy('');
      });
      return () => controller.abort();
    }, []);

    React.useEffect(() => {
      if (!polling) return;
      const controller = new AbortController();
      let timer;
      async function poll() {
        try {
          const current = await request('login-state', { signal: controller.signal });
          if (controller.signal.aborted) return;
          setFlow(current);
          if (current.phase === 'connected') setStatus(previous => ({ ...previous, connected: true }));
          if (active.has(current.phase)) timer = setTimeout(poll, 800);
        } catch (error) {
          if (controller.signal.aborted) return;
          setNotice(error.message);
          setFlow({ phase: 'idle' });
        }
      }
      timer = setTimeout(poll, 350);
      return () => {
        controller.abort();
        clearTimeout(timer);
      };
    }, [polling]);

    async function run(action) {
      if (busy) return;
      let cookie;
      if (action === 'connect') {
        cookie = fallback.current.value;
        fallback.current.value = '';
      }
      setBusy(action);
      setNotice('');
      try {
        const updated = await request(action, { cookie });
        if (action.startsWith('login-')) setFlow(updated);
        else if (action === 'status') acceptStatus(updated);
        else {
          setStatus(previous => ({ ...previous, ...updated }));
          setFlow({ phase: 'idle' });
        }
        if (action === 'disconnect') setNotice('已断开蓝奏云连接。');
      } catch (error) {
        setNotice(error.message);
      } finally {
        setBusy('');
      }
    }

    const summary = notice || (busy === 'status' ? '正在检查账号…' : '') ||
      (busy === 'login-start' ? messages.opening : '') || (busy === 'connect' ? messages.verifying : '') ||
      flow.message || messages[flow.phase] || (status?.connected ? '已连接蓝奏云。' : '尚未登录蓝奏云。');
    return h('section', { 'data-dsh-lanzou': 'panel', style: { padding: 18, maxWidth: 570 } },
      h('div', { style: { display: 'flex', alignItems: 'center', gap: 14 } },
        h('img', { src: root + 'logo', alt: '', width: 60, height: 60 }),
        h('h3', null, '蓝奏云')
      ),
      h('p', { role: 'status' }, summary),
      status?.loginSupported === false && h('form', { onSubmit: event => { event.preventDefault(); void run('connect'); } },
        h('a', { href: 'https://accounts.woozooo.com/accounts.php?action=login&ref=pc.woozooo.com', target: '_blank', rel: 'noopener noreferrer' }, '蓝奏云官网登录'),
        h('p', { id: id + '-hint' }, '当前系统使用会话导入。登录后从文件管理页的网络请求中复制 Cookie。'),
        h('label', { htmlFor: id, style: { display: 'block', marginBottom: 4 } }, '蓝奏云会话 Cookie'),
        h('input', {
          id, ref: fallback, type: 'password', required: true, maxLength: 8192, spellCheck: false,
          'aria-describedby': id + '-hint', autoComplete: 'off',
          style: { width: '100%', padding: '8px 10px', boxSizing: 'border-box', border: '1px solid currentColor', borderRadius: 8, background: 'transparent', color: 'inherit' }
        }),
        h('button', { type: 'submit', disabled: !!busy, style: { marginTop: 10 } }, '验证并连接')
      ),
      h('div', { style: { display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 } },
        status?.loginSupported && h('button', { type: 'button', disabled: !!busy || polling, onClick: () => void run('login-start') },
          status.connected ? '切换蓝奏云账号' : '登录蓝奏云'
        ),
        polling && ['opening', 'waiting'].includes(flow.phase) &&
          h('button', { type: 'button', disabled: !!busy, onClick: () => void run('login-cancel') }, '取消登录'),
        h('button', { type: 'button', disabled: !!busy || polling, onClick: () => void run('status') }, '检查状态'),
        status?.connected && h('button', { type: 'button', disabled: !!busy || polling, onClick: () => void run('disconnect') }, '断开连接')
      ),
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
