<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { showDialog, showImagePreview, showSuccessToast, showToast } from 'vant'
import { getProperty, getSlots, sendVerificationCode, submitAppointment } from '../../api'
import { ApiError } from '../../api/http'
import type { MediaItem, Property, Slot } from '../../api/types'
import { errorMessageOf, isPropertyUnavailableError } from '../../utils/error'
import { toDateString } from '../../utils/format'
import { isValidPhone } from '../../utils/validate'

const route = useRoute()
const router = useRouter()

const propertyId = route.params.id as string

const loading = ref(true)
const offShelf = ref(false)
const errorText = ref('')
const property = ref<Property | null>(null)

const appointment = ref({ name: '', phone: '', code: '' })
const codeSending = ref(false)
const codeCountdown = ref(0)
let codeTimer: ReturnType<typeof setInterval> | undefined
const datePickerShow = ref(false)
const pickedDate = ref<string[]>([])
const selectedDate = ref('')
const slotsLoading = ref(false)
const slotsError = ref('')
const slotSupported = ref(true)
const slots = ref<Slot[]>([])
const selectedSlot = ref<Slot | null>(null)
const submitting = ref(false)

const AGREEMENT_STORAGE_KEY = 'booking-agreement-agreed'
const agreed = ref(localStorage.getItem(AGREEMENT_STORAGE_KEY) === '1')

watch(agreed, (value) => {
  if (value) {
    localStorage.setItem(AGREEMENT_STORAGE_KEY, '1')
  } else {
    localStorage.removeItem(AGREEMENT_STORAGE_KEY)
  }
})

const minDate = new Date()
minDate.setHours(0, 0, 0, 0)
const maxDate = new Date(2036, 11, 31)

let refreshedOnce = false
let refreshing = false

function datePartsOf(value: Date): string[] {
  return [
    String(value.getFullYear()),
    String(value.getMonth() + 1).padStart(2, '0'),
    String(value.getDate()).padStart(2, '0')
  ]
}

async function load() {
  loading.value = true
  errorText.value = ''
  try {
    property.value = await getProperty(propertyId)
    offShelf.value = false
  } catch (error) {
    if (error instanceof ApiError && error.code === 404) {
      offShelf.value = true
    } else {
      errorText.value = errorMessageOf(error)
    }
  } finally {
    loading.value = false
  }
}

function sortByOrder(items: MediaItem[]): MediaItem[] {
  return [...items].sort((a, b) => a.sortOrder - b.sortOrder)
}

const surrounding = computed(() =>
  sortByOrder(property.value?.media.filter((m) => m.type === 'SURROUNDING') ?? [])
)
const video = computed(() => property.value?.media.find((m) => m.type === 'VIDEO'))
const building = computed(() => property.value?.building ?? null)
const housekeeper = computed(() => property.value?.building?.housekeeper ?? null)
const addressMedia = computed(() =>
  [...(building.value?.media ?? [])].sort((a, b) => a.sortOrder - b.sortOrder)
)

const supportsAppointment = computed(() => building.value !== null)
const rented = computed(() => property.value?.rentStatus === 'RENTED')

const fromAppointment = computed(() => route.query.from === 'appointment')

async function refreshMedia() {
  if (refreshedOnce || refreshing) {
    return
  }
  refreshing = true
  try {
    const fresh = await getProperty(propertyId)
    property.value = fresh
    refreshedOnce = true
  } catch {
    // 刷新失败保持现状，避免无限重试
  } finally {
    refreshing = false
  }
}

function previewImages(items: MediaItem[], startIndex: number) {
  showImagePreview({ images: items.map((item) => item.url), startPosition: startIndex })
}

function previewAddressImages(startIndex: number) {
  showImagePreview({ images: addressMedia.value.map((item) => item.url), startPosition: startIndex })
}

function pad2(value: string): string {
  return value.padStart(2, '0')
}

function openDatePicker() {
  pickedDate.value = selectedDate.value
    ? selectedDate.value.split('-')
    : datePartsOf(new Date())
  datePickerShow.value = true
}

