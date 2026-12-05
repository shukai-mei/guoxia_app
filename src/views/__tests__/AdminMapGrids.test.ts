import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, type VueWrapper } from '@vue/test-utils'
import type { Grid } from '../../api/types'
import { mountAt } from './helpers'
import AdminMapGrids from '../admin/AdminMapGrids.vue'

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
  adminGetMapGrids: vi.fn(),
  adminUpdateMapGrids: vi.fn()
}))

import { showConfirmDialog, showSuccessToast, showToast } from 'vant'
import { adminGetMapGrids, adminUpdateMapGrids } from '../../api'

class FakeBounds {
  sw: number[]
  ne: number[]
  constructor(sw: number[], ne: number[]) {
    this.sw = sw
    this.ne = ne
  }
}

class FakeOverlay {
  position?: number[]
  bounds?: FakeBounds
  text?: string
  strokeColor?: string
  bubble?: boolean
  handlers: Record<string, (...args: unknown[]) => void> = {}
  on = vi.fn((event: string, handler: (...args: unknown[]) => void) => {
    this.handlers[event] = handler
  })
}

const mapInstances: FakeMap[] = []

class FakeMap {
  container: HTMLElement | null
  options: Record<string, unknown>
  overlays: FakeOverlay[] = []
  add = vi.fn((overlay: FakeOverlay) => {
    this.overlays.push(overlay)
  })
  remove = vi.fn((overlay: FakeOverlay) => {
    const index = this.overlays.indexOf(overlay)
    if (index >= 0) {
      this.overlays.splice(index, 1)
    }
  })
  destroy = vi.fn()
  setZoomAndCenter = vi.fn()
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

class FakeRectangle extends FakeOverlay {
  constructor(options: Record<string, unknown>) {
    super()
    Object.assign(this, options)
  }
}

class FakeText extends FakeOverlay {
  constructor(options: Record<string, unknown>) {
    super()
    Object.assign(this, options)
  }
}

class FakeMarker extends FakeOverlay {
  constructor(options: Record<string, unknown>) {
    super()
    Object.assign(this, options)
  }
}

const placeSearchInstances: FakePlaceSearch[] = []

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
  Rectangle: FakeRectangle,
  Text: FakeText,
  Marker: FakeMarker,
  Bounds: FakeBounds,
  plugin: vi.fn((_plugins: string[], callback: () => void) => {
    callback()
  }),
  PlaceSearch: FakePlaceSearch
}

const loadAMapMock = vi.hoisted(() => vi.fn())
vi.mock('../../utils/amap', () => ({ loadAMap: loadAMapMock }))

const mockedGet = vi.mocked(adminGetMapGrids)
const mockedUpdate = vi.mocked(adminUpdateMapGrids)

const GRID: Grid = {
  name: '默认社区',
  minLat: 22.4,
  maxLat: 22.8,
  minLng: 113.7,
  maxLng: 114.7,
  centerLat: 22.6,
  centerLng: 114.2
}

function rectangles(): FakeRectangle[] {
  const overlays = mapInstances[0]?.overlays ?? []
  return overlays.filter((o): o is FakeRectangle => o instanceof FakeRectangle)
}

function mapOverlays(): FakeOverlay[] {
  return mapInstances[0]?.overlays ?? []
}

function clickMap(map: FakeMap, lng: number, lat: number) {
  map.handlers.click({ lnglat: { getLng: () => lng, getLat: () => lat } })
}

async function mountPage(): Promise<VueWrapper> {
  const { wrapper } = await mountAt(AdminMapGrids, '/admin/map-grids')
  await flushPromises()
  return wrapper
}

function dialogOf(wrapper: VueWrapper) {
  const dialog = wrapper.findComponent({ name: 'van-dialog' })
  expect(dialog.exists()).toBe(true)
  return dialog
}

function buttonWithText(wrapper: VueWrapper, text: string) {
  const button = wrapper.findAll('button').find((b) => b.text().includes(text))
  expect(button).toBeDefined()
  return button!
}

beforeEach(() => {
  vi.clearAllMocks()
  mapInstances.length = 0
  placeSearchInstances.length = 0
  loadAMapMock.mockResolvedValue(FakeAMap)
  mockedGet.mockResolvedValue([GRID])
  mockedUpdate.mockResolvedValue([GRID])
})

function mockSearchResult(pois: unknown[]) {
  placeSearchInstances[0].search.mockImplementation((_kw: string, cb: (status: string, result: unknown) => void) => {
    cb('complete', { poiList: { pois } })
  })
}

