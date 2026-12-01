import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import Vant from 'vant'
import AiChatPanel from '../AiChatPanel.vue'
import { ApiError } from '../../api/http'

vi.mock('vant', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vant')>()
  return {
    ...actual,
    showToast: vi.fn()
  }
})

vi.mock('../../api', () => ({
  getChatHistory: vi.fn(),
  clearChatSession: vi.fn()
}))

import { showToast } from 'vant'
import { clearChatSession, getChatHistory } from '../../api'

const mockedGetChatHistory = vi.mocked(getChatHistory)
const mockedClearChatSession = vi.mocked(clearChatSession)
const mockedToast = vi.mocked(showToast)

const encoder = new TextEncoder()

function streamResponse(chunks: string[]): Response {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk))
      }
      controller.close()
    }
  })
  return new Response(stream, {
    headers: { 'Content-Type': 'text/event-stream' }
  })
}

async function mountPanel() {
  const wrapper = mount(AiChatPanel, { global: { plugins: [Vant] } })
  await flushPromises()
  return wrapper
}

async function sendMessage(wrapper: Awaited<ReturnType<typeof mountPanel>>, text: string) {
  await wrapper.find('.chat-input input').setValue(text)
  const sendButton = wrapper.findAll('button').find((b) => b.text().includes('发送'))
  await sendButton!.trigger('click')
  await flushPromises()
}

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('AiChatPanel', () => {
  it('creates a session id and shows welcome on first entry', async () => {
    const wrapper = await mountPanel()
    expect(wrapper.text()).toContain('你好，我是智能管家小悦')
    expect(mockedGetChatHistory).not.toHaveBeenCalled()
    expect(localStorage.getItem('ai-chat-session-id')).toBeTruthy()
  })

  it('restores history messages in order', async () => {
    localStorage.setItem('ai-chat-session-id', 's1')
    mockedGetChatHistory.mockResolvedValue({
      sessionId: 's1',
      rounds: 2,
      updatedAt: '2026-12-01T10:00:00',
      messages: [
        { role: 'user', content: '密码怎么获取？' },
        { role: 'assistant', content: '预约时段前 5 分钟自动下发。' }
      ]
    })
    const wrapper = await mountPanel()
    expect(mockedGetChatHistory).toHaveBeenCalledWith('s1')
    const bubbles = wrapper.findAll('.bubble')
    expect(bubbles.length).toBe(2)
    expect(bubbles[0].text()).toBe('密码怎么获取？')
    expect(bubbles[1].text()).toContain('预约时段前 5 分钟自动下发')
    expect(wrapper.text()).not.toContain('你好，我是智能管家小悦')
  })

  it('treats 404 history as a new session', async () => {
    localStorage.setItem('ai-chat-session-id', 'gone')
    mockedGetChatHistory.mockRejectedValue(new ApiError(404, '会话不存在'))
    const wrapper = await mountPanel()
    expect(wrapper.text()).toContain('你好，我是智能管家小悦')
    const newId = localStorage.getItem('ai-chat-session-id')
    expect(newId).toBeTruthy()
    expect(newId).not.toBe('gone')
  })

  it('shows a toast but stays usable when history fails with non-404', async () => {
    localStorage.setItem('ai-chat-session-id', 's1')
    mockedGetChatHistory.mockRejectedValue(new ApiError(500, '服务器错误'))
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(streamResponse(['event: done\ndata: {"sources":[]}\n\n'])))
    const wrapper = await mountPanel()
    expect(mockedToast).toHaveBeenCalledWith('服务器错误')
    await sendMessage(wrapper, '在吗')
    const fetchMock = vi.mocked(fetch)
    expect(JSON.parse(fetchMock.mock.calls[0][1]!.body as string)).toEqual({
      message: '在吗',
      session_id: null
    })
  })

  it('streams a full answer with sources and persists the server session id', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        streamResponse([
          'event: meta\ndata: {"session_id":"s9","model":"deepseek"}\n\n' +
            'event: status\ndata: {"text":"正在查询房源…"}\n\n' +
            'event: token\ndata: {"text":"你"}\n\n' +
            'event: token\ndata: {"text":"好"}\n\n' +
            'event: done\ndata: {"sources":[{"label":"参考常见问题"}]}\n\n'
        ])
      )
    )
    const wrapper = await mountPanel()
    await sendMessage(wrapper, '你好')
    await vi.waitFor(() => {
      expect(wrapper.findAll('.bubble').length).toBe(2)
    })
    const bubbles = wrapper.findAll('.bubble')
    expect(bubbles[0].text()).toBe('你好')
    expect(bubbles[1].text()).toBe('你好')
    expect(wrapper.find('.src-tag').text()).toBe('参考常见问题')
    expect(localStorage.getItem('ai-chat-session-id')).toBe('s9')
    expect(wrapper.find('.status-line').exists()).toBe(false)
  })

  it('renders error bubble with support phone when the error event has no content', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(streamResponse(['event: error\ndata: {"message":""}\n\n']))
    )
    const wrapper = await mountPanel()
    await sendMessage(wrapper, '在吗')
    await vi.waitFor(() => {
      expect(wrapper.find('.bubble.error').exists()).toBe(true)
    })
    const errorBubble = wrapper.find('.bubble.error')
    expect(errorBubble.text()).toContain('服务暂时不可用，请稍后重试')
    expect(errorBubble.text()).toContain('0755-36527999')
    expect(errorBubble.find('.err-call').attributes('href')).toBe('tel:07553652799')
  })

  it('keeps partial content and toasts when error arrives mid-stream', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        streamResponse([
          'event: token\ndata: {"text":"你好"}\n\n',
          'event: error\ndata: {"message":"服务暂不可用，请稍后再试"}\n\n'
        ])
      )
    )
    const wrapper = await mountPanel()
    await sendMessage(wrapper, '在吗')
    await vi.waitFor(() => {
      expect(mockedToast).toHaveBeenCalledWith('服务暂不可用，请稍后再试')
    })
    expect(wrapper.find('.bubble.error').exists()).toBe(false)
    expect(wrapper.findAll('.bubble')[1].text()).toBe('你好')
  })

  it('aborts generation via stop button and keeps partial content', async () => {
    let streamController: ReadableStreamDefaultController<Uint8Array>
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        streamController = c
        c.enqueue(encoder.encode('event: token\ndata: {"text":"正在查"}\n\n'))
      },
      pull() {
        return new Promise(() => {})
      }
    })
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init: RequestInit) => {
        init.signal!.addEventListener('abort', () => {
          streamController!.error(new DOMException('The operation was aborted.', 'AbortError'))
        })
        return Promise.resolve(new Response(stream))
      })
    )
    const wrapper = await mountPanel()
    await sendMessage(wrapper, '附近房源有哪些')
    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('停止')
    })
    const stopButton = wrapper.findAll('button').find((b) => b.text().includes('停止'))
    await stopButton!.trigger('click')
    await vi.waitFor(() => {
      expect(wrapper.findAll('button').find((b) => b.text().includes('发送'))).toBeTruthy()
    })
    const bubbles = wrapper.findAll('.bubble')
    expect(bubbles[1].text()).toBe('正在查')
    expect(wrapper.find('.bubble.error').exists()).toBe(false)
    expect(mockedToast).not.toHaveBeenCalled()
  })

  it('does not send an empty message', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const wrapper = await mountPanel()
    await wrapper.find('.chat-input input').setValue('   ')
    const sendButton = wrapper.findAll('button').find((b) => b.text().includes('发送'))
    expect(sendButton!.attributes('disabled')).toBeDefined()
    await sendButton!.trigger('click')
    await flushPromises()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('clears history on new chat and generates a new session id', async () => {
    localStorage.setItem('ai-chat-session-id', 's1')
    mockedGetChatHistory.mockResolvedValue({
      sessionId: 's1',
      rounds: 1,
      updatedAt: null,
      messages: [{ role: 'user', content: '你好' }, { role: 'assistant', content: '你好，有什么可以帮你？' }]
    })
    mockedClearChatSession.mockResolvedValue(undefined)
    const wrapper = await mountPanel()
    await wrapper.find('.new-chat').trigger('click')
    await flushPromises()
    expect(mockedClearChatSession).toHaveBeenCalledWith('s1')
    expect(wrapper.findAll('.bubble').length).toBe(0)
    expect(wrapper.text()).toContain('你好，我是智能管家小悦')
    const newId = localStorage.getItem('ai-chat-session-id')
    expect(newId).toBeTruthy()
    expect(newId).not.toBe('s1')
  })

  it('toasts but still clears the list when deleting the old session fails', async () => {
    localStorage.setItem('ai-chat-session-id', 's1')
    mockedGetChatHistory.mockResolvedValue({
      sessionId: 's1',
      rounds: 1,
      updatedAt: null,
      messages: [{ role: 'user', content: '你好' }, { role: 'assistant', content: '你好，有什么可以帮你？' }]
    })
    mockedClearChatSession.mockRejectedValue(new Error('网络异常，请稍后重试'))
    const wrapper = await mountPanel()
    await wrapper.find('.new-chat').trigger('click')
    await flushPromises()
    expect(mockedToast).toHaveBeenCalledWith('网络异常，请稍后重试')
    expect(wrapper.findAll('.bubble').length).toBe(0)
    expect(localStorage.getItem('ai-chat-session-id')).not.toBe('s1')
  })
})
