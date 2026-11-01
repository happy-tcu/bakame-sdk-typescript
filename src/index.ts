/**
 * Bakame AI — TypeScript / Node SDK.
 *
 * Minimal client for the public /v1/* REST API. Mirrors the Python SDK.
 *
 *     import { Bakame } from "bakame";
 *
 *     const bakame = new Bakame({ apiKey: process.env.BAKAME_API_KEY! });
 *     const agent = await bakame.agents.create({
 *       name: "Kinyarwanda tutor",
 *       system_prompt: "You are a patient teacher.",
 *       first_message: "Muraho! Reka dutangire kwiga.",
 *     });
 *     const conv = await bakame.conversations.start(agent.id);
 *     const reply = await bakame.conversations.send(conv.conversation_id, "Hello");
 *     console.log(reply.message);
 */

export class BakameError extends Error {}
export class AuthError extends BakameError {}
export class RateLimitError extends BakameError {}
export class ServerError extends BakameError {}

export interface BakameOptions {
  apiKey?: string
  baseUrl?: string
  timeoutMs?: number
}

export interface AgentConfig {
  name: string
  llm_provider?: 'claude' | 'openai' | 'gemini'
  llm_model?: string
  system_prompt?: string
  first_message?: string
  temperature?: number
  max_tokens?: number
  tts_provider?: 'elevenlabs'
  tts_voice_id?: string
  tts_stability?: number
  tts_similarity?: number
  tts_speed?: number
  stt_provider?: 'deepgram' | 'openai' | 'google'
  stt_language?: string
  stt_model?: string
  max_call_duration?: number
  silence_timeout?: number
  interruption_sensitivity?: number
  max_monthly_tokens?: number
}

export interface Agent extends AgentConfig {
  id: number
  organization_id: number
  is_active: boolean
  created_at: string
}

export interface Conversation {
  conversation_id: number
  agent_id: number
  status: string
  message: string | null
  started_at: string
}

export interface TurnReply {
  conversation_id: number
  message: string
  latency_ms: number
}

export interface Webhook {
  id: number
  organization_id: number
  url: string
  description: string | null
  events: string[]
  is_active: boolean
  created_at: string
  secret?: string
}

type Fetchable = typeof fetch

export class Bakame {
  readonly agents: AgentsAPI
  readonly conversations: ConversationsAPI
  readonly webhooks: WebhooksAPI

  private readonly key: string
  private readonly base: string
  private readonly timeout: number
  private readonly fetchFn: Fetchable

  constructor(opts: BakameOptions = {}) {
    const key = opts.apiKey ?? (typeof process !== 'undefined' ? process.env.BAKAME_API_KEY : undefined)
    if (!key) throw new AuthError('No API key — set BAKAME_API_KEY or pass apiKey')
    if (!key.startsWith('bak_')) throw new AuthError('API key must start with bak_')
    this.key = key
    this.base = (opts.baseUrl ?? (typeof process !== 'undefined' ? process.env.BAKAME_BASE_URL : undefined) ?? 'https://api.bakame.online').replace(/\/+$/, '')
    this.timeout = opts.timeoutMs ?? 30_000
    this.fetchFn = (typeof fetch !== 'undefined' ? fetch : (() => { throw new BakameError('No fetch available — polyfill or use Node 18+') })) as Fetchable
    this.agents = new AgentsAPI(this)
    this.conversations = new ConversationsAPI(this)
    this.webhooks = new WebhooksAPI(this)
  }

  async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), this.timeout)
    let resp: Response
    try {
      resp = await this.fetchFn(this.base + path, {
        method,
        headers: {
          'Authorization': `Bearer ${this.key}`,
          'Content-Type': 'application/json',
          'User-Agent': 'bakame/0.1.0',
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      })
    } catch (err) {
      throw new BakameError(`Transport error: ${(err as Error).message}`)
    } finally {
      clearTimeout(timer)
    }

    if (resp.status === 401) throw new AuthError('Invalid or revoked API key')
    if (resp.status === 429) throw new RateLimitError(`Rate limited: ${await resp.text()}`)
    if (resp.status >= 500) throw new ServerError(`${resp.status}: ${await resp.text()}`)
    if (!resp.ok) throw new BakameError(`${resp.status}: ${await resp.text()}`)
    if (resp.status === 204) return undefined as unknown as T
    const text = await resp.text()
    if (!text) return undefined as unknown as T
    return JSON.parse(text) as T
  }
}

class AgentsAPI {
  constructor(private readonly c: Bakame) {}
  create(config: AgentConfig) { return this.c.request<Agent>('POST', '/v1/agents', config) }
  list() { return this.c.request<Agent[]>('GET', '/v1/agents') }
  get(id: number) { return this.c.request<Agent>('GET', `/v1/agents/${id}`) }
  update(id: number, patch: Partial<AgentConfig>) { return this.c.request<Agent>('PATCH', `/v1/agents/${id}`, patch) }
  delete(id: number) { return this.c.request<{ status: string; id: number }>('DELETE', `/v1/agents/${id}`) }
  clone(id: number, name?: string) { return this.c.request<Agent>('POST', `/v1/agents/${id}/clone`, { name }) }
}

class ConversationsAPI {
  constructor(private readonly c: Bakame) {}
  start(agent_id: number, metadata?: Record<string, unknown>) {
    return this.c.request<Conversation>('POST', '/v1/conversations', { agent_id, metadata: metadata ?? {} })
  }
  send(conversation_id: number, content: string) {
    return this.c.request<TurnReply>('POST', `/v1/conversations/${conversation_id}/messages`, { content })
  }
  get(conversation_id: number) {
    return this.c.request<unknown>('GET', `/v1/conversations/${conversation_id}`)
  }
  end(conversation_id: number) {
    return this.c.request<{ status: string; conversation_id: number }>('POST', `/v1/conversations/${conversation_id}/end`)
  }
}

class WebhooksAPI {
  constructor(private readonly c: Bakame) {}
  create(input: { url: string; events?: string[]; description?: string }) {
    return this.c.request<Webhook>('POST', '/v1/webhooks', { events: [], ...input })
  }
  list() { return this.c.request<Webhook[]>('GET', '/v1/webhooks') }
  update(id: number, patch: Partial<Webhook>) { return this.c.request<Webhook>('PATCH', `/v1/webhooks/${id}`, patch) }
  delete(id: number) { return this.c.request<{ status: string; id: number }>('DELETE', `/v1/webhooks/${id}`) }
}