async function onDateConfirm() {
  const [year, month, day] = pickedDate.value
  if (!year || !month || !day) {
    datePickerShow.value = false
    return
  }
  selectedDate.value = `${year}-${pad2(month)}-${pad2(day)}`
  datePickerShow.value = false
  await loadSlots()
}

async function loadSlots() {
  if (!selectedDate.value) {
    return
  }
  slotsLoading.value = true
  slotsError.value = ''
  selectedSlot.value = null
  try {
    const result = await getSlots(propertyId, selectedDate.value)
    slotSupported.value = result.supported
    slots.value = result.slots
  } catch (error) {
    slotSupported.value = true
    slots.value = []
    slotsError.value = errorMessageOf(error)
  } finally {
    slotsLoading.value = false
  }
}

function selectSlot(slot: Slot) {
  if (!slot.available) {
    return
  }
  selectedSlot.value = slot
}

function openAgreement(type: 'service' | 'privacy') {
  router.push(`/agreement/${type}`)
}

function requireAgreement(): boolean {
  if (agreed.value) {
    return true
  }
  showToast('请先阅读并同意《用户服务协议》和《隐私政策》')
  return false
}

async function onSendCode() {
  if (!requireAgreement()) {
    return
  }
  if (!isValidPhone(appointment.value.phone)) {
    showToast('请输入有效的手机号')
    return
  }
  codeSending.value = true
  try {
    await sendVerificationCode(appointment.value.phone)
    showToast('验证码已发送')
    codeCountdown.value = 60
    codeTimer = setInterval(() => {
      codeCountdown.value -= 1
      if (codeCountdown.value <= 0) {
        clearInterval(codeTimer)
        codeTimer = undefined
      }
    }, 1000)
  } catch (error) {
    showToast(errorMessageOf(error))
  } finally {
    codeSending.value = false
  }
}

watch(
  () => appointment.value.phone,
  () => {
    appointment.value.code = ''
  }
)

onUnmounted(() => {
  if (codeTimer !== undefined) {
    clearInterval(codeTimer)
  }
})

async function onSubmit() {
  if (!requireAgreement()) {
    return
  }
  if (!appointment.value.name.trim()) {
    showToast('请填写姓名')
    return
  }
  if (!isValidPhone(appointment.value.phone)) {
    showToast('请输入有效的手机号')
    return
  }
  if (!/^\d{6}$/.test(appointment.value.code)) {
    showToast('请输入 6 位验证码')
    return
  }
  if (!selectedDate.value) {
    showToast('请选择看房日期')
    return
  }
  if (!selectedSlot.value) {
    showToast('请选择看房时段')
    return
  }
  submitting.value = true
  try {
    const result = await submitAppointment(propertyId, {
      name: appointment.value.name.trim(),
      phone: appointment.value.phone,
      code: appointment.value.code,
      date: selectedDate.value,
      slotStart: selectedSlot.value.start,
      slotEnd: selectedSlot.value.end
    })
    showSuccessToast('预约成功')
    router.replace({
      path: `/booking-success/${result.id}`,
      query: {
        propertyId: String(property.value?.id ?? ''),
        date: selectedDate.value,
        slotStart: selectedSlot.value.start,
        slotEnd: selectedSlot.value.end
      }
    })
  } catch (error) {
    if (error instanceof ApiError && isPropertyUnavailableError(error.code)) {
      showDialog({ message: errorMessageOf(error) })
    } else {
      showToast(errorMessageOf(error))
    }
    if (error instanceof ApiError && error.code === 404) {
      load()
      return
    }
    if (error instanceof ApiError && error.code === 409) {
      loadSlots()
    }
  } finally {
    submitting.value = false
  }
}

onMounted(async () => {
  selectedDate.value = toDateString(new Date())
  await load()
  if (!offShelf.value && !rented.value && building.value && !fromAppointment.value) {
    loadSlots()
  }
})
</script>

