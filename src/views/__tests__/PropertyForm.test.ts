import { describe, expect, it, vi, beforeEach } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mountAt } from './helpers'
import PropertyForm from '../admin/PropertyForm.vue'
import { ApiError } from '../../api/http'

vi.mock('vant', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vant')>()
  return {
    ...actual,
    showToast: vi.fn(),
    showSuccessToast: vi.fn()
  }
})

vi.mock('../../api', () => ({
  adminListBuildings: vi.fn(),
  adminGetProperty: vi.fn(),
  createProperty: vi.fn(),
  updateProperty: vi.fn()
}))

import { adminGetProperty, adminListBuildings, createProperty, updateProperty } from '../../api'
import { showToast } from 'vant'

const mockedListBuildings = vi.mocked(adminListBuildings)
const mockedAdminGetProperty = vi.mocked(adminGetProperty)
const mockedCreate = vi.mocked(createProperty)
const mockedUpdate = vi.mocked(updateProperty)

const BUILDINGS = [
  { id: 3, name: 'A栋', address: 'x', hasElevator: null, totalFloors: null, elevatorRatio: null, deliveryFacilities: null, livingExperience: null, slotStartTime: '06:00', slotEndTime: '14:00', slotDurationMinutes: 120, selfOpenSupported: true, housekeeper: null, media: [] },
  { id: 4, name: 'B栋', address: 'y', hasElevator: null, totalFloors: null, elevatorRatio: null, deliveryFacilities: null, livingExperience: null, slotStartTime: '06:00', slotEndTime: '14:00', slotDurationMinutes: 120, selfOpenSupported: true, housekeeper: null, media: [] }
]

async function fillBaseForm(wrapper: Awaited<ReturnType<typeof mountAt>>['wrapper']) {
  await wrapper.find('input[placeholder="请输入房源标题"]').setValue('阳光公寓')
  await wrapper.find('input[placeholder="请输入位置"]').setValue('幸福路 1 号')
  vmOf(wrapper).onLayoutConfirm({ selectedValues: ['两室一厅'] })
  await wrapper.find('input[placeholder="请输入面积"]').setValue('60')
  await wrapper.find('input[placeholder="请输入月租金"]').setValue('3000')
  await wrapper.find('input[placeholder="请输入联系方式"]').setValue('13800138000')
}

function vmOf(wrapper: Awaited<ReturnType<typeof mountAt>>['wrapper']) {
  return wrapper.vm as unknown as {
    onBuildingConfirm: (payload: { selectedValues: Array<string | number> }) => void
    onLayoutConfirm: (payload: { selectedValues: Array<string | number> }) => void
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mockedListBuildings.mockResolvedValue({ items: BUILDINGS, page: 1, size: 20, hasMore: false })
})

