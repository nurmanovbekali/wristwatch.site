// Telegram webhook: maxfiy kalit + chat ID + yuboruvchi USER ID + callback formati + buyurtma mavjudligi.
import test from 'node:test'
import assert from 'node:assert/strict'
import handler from '../../netlify/functions/telegram-webhook.mjs'
import { authorizeUpdate } from '../../netlify/lib/telegram-auth.mjs'
import { ENV, mockFetch, withEnv } from './helpers.mjs'

const OID = '11111111-2222-4333-8444-555555555555'
const CHAT = -1001234567890

function update({ user = 111, chat = CHAT, data = `st:${OID}:d`, isBot = false } = {}) {
  return { callback_query: { id: 'cb1', data, from: { id: user, first_name: 'Ali', is_bot: isBot }, message: { message_id: 7, text: 'Yangi buyurtma', chat: { id: chat } } } }
}
const req = (body, secret = ENV.TELEGRAM_WEBHOOK_SECRET) =>
  new Request('https://site.test/.netlify/functions/telegram-webhook', {
    method: 'POST', headers: { 'content-type': 'application/json', ...(secret ? { 'x-telegram-bot-api-secret-token': secret } : {}) }, body: JSON.stringify(body),
  })

function mock(patchRows = [{ id: OID }]) {
  return mockFetch((c) => {
    if (c.url.includes('/rest/v1/orders') && c.method === 'PATCH') return patchRows
    return { ok: true }
  })
}
const patches = (m) => m.calls.filter((c) => c.method === 'PATCH')
const answers = (m) => m.calls.filter((c) => c.url.endsWith('/answerCallbackQuery')).map((c) => JSON.parse(c.body))

test('ruxsat etilgan user + chat + secret: holat service_role bilan yangilanadi', () =>
  withEnv(ENV, async () => {
    const m = mock()
    try {
      const res = await handler(req(update()))
      assert.equal(res.status, 200)
      assert.equal(patches(m).length, 1)
      const p = patches(m)[0]
      assert.ok(p.url.includes(`id=eq.${OID}`))
      assert.deepEqual(JSON.parse(p.body), { status: 'done' })
      assert.equal(p.headers.apikey, ENV.SUPABASE_SERVICE_ROLE_KEY)
      assert.notEqual(p.headers.apikey, ENV.VITE_SUPABASE_ANON_KEY)
    } finally { m.restore() }
  }))

test('MUHIM: ruxsat etilgan guruhdagi, lekin ro\'yxatda YO\'Q foydalanuvchi holatni o\'zgartira olmaydi', () =>
  withEnv(ENV, async () => {
    const m = mock()
    try {
      const res = await handler(req(update({ user: 999 })))
      assert.equal(res.status, 200)
      assert.equal(patches(m).length, 0)
      assert.equal(answers(m)[0].text, "Ruxsat yo'q")
    } finally { m.restore() }
  }))

test('ro\'yxatdagi (111, 222) har ikkala foydalanuvchi ruxsat oladi (bo\'shliqli ro\'yxat ham)', () =>
  withEnv(ENV, async () => {
    for (const user of [111, 222]) {
      const m = mock()
      try {
        await handler(req(update({ user })))
        assert.equal(patches(m).length, 1, `user ${user}`)
      } finally { m.restore() }
    }
  }))

test('begona chat -> rad etiladi (user ro\'yxatda bo\'lsa ham)', () =>
  withEnv(ENV, async () => {
    const m = mock()
    try {
      await handler(req(update({ chat: -100999 })))
      assert.equal(patches(m).length, 0)
    } finally { m.restore() }
  }))

test('noto\'g\'ri/yo\'q maxfiy sarlavha -> 403, hech qanday so\'rov yo\'q', () =>
  withEnv(ENV, async () => {
    const m = mock()
    try {
      assert.equal((await handler(req(update(), 'wrong'))).status, 403)
      assert.equal((await handler(req(update(), ''))).status, 403)
      assert.equal(m.calls.length, 0)
    } finally { m.restore() }
  }))

test('fail closed: TELEGRAM_ALLOWED_USER_IDS bo\'sh/yo\'q bo\'lsa hech kimga ruxsat yo\'q', () =>
  withEnv({ ...ENV, TELEGRAM_ALLOWED_USER_IDS: '' }, async () => {
    const m = mock()
    try {
      assert.equal((await handler(req(update()))).status, 403)
      assert.equal(patches(m).length, 0)
    } finally { m.restore() }
  }))

test('bot (is_bot) tugma bosa olmaydi', () =>
  withEnv(ENV, async () => {
    const m = mock()
    try {
      await handler(req(update({ isBot: true })))
      assert.equal(patches(m).length, 0)
    } finally { m.restore() }
  }))

test('noto\'g\'ri callback formati rad etiladi', () =>
  withEnv(ENV, async () => {
    for (const data of ['st:abc:d', `st:${OID}:x`, `xx:${OID}:d`, `st:${OID}:d; drop table orders`, `${'a'.repeat(80)}`]) {
      const m = mock()
      try {
        await handler(req(update({ data })))
        assert.equal(patches(m).length, 0, data)
      } finally { m.restore() }
    }
  }))

test('buyurtma mavjud bo\'lmasa: "topilmadi" javobi, xabar o\'zgartirilmaydi', () =>
  withEnv(ENV, async () => {
    const m = mock([])
    try {
      await handler(req(update()))
      assert.equal(patches(m).length, 1)
      assert.equal(answers(m)[0].text, 'Buyurtma topilmadi')
      assert.equal(m.calls.filter((c) => c.url.endsWith('/editMessageText')).length, 0)
    } finally { m.restore() }
  }))

test('service_role kaliti sozlanmagan bo\'lsa webhook ishlamaydi (anon kalitga tushmaydi)', () =>
  withEnv({ ...ENV, SUPABASE_SERVICE_ROLE_KEY: undefined }, async () => {
    const m = mock()
    try {
      assert.equal((await handler(req(update()))).status, 404)
      assert.equal(m.calls.length, 0)
    } finally { m.restore() }
  }))

test('authorizeUpdate (toza funksiya): sabablar', () => {
  const h = new Headers({ 'x-telegram-bot-api-secret-token': ENV.TELEGRAM_WEBHOOK_SECRET })
  const ok = authorizeUpdate({ headers: h, update: update(), env: ENV })
  assert.equal(ok.ok, true)
  assert.equal(ok.status, 'done')
  assert.equal(ok.orderId, OID)
  assert.equal(authorizeUpdate({ headers: h, update: update({ user: 5 }), env: ENV }).reason, 'user_not_allowed')
  assert.equal(authorizeUpdate({ headers: h, update: update({ chat: -1 }), env: ENV }).reason, 'chat_not_allowed')
  assert.equal(authorizeUpdate({ headers: h, update: update({ data: 'zzz' }), env: ENV }).reason, 'bad_callback')
  assert.equal(authorizeUpdate({ headers: new Headers(), update: update(), env: ENV }).reason, 'bad_secret')
  assert.equal(authorizeUpdate({ headers: h, update: {}, env: ENV }).reason, 'ignore')
})
