// WristWatch.uz — buyurtma xabarnomasi (Netlify Function, ES-module).
//
// Xavfsizlik: mijoz brauzeri bu funksiyaga FAQAT buyurtma ID sini yuboradi.
// Buyurtma ma'lumoti (ism, telefon, narx...) bazadan olinadi va har bir buyurtma uchun
// Telegramga faqat BIR MARTA xabar ketadi. Shuning uchun soxta/takroriy xabar yuborib bo'lmaydi.
//
// Kerakli muhit o'zgaruvchilari (Netlify > Project configuration > Environment variables):
//   TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY,
//   SUPABASE_SERVICE_ROLE_KEY  (claim/release RPC faqat service_role ga ochiq — MAXFIY, VITE_ bilan boshlanmaydi)
// Ixtiyoriy: TELEGRAM_WEBHOOK_SECRET + TELEGRAM_ALLOWED_USER_IDS (Telegram tugmalari), DIAGNOSTICS_SECRET (diagnostika).
import { UUID_RE, json, maskId, parseIdList, rateLimited, serviceRpc, supabaseEnv } from '../lib/common.mjs'
import { authorizeDiagnostics } from '../lib/diagnostics-auth.mjs'

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function formatPrice(n) {
  const num = Number(n)
  if (!isFinite(num)) return '-'
  return new Intl.NumberFormat('ru-RU').format(num).replace(/[\u00A0\u202F]/g, ' ') + " so'm"
}

async function telegram(method, payload) {
  const token = process.env.TELEGRAM_BOT_TOKEN
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  return r.json()
}

// Tugmalar faqat TO'LIQ sozlanganda: aks holda webhook baribir hech kimga ruxsat bermaydi (fail closed), tugma ham chiqmaydi.
function buttonsEnabled() {
  return Boolean(
    process.env.TELEGRAM_WEBHOOK_SECRET &&
      process.env.SUPABASE_SERVICE_ROLE_KEY &&
      parseIdList(process.env.TELEGRAM_ALLOWED_USER_IDS).length > 0
  )
}

