import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { mountAt } from './helpers'
import PropertyList from '../tenant/PropertyList.vue'
import type { BuildingMapView, Grid, PageResult, Property } from '../../api/types'

vi.mock('vant', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vant')>()
  return {
    ...actual,
    showToast: vi.fn()
  }
})

vi.mock('../../api', () => ({
  listProperties: vi.fn(),
  listGrids: vi.fn(),
  listBuildingMap: vi.fn()
}))

const getTenantLocationMock = vi.hoisted(() => vi.fn())
vi.mock('../../utils/location', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../utils/location')>()
  return {
    ...actual,
    getTenantLocation: getTenantLocationMock
  }
})

vi.mock('../../components/NearbyMap.vue', () => ({
  default: defineComponent({
    name: 'NearbyMapStub',
    props: {
      buildings: { type: Array, default: () => [] },
      center: { type: Object, default: null },
      radiusKm: { type: Number, default: 3 },
      grid: { type: Object, default: null },
      selectedBuildingId: { type: Number, default: null }
    },
    emits: ['select', 'clear', 'locate'],
    template: `<div class="nearby-map-stub">
      <button class="stub-locate" @click="$emit('locate')">locate</button>
      <button class="stub-select" @click="$emit('select', 11)">select</button>
      <button class="stub-clear" @click="$emit('clear')">clear</button>
    </div>`
  })
}))

import { showToast } from 'vant'
import { listBuildingMap, listGrids, listProperties } from '../../api'

const mockedList = vi.mocked(listProperties)
const mockedGrids = vi.mocked(listGrids)
const mockedBuildingMap = vi.mocked(listBuildingMap)

function pageResult(items: Property[], hasMore = false): PageResult<Property> {
  return { items, page: 1, size: 20, hasMore }
}

function propertyOf(id: number, title: string, distanceKm: number | null = null): Property {
  return {
    id,
    title,
    location: '南山区测试大道 1 号',
    layout: '两室一厅',
    area: 60,
    rent: 3800,
    description: null,
    contact: '13800000000',
    buildingId: 1,
    building: null,
    ttlockLockId: null,
    status: 'AVAILABLE',
    rentStatus: 'PENDING_RENT',
    distanceKm,
    media: []
  }
}

const GRID_NORTH: Grid = {
  name: '北站社区',
  minLat: 22.6,
  maxLat: 22.8,
  minLng: 113.9,
  maxLng: 114.1,
  centerLat: 22.7,
  centerLng: 114.0
}

const GRID_SOUTH: Grid = {
  name: '南站社区',
  minLat: 22.2,
  maxLat: 22.4,
  minLng: 113.9,
  maxLng: 114.1,
  centerLat: 22.3,
  centerLng: 114.0
}

function buildingOf(id: number, name: string): BuildingMapView {
  return { id, name, latitude: 22.65, longitude: 114.0, onShelfCount: 2 }
}

beforeEach(() => {
  vi.clearAllMocks()
  mockedList.mockResolvedValue(pageResult([propertyOf(1, '阳光公寓')]))
  mockedGrids.mockResolvedValue([GRID_NORTH, GRID_SOUTH])
  mockedBuildingMap.mockResolvedValue([buildingOf(11, '测试楼栋')])
  getTenantLocationMock.mockResolvedValue(null)
})

