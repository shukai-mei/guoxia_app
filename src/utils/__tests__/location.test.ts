import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clampToGrid,
  containsGrid,
  distanceKm,
  nearestGrid,
  wgs84ToGcj02
} from '../location'
import type { Grid } from '../../api/types'

const GRID = { minLat: 22.4, maxLat: 22.8, minLng: 113.7, maxLng: 114.7 } as Grid

describe('containsGrid', () => {
  it('accepts points inside and on the boundary', () => {
    expect(containsGrid(GRID, 22.6, 114.2)).toBe(true)
    expect(containsGrid(GRID, 22.4, 113.7)).toBe(true)
    expect(containsGrid(GRID, 22.8, 114.7)).toBe(true)
  })

  it('rejects points outside from four directions', () => {
    expect(containsGrid(GRID, 23.0, 114.2)).toBe(false)
    expect(containsGrid(GRID, 22.0, 114.2)).toBe(false)
    expect(containsGrid(GRID, 22.6, 115.0)).toBe(false)
    expect(containsGrid(GRID, 22.6, 113.0)).toBe(false)
  })
})

describe('clampToGrid', () => {
  it('keeps inside points unchanged', () => {
    expect(clampToGrid(GRID, 22.6, 114.2)).toEqual({ lat: 22.6, lng: 114.2 })
  })

  it('clamps from four directions', () => {
    expect(clampToGrid(GRID, 23.0, 114.2)).toEqual({ lat: 22.8, lng: 114.2 })
    expect(clampToGrid(GRID, 22.0, 114.2)).toEqual({ lat: 22.4, lng: 114.2 })
    expect(clampToGrid(GRID, 22.6, 115.0)).toEqual({ lat: 22.6, lng: 114.7 })
    expect(clampToGrid(GRID, 22.6, 113.0)).toEqual({ lat: 22.6, lng: 113.7 })
    expect(clampToGrid(GRID, 23.0, 115.0)).toEqual({ lat: 22.8, lng: 114.7 })
  })
})

describe('distanceKm', () => {
  it('is zero for the same point', () => {
    expect(distanceKm({ lat: 22.55, lng: 114.05 }, { lat: 22.55, lng: 114.05 })).toBe(0)
  })

  it('matches a known Shenzhen pair', () => {
    // 市民中心 → 深圳北站，直线距离约 9.11 km
    expect(distanceKm({ lat: 22.547, lng: 114.08547 }, { lat: 22.6105, lng: 114.0294 })).toBeCloseTo(9.11, 1)
  })
})

describe('nearestGrid', () => {
  const grids = [
    { name: '北', minLat: 22.6, maxLat: 22.8, minLng: 113.9, maxLng: 114.1 } as Grid,
    { name: '南', minLat: 22.2, maxLat: 22.4, minLng: 113.9, maxLng: 114.1 } as Grid
  ]

  it('picks the grid containing the point', () => {
    expect(nearestGrid(grids, 22.7, 114.0)?.name).toBe('北')
    expect(nearestGrid(grids, 22.3, 114.0)?.name).toBe('南')
  })

  it('picks the closest grid for points outside all grids', () => {
    expect(nearestGrid(grids, 22.5, 114.0)?.name).toBe('北')
    expect(nearestGrid(grids, 25.0, 114.0)?.name).toBe('北')
    expect(nearestGrid(grids, 20.0, 114.0)?.name).toBe('南')
  })

  it('returns undefined for empty grid list', () => {
    expect(nearestGrid([], 22.5, 114.0)).toBeUndefined()
  })
})

describe('wgs84ToGcj02', () => {
  it('converts a known Shanghai point', () => {
    const point = wgs84ToGcj02(31.1774276, 121.5272106)
    expect(point.lat).toBeCloseTo(31.17530398364597, 8)
    expect(point.lng).toBeCloseTo(121.531541859215, 8)
  })

  it('keeps points outside China unchanged', () => {
    expect(wgs84ToGcj02(40.0, 140.0)).toEqual({ lat: 40.0, lng: 140.0 })
  })
})

describe('getTenantLocation (non-wechat branch)', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('converts WGS84 to GCJ-02 on geolocation success', async () => {
    const getCurrentPosition = vi.fn().mockImplementation((success: PositionCallback) => {
      success({
        coords: { latitude: 31.1774276, longitude: 121.5272106, accuracy: 10 }
      } as GeolocationPosition)
    })
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition }
    })
    const { getTenantLocation } = await import('../location')
    const point = await getTenantLocation()
    expect(point?.lat).toBeCloseTo(31.17530398364597, 8)
    expect(point?.lng).toBeCloseTo(121.531541859215, 8)
  })

  it('resolves null when geolocation fails', async () => {
    const getCurrentPosition = vi.fn().mockImplementation((_s: PositionCallback, error: PositionErrorCallback) => {
      error({ code: 1, message: 'denied' } as GeolocationPositionError)
    })
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition }
    })
    const { getTenantLocation } = await import('../location')
    await expect(getTenantLocation()).resolves.toBeNull()
  })

  it('resolves null when geolocation is unsupported', async () => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: undefined
    })
    const { getTenantLocation } = await import('../location')
    await expect(getTenantLocation()).resolves.toBeNull()
  })
})