describe('PropertyForm', () => {
  it('requires building selection before submit', async () => {
    const { wrapper } = await mountAt(PropertyForm, '/admin/properties/new')
    await flushPromises()
    await fillBaseForm(wrapper)
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.find('.van-field__error-message').text()).toBe('请选择所属楼栋')
    expect(mockedCreate).not.toHaveBeenCalled()
  })

  it('submits payload with buildingId and only surrounding/video media groups', async () => {
    mockedCreate.mockResolvedValue({ id: 1 } as never)
    const { wrapper, replaceSpy } = await mountAt(PropertyForm, '/admin/properties/new')
    await flushPromises()
    await fillBaseForm(wrapper)
    vmOf(wrapper).onBuildingConfirm({ selectedValues: [BUILDINGS[0].id] })
    await flushPromises()
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(mockedCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        title: '阳光公寓',
        buildingId: 3,
        media: []
      })
    )
    expect(replaceSpy).toHaveBeenCalledWith('/admin/properties')
    expect(wrapper.text()).not.toContain('找房指引图')
  })

  it('echoes building and media in edit mode', async () => {
    mockedAdminGetProperty.mockResolvedValue({
      id: 5,
      title: '阳光公寓',
      location: '幸福路 1 号',
      layout: '两室一厅',
      area: 60,
      rent: 3000,
      description: null,
      contact: '13800138000',
      buildingId: 4,
      building: null,
      status: 'AVAILABLE',
      rentStatus: 'PENDING_RENT',
      ttlockLockId: 'TTLOCK-001',
      media: [
        { type: 'SURROUNDING', key: 's.jpg', url: 'https://signed/s.jpg', sortOrder: 0 },
        { type: 'VIDEO', key: 'v.mp4', url: 'https://signed/v.mp4', sortOrder: 0 }
      ]
    })
    const { wrapper } = await mountAt(PropertyForm, '/admin/properties/5/edit')
    await flushPromises()
    expect((wrapper.find('.van-field__control[readonly]').element as HTMLInputElement).value).toBe('B栋')
    expect(wrapper.find('img[src="https://signed/s.jpg"]').exists()).toBe(true)
    expect(wrapper.find('video[src="https://signed/v.mp4"]').exists()).toBe(true)
    expect(
      (wrapper.find('input[placeholder="选填，用于预约开始前自动派发房门密码"]').element as HTMLInputElement)
        .value
    ).toBe('TTLOCK-001')
    expect(mockedAdminGetProperty).toHaveBeenCalledWith('5')
  })

  it('echoes off-shelf property and saves successfully', async () => {
    mockedAdminGetProperty.mockResolvedValue({
      id: 6,
      title: '下架房源',
      location: '幸福路 2 号',
      layout: '一室一厅',
      area: 40,
      rent: 2000,
      description: null,
      contact: '13800138000',
      buildingId: 4,
      building: null,
      status: 'OFF_SHELF',
      rentStatus: 'PENDING_RENT',
      ttlockLockId: null,
      media: []
    })
    mockedUpdate.mockResolvedValue({ id: 6 } as never)
    const { wrapper, replaceSpy } = await mountAt(PropertyForm, '/admin/properties/6/edit')
    await flushPromises()
    expect(wrapper.text()).not.toContain('房源不存在')
    expect(
      (wrapper.find('input[placeholder="请输入房源标题"]').element as HTMLInputElement).value
    ).toBe('下架房源')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(mockedUpdate).toHaveBeenCalledWith(
      '6',
      expect.objectContaining({ title: '下架房源', buildingId: 4 })
    )
    expect(replaceSpy).toHaveBeenCalledWith('/admin/properties')
  })

  it('shows 房源不存在 when editing a missing property', async () => {
    mockedAdminGetProperty.mockRejectedValue(new ApiError(404, '房源不存在'))
    const { wrapper } = await mountAt(PropertyForm, '/admin/properties/999999/edit')
    await flushPromises()
    expect(wrapper.text()).toContain('房源不存在')
  })

  it('keeps buildingId in update payload', async () => {
    mockedAdminGetProperty.mockResolvedValue({
      id: 5,
      title: '阳光公寓',
      location: '幸福路 1 号',
      layout: '两室一厅',
      area: 60,
      rent: 3000,
      description: null,
      contact: '13800138000',
      buildingId: 4,
      building: null,
      status: 'AVAILABLE',
      rentStatus: 'PENDING_RENT',
      media: []
    })
    mockedUpdate.mockResolvedValue({ id: 5 } as never)
    const { wrapper } = await mountAt(PropertyForm, '/admin/properties/5/edit')
    await flushPromises()
    await wrapper.find('input[placeholder="请输入房源标题"]').setValue('阳光公寓改')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(mockedUpdate).toHaveBeenCalledWith(
      '5',
      expect.objectContaining({ title: '阳光公寓改', buildingId: 4 })
    )
  })

  it('submits optional ttlock lock id on create', async () => {
    mockedCreate.mockResolvedValue({ id: 1 } as never)
    const { wrapper } = await mountAt(PropertyForm, '/admin/properties/new')
    await flushPromises()
    await fillBaseForm(wrapper)
    await wrapper
      .find('input[placeholder="选填，用于预约开始前自动派发房门密码"]')
      .setValue('TTLOCK-002')
    vmOf(wrapper).onBuildingConfirm({ selectedValues: [BUILDINGS[0].id] })
    await flushPromises()
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(mockedCreate).toHaveBeenCalledWith(
      expect.objectContaining({ ttlockLockId: 'TTLOCK-002' })
    )
  })

  it('omits ttlock lock id when left empty', async () => {
    mockedCreate.mockResolvedValue({ id: 1 } as never)
    const { wrapper } = await mountAt(PropertyForm, '/admin/properties/new')
    await flushPromises()
    await fillBaseForm(wrapper)
    vmOf(wrapper).onBuildingConfirm({ selectedValues: [BUILDINGS[0].id] })
    await flushPromises()
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    const payload = mockedCreate.mock.calls[0]![0] as unknown as Record<string, unknown>
    expect(payload.ttlockLockId).toBeUndefined()
  })

  it('truncates ttlock lock id to 64 characters on input', async () => {
    mockedCreate.mockResolvedValue({ id: 1 } as never)
    const { wrapper } = await mountAt(PropertyForm, '/admin/properties/new')
    await flushPromises()
    await fillBaseForm(wrapper)
    await wrapper
      .find('input[placeholder="选填，用于预约开始前自动派发房门密码"]')
      .setValue('x'.repeat(65))
    vmOf(wrapper).onBuildingConfirm({ selectedValues: [BUILDINGS[0].id] })
    await flushPromises()
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(mockedCreate).toHaveBeenCalledWith(
      expect.objectContaining({ ttlockLockId: 'x'.repeat(64) })
    )
  })

  it('requires layout selection before submit', async () => {
    const { wrapper } = await mountAt(PropertyForm, '/admin/properties/new')
    await flushPromises()
    await wrapper.find('input[placeholder="请输入房源标题"]').setValue('阳光公寓')
    await wrapper.find('input[placeholder="请输入位置"]').setValue('幸福路 1 号')
    await wrapper.find('input[placeholder="请输入面积"]').setValue('60')
    await wrapper.find('input[placeholder="请输入月租金"]').setValue('3000')
    await wrapper.find('input[placeholder="请输入联系方式"]').setValue('13800138000')
    vmOf(wrapper).onBuildingConfirm({ selectedValues: [BUILDINGS[0].id] })
    await flushPromises()
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.find('.van-field__error-message').text()).toBe('请选择户型')
    expect(mockedCreate).not.toHaveBeenCalled()
  })

  it('submits selected layout from enum picker', async () => {
    mockedCreate.mockResolvedValue({ id: 1 } as never)
    const { wrapper } = await mountAt(PropertyForm, '/admin/properties/new')
    await flushPromises()
    await wrapper.find('input[placeholder="请输入房源标题"]').setValue('阳光公寓')
    await wrapper.find('input[placeholder="请输入位置"]').setValue('幸福路 1 号')
    vmOf(wrapper).onLayoutConfirm({ selectedValues: ['四室及以上'] })
    await wrapper.find('input[placeholder="请输入面积"]').setValue('60')
    await wrapper.find('input[placeholder="请输入月租金"]').setValue('3000')
    await wrapper.find('input[placeholder="请输入联系方式"]').setValue('13800138000')
    vmOf(wrapper).onBuildingConfirm({ selectedValues: [BUILDINGS[0].id] })
    await flushPromises()
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(mockedCreate).toHaveBeenCalledWith(
      expect.objectContaining({ layout: '四室及以上' })
    )
  })

  it('submits floor when filled and omits it when empty', async () => {
    mockedCreate.mockResolvedValue({ id: 1 } as never)
    const { wrapper } = await mountAt(PropertyForm, '/admin/properties/new')
    await flushPromises()
    await fillBaseForm(wrapper)
    await wrapper.find('input[placeholder="选填，请输入楼层"]').setValue('12')
    vmOf(wrapper).onBuildingConfirm({ selectedValues: [BUILDINGS[0].id] })
    await flushPromises()
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(mockedCreate).toHaveBeenCalledWith(expect.objectContaining({ floor: 12 }))

    vi.clearAllMocks()
    mockedListBuildings.mockResolvedValue({ items: BUILDINGS, page: 1, size: 20, hasMore: false })
    mockedCreate.mockResolvedValue({ id: 1 } as never)
    const { wrapper: wrapper2 } = await mountAt(PropertyForm, '/admin/properties/new')
    await flushPromises()
    await fillBaseForm(wrapper2)
    vmOf(wrapper2).onBuildingConfirm({ selectedValues: [BUILDINGS[0].id] })
    await flushPromises()
    await wrapper2.find('form').trigger('submit')
    await flushPromises()
    const payload = mockedCreate.mock.calls[0]![0] as unknown as Record<string, unknown>
    expect(payload.floor).toBeUndefined()
  })

  it('rejects invalid floor values', async () => {
    mockedCreate.mockResolvedValue({ id: 1 } as never)
    const { wrapper } = await mountAt(PropertyForm, '/admin/properties/new')
    await flushPromises()
    await fillBaseForm(wrapper)
    await wrapper.find('input[placeholder="选填，请输入楼层"]').setValue('0')
    vmOf(wrapper).onBuildingConfirm({ selectedValues: [BUILDINGS[0].id] })
    await flushPromises()
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(showToast).toHaveBeenCalledWith('楼层需为正整数')
    expect(mockedCreate).not.toHaveBeenCalled()
  })

  it('echoes layout and floor in edit mode and submits floor', async () => {
    mockedAdminGetProperty.mockResolvedValue({
      id: 5,
      title: '阳光公寓',
      location: '幸福路 1 号',
      layout: '三室一厅',
      floor: 8,
      area: 60,
      rent: 3000,
      description: null,
      contact: '13800138000',
      buildingId: 4,
      building: null,
      status: 'AVAILABLE',
      rentStatus: 'PENDING_RENT',
      ttlockLockId: null,
      media: []
    })
    mockedUpdate.mockResolvedValue({ id: 5 } as never)
    const { wrapper } = await mountAt(PropertyForm, '/admin/properties/5/edit')
    await flushPromises()
    const readonlyFields = wrapper.findAll('.van-field__control[readonly]')
    expect((readonlyFields[1].element as HTMLInputElement).value).toBe('三室一厅')
    expect(
      (wrapper.find('input[placeholder="选填，请输入楼层"]').element as HTMLInputElement).value
    ).toBe('8')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(mockedUpdate).toHaveBeenCalledWith(
      '5',
      expect.objectContaining({ layout: '三室一厅', floor: 8 })
    )
  })

  it('keeps legacy non-enum layout selectable in edit mode', async () => {
    mockedAdminGetProperty.mockResolvedValue({
      id: 5,
      title: '阳光公寓',
      location: '幸福路 1 号',
      layout: '三房一厅',
      floor: null,
      area: 60,
      rent: 3000,
      description: null,
      contact: '13800138000',
      buildingId: 4,
      building: null,
      status: 'AVAILABLE',
      rentStatus: 'PENDING_RENT',
      ttlockLockId: null,
      media: []
    })
    mockedUpdate.mockResolvedValue({ id: 5 } as never)
    const { wrapper } = await mountAt(PropertyForm, '/admin/properties/5/edit')
    await flushPromises()
    const readonlyFields = wrapper.findAll('.van-field__control[readonly]')
    expect((readonlyFields[1].element as HTMLInputElement).value).toBe('三房一厅')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(mockedUpdate).toHaveBeenCalledWith(
      '5',
      expect.objectContaining({ layout: '三房一厅' })
    )
  })
})
