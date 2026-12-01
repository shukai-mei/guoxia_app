import { describe, expect, it, vi, beforeEach } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import type { VueWrapper } from '@vue/test-utils'
import Vant from 'vant'
import AdminContentConfig from '../admin/AdminContentConfig.vue'

vi.mock('vant', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vant')>()
  return {
    ...actual,
    showToast: vi.fn(),
    showSuccessToast: vi.fn(),
    showConfirmDialog: vi.fn()
  }
})

vi.mock('../../api', () => ({
  adminGetFaq: vi.fn(),
  adminGetViewingRules: vi.fn(),
  adminUpdateFaq: vi.fn(),
  adminUpdateViewingRules: vi.fn(),
  adminGetKbDocs: vi.fn(),
  adminSaveKbDoc: vi.fn(),
  adminDeleteKbDoc: vi.fn()
}))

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

const mockedGetFaq = vi.mocked(adminGetFaq)
const mockedGetRules = vi.mocked(adminGetViewingRules)
const mockedUpdateFaq = vi.mocked(adminUpdateFaq)
const mockedUpdateRules = vi.mocked(adminUpdateViewingRules)
const mockedGetDocs = vi.mocked(adminGetKbDocs)
const mockedSaveDoc = vi.mocked(adminSaveKbDoc)
const mockedDeleteDoc = vi.mocked(adminDeleteKbDoc)
const mockedConfirmDialog = vi.mocked(showConfirmDialog)

const DOCS = [
  {
    docId: 'd1',
    title: '租赁政策',
    content: '租赁押金为一个月租金。',
    updatedAt: '2026-12-01 16:30:00'
  },
  {
    docId: 'd2',
    title: '退租流程',
    content: '提前 30 天通知管家办理退租。',
    updatedAt: '2026-11-28T10:00:00'
  }
]

async function mountComponent() {
  const wrapper = mount(AdminContentConfig, { global: { plugins: [Vant] } })
  await flushPromises()
  return wrapper
}

function textareas(wrapper: VueWrapper) {
  return wrapper.findAll('textarea')
}

function popupEditor(wrapper: VueWrapper) {
  return wrapper.find('.doc-editor')
}

async function setPopupValue(wrapper: VueWrapper, selector: string, value: string) {
  const el = wrapper.get(selector).element as HTMLInputElement | HTMLTextAreaElement
  el.value = value
  el.dispatchEvent(new Event('input'))
  await flushPromises()
}

function clickPopup(wrapper: VueWrapper, selector: string) {
  const el = wrapper.get(selector).element as HTMLElement
  el.dispatchEvent(new MouseEvent('click', { bubbles: true }))
}

async function openCreateDoc(wrapper: VueWrapper) {
  const button = wrapper.findAll('button').find((b) => b.text().includes('新建文档'))
  await button!.trigger('click')
  await flushPromises()
}

beforeEach(() => {
  vi.clearAllMocks()
  mockedGetFaq.mockResolvedValue({
    items: [
      { question: '如何预约看房？', answer: '在房源详情页填写信息后提交即可' },
      { question: '房门密码如何获取？', answer: '密码将在预约时段前 5 分钟自动下发' }
    ]
  })
  mockedGetRules.mockResolvedValue({
    items: ['看房期间请勿破坏房内设施', '如有满意房源，可联系管家走签约流程']
  })
  mockedGetDocs.mockResolvedValue([])
  mockedConfirmDialog.mockResolvedValue(undefined)
})

