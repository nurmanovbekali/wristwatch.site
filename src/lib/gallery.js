// Mahsulot galereyasi yordamchilari (toza funksiyalar — testlanadi).

/** Mahsulotning barcha rasmlari: asosiy rasm birinchi, takrorlanmaydi, bo'sh qiymatlar tashlanadi. */
export function galleryOf(product) {
  if (!product) return []
  return [...new Set([product.image_url, ...(Array.isArray(product.images) ? product.images : [])].filter(Boolean))]
}

/** Har bir rasm uchun alt matn: "Nom — 2 / 5" (bitta rasm bo'lsa faqat nom). */
export function altFor(name, index, total) {
  const base = String(name || '').trim()
  if (total <= 1) return base
  return `${base} — ${index + 1} / ${total}`
}
