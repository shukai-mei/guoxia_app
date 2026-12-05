<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { BuildingMapView, Grid } from '../api/types'
import { loadAMap } from '../utils/amap'
import { containsGrid, distanceKm, type LocationPoint } from '../utils/location'
import { loadPlaceSearch, searchPois, type PoiResult } from '../utils/placeSearch'

const props = defineProps<{
  buildings: BuildingMapView[]
  center: LocationPoint | null
  radiusKm: number
  grid: Grid | null
  selectedBuildingId: number | null
}>()

const emit = defineEmits<{
  select: [buildingId: number]
  clear: []
  locate: []
  searchSelect: [point: LocationPoint]
}>()

const containerRef = ref<HTMLDivElement | null>(null)
const loadFailed = ref(false)
const keyword = ref('')
const results = ref<PoiResult[]>([])
const searching = ref(false)
const searchFailed = ref(false)
const searched = ref(false)

let AMapInstance: any = null
let map: any = null
let radiusCircle: any = null
let locationMarker: any = null
let gridRect: any = null
let placeSearchPromise: Promise<any> | null = null
const buildingMarkers = new Map<number, any>()

const PIN_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round">' +
  '<path d="M3 11l9-7 9 7"/><path d="M5 10v9h14v-9"/></svg>'

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function mapCenter(): LocationPoint | null {
  if (props.center) {
    return props.center
  }
  if (props.grid) {
    return { lat: props.grid.centerLat, lng: props.grid.centerLng }
  }
  return null
}

function applyGridLimit() {
  if (!map || !props.grid) {
    return
  }
  const bounds = new AMapInstance.Bounds(
    [props.grid.minLng, props.grid.minLat],
    [props.grid.maxLng, props.grid.maxLat]
  )
  map.setLimitBounds(bounds)
  if (gridRect) {
    gridRect.setBounds(bounds)
  } else {
    gridRect = new AMapInstance.Rectangle({
      bounds,
      strokeColor: 'rgba(45,95,63,.45)',
      strokeWeight: 1.5,
      strokeStyle: 'dashed',
      strokeDasharray: [8, 6],
      fillColor: 'rgba(45,95,63,0.03)',
      fillOpacity: 0.03
    })
    map.add(gridRect)
  }
  const center = mapCenter()
  if (center) {
    map.setZoomAndCenter(14, [center.lng, center.lat])
  }
}

function syncCenter() {
  const center = props.center
  if (!center) {
    if (locationMarker) {
      map.remove(locationMarker)
      locationMarker = null
    }
    if (radiusCircle) {
      map.remove(radiusCircle)
      radiusCircle = null
    }
    return
  }
  const position = [center.lng, center.lat]
  if (locationMarker) {
    locationMarker.setPosition(position)
  } else {
    locationMarker = new AMapInstance.Marker({
      position,
      content: '<div class="map-loc"></div>',
      zIndex: 110
    })
    map.add(locationMarker)
  }
  if (radiusCircle) {
    radiusCircle.setCenter(position)
  } else {
    radiusCircle = new AMapInstance.Circle({
      center: position,
      radius: props.radiusKm * 1000,
      strokeColor: 'rgba(245,124,42,.65)',
      strokeWeight: 1.5,
      strokeStyle: 'dashed',
      strokeDasharray: [8, 6],
      fillColor: 'rgba(245,124,42,.08)',
      fillOpacity: 0.08
    })
    map.add(radiusCircle)
  }
}

function syncRadius() {
  if (radiusCircle) {
    radiusCircle.setRadius(props.radiusKm * 1000)
  }
}

function markerContent(building: BuildingMapView): string {
  const on =
    props.center != null &&
    distanceKm(props.center, { lat: building.latitude, lng: building.longitude }) <= props.radiusKm
  const selected = building.id === props.selectedBuildingId
  const className = selected || on ? 'on' : 'off'
  return (
    '<div class="map-marker ' + className + '"><div class="pin">' + PIN_SVG +
    '</div><span class="bname">' + escapeHtml(building.name) + '</span></div>'
  )
}

