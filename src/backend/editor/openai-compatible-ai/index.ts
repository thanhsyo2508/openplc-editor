import { safeStorage } from 'electron'

import { store } from '../../../main/modules/store'
import { isEncryptionAvailable } from '../edge-account/edge-account-service'
import type { AiStreamHandle, AiStreamSink, EdgeAiFailure, EdgeAiResult } from '../edge-ai'

export type OpenAICompatibleSettings = { baseUrl: string; model: string; apiKeyConfigured: boolean; enabled: boolean }
type StoredSettings = { baseUrl: string; model: string; encryptedApiKey: string; enabled: boolean }

function stored(): StoredSettings | undefined {
  return store.get('openai_compatible_ai')
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function decryptKey(value: string): string {
  if (!isEncryptionAvailable()) throw new Error('Secure storage is unavailable on this device.')
  return safeStorage.decryptString(Buffer.from(value, 'base64'))
}

function checkedUrl(raw: unknown): string {
  if (typeof raw !== 'string' || raw.length > 500) throw new Error('Enter a valid provider URL.')
  let url: URL
  try {
    url = new URL(raw.trim())
  } catch {
    throw new Error('Enter a valid provider URL.')
  }
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password) {
    throw new Error('Use an HTTP or HTTPS provider URL. Credentials do not belong in the URL.')
  }
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`
}

function settingsView(config = stored()): OpenAICompatibleSettings {
  return {
    baseUrl: config?.baseUrl ?? 'https://api.openai.com/v1',
    model: config?.model ?? '',
    apiKeyConfigured: !!config?.encryptedApiKey,
    enabled: config?.enabled ?? false,
  }
}

export function getOpenAICompatibleSettings(): OpenAICompatibleSettings {
  return settingsView()
}

export function saveOpenAICompatibleSettings(input: unknown): EdgeAiResult<OpenAICompatibleSettings> {
  try {
    if (!input || typeof input !== 'object') throw new Error('Invalid provider settings.')
    const value = input as Record<string, unknown>
    const baseUrl = checkedUrl(value.baseUrl)
    const model = typeof value.model === 'string' ? value.model.trim() : ''
    const apiKey = typeof value.apiKey === 'string' ? value.apiKey.trim() : ''
    if (!model || model.length > 200 || /[\r\n]/.test(model)) throw new Error('Enter a model name.')
    const previous = stored()
    if (apiKey && apiKey.length > 4096) throw new Error('The API key is too long.')
    if (apiKey && !isEncryptionAvailable())
      throw new Error('Secure storage is unavailable on this device; the API key was not saved.')
    if (!apiKey && !previous?.encryptedApiKey && value.enabled === true) {
      // Local endpoints such as Ollama can run without a key.
      if (!new URL(baseUrl).hostname.match(/^(localhost|127\.0\.0\.1|\[::1\])$/))
        throw new Error('Enter an API key for this provider.')
    }
    const encryptedApiKey = apiKey
      ? safeStorage.encryptString(apiKey).toString('base64')
      : (previous?.encryptedApiKey ?? '')
    const config: StoredSettings = { baseUrl, model, encryptedApiKey, enabled: value.enabled === true }
    store.set('openai_compatible_ai', config)
    return { ok: true, data: settingsView(config) }
  } catch (error) {
    return {
      ok: false,
      failure: {
        kind: 'http',
        status: 400,
        message: error instanceof Error ? error.message : 'Could not save provider settings.',
      },
    }
  }
}

async function request(config: StoredSettings, body: Record<string, unknown>, signal?: AbortSignal): Promise<Response> {
  const key = config.encryptedApiKey ? decryptKey(config.encryptedApiKey) : ''
  const url = `${checkedUrl(config.baseUrl)}/chat/completions`
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) },
    body: JSON.stringify(body),
    signal,
  })
}

export async function testOpenAICompatibleConnection(input: unknown): Promise<EdgeAiResult<null>> {
  const result = saveTestConfig(input)
  if (!result.ok) return result
  try {
    const response = await request(result.data.config, {
      model: result.data.config.model,
      messages: [{ role: 'user', content: 'Reply with OK.' }],
      max_tokens: 8,
    })
    if (!response.ok)
      return {
        ok: false,
        failure: {
          kind: 'http',
          status: response.status,
          message: `Provider returned HTTP ${response.status}. Check the URL, model, and API key.`,
        },
      }
    return { ok: true, data: null }
  } catch (error) {
    return {
      ok: false,
      failure: {
        kind: 'unreachable',
        message: error instanceof Error ? error.message : 'Could not reach the provider.',
      },
    }
  }
}

function saveTestConfig(input: unknown): EdgeAiResult<{ config: StoredSettings }> {
  const previous = stored()
  const saved = saveOpenAICompatibleSettings({ ...(input as object), enabled: false })
  if (!saved.ok) return saved
  const config = stored()
  if (!config)
    return { ok: false, failure: { kind: 'http', status: 400, message: 'Provider settings were not saved.' } }
  // Testing must not replace the active provider selection.
  if (previous?.enabled) store.set('openai_compatible_ai', { ...config, enabled: true })
  return { ok: true, data: { config } }
}

function chatRequest(config: StoredSettings, body: Record<string, unknown>): Record<string, unknown> {
  const messages = Array.isArray(body.messages) ? (body.messages as Array<Record<string, unknown>>) : []
  const mapped: Array<Record<string, unknown>> = []
  for (const message of messages) {
    const role = message.role === 'assistant' ? 'assistant' : 'user'
    const content = message.content
    const blocks = Array.isArray(content)
      ? (content as Array<Record<string, unknown>>)
      : [{ type: 'text', text: content }]
    const prose = blocks
      .filter((block) => block.type === 'text')
      .map((block) => text(block.text))
      .join('')
    const calls = blocks
      .filter((block) => block.type === 'tool_use')
      .map((block) => ({
        id: String(block.id),
        type: 'function',
        function: { name: String(block.name), arguments: JSON.stringify(block.input ?? {}) },
      }))
    const results = blocks.filter((block) => block.type === 'tool_result')
    if (role === 'assistant' && calls.length)
      mapped.push({ role, ...(prose ? { content: prose } : {}), tool_calls: calls })
    else if (role === 'user' && results.length) {
      for (const item of results)
        mapped.push({ role: 'tool', tool_call_id: text(item.tool_use_id), content: text(item.content) })
      if (prose) mapped.push({ role, content: prose })
    } else mapped.push({ role, content: prose })
  }
  const context = text(body.pouContext)
  const language = text(body.language)
  mapped.unshift({
    role: 'system',
    content: [
      'You are the OpenPLC Editor assistant. Help users build and debug IEC 61131-3 PLC projects.',
      'Use the provided tools when you need to inspect or modify project files. Never claim a change was made unless a tool confirms it.',
      language ? `The active PLC language is ${language}.` : '',
      language.toLowerCase() === 'ld'
        ? 'For Ladder Diagram requests, implement every requested rung with the ladder tools. Represent a self-holding start circuit with an explicit two-branch parallel element (Start contact on one path, Motor seal-in contact on the other), followed by stop and overload contacts in series. Read the finished diagram back and do not claim completion if any requested rung or branch is missing.'
        : '',
      context ? `Project context follows:\n${context}` : '',
    ]
      .filter(Boolean)
      .join('\n\n'),
  })
  const tools = Array.isArray(body.tools)
    ? body.tools.map((value) => {
        const tool = record(value)
        return {
          type: 'function',
          function: { name: tool.name, description: tool.description, parameters: tool.input_schema },
        }
      })
    : undefined
  return { model: config.model, messages: mapped, stream: true, ...(tools?.length ? { tools } : {}) }
}

export function streamOpenAICompatible(body: Record<string, unknown>, sink: AiStreamSink): AiStreamHandle {
  const config = stored()
  const controller = new AbortController()
  let cancelled = false
  const fail = (message: string, status = 0) => {
    if (cancelled) return
    const failure: EdgeAiFailure = status ? { kind: 'http', status, message } : { kind: 'unreachable', message }
    sink.onFailure(failure)
  }
  void (async () => {
    if (!config?.enabled) {
      fail('OpenAI-compatible provider is not configured.', 400)
      return
    }
    try {
      const chat = body
      const payload = Array.isArray(chat.messages)
        ? chatRequest(config, chat)
        : {
            model: config.model,
            stream: true,
            ...(typeof body.maxTokens === 'number' ? { max_tokens: body.maxTokens } : {}),
            messages: [
              {
                role: 'user',
                content: `Complete this ${text(body.language) || 'structured text'} code. Return only the continuation, no markdown.\n${text(body.projectContext)}\n\n${text(body.prefix)}<cursor>${text(body.suffix)}`,
              },
            ],
          }
      const response = await request(config, payload, controller.signal)
      if (!response.ok) {
        fail(`Provider returned HTTP ${response.status}. Check the model and API key.`, response.status)
        return
      }
      if (!response.body) {
        fail('Provider returned an empty stream.')
        return
      }
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      const calls = new Map<number, { id: string; name: string; args: string }>()
      while (!cancelled) {
        const { value, done } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''
        for (const line of lines) {
          if (!line.startsWith('data:')) continue
          const data = line.slice(5).trim()
          if (data === '[DONE]') continue
          let chunk: unknown
          try {
            chunk = JSON.parse(data) as unknown
          } catch {
            continue
          }
          const choices = record(chunk).choices
          const choice = Array.isArray(choices) ? record(choices[0]) : {}
          const delta = record(choice.delta)
          if (typeof delta.content === 'string') sink.onEvent({ type: 'content_block_delta', delta: delta.content })
          for (const value of Array.isArray(delta.tool_calls) ? delta.tool_calls : []) {
            const tool = record(value)
            const index = typeof tool.index === 'number' ? tool.index : -1
            if (index < 0) continue
            const fn = record(tool.function)
            const call = calls.get(index) ?? { id: '', name: '', args: '' }
            call.id += text(tool.id)
            call.name += text(fn.name)
            call.args += text(fn.arguments)
            calls.set(index, call)
          }
        }
      }
      for (const call of calls.values()) {
        let input: unknown = {}
        try {
          input = JSON.parse(call.args || '{}')
        } catch {
          throw new Error(`Provider returned invalid arguments for ${call.name}.`)
        }
        sink.onEvent({ type: 'tool_use', id: call.id, name: call.name, input })
      }
      if (!cancelled) {
        sink.onEvent({ type: 'message_stop' })
        sink.onEnd()
      }
    } catch (error) {
      if (!cancelled) fail(error instanceof Error ? error.message : 'Provider request failed.')
    }
  })()
  return {
    cancel() {
      cancelled = true
      controller.abort()
    },
  }
}
