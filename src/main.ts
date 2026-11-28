import { createApp } from 'vue'
import Vant, { Lazyload } from 'vant'
import 'vant/lib/index.css'
import App from './App.vue'
import router from './router'
import './style.css'
import { ensureIdentityInitialized } from './utils/identity'
import { resolveLaunchRoute } from './utils/launchPage'

ensureIdentityInitialized()

createApp(App).use(router).use(Vant).use(Lazyload).mount('#app')

// 必须放在 mount 之后：mount 前调用会被 vue-router 安装时的首次导航（以当前 URL 为准）覆盖
const launchRoute = resolveLaunchRoute(window.location.search)
if (launchRoute) {
  router.replace(launchRoute)
}