function syncMarkers() {
  const visible = new Set<number>()
  for (const building of props.buildings) {
    if (building.onShelfCount <= 0) {
      continue
    }
    if (props.grid && !containsGrid(props.grid, building.latitude, building.longitude)) {
      continue
    }
    visible.add(building.id)
    const position = [building.longitude, building.latitude]
    let marker = buildingMarkers.get(building.id)
    if (marker) {
      marker.setContent(markerContent(building))
      marker.setPosition(position)
    } else {
      marker = new AMapInstance.Marker({
        position,
        content: markerContent(building),
        offset: new AMapInstance.Pixel(0, 0),
        zIndex: 105
      })
      marker.on('click', () => {
        if (props.selectedBuildingId === building.id) {
          emit('clear')
        } else {
          emit('select', building.id)
        }
      })
      map.add(marker)
      buildingMarkers.set(building.id, marker)
    }
  }
  for (const [id, marker] of buildingMarkers) {
    if (!visible.has(id)) {
      map.remove(marker)
      buildingMarkers.delete(id)
    }
  }
}

async function runSearch() {
  const kw = keyword.value.trim()
  if (!kw || searching.value) {
    return
  }
  searching.value = true
  searchFailed.value = false
  const placeSearch = await placeSearchPromise
  const pois = await searchPois(placeSearch, kw)
  searching.value = false
  if (pois === null) {
    searched.value = false
    results.value = []
    searchFailed.value = true
    return
  }
  searched.value = true
  results.value = pois
}

function selectResult(item: PoiResult) {
  if (map) {
    map.setZoomAndCenter(14, [item.lng, item.lat])
  }
  emit('searchSelect', { lat: item.lat, lng: item.lng })
  results.value = []
  searched.value = false
}

async function initMap() {
  if (!containerRef.value || map) {
    return
  }
  loadFailed.value = false
  try {
    AMapInstance = await loadAMap()
    if (!containerRef.value) {
      return
    }
    map = new AMapInstance.Map(containerRef.value, { zoom: 14, viewMode: '2D' })
    map.on('click', () => emit('clear'))
    placeSearchPromise = loadPlaceSearch(AMapInstance)
    applyGridLimit()
    syncCenter()
    syncMarkers()
  } catch {
    loadFailed.value = true
  }
}

watch(
  () => props.grid,
  () => {
    if (map) {
      applyGridLimit()
      syncMarkers()
    }
  }
)

watch(
  () => props.center,
  () => {
    if (map) {
      syncCenter()
      syncMarkers()
    }
  }
)

watch(
  () => props.radiusKm,
  () => {
    if (map) {
      syncRadius()
      syncMarkers()
    }
  }
)

watch(
  () => props.buildings,
  () => {
    if (map) {
      syncMarkers()
    }
  },
  { deep: true }
)

watch(
  () => props.selectedBuildingId,
  () => {
    if (map) {
      syncMarkers()
    }
  }
)

onMounted(() => {
  nextTick(() => initMap())
})

onBeforeUnmount(() => {
  if (map) {
    map.destroy()
    map = null
  }
  placeSearchPromise = null
  buildingMarkers.clear()
})
</script>

<template>
  <div class="nearby-map">
    <div ref="containerRef" class="map-canvas"></div>
    <div v-if="grid" class="map-grid-label">
      <svg
        width="11"
        height="11"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
      >
        <path d="M3 21h18M5 21V7l7-4 7 4v14" />
      </svg>
      {{ grid.name }}
    </div>
    <div class="map-search">
      <input
        v-model="keyword"
        class="map-search-input"
        type="text"
        placeholder="搜索地址定位"
        @keyup.enter="runSearch"
      />
      <button
        type="button"
        class="map-search-btn"
        :disabled="searching"
        @click="runSearch"
      >
        检索
      </button>
    </div>
    <div v-if="results.length" class="map-results">
      <button
        v-for="(item, index) in results"
        :key="index"
        type="button"
        class="map-result"
        @click="selectResult(item)"
      >
        <span class="map-result-name">{{ item.name }}</span>
        <span class="map-result-addr">{{ item.address }}</span>
      </button>
    </div>
    <div v-else-if="searching" class="map-search-hint">检索中…</div>
    <div v-else-if="searchFailed" class="map-search-hint">检索失败，请重试</div>
    <div v-else-if="searched" class="map-search-hint">未找到相关地址</div>
    <button v-if="!loadFailed" type="button" class="map-locate-btn" aria-label="重新定位" @click="emit('locate')">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <circle cx="12" cy="12" r="3" />
        <path d="M12 2v3M12 19v3M2 12h3M19 12h3M5.2 5.2l2.1 2.1M16.7 16.7l2.1 2.1M18.8 5.2l-2.1 2.1M7.3 16.7l-2.1 2.1" />
      </svg>
    </button>
    <div v-if="loadFailed" class="map-error">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v5M12 16.5v.5" />
      </svg>
      <span>地图加载失败</span>
      <button type="button" class="map-retry" @click="initMap">重试</button>
    </div>
  </div>
</template>

