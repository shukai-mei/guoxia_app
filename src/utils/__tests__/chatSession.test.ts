import { beforeEach, describe, expect, it } from 'vitest'
import {
  dropChatSessionId,
  getChatSessionId,
  getOrCreateChatSessionId,
  persistChatSessionId,
  resetChatSessionId
} from '../chatSession'

describe('chatSession', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('creates and persists a new id when none exists', () => {
    expect(getChatSessionId()).toBeNull()
    const id = getOrCreateChatSessionId()
    expect(id).toBeTruthy()
    expect(getOrCreateChatSessionId()).toBe(id)
  })

  it('reuses the persisted id', () => {
    persistChatSessionId('existing-session')
    expect(getOrCreateChatSessionId()).toBe('existing-session')
  })

  it('reset replaces the id with a new one', () => {
    persistChatSessionId('old-session')
    const next = resetChatSessionId()
    expect(next).toBeTruthy()
    expect(next).not.toBe('old-session')
    expect(getChatSessionId()).toBe(next)
  })

  it('drop removes the persisted id', () => {
    persistChatSessionId('old-session')
    dropChatSessionId()
    expect(getChatSessionId()).toBeNull()
  })
})
