// Netlify funksiyalari uchun umumiy yordamchilar (faqat SERVER tomonida ishlatiladi; frontendga hech qachon import qilinmaydi).
import { timingSafeEqual, createHash } from 'node:crypto'

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const json = (body, status = 200, extra = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extra },
  })

/**
 * Supabase sozlamalari.
 *  - base:       loyiha URL i (ommaviy)
 *  - anonKey:    ommaviy anon kalit (frontend bilan bir xil; faqat "anon sifatida" tekshiruvlar uchun)
 *  - serviceKey: MAXFIY service_role kaliti. FAQAT shu server muhitida (SUPABASE_SERVICE_ROLE_KEY).
 *                Hech qachon VITE_ bilan boshlanmaydi va frontendga chiqmaydi.
 */
export function supabaseEnv(env = process.env) {
  return {
    base: (env.VITE_SUPABASE_URL || env.SUPABASE_URL || '').replace(/\/$/, ''),
    anonKey: env.VITE_SUPABASE_ANON_KEY || env.SUPABASE_ANON_KEY || '',
    serviceKey: env.SUPABASE_SERVICE_ROLE_KEY || '',
  }
}

/** service_role bilan RPC chaqiruvi (claim/release shu orqali; anon/authenticated ga yopiq). */
export async function serviceRpc(name, args, env = process.env) {
  const { base, serviceKey } = supabaseEnv(env)
  if (!base || !serviceKey) throw new Error('supabase_not_configured')
  const r = await fetch(`${base}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  })
  if (!r.ok) throw new Error(`rpc_${name}_${r.status}`)
  const text = await r.text()
  return text ? JSON.parse(text) : null
}

/** service_role bilan PostgREST jadval so'rovi (faqat server). Qaytgan qatorlar massivi (return=representation). */
export async function serviceRpcRest(path, method, body, env = process.env) {
  const { base, serviceKey } = supabaseEnv(env)
  if (!base || !serviceKey) throw new Error('supabase_not_configured')
  const r = await fetch(`${base}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!r.ok) throw new Error(`rest_${method}_${r.status}`)
  const text = await r.text()
  return text ? JSON.parse(text) : []
}

/** Vaqt bo'yicha doimiy (timing-safe) satr solishtirish. */
export function safeEqual(a, b) {
  const ha = createHash('sha256').update(String(a ?? '')).digest()
  const hb = createHash('sha256').update(String(b ?? '')).digest()
  return timingSafeEqual(ha, hb) && String(a ?? '').length === String(b ?? '').length
}

/** "123, -100456 ,789" -> ['123','-100456','789'] (faqat raqamlar, bo'shlar tashlanadi) */
export function parseIdList(value) {
  return String(value || '')
    .split(',')
    .map((x) => x.trim())
    .filter((x) => /^-?\d{1,20}$/.test(x))
}

/** Chat ID ni maskalash: -1001234567890 -> -100•••7890 */
export function maskId(id) {
  const s = String(id)
  return s.length <= 6 ? '•••' : `${s.slice(0, 4)}•••${s.slice(-3)}`
}

// Oddiy (best-effort, bitta instansiya xotirasida) tezlik cheklovi. Ishonchli chegara bazada (rate_limits).
const hits = new Map()
export function rateLimited(key, limit = 10, windowMs = 10 * 60 * 1000) {
  const now = Date.now()
  const list = (hits.get(key) || []).filter((t) => now - t < windowMs)
  list.push(now)
  hits.set(key, list)
  if (hits.size > 500) {
    for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k)
  }
  return list.length > limit
}
export function _resetRateLimits() {
  hits.clear()
}