describe('PropertyList 网格与地图联动', () => {
  it('auto-selects containing grid when location succeeds inside a grid', async () => {
    getTenantLocationMock.mockResolvedValue({ lat: 22.65, lng: 114.0 })
    const { wrapper } = await mountAt(PropertyList, '/')
    await flushPromises()
    expect(wrapper.findAll('.g').map((g) => g.text())).toEqual(['北站社区', '南站社区'])
    expect(wrapper.findAll('.g')[0].classes()).toContain('on')
    expect(mockedList).toHaveBeenLastCalledWith(
      { gridKey: '北站社区', lat: 22.65, lng: 114.0, radiusKm: 3 },
      1
    )
    expect(mockedBuildingMap).toHaveBeenCalledWith(22.65, 114.0, 3)
  })

  it('picks nearest grid and clamps location when outside all grids', async () => {
    getTenantLocationMock.mockResolvedValue({ lat: 22.5, lng: 114.0 })
    const { wrapper } = await mountAt(PropertyList, '/')
    await flushPromises()
    expect(wrapper.findAll('.g')[0].classes()).toContain('on')
    expect(mockedList).toHaveBeenLastCalledWith(
      { gridKey: '北站社区', lat: 22.6, lng: 114.0, radiusKm: 3 },
      1
    )
  })

  it('loads without geo params when location is denied', async () => {
    const { wrapper } = await mountAt(PropertyList, '/')
    await flushPromises()
    expect(wrapper.find('.map-panel').exists()).toBe(true)
    expect(wrapper.findAll('.g').filter((g) => g.classes().includes('on'))).toHaveLength(0)
    expect(mockedList).toHaveBeenLastCalledWith({}, 1)
    expect(mockedBuildingMap).not.toHaveBeenCalled()
  })

  it('degrades to list-only when grid list fails', async () => {
    mockedGrids.mockRejectedValueOnce(new Error('接口异常'))
    const { wrapper } = await mountAt(PropertyList, '/')
    await flushPromises()
    expect(wrapper.find('.map-panel').exists()).toBe(false)
    expect(wrapper.find('.property-card').exists()).toBe(true)
    expect(mockedList).toHaveBeenLastCalledWith({}, 1)
  })

  it('manual grid selection centers pin and filters with geo params', async () => {
    const { wrapper } = await mountAt(PropertyList, '/')
    await flushPromises()
    await wrapper.findAll('.g')[1].trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.g')[1].classes()).toContain('on')
    expect(mockedList).toHaveBeenLastCalledWith(
      { gridKey: '南站社区', lat: 22.3, lng: 114.0, radiusKm: 3 },
      1
    )
    expect(mockedBuildingMap).toHaveBeenCalledWith(22.3, 114.0, 3)
  })

  it('re-locates from the map locate button', async () => {
    getTenantLocationMock.mockResolvedValueOnce(null).mockResolvedValueOnce({ lat: 22.3, lng: 113.95 })
    const { wrapper } = await mountAt(PropertyList, '/')
    await flushPromises()
    await wrapper.find('.stub-locate').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.g')[1].classes()).toContain('on')
    expect(mockedList).toHaveBeenLastCalledWith(
      { gridKey: '南站社区', lat: 22.3, lng: 113.95, radiusKm: 3 },
      1
    )
  })

  it('shows toast when manual locate fails', async () => {
    const { wrapper } = await mountAt(PropertyList, '/')
    await flushPromises()
    await wrapper.find('.stub-locate').trigger('click')
    await flushPromises()
    expect(showToast).toHaveBeenCalledWith('定位失败，请检查定位权限')
  })

  it('selecting a building marker filters by buildingId and shows chip', async () => {
    getTenantLocationMock.mockResolvedValue({ lat: 22.65, lng: 114.0 })
    const { wrapper } = await mountAt(PropertyList, '/')
    await flushPromises()
    await wrapper.find('.stub-select').trigger('click')
    await flushPromises()
    expect(mockedList).toHaveBeenLastCalledWith(
      { gridKey: '北站社区', lat: 22.65, lng: 114.0, radiusKm: 3, buildingId: 11 },
      1
    )
    const chip = wrapper.find('.building-chip')
    expect(chip.exists()).toBe(true)
    expect(chip.text()).toContain('测试楼栋')

    await chip.find('.x').trigger('click')
    await flushPromises()
    expect(wrapper.find('.building-chip').exists()).toBe(false)
    expect(mockedList).toHaveBeenLastCalledWith(
      { gridKey: '北站社区', lat: 22.65, lng: 114.0, radiusKm: 3 },
      1
    )
  })

  it('clearing building selection keeps geo params', async () => {
    getTenantLocationMock.mockResolvedValue({ lat: 22.65, lng: 114.0 })
    const { wrapper } = await mountAt(PropertyList, '/')
    await flushPromises()
    await wrapper.find('.stub-select').trigger('click')
    await flushPromises()
    await wrapper.find('.stub-clear').trigger('click')
    await flushPromises()
    expect(mockedList).toHaveBeenLastCalledWith(
      { gridKey: '北站社区', lat: 22.65, lng: 114.0, radiusKm: 3 },
      1
    )
  })

  it('changing radius slider reloads with new radius', async () => {
    getTenantLocationMock.mockResolvedValue({ lat: 22.65, lng: 114.0 })
    const { wrapper } = await mountAt(PropertyList, '/')
    await flushPromises()
    const slider = wrapper.find('input[type="range"]')
    await slider.setValue(5)
    await slider.trigger('change')
    await flushPromises()
    expect(mockedList).toHaveBeenLastCalledWith(
      { gridKey: '北站社区', lat: 22.65, lng: 114.0, radiusKm: 5 },
      1
    )
    expect(mockedBuildingMap).toHaveBeenLastCalledWith(22.65, 114.0, 5)
  })

  it('shows distance tag on cards only when located', async () => {
    mockedList.mockResolvedValue(pageResult([propertyOf(1, '阳光公寓', 0.8)]))
    getTenantLocationMock.mockResolvedValue({ lat: 22.65, lng: 114.0 })
    const { wrapper } = await mountAt(PropertyList, '/')
    await flushPromises()
    expect(wrapper.find('.dist-tag').exists()).toBe(true)
    expect(wrapper.find('.dist-tag').text()).toContain('距你 0.8km')
  })

  it('hides distance tag when not located', async () => {
    mockedList.mockResolvedValue(pageResult([propertyOf(1, '阳光公寓', 0.8)]))
    const { wrapper } = await mountAt(PropertyList, '/')
    await flushPromises()
    expect(wrapper.find('.dist-tag').exists()).toBe(false)
  })
})

