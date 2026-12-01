import { describe, expect, it } from 'vitest'
import MockAdapter from 'axios-mock-adapter'
import { http } from '../http'
import {
  adminCreateBuilding,
  adminDeleteBuilding,
  adminDeleteKbDoc,
  adminGetKbDocs,
  adminGetProperty,
  adminListAppointments,
  adminListBuildings,
  adminListProperties,
  adminSaveKbDoc,
  adminUpdateBuilding,
  batchUpdatePropertyStatus,
  clearChatSession,
  confirmAppointment,
  createHousekeeper,
  createProperty,
  deleteHousekeeper,
  exchangeWechatSession,
  getAiChatSwitch,
  getChatHistory,
  getDailyPassword,
  getMyAppointments,
  getProperty,
  getSlots,
  listHousekeepers,
  listProperties,
  openDoor,
  rejectAppointment,
  resendAppointmentSms,
  sendVerificationCode,
  submitAppointment,
  updateHousekeeper,
  updateProperty,
  updatePropertyRentStatus,
  updatePropertyStatus,
  uploadFile,
  upsertDailyPassword
} from '../index'

const mock = new MockAdapter(http)

function ok(data: unknown) {
  return [200, { code: 0, message: 'success', data }] as const
}

function fail(code: number, message: string) {
  return [200, { code, message, data: null }] as const
}

