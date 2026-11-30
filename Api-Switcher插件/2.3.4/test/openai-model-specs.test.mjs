import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createOpenAIModelSpecs } from '../lib/openai-model-specs.js'
import { reasoningCapability } from '../lib/reasoning.js'

test('future OpenAI models acquire exact published specs and reuse the validated cache offline', async () => {
  const work = fileURLToPath(new URL('.work/', import.meta.url))
  mkdirSync(work, { recursive: true })
  const file = join(mkdtempSync(work + 'openai-specs-'), 'specs.json')
  const id = 'future-family-sol'
  const docs = 'https://developers.openai.com/api/docs/models'
  const page = `<a href="/api/docs/models/${id}">Model</a><span>${id}</span><span data-catalogue-label="">Reasoning</span><span>low</span><span>high</span><span>xhigh</span><span data-catalogue-label="">Input price</span>`
  const detail = [
    '# Future Sol', 'Model ID: `future-family-sol`', '- Input modalities: text, image',
    '- 920,000 context window', '- Maximum input tokens: 860,000', '- 60,000 max output tokens',
    '| Responses | `v1/responses` | Supported |', '| Chat Completions | `v1/chat/completions` | Not supported |'
  ].join('\n')
  const calls = []
  const cache = createOpenAIModelSpecs(file, async (url, options) => {
    assert.deepEqual(Object.keys(options).sort(), ['redirect', 'signal'])
    calls.push(url)
    return new Response(url === docs ? page : url.endsWith('/all.md') ? '' : detail)
  })
  assert.equal(cache.lookup(id), undefined)
  assert.equal(cache.lookup('gpt-6.2-sol'), undefined)
  await Promise.all([cache.refresh(), cache.refresh()])
  assert.deepEqual(calls, [docs, `${docs}/all.md`, `${docs}/${id}.md`])
  const offline = createOpenAIModelSpecs(file, async () => { throw new Error('offline') })
  const spec = offline.lookup(id)
  assert.equal(spec.contextWindow, 920000)
  assert.equal(spec.maxTokens, 60000)
  assert.equal(spec.inputTokenLimit, 860000)
  assert.deepEqual(spec.input, ['text', 'image'])
  assert.deepEqual(reasoningCapability('https://api.openai.com/v1', 'openai-responses', id, spec).efforts, {low: 'low', high: 'high', xhigh: 'xhigh'})
  assert.equal(reasoningCapability('https://api.openai.com/v1', 'openai-completions', id, spec).status, 'protocol-required')
})
