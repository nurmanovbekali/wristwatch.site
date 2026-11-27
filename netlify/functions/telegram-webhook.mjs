// WristWatch.uz — Telegram tugmalari (Netlify Function).
// Adminlar Telegramdagi xabar ostidagi tugmalarni bosganda buyurtma holati o'zgaradi.
//
// SOZLASH (bir marta):
//  1) Netlify env:
//       TELEGRAM_WEBHOOK_SECRET     uzun tasodifiy matn (faqat A-Z a-z 0-9 _ -)
//       TELEGRAM_ALLOWED_USER_IDS   holatni o'zgartirishga RUXSAT BERILGAN Telegram foydalanuvchi ID lari (vergul bilan): 111111111,222222222
//       SUPABASE_SERVICE_ROLE_KEY   Supabase > Project Settings > API > service_role — MAXFIY!
//  2) Brauzerda bir marta oching (TOKEN va SECRET ni almashtiring):
//     https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://SAYTINGIZ/.netlify/functions/telegram-webhook&secret_token=<SECRET>
//
// Xavfsizlik (hammasi bajarilishi shart): (1) maxfiy sarlavha  (2) chat ID  (3) tugmani bosgan odamning shaxsiy user ID si
// ro'yxatda  (4) callback formati  (5) buyurtma bazada mavjud. Guruh a'zosi bo'lish YETARLI EMAS. Sozlanmagan bo'lsa — hech kimga ruxsat yo'q.
import { serviceRpcRest, supabaseEnv } from '../lib/common.mjs'
import { authorizeUpdate } from '../lib/telegram-auth.mjs'

const ok = () => new Response('ok', { status: 200 })

async function tg(method, payload) {
  const r = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  return r.json()
}

export default async (req) => {
  const { base, serviceKey } = supabaseEnv()
  if (req.method !== 'POST' || !process.env.TELEGRAM_WEBHOOK_SECRET || !serviceKey || !base) {
    return new Response('not configured', { status: 404 })
  }

  let update
  try {
    update = await req.json()
  } catch {
    // Maxfiy sarlavhasiz so'rovga baribir 403 (JSON noto'g'ri bo'lsa ham)
    update = null
  }

  const auth = authorizeUpdate({ headers: req.headers, update, env: process.env })
  if (!auth.ok) {
    if (auth.reason === 'bad_secret' || auth.reason === 'not_configured') return new Response('forbidden', { status: 403 })
    const cbId = update?.callback_query?.id
    if (auth.answer && cbId) {
      await tg('answerCallbackQuery', { callback_query_id: cbId, text: auth.answer, show_alert: true }).catch(() => {})
    }
    return ok()
  }

  const cb = update.callback_query
  let rows
  try {
    rows = await serviceRpcRest(`orders?id=eq.${auth.orderId}&select=id`, 'PATCH', { status: auth.status })
  } catch (e) {
    console.error("Buyurtma holatini yangilab bo'lmadi:", e?.message)
    await tg('answerCallbackQuery', { callback_query_id: cb.id, text: "Xato: holat o'zgarmadi", show_alert: true }).catch(() => {})
    return ok()
  }

  if (!Array.isArray(rows) || rows.length === 0) {
    await tg('answerCallbackQuery', { callback_query_id: cb.id, text: 'Buyurtma topilmadi', show_alert: true }).catch(() => {})
    return ok()
  }

  const who = cb.from?.first_name || cb.from?.username || 'admin'
  await tg('answerCallbackQuery', { callback_query_id: cb.id, text: auth.label }).catch(() => {})
  // Xabar ostiga holatni yozib qo'yamiz (tugmalar qoladi — noto'g'ri bosilsa, qayta o'zgartirish mumkin)
  const original = String(cb.message.text || '').split('\n\n📌')[0]
  await tg('editMessageText', {
    chat_id: cb.message.chat.id,
    message_id: cb.message.message_id,
    text: `${original}\n\n📌 ${auth.label} — ${who}`,
    disable_web_page_preview: true,
    reply_markup: cb.message.reply_markup,
  }).catch(() => {})
  return ok()
}
