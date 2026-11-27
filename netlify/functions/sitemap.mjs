// sitemap.xml — mahsulotlar bazadan olinadi, shuning uchun har doim yangi. /sitemap.xml shu funksiyaga yo'naltirilgan.
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export default async (req) => {
  const origin = (process.env.URL || new URL(req.url).origin).replace(/\/$/, '')
  const base = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').replace(/\/$/, '')
  const key = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || ''

  // /track va /cart shaxsiy sahifalar — sitemap'ga kiritilmaydi
  const urls = ['/', '/catalog', '/about', '/contact'].map((p) => ({ loc: origin + p }))

  if (base && key) {
    try {
      const r = await fetch(`${base}/rest/v1/products?select=id,created_at&order=created_at.desc&limit=1000`, {
        headers: { apikey: key, Authorization: `Bearer ${key}` },
      })
      if (r.ok) {
        for (const p of await r.json()) {
          urls.push({ loc: `${origin}/product/${p.id}`, lastmod: String(p.created_at || '').slice(0, 10) })
        }
      }
    } catch (e) {
      console.error('Sitemap: mahsulotlarni olib bo\'lmadi', e)
    }
  }

  const body =
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls
      .map((u) => `  <url><loc>${esc(u.loc)}</loc>${u.lastmod ? `<lastmod>${esc(u.lastmod)}</lastmod>` : ''}</url>`)
      .join('\n') +
    '\n</urlset>\n'

  return new Response(body, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
  })
}