<template>
  <div>
    <van-nav-bar title="房源详情" left-arrow @click-left="router.back()" />

    <div class="page">
      <div class="page-content">
        <van-loading v-if="loading" class="state-block">加载中...</van-loading>

        <van-empty v-else-if="errorText" image="error" :description="errorText">
          <van-button size="small" type="primary" @click="load">重试</van-button>
        </van-empty>

        <van-empty v-else-if="offShelf" description="房源已下架" />

        <template v-else-if="property">
          <div class="detail-card">
            <div class="detail-title-row">
              <div class="detail-title">{{ property.title }}</div>
              <span
                class="status-tag"
                :class="rented ? 'status-tag--rented' : 'status-tag--rent'"
              >
                {{ rented ? '已租出' : '待租' }}
              </span>
            </div>
            <div class="detail-location">{{ property.location }}</div>
            <div class="detail-tags">
              <span class="spec-tag">{{ property.layout }}</span>
              <span class="spec-tag">{{ property.area }}㎡</span>
              <span class="spec-tag spec-tag--price">¥{{ property.rent }}<span class="price-yuan">元</span><span class="price-qi">起</span><span class="price-month">/月</span></span>
            </div>
            <div v-if="building" class="visit-row">
              <span class="lab">看房方式</span>
              <span
                class="visit-tag"
                :class="building.selfOpenSupported ? 'self' : 'escort'"
              >
                {{ building.selfOpenSupported ? '自助看房' : '管家带看' }}
              </span>
            </div>
            <div v-if="property.description" class="detail-description">
              {{ property.description }}
            </div>
            <div class="detail-contact">联系方式：<span>{{ property.contact }}</span></div>
          </div>

          <template v-if="building">
            <div class="section-title">楼栋信息</div>
            <div class="detail-card building-card">
              <div class="building-name">{{ building.name }}</div>
              <div class="building-address">{{ building.address }}</div>
              <div class="building-attrs">
                <div v-if="building.totalFloors" class="building-attr">
                  总楼层：{{ building.totalFloors }} 层
                </div>
                <div v-if="building.elevatorRatio" class="building-attr">
                  梯户比：{{ building.elevatorRatio }}
                </div>
                <div class="building-attr">
                  电梯：{{ building.hasElevator ? '已开放' : '暂未开放' }}
                </div>
                <div v-if="building.deliveryFacilities" class="building-attr">
                  快递与生活配套：{{ building.deliveryFacilities }}
                </div>
                <div v-if="building.livingExperience" class="building-attr">
                  采光噪音体验：{{ building.livingExperience }}
                </div>
              </div>
              <template v-if="addressMedia.length > 0">
                <div class="media-grid">
                  <van-image
                    v-for="(item, index) in addressMedia"
                    :key="item.key"
                    :src="item.url"
                    width="100%"
                    height="96px"
                    fit="cover"
                    radius="6"
                    lazy-load
                    @error="refreshMedia"
                    @click="previewAddressImages(index)"
                  />
                </div>
              </template>
            </div>

            <template v-if="housekeeper">
              <div class="section-title">管家服务</div>
              <div class="qr-wrap">
                <van-image
                  v-if="housekeeper.qrUrl"
                  :src="housekeeper.qrUrl"
                  width="96px"
                  height="96px"
                  fit="cover"
                  lazy-load
                  class="qr-real"
                />
                <div v-else class="qr-box">
                  <div class="qr-grid">
                    <div class="qr-corner tl"></div>
                    <div class="qr-corner tr"></div>
                    <div class="qr-corner bl"></div>
                    <div class="qr-dot" style="left: 30px; top: 12px"></div>
                    <div class="qr-dot" style="left: 42px; top: 28px"></div>
                    <div class="qr-dot" style="left: 60px; top: 16px"></div>
                    <div class="qr-dot" style="left: 28px; top: 50px"></div>
                    <div class="qr-dot" style="left: 52px; top: 62px"></div>
                    <div class="qr-dot" style="left: 68px; top: 48px"></div>
                    <div class="qr-dot" style="left: 38px; top: 76px"></div>
                    <div class="qr-dot" style="left: 66px; top: 72px"></div>
                    <div class="qr-center">
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2.6"
                        stroke-linejoin="round"
                        stroke-linecap="round"
                      >
                        <path d="M3 11l9-7 9 7" />
                        <path d="M5 10v9h14v-9" />
                      </svg>
                    </div>
                  </div>
                </div>
                <div class="qr-info">
                  <div class="name">
                    {{ housekeeper.name }}
                    <span class="online-tag">在线</span>
                  </div>
                  <div class="wx">微信号：<b>{{ housekeeper.contact }}</b></div>
                  <div class="tip">扫码添加管家微信，咨询房源、看房及签约事宜</div>
                </div>
              </div>
            </template>
          </template>

          <template v-if="surrounding.length > 0">
            <div class="section-title">周边图</div>
            <div class="media-grid">
              <van-image
                v-for="(item, index) in surrounding"
                :key="item.key"
                :src="item.url"
                width="100%"
                height="96px"
                fit="cover"
                radius="6"
                lazy-load
                @error="refreshMedia"
                @click="previewImages(surrounding, index)"
              />
            </div>
          </template>

          <template v-if="video">
            <div class="section-title">内屋视频</div>
            <video
              :key="video.key"
              :src="video.url"
              class="detail-video"
              controls
              playsinline
              preload="none"
              @error="refreshMedia"
            ></video>
          </template>

          <div v-if="!fromAppointment">
            <template v-if="rented">
              <div class="rented-notice">
                <span class="rented-notice-icon">🏠</span>
                <div class="rented-notice-body">
                  <div class="rented-notice-title">该房源已租出</div>
                  <div class="rented-notice-sub">暂不支持预约，可查看其他待租房源</div>
                </div>
              </div>
              <div class="disabled-submit">提交预约（已禁用）</div>
            </template>
            <div v-else class="appointment-card">
              <template v-if="supportsAppointment">
                <div class="section-title">预约看房</div>
                <van-form @submit="onSubmit">
                <van-cell-group inset>
                  <van-field
                    v-model="appointment.name"
                    name="name"
                    label="姓名"
                    placeholder="请输入姓名"
                    :rules="[{ required: true, message: '请填写姓名' }]"
                  />
                  <van-field
                    v-model="appointment.phone"
                    name="phone"
                    type="tel"
                    label="手机号"
                    placeholder="请输入 11 位手机号"
                    :rules="[{ required: true, message: '请填写手机号' }]"
                  >
                    <template #button>
                      <van-button
                        class="send-code-btn"
                        size="small"
                        type="primary"
                        plain
                        :loading="codeSending"
                        :disabled="codeCountdown > 0"
                        @click="onSendCode"
                      >
                        {{ codeCountdown > 0 ? `重新获取(${codeCountdown}s)` : '获取验证码' }}
                      </van-button>
                    </template>
                  </van-field>
                  <van-field
                    v-model="appointment.code"
                    name="code"
                    type="tel"
                    maxlength="6"
                    label="验证码"
                    placeholder="请输入 6 位验证码"
                    :rules="[{ required: true, message: '请填写验证码' }]"
                  />
                  <van-field
                    :model-value="selectedDate"
                    name="date"
                    readonly
                    is-link
                    label="看房日期"
                    placeholder="请选择看房日期"
                    @click="openDatePicker"
                  />
                </van-cell-group>

                <div class="slot-area">
                  <div class="slot-area-title">
                    选择看房时段
                    <span class="slot-date">{{ selectedDate }}</span>
                  </div>
                  <van-loading v-if="slotsLoading" class="slot-state" size="20px" />
                  <div v-else-if="slotsError" class="slot-state slot-error">
                    {{ slotsError }}
                    <van-button size="mini" type="primary" plain @click="loadSlots">重试</van-button>
                  </div>
                  <div v-else-if="!slotSupported" class="slot-state">
                    该房源暂不支持预约看房
                  </div>
                  <div v-else-if="slots.length === 0" class="slot-state">当日无可约时段</div>
                  <div v-else class="slot-grid">
                    <div
                      v-for="slot in slots"
                      :key="`${slot.start}-${slot.end}`"
                      class="slot-chip"
                      :class="{
                        'slot-chip-disabled': !slot.available,
                        'slot-chip-selected': selectedSlot === slot
                      }"
                      @click="selectSlot(slot)"
                    >
                      {{ slot.start }}~{{ slot.end }}
                    </div>
                  </div>
                  <div v-if="slots.length > 0" class="slot-legend">
                    图例：<span class="legend-sel">■ 已选</span>　<span>□ 可选</span>
                    <span class="legend-full">■ 已约满</span>
                  </div>
                </div>

                <div class="agreement-row">
                  <van-checkbox v-model="agreed" icon-size="15px">
                    <span class="agreement-text">
                      我已阅读并同意<a
                        class="agreement-link"
                        @click.stop.prevent="openAgreement('service')"
                        >《用户服务协议》</a
                      >和<a
                        class="agreement-link"
                        @click.stop.prevent="openAgreement('privacy')"
                        >《隐私政策》</a
                      >
                    </span>
                  </van-checkbox>
                </div>

                <div class="submit-wrap">
                  <van-button
                    round
                    block
                    type="primary"
                    native-type="submit"
                    :loading="submitting"
                  >
                    提交预约
                  </van-button>
                </div>
              </van-form>
              </template>
              <div v-else class="unsupported-tip">该房源暂不支持预约看房</div>
            </div>
          </div>
        </template>
      </div>
    </div>

    <van-popup v-model:show="datePickerShow" position="bottom" round>
      <van-date-picker
        v-model="pickedDate"
        title="选择看房日期"
        :columns-type="['year', 'month', 'day']"
        :min-date="minDate"
        :max-date="maxDate"
        @confirm="onDateConfirm"
        @cancel="datePickerShow = false"
      />
    </van-popup>
  </div>