describe('AdminMapGrids', () => {
  it('loads grids and draws a rectangle with label for each', async () => {
    const wrapper = await mountPage()
    expect(mapInstances).toHaveLength(1)
    expect(mapInstances[0].options).toMatchObject({ zoom: 13, center: [114.2, 22.6] })

    const rects = rectangles()
    expect(rects).toHaveLength(1)
    expect(rects[0].bounds).toEqual(new FakeBounds([113.7, 22.4], [114.7, 22.8]))
    expect(rects[0].bubble).toBe(true)
    const label = mapOverlays().find((o) => o instanceof FakeText)
    expect(label?.text).toBe('默认社区')
    expect(label?.bubble).toBe(true)
    expect(wrapper.text()).toContain('默认社区')
    wrapper.unmount()
  })

  it('draws a draft grid from two map clicks and adds it after naming', async () => {
    const wrapper = await mountPage()
    const map = mapInstances[0]

    clickMap(map, 114.05, 22.55)
    await flushPromises()
    expect(wrapper.text()).toContain('再点击地图上的对角点')

    clickMap(map, 114.10, 22.60)
    await flushPromises()
    expect(rectangles()).toHaveLength(2)

    ;(wrapper.vm as unknown as { nameInput: string }).nameInput = '新社区'
    const beforeClose = dialogOf(wrapper).props('beforeClose') as (action: string) => boolean
    beforeClose('confirm')
    await flushPromises()

    expect(showSuccessToast).toHaveBeenCalledWith('已添加网格，点击保存生效')
    expect(wrapper.text()).toContain('新社区')
    const saved = rectangles().filter((r) => r.strokeColor === '#f57c2a')
    expect(saved).toHaveLength(2)
    expect(saved[1].bounds).toEqual(new FakeBounds([114.05, 22.55], [114.10, 22.60]))
    wrapper.unmount()
  })

  it('cancels naming and discards the draft', async () => {
    const wrapper = await mountPage()
    const map = mapInstances[0]
    clickMap(map, 114.05, 22.55)
    clickMap(map, 114.10, 22.60)
    await flushPromises()
    expect(rectangles()).toHaveLength(2)

    const beforeClose = dialogOf(wrapper).props('beforeClose') as (action: string) => boolean
    beforeClose('cancel')
    await flushPromises()

    expect(rectangles()).toHaveLength(1)
    expect(wrapper.text()).not.toContain('新社区')
    wrapper.unmount()
  })

  it('rejects empty and duplicate names keeping the dialog open', async () => {
    const wrapper = await mountPage()
    const map = mapInstances[0]
    clickMap(map, 114.05, 22.55)
    clickMap(map, 114.10, 22.60)
    await flushPromises()

    const beforeClose = dialogOf(wrapper).props('beforeClose') as (action: string) => boolean
    beforeClose('confirm')
    expect(showToast).toHaveBeenCalledWith('请输入社区名称')

    ;(wrapper.vm as unknown as { nameInput: string }).nameInput = '默认社区'
    beforeClose('confirm')
    expect(showToast).toHaveBeenCalledWith('网格名称重复：默认社区')
    expect(rectangles().filter((r) => r.strokeColor === '#f57c2a')).toHaveLength(1)
    expect(rectangles().filter((r) => r.strokeColor === '#1989fa')).toHaveLength(1)
    wrapper.unmount()
  })

  it('ignores the second click when corners share a line', async () => {
    const wrapper = await mountPage()
    const map = mapInstances[0]
    clickMap(map, 114.05, 22.55)
    clickMap(map, 114.05, 22.60)
    await flushPromises()
    expect(showToast).toHaveBeenCalledWith('两个角点不能在同一条线上')
    expect(rectangles()).toHaveLength(1)
    expect(dialogOf(wrapper).props('show')).toBe(false)
    wrapper.unmount()
  })

  it('removes a grid after confirming deletion', async () => {
    vi.mocked(showConfirmDialog).mockResolvedValue(undefined)
    const wrapper = await mountPage()
    await buttonWithText(wrapper, '删除').trigger('click')
    await flushPromises()
    expect(rectangles()).toHaveLength(0)
    expect(wrapper.text()).not.toContain('默认社区')
    wrapper.unmount()
  })

  it('keeps the grid when deletion is cancelled', async () => {
    vi.mocked(showConfirmDialog).mockRejectedValue('cancel')
    const wrapper = await mountPage()
    await buttonWithText(wrapper, '删除').trigger('click')
    await flushPromises()
    expect(rectangles()).toHaveLength(1)
    wrapper.unmount()
  })

  it('saves the grid list via PUT without center fields and refreshes state', async () => {
    const updated: Grid[] = [{ ...GRID, name: '改名社区' }]
    mockedUpdate.mockResolvedValue(updated)
    const wrapper = await mountPage()
    await buttonWithText(wrapper, '保存网格配置').trigger('click')
    await flushPromises()

    expect(mockedUpdate).toHaveBeenCalledWith([
      {
        name: '默认社区',
        minLat: 22.4,
        maxLat: 22.8,
        minLng: 113.7,
        maxLng: 114.7
      }
    ])
    expect(showSuccessToast).toHaveBeenCalledWith('保存成功')
    expect(wrapper.text()).toContain('改名社区')
    wrapper.unmount()
  })

  it('refuses to save an empty grid list', async () => {
    vi.mocked(showConfirmDialog).mockResolvedValue(undefined)
    const wrapper = await mountPage()
    await buttonWithText(wrapper, '删除').trigger('click')
    await flushPromises()
    await buttonWithText(wrapper, '保存网格配置').trigger('click')
    await flushPromises()
    expect(showToast).toHaveBeenCalledWith('至少需要一个网格')
    expect(mockedUpdate).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('shows retry overlay when the map fails to load and recovers', async () => {
    loadAMapMock.mockRejectedValueOnce(new Error('高德地图加载失败'))
    const wrapper = await mountPage()
    expect(wrapper.find('.map-error').exists()).toBe(true)

    loadAMapMock.mockResolvedValue(FakeAMap)
    await wrapper.find('.map-retry').trigger('click')
    await flushPromises()
    expect(mapInstances).toHaveLength(1)
    expect(wrapper.find('.map-error').exists()).toBe(false)
    wrapper.unmount()
  })

  it('loads PlaceSearch plugin with Shenzhen city on init', async () => {
    const wrapper = await mountPage()
    expect(FakeAMap.plugin).toHaveBeenCalledWith(['AMap.PlaceSearch'], expect.any(Function))
    expect(placeSearchInstances).toHaveLength(1)
    expect(placeSearchInstances[0].options).toEqual({ city: '深圳市', pageSize: 10 })
    wrapper.unmount()
  })

  it('searches POI with keyword and moves the map when a result is selected', async () => {
    const wrapper = await mountPage()
    mockSearchResult([
      { name: '深圳北站', address: '龙华区民治街道', location: { lng: 114.03, lat: 22.61 } },
      { name: '万象城', address: '罗湖区宝安南路', location: { lng: 114.11, lat: 22.54 } }
    ])

    await wrapper.find('.map-search-input').setValue('深圳北站')
    await buttonWithText(wrapper, '检索').trigger('click')
    await flushPromises()

    expect(placeSearchInstances[0].search).toHaveBeenCalledWith('深圳北站', expect.any(Function))
    expect(wrapper.text()).toContain('万象城')
    expect(wrapper.text()).toContain('罗湖区宝安南路')

    await wrapper.find('.map-result').trigger('click')
    expect(mapInstances[0].setZoomAndCenter).toHaveBeenCalledWith(14, [114.03, 22.61])
    expect(wrapper.find('.map-results').exists()).toBe(false)
    wrapper.unmount()
  })

  it('triggers search on Enter key', async () => {
    const wrapper = await mountPage()
    mockSearchResult([{ name: '深圳北站', address: '龙华区', location: { lng: 114.03, lat: 22.61 } }])

    await wrapper.find('.map-search-input').setValue('深圳北站')
    await wrapper.find('.map-search-input').trigger('keyup.enter')
    await flushPromises()

    expect(placeSearchInstances[0].search).toHaveBeenCalledWith('深圳北站', expect.any(Function))
    expect(wrapper.text()).toContain('龙华区')
    wrapper.unmount()
  })

  it('shows no-result hint when POI search returns no_data', async () => {
    const wrapper = await mountPage()
    placeSearchInstances[0].search.mockImplementation((_kw: string, cb: (status: string) => void) => {
      cb('no_data')
    })

    await wrapper.find('.map-search-input').setValue('不存在的地方')
    await buttonWithText(wrapper, '检索').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('未找到相关地址')
    wrapper.unmount()
  })

  it('shows failure hint when POI search errors', async () => {
    const wrapper = await mountPage()
    placeSearchInstances[0].search.mockImplementation((_kw: string, cb: (status: string) => void) => {
      cb('error')
    })

    await wrapper.find('.map-search-input').setValue('深圳北站')
    await buttonWithText(wrapper, '检索').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('检索失败，请重试')
    wrapper.unmount()
  })
})
