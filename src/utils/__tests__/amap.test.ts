import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

describe('loadAMap', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_AMAP_KEY', 'test-amap-key')
    vi.stubEnv('VITE_AMAP_SECURITY_CODE', 'test-security-code')
    document.head.innerHTML = ''
    delete (window as unknown as Record<string, unknown>)._AMapSecurityConfig
    delete (window as unknown as Record<string, unknown>).AMap
    vi.resetModules()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  function captureScript(): HTMLScriptElement {
    const script = document.head.querySelector('script')
    expect(script).not.toBeNull()
    return script as HTMLScriptElement
  }

  it('injects AMap script with key and async', async () => {
    const { loadAMap } = await import('../amap')
    const promise = loadAMap()
    const script = captureScript()
    expect(script.src).toContain('https://webapi.amap.com/maps?v=2.0')
    expect(script.src).toContain('key=test-amap-key')
    expect(script.async).toBe(true)
    ;(window as unknown as Record<string, unknown>).AMap = { version: '2.0' }
    script.onload?.(new Event('load'))
    await expect(promise).resolves.toEqual({ version: '2.0' })
  })

  it('sets securityJsCode before script loads', async () => {
    const { loadAMap } = await import('../amap')
    loadAMap()
    expect((window as unknown as { _AMapSecurityConfig: { securityJsCode: string } })._AMapSecurityConfig.securityJsCode).toBe('test-security-code')
  })

  it('resolves AMap from window on load', async () => {
    const { loadAMap } = await import('../amap')
    const promise = loadAMap()
    ;(window as unknown as Record<string, unknown>).AMap = { Maps: true }
    captureScript().onload?.(new Event('load'))
    await expect(promise).resolves.toEqual({ Maps: true })
  })

  it('reuses the same promise for repeated calls', async () => {
    const { loadAMap } = await import('../amap')
    const first = loadAMap()
    const second = loadAMap()
    expect(second).toBe(first)
    expect(document.head.querySelectorAll('script').length).toBe(1)
    ;(window as unknown as Record<string, unknown>).AMap = {}
    captureScript().onload?.(new Event('load'))
    await expect(first).resolves.toBeDefined()
  })

  it('rejects when script fails and allows retry', async () => {
    const { loadAMap } = await import('../amap')
    const first = loadAMap()
    captureScript().onerror?.(new Event('error'))
    await expect(first).rejects.toThrow('高德地图加载失败')
    const retry = loadAMap()
    expect(document.head.querySelectorAll('script').length).toBe(2)
    ;(window as unknown as Record<string, unknown>).AMap = { retried: true }
    const scripts = document.head.querySelectorAll('script')
    scripts[scripts.length - 1].onload?.(new Event('load'))
    await expect(retry).resolves.toEqual({ retried: true })
  })

  it('rejects when key is not configured', async () => {
    vi.stubEnv('VITE_AMAP_KEY', '')
    const { loadAMap } = await import('../amap')
    await expect(loadAMap()).rejects.toThrow('未配置高德地图 key')
  })
})
