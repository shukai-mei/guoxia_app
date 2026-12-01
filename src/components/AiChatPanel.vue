<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue'
import { showToast } from 'vant'
import { sendChatMessage } from '../api/aiChat'
import { clearChatSession, getChatHistory } from '../api'
import { ApiError } from '../api/http'
import type { ChatSource } from '../api/types'
import { errorMessageOf } from '../utils/error'
import {
  dropChatSessionId,
  getChatSessionId,
  getOrCreateChatSessionId,
  persistChatSessionId,
  resetChatSessionId
} from '../utils/chatSession'

interface Message {
  role: 'user' | 'assistant'
  content: string
  sources?: ChatSource[]
  error?: string
}

const messages = ref<Message[]>([])
const input = ref('')
const sending = ref(false)
const statusText = ref('')
const sessionId = ref<string | null>(null)
const scrollRef = ref<HTMLElement | null>(null)

let abortController: AbortController | null = null

async function scrollToBottom() {
  await nextTick()
  const el = scrollRef.value
  if (el) {
    el.scrollTop = el.scrollHeight
  }
}

watch(messages, scrollToBottom, { deep: true })

function applyHistory(session: string, history: Message[]) {
  sessionId.value = session
  messages.value = history
  if (history.length === 0) {
    scrollToBottom()
  }
}

async function loadHistory() {
  const stored = getChatSessionId()
  if (!stored) {
    sessionId.value = getOrCreateChatSessionId()
    return
  }
  try {
    const history = await getChatHistory(stored)
    applyHistory(history.sessionId, history.messages.map((m) => ({ role: m.role, content: m.content })))
    if (history.sessionId !== stored) {
      persistChatSessionId(history.sessionId)
    }
  } catch (error) {
    if (error instanceof ApiError && error.code === 404) {
      dropChatSessionId()
      sessionId.value = getOrCreateChatSessionId()
    } else {
      showToast(errorMessageOf(error))
      // 历史拉取失败不阻塞使用；不携带旧 id，由服务端 meta 回填新会话
      sessionId.value = null
    }
  }
}

onMounted(loadHistory)

async function onSend() {
  const text = input.value.trim()
  if (!text || sending.value) {
    return
  }
  input.value = ''
  messages.value.push({ role: 'user', content: text })
  messages.value.push({ role: 'assistant', content: '' })
  const aiBubble = messages.value[messages.value.length - 1]
  statusText.value = ''
  sending.value = true
  const controller = new AbortController()
  abortController = controller
  await sendChatMessage({
    sessionId: sessionId.value,
    message: text,
    signal: controller.signal,
    onMeta: (payload) => {
      if (payload.session_id) {
        sessionId.value = payload.session_id
        persistChatSessionId(payload.session_id)
      }
    },
    onStatus: (text) => {
      statusText.value = text
    },
    onToken: (text) => {
      aiBubble.content += text
    },
    onDone: (payload) => {
      aiBubble.sources = payload.sources
    },
    onError: (message) => {
      if (aiBubble.content === '') {
        aiBubble.error = message === '' ? '服务暂时不可用，请稍后重试' : message
      } else {
        showToast(message)
      }
    }
  })
  if (aiBubble.content === '' && !aiBubble.error) {
    messages.value.pop()
  }
  statusText.value = ''
  abortController = null
  sending.value = false
}

function onStop() {
  abortController?.abort()
}

async function onNewChat() {
  if (sending.value) {
    return
  }
  const oldId = sessionId.value
  sessionId.value = resetChatSessionId()
  messages.value = []
  statusText.value = ''
  if (oldId) {
    try {
      await clearChatSession(oldId)
    } catch (error) {
      showToast(errorMessageOf(error))
    }
  }
}
</script>

