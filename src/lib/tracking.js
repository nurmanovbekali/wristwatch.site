// Buyurtma kuzatish tokeni (128 bit, 32 hex belgi) bilan ishlash uchun toza yordamchilar (React/Supabase'siz — testlanadi).

/** "A1B2-C3D4-..." / bo'shliqli / katta-kichik harfli kirishni 32 belgili kichik hex ga keltiradi. Noto'g'ri bo'lsa — null. */
export function normalizeToken(input) {
  const clean = String(input ?? '').replace(/[^0-9a-zA-Z]/g, '').toLowerCase()
  return /^[0-9a-f]{32}$/.test(clean) ? clean : null
}

/** Ko'rsatish uchun: 32 hex -> "A1B2-C3D4-E5F6-..." (8 ta to'rtlik). */
export function formatToken(token) {
  const t = normalizeToken(token)
  return t ? t.toUpperCase().replace(/(.{4})(?=.)/g, '$1-') : String(token ?? '')
}

/** URL fragmentidan ("#code=...") tokenni oladi. Token query (?code=) da EMAS — server jurnallariga tushmasligi uchun. */
export function tokenFromHash(hash) {
  const m = /(?:^#|&)code=([^&]+)/.exec(String(hash ?? ''))
  return m ? normalizeToken(decodeURIComponent(m[1])) : null
}
