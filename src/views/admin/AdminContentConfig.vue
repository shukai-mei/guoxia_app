<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { showConfirmDialog, showSuccessToast, showToast } from 'vant'
import {
  adminDeleteKbDoc,
  adminGetFaq,
  adminGetKbDocs,
  adminGetViewingRules,
  adminSaveKbDoc,
  adminUpdateFaq,
  adminUpdateViewingRules
} from '../../api'
import type { FaqItem, KbDoc } from '../../api/types'
import { errorMessageOf } from '../../utils/error'
import { generatePseudoIdentity } from '../../utils/identity'
import { formatDateTime } from '../../utils/format'

const faqText = ref('')
const rulesText = ref('')

const loading = ref(true)
const loadError = ref('')
const submitting = ref(false)

const activeTab = ref(0)

const docs = ref<KbDoc[]>([])
const docsLoading = ref(true)
const docsError = ref('')

const editorVisible = ref(false)
const editorTitle = ref('')
const editorContent = ref('')
const editorSaving = ref(false)
const editingDocId = ref<string | null>(null)

async function load() {
  loading.value = true
  loadError.value = ''
  try {
    const [faq, rules] = await Promise.all([
      adminGetFaq(),
      adminGetViewingRules()
    ])
    faqText.value = faq.items
      .map((item) => `${item.question} | ${item.answer}`)
      .join('\n')
    rulesText.value = rules.items.join('\n')
  } catch (error) {
    loadError.value = errorMessageOf(error)
  } finally {
    loading.value = false
  }
}

async function loadDocs() {
  docsLoading.value = true
  docsError.value = ''
  try {
    docs.value = await adminGetKbDocs()
  } catch (error) {
    docsError.value = errorMessageOf(error)
  } finally {
    docsLoading.value = false
  }
}

function parseFaqLines(text: string): { items: FaqItem[]; error: string } {
  const items: FaqItem[] = []
  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim()
    if (!trimmed) {
      continue
    }
    const sep = trimmed.indexOf('|')
    if (sep === -1) {
      return { items: [], error: `第 ${i + 1} 行缺少「|」分隔符` }
    }
    const question = trimmed.slice(0, sep).trim()
    const answer = trimmed.slice(sep + 1).trim()
    if (!question || !answer) {
      return { items: [], error: `第 ${i + 1} 行问题或答案不能为空` }
    }
    items.push({ question, answer })
  }
  return { items, error: '' }
}

function parseRulesLines(text: string): { items: string[]; error: string } {
  const items: string[] = []
  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim()
    if (!trimmed) {
      return { items: [], error: `第 ${i + 1} 行不能为空` }
    }
    items.push(trimmed)
  }
  return { items, error: '' }
}

async function onSubmit() {
  if (submitting.value) {
    return
  }
  const faqResult = parseFaqLines(faqText.value)
  if (faqResult.error) {
    showToast(faqResult.error)
    return
  }
  const rulesResult = parseRulesLines(rulesText.value)
  if (rulesResult.error) {
    showToast(rulesResult.error)
    return
  }
  submitting.value = true
  try {
    await adminUpdateFaq({ items: faqResult.items })
    await adminUpdateViewingRules({ items: rulesResult.items })
    showSuccessToast('保存成功')
  } catch (error) {
    showToast(errorMessageOf(error))
  } finally {
    submitting.value = false
  }
}

function openCreateDoc() {
  editingDocId.value = null
  editorTitle.value = ''
  editorContent.value = ''
  editorVisible.value = true
}

function openEditDoc(doc: KbDoc) {
  editingDocId.value = doc.docId
  editorTitle.value = doc.title
  editorContent.value = doc.content
  editorVisible.value = true
}

function validateDoc(): string {
  const title = editorTitle.value.trim()
  if (!title) {
    return '标题不能为空'
  }
  if (title.length > 100) {
    return '标题不能超过 100 字'
  }
  const content = editorContent.value.trim()
  if (!content) {
    return '正文不能为空'
  }
  if (content.length > 20000) {
    return '正文不能超过 20000 字'
  }
  return ''
}

async function onSaveDoc() {
  if (editorSaving.value) {
    return
  }
  const invalid = validateDoc()
  if (invalid) {
    showToast(invalid)
    return
  }
  editorSaving.value = true
  try {
    await adminSaveKbDoc(editingDocId.value ?? generatePseudoIdentity(), {
      title: editorTitle.value.trim(),
      content: editorContent.value.trim()
    })
    showSuccessToast('保存成功')
    editorVisible.value = false
    await loadDocs()
  } catch (error) {
    showToast(errorMessageOf(error))
  } finally {
    editorSaving.value = false
  }
}

async function onDeleteDoc(doc: KbDoc) {
  try {
    await showConfirmDialog({
      title: '确认删除',
      message: `确定删除文档「${doc.title}」吗？`
    })
  } catch {
    return
  }
  try {
    await adminDeleteKbDoc(doc.docId)
    showSuccessToast('删除成功')
    await loadDocs()
  } catch (error) {
    showToast(errorMessageOf(error))
  }
}

onMounted(load)
onMounted(loadDocs)
</script>

