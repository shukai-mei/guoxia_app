import { generatePseudoIdentity } from './identity'

const STORAGE_KEY = 'ai-chat-session-id'

export function getChatSessionId(): string | null {
  return localStorage.getItem(STORAGE_KEY)
}

export function getOrCreateChatSessionId(): string {
  const existing = getChatSessionId()
  if (existing) {
    return existing
  }
  const created = generatePseudoIdentity()
  localStorage.setItem(STORAGE_KEY, created)
  return created
}

export function resetChatSessionId(): string {
  const created = generatePseudoIdentity()
  localStorage.setItem(STORAGE_KEY, created)
  return created
}

export function dropChatSessionId(): void {
  localStorage.removeItem(STORAGE_KEY)
}

export function persistChatSessionId(sessionId: string): void {
  localStorage.setItem(STORAGE_KEY, sessionId)
}
