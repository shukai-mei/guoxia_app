import { createApp } from 'vue'
import Vant, { Lazyload } from 'vant'
import 'vant/lib/index.css'
import App from './App.vue'
import router from './router'
import './style.css'
import { ensureIdentityInitialized } from './utils/identity'
import { resolveLaunchRoute } from './utils/launchPage'

ensureIdentityInitialized()

const launchRoute = resolveLaunchRoute(window.location.search)
if (launchRoute) {
  router.replace(launchRoute)
}

createApp(App).use(router).use(Vant).use(Lazyload).mount('#app')
