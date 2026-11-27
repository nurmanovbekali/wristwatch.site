// /product/:id  uchun server tomonidagi metadata (netlify.toml dagi rewrite orqali).
// Brauzer ham, Telegram/WhatsApp/Facebook crawleri ham shu javobni oladi: SPA ning index.html i + mahsulotga xos <head> teglari.
// React Router odatdagidek ishlaydi (HTML ichidagi skriptlar o'zgarmaydi). Mahsulot topilmasa — 404 holat kodi + noindex (SPA "topilmadi" ni ko'rsatadi).
import { UUID_RE, json, supabaseEnv } from '../lib/common.mjs'
import { buildProductMeta, fallbackHtml, injectMeta } from '../lib/product-meta.mjs'

let cachedTemplate = { html: '', at: 0 }

async function getTemplate(origin) {
  if (cachedTemplate.html && Date.now() - cachedTemplate.at < 5 * 60 * 1000) return cachedTemplate.html
  const r = await fetch(`${origin}/index.html`, { headers: { 'x-ww-product-meta': '1' } })
  if (!r.ok) throw new Error(`template_${r.status}`)
  const html = await r.text()
  if (!/<\/head>/i.test(html)) throw new Error('template_invalid')
  cachedTemplate = { html, at: Date.now() }
  return html
}

const htmlHeaders = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'public, max-age=0, must-revalidate',
  'Netlify-CDN-Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
}

export default async (req) => {
  const url = new URL(req.url)
  const origin = (process.env.URL || url.origin).replace(/\/$/, '')
  const fromPath = /\/product\/([^/?#]+)/.exec(url.pathname)?.[1]
  const id = String(url.searchParams.get('id') || fromPath || '').trim()

  let template = ''
  try {
    template = await getTemplate(origin)
  } catch (e) {
    console.error('product-meta: index.html olinmadi:', e?.message)
  }

  const { base, anonKey } = supabaseEnv()
  let product = null
  let notFound = !UUID_RE.test(id)
  if (!notFound) {
    if (!base || !anonKey) return template ? new Response(template, { status: 200, headers: htmlHeaders }) : json({ ok: false }, 500)
    try {
      const sel = 'id,name_uz,name_ru,name_en,description_uz,description_ru,description_en,price,image_url,images,in_stock'
      const r = await fetch(`${base}/rest/v1/products?id=eq.${id}&select=${sel}&limit=1`, {
        headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
      })
      if (!r.ok) throw new Error(`products_${r.status}`)
      const rows = await r.json()
      product = rows[0] || null
      notFound = !product
    } catch (e) {
      console.error('product-meta: mahsulot olinmadi:', e?.message)
      // Baza vaqtincha ishlamasa ham sayt ochilishi kerak: umumiy metadata bilan
      return template ? new Response(template, { status: 200, headers: { ...htmlHeaders, 'Netlify-CDN-Cache-Control': 'no-store' } }) : json({ ok: false }, 502)
    }
  }

  if (notFound) {
    const meta = { title: `Topilmadi — WristWatch.uz`, description: 'Mahsulot topilmadi.', image: `${origin}/og-image.jpg`, imageAlt: 'WristWatch.uz', url: `${origin}/catalog` }
    const html = template ? injectMeta(template, meta, { noindex: true }) : fallbackHtml(meta, origin)
    return new Response(html, { status: 404, headers: { ...htmlHeaders, 'Netlify-CDN-Cache-Control': 'public, s-maxage=60' } })
  }

  const meta = buildProductMeta(product, origin)
  const html = template ? injectMeta(template, meta) : fallbackHtml(meta, origin)
  return new Response(html, { status: 200, headers: htmlHeaders })
}
