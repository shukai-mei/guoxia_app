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
  Pixel: FakePixel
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
  loadAMapMock.mockResolvedValue(FakeAMap)
})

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

  it('emits select on marker click and clear when re-clicking selected', async () => {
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
    expect(wrapper.emitted('clear')).toHaveLength(1)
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
})