describe('PropertyList 筛选区扩展', () => {
  it('toggles layout multi-select and sends layouts param', async () => {
    const { wrapper } = await mountAt(PropertyList, '/')
    await flushPromises()
    const layoutChips = wrapper.findAll('.f-chip')
    await layoutChips.find((c) => c.text() === '一室一厅')!.trigger('click')
    await layoutChips.find((c) => c.text() === '两室一厅')!.trigger('click')
    await flushPromises()
    expect(mockedList).toHaveBeenLastCalledWith({ layouts: '一室一厅,两室一厅' }, 1)

    await layoutChips.find((c) => c.text() === '一室一厅')!.trigger('click')
    await flushPromises()
    expect(mockedList).toHaveBeenLastCalledWith({ layouts: '两室一厅' }, 1)
  })

  it('elevator chips map to hasElevator param and 全部 resets', async () => {
    const { wrapper } = await mountAt(PropertyList, '/')
    await flushPromises()
    const elevatorChips = wrapper.findAll('.elevator-row .chip')
    await elevatorChips.find((c) => c.text() === '有')!.trigger('click')
    await flushPromises()
    expect(mockedList).toHaveBeenLastCalledWith({ hasElevator: true }, 1)

    await elevatorChips.find((c) => c.text() === '无')!.trigger('click')
    await flushPromises()
    expect(mockedList).toHaveBeenLastCalledWith({ hasElevator: false }, 1)

    await elevatorChips.find((c) => c.text() === '全部')!.trigger('click')
    await flushPromises()
    expect(mockedList).toHaveBeenLastCalledWith({}, 1)
  })

  it('floor range applies on 筛选 and clears back to full list', async () => {
    const { wrapper } = await mountAt(PropertyList, '/')
    await flushPromises()
    const fields = wrapper.findAll('.floor-field input')
    await fields[0].setValue('3')
    await fields[1].setValue('10')
    await wrapper.find('.filter-btn').trigger('click')
    await flushPromises()
    expect(mockedList).toHaveBeenLastCalledWith({ floorMin: 3, floorMax: 10 }, 1)

    await fields[0].setValue('')
    await fields[1].setValue('')
    await wrapper.find('.filter-btn').trigger('click')
    await flushPromises()
    expect(mockedList).toHaveBeenLastCalledWith({}, 1)
  })

  it('combines layout, elevator and floor filters together', async () => {
    const { wrapper } = await mountAt(PropertyList, '/')
    await flushPromises()
    await wrapper.findAll('.f-chip').find((c) => c.text() === '单间')!.trigger('click')
    await wrapper.findAll('.elevator-row .chip').find((c) => c.text() === '无')!.trigger('click')
    await flushPromises()
    const fields = wrapper.findAll('.floor-field input')
    await fields[0].setValue('2')
    await fields[1].setValue('6')
    await wrapper.find('.filter-btn').trigger('click')
    await flushPromises()
    expect(mockedList).toHaveBeenLastCalledWith(
      { layouts: '单间', hasElevator: false, floorMin: 2, floorMax: 6 },
      1
    )
  })
})