<style scoped>
.nearby-map {
  position: relative;
  border-radius: 14px;
  overflow: hidden;
  background: #edf1ef;
  border: 0.5px solid var(--line);
}

.map-canvas {
  position: relative;
  height: 190px;
  overflow: hidden;
  background: #edf1ef;
}

.map-grid-label {
  position: absolute;
  left: 10px;
  bottom: 8px;
  font-size: 10px;
  color: var(--brand);
  background: rgba(255, 255, 255, 0.9);
  border: 0.5px solid var(--line);
  border-radius: 10px;
  padding: 2px 8px;
  z-index: 3;
  display: flex;
  align-items: center;
  gap: 4px;
  pointer-events: none;
}

.map-search {
  position: absolute;
  left: 8px;
  right: 8px;
  top: 8px;
  z-index: 6;
  display: flex;
  gap: 6px;
  align-items: center;
}

.map-search-input {
  flex: 1;
  min-width: 0;
  height: 28px;
  border: 0.5px solid var(--line);
  border-radius: 14px;
  background: #fff;
  padding: 0 12px;
  font-size: 12px;
  color: var(--main);
  outline: none;
}

.map-search-btn {
  height: 28px;
  border: none;
  border-radius: 14px;
  background: var(--brand);
  color: #fff;
  font-size: 12px;
  padding: 0 14px;
  cursor: pointer;
}

.map-search-btn:disabled {
  opacity: 0.5;
  cursor: default;
}

.map-results {
  position: absolute;
  left: 8px;
  right: 8px;
  top: 42px;
  z-index: 6;
  max-height: 100px;
  overflow-y: auto;
  background: #fff;
  border: 0.5px solid var(--line);
  border-radius: 8px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
}

.map-result {
  display: block;
  width: 100%;
  text-align: left;
  border: none;
  background: #fff;
  padding: 7px 12px;
  cursor: pointer;
  border-bottom: 0.5px solid var(--line);
}

.map-result:last-child {
  border-bottom: none;
}

.map-result-name {
  display: block;
  font-size: 12px;
  color: var(--main);
  line-height: 1.4;
}

.map-result-addr {
  display: block;
  font-size: 10px;
  color: var(--sub);
  line-height: 1.4;
  margin-top: 1px;
}

.map-search-hint {
  position: absolute;
  left: 8px;
  top: 42px;
  z-index: 6;
  background: #fff;
  border: 0.5px solid var(--line);
  border-radius: 8px;
  font-size: 11px;
  color: var(--sub);
  padding: 6px 12px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
}

.map-locate-btn {
  position: absolute;
  right: 8px;
  bottom: 8px;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 5px rgba(0, 0, 0, 0.2);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--ink);
  z-index: 6;
  border: none;
  cursor: pointer;
}

.map-locate-btn svg {
  width: 16px;
  height: 16px;
}

.map-error {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  background: #f5f6f7;
  color: var(--muted);
  font-size: 12px;
  z-index: 7;
}

.map-error svg {
  width: 28px;
  height: 28px;
  color: var(--hint);
}

.map-retry {
  border: 0.5px solid var(--brand);
  color: var(--brand);
  background: #fff;
  border-radius: 12px;
  font-size: 12px;
  padding: 3px 14px;
  cursor: pointer;
}
</style>

<style>
/* AMap marker 内容为动态注入 HTML，无法被 scoped 样式命中，故放全局 */
.map-marker {
  position: absolute;
  display: flex;
  flex-direction: column;
  align-items: center;
  transform: translate(-50%, -100%);
  cursor: pointer;
  z-index: 4;
}

.map-marker .pin {
  width: 22px;
  height: 22px;
  border-radius: 50% 50% 50% 0;
  transform: rotate(-45deg);
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 2px 5px rgba(0, 0, 0, 0.18);
}

.map-marker .pin svg {
  width: 13px;
  height: 13px;
  transform: rotate(45deg);
}

.map-marker .bname {
  font-size: 9px;
  color: var(--ink);
  background: #fff;
  border-radius: 5px;
  padding: 1px 5px;
  margin-top: 3px;
  white-space: nowrap;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.15);
}

.map-marker.on .pin {
  background: var(--brand);
  color: #fff;
}

.map-marker.off .pin {
  background: #c9cdcb;
  color: #fff;
  opacity: 0.75;
}

.map-marker.off .bname {
  color: var(--muted);
}

.map-loc {
  position: absolute;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #2d5f3f;
  border: 3px solid #fff;
  box-shadow: 0 1px 6px rgba(0, 0, 0, 0.28);
  transform: translate(-50%, -50%);
}
</style>
