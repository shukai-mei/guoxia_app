import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import Vant from 'vant'
import type { BuildingMapView, Grid } from '../../api/types'
import NearbyMap from '../NearbyMap.vue'

class FakeBounds {
  sw: number[]
  ne: number[]
  constructor(sw: number[], ne: number[]) {
    this.sw = sw
    this.ne = ne
  }
}

class FakePixel {
  constructor(public x: number, public y: number) {}
}

class FakeOverlay {
  position?: number[]
  center?: number[]
  radius?: number
  bounds?: FakeBounds
  content?: string
  zIndex?: number
  handlers: Record<string, (...args: unknown[]) => void> = {}
  setPosition = vi.fn((position: number[]) => {
    this.position = position
  })
  setContent = vi.fn((content: string) => {
    this.content = content
  })
  setCenter = vi.fn((center: number[]) => {
    this.center = center
  })
  setRadius = vi.fn((radius: number) => {
    this.radius = radius
  })
  setBounds = vi.fn((bounds: FakeBounds) => {
    this.bounds = bounds
  })
  on = vi.fn((event: string, handler: () => void) => {
    this.handlers[event] = handler
  })
}

const mapInstances: FakeMap[] = []
const overlays: FakeOverlay[] = []
const placeSearchInstances: FakePlaceSearch[] = []

class FakePlaceSearch {
  options: Record<string, unknown>
  search = vi.fn()
  constructor(options: Record<string, unknown>) {
    this.options = options
    placeSearchInstances.push(this)
  }
}

