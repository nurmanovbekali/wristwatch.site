// Savat hisob-kitobi (toza funksiyalar — testlanadi). Server baribir narxni bazadan qayta hisoblaydi;
// bu yerdagi qiymat faqat mijozga ko'rsatish uchun va HECH QACHON serverga yuborilmaydi.
export const MAX_QTY = 10
export const MAX_LINES = 10

/** Takroriy qatorlarni birlashtiradi (tartib saqlanadi), sonni 1..MAX_QTY oralig'iga keltiradi. */
export function aggregateLines(lines) {
  const out = []
  const index = new Map()
  for (const l of Array.isArray(lines) ? lines : []) {
    if (!l || typeof l.id !== 'string') continue
    const qty = Math.min(MAX_QTY, Math.max(1, Math.floor(Number(l.qty)) || 1))
    if (index.has(l.id)) {
      const row = out[index.get(l.id)]
      row.qty = Math.min(MAX_QTY, row.qty + qty)
    } else {
      index.set(l.id, out.length)
      out.push({ id: l.id, qty })
    }
  }
  return out.slice(0, MAX_LINES)
}

/**
 * Savatni joriy (Supabase'dan qayta yuklangan) mahsulotlar bilan birlashtiradi.
 * @returns {{rows:{line,product}[], total:number, unavailable:object[], missingIds:string[], orderable:boolean}}
 * unavailable: sotuvda yo'q yoki narxsiz mahsulotlar — ular bilan buyurtma berib bo'lmaydi.
 */
export function buildCart(lines, productsById) {
  const rows = []
  const missingIds = []
  for (const line of aggregateLines(lines)) {
    const product = productsById?.[line.id]
    if (product) rows.push({ line, product })
    else missingIds.push(line.id)
  }
  const isUnavailable = (p) => p.in_stock === false || !(Number(p.price) > 0)
  const unavailable = rows.filter((r) => isUnavailable(r.product))
  const total = rows.reduce((sum, r) => sum + Number(r.product.price || 0) * r.line.qty, 0)
  return { rows, total, unavailable, missingIds, orderable: rows.length > 0 && unavailable.length === 0 }
}
