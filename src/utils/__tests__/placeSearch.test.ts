import { describe, expect, it, vi } from 'vitest'
import { loadPlaceSearch, searchPois, type PoiResult } from '../placeSearch'

function fakeAMapWithPlugin() {
  const search = vi.fn()
  const instance = { search }
  const plugin = vi.fn((_plugins: string[], callback: () => void) => {
    callback()
  })
  const PlaceSearch = vi.fn(() => instance)
  return { plugin, PlaceSearch, instance, amap: { plugin, PlaceSearch } }
}

describe('loadPlaceSearch', () => {
  it('resolves null when AMap or plugin is unavailable', async () => {
    expect(await loadPlaceSearch(null)).toBeNull()
    expect(await loadPlaceSearch({})).toBeNull()
  })

  it('loads the PlaceSearch plugin with Shenzhen city and pageSize 10', async () => {
    const { plugin, PlaceSearch, amap } = fakeAMapWithPlugin()
    const result = await loadPlaceSearch(amap)
    expect(plugin).toHaveBeenCalledWith(['AMap.PlaceSearch'], expect.any(Function))
    expect(PlaceSearch).toHaveBeenCalledWith({ city: '深圳市', pageSize: 10 })
    expect(result).toBeDefined()
  })

  it('resolves null when the plugin callback runs without PlaceSearch defined', async () => {
    const plugin = vi.fn((_plugins: string[], callback: () => void) => callback())
    expect(await loadPlaceSearch({ plugin })).toBeNull()
  })
})

describe('searchPois', () => {
  it('returns null when placeSearch or its search method is missing', async () => {
    expect(await searchPois(null, 'x')).toBeNull()
    expect(await searchPois({}, 'x')).toBeNull()
  })

  it('invokes search with the placeSearch instance as this context', async () => {
    let capturedThis: unknown = null
    const instance = {
      search(_kw: string, cb: (status: string) => void) {
        capturedThis = this
        cb('no_data')
      }
    }
    await searchPois(instance, '深圳北站')
    expect(capturedThis).toBe(instance)
  })

  it('maps complete results to PoiResult list', async () => {
    const instance = {
      search(_kw: string, cb: (status: string, result: unknown) => void) {
        cb('complete', {
          poiList: {
            pois: [
              { name: '深圳北站', address: '龙华区', location: { lng: 114.03, lat: 22.61 } },
              { name: '万象城', address: '', location: { lng: 114.11, lat: 22.54 } }
            ]
          }
        })
      }
    }
    const pois: PoiResult[] | null = await searchPois(instance, '深圳北站')
    expect(pois).toEqual([
      { name: '深圳北站', address: '龙华区', lng: 114.03, lat: 22.61 },
      { name: '万象城', address: '', lng: 114.11, lat: 22.54 }
    ])
  })

  it('returns empty list for no_data and null for other failures', async () => {
    const noData = { search: (_kw: string, cb: (status: string) => void) => cb('no_data') }
    expect(await searchPois(noData, 'x')).toEqual([])
    const error = { search: (_kw: string, cb: (status: string) => void) => cb('error') }
    expect(await searchPois(error, 'x')).toBeNull()
  })
})
