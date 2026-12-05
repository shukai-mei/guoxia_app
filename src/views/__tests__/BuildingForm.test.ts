import { describe, expect, it, vi, beforeEach } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { mountAt } from './helpers'
import BuildingForm from '../admin/BuildingForm.vue'

vi.mock('vant', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vant')>()
  return {
    ...actual,
    showToast: vi.fn(),
    showSuccessToast: vi.fn()
  }
})

vi.mock('../../api', () => ({
  adminGetBuilding: vi.fn(),
  adminCreateBuilding: vi.fn(),
  adminUpdateBuilding: vi.fn(),
  listHousekeepers: vi.fn()
}))

vi.mock('../../components/AMapPicker.vue', () => ({
  default: defineComponent({
    name: 'AMapPickerStub',
    props: {
      modelValue: { type: Object, default: null }
    },
    emits: ['update:modelValue'],
    template: `<div class="amap-picker-stub">
      <button class="stub-pick" @click="$emit('update:modelValue', { lat: 22.55, lng: 114.05 })">pick</button>
      <button class="stub-clear" @click="$emit('update:modelValue', null)">clear</button>
    </div>`
  })
}))

import { showToast } from 'vant'
import {
  adminCreateBuilding,
  adminGetBuilding,
  adminUpdateBuilding,
  listHousekeepers
} from '../../api'

const mockedGet = vi.mocked(adminGetBuilding)
const mockedCreate = vi.mocked(adminCreateBuilding)
const mockedUpdate = vi.mocked(adminUpdateBuilding)
const mockedListHousekeepers = vi.mocked(listHousekeepers)

beforeEach(() => {
  vi.clearAllMocks()
  mockedGet.mockResolvedValue({
    id: 3,
    name: 'A栋',
    address: '幸福路 1 号',
    hasElevator: true,
    totalFloors: 12,
    elevatorRatio: '两梯四户',
    deliveryFacilities: '楼下驿站',
    livingExperience: '采光好',
    slotStartTime: '06:00',
    slotEndTime: '14:00',
    slotDurationMinutes: 120,
    accessDeviceSerial: 'HIK-DEV-001',
    selfOpenSupported: true,
    housekeeper: null,
    media: [{ key: '2026/map.jpg', url: 'https://signed/map.jpg', sortOrder: 0 }]
  })
})

type Wrapper = Awaited<ReturnType<typeof mountAt>>['wrapper']

async function confirmTimePicker(wrapper: Wrapper) {
  await wrapper.find('.van-picker__confirm').trigger('click')
  await flushPromises()
}

function vmForm(wrapper: Wrapper) {
  return wrapper.vm as unknown as {
    form: {
      slotStartTime: string
      slotEndTime: string
      accessDeviceSerial: string
      selfOpenSupported: boolean
    }
  }
}

function selfOpenSwitch(wrapper: Wrapper) {
  const field = wrapper
    .findAll('.van-field')
    .find((item) => item.text().includes('支持自助开门'))
  return field!.find('.van-switch')
}

