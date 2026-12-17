import { validLimit } from './capabilities.js'

// Exact route only. This is a ceiling, never a replacement for a smaller budget.
export function outputCeiling(baseURL, model) {
  if (model === 'minimax/minimax-m4' && /^https:\/\/openrouter\.ai\/api\/v1\/*$/.test(baseURL)) return 262144
}

export function guardDirectory(models, baseURL) {
  for (const row of models) {
    const cap = outputCeiling(baseURL, row.id)
    if (!cap || row.maxTokens <= cap || (row.contextWindow && row.contextWindow <= cap)) continue
    row.maxTokens = cap
    row.limitEvidence.maxTokens = 'route-limit'
  }
  return models
}

export function diagnose(failure) {
  const text = [failure?.code, failure?.message].join(' ').slice(0,8192)
  const match = text.match(/\b(?:max[ _-]?(?:completion[ _-]?)?tokens|maximum output tokens)\s*(?:>|must be (?:less than or equal to|at most|<=)|cannot exceed|is limited to|<=)\s*(\d{1,9})(?![\d,.]\d|\d|[a-z])/i)
  if (match && validLimit(+match[1]) && !/context length|input tokens|prompt tokens|can only afford/i.test(text)) {
    return { ceiling:+match[1], label:'供应商限制最大输出为' + Number(match[1]) + 'Token，请核对输出预算。' }
  }
  if (/zdr.violation|zero data retention/i.test(text)) return {label:'零数据保留策略排除了可用节点。请核对账户隐私设置或更换线路。'}
  if (/provisional providers/i.test(text)) return {label:'账户排除了临时供应商。请核对供应商策略或更换线路。'}
  if (/insufficient[_ ](?:balance|quota|credits)|can only afford|\b402\b|余额不足/i.test(text)) return {label:'余额或额度不足，请检查账户余额、密钥额度与输出预算。'}
  if (/\b401\b|invalid[_ ](?:api[_ ]?key|token)|authentication failed/i.test(text)) return {label:'鉴权失败，请核对当前线路的密钥。'}
  if (/\b403\b|guardrail|permission denied/i.test(text)) return {label:'访问受限，请核对模型权限与路由策略。'}
  if (/\b429\b|rate.limit/i.test(text)) return {label:'请求达到速率限制，请稍后重试。'}
  if (/context.length|context.window|too many input tokens/i.test(text)) return {label:'上下文超限，请缩短输入或压缩对话。'}
}

// No prompts, upstream error bodies, credentials or session IDs are retained.
export function createFeedback() {
  const records = new Map(), pending = new WeakMap()
  function key(provider, profile, model) {
    return JSON.stringify([provider,profile?.baseURL,profile?.api,model])
  }
  function remember(id, result) {
    records.delete(id)
    records.set(id,{...result,at:Date.now()})
    if (records.size > 512) records.delete(records.keys().next().value)
  }
  function request(event, config, profile) {
    const {provider, model} = config
    if (event?.agent && typeof event.agent === "object") pending.set(event.agent,{turn:event.turn,step:event.step,provider,model,id:key(provider,profile,model)})
    const cap = outputCeiling(profile?.baseURL,model)
    if (!cap) return config
    const saved = profile.models?.find(row=>row.id===model)
    const window = saved?.contextWindow ?? profile.defaultContextWindow
    const maxTokens = Math.min(cap,...[config.maxTokens,saved?.maxTokens ?? profile.defaultMaxTokens,validLimit(window)?window-1:undefined].filter(validLimit))
    return {...config,maxTokens}
  }
  function failed(event) {
    const ref = pending.get(event?.agent)
    if (!ref || ref.turn!==event.turn || ref.step!==event.step || ref.provider!==event.provider || event.signal?.aborted) return
    remember(ref.id,diagnose(event.failure) || {label:'调用失败，请在会话中查看详细报错。'})
  }
  function tested(provider,profile,model,error) {
    remember(key(provider,profile,model),error ? diagnose(error) || {label:'连接测试失败，请检查线路。'} : {ok:true,label:'连接测试通过'})
  }
  function received(profile,source) {
    remember(key(source.provider,profile,source.model),{ok:true,label:'已收到模型响应'})
  }
  return {request,failed,tested,received,lookup:(provider,profile,model)=>records.get(key(provider,profile,model))}
}