describe('tenant api', () => {
  it('listProperties GET /api/properties with filter params', async () => {
    mock.onGet('/api/properties', { params: { keyword: '两室', rentMin: 1000, rentMax: 3000 } }).reply(...ok([]))
    await listProperties({ keyword: '两室', rentMin: 1000, rentMax: 3000 })
    expect(mock.history.get.some((r) => r.url === '/api/properties')).toBe(true)
  })

  it('listProperties GET /api/properties with rentStatus param', async () => {
    mock.onGet('/api/properties', { params: { rentStatus: 'RENTED' } }).reply(...ok([]))
    await listProperties({ rentStatus: 'RENTED' })
    const request = mock.history.get.find(
      (r) => r.url === '/api/properties' && r.params && r.params.rentStatus === 'RENTED'
    )
    expect(request).toBeDefined()
  })

  it('listProperties defaults to no params', async () => {
    mock.onGet('/api/properties').reply(...ok([]))
    await listProperties()
    const request = mock.history.get.find(
      (r) => r.url === '/api/properties' && (!r.params || Object.keys(r.params).length === 0)
    )
    expect(request).toBeDefined()
  })

  it('listProperties parses PageResult and passes page param', async () => {
    mock.resetHandlers()
    mock
      .onGet('/api/properties', { params: { page: 2 } })
      .reply(...ok({ items: [{ id: 9, title: '阳光公寓' }], page: 2, size: 20, hasMore: false }))
    const result = await listProperties({}, 2)
    expect(result).toEqual({ items: [{ id: 9, title: '阳光公寓' }], page: 2, size: 20, hasMore: false })
    const request = mock.history.get.find(
      (r) => r.url === '/api/properties' && r.params && r.params.page === 2
    )
    expect(request).toBeDefined()
  })

  it('getProperty GET /api/properties/{id}', async () => {
    mock.onGet('/api/properties/5').reply(...ok({ id: 5 }))
    const property = await getProperty(5)
    expect(property).toEqual({ id: 5 })
  })

  it('getSlots GET /api/properties/{id}/slots with date param', async () => {
    mock
      .onGet('/api/properties/5/slots', { params: { date: '2026-11-15' } })
      .reply(...ok({ propertyId: 5, supported: true, slots: [] }))
    const result = await getSlots(5, '2026-11-15')
    expect(result).toEqual({ propertyId: 5, supported: true, slots: [] })
  })

  it('submitAppointment POST /api/properties/{id}/appointments with new slot body', async () => {
    mock.onPost('/api/properties/5/appointments').reply(...ok({ id: 9 }))
    const result = await submitAppointment(5, {
      name: '张三',
      phone: '13800138000',
      code: '123456',
      date: '2026-11-15',
      slotStart: '10:00',
      slotEnd: '12:00'
    })
    expect(result).toEqual({ id: 9 })
    const request = mock.history.post.find((r) => r.url === '/api/properties/5/appointments')
    expect(request).toBeDefined()
    expect(JSON.parse(request!.data)).toEqual({
      name: '张三',
      phone: '13800138000',
      code: '123456',
      date: '2026-11-15',
      slotStart: '10:00',
      slotEnd: '12:00'
    })
  })

  it('submitAppointment surfaces business error envelope as ApiError', async () => {
    mock.onPost('/api/properties/5/appointments').reply(...fail(409, '该时段已被预约'))
    await expect(
      submitAppointment(5, {
        name: '张三',
        phone: '13800138000',
        code: '123456',
        date: '2026-11-15',
        slotStart: '10:00',
        slotEnd: '12:00'
      })
    ).rejects.toMatchObject({ code: 409, message: '该时段已被预约' })
  })

  it('sendVerificationCode POST /api/sms/verification-codes with phone', async () => {
    mock.onPost('/api/sms/verification-codes').reply(...ok(null))
    await sendVerificationCode('13800138000')
    const request = mock.history.post.find((r) => r.url === '/api/sms/verification-codes')
    expect(request).toBeDefined()
    expect(JSON.parse(request!.data)).toEqual({ phone: '13800138000' })
  })

  it('sendVerificationCode surfaces rate limit error envelope as ApiError', async () => {
    mock.onPost('/api/sms/verification-codes').reply(...fail(400, '发送过于频繁，请稍后再试'))
    await expect(sendVerificationCode('13800138000')).rejects.toMatchObject({
      code: 400,
      message: '发送过于频繁，请稍后再试'
    })
  })

  it('exchangeWechatSession POST /api/wechat/session with code', async () => {
    mock.onPost('/api/wechat/session').reply(...ok({ openid: 'openid-9' }))
    const result = await exchangeWechatSession('wx-code')
    expect(result).toEqual({ openid: 'openid-9' })
    const request = mock.history.post.find((r) => r.url === '/api/wechat/session')
    expect(request).toBeDefined()
    expect(JSON.parse(request!.data)).toEqual({ code: 'wx-code' })
  })

  it('exchangeWechatSession surfaces invalid credential error', async () => {
    mock.onPost('/api/wechat/session').reply(...fail(400, '登录凭证无效'))
    await expect(exchangeWechatSession('bad')).rejects.toMatchObject({
      code: 400,
      message: '登录凭证无效'
    })
  })

  it('getMyAppointments GET /api/me/appointments parses PageResult with page param', async () => {
    mock
      .onGet('/api/me/appointments', { params: { page: 2 } })
      .reply(...ok({ items: [], page: 2, size: 20, hasMore: false }))
    mock.onGet('/api/me/appointments').reply(
      ...ok({
        items: [{ id: 1, propertyTitle: '阳光公寓', status: 'CONFIRMED', canOpenDoor: true }],
        page: 1,
        size: 20,
        hasMore: false
      })
    )

    const page2 = await getMyAppointments(2)
    expect(page2).toEqual({ items: [], page: 2, size: 20, hasMore: false })
    const paged = mock.history.get.find(
      (r) => r.url === '/api/me/appointments' && r.params && r.params.page === 2
    )
    expect(paged).toBeDefined()

    const result = await getMyAppointments()
    expect(result).toEqual({
      items: [{ id: 1, propertyTitle: '阳光公寓', status: 'CONFIRMED', canOpenDoor: true }],
      page: 1,
      size: 20,
      hasMore: false
    })
    const request = mock.history.get.find(
      (r) => r.url === '/api/me/appointments' && (!r.params || Object.keys(r.params).length === 0)
    )
    expect(request).toBeDefined()
  })

  it('openDoor POST /api/me/appointments/{id}/open-door', async () => {
    mock.onPost('/api/me/appointments/7/open-door').reply(...ok(null))
    await openDoor(7)
    expect(mock.history.post.some((r) => r.url === '/api/me/appointments/7/open-door')).toBe(true)
  })

  it('openDoor surfaces backend refusal message', async () => {
    mock.onPost('/api/me/appointments/7/open-door').reply(...fail(403, '预约未确认'))
    await expect(openDoor(7)).rejects.toMatchObject({ code: 403, message: '预约未确认' })
  })
})

