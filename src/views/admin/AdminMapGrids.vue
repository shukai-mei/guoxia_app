<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { showConfirmDialog, showSuccessToast, showToast } from 'vant'
import { adminGetMapGrids, adminUpdateMapGrids } from '../../api'
import type { Grid, GridInput } from '../../api/types'
import { loadAMap } from '../../utils/amap'
import { errorMessageOf } from '../../utils/error'

const router = useRouter()

const grids = ref<Grid[]>([])
const loading = ref(true)
const loadError = ref('')
const saving = ref(false)

const containerRef = ref<HTMLDivElement | null>(null)
const loadFailed = ref(false)

let AMapInstance: any = null
let map: any = null
const rectangles: any[] = []
const labels: any[] = []

const firstCorner = ref<{ lng: number; lat: number } | null>(null)
const drawingSecond = ref(false)
let draftRectangle: any = null
const cornerMarkers: any[] = []

const nameDialogVisible = ref(false)
const nameInput = ref('')
let draftBounds: { minLat: number; maxLat: number; minLng: number; maxLng: number } | null = null

function clearOverlays() {
  for (const rect of rectangles) {
    map.remove(rect)
  }
  rectangles.length = 0
  for (const label of labels) {
    map.remove(label)
  }
  labels.length = 0
}

function drawSavedGrids() {
  if (!map) {
    return
  }
  clearOverlays()
  for (const grid of grids.value) {
    const rect = new AMapInstance.Rectangle({
      bounds: new AMapInstance.Bounds(
        [grid.minLng, grid.minLat],
        [grid.maxLng, grid.maxLat]
      ),
      strokeColor: '#f57c2a',
      strokeWeight: 2,
      fillColor: '#f57c2a',
      fillOpacity: 0.12,
      bubble: true
    })
    map.add(rect)
    rectangles.push(rect)
    const label = new AMapInstance.Text({
      text: grid.name,
      position: [grid.centerLng, grid.centerLat],
      bubble: true,
      style: {
        'background-color': 'rgba(245, 124, 42, 0.9)',
        color: '#fff',
        'font-size': '12px',
        padding: '2px 8px',
        'border-radius': '4px'
      }
    })
    map.add(label)
    labels.push(label)
  }
}

function clearDrawingState() {
  firstCorner.value = null
  drawingSecond.value = false
  if (draftRectangle) {
    map.remove(draftRectangle)
    draftRectangle = null
  }
  for (const marker of cornerMarkers) {
    map.remove(marker)
  }
  cornerMarkers.length = 0
}

function placeCornerMarker(lng: number, lat: number) {
  const marker = new AMapInstance.Marker({
    position: [lng, lat],
    content: '<div class="grid-corner-pin"></div>',
    zIndex: 120
  })
  map.add(marker)
  cornerMarkers.push(marker)
}

function onMapClick(event: { lnglat: { getLng: () => number; getLat: () => number } }) {
  if (!map || nameDialogVisible.value) {
    return
  }
  const lng = event.lnglat.getLng()
  const lat = event.lnglat.getLat()
  if (!firstCorner.value) {
    firstCorner.value = { lng, lat }
    placeCornerMarker(lng, lat)
    drawingSecond.value = true
    return
  }
  const minLat = Math.min(firstCorner.value.lat, lat)
  const maxLat = Math.max(firstCorner.value.lat, lat)
  const minLng = Math.min(firstCorner.value.lng, lng)
  const maxLng = Math.max(firstCorner.value.lng, lng)
  if (minLat === maxLat || minLng === maxLng) {
    showToast('两个角点不能在同一条线上')
    return
  }
  draftBounds = { minLat, maxLat, minLng, maxLng }
  draftRectangle = new AMapInstance.Rectangle({
    bounds: new AMapInstance.Bounds([minLng, minLat], [maxLng, maxLat]),
    strokeColor: '#1989fa',
    strokeWeight: 2,
    strokeStyle: 'dashed',
    fillColor: '#1989fa',
    fillOpacity: 0.12,
    bubble: true
  })
  map.add(draftRectangle)
  placeCornerMarker(lng, lat)
  nameInput.value = ''
  nameDialogVisible.value = true
}

function confirmName() {
  const name = nameInput.value.trim()
  if (!name) {
    showToast('请输入社区名称')
    return
  }
  if (name.length > 50) {
    showToast('社区名称不能超过 50 字')
    return
  }
  if (grids.value.some((grid) => grid.name === name)) {
    showToast('网格名称重复：' + name)
    return
  }
  if (draftBounds) {
    grids.value.push({ name, ...draftBounds, centerLat: 0, centerLng: 0 })
    drawSavedGrids()
  }
  clearDrawingState()
  nameDialogVisible.value = false
  showSuccessToast('已添加网格，点击保存生效')
}

function cancelName() {
  clearDrawingState()
  nameDialogVisible.value = false
}

function onDialogClose(action: string): boolean {
  if (action === 'confirm') {
    confirmName()
  } else {
    cancelName()
  }
  return false
}