<template>
  <div>
    <van-nav-bar title="咨询内容配置" />

    <div class="page">
      <div class="page-content">
        <van-loading v-if="loading" class="state-block" color="#1989fa">
          加载中...
        </van-loading>

        <van-empty v-else-if="loadError" image="error" :description="loadError">
          <van-button size="small" type="primary" @click="load">重试</van-button>
        </van-empty>

        <template v-else>
          <van-tabs v-model:active="activeTab" :lazy-render="false">
            <van-tab title="常见咨询问题">
              <div class="section-card">
                <div class="section-title">常见咨询问题</div>
                <div class="section-hint">每行一条，格式：问题 | 答案（按第一个 | 切分）</div>
                <van-field
                  v-model="faqText"
                  type="textarea"
                  rows="8"
                  placeholder="例如：如何预约看房？ | 在房源详情页填写信息后提交即可"
                />
              </div>
            </van-tab>

            <van-tab title="看房规则须知">
              <div class="section-card">
                <div class="section-title">看房规则须知</div>
                <div class="section-hint">每行一条，展示在「我的预约」页面顶部</div>
                <van-field
                  v-model="rulesText"
                  type="textarea"
                  rows="4"
                  placeholder="例如：看房期间请勿破坏房内设施"
                />
              </div>
            </van-tab>

            <van-tab title="政策文档">
              <div class="docs-pane">
                <div class="docs-toolbar">
                  <van-button size="small" type="primary" @click="openCreateDoc">
                    新建文档
                  </van-button>
                </div>

                <van-loading v-if="docsLoading" class="state-block" color="#1989fa">
                  加载中...
                </van-loading>

                <div v-else-if="docsError" class="docs-state">
                  <div class="docs-error">{{ docsError }}</div>
                  <van-button size="small" plain type="primary" @click="loadDocs">
                    重试
                  </van-button>
                </div>

                <van-empty v-else-if="docs.length === 0" description="暂无政策文档" />

                <div v-else class="doc-list">
                  <div v-for="doc in docs" :key="doc.docId" class="doc-row">
                    <div class="doc-info">
                      <div class="doc-title">{{ doc.title }}</div>
                      <div class="doc-time">{{ formatDateTime(doc.updatedAt) }}</div>
                    </div>
                    <div class="doc-actions">
                      <van-button size="mini" plain type="primary" @click="openEditDoc(doc)">
                        编辑
                      </van-button>
                      <van-button size="mini" plain type="danger" @click="onDeleteDoc(doc)">
                        删除
                      </van-button>
                    </div>
                  </div>
                </div>
              </div>
            </van-tab>
          </van-tabs>

          <div v-if="activeTab !== 2" class="submit-wrap">
            <van-button
              round
              block
              type="primary"
              :loading="submitting"
              @click="onSubmit"
            >
              保存内容
            </van-button>
          </div>
        </template>
      </div>
    </div>

    <van-popup v-model:show="editorVisible" position="bottom" round>
      <div class="doc-editor">
        <div class="editor-head">
          <span class="editor-title">{{ editingDocId ? '编辑文档' : '新建文档' }}</span>
          <van-icon name="cross" class="editor-close" @click="editorVisible = false" />
        </div>
        <van-field
          v-model="editorTitle"
          label="标题"
          placeholder="请输入文档标题"
        />
        <van-field
          v-model="editorContent"
          label="正文"
          type="textarea"
          rows="8"
          autosize
          placeholder="请输入文档正文"
        />
        <div class="editor-actions">
          <van-button
            round
            block
            type="primary"
            :loading="editorSaving"
            @click="onSaveDoc"
          >
            保存文档
          </van-button>
        </div>
      </div>
    </van-popup>
  </div>
</template>

<style scoped>
.state-block {
  display: flex;
  justify-content: center;
  padding: 48px 0;
}

.section-card {
  background: #fff;
  border-radius: 8px;
  margin: 12px 16px 0;
  padding: 12px;
}

.section-title {
  font-size: 14px;
  font-weight: 600;
}

.section-hint {
  margin: 4px 0 8px;
  font-size: 12px;
  color: #969799;
}

.submit-wrap {
  padding: 16px;
}

.docs-pane {
  padding: 12px 16px;
}

.docs-toolbar {
  display: flex;
  justify-content: flex-end;
  margin-bottom: 12px;
}

.docs-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 32px 0;
}

.docs-error {
  font-size: 13px;
  color: #969799;
}

.doc-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.doc-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  background: #fff;
  border-radius: 8px;
  padding: 12px;
}

.doc-info {
  flex: 1;
  min-width: 0;
}

.doc-title {
  font-size: 14px;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.doc-time {
  margin-top: 4px;
  font-size: 12px;
  color: #969799;
}

.doc-actions {
  display: flex;
  gap: 8px;
  flex-shrink: 0;
}

.doc-editor {
  padding: 16px;
  padding-bottom: calc(16px + env(safe-area-inset-bottom));
}

.editor-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.editor-title {
  font-size: 15px;
  font-weight: 600;
}

.editor-close {
  font-size: 18px;
  color: #969799;
  cursor: pointer;
}

.editor-actions {
  margin-top: 16px;
}
</style>
