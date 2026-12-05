<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { loadAMap } from '../utils/amap'
import type { LocationPoint } from '../utils/location'

const props = defineProps<{
  modelValue: LocationPoint | null
}>()

const emit = defineEmits<{
  'update:modelValue': [value: LocationPoint | null]
}>()

const containerRef = ref<HTMLDivElement | null>(null)
const loadFailed = ref(false)
const keyword = ref('')
const results = ref<Array<{ name: string; address: string; lng: number; lat: number }>>([])
const searching = ref(false)
const searchFailed = ref(false)
const searched = ref(false)

let AMapInstance: any = null
let map: any = null
let marker: any = null
let placeSearch: any = null
let placeSearchReady: Promise<void> | null = null

function initPlaceSearch() {
  if (placeSearchReady) {
    return
  }
  placeSearchReady = new Promise<void>((resolve) => {
    if (!AMapInstance || typeof AMapInstance.plugin !== 'function') {
      resolve()
      return
    }
    AMapInstance.plugin(['AMap.PlaceSearch'], () => {
      placeSearch = new AMapInstance.PlaceSearch({ city: '深圳市', pageSize: 10 })
      resolve()
    })
  })
}

function placeMarker(point: LocationPoint, zoomTo: boolean) {
  const position = [point.lng, point.lat]
  if (marker) {
    marker.setPosition(position)
  } else {
    marker = new AMapInstance.Marker({
      position,
      draggable: true,
      content: '<div class="amap-picker-pin"></div>',
      zIndex: 110
    })
    marker.on('dragend', (event: { lnglat: { getLng: () => number; getLat: () => number } }) => {
      emit('update:modelValue', { lat: event.lnglat.getLat(), lng: event.lnglat.getLng() })
    })
    map.add(marker)
  }
  if (zoomTo) {
    map.setZoomAndCenter(15, position)
  }
}

function setPoint(lng: number, lat: number) {
  const point = { lat, lng }
  emit('update:modelValue', point)
  placeMarker(point, false)
}

function clearPoint() {
  if (map && marker) {
    map.remove(marker)
    marker = null
  }
  emit('update:modelValue', null)
}

async function runSearch() {
  const kw = keyword.value.trim()
  if (!kw || searching.value) {
    return
  }
  searching.value = true
  searchFailed.value = false
  await placeSearchReady
  if (!placeSearch || typeof placeSearch.search !== 'function') {
    searching.value = false
    searchFailed.value = true
    return
  }
  placeSearch.search(kw, (status: string, result: any) => {
    searching.value = false
    if (status === 'complete' && result?.poiList?.pois?.length) {
      searched.value = true
      results.value = result.poiList.pois.map((poi: any) => ({
        name: poi.name,
        address: poi.address || '',
        lng: poi.location.lng,
        lat: poi.location.lat
      }))
    } else if (status === 'no_data') {
      searched.value = true
      results.value = []
    } else {
      searched.value = false
      results.value = []
      searchFailed.value = true
    }
  })
}

function selectResult(item: { name: string; address: string; lng: number; lat: number }) {
  setPoint(item.lng, item.lat)
  if (map) {
    map.setZoomAndCenter(15, [item.lng, item.lat])
  }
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
    map = new AMapInstance.Map(containerRef.value, { zoom: 15, viewMode: '2D' })
    map.on('click', (event: { lnglat: { getLng: () => number; getLat: () => number } }) => {
      setPoint(event.lnglat.getLng(), event.lnglat.getLat())
    })
    initPlaceSearch()
    if (props.modelValue) {
      placeMarker(props.modelValue, true)
    }
  } catch {
    loadFailed.value = true
  }
}

watch(
  () => props.modelValue,
  (value) => {
    if (!map) {
      return
    }
    if (value) {
      placeMarker(value, false)
    } else if (marker) {
      map.remove(marker)
      marker = null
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
  marker = null
  placeSearch = null
  placeSearchReady = null
})
</script>

<template>
  <div class="amap-picker">
    <div class="picker-search">
      <input
        v-model="keyword"
        class="picker-search-input"
        type="text"
        placeholder="搜索地址选点（深圳市）"
        @keyup.enter="runSearch"
      />
      <button
        type="button"
        class="picker-search-btn"
        :disabled="searching"
        @click="runSearch"
      >
        检索
      </button>
    </div>
    <div v-if="results.length" class="picker-results">
      <button
        v-for="(item, index) in results"
        :key="index"
        type="button"
        class="picker-result"
        @click="selectResult(item)"
      >
        <span class="picker-result-name">{{ item.name }}</span>
        <span class="picker-result-addr">{{ item.address }}</span>
      </button>
    </div>
    <div v-else-if="searching" class="picker-search-hint">检索中…</div>
    <div v-else-if="searchFailed" class="picker-search-hint">检索失败，请重试</div>
    <div v-else-if="searched" class="picker-search-hint">未找到相关地址</div>
    <div ref="containerRef" class="picker-canvas"></div>
    <button
      v-if="modelValue && !loadFailed"
      type="button"
      class="picker-clear"
      @click="clearPoint"
    >
      清除选点
    </button>
    <div v-if="loadFailed" class="picker-error">
      <span>地图加载失败</span>
      <button type="button" class="picker-retry" @click="initMap">重试</button>
    </div>
  </div>
</template>

<style scoped>
.amap-picker {
  position: relative;
  border-radius: 10px;
  overflow: hidden;
  border: 0.5px solid var(--line);
  background: #edf1ef;
}

.picker-search {
  position: absolute;
  left: 8px;
  right: 8px;
  top: 8px;
  z-index: 6;
  display: flex;
  gap: 6px;
  align-items: center;
}

.picker-search-input {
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

.picker-search-btn {
  height: 28px;
  border: none;
  border-radius: 14px;
  background: var(--brand);
  color: #fff;
  font-size: 12px;
  padding: 0 14px;
  cursor: pointer;
}

.picker-search-btn:disabled {
  opacity: 0.5;
  cursor: default;
}

.picker-results {
  position: absolute;
  left: 8px;
  right: 8px;
  top: 42px;
  z-index: 6;
  max-height: 132px;
  overflow-y: auto;
  background: #fff;
  border: 0.5px solid var(--line);
  border-radius: 8px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
}

.picker-result {
  display: block;
  width: 100%;
  text-align: left;
  border: none;
  background: #fff;
  padding: 7px 12px;
  cursor: pointer;
  border-bottom: 0.5px solid var(--line);
}

.picker-result:last-child {
  border-bottom: none;
}

.picker-result-name {
  display: block;
  font-size: 12px;
  color: var(--main);
  line-height: 1.4;
}

.picker-result-addr {
  display: block;
  font-size: 10px;
  color: var(--sub);
  line-height: 1.4;
  margin-top: 1px;
}

.picker-search-hint {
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

.picker-canvas {
  height: 200px;
}

.picker-clear {
  position: absolute;
  right: 8px;
  top: 44px;
  z-index: 6;
  background: #fff;
  border: 0.5px solid var(--line);
  border-radius: 12px;
  font-size: 11px;
  color: var(--sub);
  padding: 3px 10px;
  cursor: pointer;
}

.picker-error {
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

.picker-retry {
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
.amap-picker-pin {
  position: absolute;
  width: 18px;
  height: 18px;
  border-radius: 50% 50% 50% 0;
  transform: rotate(-45deg);
  background: var(--brand, #f57c2a);
  border: 2px solid #fff;
  box-shadow: 0 1px 6px rgba(0, 0, 0, 0.28);
}
</style>
