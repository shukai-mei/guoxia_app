declare global {
  interface Window {
    _AMapSecurityConfig?: { securityJsCode?: string }
    AMap?: unknown
  }
}

let amapPromise: Promise<unknown> | null = null

export function loadAMap(): Promise<unknown> {
  if (amapPromise) {
    return amapPromise
  }
  const key = import.meta.env.VITE_AMAP_KEY
  if (!key) {
    return Promise.reject(new Error('未配置高德地图 key（VITE_AMAP_KEY）'))
  }
  amapPromise = new Promise((resolve, reject) => {
    const securityJsCode = import.meta.env.VITE_AMAP_SECURITY_CODE
    if (securityJsCode) {
      window._AMapSecurityConfig = { securityJsCode }
    }
    const script = document.createElement('script')
    script.src = `https://webapi.amap.com/maps?v=2.0&key=${encodeURIComponent(key)}`
    script.async = true
    script.onload = () => resolve(window.AMap)
    script.onerror = () => {
      amapPromise = null
      reject(new Error('高德地图加载失败'))
    }
    document.head.appendChild(script)
  })
  return amapPromise
}
