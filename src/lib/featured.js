// Bosh sahifadagi "tanlangan" soatlar (toza funksiyalar — testlanadi).
// Qoida: faqat ADMIN tanlagan (featured) VA sotuvda bor (in_stock !== false, narxi > 0) soatlar ko'rsatiladi.
// Zaxira (fallback) FAQAT haqiqiy tanlangan soat bo'lmaganda ishlaydi va u ham faqat sotuvdagi soatlardan iborat bo'ladi.
// Tugagan soat hech qachon "tanlangan" sifatida ko'rsatilmaydi.

export const isAvailable = (p) => Boolean(p) && p.in_stock !== false && Number(p.price) > 0

const byNewest = (a, b) => String(b.created_at || '').localeCompare(String(a.created_at || ''))

/**
 * @param {object[]} rows  mahsulotlar (featured, in_stock, price, created_at maydonlari bilan)
 * @returns {{items: object[], isFallback: boolean}}
 */
export function selectFeatured(rows, limit = 4) {
  const list = Array.isArray(rows) ? rows : []
  const chosen = list.filter((p) => p.featured === true && isAvailable(p)).sort(byNewest)
  if (chosen.length > 0) return { items: chosen.slice(0, limit), isFallback: false }
  return { items: list.filter(isAvailable).sort(byNewest).slice(0, limit), isFallback: true }
}