class FakeMap {
  container: HTMLElement | null
  options: Record<string, unknown>
  setLimitBounds = vi.fn()
  setZoomAndCenter = vi.fn()
  add = vi.fn()
  remove = vi.fn()
  destroy = vi.fn()
  handlers: Record<string, () => void> = {}
  on = vi.fn((event: string, handler: () => void) => {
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
  },
  Circle: class extends FakeOverlay {
    constructor(options: Record<string, unknown>) {
      super()
      Object.assign(this, options)
      overlays.push(this)
    }
  },
  Rectangle: class extends FakeOverlay {
    constructor(options: Record<string, unknown>) {
      super()
      Object.assign(this, options)
      overlays.push(this)
    }
  },
  Bounds: FakeBounds,
  Pixel: FakePixel,
  plugin: vi.fn((_plugins: string[], callback: () => void) => {
    callback()
  }),
  PlaceSearch: FakePlaceSearch
}

const loadAMapMock = vi.hoisted(() => vi.fn())
vi.mock('../../utils/amap', () => ({ loadAMap: loadAMapMock }))

const GRID: Grid = {
  name: '测试社区',
  minLat: 22.4,
  maxLat: 22.8,
  minLng: 113.7,
  maxLng: 114.7,
  centerLat: 22.6,
  centerLng: 114.2
}

function building(overrides: Partial<BuildingMapView>): BuildingMapView {
  return {
    id: 1,
    name: '楼栋一',
    latitude: 22.55,
    longitude: 114.05,
    onShelfCount: 2,
    ...overrides
  }
}

function mountMap(props: Record<string, unknown>) {
  return mount(NearbyMap, {
    global: { plugins: [Vant] },
    props: {
      buildings: [],
      center: null,
      radiusKm: 3,
      grid: null,
      selectedBuildingId: null,
      ...props
    }
  })
}

function markerContents(map: FakeMap): string[] {
  return overlays
    .filter((o) => typeof o.content === 'string' && o.content.includes('map-marker'))
    .map((o) => o.content as string)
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

describe('NearbyMap', () => {
  it('initializes map in the container with viewMode 2D', async () => {
    const wrapper = mountMap({ grid: GRID })
    await flushPromises()
    expect(mapInstances).toHaveLength(1)
    expect(mapInstances[0].container?.className).toContain('map-canvas')
    expect(mapInstances[0].options).toMatchObject({ zoom: 14, viewMode: '2D' })
    expect(mapInstances[0].setLimitBounds).toHaveBeenCalled()
    wrapper.unmount()
  })

  it('renders markers for in-grid buildings with on-shelf properties', async () => {
    const wrapper = mountMap({
      grid: GRID,
      buildings: [building({ id: 1, name: '有房源楼栋' })]
    })
    await flushPromises()
    const contents = markerContents(mapInstances[0])
    expect(contents).toHaveLength(1)
    expect(contents[0]).toContain('有房源楼栋')
    wrapper.unmount()
  })

  it('skips buildings outside the grid and without on-shelf properties', async () => {
    const wrapper = mountMap({
      grid: GRID,
      buildings: [
        building({ id: 1, name: '网格内' }),
        building({ id: 2, name: '网格外', latitude: 23.0 }),
        building({ id: 3, name: '无上架', onShelfCount: 0 })
      ]
    })
    await flushPromises()
    const contents = markerContents(mapInstances[0])
    expect(contents).toHaveLength(1)
    expect(contents[0]).toContain('网格内')
    wrapper.unmount()
  })

  it('locks bounds and centers camera when grid changes', async () => {
    const wrapper = mountMap({ grid: GRID })
    await flushPromises()
    const map = mapInstances[0]
    expect(map.setLimitBounds).toHaveBeenCalledTimes(1)
    const bounds = map.setLimitBounds.mock.calls[0][0] as FakeBounds
    expect(bounds.sw).toEqual([113.7, 22.4])
    expect(bounds.ne).toEqual([114.7, 22.8])
    expect(map.setZoomAndCenter).toHaveBeenCalledWith(14, [114.2, 22.6])

    await wrapper.setProps({
      grid: { ...GRID, name: '另一社区', centerLat: 22.5, centerLng: 114.0 }
    })
    expect(map.setLimitBounds).toHaveBeenCalledTimes(2)
    expect(map.setZoomAndCenter).toHaveBeenLastCalledWith(14, [114.0, 22.5])
    wrapper.unmount()
  })

  it('emits select on marker click and ignores re-click on the selected building', async () => {
    const wrapper = mountMap({
      grid: GRID,
      buildings: [building({ id: 7, name: '点击楼栋' })]
    })
    await flushPromises()
    const marker = overlays.find((o) => typeof o.content === 'string' && o.content.includes('点击楼栋'))
    expect(marker).toBeDefined()
    marker?.handlers.click()
    await flushPromises()
    expect(wrapper.emitted('select')).toEqual([[7]])

    await wrapper.setProps({ selectedBuildingId: 7 })
    await flushPromises()
    marker?.handlers.click()
    expect(wrapper.emitted('select')).toEqual([[7]])
    expect(wrapper.emitted('clear')).toBeUndefined()
    wrapper.unmount()
  })

  it('marks in-radius and selected markers as on, others off', async () => {
    const wrapper = mountMap({
      grid: GRID,
      center: { lat: 22.55, lng: 114.05 },
      radiusKm: 3,
      buildings: [
        building({ id: 1, name: '圈内' }),
        building({ id: 2, name: '圈外', latitude: 22.585 }),
        building({ id: 3, name: '选中', latitude: 22.75 })
      ],
      selectedBuildingId: 3
    })
    await flushPromises()
    const byName = (name: string) =>
      overlays.find((o) => typeof o.content === 'string' && o.content.includes(name))
    expect(byName('圈内')?.content).toContain('map-marker on')
    expect(byName('圈外')?.content).toContain('map-marker off')
    expect(byName('选中')?.content).toContain('map-marker on')
    wrapper.unmount()
  })

  it('draws radius circle and updates it with radiusKm', async () => {
    const wrapper = mountMap({
      grid: GRID,
      center: { lat: 22.55, lng: 114.05 },
      radiusKm: 3
    })
    await flushPromises()
    const circle = overlays.find((o) => typeof o.radius === 'number' && o.radius === 3000)
    expect(circle).toBeDefined()

    await wrapper.setProps({ radiusKm: 5 })
    expect(circle?.setRadius).toHaveBeenCalledWith(5000)
    wrapper.unmount()
  })

  it('shows error panel when AMap fails to load and retries', async () => {
    loadAMapMock.mockRejectedValueOnce(new Error('高德地图加载失败'))
    const wrapper = mountMap({ grid: GRID })
    await flushPromises()
    expect(wrapper.find('.map-error').exists()).toBe(true)
    expect(wrapper.find('.map-locate-btn').exists()).toBe(false)

    loadAMapMock.mockResolvedValueOnce(FakeAMap)
    await wrapper.find('.map-retry').trigger('click')
    await flushPromises()
    expect(wrapper.find('.map-error').exists()).toBe(false)
    expect(mapInstances).toHaveLength(1)
    wrapper.unmount()
  })

  it('emits locate from the locate button', async () => {
    const wrapper = mountMap({ grid: GRID })
    await flushPromises()
    await wrapper.find('.map-locate-btn').trigger('click')
    expect(wrapper.emitted('locate')).toHaveLength(1)
    wrapper.unmount()
  })

  it('shows grid label with name', async () => {
    const wrapper = mountMap({ grid: GRID })
    await flushPromises()
    expect(wrapper.find('.map-grid-label').text()).toContain('测试社区')
    wrapper.unmount()
  })

  it('loads PlaceSearch plugin with Shenzhen city on init', async () => {
    const wrapper = mountMap({ grid: GRID })
    await flushPromises()
    expect(FakeAMap.plugin).toHaveBeenCalledWith(['AMap.PlaceSearch'], expect.any(Function))
    expect(placeSearchInstances).toHaveLength(1)
    expect(placeSearchInstances[0].options).toEqual({ city: '深圳市', pageSize: 10 })
    wrapper.unmount()
  })

  it('searches POI and emits searchSelect with zoom on result select', async () => {
    const wrapper = mountMap({ grid: GRID })
    await flushPromises()
    mockSearchResult([
      { name: '深圳北站', address: '龙华区民治街道', location: { lng: 114.03, lat: 22.61 } },
      { name: '万象城', address: '罗湖区宝安南路', location: { lng: 114.11, lat: 22.54 } }
    ])

    await wrapper.find('.map-search-input').setValue('深圳北站')
    await wrapper.find('.map-search-btn').trigger('click')
    await flushPromises()

    expect(placeSearchInstances[0].search).toHaveBeenCalledWith('深圳北站', expect.any(Function))
    expect(wrapper.text()).toContain('万象城')
    expect(wrapper.text()).toContain('罗湖区宝安南路')

    await wrapper.find('.map-result').trigger('click')
    expect(mapInstances[0].setZoomAndCenter).toHaveBeenCalledWith(14, [114.03, 22.61])
    expect(wrapper.emitted('searchSelect')).toEqual([[{ lat: 22.61, lng: 114.03 }]])
    expect(wrapper.find('.map-results').exists()).toBe(false)
    wrapper.unmount()
  })

  it('triggers search on Enter key', async () => {
    const wrapper = mountMap({ grid: GRID })
    await flushPromises()
    mockSearchResult([{ name: '深圳北站', address: '龙华区', location: { lng: 114.03, lat: 22.61 } }])

    await wrapper.find('.map-search-input').setValue('深圳北站')
    await wrapper.find('.map-search-input').trigger('keyup.enter')
    await flushPromises()

    expect(placeSearchInstances[0].search).toHaveBeenCalledWith('深圳北站', expect.any(Function))
    expect(wrapper.text()).toContain('龙华区')
    wrapper.unmount()
  })

  it('shows no-result hint when POI search returns no_data', async () => {
    const wrapper = mountMap({ grid: GRID })
    await flushPromises()
    placeSearchInstances[0].search.mockImplementation((_kw: string, cb: (status: string) => void) => {
      cb('no_data')
    })

    await wrapper.find('.map-search-input').setValue('不存在的地方')
    await wrapper.find('.map-search-btn').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('未找到相关地址')
    wrapper.unmount()
  })

  it('shows failure hint when POI search errors', async () => {
    const wrapper = mountMap({ grid: GRID })
    await flushPromises()
    placeSearchInstances[0].search.mockImplementation((_kw: string, cb: (status: string) => void) => {
      cb('error')
    })

    await wrapper.find('.map-search-input').setValue('深圳北站')
    await wrapper.find('.map-search-btn').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('检索失败，请重试')
    wrapper.unmount()
  })
})
