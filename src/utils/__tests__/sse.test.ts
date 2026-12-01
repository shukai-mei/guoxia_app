import { describe, expect, it } from 'vitest'
import { parseSseChunk } from '../sse'

describe('parseSseChunk', () => {
  it('parses a complete single event with event name and data', () => {
    const result = parseSseChunk('event: meta\ndata: {"session_id":"abc"}\n\n')
    expect(result.events).toEqual([{ event: 'meta', data: '{"session_id":"abc"}' }])
    expect(result.rest).toBe('')
  })

  it('joins multiple data lines into one payload', () => {
    const result = parseSseChunk('data: {"a":1,\ndata: "b":2}\n\n')
    expect(result.events).toEqual([{ event: '', data: '{"a":1,\n"b":2}' }])
  })

  it('splits fragmented events across chunks', () => {
    const first = parseSseChunk('event: token\nda')
    expect(first.events).toEqual([])
    expect(first.rest).toBe('event: token\nda')
    const second = parseSseChunk(first.rest + 'ta: {"text":"你"}\n\nevent: token\nda')
    expect(second.events).toEqual([{ event: 'token', data: '{"text":"你"}' }])
    expect(second.rest).toBe('event: token\nda')
    const third = parseSseChunk(second.rest + 'ta: {"text":"好"}\n\n')
    expect(third.events).toEqual([{ event: 'token', data: '{"text":"好"}' }])
    expect(third.rest).toBe('')
  })

  it('dispatches multiple events in one chunk', () => {
    const chunk =
      'event: status\ndata: {"text":"正在思考..."}\n\nevent: token\ndata: {"text":"你好"}\n\nevent: done\ndata: {"sources":[]}\n\n'
    const result = parseSseChunk(chunk)
    expect(result.events.map((e) => e.event)).toEqual(['status', 'token', 'done'])
    expect(result.events[2].data).toBe('{"sources":[]}')
  })

  it('ignores blank lines, comment lines and unknown fields', () => {
    const chunk = '\n: keep-alive\nid: 1\nretry: 3000\nevent: token\ndata: hi\n\n'
    const result = parseSseChunk(chunk)
    expect(result.events).toEqual([{ event: 'token', data: 'hi' }])
  })

  it('tolerates CRLF line endings', () => {
    const result = parseSseChunk('event: error\r\ndata: {"message":"x"}\r\n\r\n')
    expect(result.events).toEqual([{ event: 'error', data: '{"message":"x"}' }])
  })

  it('keeps an event without data unflushed', () => {
    const result = parseSseChunk('event: ping\n\n')
    expect(result.events).toEqual([])
    expect(result.rest).toBe('')
  })
})
