import { readFileSync } from 'node:fs'
import { writeMetadata } from './store.js'

const docsRoot = 'https://developers.openai.com/api/docs/models'
const modelId = /^[a-z0-9][a-z0-9._-]{0,119}$/
const efforts = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']

export function isOfficialOpenAI(baseURL) {
  try {
    const url = new URL(baseURL)
    return url.origin === 'https://api.openai.com' && !url.username && !url.password &&
      !url.search && !url.hash && /^\/(?:v1\/*)?$/.test(url.pathname)
  } catch { return false }
}

export function parseReasoningCards(html) {
  const cards = new Map()
  const reasoningLabel = /<span\s+data-catalogue-label(?:="")?>Reasoning<\/span>/g
  for (const match of html.matchAll(reasoningLabel)) {
    const prefix = html.slice(Math.max(0, match.index - 1200), match.index)
    const id = [...prefix.matchAll(/>([a-z0-9][a-z0-9._-]{0,119})<\/span>/g)].at(-1)?.[1]
    if (!id || !html.includes(`href="/api/docs/models/${id}"`)) continue
    const row = html.slice(match.index, match.index + 5000).split(/<span\s+data-catalogue-label(?:="")?>Input price<\/span>/)
    if (row.length < 2) continue
    const values = [...row[0].matchAll(/>(none|minimal|low|medium|high|xhigh|max)<\/span>/g)].map(m => m[1])
    if (values.some(value => value !== 'none')) cards.set(id, [...new Set(values)])
  }
  return cards
}

export function parseOpenAIModelSpec(id, markdown, levels) {
  if (!modelId.test(id) || markdown.match(/^Model ID: `([^`]+)`\s*$/m)?.[1] !== id) return
  const number = pattern => Number(markdown.match(pattern)?.[1]?.replaceAll(',', ''))
  const contextWindow = number(/^- ([\d,]+) context window\s*$/m)
  const maxTokens = number(/^- ([\d,]+) max output tokens\s*$/m)
  const maxInput = number(/^- Maximum input tokens: ([\d,]+)\s*$/m)
  if (!Number.isSafeInteger(contextWindow) || !Number.isSafeInteger(maxTokens) || maxTokens < 1 || contextWindow <= maxTokens || contextWindow > 100000000) return
  const protocols = []
  if (/^\| Chat Completions \| `v1\/chat\/completions` \| Supported \|\s*$/m.test(markdown)) protocols.push('openai-completions')
  if (/^\| Responses \| `v1\/responses` \| Supported \|\s*$/m.test(markdown)) protocols.push('openai-responses')
  const input = (markdown.match(/^- Input modalities: ([a-z, ]+)\s*$/m)?.[1] || '').split(/,\s*/).filter(value => ['text', 'image'].includes(value))
  if (!protocols.length || !input.includes('text')) return
  const documented = markdown.match(/`reasoning\.effort` supports ([^\r\n.]+)/i)?.[1] || ''
  const explicit = [...documented.matchAll(/`([a-z]+)`/g)].map(match => match[1])
  const supported = [...new Set(levels?.length ? levels : explicit)].filter(value => efforts.includes(value))
  const excludesNone = /rejects requests that set reasoning effort to `none`/i.test(markdown)
  if (excludesNone && supported.includes('none')) return
  return {
    id, name: markdown.match(/^# ([^\r\n]+)$/m)?.[1]?.trim().slice(0, 200) || id,
    input, contextWindow, maxTokens, protocols, efforts: supported, excludesNone,
    reasoningTokens: /^- Reasoning token support\s*$/m.test(markdown),
    ...(maxInput > 0 && maxInput < contextWindow ? { inputTokenLimit: maxInput } : {}),
    source: `${docsRoot}/${id}`
  }
}

export function createOpenAIModelSpecs(cacheFile, fetchDocs = globalThis.fetch) {
  let cache = { updatedAt: 0, specs: [] }, pending, retryAfter = 0
  try {
    const stored = JSON.parse(readFileSync(cacheFile, 'utf8'))
    if (stored.version === 1 && Array.isArray(stored.specs)) {
      cache = {...stored, specs: stored.specs.filter(spec => modelId.test(spec?.id || '') &&
        spec.source === `${docsRoot}/${spec.id}` && Array.isArray(spec.protocols) &&
        Array.isArray(spec.efforts) && spec.efforts.every(value => efforts.includes(value)))}
    }
  } catch {}
  const lookup = id => cache.specs.find(spec => spec.id === id)
  async function get(url, signal) {
    const response = await fetchDocs(url, { redirect: 'error', signal })
    if (!response.ok) { await response.body?.cancel(); throw new Error('OpenAI specs unavailable') }
    const text = await response.text()
    if (text.length > 2_000_000) throw new Error('OpenAI specs response too large')
    return text
  }
  async function load(preferred) {
    const signal = AbortSignal.timeout(5000)
    const [landing, all] = await Promise.allSettled([get(docsRoot, signal), get(`${docsRoot}/all.md`, signal)])
    const cards = parseReasoningCards(landing.value || '')
    const published = new Set([...(all.value || '').matchAll(/\]\(\/api\/docs\/models\/([a-z0-9][a-z0-9._-]{0,119})\.md\)/g)].map(match => match[1]))
    // Only follow official public links, even if the account lists a private model ID.
    const requested = [...new Set([...cards.keys(), ...preferred.filter(id => published.has(id))])].slice(0, 18)
    const specs = await Promise.allSettled(requested.map(async id =>
      parseOpenAIModelSpec(id, await get(`${docsRoot}/${id}.md`, signal), cards.get(id))))
    const fresh = specs.flatMap(result => result.status === 'fulfilled' && result.value ? [result.value] : [])
    if (!fresh.length) return
    const combined = new Map(cache.specs.map(spec => [spec.id, spec]))
    for (const spec of fresh) {
      const previous = combined.get(spec.id)
      if (!spec.efforts.length && spec.reasoningTokens && previous) {
        spec.efforts = previous.efforts.filter(value => value !== 'none' || !spec.excludesNone)
      }
      combined.set(spec.id, spec)
    }
    cache = { version: 1, updatedAt: cards.size > 0 && [...cards.keys()].every(id => combined.has(id)) ? Date.now() : cache.updatedAt, specs: [...combined.values()].slice(-120) }
    try { writeMetadata(cacheFile, cache) } catch {}
  }
  function refresh(preferred = [], force = false) {
    if (pending) return pending
    if (Date.now() < retryAfter || (!force && Date.now() - cache.updatedAt < 6 * 60 * 60 * 1000)) return
    retryAfter = Date.now() + 60_000
    pending = load(preferred).catch(() => {}).finally(() => { pending = undefined })
    return pending
  }
  return { lookup, refresh }
}
