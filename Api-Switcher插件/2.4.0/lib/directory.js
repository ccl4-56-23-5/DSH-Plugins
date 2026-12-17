const number = n => (typeof n === 'number' || (typeof n === 'string' && n.trim())) && Number.isFinite(+n) ? +n : undefined
const fmt = n => Number(n.toFixed(8))
function rates(input, output) {
  if (!(input >= 0 && output >= 0)) return
  return '输入 $' + fmt(input) + ' · 输出 $' + fmt(output) + ' / 百万Token'
}
export function price(row) {
  const p = row?.pricing
  if (p && number(p.prompt) >= 0 && number(p.completion) >= 0)
    return rates(+p.prompt * 1e6, +p.completion * 1e6)
  if (number(row?.cost?.input) >= 0 && number(row.cost.output) >= 0 && (+row.cost.input || +row.cost.output)) return rates(+row.cost.input, +row.cost.output)
  if (row?.quota_type === 1 && number(row.model_price) >= 0) return '$' + fmt(+row.model_price) + ' / 次'
  if (row?.quota_type === 0 && number(row.model_ratio) >= 0 && number(row.completion_ratio) >= 0)
    return rates(2 * row.model_ratio, 2 * row.model_ratio * row.completion_ratio)
}

export async function directory(baseURL, key, request, signal) {
  const router = /^https:\/\/openrouter\.ai(?:\/api(?:\/v1)?)?$/.test(baseURL)
  const yi = /^https:\/\/api\.apiyi\.com(?:\/v1)?$/.test(baseURL)
  const deep = /^https:\/\/api\.deepseek\.com(?:\/v1)?$/.test(baseURL)
  if (!router && !yi && !deep) return
  const root = router ? 'https://openrouter.ai/api/v1' : new URL(baseURL).origin
  async function get(path, auth = true) {
    try {
      const headers = auth && key ? {authorization:'Bearer ' + key} : {}
      const res = await request(root + path, { headers, redirect:'error', cache:'no-store',
        signal:AbortSignal.any([signal, AbortSignal.timeout(path.endsWith('models') || path === '/api/pricing' ? 10500 : 5000)]) })
      if (res.ok) return await res.json()
      await res.body?.cancel()
    } catch {}
  }
  async function balance() {
    if (!key) return
    if (deep) {
      const rows = (await get('/user/balance'))?.balance_infos
      if (Array.isArray(rows)) return rows.filter(r=>['CNY','USD'].includes(r?.currency) && number(r.total_balance) !== undefined)
        .map(r=>'余额 ' + number(r.total_balance) + ' ' + r.currency).join(' · ')
    } else if (router) {
      const [credits, info] = await Promise.all([get('/credits'), get('/key')])
      const total = number(credits?.data?.total_credits), used = number(credits?.data?.total_usage)
      const limit = number(info?.data?.limit_remaining)
      return [total !== undefined && used !== undefined && '余额 $' + fmt(total-used),
        limit !== undefined && '密钥剩余额度 $' + fmt(limit)].filter(Boolean).join(' · ')
    } else {
      const [sub, usage] = await Promise.all([get('/dashboard/billing/subscription'),get('/dashboard/billing/usage')])
      const cap = number(sub?.hard_limit_usd), cents = number(usage?.total_usage)
      if (cap !== undefined && cents !== undefined && cap < 1e8) return '剩余额度 $' + fmt(cap-cents/100)
    }
  }
  const [account, catalog, funds] = await Promise.all([
    key && get(router ? '/models/user' : '/v1/models'),
    yi ? get('/api/pricing',false) : router ? get('/models',false) : undefined,
    balance()
  ])
  const rows = new Map()
  for (const r of Array.isArray(catalog?.data) ? catalog.data : []) {
    const id = yi ? r?.model_name : r?.id
    if (typeof id !== 'string') continue
    rows.set(id,{...r,id,publicOnly:true})
  }
  for (const r of Array.isArray(account?.data) ? account.data : []) {
    if (typeof r?.id === 'string') rows.set(r.id,{...rows.get(r.id),...r,publicOnly:false})
  }
  const models = [...rows.values()].map(r=>({...r, contextWindow:r.context_length ?? r.contextWindow,
    maxTokens:r.top_provider?.max_completion_tokens ?? r.maxTokens,inputModalities:r.architecture?.input_modalities ?? r.inputModalities}))
  return {models, balance:funds || (key ? '未获取到余额' : ''), warning:key && !Array.isArray(account?.data) ? '账户目录读取失败，公开模型需核对权限。' : ''}
}