</template>

<style scoped>
.state-block {
  display: flex;
  justify-content: center;
  padding: 48px 0;
}

.detail-card {
  background: #fff;
  border: 0.5px solid var(--line);
  border-radius: 14px;
  padding: 14px;
}

.detail-title-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.detail-title {
  font-size: 16px;
  font-weight: 600;
}

.detail-location {
  margin-top: 4px;
  font-size: 12px;
  color: var(--muted);
}

.detail-tags {
  display: flex;
  gap: 6px;
  margin-top: 10px;
}

.spec-tag {
  font-size: 11px;
  border: 0.5px solid var(--line2);
  border-radius: 7px;
  padding: 2px 9px;
  color: var(--sub);
  line-height: 1.5;
}

.spec-tag--price {
  color: var(--brand);
  background: var(--brand-light);
  border-color: transparent;
  font-weight: 500;
}

.price-yuan {
  font-size: 10px;
  font-weight: 400;
}

.price-qi {
  font-size: 8px;
  font-weight: 400;
}

.price-month {
  font-size: 10px;
}

.visit-row {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  margin-top: 10px;
}

.visit-row .lab {
  color: var(--muted);
  flex-shrink: 0;
}

.visit-tag {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 10px;
  font-weight: 500;
  border-radius: 6px;
  padding: 1px 7px;
  line-height: 1.5;
}