describe('BuildingForm', () => {
  it('blocks submit when required fields are missing', async () => {
    const { wrapper } = await mountAt(BuildingForm, '/admin/buildings/new')
    await flushPromises()
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.findAll('.van-field__error-message')[0].text()).toBe('请填写楼栋名称')
    expect(mockedCreate).not.toHaveBeenCalled()
  })

  it('echoes existing building in edit mode', async () => {
    const { wrapper } = await mountAt(BuildingForm, '/admin/buildings/3/edit')
    await flushPromises()
    expect((wrapper.find('input[placeholder="请输入楼栋名称"]').element as HTMLInputElement).value).toBe('A栋')
    expect((wrapper.find('input[placeholder="请输入地址"]').element as HTMLInputElement).value).toBe('幸福路 1 号')
    expect(wrapper.text()).toContain('地址参考图')
    expect(wrapper.find('img[src="https://signed/map.jpg"]').exists()).toBe(true)
    expect(
      (wrapper.find('input[placeholder="选填，用于预约时段内自助开门"]').element as HTMLInputElement)
        .value
    ).toBe('HIK-DEV-001')
    const timeFields = wrapper.findAll('.van-field__control[readonly]')
    expect((timeFields[0].element as HTMLInputElement).value).toBe('06:00')
    expect((timeFields[1].element as HTMLInputElement).value).toBe('14:00')
  })

  it('rejects slot config with end not after start', async () => {
    const { wrapper } = await mountAt(BuildingForm, '/admin/buildings/new')
    await flushPromises()
    await wrapper.find('input[placeholder="请输入楼栋名称"]').setValue('A栋')
    await wrapper.find('input[placeholder="请输入地址"]').setValue('幸福路 1 号')
    await wrapper.find('input[placeholder="请输入时段长度，至少 30 分钟"]').setValue('60')
    const timeFields = wrapper.findAll('.van-field__control[readonly]')
    await timeFields[0].trigger('click')
    await confirmTimePicker(wrapper)
    await timeFields[1].trigger('click')
    await confirmTimePicker(wrapper)
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(showToast).toHaveBeenCalledWith('结束时间必须晚于开始时间')
  })

  it('creates building with slot config and media on submit', async () => {
    mockedCreate.mockResolvedValue({ id: 4 } as never)
    const { wrapper, replaceSpy } = await mountAt(BuildingForm, '/admin/buildings/new')
    await flushPromises()
    await wrapper.find('input[placeholder="请输入楼栋名称"]').setValue('B栋')
    await wrapper.find('input[placeholder="请输入地址"]').setValue('幸福路 2 号')
    await wrapper.find('input[placeholder="请输入时段长度，至少 30 分钟"]').setValue('60')
    const form = vmForm(wrapper).form
    form.slotStartTime = '09:00'
    form.slotEndTime = '10:00'
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(mockedCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'B栋',
        address: '幸福路 2 号',
        slotStartTime: '09:00',
        slotEndTime: '10:00',
        slotDurationMinutes: 60,
        media: []
      })
    )
    expect(replaceSpy).toHaveBeenCalledWith('/admin/buildings')
  })

  it('updates building in edit mode', async () => {
    mockedUpdate.mockResolvedValue({ id: 3 } as never)
    const { wrapper, replaceSpy } = await mountAt(BuildingForm, '/admin/buildings/3/edit')
    await flushPromises()
    await wrapper.find('input[placeholder="请输入楼栋名称"]').setValue('A栋改')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(mockedUpdate).toHaveBeenCalledWith(
      '3',
      expect.objectContaining({
        name: 'A栋改',
        slotStartTime: '06:00',
        slotEndTime: '14:00',
        accessDeviceSerial: 'HIK-DEV-001'
      })
    )
    expect(replaceSpy).toHaveBeenCalledWith('/admin/buildings')
  })

  it('submits optional access device serial on create', async () => {
    mockedCreate.mockResolvedValue({ id: 4 } as never)
    const { wrapper } = await mountAt(BuildingForm, '/admin/buildings/new')
    await flushPromises()
    await wrapper.find('input[placeholder="请输入楼栋名称"]').setValue('B栋')
    await wrapper.find('input[placeholder="请输入地址"]').setValue('幸福路 2 号')
    await wrapper.find('input[placeholder="请输入时段长度，至少 30 分钟"]').setValue('60')
    await wrapper
      .find('input[placeholder="选填，用于预约时段内自助开门"]')
      .setValue('HIK-DEV-002')
    const form = vmForm(wrapper).form
    form.slotStartTime = '09:00'
    form.slotEndTime = '10:00'
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(mockedCreate).toHaveBeenCalledWith(
      expect.objectContaining({ accessDeviceSerial: 'HIK-DEV-002' })
    )
  })

  it('omits access device serial when left empty', async () => {
    mockedCreate.mockResolvedValue({ id: 4 } as never)
    const { wrapper } = await mountAt(BuildingForm, '/admin/buildings/new')
    await flushPromises()
    await wrapper.find('input[placeholder="请输入楼栋名称"]').setValue('B栋')
    await wrapper.find('input[placeholder="请输入地址"]').setValue('幸福路 2 号')
    await wrapper.find('input[placeholder="请输入时段长度，至少 30 分钟"]').setValue('60')
    const form = vmForm(wrapper).form
    form.slotStartTime = '09:00'
    form.slotEndTime = '10:00'
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    const payload = mockedCreate.mock.calls[0]![0] as unknown as Record<string, unknown>
    expect(payload.accessDeviceSerial).toBeUndefined()
  })

  it('truncates access device serial to 64 characters on input', async () => {
    mockedCreate.mockResolvedValue({ id: 4 } as never)
    const { wrapper } = await mountAt(BuildingForm, '/admin/buildings/new')
    await flushPromises()
    await wrapper.find('input[placeholder="请输入楼栋名称"]').setValue('B栋')
    await wrapper.find('input[placeholder="请输入地址"]').setValue('幸福路 2 号')
    await wrapper.find('input[placeholder="请输入时段长度，至少 30 分钟"]').setValue('60')
    await wrapper
      .find('input[placeholder="选填，用于预约时段内自助开门"]')
      .setValue('x'.repeat(65))
    const form = vmForm(wrapper).form
    form.slotStartTime = '09:00'
    form.slotEndTime = '10:00'
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(mockedCreate).toHaveBeenCalledWith(
      expect.objectContaining({ accessDeviceSerial: 'x'.repeat(64) })
    )
  })

  it('submits selected housekeeper id on create', async () => {
    mockedCreate.mockResolvedValue({ id: 4 } as never)
    mockedListHousekeepers.mockResolvedValue([
      { id: 7, name: '王管家', contact: 'wx_wang', qrObjectKey: null, qrUrl: null }
    ])
    const { wrapper } = await mountAt(BuildingForm, '/admin/buildings/new')
    await flushPromises()
    await wrapper.find('input[placeholder="请输入楼栋名称"]').setValue('B栋')
    await wrapper.find('input[placeholder="请输入地址"]').setValue('幸福路 2 号')
    await wrapper.find('input[placeholder="请输入时段长度，至少 30 分钟"]').setValue('60')
    const form = vmForm(wrapper).form
    form.slotStartTime = '09:00'
    form.slotEndTime = '10:00'
    await wrapper.findAll('.van-field__control[readonly]')[2].trigger('click')
    await flushPromises()
    ;(wrapper.vm as unknown as { pickedHousekeeper: string[] }).pickedHousekeeper = ['7']
    await wrapper.find('.van-picker__confirm').trigger('click')
    await flushPromises()
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(mockedCreate).toHaveBeenCalledWith(
      expect.objectContaining({ housekeeperId: 7 })
    )
  })

  it('omits housekeeper id when none selected', async () => {
    mockedCreate.mockResolvedValue({ id: 4 } as never)
    mockedListHousekeepers.mockResolvedValue([])
    const { wrapper } = await mountAt(BuildingForm, '/admin/buildings/new')
    await flushPromises()
    await wrapper.find('input[placeholder="请输入楼栋名称"]').setValue('B栋')
    await wrapper.find('input[placeholder="请输入地址"]').setValue('幸福路 2 号')
    await wrapper.find('input[placeholder="请输入时段长度，至少 30 分钟"]').setValue('60')
    const form = vmForm(wrapper).form
    form.slotStartTime = '09:00'
    form.slotEndTime = '10:00'
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    const payload = mockedCreate.mock.calls[0]![0] as unknown as Record<string, unknown>
    expect(payload.housekeeperId).toBeUndefined()
  })

  it('echoes existing housekeeper association in edit mode', async () => {
    mockedGet.mockResolvedValue({
      id: 3,
      name: 'A栋',
      address: '幸福路 1 号',
      hasElevator: true,
      totalFloors: 12,
      elevatorRatio: '两梯四户',
      deliveryFacilities: '楼下驿站',
      livingExperience: '采光好',
      slotStartTime: '06:00',
      slotEndTime: '14:00',
      slotDurationMinutes: 120,
      accessDeviceSerial: 'HIK-DEV-001',
      selfOpenSupported: true,
      housekeeper: {
        id: 7,
        name: '王管家',
        contact: 'wx_wang',
        qrObjectKey: null,
        qrUrl: null
      },
      media: []
    })
    mockedListHousekeepers.mockResolvedValue([
      { id: 7, name: '王管家', contact: 'wx_wang', qrObjectKey: null, qrUrl: null }
    ])
    const { wrapper } = await mountAt(BuildingForm, '/admin/buildings/3/edit')
    await flushPromises()
    const readonlyFields = wrapper.findAll('.van-field__control[readonly]')
    expect((readonlyFields[2].element as HTMLInputElement).value).toBe('王管家')
  })

  it('clears housekeeper association on edit submit when cleared', async () => {
    mockedGet.mockResolvedValue({
      id: 3,
      name: 'A栋',
      address: '幸福路 1 号',
      hasElevator: true,
      totalFloors: 12,
      elevatorRatio: '两梯四户',
      deliveryFacilities: '楼下驿站',
      livingExperience: '采光好',
      slotStartTime: '06:00',
      slotEndTime: '14:00',
      slotDurationMinutes: 120,
      accessDeviceSerial: 'HIK-DEV-001',
      selfOpenSupported: true,
      housekeeper: {
        id: 7,
        name: '王管家',
        contact: 'wx_wang',
        qrObjectKey: null,
        qrUrl: null
      },
      media: []
    })
    mockedUpdate.mockResolvedValue({ id: 3 } as never)
    mockedListHousekeepers.mockResolvedValue([
      { id: 7, name: '王管家', contact: 'wx_wang', qrObjectKey: null, qrUrl: null }
    ])
    const { wrapper } = await mountAt(BuildingForm, '/admin/buildings/3/edit')
    await flushPromises()
    await wrapper.findAll('.van-field__control[readonly]')[2].trigger('click')
    await flushPromises()
    ;(wrapper.vm as unknown as { pickedHousekeeper: string[] }).pickedHousekeeper = ['0']
    await wrapper.find('.van-picker__confirm').trigger('click')
    await flushPromises()
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    const payload = mockedUpdate.mock.calls[0]![1] as unknown as Record<string, unknown>
    expect(payload.housekeeperId).toBeUndefined()
  })

  it('submits selfOpenSupported false by default on create', async () => {
    mockedCreate.mockResolvedValue({ id: 4 } as never)
    const { wrapper } = await mountAt(BuildingForm, '/admin/buildings/new')
    await flushPromises()
    await wrapper.find('input[placeholder="请输入楼栋名称"]').setValue('B栋')
    await wrapper.find('input[placeholder="请输入地址"]').setValue('幸福路 2 号')
    await wrapper.find('input[placeholder="请输入时段长度，至少 30 分钟"]').setValue('60')
    const form = vmForm(wrapper).form
    form.slotStartTime = '09:00'
    form.slotEndTime = '10:00'
    expect(form.selfOpenSupported).toBe(false)
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(mockedCreate).toHaveBeenCalledWith(
      expect.objectContaining({ selfOpenSupported: false })
    )
  })

  it('renders selfOpenSupported switch default off and submits toggled value', async () => {
    mockedCreate.mockResolvedValue({ id: 4 } as never)
    const { wrapper } = await mountAt(BuildingForm, '/admin/buildings/new')
    await flushPromises()
    expect(wrapper.text()).toContain('支持自助开门')
    expect(wrapper.text()).toContain('关闭表示需管家带看')
    const sw = selfOpenSwitch(wrapper)
    expect(sw.exists()).toBe(true)
    expect(sw.classes()).not.toContain('van-switch--on')
    await sw.trigger('click')
    await flushPromises()
    expect(vmForm(wrapper).form.selfOpenSupported).toBe(true)
    await wrapper.find('input[placeholder="请输入楼栋名称"]').setValue('B栋')
    await wrapper.find('input[placeholder="请输入地址"]').setValue('幸福路 2 号')
    await wrapper.find('input[placeholder="请输入时段长度，至少 30 分钟"]').setValue('60')
    const form = vmForm(wrapper).form
    form.slotStartTime = '09:00'
    form.slotEndTime = '10:00'
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(mockedCreate).toHaveBeenCalledWith(
      expect.objectContaining({ selfOpenSupported: true })
    )
  })

  it('echoes existing selfOpenSupported in edit mode and submits it', async () => {
    mockedUpdate.mockResolvedValue({ id: 3 } as never)
    const { wrapper } = await mountAt(BuildingForm, '/admin/buildings/3/edit')
    await flushPromises()
    expect(vmForm(wrapper).form.selfOpenSupported).toBe(true)
    expect(selfOpenSwitch(wrapper).classes()).toContain('van-switch--on')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(mockedUpdate).toHaveBeenCalledWith(
      '3',
      expect.objectContaining({ selfOpenSupported: true })
    )
  })

  it('submits selfOpenSupported false after toggling off in edit mode', async () => {
    mockedUpdate.mockResolvedValue({ id: 3 } as never)
    const { wrapper } = await mountAt(BuildingForm, '/admin/buildings/3/edit')
    await flushPromises()
    await selfOpenSwitch(wrapper).trigger('click')
    await flushPromises()
    expect(vmForm(wrapper).form.selfOpenSupported).toBe(false)
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(mockedUpdate).toHaveBeenCalledWith(
      '3',
      expect.objectContaining({ selfOpenSupported: false })
    )
  })

  it('submits picked coordinates on create', async () => {
    mockedCreate.mockResolvedValue({ id: 4 } as never)
    const { wrapper } = await mountAt(BuildingForm, '/admin/buildings/new')
    await flushPromises()
    await wrapper.find('input[placeholder="请输入楼栋名称"]').setValue('B栋')
    await wrapper.find('input[placeholder="请输入地址"]').setValue('幸福路 2 号')
    await wrapper.find('input[placeholder="请输入时段长度，至少 30 分钟"]').setValue('60')
    await wrapper.find('.stub-pick').trigger('click')
    const form = vmForm(wrapper).form
    form.slotStartTime = '09:00'
    form.slotEndTime = '10:00'
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(mockedCreate).toHaveBeenCalledWith(
      expect.objectContaining({ latitude: 22.55, longitude: 114.05 })
    )
  })

  it('omits coordinates when not picked on create', async () => {
    mockedCreate.mockResolvedValue({ id: 4 } as never)
    const { wrapper } = await mountAt(BuildingForm, '/admin/buildings/new')
    await flushPromises()
    await wrapper.find('input[placeholder="请输入楼栋名称"]').setValue('B栋')
    await wrapper.find('input[placeholder="请输入地址"]').setValue('幸福路 2 号')
    await wrapper.find('input[placeholder="请输入时段长度，至少 30 分钟"]').setValue('60')
    const form = vmForm(wrapper).form
    form.slotStartTime = '09:00'
    form.slotEndTime = '10:00'
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    const payload = mockedCreate.mock.calls[0]![0] as unknown as Record<string, unknown>
    expect(payload.latitude).toBeUndefined()
    expect(payload.longitude).toBeUndefined()
  })

  it('echoes existing coordinates in edit mode and clears them', async () => {
    mockedGet.mockResolvedValue({
      id: 3,
      name: 'A栋',
      address: '幸福路 1 号',
      hasElevator: true,
      totalFloors: 12,
      elevatorRatio: '两梯四户',
      deliveryFacilities: '楼下驿站',
      livingExperience: '采光好',
      slotStartTime: '06:00',
      slotEndTime: '14:00',
      slotDurationMinutes: 120,
      accessDeviceSerial: 'HIK-DEV-001',
      selfOpenSupported: true,
      latitude: 22.6,
      longitude: 114.2,
      housekeeper: null,
      media: []
    })
    mockedUpdate.mockResolvedValue({ id: 3 } as never)
    const { wrapper } = await mountAt(BuildingForm, '/admin/buildings/3/edit')
    await flushPromises()
    await wrapper.find('.stub-clear').trigger('click')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    const payload = mockedUpdate.mock.calls[0]![1] as unknown as Record<string, unknown>
    expect(payload.latitude).toBeUndefined()
    expect(payload.longitude).toBeUndefined()
  })
})
