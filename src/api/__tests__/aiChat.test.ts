import { afterEach, describe, expect, it, vi } from 'vitest'
import { sendChatMessage } from '../aiChat'

const encoder = new TextEncoder()

function sseResponse(chunks: string[], status = 200): Response {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk))
      }
      controller.close()
    }
  })
  return new Response(stream, {
    status,
    headers: { 'Content-Type': 'text/event-stream' }
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('sendChatMessage', () => {
  it('posts message and session id as snake_case json', async () => {
    const fetchMock = vi.fn().mockResolvedValue(sseResponse(['event: done\ndata: {"sources":[]}\n\n']))
    vi.stubGlobal('fetch', fetchMock)
    await sendChatMessage({ sessionId: 's1', message: '你好', onDone: vi.fn() })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/ai/chat')
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body)).toEqual({ message: '你好', session_id: 's1' })
  })

  it('omits session id when null', async () => {
    const fetchMock = vi.fn().mockResolvedValue(sseResponse(['event: done\ndata: {"sources":[]}\n\n']))
    vi.stubGlobal('fetch', fetchMock)
    await sendChatMessage({ sessionId: null, message: '你好', onDone: vi.fn() })
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ message: '你好', session_id: null })
  })

  it('dispatches the full event sequence in order', async () => {
    const stream =
      'event: meta\ndata: {"session_id":"s9","model":"deepseek"}\n\n' +
      'event: status\ndata: {"text":"正在思考..."}\n\n' +
      'event: token\ndata: {"text":"你"}\n\n' +
      'event: token\ndata: {"text":"好"}\n\n' +
      'event: done\ndata: {"sources":[{"label":"参考常见问题"}]}\n\n'
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(sseResponse([stream])))
    const onMeta = vi.fn()
    const onStatus = vi.fn()
    const onToken = vi.fn()
    const onDone = vi.fn()
    const onError = vi.fn()
    await sendChatMessage({ sessionId: null, message: '你好', onMeta, onStatus, onToken, onDone, onError })
    expect(onMeta).toHaveBeenCalledWith({ session_id: 's9', model: 'deepseek' })
    expect(onStatus).toHaveBeenCalledWith('正在思考...')
    expect(onToken.mock.calls.map((c) => c[0])).toEqual(['你', '好'])
    expect(onDone).toHaveBeenCalledWith({ sources: [{ label: '参考常见问题' }] })
    expect(onError).not.toHaveBeenCalled()
  })

  it('reassembles events split across chunks mid-line', async () => {
    const chunks = [
      'event: to',
      'ken\ndata: {"text":"分',
      '片"}\n\n'
    ]
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(sseResponse(chunks)))
    const onToken = vi.fn()
    await sendChatMessage({ sessionId: null, message: 'x', onToken })
    expect(onToken).toHaveBeenCalledWith('分片')
  })

  it('maps error event payload to onError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(sseResponse(['event: error\ndata: {"message":"服务暂不可用，请稍后再试"}\n\n']))
    )
    const onError = vi.fn()
    await sendChatMessage({ sessionId: null, message: 'x', onError })
    expect(onError).toHaveBeenCalledWith('服务暂不可用，请稍后再试')
  })

  it('maps non-2xx response detail to onError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ detail: '会话不存在' }), { status: 404 }))
    )
    const onError = vi.fn()
    await sendChatMessage({ sessionId: null, message: 'x', onError })
    expect(onError).toHaveBeenCalledWith('会话不存在')
  })

  it('falls back to generic message on non-json non-2xx body', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('oops', { status: 500 })))
    const onError = vi.fn()
    await sendChatMessage({ sessionId: null, message: 'x', onError })
    expect(onError).toHaveBeenCalledWith('服务暂不可用，请稍后重试')
  })

  it('normalizes network failure to onError', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    const onError = vi.fn()
    await sendChatMessage({ sessionId: null, message: 'x', onError })
    expect(onError).toHaveBeenCalledWith('网络异常，请稍后重试')
  })

  it('flushes the final event without a trailing blank line', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(sseResponse(['event: done\ndata: {"sources":[]}\n']))
    )
    const onDone = vi.fn()
    await sendChatMessage({ sessionId: null, message: 'x', onDone })
    expect(onDone).toHaveBeenCalledWith({ sources: [] })
  })

  it('resolves silently on abort without onError', async () => {
    const controller = new AbortController()
    const stream = new ReadableStream<Uint8Array>({
      start(streamController) {
        streamController.enqueue(encoder.encode('event: token\ndata: {"text":"你"}\n\n'))
        controller.signal.addEventListener('abort', () => {
          streamController.error(new DOMException('The operation was aborted.', 'AbortError'))
        })
      },
      pull() {
        return new Promise(() => {})
      }
    })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(stream)))
    const onToken = vi.fn()
    const onError = vi.fn()
    const pending = sendChatMessage({ sessionId: null, message: 'x', signal: controller.signal, onToken, onError })
    await new Promise((resolve) => setTimeout(resolve, 0))
    controller.abort()
    await pending
    expect(onToken).toHaveBeenCalledWith('你')
    expect(onError).not.toHaveBeenCalled()
  })
})
