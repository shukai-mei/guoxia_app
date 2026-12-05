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
const placeSearchInstances: FakePlaceSearch[] = []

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

class FakePlaceSearch {
  options: Record<string, unknown>
  search = vi.fn()
  constructor(options: Record<string, unknown>) {
    this.options = options
    placeSearchInstances.push(this)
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
  },
  plugin: vi.fn((_plugins: string[], callback: () => void) => {
    callback()
  }),
  PlaceSearch: FakePlaceSearch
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
  placeSearchInstances.length = 0
  loadAMapMock.mockResolvedValue(FakeAMap)
})

function mockSearchResult(pois: unknown[]) {
  placeSearchInstances[0].search.mockImplementation((_kw: string, cb: (status: string, result: unknown) => void) => {
    cb('complete', { poiList: { pois } })
  })
}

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

  it('loads PlaceSearch plugin with Shenzhen city on init', async () => {
    const wrapper = mountPicker()
    await flushPromises()
    expect(FakeAMap.plugin).toHaveBeenCalledWith(['AMap.PlaceSearch'], expect.any(Function))
    expect(placeSearchInstances).toHaveLength(1)
    expect(placeSearchInstances[0].options.city).toBe('深圳市')
    wrapper.unmount()
  })

  it('searches POI with keyword and shows results', async () => {
    const wrapper = mountPicker()
    await flushPromises()
    await wrapper.find('.picker-search-input').setValue('某某小区')
    mockSearchResult([
      { name: '某某小区', address: '深圳市某某路 1 号', location: { lng: 114.06, lat: 22.56 } }
    ])
    await wrapper.find('.picker-search-btn').trigger('click')
    await flushPromises()
    expect(placeSearchInstances[0].search).toHaveBeenCalledWith('某某小区', expect.any(Function))
    const result = wrapper.find('.picker-result')
    expect(result.exists()).toBe(true)
    expect(result.find('.picker-result-name').text()).toBe('某某小区')
    expect(result.find('.picker-result-addr').text()).toBe('深圳市某某路 1 号')
    wrapper.unmount()
  })

  it('selects a search result and emits coordinate with map zoom', async () => {
    const wrapper = mountPicker()
    await flushPromises()
    await wrapper.find('.picker-search-input').setValue('某某小区')
    mockSearchResult([
      { name: '某某小区', address: '深圳市某某路 1 号', location: { lng: 114.06, lat: 22.56 } }
    ])
    await wrapper.find('.picker-search-btn').trigger('click')
    await flushPromises()
    await wrapper.find('.picker-result').trigger('click')
    await flushPromises()
    expect(wrapper.emitted('update:modelValue')).toEqual([[{ lat: 22.56, lng: 114.06 }]])
    expect(mapInstances[0].setZoomAndCenter).toHaveBeenCalledWith(15, [114.06, 22.56])
    expect(wrapper.find('.picker-result').exists()).toBe(false)
    expect(wrapper.find('.picker-search-hint').exists()).toBe(false)
    expect(overlays).toHaveLength(1)
    expect(overlays[0].position).toEqual([114.06, 22.56])
    wrapper.unmount()
  })

  it('triggers search on Enter key', async () => {
    const wrapper = mountPicker()
    await flushPromises()
    await wrapper.find('.picker-search-input').setValue('某某小区')
    mockSearchResult([])
    await wrapper.find('.picker-search-input').trigger('keyup.enter')
    await flushPromises()
    expect(placeSearchInstances[0].search).toHaveBeenCalledWith('某某小区', expect.any(Function))
    wrapper.unmount()
  })

  it('shows no-result hint when POI search returns no_data', async () => {
    const wrapper = mountPicker()
    await flushPromises()
    await wrapper.find('.picker-search-input').setValue('不存在的地方')
    placeSearchInstances[0].search.mockImplementation((_kw: string, cb: (status: string) => void) => {
      cb('no_data')
    })
    await wrapper.find('.picker-search-btn').trigger('click')
    await flushPromises()
    expect(wrapper.find('.picker-search-hint').text()).toBe('未找到相关地址')
    wrapper.unmount()
  })

  it('shows failure hint when POI search errors', async () => {
    const wrapper = mountPicker()
    await flushPromises()
    await wrapper.find('.picker-search-input').setValue('某某小区')
    placeSearchInstances[0].search.mockImplementation((_kw: string, cb: (status: string) => void) => {
      cb('error')
    })
    await wrapper.find('.picker-search-btn').trigger('click')
    await flushPromises()
    expect(wrapper.find('.picker-search-hint').text()).toBe('检索失败，请重试')
    wrapper.unmount()
  })
})
