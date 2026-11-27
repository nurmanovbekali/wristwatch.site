// notify-pending: yuborilmay qolgan buyurtmalar uchun rejali qayta urinish.
import test from 'node:test'
import assert from 'node:assert/strict'
import handler, { config } from '../../netlify/functions/notify-pending.mjs'
import { ENV, mockFetch, withEnv } from './helpers.mjs'

const OID = '11111111-2222-4333-8444-555555555555'
const ORDER = { id: OID, product_id: null, product_name: 'Soat', product_price: 1000000, customer_name: 'Aziz', customer_phone: '+998901112233', customer_region: null, customer_address: null, comment: null, items: [{ name: 'Soat', qty: 1, price: 1000000 }] }

function mock({ pending = [{ id: OID }], tgOk = true } = {}) {
  return mockFetch((c) => {
    if (c.url.includes('/rest/v1/orders')) return pending
    if (c.url.includes('/rpc/claim_order_notification')) return [ORDER]
    if (c.url.includes('/rpc/release_order_notification')) return null
    if (c.url.endsWith('/sendMessage')) return tgOk ? { ok: true } : { ok: false, description: 'x' }
    return {}
  })
}

test('jadval: har 5 daqiqada', () => assert.equal(config.schedule, '*/5 * * * *'))

test('yuborilmagan buyurtma uchun xabar yuboriladi; so\'rov service kalit bilan, notified_at bo\'sh buyurtmalarga', () =>
  withEnv(ENV, async () => {
    const m = mock()
    try {
      const res = await handler()
      const body = await res.json()
      assert.deepEqual([body.ok, body.pending, body.sent], [true, 1, 1])
      const q = m.calls.find((c) => c.url.includes('/rest/v1/orders'))
      assert.ok(q.url.includes('notified_at=is.null'))
      assert.equal(q.headers.apikey, ENV.SUPABASE_SERVICE_ROLE_KEY)
      assert.equal(m.calls.filter((c) => c.url.endsWith('/sendMessage')).length, 1)
    } finally { m.restore() }
  }))

test('kutilayotgan buyurtma yo\'q bo\'lsa Telegramga hech narsa ketmaydi', () =>
  withEnv(ENV, async () => {
    const m = mock({ pending: [] })
    try {
      const body = await (await handler()).json()
      assert.deepEqual([body.pending, body.sent], [0, 0])
      assert.equal(m.calls.filter((c) => c.url.includes('telegram')).length, 0)
    } finally { m.restore() }
  }))

test('Telegram xato bersa buyurtma qayta urinish uchun bo\'shatiladi (sent=0)', () =>
  withEnv(ENV, async () => {
    const m = mock({ tgOk: false })
    try {
      const body = await (await handler()).json()
      assert.equal(body.sent, 0)
      assert.ok(m.calls.some((c) => c.url.includes('/rpc/release_order_notification')))
    } finally { m.restore() }
  }))

test('sozlanmagan bo\'lsa hech narsa qilmaydi', () =>
  withEnv({ ...ENV, SUPABASE_SERVICE_ROLE_KEY: undefined }, async () => {
    const m = mock()
    try {
      const body = await (await handler()).json()
      assert.equal(body.skipped, 'not_configured')
      assert.equal(m.calls.length, 0)
    } finally { m.restore() }
  }))
