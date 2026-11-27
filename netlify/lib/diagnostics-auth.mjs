// Diagnostika (to'liq holat tekshiruvi) uchun avtorizatsiya.
// Ruxsat beriladi, agar:
//   (a) so'rovda  x-diagnostics-secret  sarlavhasi serverdagi DIAGNOSTICS_SECRET ga teng (kamida 16 belgi), YOKI
//   (b) so'rovda  Authorization: Bearer <Supabase foydalanuvchi JWT>  bo'lib, bu foydalanuvchi ADMIN ekanligi
//       Supabase'ning o'zida (public.is_admin() foydalanuvchi tokeni bilan) tasdiqlansa.
// Sir URL (query) orqali QABUL QILINMAYDI — jurnal va brauzer tarixida qolmasligi uchun.
import { safeEqual, supabaseEnv } from './common.mjs'

export async function authorizeDiagnostics(req, env = process.env) {
  const secret = env.DIAGNOSTICS_SECRET || ''
  const given = req.headers.get('x-diagnostics-secret') || ''
  if (secret.length >= 16 && given && safeEqual(given, secret)) return { ok: true, via: 'secret' }

  const auth = req.headers.get('authorization') || ''
  const m = /^Bearer\s+([\w-]+\.[\w-]+\.[\w-]+)$/.exec(auth)
  const { base, anonKey } = supabaseEnv(env)
  if (m && base && anonKey) {
    try {
      const r = await fetch(`${base}/rest/v1/rpc/is_admin`, {
        method: 'POST',
        headers: { apikey: anonKey, Authorization: `Bearer ${m[1]}`, 'Content-Type': 'application/json' },
        body: '{}',
      })
      if (r.ok && (await r.json()) === true) return { ok: true, via: 'admin_session' }
    } catch {
      /* tarmoq xatosi -> ruxsat yo'q */
    }
  }
  return { ok: false }
}
