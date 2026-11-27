// Testlar uchun umumiy yordamchilar: fetch ni soxtalashtirish va env ni vaqtincha o'rnatish.
export function withEnv(vars, fn) {
  const saved = {}
  for (const k of Object.keys(vars)) saved[k] = process.env[k]
  for (const [k, v] of Object.entries(vars)) {
    if (v === undefined) delete process.env[k]
    else process.env[k] = v
  }
  const restore = () => {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
  }
  try {
    const r = fn()
    if (r && typeof r.then === 'function') return r.finally(restore)
    restore()
    return r
  } catch (e) {
    restore()
    throw e
  }
}

/** global.fetch ni almashtiradi. handler(url, init) -> Response | object (json) . Chaqiruvlar `calls` ga yoziladi. */
export function mockFetch(handler) {
  const calls = []
  const original = globalThis.fetch
  globalThis.fetch = async (url, init = {}) => {
    const call = { url: String(url), method: init.method || 'GET', headers: Object.fromEntries(Object.entries(init.headers || {}).map(([k, v]) => [k.toLowerCase(), v])), body: init.body }
    calls.push(call)
    const out = await handler(call)
    if (out instanceof Response) return out
    return new Response(JSON.stringify(out ?? {}), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }
  return { calls, restore: () => (globalThis.fetch = original) }
}

export const ENV = {
  VITE_SUPABASE_URL: 'https://proj.supabase.co',
  VITE_SUPABASE_ANON_KEY: 'ANON_KEY_PUBLIC',
  SUPABASE_SERVICE_ROLE_KEY: 'SERVICE_ROLE_SECRET',
  TELEGRAM_BOT_TOKEN: '123:BOT',
  TELEGRAM_CHAT_ID: '-1001234567890',
  TELEGRAM_WEBHOOK_SECRET: 'whsecret_abc',
  TELEGRAM_ALLOWED_USER_IDS: '111, 222',
  DIAGNOSTICS_SECRET: 'diag-secret-0123456789',
  URL: 'https://site.test',
}