describe('admin property api', () => {
  it('adminListProperties GET /admin/api/properties', async () => {
    mock.onGet('/admin/api/properties').reply(...ok([]))
    await adminListProperties()
    expect(mock.history.get.some((r) => r.url === '/admin/api/properties')).toBe(true)
  })

  it('adminListProperties GET /admin/api/properties with filter params', async () => {
    mock
      .onGet('/admin/api/properties', {
        params: { keyword: '阳光', status: 'OFF_SHELF', rentStatus: 'PENDING_RENT' }
      })
      .reply(...ok([]))
    await adminListProperties({ keyword: '阳光', status: 'OFF_SHELF', rentStatus: 'PENDING_RENT' })
    const request = mock.history.get.find(
      (r) => r.url === '/admin/api/properties' && r.params && r.params.keyword === '阳光'
    )
    expect(request).toBeDefined()
  })

  it('adminListProperties parses PageResult and passes page param', async () => {
    mock.resetHandlers()
    mock
      .onGet('/admin/api/properties', { params: { page: 3 } })
      .reply(...ok({ items: [{ id: 5, title: '阳光公寓' }], page: 3, size: 20, hasMore: true }))
    const result = await adminListProperties({}, 3)
    expect(result).toEqual({ items: [{ id: 5, title: '阳光公寓' }], page: 3, size: 20, hasMore: true })
    const request = mock.history.get.find(
      (r) => r.url === '/admin/api/properties' && r.params && r.params.page === 3
    )
    expect(request).toBeDefined()
  })

  it('adminGetProperty GET /admin/api/properties/{id}', async () => {
    mock.onGet('/admin/api/properties/5').reply(...ok({ id: 5, status: 'OFF_SHELF' }))
    const property = await adminGetProperty(5)
    expect(property).toEqual({ id: 5, status: 'OFF_SHELF' })
  })

  it('createProperty POST /admin/api/properties with buildingId and media inputs', async () => {
    mock.onPost('/admin/api/properties').reply(...ok({ id: 1 }))
    await createProperty({
      title: '阳光公寓',
      location: '幸福路 1 号',
      layout: '两室一厅',
      area: 60,
      rent: 3000,
      contact: '13800138000',
      buildingId: 3,
      media: [{ type: 'SURROUNDING', key: '20261111/a.jpg', sortOrder: 0 }]
    })
    const request = mock.history.post.find((r) => r.url === '/admin/api/properties')
    expect(request).toBeDefined()
    expect(JSON.parse(request!.data)).toEqual({
      title: '阳光公寓',
      location: '幸福路 1 号',
      layout: '两室一厅',
      area: 60,
      rent: 3000,
      contact: '13800138000',
      buildingId: 3,
      media: [{ type: 'SURROUNDING', key: '20261111/a.jpg', sortOrder: 0 }]
    })
  })

  it('updateProperty PUT /admin/api/properties/{id}', async () => {
    mock.onPut('/admin/api/properties/5').reply(...ok({ id: 5 }))
    await updateProperty(5, {
      title: 't',
      location: 'l',
      layout: '一室一厅',
      area: 40,
      rent: 2000,
      contact: '13800138000',
      buildingId: 3,
      media: []
    })
    expect(mock.history.put.some((r) => r.url === '/admin/api/properties/5')).toBe(true)
  })

  it('updatePropertyStatus PUT /admin/api/properties/{id}/status', async () => {
    mock.onPut('/admin/api/properties/5/status').reply(...ok(null))
    await updatePropertyStatus(5, 'OFF_SHELF')
    const request = mock.history.put.find((r) => r.url === '/admin/api/properties/5/status')
    expect(JSON.parse(request!.data)).toEqual({ status: 'OFF_SHELF' })
  })

  it('batchUpdatePropertyStatus POST /admin/api/properties/batch-status', async () => {
    mock.onPost('/admin/api/properties/batch-status').reply(...ok(null))
    await batchUpdatePropertyStatus([1, 2, 3], 'AVAILABLE')
    const request = mock.history.post.find((r) => r.url === '/admin/api/properties/batch-status')
    expect(JSON.parse(request!.data)).toEqual({ ids: [1, 2, 3], status: 'AVAILABLE' })
  })

  it('updatePropertyRentStatus PUT /admin/api/properties/{id}/rent-status', async () => {
    mock.onPut('/admin/api/properties/5/rent-status').reply(...ok(null))
    await updatePropertyRentStatus(5, 'RENTED')
    const request = mock.history.put.find((r) => r.url === '/admin/api/properties/5/rent-status')
    expect(JSON.parse(request!.data)).toEqual({ rentStatus: 'RENTED' })
  })

  it('getDailyPassword GET /admin/api/properties/{id}/daily-passwords with date', async () => {
    mock
      .onGet('/admin/api/properties/5/daily-passwords', { params: { date: '2026-11-15' } })
      .reply(...ok({ propertyId: 5, date: '2026-11-15', passwordSet: true }))
    const result = await getDailyPassword(5, '2026-11-15')
    expect(result).toEqual({ propertyId: 5, date: '2026-11-15', passwordSet: true })
  })

  it('upsertDailyPassword POST /admin/api/properties/{id}/daily-passwords', async () => {
    mock
      .onPost('/admin/api/properties/5/daily-passwords')
      .reply(...ok({ propertyId: 5, date: '2026-11-15', passwordSet: true }))
    const result = await upsertDailyPassword(5, { date: '2026-11-15', password: '1234' })
    expect(result.passwordSet).toBe(true)
    const request = mock.history.post.find(
      (r) => r.url === '/admin/api/properties/5/daily-passwords'
    )
    expect(JSON.parse(request!.data)).toEqual({ date: '2026-11-15', password: '1234' })
  })

  it('uploadFile POST /admin/api/files with multipart field "file"', async () => {
    mock.onPost('/admin/api/files').reply(...ok({ key: '20261111/b.jpg', url: 'https://signed' }))
    const file = new File(['x'], 'b.jpg', { type: 'image/jpeg' })
    const result = await uploadFile(file)
    expect(result).toEqual({ key: '20261111/b.jpg', url: 'https://signed' })
    const request = mock.history.post.find((r) => r.url === '/admin/api/files')
    const formData = request!.data as FormData
    expect(formData.get('file')).toBe(file)
  })
})

