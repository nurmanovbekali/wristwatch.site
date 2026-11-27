// Rasm omborini XAVFSIZ tozalash uchun toza yordamchilar (testlanadi).
// Qoida: fayl faqat BOSHQA hech bir mahsulot unga havola qilmasa va u bizning "products" bucket'imizda bo'lsagina o'chiriladi.

const MARKER = '/storage/v1/object/public/products/'

/** Supabase public URL dan "products" bucket ichidagi fayl yo'lini oladi. Bizning bucket'imiz bo'lmasa — null. */
export function storagePathFromUrl(url, supabaseUrl = '') {
  const u = String(url ?? '')
  const i = u.indexOf(MARKER)
  if (i < 0) return null
  if (supabaseUrl && !u.startsWith(supabaseUrl.replace(/\/$/, '') + '/')) return null
  const path = decodeURIComponent(u.slice(i + MARKER.length).split(/[?#]/)[0])
  // faqat oddiy fayl nomi (papka/".." yo'q) — kutilmagan fayllarni o'chirib yubormaslik uchun
  return /^[A-Za-z0-9._-]+$/.test(path) && !path.includes('..') ? path : null
}

/** Mahsulot yangilanganda/o'chirilganda: eski rasmlardan yangisida yo'qlari (olib tashlanganlar). */
export function removedUrls(before = [], after = []) {
  const keep = new Set(after)
  return [...new Set(before)].filter((u) => !keep.has(u))
}

/**
 * Olib tashlangan URL lardan qaysilari o'chirilishi mumkin: boshqa mahsulotlar ishlatmayotganlari.
 * @param {string[]} candidates       olib tashlangan URL lar
 * @param {string[][]} otherGalleries  BOSHQA mahsulotlarning rasm ro'yxatlari (joriy mahsulotdan tashqari)
 */
export function safeToDelete(candidates, otherGalleries, supabaseUrl = '') {
  const used = new Set(otherGalleries.flat().filter(Boolean))
  return candidates.filter((u) => !used.has(u) && storagePathFromUrl(u, supabaseUrl))
}