describe('AdminContentConfig', () => {
  it('echoes faq and rules as lines on load', async () => {
    const wrapper = await mountComponent()
    const areas = textareas(wrapper)
    expect(areas.length).toBe(2)
    expect(areas[0].element.value).toBe(
      '如何预约看房？ | 在房源详情页填写信息后提交即可\n房门密码如何获取？ | 密码将在预约时段前 5 分钟自动下发'
    )
    expect(areas[1].element.value).toBe(
      '看房期间请勿破坏房内设施\n如有满意房源，可联系管家走签约流程'
    )
  })

  it('submits parsed structured payloads on save', async () => {
    mockedUpdateFaq.mockResolvedValue({ items: [] })
    mockedUpdateRules.mockResolvedValue({ items: [] })
    const wrapper = await mountComponent()
    const areas = textareas(wrapper)
    await areas[0].setValue('如何预约看房？ | 在房源详情页填写信息后提交即可\n答案含 | 的内容 | 切分到答案侧')
    await areas[1].setValue('规则一\n规则二')
    await wrapper.find('.submit-wrap button').trigger('click')
    await flushPromises()
    expect(mockedUpdateFaq).toHaveBeenCalledWith({
      items: [
        { question: '如何预约看房？', answer: '在房源详情页填写信息后提交即可' },
        { question: '答案含', answer: '的内容 | 切分到答案侧' }
      ]
    })
    expect(mockedUpdateRules).toHaveBeenCalledWith({
      items: ['规则一', '规则二']
    })
    expect(showSuccessToast).toHaveBeenCalledWith('保存成功')
  })

  it('blocks submit when faq line lacks separator', async () => {
    const wrapper = await mountComponent()
    await textareas(wrapper)[0].setValue('没有分隔符的行')
    await wrapper.find('.submit-wrap button').trigger('click')
    expect(showToast).toHaveBeenCalledWith('第 1 行缺少「|」分隔符')
    expect(mockedUpdateFaq).not.toHaveBeenCalled()
    expect(mockedUpdateRules).not.toHaveBeenCalled()
  })

  it('blocks submit when faq question or answer is empty', async () => {
    const wrapper = await mountComponent()
    const areas = textareas(wrapper)
    await areas[0].setValue('正常问题 | 正常答案\n问题为空 |')
    await wrapper.find('.submit-wrap button').trigger('click')
    expect(showToast).toHaveBeenCalledWith('第 2 行问题或答案不能为空')
    expect(mockedUpdateFaq).not.toHaveBeenCalled()
    await areas[0].setValue('| 答案为空')
    await wrapper.find('.submit-wrap button').trigger('click')
    expect(showToast).toHaveBeenCalledWith('第 1 行问题或答案不能为空')
    expect(mockedUpdateFaq).not.toHaveBeenCalled()
  })

  it('blocks submit when rules contains empty line', async () => {
    const wrapper = await mountComponent()
    await textareas(wrapper)[1].setValue('规则一\n\n规则二')
    await wrapper.find('.submit-wrap button').trigger('click')
    expect(showToast).toHaveBeenCalledWith('第 2 行不能为空')
    expect(mockedUpdateFaq).not.toHaveBeenCalled()
    expect(mockedUpdateRules).not.toHaveBeenCalled()
  })

  it('skips blank faq lines on save', async () => {
    mockedUpdateFaq.mockResolvedValue({ items: [] })
    mockedUpdateRules.mockResolvedValue({ items: [] })
    const wrapper = await mountComponent()
    const areas = textareas(wrapper)
    await areas[0].setValue('问题一 | 答案一\n\n问题二 | 答案二')
    await wrapper.find('.submit-wrap button').trigger('click')
    await flushPromises()
    expect(mockedUpdateFaq).toHaveBeenCalledWith({
      items: [
        { question: '问题一', answer: '答案一' },
        { question: '问题二', answer: '答案二' }
      ]
    })
  })

  it('shows backend error message and keeps textarea content on save failure', async () => {
    mockedUpdateFaq.mockRejectedValue(new Error('问题最多 50 条'))
    const wrapper = await mountComponent()
    const areas = textareas(wrapper)
    await areas[0].setValue('问题一 | 答案一')
    await wrapper.find('.submit-wrap button').trigger('click')
    await flushPromises()
    expect(showToast).toHaveBeenCalledWith('问题最多 50 条')
    expect(areas[0].element.value).toBe('问题一 | 答案一')
    expect(showSuccessToast).not.toHaveBeenCalled()
  })

  it('shows error with retry on load failure and recovers', async () => {
    mockedGetFaq.mockRejectedValueOnce(new Error('网络异常，请稍后重试'))
    const wrapper = await mountComponent()
    expect(wrapper.text()).toContain('网络异常，请稍后重试')
    mockedGetFaq.mockResolvedValueOnce({
      items: [{ question: '问题一', answer: '答案一' }]
    })
    await wrapper.find('.van-empty button').trigger('click')
    await flushPromises()
    expect(textareas(wrapper)[0].element.value).toBe('问题一 | 答案一')
  })

  it('echoes policy docs with title and updated time', async () => {
    mockedGetDocs.mockResolvedValue(DOCS)
    const wrapper = await mountComponent()
    expect(wrapper.text()).toContain('租赁政策')
    expect(wrapper.text()).toContain('2026-12-01 16:30')
    expect(wrapper.text()).toContain('退租流程')
    expect(wrapper.text()).toContain('2026-11-28 10:00')
    expect(wrapper.findAll('.doc-row').length).toBe(2)
  })

  it('blocks save when doc title or content is empty', async () => {
    const wrapper = await mountComponent()
    await openCreateDoc(wrapper)
    expect(popupEditor(wrapper).exists()).toBe(true)
    clickPopup(wrapper, '.doc-editor .editor-actions button')
    await flushPromises()
    expect(showToast).toHaveBeenCalledWith('标题不能为空')
    expect(mockedSaveDoc).not.toHaveBeenCalled()

    await setPopupValue(wrapper, '.doc-editor input', '租赁政策')
    clickPopup(wrapper, '.doc-editor .editor-actions button')
    await flushPromises()
    expect(showToast).toHaveBeenCalledWith('正文不能为空')
    expect(mockedSaveDoc).not.toHaveBeenCalled()
  })

  it('blocks save when title exceeds 100 chars', async () => {
    const wrapper = await mountComponent()
    await openCreateDoc(wrapper)
    await setPopupValue(wrapper, '.doc-editor input', '长'.repeat(101))
    await setPopupValue(wrapper, '.doc-editor textarea', '正文')
    clickPopup(wrapper, '.doc-editor .editor-actions button')
    await flushPromises()
    expect(showToast).toHaveBeenCalledWith('标题不能超过 100 字')
    expect(mockedSaveDoc).not.toHaveBeenCalled()
  })

  it('blocks save when content exceeds 20000 chars', async () => {
    const wrapper = await mountComponent()
    await openCreateDoc(wrapper)
    await setPopupValue(wrapper, '.doc-editor input', '租赁政策')
    await setPopupValue(wrapper, '.doc-editor textarea', '正'.repeat(20001))
    clickPopup(wrapper, '.doc-editor .editor-actions button')
    await flushPromises()
    expect(showToast).toHaveBeenCalledWith('正文不能超过 20000 字')
    expect(mockedSaveDoc).not.toHaveBeenCalled()
  })

  it('creates a doc with a generated id and refreshes on save success', async () => {
    mockedSaveDoc.mockResolvedValue({
      docId: 'new-id',
      title: '租赁政策',
      content: '正文内容',
      updatedAt: '2026-12-01 17:00:00'
    })
    const wrapper = await mountComponent()
    await openCreateDoc(wrapper)
    await setPopupValue(wrapper, '.doc-editor input', '租赁政策')
    await setPopupValue(wrapper, '.doc-editor textarea', '正文内容')
    clickPopup(wrapper, '.doc-editor .editor-actions button')
    await flushPromises()
    const [docId, input] = mockedSaveDoc.mock.calls[0]
    expect(docId).toBeTruthy()
    expect(input).toEqual({ title: '租赁政策', content: '正文内容' })
    expect(showSuccessToast).toHaveBeenCalledWith('保存成功')
    expect(popupEditor(wrapper).isVisible()).toBe(false)
    expect(mockedGetDocs).toHaveBeenCalledTimes(2)
  })

  it('edits an existing doc keeping its id', async () => {
    mockedGetDocs.mockResolvedValue(DOCS)
    mockedSaveDoc.mockResolvedValue({
      docId: 'd1',
      title: '租赁政策（修订）',
      content: '新的正文',
      updatedAt: '2026-12-01 17:00:00'
    })
    const wrapper = await mountComponent()
    const editButton = wrapper.findAll('button').find((b) => b.text().includes('编辑'))
    await editButton!.trigger('click')
    await flushPromises()
    expect(popupEditor(wrapper).text()).toContain('编辑文档')
    expect((wrapper.get('.doc-editor input').element as HTMLInputElement).value).toBe('租赁政策')
    await setPopupValue(wrapper, '.doc-editor textarea', '新的正文')
    clickPopup(wrapper, '.doc-editor .editor-actions button')
    await flushPromises()
    expect(mockedSaveDoc).toHaveBeenCalledWith('d1', { title: '租赁政策', content: '新的正文' })
  })

  it('keeps editor content when save fails', async () => {
    mockedSaveDoc.mockRejectedValue(new Error('文档保存失败'))
    const wrapper = await mountComponent()
    await openCreateDoc(wrapper)
    await setPopupValue(wrapper, '.doc-editor input', '租赁政策')
    await setPopupValue(wrapper, '.doc-editor textarea', '正文内容')
    clickPopup(wrapper, '.doc-editor .editor-actions button')
    await flushPromises()
    expect(showToast).toHaveBeenCalledWith('文档保存失败')
    expect(popupEditor(wrapper).exists()).toBe(true)
    expect((wrapper.get('.doc-editor input').element as HTMLInputElement).value).toBe('租赁政策')
    expect((wrapper.get('.doc-editor textarea').element as HTMLTextAreaElement).value).toBe('正文内容')
  })

  it('asks for confirmation before deleting and refreshes after', async () => {
    mockedGetDocs.mockResolvedValue(DOCS)
    mockedDeleteDoc.mockResolvedValue(undefined)
    const wrapper = await mountComponent()
    const deleteButton = wrapper.findAll('button').find((b) => b.text().includes('删除'))
    await deleteButton!.trigger('click')
    await flushPromises()
    expect(mockedConfirmDialog).toHaveBeenCalledWith({
      title: '确认删除',
      message: '确定删除文档「租赁政策」吗？'
    })
    expect(mockedDeleteDoc).toHaveBeenCalledWith('d1')
    expect(showSuccessToast).toHaveBeenCalledWith('删除成功')
    expect(mockedGetDocs).toHaveBeenCalledTimes(2)
  })

  it('keeps the doc when deletion is cancelled', async () => {
    mockedGetDocs.mockResolvedValue(DOCS)
    mockedConfirmDialog.mockRejectedValue('cancel')
    const wrapper = await mountComponent()
    const deleteButton = wrapper.findAll('button').find((b) => b.text().includes('删除'))
    await deleteButton!.trigger('click')
    await flushPromises()
    expect(mockedDeleteDoc).not.toHaveBeenCalled()
    expect(wrapper.findAll('.doc-row').length).toBe(2)
  })
})