describe('admin building api', () => {
  it('adminListBuildings GET /admin/api/buildings', async () => {
    mock.onGet('/admin/api/buildings').reply(...ok([]))
    await adminListBuildings()
    expect(mock.history.get.some((r) => r.url === '/admin/api/buildings')).toBe(true)
  })

  it('adminListBuildings parses PageResult and passes page param', async () => {
    mock.resetHandlers()
    mock
      .onGet('/admin/api/buildings', { params: { page: 2 } })
      .reply(...ok({ items: [{ id: 3, name: 'A栋' }], page: 2, size: 20, hasMore: false }))
    const result = await adminListBuildings(2)
    expect(result).toEqual({ items: [{ id: 3, name: 'A栋' }], page: 2, size: 20, hasMore: false })
    const request = mock.history.get.find(
      (r) => r.url === '/admin/api/buildings' && r.params && r.params.page === 2
    )
    expect(request).toBeDefined()
  })

  it('adminCreateBuilding POST /admin/api/buildings with slot config and media', async () => {
    mock.onPost('/admin/api/buildings').reply(...ok({ id: 3 }))
    await adminCreateBuilding({
      name: 'A 栋',
      address: '幸福路 1 号',
      slotStartTime: '06:00',
      slotEndTime: '14:00',
      slotDurationMinutes: 120,
      media: [{ key: '20261111/map.jpg', sortOrder: 0 }]
    })
    const request = mock.history.post.find((r) => r.url === '/admin/api/buildings')
    expect(JSON.parse(request!.data)).toEqual({
      name: 'A 栋',
      address: '幸福路 1 号',
      slotStartTime: '06:00',
      slotEndTime: '14:00',
      slotDurationMinutes: 120,
      media: [{ key: '20261111/map.jpg', sortOrder: 0 }]
    })
  })

  it('adminUpdateBuilding PUT /admin/api/buildings/{id}', async () => {
    mock.onPut('/admin/api/buildings/3').reply(...ok({ id: 3 }))
    await adminUpdateBuilding(3, {
      name: 'A 栋',
      address: '幸福路 1 号',
      slotStartTime: '06:00',
      slotEndTime: '14:00',
      slotDurationMinutes: 120,
      media: []
    })
    expect(mock.history.put.some((r) => r.url === '/admin/api/buildings/3')).toBe(true)
  })

  it('adminDeleteBuilding DELETE /admin/api/buildings/{id}', async () => {
    mock.onDelete('/admin/api/buildings/3').reply(...ok(null))
    await adminDeleteBuilding(3)
    expect(mock.history.delete.some((r) => r.url === '/admin/api/buildings/3')).toBe(true)
  })

  it('adminDeleteBuilding surfaces conflict error', async () => {
    mock.onDelete('/admin/api/buildings/3').reply(...fail(409, '该楼栋下存在房源'))
    await expect(adminDeleteBuilding(3)).rejects.toMatchObject({
      code: 409,
      message: '该楼栋下存在房源'
    })
  })
})

