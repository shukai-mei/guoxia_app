import { describe, it, expect } from 'vitest'
import { resolveLaunchRoute } from '../launchPage'

describe('resolveLaunchRoute', () => {
  it('跳转我的预约页当 page=my-appointments', () => {
    expect(resolveLaunchRoute('?wxcode=abc&page=my-appointments')).toBe('/my-appointments')
  })

  it('无 page 参数返回 null', () => {
    expect(resolveLaunchRoute('?wxcode=abc')).toBeNull()
    expect(resolveLaunchRoute('')).toBeNull()
  })

  it('其他 page 值返回 null', () => {
    expect(resolveLaunchRoute('?page=other')).toBeNull()
  })
})
