// Telegram webhook avtorizatsiyasi (toza funksiya — testlash oson).
// Tekshiriladi: (1) maxfiy sarlavha  (2) chat ID  (3) yuboruvchi user ID  (4) callback formati.
// Buyurtma mavjudligi webhook ichida bazadan tekshiriladi.
import { UUID_RE, parseIdList, safeEqual } from './common.mjs'

export const STATUS = {
  p: ['processing', '🔄 Jarayonda'],
  d: ['done', '✅ Bajarildi'],
  c: ['cancelled', '❌ Bekor qilindi'],
}

const CALLBACK_RE = /^st:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):([pdc])$/i

/**
 * @returns {{ok:true, orderId:string, status:string, label:string, userId:string, chatId:string}
 *          | {ok:false, reason:string, answer?:string}}
 *   reason: not_configured | bad_secret | ignore | chat_not_allowed | user_not_allowed | bad_callback
 */
export function authorizeUpdate({ headers, update, env }) {
  const secret = env.TELEGRAM_WEBHOOK_SECRET || ''
  const allowedChats = parseIdList(env.TELEGRAM_CHAT_ID)
  const allowedUsers = parseIdList(env.TELEGRAM_ALLOWED_USER_IDS)

  // Sozlanmagan bo'lsa (yoki ruxsat etilgan foydalanuvchilar ro'yxati bo'sh bo'lsa) — hech kimga ruxsat yo'q (fail closed)
  if (!secret || !allowedChats.length || !allowedUsers.length) return { ok: false, reason: 'not_configured' }

  if (!safeEqual(headers.get?.('x-telegram-bot-api-secret-token') ?? headers['x-telegram-bot-api-secret-token'], secret)) {
    return { ok: false, reason: 'bad_secret' }
  }

  const cb = update?.callback_query
  if (!cb || typeof cb.data !== 'string' || !cb.message) return { ok: false, reason: 'ignore' }

  const chatId = String(cb.message.chat?.id ?? '')
  if (!allowedChats.includes(chatId)) return { ok: false, reason: 'chat_not_allowed', answer: "Ruxsat yo'q" }

  // Guruh a'zosi bo'lish YETARLI EMAS: tugmani bosgan odamning shaxsiy Telegram ID si ro'yxatda bo'lishi shart
  const userId = String(cb.from?.id ?? '')
  if (!userId || cb.from?.is_bot === true || !allowedUsers.includes(userId)) {
    return { ok: false, reason: 'user_not_allowed', answer: "Ruxsat yo'q" }
  }

  const m = CALLBACK_RE.exec(cb.data)
  if (!m || !UUID_RE.test(m[1])) return { ok: false, reason: 'bad_callback' }
  const [status, label] = STATUS[m[2].toLowerCase()]
  return { ok: true, orderId: m[1].toLowerCase(), status, label, userId, chatId }
}