describe('admin appointment api', () => {
  it('adminListAppointments GET /admin/api/appointments parses PageResult with page param', async () => {
    mock.onGet('/admin/api/appointments').reply(...ok({ items: [], page: 1, size: 20, hasMore: false }))
    const result = await adminListAppointments()
    expect(result).toEqual({ items: [], page: 1, size: 20, hasMore: false })

    mock
      .onGet('/admin/api/appointments', { params: { page: 3 } })
      .reply(...ok({ items: [], page: 3, size: 20, hasMore: false }))
    await adminListAppointments(3)
    const paged = mock.history.get.find(
      (r) => r.url === '/admin/api/appointments' && r.params && r.params.page === 3
    )
    expect(paged).toBeDefined()
  })

  it('confirmAppointment PUT /admin/api/appointments/{id}/confirm', async () => {
    mock.onPut('/admin/api/appointments/3/confirm').reply(...ok(null))
    await confirmAppointment(3)
    expect(mock.history.put.some((r) => r.url === '/admin/api/appointments/3/confirm')).toBe(true)
  })

  it('rejectAppointment PUT /admin/api/appointments/{id}/reject with reason', async () => {
    mock.onPut('/admin/api/appointments/3/reject').reply(...ok(null))
    await rejectAppointment(3, '房源已租出')
    const request = mock.history.put.find((r) => r.url === '/admin/api/appointments/3/reject')
    expect(JSON.parse(request!.data)).toEqual({ reason: '房源已租出' })
  })

  it('resendAppointmentSms POST /admin/api/appointments/{id}/resend-sms', async () => {
    mock.onPost('/admin/api/appointments/3/resend-sms').reply(...ok({ id: 3, passwordSmsStatus: 'SENT' }))
    const result = await resendAppointmentSms(3)
    expect(result).toEqual({ id: 3, passwordSmsStatus: 'SENT' })
  })
})

describe('admin housekeeper api', () => {
  it('listHousekeepers GET /admin/api/housekeepers', async () => {
    mock
      .onGet('/admin/api/housekeepers')
      .reply(...ok([{ id: 1, name: '王管家', contact: 'wx_wang' }]))
    const list = await listHousekeepers()
    expect(list).toEqual([{ id: 1, name: '王管家', contact: 'wx_wang' }])
    expect(mock.history.get.some((r) => r.url === '/admin/api/housekeepers')).toBe(true)
  })

  it('createHousekeeper POST /admin/api/housekeepers', async () => {
    mock.onPost('/admin/api/housekeepers').reply(...ok({ id: 7, name: '王管家', contact: 'wx_wang' }))
    const created = await createHousekeeper({ name: '王管家', contact: 'wx_wang' })
    expect(created).toEqual({ id: 7, name: '王管家', contact: 'wx_wang' })
    const request = mock.history.post.find((r) => r.url === '/admin/api/housekeepers')
    expect(JSON.parse(request!.data)).toEqual({ name: '王管家', contact: 'wx_wang' })
  })

  it('updateHousekeeper PUT /admin/api/housekeepers/{id}', async () => {
    mock.onPut('/admin/api/housekeepers/7').reply(...ok({ id: 7, name: '王管家2', contact: 'wx_wang2' }))
    const updated = await updateHousekeeper(7, { name: '王管家2', contact: 'wx_wang2' })
    expect(updated.name).toBe('王管家2')
    const request = mock.history.put.find((r) => r.url === '/admin/api/housekeepers/7')
    expect(JSON.parse(request!.data)).toEqual({ name: '王管家2', contact: 'wx_wang2' })
  })

  it('deleteHousekeeper DELETE /admin/api/housekeepers/{id}', async () => {
    mock.onDelete('/admin/api/housekeepers/7').reply(...ok(null))
    await deleteHousekeeper(7)
    expect(mock.history.delete.some((r) => r.url === '/admin/api/housekeepers/7')).toBe(true)
  })

  it('deleteHousekeeper surfaces building-linked refusal', async () => {
    mock.onDelete('/admin/api/housekeepers/7').reply(...fail(400, '该管家已关联楼栋，需先解除楼栋关联'))
    await expect(deleteHousekeeper(7)).rejects.toMatchObject({
      code: 400,
      message: '该管家已关联楼栋，需先解除楼栋关联'
    })
  })
})

