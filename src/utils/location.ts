import { getJsSdkConfig } from '../api'
import type { Grid } from '../api/types'

declare global {
  interface Window {
    wx?: {
      config: (options: Record<string, unknown>) => void
      ready: (callback: () => void) => void
      error: (callback: () => void) => void
      getLocation: (options: Record<string, unknown>) => void
    }
  }
}

export interface GridBounds {
  minLat: number
  maxLat: number
  minLng: number
  maxLng: number
}

export interface LocationPoint {
  lat: number
  lng: number
}

export function containsGrid(bounds: GridBounds, lat: number, lng: number): boolean {
  return lat >= bounds.minLat && lat <= bounds.maxLat && lng >= bounds.minLng && lng <= bounds.maxLng
}

export function clampToGrid(bounds: GridBounds, lat: number, lng: number): LocationPoint {
  return {
    lat: Math.max(bounds.minLat, Math.min(bounds.maxLat, lat)),
    lng: Math.max(bounds.minLng, Math.min(bounds.maxLng, lng))
  }
}

export function distanceKm(a: LocationPoint, b: LocationPoint): number {
  const R = 6371.0088
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(s))
}

export function nearestGrid(grids: Grid[], lat: number, lng: number): Grid | undefined {
  let best: Grid | undefined
  let bestDistance = Infinity
  for (const grid of grids) {
    const clamped = clampToGrid(grid, lat, lng)
    const d = distanceKm({ lat, lng }, clamped)
    if (d < bestDistance) {
      bestDistance = d
      best = grid
    }
  }
  return best
}

const PI = Math.PI
const WGS_A = 6378245.0
const WGS_EE = 0.00669342162296594323

function outOfChina(lat: number, lng: number): boolean {
  return lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271
}

function transformLat(x: number, y: number): number {
  let ret = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x))
  ret += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0
  ret += ((20.0 * Math.sin(y * PI) + 40.0 * Math.sin((y / 3.0) * PI)) * 2.0) / 3.0
  ret += ((160.0 * Math.sin((y / 12.0) * PI) + 320 * Math.sin((y * PI) / 30.0)) * 2.0) / 3.0
  return ret
}

function transformLng(x: number, y: number): number {
  let ret = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x))
  ret += ((20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0) / 3.0
  ret += ((20.0 * Math.sin(x * PI) + 40.0 * Math.sin((x / 3.0) * PI)) * 2.0) / 3.0
  ret += ((150.0 * Math.sin((x / 12.0) * PI) + 300.0 * Math.sin((x / 30.0) * PI)) * 2.0) / 3.0
  return ret
}

export function wgs84ToGcj02(lat: number, lng: number): LocationPoint {
  if (outOfChina(lat, lng)) {
    return { lat, lng }
  }
  let dLat = transformLat(lng - 105.0, lat - 35.0)
  let dLng = transformLng(lng - 105.0, lat - 35.0)
  const radLat = (lat / 180.0) * PI
  let magic = Math.sin(radLat)
  magic = 1 - WGS_EE * magic * magic
  const sqrtMagic = Math.sqrt(magic)
  dLat = (dLat * 180.0) / (((WGS_A * (1 - WGS_EE)) / (magic * sqrtMagic)) * PI)
  dLng = (dLng * 180.0) / ((WGS_A / sqrtMagic) * Math.cos(radLat) * PI)
  return { lat: lat + dLat, lng: lng + dLng }
}

function isWechat(): boolean {
  return /micromessenger/i.test(navigator.userAgent)
}

let jweixinPromise: Promise<unknown> | null = null

function loadJweixin(): Promise<unknown> {
  if (jweixinPromise) {
    return jweixinPromise
  }
  if (window.wx) {
    jweixinPromise = Promise.resolve(window.wx)
    return jweixinPromise
  }
  jweixinPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://res.wx.qq.com/open/js/jweixin-1.6.0.js'
    script.async = true
    script.onload = () => resolve(window.wx)
    script.onerror = () => {
      jweixinPromise = null
      reject(new Error('微信 JS-SDK 加载失败'))
    }
    document.head.appendChild(script)
  })
  return jweixinPromise
}

function getWechatLocation(): Promise<LocationPoint | null> {
  return new Promise((resolve) => {
    let settled = false
    const done = (value: LocationPoint | null) => {
      if (!settled) {
        settled = true
        resolve(value)
      }
    }
    const timeout = window.setTimeout(() => done(null), 12000)
    loadJweixin()
      .then(async () => {
        const config = await getJsSdkConfig(window.location.href)
        const wx = window.wx
        if (!wx) {
          done(null)
          return
        }
        wx.config({
          debug: false,
          appId: config.appId,
          timestamp: config.timestamp,
          nonceStr: config.nonceStr,
          signature: config.signature,
          jsApiList: ['getLocation']
        })
        wx.ready(() => {
          wx.getLocation({
            type: 'gcj02',
            success: (res: { latitude: number; longitude: number }) => {
              window.clearTimeout(timeout)
              done({ lat: res.latitude, lng: res.longitude })
            },
            fail: () => {
              window.clearTimeout(timeout)
              done(null)
            }
          })
        })
        wx.error(() => {
          window.clearTimeout(timeout)
          done(null)
        })
      })
      .catch(() => {
        window.clearTimeout(timeout)
        done(null)
      })
  })
}

function getNavigatorLocation(): Promise<LocationPoint | null> {
  return new Promise((resolve) => {
    if (!('geolocation' in navigator) || !navigator.geolocation) {
      resolve(null)
      return
    }
    navigator.geolocation.getCurrentPosition(
      (position) =>
        resolve(wgs84ToGcj02(position.coords.latitude, position.coords.longitude)),
      () => resolve(null),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 }
    )
  })
}

export function getTenantLocation(): Promise<LocationPoint | null> {
  if (isWechat()) {
    return getWechatLocation()
  }
  return getNavigatorLocation()
}
