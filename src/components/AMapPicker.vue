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

let AMapInstance: any = null
let map: any = null
let marker: any = null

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
})
</script>

<template>
  <div class="amap-picker">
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

.picker-canvas {
  height: 200px;
}

.picker-clear {
  position: absolute;
  right: 8px;
  top: 8px;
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