describe('ai chat api', () => {
  it('getAiChatSwitch GET /api/config/ai-chat', async () => {
    mock.onGet('/api/config/ai-chat').reply(...ok({ enabled: true }))
    const result = await getAiChatSwitch()
    expect(result).toEqual({ enabled: true })
    expect(mock.history.get.some((r) => r.url === '/api/config/ai-chat')).toBe(true)
  })

  it('getChatHistory GET /api/ai/chat/{id}/history maps snake_case fields', async () => {
    mock.onGet('/api/ai/chat/session-1/history').reply(200, {
      session_id: 'session-1',
      rounds: 2,
      updated_at: '2026-12-01T10:00:00',
      messages: [
        { role: 'user', content: '两室一厅多少钱' },
        { role: 'assistant', content: '当前有两套两室一厅在租' }
      ]
    })
    const history = await getChatHistory('session-1')
    expect(history).toEqual({
      sessionId: 'session-1',
      rounds: 2,
      updatedAt: '2026-12-01T10:00:00',
      messages: [
        { role: 'user', content: '两室一厅多少钱' },
        { role: 'assistant', content: '当前有两套两室一厅在租' }
      ]
    })
  })

  it('getChatHistory rejects with ApiError code 404 on missing session', async () => {
    mock.onGet('/api/ai/chat/ghost/history').reply(404, { detail: '会话不存在' })
    await expect(getChatHistory('ghost')).rejects.toMatchObject({ code: 404 })
  })

  it('clearChatSession DELETE /api/ai/chat/{id}', async () => {
    mock.onDelete('/api/ai/chat/session-1').reply(204)
    await clearChatSession('session-1')
    expect(mock.history.delete.some((r) => r.url === '/api/ai/chat/session-1')).toBe(true)
  })

  it('adminGetKbDocs GET /admin/api/kb/docs', async () => {
    mock.onGet('/admin/api/kb/docs').reply(...ok([{ docId: 'd1', title: '租房指南', content: '内容', updatedAt: '2026-12-01T10:00:00' }]))
    const docs = await adminGetKbDocs()
    expect(docs).toEqual([{ docId: 'd1', title: '租房指南', content: '内容', updatedAt: '2026-12-01T10:00:00' }])
  })

  it('adminSaveKbDoc PUT /admin/api/kb/docs/{docId}', async () => {
    mock.onPut('/admin/api/kb/docs/d1').reply(...ok({ docId: 'd1', title: '租房指南', content: '内容', updatedAt: '2026-12-01T10:00:00' }))
    const doc = await adminSaveKbDoc('d1', { title: '租房指南', content: '内容' })
    expect(doc.docId).toBe('d1')
    const request = mock.history.put.find((r) => r.url === '/admin/api/kb/docs/d1')
    expect(JSON.parse(request!.data)).toEqual({ title: '租房指南', content: '内容' })
  })

  it('adminDeleteKbDoc DELETE /admin/api/kb/docs/{docId}', async () => {
    mock.onDelete('/admin/api/kb/docs/d1').reply(...ok(null))
    await adminDeleteKbDoc('d1')
    expect(mock.history.delete.some((r) => r.url === '/admin/api/kb/docs/d1')).toBe(true)
  })
})