export default async (req, context) => {
  const ip = context?.ip || req.headers.get('x-nf-client-connection-ip') || 'unknown'
  const token = process.env.TELEGRAM_BOT_TOKEN
  // Bir nechta chat ID ni vergul bilan yozish mumkin: 123456789,-1001234567890
  const chatIds = parseIdList(process.env.TELEGRAM_CHAT_ID)

  // ---- GET: ommaga faqat {ok:true}. To'liq diagnostika (?check=1) faqat admin sessiyasi yoki server siri bilan ----
  if (req.method === 'GET') {
    if (rateLimited(`get:${ip}`, 20)) return json({ ok: false, error: 'rate_limited' }, 429)
    const url = new URL(req.url)
    if (url.searchParams.get('check') !== '1') return json({ ok: true })

    // Sir faqat sarlavhada (x-diagnostics-secret) yoki admin JWT (Authorization: Bearer) bilan. URL orqali QABUL QILINMAYDI.
    const auth = await authorizeDiagnostics(req)
    if (!auth.ok) return json({ ok: false, error: 'unauthorized' }, 401)

    const { base, anonKey, serviceKey } = supabaseEnv()
    const allowedUsers = parseIdList(process.env.TELEGRAM_ALLOWED_USER_IDS)
    const status = {
      ok: true,
      telegram_token_set: Boolean(token),
      telegram_chat_id_set: chatIds.length > 0,
      supabase_url_set: Boolean(base),
      supabase_anon_key_set: Boolean(anonKey),
      service_role_key_set: Boolean(serviceKey),
      allowed_user_ids_count: allowedUsers.length,
      telegram_buttons_enabled: buttonsEnabled(),
    }
    try {
      // claim RPC o'rnatilganmi va service_role bilan chaqiriladimi (mavjud bo'lmagan buyurtma — hech narsa o'zgarmaydi)
      await serviceRpc('claim_order_notification', { p_order_id: '00000000-0000-0000-0000-000000000000' })
      status.database_ready = true
    } catch (e) {
      status.database_ready = false
      console.error('diagnostika: baza tekshiruvi xatosi:', e?.message)
      status.database_hint = "SUPABASE_SERVICE_ROLE_KEY ni va supabase/schema.sql (v4) ishga tushirilganini tekshiring."
    }
    if (token) {
      try {
        const me = await telegram('getMe', {})
        status.bot_reachable = Boolean(me.ok)
        status.chats = await Promise.all(
          chatIds.map(async (id) => {
            const chat = await telegram('getChat', { chat_id: id }).catch(() => ({ ok: false }))
            return { chat_id: maskId(id), reachable: Boolean(chat.ok) }
          })
        )
        status.chat_reachable = status.chats.length > 0 && status.chats.every((c) => c.reachable)
      } catch (e) {
        console.error('diagnostika: Telegram xatosi:', e?.message)
        status.bot_reachable = false
      }
    }
    return json(status)
  }

  if (req.method !== 'POST') return json({ ok: false, error: 'method_not_allowed' }, 405)

  if (!token || !chatIds.length) {
    console.error('TELEGRAM_BOT_TOKEN yoki TELEGRAM_CHAT_ID sozlanmagan.')
    return json({ ok: false, error: 'not_configured' }, 500)
  }

  if (rateLimited(`post:${ip}`)) return json({ ok: false, error: 'rate_limited' }, 429)

  // Faqat o'z saytimizdan kelgan so'rovlar qabul qilinadi (boshqa saytlardan chaqirib bo'lmaydi)
  const origin = req.headers.get('origin')
  if (origin) {
    let sameSite = false
    try {
      sameSite = new URL(origin).host === new URL(req.url).host
    } catch {
      /* noto'g'ri origin */
    }
    if (!sameSite) return json({ ok: false, error: 'forbidden_origin' }, 403)
  }
  if (!String(req.headers.get('content-type') || '').includes('application/json')) {
    return json({ ok: false, error: 'invalid_content_type' }, 415)
  }

  let data
  try {
    const raw = await req.text()
    if (raw.length > 2000) return json({ ok: false, error: 'payload_too_large' }, 413)
    data = JSON.parse(raw)
  } catch {
    return json({ ok: false, error: 'invalid_json' }, 400)
  }

  // Spam-tuzoq: oddiy foydalanuvchi bu maydonni ko'rmaydi va to'ldirmaydi
  if (data?.website) return json({ ok: true })

  const orderId = String(data?.orderId || '')
  if (!UUID_RE.test(orderId)) return json({ ok: false, error: 'invalid_input' }, 400)

  // Buyurtma ma'lumotini bazadan olamiz (faqat yangi, hali xabar yuborilmagan buyurtma uchun)
  let order
  try {
    const rows = await serviceRpc('claim_order_notification', { p_order_id: orderId })
    order = Array.isArray(rows) ? rows[0] : rows
  } catch (e) {
    console.error('Bazadan buyurtmani olib bo\'lmadi:', e)
    return json({ ok: false, error: 'database_error' }, 502)
  }
  if (!order) return json({ ok: false, error: 'not_found_or_already_sent' }, 404)

  const time = new Date().toLocaleString('ru-RU', { timeZone: 'Asia/Tashkent' })
  const siteUrl = (process.env.URL || '').replace(/\/$/, '')

  const items = Array.isArray(order.items) ? order.items : []
  const productLines =
    items.length > 0
      ? [
          '⌚ <b>Mahsulotlar:</b>',
          ...items.map(
            (it) => `• ${esc(it.name)} ×${esc(it.qty)} — ${esc(formatPrice(Number(it.price) * Number(it.qty)))}`
          ),
        ]
      : [`⌚ <b>Mahsulot:</b> ${esc(order.product_name || '-')}`]

  const text = [
    `🛎 <b>Yangi buyurtma</b> #${esc(order.id.slice(0, 8).toUpperCase())}`,
    '',
    ...productLines,
    `💰 <b>Jami:</b> ${esc(formatPrice(order.product_price))}`,
    '',
    `👤 <b>Mijoz:</b> ${esc(order.customer_name)}`,
    `📞 <b>Telefon:</b> ${esc(order.customer_phone)}`,
    order.customer_region ? `📍 <b>Hudud:</b> ${esc(order.customer_region)}` : null,
    order.customer_address ? `🏠 <b>Manzil:</b> ${esc(order.customer_address)}` : null,
    order.comment ? `💬 <b>Izoh:</b> ${esc(order.comment)}` : null,
    '',
    siteUrl && order.product_id && !items.length ? `🔗 ${esc(siteUrl)}/product/${esc(order.product_id)}` : null,
    siteUrl ? `🧾 ${esc(siteUrl)}/admin/orders` : null,
    `🕒 ${esc(time)} (Toshkent)`,
  ]
    .filter((l) => l !== null)
    .join('\n')

  // Telegramda holatni o'zgartiruvchi tugmalar (faqat webhook siri, service_role VA ruxsat etilgan foydalanuvchilar ro'yxati bo'lsa)
  const keyboard = buttonsEnabled()
    ? {
        inline_keyboard: [
          [
            { text: '🔄 Jarayonda', callback_data: `st:${order.id}:p` },
            { text: '✅ Bajarildi', callback_data: `st:${order.id}:d` },
            { text: '❌ Bekor', callback_data: `st:${order.id}:c` },
          ],
        ],
      }
    : null

  const results = await Promise.all(
    chatIds.map((id) =>
      telegram('sendMessage', {
        chat_id: id,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        ...(keyboard ? { reply_markup: keyboard } : {}),
      }).catch((e) => ({
        ok: false,
        description: String(e?.message || e),
      }))
    )
  )
  const okCount = results.filter((r) => r.ok).length

  if (!okCount) {
    // Hech biriga yetib bormadi — keyinroq qayta urinish mumkin bo'lishi uchun belgini qaytaramiz
    try {
      await serviceRpc('release_order_notification', { p_order_id: orderId })
    } catch {
      /* ignore */
    }
    const detail = results.find((r) => !r.ok)?.description
    console.error('Telegram API xatosi:', detail)
    return json({ ok: false, error: 'telegram_error' }, 502)
  }
  return json({ ok: true, sent: okCount, total: results.length })
}
