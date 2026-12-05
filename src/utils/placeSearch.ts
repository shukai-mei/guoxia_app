export interface PoiResult {
  name: string
  address: string
  lng: number
  lat: number
}

export function loadPlaceSearch(amap: unknown): Promise<unknown | null> {
  const AMap = amap as {
    plugin?: (plugins: string[], callback: () => void) => void
    PlaceSearch?: new (options: { city: string; pageSize: number }) => unknown
  }
  return new Promise<unknown | null>((resolve) => {
    if (!AMap || typeof AMap.plugin !== 'function') {
      resolve(null)
      return
    }
    AMap.plugin(['AMap.PlaceSearch'], () => {
      if (!AMap.PlaceSearch) {
        resolve(null)
        return
      }
      resolve(new AMap.PlaceSearch({ city: '深圳市', pageSize: 10 }))
    })
  })
}

export function searchPois(
  placeSearch: unknown,
  keyword: string
): Promise<PoiResult[] | null> {
  const ps = placeSearch as { search?: (kw: string, cb: (status: string, result: unknown) => void) => void }
  if (!ps || typeof ps.search !== 'function') {
    return Promise.resolve(null)
  }
  const search = ps.search.bind(ps)
  return new Promise((resolve) => {
    search(keyword, (status: string, result: unknown) => {
      if (status !== 'complete') {
        resolve(status === 'no_data' ? [] : null)
        return
      }
      const pois = (result as { poiList?: { pois?: Array<{ name: string; address?: string; location: { lng: number; lat: number } }> } })
        ?.poiList?.pois
      resolve(
        pois
          ? pois.map((poi) => ({
              name: poi.name,
              address: poi.address || '',
              lng: poi.location.lng,
              lat: poi.location.lat
            }))
          : []
      )
    })
  })
}