async function removeGrid(index: number) {
  const grid = grids.value[index]
  try {
    await showConfirmDialog({
      title: '删除网格',
      message: `确定删除「${grid.name}」吗？`
    })
  } catch {
    return
  }
  grids.value.splice(index, 1)
  drawSavedGrids()
}

async function save() {
  if (saving.value) {
    return
  }
  if (!grids.value.length) {
    showToast('至少需要一个网格')
    return
  }
  const input: GridInput[] = grids.value.map((grid) => ({
    name: grid.name,
    minLat: grid.minLat,
    maxLat: grid.maxLat,
    minLng: grid.minLng,
    maxLng: grid.maxLng
  }))
  saving.value = true
  try {
    grids.value = await adminUpdateMapGrids(input)
    drawSavedGrids()
    showSuccessToast('保存成功')
  } catch (error) {
    showToast(errorMessageOf(error))
  } finally {
    saving.value = false
  }
}

async function load() {
  loading.value = true
  loadError.value = ''
  try {
    grids.value = await adminGetMapGrids()
  } catch (error) {
    loadError.value = errorMessageOf(error)
  } finally {
    loading.value = false
  }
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
    const first = grids.value[0]
    map = new AMapInstance.Map(containerRef.value, {
      zoom: 13,
      center: first ? [first.centerLng, first.centerLat] : [114.06, 22.55],
      viewMode: '2D'
    })
    map.on('click', onMapClick)
    drawSavedGrids()
  } catch {
    loadFailed.value = true
  }
}

onMounted(() => {
  nextTick(async () => {
    await load()
    await nextTick()
    await initMap()
  })
})

onBeforeUnmount(() => {
  if (map) {
    map.destroy()
    map = null
  }
  rectangles.length = 0
  labels.length = 0
  cornerMarkers.length = 0
  draftRectangle = null
})
</script>

<template>
  <div>
    <van-nav-bar title="社区网格" left-arrow @click-left="router.back()" />

    <div class="page">
      <div class="page-content">
        <van-loading v-if="loading" class="state-block" color="#1989fa">
          加载中...
        </van-loading>

        <van-empty v-else-if="loadError" image="error" :description="loadError">
          <van-button size="small" type="primary" @click="load">重试</van-button>
        </van-empty>

        <template v-else>
          <div class="map-card">
            <div class="map-hint">
              {{ drawingSecond ? '再点击地图上的对角点，完成网格' : '在地图上依次点击两个对角点，划出一个网格' }}
            </div>
            <div class="map-wrap">
              <div ref="containerRef" class="map-canvas"></div>
              <div v-if="loadFailed" class="map-error">
                <span>地图加载失败</span>
                <button type="button" class="map-retry" @click="initMap">重试</button>
              </div>
            </div>
            <button v-if="drawingSecond" type="button" class="draw-cancel" @click="clearDrawingState">
              取消本次绘制
            </button>
          </div>

          <van-cell-group inset>
            <van-cell v-for="(grid, index) in grids" :key="grid.name" :title="grid.name">
              <template #label>
                <div class="grid-bounds">
                  纬度 {{ grid.minLat.toFixed(4) }} ~ {{ grid.maxLat.toFixed(4) }}<br />
                  经度 {{ grid.minLng.toFixed(4) }} ~ {{ grid.maxLng.toFixed(4) }}
                </div>
              </template>
              <template #value>
                <van-button size="mini" plain type="danger" @click="removeGrid(index)">
                  删除
                </van-button>
              </template>
            </van-cell>
          </van-cell-group>

          <div class="save-wrap">
            <van-button
              round
              block
              type="primary"
              :loading="saving"
              @click="save"
            >
              保存网格配置
            </van-button>
          </div>
        </template>
      </div>
    </div>

    <van-dialog
      v-model:show="nameDialogVisible"
      title="网格名称"
      show-cancel-button
      :before-close="onDialogClose"
    >
      <van-field
        v-model="nameInput"
        placeholder="例如：默认社区"
        maxlength="50"
      />
    </van-dialog>
  </div>
</template>

<style scoped>
.state-block {
  display: flex;
  justify-content: center;
  padding: 48px 0;
}

.map-card {
  margin: 12px 16px 0;
}

.map-hint {
  background: #fff7f0;
  color: #e06a1b;
  font-size: 12px;
  border-radius: 8px;
  padding: 8px 12px;
  margin-bottom: 8px;
}

.map-wrap {
  position: relative;
  border-radius: 10px;
  overflow: hidden;
  border: 0.5px solid var(--line);
}

.map-canvas {
  height: 320px;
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
  color: #969799;
  font-size: 12px;
  z-index: 7;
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

.draw-cancel {
  display: block;
  margin: 8px 0 0 auto;
  background: #fff;
  border: 0.5px solid var(--line);
  border-radius: 12px;
  font-size: 11px;
  color: #646566;
  padding: 3px 10px;
  cursor: pointer;
}

.grid-bounds {
  font-size: 11px;
  color: #969799;
  line-height: 1.5;
}

.save-wrap {
  padding: 16px;
}
</style>

<style>
.grid-corner-pin {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: #1989fa;
  border: 2px solid #fff;
  box-shadow: 0 1px 6px rgba(0, 0, 0, 0.3);
}
</style>