.visit-tag.self {
  color: #2d5f3f;
  background: #eaf3ee;
}

.visit-tag.escort {
  color: #c75e18;
  background: var(--brand-light);
}

.detail-description {
  margin-top: 12px;
  font-size: 14px;
  line-height: 1.6;
  color: var(--ink);
  white-space: pre-wrap;
}

.detail-contact {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 0.5px solid var(--line);
  font-size: 12px;
  color: var(--muted);
}

.detail-contact span {
  color: var(--ink);
}

.building-card {
  padding: 12px 14px;
}

.building-name {
  font-size: 14px;
  font-weight: 600;
}

.building-address {
  margin-top: 4px;
  font-size: 12px;
  color: var(--muted);
}

.building-attrs {
  margin-top: 8px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.building-attr {
  font-size: 13px;
  color: var(--ink);
}

.building-card .media-grid {
  margin-top: 10px;
}

.qr-wrap {
  display: flex;
  gap: 14px;
  align-items: center;
  background: #fff;
  border: 0.5px solid var(--line);
  border-radius: 14px;
  padding: 14px;
}

.qr-real {
  flex-shrink: 0;
  border-radius: 8px;
  border: 1px solid var(--line);
  background: #fff;
}

.qr-box {
  width: 96px;
  height: 96px;
  border-radius: 8px;
  border: 1px solid var(--line);
  background: #fff;
  padding: 7px;
  flex-shrink: 0;
  position: relative;
}

.qr-grid {
  width: 100%;
  height: 100%;
  position: relative;
  overflow: hidden;
}

.qr-corner {
  position: absolute;
  width: 22px;
  height: 22px;
  border: 2.5px solid var(--ink);
}

.qr-corner.tl {
  left: 0;
  top: 0;
  border-right: none;
  border-bottom: none;
}

.qr-corner.tr {
  right: 0;
  top: 0;
  border-left: none;
  border-bottom: none;
}

.qr-corner.bl {
  left: 0;
  bottom: 0;
  border-right: none;
  border-top: none;
}

.qr-dot {
  position: absolute;
  width: 4px;
  height: 4px;
  background: var(--ink);
}

.qr-center {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 18px;
  height: 18px;
  transform: translate(-50%, -50%);
  border-radius: 4px;
  background: var(--brand);
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
}

.qr-center svg {
  width: 12px;
  height: 12px;
}

.qr-info {
  flex: 1;
  min-width: 0;
}

.qr-info .name {
  font-size: 14px;
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 6px;
}

.online-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 10px;
  font-weight: 500;
  border-radius: 6px;
  padding: 1px 7px;
  line-height: 1.5;
  color: #2d5f3f;
  background: #eaf3ee;
}

