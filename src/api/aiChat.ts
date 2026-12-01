import type { ChatSource } from './types'
import { parseSseChunk, type ParsedSseEvent } from '../utils/sse'

export interface ChatMetaPayload {
  session_id: string
  model?: string
}

export interface ChatDonePayload {
  sources?: ChatSource[]
  cache?: boolean
}

export interface ChatStreamCallbacks {
  onMeta?: (payload: ChatMetaPayload) => void
  onStatus?: (text: string) => void
  onToken?: (text: string) => void
  onDone?: (payload: ChatDonePayload) => void
  onError?: (message: string) => void
}

export interface SendChatMessageOptions extends ChatStreamCallbacks {
  sessionId: string | null
  message: string
  signal?: AbortSignal
}

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { name?: unknown }).name === 'AbortError'
  )
}

async function extractErrorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { detail?: unknown; message?: unknown }
    if (typeof body.detail === 'string') {
      return body.detail
    }
    if (typeof body.message === 'string') {
      return body.message
    }
  } catch {
    // 非 JSON 响应体，走兜底文案
  }
  return '服务暂不可用，请稍后重试'
}

function dispatch(event: ParsedSseEvent, callbacks: ChatStreamCallbacks): void {
  let payload: Record<string, unknown>
  try {
    payload = JSON.parse(event.data) as Record<string, unknown>
  } catch {
    return
  }
  switch (event.event) {
    case 'meta':
      callbacks.onMeta?.(payload as unknown as ChatMetaPayload)
      break
    case 'status':
      callbacks.onStatus?.(typeof payload.text === 'string' ? payload.text : '')
      break
    case 'token':
      callbacks.onToken?.(typeof payload.text === 'string' ? payload.text : '')
      break
    case 'done':
      callbacks.onDone?.(payload as unknown as ChatDonePayload)
      break
    case 'error':
      callbacks.onError?.(typeof payload.message === 'string' ? payload.message : '')
      break
  }
}

export async function sendChatMessage(options: SendChatMessageOptions): Promise<void> {
  let response: Response
  try {
    response = await fetch('/api/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: options.message, session_id: options.sessionId || null }),
      signal: options.signal
    })
  } catch (error) {
    if (!isAbortError(error)) {
      options.onError?.('网络异常，请稍后重试')
    }
    return
  }

  if (!response.ok || !response.body) {
    options.onError?.(await extractErrorMessage(response))
    return
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) {
        break
      }
      buffer += decoder.decode(value, { stream: true })
      const parsed = parseSseChunk(buffer)
      buffer = parsed.rest
      for (const event of parsed.events) {
        dispatch(event, options)
      }
    }
    if (buffer !== '') {
      const parsed = parseSseChunk(buffer)
      for (const event of parsed.events) {
        dispatch(event, options)
      }
    }
  } catch (error) {
    if (!isAbortError(error)) {
      options.onError?.('网络异常，请稍后重试')
    }
  }
}