<template>
  <div class="chat-panel">
    <div class="chat-toolbar">
      <div class="chat-title">智能管家小悦</div>
      <button class="new-chat" type="button" :disabled="sending" @click="onNewChat">
        新对话
      </button>
    </div>

    <div ref="scrollRef" class="chat-messages">
      <div v-if="messages.length === 0" class="chat-welcome">
        <div class="welcome-avatar">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.2" /><path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M18.7 5.3l-1.8 1.8M7.1 16.9l-1.8 1.8" /></svg>
        </div>
        <div class="welcome-title">你好，我是智能管家小悦</div>
        <div class="welcome-sub">关于看房、租房、政策的问题，都可以问我</div>
      </div>

      <div
        v-for="(message, index) in messages"
        :key="index"
        class="bubble-row"
        :class="message.role"
      >
        <div class="bubble" :class="{ error: message.error }">
          <template v-if="message.error">
            <div class="err-text">{{ message.error }}</div>
            <a class="err-call" href="tel:07553652799">致电客服 0755-36527999</a>
          </template>
          <template v-else>{{ message.content }}</template>
        </div>
        <div v-if="message.sources && message.sources.length > 0" class="sources">
          <span v-for="source in message.sources" :key="source.label" class="src-tag">
            {{ source.label }}
          </span>
        </div>
        <div
          v-if="sending && index === messages.length - 1 && message.role === 'assistant' && statusText"
          class="status-line"
        >
          {{ statusText }}
        </div>
      </div>
    </div>

    <div class="chat-input-bar">
      <van-field
        v-model="input"
        class="chat-input"
        placeholder="输入你的问题…"
        :disabled="sending"
        @keyup.enter="onSend"
      />
      <van-button
        v-if="sending"
        round
        class="stop-btn"
        type="default"
        @click="onStop"
      >
        停止
      </van-button>
      <van-button
        v-else
        round
        type="primary"
        :disabled="input.trim() === ''"
        @click="onSend"
      >
        发送
      </van-button>
    </div>
  </div>
</template>

<style scoped>
.chat-panel {
  background: #fff;
  border: 0.5px solid var(--line);
  border-radius: 14px;
  overflow: hidden;
  margin-bottom: 14px;
}

.chat-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px;
  border-bottom: 0.5px solid var(--line);
}

.chat-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--ink);
}

.new-chat {
  border: 0.5px solid var(--line);
  background: #fff;
  color: var(--sub);
  font-size: 12px;
  border-radius: 14px;
  padding: 4px 12px;
  cursor: pointer;
}

.new-chat:disabled {
  opacity: 0.5;
}

.chat-messages {
  max-height: 48vh;
  overflow-y: auto;
  padding: 14px;
  background: #fbf9f6;
}

.chat-welcome {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 20px 0 8px;
}

.welcome-avatar {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: linear-gradient(135deg, #f57c2a, #ff8a3d);
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
}

.welcome-avatar svg {
  width: 24px;
  height: 24px;
}

.welcome-title {
  margin-top: 10px;
  font-size: 13px;
  font-weight: 600;
  color: var(--ink);
}

.welcome-sub {
  margin-top: 4px;
  font-size: 11px;
  color: var(--muted);
}

.bubble-row {
  display: flex;
  flex-direction: column;
  margin-bottom: 12px;
}

.bubble-row.user {
  align-items: flex-end;
}

.bubble-row.assistant {
  align-items: flex-start;
}

.bubble {
  max-width: 82%;
  border-radius: 12px;
  padding: 10px 12px;
  font-size: 13px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}

.bubble-row.user .bubble {
  background: var(--brand);
  color: #fff;
  border-bottom-right-radius: 4px;
}

.bubble-row.assistant .bubble {
  background: #fff;
  color: var(--ink);
  border: 0.5px solid var(--line);
  border-bottom-left-radius: 4px;
}

.bubble.error {
  background: #fff7f0;
  border: 0.5px solid #f6dfc4;
  color: var(--ink);
}

.err-text {
  color: var(--ink);
}

.err-call {
  display: inline-block;
  margin-top: 8px;
  color: var(--brand-strong);
  font-weight: 500;
  text-decoration: none;
}

.sources {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 6px;
}

.src-tag {
  font-size: 11px;
  color: var(--muted);
  background: #f2eee8;
  border-radius: 10px;
  padding: 2px 8px;
}

.status-line {
  margin-top: 6px;
  font-size: 11px;
  color: var(--hint);
}

.chat-input-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-top: 0.5px solid var(--line);
}

.chat-input {
  flex: 1;
  background: #f7f4ef;
  border-radius: 18px;
  padding: 0 12px;
}

.stop-btn {
  flex-shrink: 0;
  color: var(--muted);
  border: 0.5px solid var(--line);
  background: #fff;
  font-size: 12px;
}
</style>
