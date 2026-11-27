import { supabase } from './supabaseClient'

const CURRENCY = { uz: "so'm", ru: 'сум', en: 'UZS' }

export function formatPrice(value, lang = 'uz') {
  if (value === null || value === undefined || value === '') return ''
  const n = Number(value)
  if (!isFinite(n)) return ''
  const grouped = new Intl.NumberFormat('ru-RU').format(n).replace(/[\u00A0\u202F]/g, ' ')
  return `${grouped} ${CURRENCY[lang] || CURRENCY.uz}`
}

// "90 123 45 67", "+998901234567", "998 90 123-45-67" -> "+998901234567". Noto'g'ri bo'lsa null.
export function normalizePhone(input) {
  let d = String(input || '').replace(/\D/g, '')
  if (d.length === 9) d = '998' + d
  if (d.length === 12 && d.startsWith('998')) return '+' + d
  return null
}

export function formatPhone(normalized) {
  const m = /^\+998(\d{2})(\d{3})(\d{2})(\d{2})$/.exec(normalized || '')
  return m ? `+998 ${m[1]} ${m[2]} ${m[3]} ${m[4]}` : normalized || ''
}

/** Savat qatorlarini yuboriladigan ko'rinishga keltiradi: faqat mahsulot ID va soni (nom/narx/holat/vaqt YUBORILMAYDI). */
const toItems = (lines) => lines.map((l) => ({ product_id: l.id, qty: l.qty }))

/**
 * Buyurtmani bazaga YAGONA ruxsat etilgan yo'l — place_order() RPC — orqali yozadi, so'ng Telegram xabarnomasini yuboradi.
 * Narx, nom, jami, holat va vaqt serverda belgilanadi. Natijada server hisoblagan jami/qatorlar va bir martalik kuzatish tokeni qaytadi.
 * Telegram yuborilmasa ham buyurtma bazada saqlanadi (admin panelda ko'rinadi).
 */
async function placeOrder({ items, productId, name, phone, region, address, comment, website }) {
  const { data, error } = await supabase.rpc('place_order', {
    p_name: name,
    p_phone: phone,
    p_region: region || null,
    p_address: address || null,
    p_comment: comment || null,
    p_product_id: productId || null,
    p_items: items || null,
  })
  if (error) throw error
  if (!data?.ok || !data.id) throw new Error('place_order_failed')
  return {
    id: data.id,
    ref: data.ref,
    token: data.tracking_token,
    total: data.total,
    items: data.items || [],
    createdAt: data.created_at,
    notified: await notifyOrder(data.id, website),
  }
}

/** Bitta soat uchun buyurtma. Faqat mahsulot ID yuboriladi. */
export async function submitOrder({ product, name, phone, region, address, comment, website }) {
  return placeOrder({ productId: product.id, name, phone, region, address, comment, website })
}

/** Savatdagi bir nechta soat uchun BITTA buyurtma. Faqat mahsulot ID va soni yuboriladi. */
export async function submitCartOrder({ lines, name, phone, region, address, comment, website }) {
  return placeOrder({ items: toItems(lines), name, phone, region, address, comment, website })
}

/** Telegram xabarnomasi. Muvaffaqiyatsiz bo'lsa ham buyurtma bazada saqlangan bo'ladi. */
async function notifyOrder(id, website) {
  try {
    const res = await fetch('/.netlify/functions/notify-order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: id, website }),
    })
    if (!res.ok) console.warn('Telegram xabarnomasi yuborilmadi:', res.status)
    return res.ok
  } catch (e) {
    console.warn('Telegram xabarnomasi yuborilmadi:', e)
    return false
  }
}

/** Buyurtma xatosini foydalanuvchiga mos tarjima kalitiga aylantiradi. */
export function orderErrorKey(err) {
  const msg = String(err?.message || '')
  if (msg.includes('out_of_stock')) return 'product.err_out_of_stock'
  if (msg.includes('too_many_orders')) return 'product.err_too_many'
  if (msg.includes('invalid_items')) return 'cart.err_invalid'
  return 'product.err_generic'
}

/** Rasmni kichraytirib, JPEG ga o'giradi (yuklash tezroq, sayt yengilroq bo'ladi). */
export async function compressImage(file, maxSize = 1600, quality = 0.86) {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image()
      i.onload = () => resolve(i)
      i.onerror = () => reject(new Error("Rasm formati qo'llab-quvvatlanmaydi (JPG, PNG yoki WebP yuklang)"))
      i.src = url
    })
    const scale = Math.min(1, maxSize / Math.max(img.naturalWidth, img.naturalHeight))
    const w = Math.max(1, Math.round(img.naturalWidth * scale))
    const h = Math.max(1, Math.round(img.naturalHeight * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(img, 0, 0, w, h)
    return await new Promise((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Rasmni o\'zgartirib bo\'lmadi'))), 'image/jpeg', quality)
    )
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function downloadCsv(filename, rows) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const csv = '\uFEFF' + rows.map((r) => r.map(esc).join(',')).join('\r\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

/** Chegirma foizi: eski narx hozirgi narxdan katta bo'lsagina (masalan 20). Aks holda 0. */
export function salePercent(product) {
  const old = Number(product?.old_price)
  const now = Number(product?.price)
  if (!isFinite(old) || !isFinite(now) || old <= now || old <= 0) return 0
  return Math.round(((old - now) / old) * 100)
}
