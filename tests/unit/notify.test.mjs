// notify-order.mjs: claim/release FAQAT service_role kaliti bilan; diagnostika himoyalangan; PII/ichki xatolar ommaga chiqmaydi.
import test from 'node:test'
import assert from 'node:assert/strict'
import handler from '../../netlify/functions/notify-order.mjs'
import { ENV, mockFetch, withEnv } from './helpers.mjs'

const OID = '11111111-2222-4333-8444-555555555555'
const ORDER = {
  id: OID, product_id: null, product_name: 'Soat A ×2', product_price: 2000000,
  customer_name: 'Aziz <b>', customer_phone: '+998901112233', customer_region: 'Toshkent', customer_address: 'Chilonzor', comment: null,
  items: [{ name: 'Soat A', qty: 2, price: 1000000 }],
}
let n = 0
const ctx = () => ({ ip: `10.0.0.${++n}` })
const post = (body, headers = {}) =>
  new Request('https://site.test/.netlify/functions/notify-order', {
    method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://site.test', ...headers }, body: JSON.stringify(body),
  })
const get = (qs = '', headers = {}) => new Request(`https://site.test/.netlify/functions/notify-order${qs}`, { headers })

function stdMock({ telegramOk = true, claim = [ORDER], isAdmin = true } = {}) {
  return mockFetch((c) => {
    if (c.url.includes('/rpc/claim_order_notification')) return claim
    if (c.url.includes('/rpc/release_order_notification')) return null
    if (c.url.includes('/rpc/is_admin')) return isAdmin
    if (c.url.includes('api.telegram.org')) {
      if (c.url.endsWith('/sendMessage')) return telegramOk ? { ok: true } : { ok: false, description: 'SECRET internal: chat not found' }
      if (c.url.endsWith('/getMe')) return { ok: true, result: { username: 'ww_bot' } }
      if (c.url.endsWith('/getChat')) return { ok: true }
    }
    return {}
  })
}

test('claim RPC service_role kaliti bilan chaqiriladi (anon kalit bilan EMAS)', () =>
  withEnv(ENV, async () => {
    const m = stdMock()
    try {
      const res = await handler(post({ orderId: OID }), ctx())
      assert.equal(res.status, 200)
      const claim = m.calls.find((c) => c.url.includes('/rpc/claim_order_notification'))
      assert.ok(claim)
      assert.equal(claim.headers.apikey, ENV.SUPABASE_SERVICE_ROLE_KEY)
      assert.equal(claim.headers.authorization, `Bearer ${ENV.SUPABASE_SERVICE_ROLE_KEY}`)
      for (const c of m.calls.filter((x) => x.url.includes('supabase.co'))) {
        assert.notEqual(c.headers.apikey, ENV.VITE_SUPABASE_ANON_KEY, 'claim/release uchun anon kalit ishlatilmasligi kerak')
      }
    } finally { m.restore() }
  }))

test('service_role kaliti yo\'q bo\'lsa claim chaqirilmaydi va anon kalitga o\'tilmaydi (database_error)', () =>
  withEnv({ ...ENV, SUPABASE_SERVICE_ROLE_KEY: undefined }, async () => {
    const m = stdMock()
    try {
      const res = await handler(post({ orderId: OID }), ctx())
      assert.equal(res.status, 502)
      assert.equal(m.calls.filter((c) => c.url.includes('supabase.co')).length, 0)
      assert.equal(m.calls.filter((c) => c.url.includes('/sendMessage')).length, 0)
    } finally { m.restore() }
  }))

test('Telegram xatosida release service_role bilan chaqiriladi; ichki xato matni mijozga qaytmaydi', () =>
  withEnv(ENV, async () => {
    const m = stdMock({ telegramOk: false })
    try {
      const res = await handler(post({ orderId: OID }), ctx())
      assert.equal(res.status, 502)
      const text = await res.text()
      assert.ok(!text.includes('SECRET') && !text.includes('chat not found'), text)
      const rel = m.calls.find((c) => c.url.includes('/rpc/release_order_notification'))
      assert.ok(rel)
      assert.equal(rel.headers.apikey, ENV.SUPABASE_SERVICE_ROLE_KEY)
    } finally { m.restore() }
  }))

test('xabar: HTML escape qilinadi, tugmalar faqat to\'liq sozlanganda (webhook secret + user ID lar)', () =>
  withEnv(ENV, async () => {
    const m = stdMock()
    try {
      await handler(post({ orderId: OID }), ctx())
      const send = JSON.parse(m.calls.find((c) => c.url.endsWith('/sendMessage')).body)
      assert.ok(send.text.includes('Aziz &lt;b&gt;'))
      assert.ok(send.reply_markup)
    } finally { m.restore() }
  }))

test('ruxsat etilgan foydalanuvchilar ro\'yxati bo\'sh bo\'lsa Telegram tugmalari qo\'yilmaydi', () =>
  withEnv({ ...ENV, TELEGRAM_ALLOWED_USER_IDS: '' }, async () => {
    const m = stdMock()
    try {
      await handler(post({ orderId: OID }), ctx())
      const send = JSON.parse(m.calls.find((c) => c.url.endsWith('/sendMessage')).body)
      assert.equal(send.reply_markup, undefined)
    } finally { m.restore() }
  }))

