export interface ParsedSseEvent {
  event: string
  data: string
}

export interface SseParseResult {
  events: ParsedSseEvent[]
  rest: string
}

export function parseSseChunk(chunk: string): SseParseResult {
  const events: ParsedSseEvent[] = []
  const lines = chunk.split('\n')
  const lastCompleteIndex = chunk.endsWith('\n') ? lines.length - 1 : lines.length - 2

  let eventName = ''
  const dataLines: string[] = []
  let restStart = 0
  const flush = () => {
    if (dataLines.length > 0) {
      events.push({ event: eventName, data: dataLines.join('\n') })
    }
    eventName = ''
    dataLines.length = 0
  }

  for (let i = 0; i <= lastCompleteIndex; i++) {
    const rawLine = lines[i]
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine
    if (line === '') {
      flush()
      restStart = i + 1
    } else if (line.startsWith(':')) {
      continue
    } else if (line.startsWith('event:')) {
      eventName = line.slice('event:'.length).trim()
    } else if (line.startsWith('data:')) {
      dataLines.push(line.slice('data:'.length).trimStart())
    }
  }

  return { events, rest: lines.slice(restStart).join('\n') }
}
