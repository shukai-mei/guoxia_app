import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import AMapPicker from '../AMapPicker.vue'

class FakeOverlay {
  position?: number[]
  content?: string
  draggable?: boolean
  handlers: Record<string, (...args: unknown[]) => void> = {}
  setPosition = vi.fn((position: number[]) => {
    this.position = position
  })
  setContent = vi.fn((content: string) => {
    this.content = content
  })
  on = vi.fn((event: string, handler: (...args: unknown[]) => void) => {
    this.handlers[event] = handler
  })
}

const mapInstances: FakeMap[] = []
const overlays: FakeOverlay[] = []

class FakeMap {
  container: HTMLElement | null
  options: Record<string, unknown>
  setZoomAndCenter = vi.fn()
  add = vi.fn()
  remove = vi.fn()
  destroy = vi.fn()
  handlers: Record<string, (...args: unknown[]) => void> = {}
  on = vi.fn((event: string, handler: (...args: unknown[]) => void) => {
    this.handlers[event] = handler
  })
  constructor(container: HTMLElement | null, options: Record<string, unknown>) {
    this.container = container
    this.options = options
    mapInstances.push(this)
  }
}

const FakeAMap = {
  Map: FakeMap,
  Marker: class extends FakeOverlay {
    constructor(options: Record<string, unknown>) {
      super()
      Object.assign(this, options)
      overlays.push(this)
    }
  }
}

const loadAMapMock = vi.hoisted(() => vi.fn())
vi.mock('../../utils/amap', () => ({ loadAMap: loadAMapMock }))

function mountPicker(modelValue: { lat: number; lng: number } | null = null) {
  return mount(AMapPicker, { props: { modelValue } })
}

beforeEach(() => {
  vi.clearAllMocks()
  mapInstances.length = 0
  overlays.length = 0
  loadAMapMock.mockResolvedValue(FakeAMap)
})

describe('AMapPicker', () => {
  it('emits coordinate when map is clicked and places a marker', async () => {
    const wrapper = mountPicker()
    await flushPromises()
    const map = mapInstances[0]
    map.handlers.click({ lnglat: { getLng: () => 114.05, getLat: () => 22.55 } })
    await flushPromises()
    expect(wrapper.emitted('update:modelValue')).toEqual([[{ lat: 22.55, lng: 114.05 }]])
    expect(overlays).toHaveLength(1)
    expect(overlays[0].position).toEqual([114.05, 22.55])
    wrapper.unmount()
  })

  it('echoes initial modelValue with marker and zooms to it', async () => {
    const wrapper = mountPicker({ lat: 22.6, lng: 114.2 })
    await flushPromises()
    expect(overlays).toHaveLength(1)
    expect(overlays[0].position).toEqual([114.2, 22.6])
    expect(mapInstances[0].setZoomAndCenter).toHaveBeenCalledWith(15, [114.2, 22.6])
    expect(wrapper.find('.picker-clear').exists()).toBe(true)
    wrapper.unmount()
  })

  it('updates marker position when modelValue changes externally', async () => {
    const wrapper = mountPicker()
    await flushPromises()
    await wrapper.setProps({ modelValue: { lat: 22.7, lng: 114.0 } })
    expect(overlays).toHaveLength(1)
    expect(overlays[0].position).toEqual([114.0, 22.7])
    wrapper.unmount()
  })

  it('emits updated coordinate when marker is dragged', async () => {
    const wrapper = mountPicker({ lat: 22.6, lng: 114.2 })
    await flushPromises()
    overlays[0].handlers.dragend({ lnglat: { getLng: () => 114.1, getLat: () => 22.61 } })
    await flushPromises()
    expect(wrapper.emitted('update:modelValue')).toEqual([[{ lat: 22.61, lng: 114.1 }]])
    wrapper.unmount()
  })

  it('clears marker and emits null from clear button', async () => {
    const wrapper = mountPicker({ lat: 22.6, lng: 114.2 })
    await flushPromises()
    await wrapper.find('.picker-clear').trigger('click')
    await wrapper.setProps({ modelValue: null })
    await flushPromises()
    expect(wrapper.emitted('update:modelValue')).toEqual([[null]])
    expect(mapInstances[0].remove).toHaveBeenCalled()
    expect(wrapper.find('.picker-clear').exists()).toBe(false)
    wrapper.unmount()
  })

  it('shows error state when AMap fails to load', async () => {
    loadAMapMock.mockRejectedValueOnce(new Error('高德地图加载失败'))
    const wrapper = mountPicker()
    await flushPromises()
    expect(wrapper.find('.picker-error').exists()).toBe(true)
    expect(mapInstances).toHaveLength(0)
    wrapper.unmount()
  })
})
