<template>
  <div class="go-page">
    <div class="go-card">
      <div class="go-title">正在打开轻亭看房小程序</div>
      <div class="go-subtitle">如未自动跳转，请点击下方按钮</div>
      <van-button type="primary" round block @click="openMiniProgram">打开小程序</van-button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted } from 'vue'
import { useRouter } from 'vue-router'

const MINI_PROGRAM_URL_LINK = 'https://wxmpurl.cn/0NkDBFOq0kj'

const router = useRouter()

function isWeChat(): boolean {
  return typeof navigator !== 'undefined' && /MicroMessenger/i.test(navigator.userAgent)
}

function openMiniProgram(): void {
  window.location.replace(MINI_PROGRAM_URL_LINK)
}

onMounted(() => {
  if (!isWeChat()) {
    router.replace('/my-appointments')
    return
  }
  openMiniProgram()
})
</script>

<style scoped>
.go-page {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--brand-light);
  padding: 24px;
}

.go-card {
  width: 100%;
  max-width: 340px;
  background: #fff;
  border-radius: 16px;
  padding: 40px 24px;
  text-align: center;
  box-shadow: 0 4px 16px rgba(197, 94, 24, 0.08);
}

.go-title {
  font-size: 18px;
  font-weight: 600;
  color: var(--brand-strong);
  margin-bottom: 8px;
}

.go-subtitle {
  font-size: 14px;
  color: #999;
  margin-bottom: 24px;
}
</style>
