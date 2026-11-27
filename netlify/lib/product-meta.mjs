// Mahsulot sahifasi uchun SERVER tomonidagi Open Graph / Twitter metadata (Telegram, WhatsApp, Facebook crawlerlari JS ishlatmaydi).
// Toza funksiyalar: HTML shablonni oladi, mahsulotga xos teglarni qo'yib qaytaradi. React o'zgarishsiz ishlayveradi.

const SITE = 'WristWatch.uz'

export const escAttr = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

function formatPrice(n) {
  const num = Number(n)
  if (!isFinite(num)) return ''
  return new Intl.NumberFormat('ru-RU').format(num).replace(/[  ]/g, ' ') + " so'm"
}

function absoluteUrl(u, origin) {
  if (!u) return ''
  if (/^https?:\/\//i.test(u)) return u
  return origin + (u.startsWith('/') ? u : '/' + u)
}

/** Mahsulotdan meta qiymatlarini hosil qiladi. */
export function buildProductMeta(product, origin) {
  const name = product.name_uz || product.name_ru || product.name_en || SITE
  const priceText = formatPrice(product.price)
  const rawDesc = String(product.description_uz || product.description_ru || product.description_en || '').replace(/\s+/g, ' ').trim()
  const description = rawDesc ? rawDesc.slice(0, 200) : `${name}${priceText ? ' — ' + priceText : ''}. WristWatch.uz`
  const images = [product.image_url, ...(Array.isArray(product.images) ? product.images : [])].filter(Boolean)
  const image = absoluteUrl(images[0], origin) || `${origin}/og-image.jpg`
  return {
    title: `${name} — ${SITE}`,
    description,
    image,
    imageAlt: name,
    url: `${origin}/product/${product.id}`,
    price: product.price,
    inStock: product.in_stock !== false,
  }
}

const REMOVE_PATTERNS = [
  /<title>[\s\S]*?<\/title>\s*/gi,
  /<meta\s+name="description"[^>]*>\s*/gi,
  /<meta\s+property="og:[^"]*"[^>]*>\s*/gi,
  /<meta\s+name="twitter:[^"]*"[^>]*>\s*/gi,
  /<link\s+rel="canonical"[^>]*>\s*/gi,
]

/** Shablon <head> ichidagi umumiy teglarni olib tashlab, mahsulotga xos teglarni qo'yadi. */
export function injectMeta(template, meta, { noindex = false } = {}) {
  let html = String(template)
  for (const re of REMOVE_PATTERNS) html = html.replace(re, '')
  const lines = [
    `<title>${escAttr(meta.title)}</title>`,
    `<meta name="description" content="${escAttr(meta.description)}" />`,
    `<link rel="canonical" href="${escAttr(meta.url)}" />`,
    `<meta property="og:site_name" content="${SITE}" />`,
    `<meta property="og:type" content="${meta.price !== undefined ? 'product' : 'website'}" />`,
    `<meta property="og:title" content="${escAttr(meta.title)}" />`,
    `<meta property="og:description" content="${escAttr(meta.description)}" />`,
    `<meta property="og:url" content="${escAttr(meta.url)}" />`,
    `<meta property="og:image" content="${escAttr(meta.image)}" />`,
    `<meta property="og:image:alt" content="${escAttr(meta.imageAlt)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escAttr(meta.title)}" />`,
    `<meta name="twitter:description" content="${escAttr(meta.description)}" />`,
    `<meta name="twitter:image" content="${escAttr(meta.image)}" />`,
  ]
  if (meta.price !== undefined && meta.price !== null) {
    lines.push(
      `<meta property="product:price:amount" content="${escAttr(meta.price)}" />`,
      `<meta property="product:price:currency" content="UZS" />`,
      `<meta property="product:availability" content="${meta.inStock ? 'in stock' : 'out of stock'}" />`
    )
  }
  if (noindex) lines.push('<meta name="robots" content="noindex, nofollow" />')
  const block = '    ' + lines.join('\n    ') + '\n  '
  return /<\/head>/i.test(html) ? html.replace(/<\/head>/i, block + '</head>') : block + html
}

/** Shablon mavjud bo'lmaganda (kamdan-kam) minimal zaxira sahifa: ko'rinadigan metalar + bosh sahifaga yo'naltirish. */
export function fallbackHtml(meta, origin) {
  return injectMeta(
    `<!doctype html><html lang="uz"><head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><meta http-equiv="refresh" content="0;url=${escAttr(origin)}/" /></head><body></body></html>`,
    meta
  )
}