test('POST himoyasi: noto\'g\'ri UUID, begona origin, honeypot, noto\'g\'ri content-type', () =>
  withEnv(ENV, async () => {
    const m = stdMock()
    try {
      assert.equal((await handler(post({ orderId: 'abc' }), ctx())).status, 400)
      assert.equal((await handler(post({ orderId: OID }, { origin: 'https://evil.test' }), ctx())).status, 403)
      assert.equal((await handler(post({ orderId: OID }, { 'content-type': 'text/plain' }), ctx())).status, 415)
      const bot = await handler(post({ orderId: OID, website: 'spam' }), ctx())
      assert.equal(bot.status, 200)
      assert.equal(m.calls.length, 0, 'bu holatlarda hech qanday tashqi so\'rov bo\'lmasligi kerak')
    } finally { m.restore() }
  }))

test('takroriy/mavjud bo\'lmagan buyurtma: claim bo\'sh -> 404, Telegramga xabar ketmaydi', () =>
  withEnv(ENV, async () => {
    const m = stdMock({ claim: [] })
    try {
      const res = await handler(post({ orderId: OID }), ctx())
      assert.equal(res.status, 404)
      assert.equal(m.calls.filter((c) => c.url.endsWith('/sendMessage')).length, 0)
    } finally { m.restore() }
  }))

// ------------------------------------------------------------ diagnostika
test('GET: ommaga faqat {ok:true} — hech qanday sozlama/chat/bot ma\'lumoti yo\'q', () =>
  withEnv(ENV, async () => {
    const m = stdMock()
    try {
      for (const qs of ['', '?check=0']) {
        const res = await handler(get(qs), ctx())
        assert.deepEqual(await res.json(), { ok: true })
      }
      assert.equal(m.calls.length, 0)
    } finally { m.restore() }
  }))

test('GET ?check=1 avtorizatsiyasiz -> 401 (hech narsa oshkor bo\'lmaydi, tashqi so\'rov yo\'q)', () =>
  withEnv(ENV, async () => {
    const m = stdMock()
    try {
      const res = await handler(get('?check=1'), ctx())
      assert.equal(res.status, 401)
      const text = await res.text()
      assert.ok(!/chat|bot|telegram|1001234567890/i.test(text), text)
      const wrong = await handler(get('?check=1', { 'x-diagnostics-secret': 'wrong-secret-value-xx' }), ctx())
      assert.equal(wrong.status, 401)
      assert.equal(m.calls.length, 0)
    } finally { m.restore() }
  }))

test('GET ?check=1: sir URL (query) orqali QABUL QILINMAYDI', () =>
  withEnv(ENV, async () => {
    const m = stdMock()
    try {
      const res = await handler(get(`?check=1&secret=${ENV.DIAGNOSTICS_SECRET}&diagnostics_secret=${ENV.DIAGNOSTICS_SECRET}`), ctx())
      assert.equal(res.status, 401)
    } finally { m.restore() }
  }))

test('GET ?check=1 server sirri bilan: to\'liq diagnostika, chat ID maskalangan, token/kalitlar yo\'q', () =>
  withEnv(ENV, async () => {
    const m = stdMock()
    try {
      const res = await handler(get('?check=1', { 'x-diagnostics-secret': ENV.DIAGNOSTICS_SECRET }), ctx())
      assert.equal(res.status, 200)
      const text = await res.text()
      const body = JSON.parse(text)
      assert.equal(body.database_ready, true)
      assert.equal(body.service_role_key_set, true)
      assert.ok(!text.includes('-1001234567890'), 'chat ID maskalanishi kerak')
      assert.ok(!text.includes(ENV.SUPABASE_SERVICE_ROLE_KEY) && !text.includes(ENV.TELEGRAM_BOT_TOKEN) && !text.includes(ENV.TELEGRAM_WEBHOOK_SECRET))
      assert.ok(!text.includes('ww_bot'), 'bot nomi ham oshkor qilinmaydi')
    } finally { m.restore() }
  }))

const JWT = 'aaa.bbb.ccc'
test('GET ?check=1 admin sessiyasi (Bearer JWT): is_admin() foydalanuvchi tokeni + ANON kalit bilan tekshiriladi', () =>
  withEnv({ ...ENV, DIAGNOSTICS_SECRET: undefined }, async () => {
    const m = stdMock({ isAdmin: true })
    try {
      const res = await handler(get('?check=1', { authorization: `Bearer ${JWT}` }), ctx())
      assert.equal(res.status, 200)
      const adm = m.calls.find((c) => c.url.includes('/rpc/is_admin'))
      assert.equal(adm.headers.authorization, `Bearer ${JWT}`)
      assert.equal(adm.headers.apikey, ENV.VITE_SUPABASE_ANON_KEY)
    } finally { m.restore() }
  }))

test('GET ?check=1: oddiy (admin bo\'lmagan) foydalanuvchi JWT -> 401', () =>
  withEnv({ ...ENV, DIAGNOSTICS_SECRET: undefined }, async () => {
    const m = stdMock({ isAdmin: false })
    try {
      const res = await handler(get('?check=1', { authorization: `Bearer ${JWT}` }), ctx())
      assert.equal(res.status, 401)
    } finally { m.restore() }
  }))

test('DIAGNOSTICS_SECRET 16 belgidan qisqa bo\'lsa sir sifatida qabul qilinmaydi', () =>
  withEnv({ ...ENV, DIAGNOSTICS_SECRET: 'short' }, async () => {
    const m = stdMock()
    try {
      const res = await handler(get('?check=1', { 'x-diagnostics-secret': 'short' }), ctx())
      assert.equal(res.status, 401)
    } finally { m.restore() }
  }))
