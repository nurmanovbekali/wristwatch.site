// Qayta urinish (har 5 daqiqada): mijoz brauzeri buyurtmadan keyin yopilib qolgan yoki tarmoq uzilgan bo'lsa,
// bazada turib qolgan (notified_at bo'sh) buyurtmalar uchun Telegram xabari shu yerdan yuboriladi.
// Xabar yuborish mantig'i notify-order bilan BIR XIL (claim RPC bir marta beradi — takroriy xabar bo'lmaydi).
// Claim oynasi bazada 15 daqiqa: shuning uchun faqat 2–14 daqiqa oldingi buyurtmalar tekshiriladi.
import notifyOrder from './notify-order.mjs'
import { json, serviceRpcRest } from '../lib/common.mjs'

export const config = { schedule: '*/5 * * * *' }

export default async () => {
  if (!process.env.TELEGRAM_BOT_TOKEN || !process.env.TELEGRAM_CHAT_ID || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return json({ ok: true, skipped: 'not_configured' })
  }
  const now = Date.now()
  const from = encodeURIComponent(new Date(now - 14 * 60 * 1000).toISOString())
  const to = encodeURIComponent(new Date(now - 2 * 60 * 1000).toISOString())
  let rows
  try {
    rows = await serviceRpcRest(`orders?select=id&notified_at=is.null&created_at=gte.${from}&created_at=lte.${to}&order=created_at.asc&limit=20`, 'GET')
  } catch (e) {
    console.error('notify-pending: buyurtmalar ro\'yxati olinmadi:', e?.message)
    return json({ ok: false, error: 'database_error' }, 502)
  }
  let sent = 0
  for (const [i, row] of rows.entries()) {
    const req = new Request('https://internal.invalid/.netlify/functions/notify-order', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ orderId: row.id }),
    })
    const res = await notifyOrder(req, { ip: `scheduler-${i}` })
    if (res.status === 200) sent++
  }
  return json({ ok: true, pending: rows.length, sent })
}