.online-tag::before {
  content: '';
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: #2d5f3f;
}

.qr-info .wx {
  font-size: 12px;
  color: var(--sub);
  margin-top: 6px;
  word-break: break-all;
}

.qr-info .wx b {
  color: var(--ink);
}

.qr-info .tip {
  font-size: 11px;
  color: var(--muted);
  margin-top: 6px;
  line-height: 1.5;
}

.media-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}

.detail-video {
  width: 100%;
  aspect-ratio: 16 / 9;
  object-fit: cover;
  border-radius: 8px;
  background: #000;
}

.appointment-card {
  margin-top: 16px;
  background: #fff;
  border: 0.5px solid var(--line);
  border-radius: 14px;
  padding: 12px 0 16px;
}

.rented-notice {
  margin-top: 14px;
  background: #f5f6f7;
  border: 0.5px solid var(--line);
  border-radius: 12px;
  padding: 14px;
  display: flex;
  align-items: center;
  gap: 10px;
}

.rented-notice-icon {
  font-size: 18px;
  flex-shrink: 0;
}

.rented-notice-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--sub);
}

.rented-notice-sub {
  margin-top: 3px;
  font-size: 11px;
  color: var(--muted);
}

.disabled-submit {
  margin-top: 12px;
  background: #fff;
  color: var(--hint);
  border: 0.5px solid var(--line);
  border-radius: 12px;
  padding: 12px;
  font-size: 14px;
  text-align: center;
}

.send-code-btn {
  background: var(--brand-light);
  border-color: transparent;
  color: var(--brand);
}

.slot-area {
  margin: 12px 16px 0;
}

.slot-area-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--ink);
  margin-bottom: 8px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.slot-date {
  font-size: 11px;
  font-weight: 400;
  color: var(--muted);
}

.slot-state {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 8px;
  padding: 12px 0;
  font-size: 13px;
  color: var(--muted);
}

.slot-error {
  color: var(--accent);
}

.slot-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}

.slot-chip {
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 0.5px solid var(--line2);
  border-radius: 9px;
  font-size: 11px;
  color: var(--ink);
  background: #fff;
}

.slot-chip-disabled {
  color: #c0beb5;
  border-color: transparent;
  background: #f2f3f5;
}

.slot-chip-selected {
  color: #fff;
  border-color: transparent;
  background: var(--brand);
  font-weight: 500;
}

.slot-legend {
  margin-top: 10px;
  font-size: 11px;
  color: var(--muted);
}

.legend-sel {
  color: var(--brand);
  font-weight: 500;
}

.legend-full {
  color: #c0beb5;
}

.unsupported-tip {
  padding: 20px 16px 8px;
  text-align: center;
  font-size: 14px;
  color: var(--muted);
}

.agreement-row {
  padding: 14px 16px 0;
}

.agreement-row :deep(.van-checkbox__label) {
  margin-left: 8px;
  font-size: 12px;
  line-height: 18px;
  color: var(--muted);
}

.agreement-link {
  color: var(--brand);
}

.submit-wrap {
  padding: 16px 16px 0;
}
</style>
