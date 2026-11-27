// Mahsulot sahifasi uchun server tomonidagi Open Graph metadata (Telegram/WhatsApp/Facebook JS ishlatmaydi).
import test from 'node:test'
import assert from 'node:assert/strict'
import handler from '../../netlify/functions/product-meta.mjs'
import { buildProductMeta, escAttr, injectMeta } from '../../netlify/lib/product-meta.mjs'
import { ENV, mockFetch, withEnv } from './helpers.mjs'

const PID = 'aaaaaaaa-0000-4000-8000-000000000001'
const TEMPLATE = `<!doctype html><html lang="uz"><head><meta charset="UTF-8" />
<title>WristWatch.uz — Time. Style. You.</title>
<meta name="description" content="umumiy" />
<meta property="og:title" content="umumiy" />
<meta property="og:image" content="https://site.test/og-image.jpg" />
<meta name="twitter:image" content="https://site.test/og-image.jpg" />
</head><body><div id="root"></div><script type="module" src="/assets/index-abc.js"></script></body></html>`
const PRODUCT = { id: PID, name_uz: 'Soat "Premium" <A>', description_uz: 'Zo\'r soat', price: 1500000, image_url: 'https://cdn.test/a.jpg', images: ['https://cdn.test/b.jpg'], in_stock: true }

const count = (html, re) => (html.match(re) || []).length

test('buildProductMeta: nom, narx, birinchi rasm, kanonik URL', () => {
  const m = buildProductMeta(PRODUCT, 'https://site.test')
  assert.equal(m.image, 'https://cdn.test/a.jpg')
  assert.equal(m.url, `https://site.test/product/${PID}`)
  assert.ok(m.title.includes('Premium'))
  assert.equal(buildProductMeta({ ...PRODUCT, image_url: null, images: [] }, 'https://site.test').image, 'https://site.test/og-image.jpg')
})

test('injectMeta: umumiy teglar o\'rniga mahsulot teglari (takrorlanmaydi), HTML escape, skriptlar saqlanadi', () => {
  const html = injectMeta(TEMPLATE, buildProductMeta(PRODUCT, 'https://site.test'))
  assert.equal(count(html, /<title>/g), 1)
  assert.equal(count(html, /property="og:title"/g), 1)
  assert.equal(count(html, /property="og:image"/g), 1)
  assert.ok(html.includes('content="https://cdn.test/a.jpg"'))
  assert.ok(html.includes('&quot;Premium&quot; &lt;A&gt;'), 'qo\'shtirnoq va < > escape qilinishi shart')
  assert.ok(!html.includes('"Premium" <A>'))
  assert.ok(html.includes('<script type="module" src="/assets/index-abc.js"></script>'), 'React skripti o\'zgarmasligi kerak')
  assert.ok(html.includes('product:price:amount'))
  assert.equal(escAttr(`a"b<c>&'`), 'a&quot;b&lt;c&gt;&amp;&#39;')
})

test('handler: haqiqiy mahsulot URL -> 200 + mahsulotga xos og:title/og:image', () =>
  withEnv(ENV, async () => {
    const m = mockFetch((c) => (c.url.endsWith('/index.html') ? new Response(TEMPLATE, { status: 200 }) : [PRODUCT]))
    try {
      const res = await handler(new Request(`https://site.test/product/${PID}`))
      assert.equal(res.status, 200)
      assert.match(res.headers.get('content-type'), /text\/html/)
      const html = await res.text()
      assert.ok(html.includes('og:title') && html.includes('Premium'))
      assert.ok(html.includes('content="https://cdn.test/a.jpg"'))
      assert.ok(html.includes(`https://site.test/product/${PID}`))
      const q = m.calls.find((c) => c.url.includes('/rest/v1/products'))
      assert.equal(q.headers.apikey, ENV.VITE_SUPABASE_ANON_KEY, 'faqat ommaviy anon kalit')
    } finally { m.restore() }
  }))

test('handler: ?id= (Netlify rewrite) ham ishlaydi', () =>
  withEnv(ENV, async () => {
    const m = mockFetch((c) => (c.url.endsWith('/index.html') ? new Response(TEMPLATE) : [PRODUCT]))
    try {
      const res = await handler(new Request(`https://site.test/.netlify/functions/product-meta?id=${PID}`))
      assert.ok((await res.text()).includes('Premium'))
    } finally { m.restore() }
  }))

test('handler: mavjud bo\'lmagan mahsulot -> 404 + noindex; noto\'g\'ri id bazaga so\'rov yubormaydi', () =>
  withEnv(ENV, async () => {
    const m = mockFetch((c) => (c.url.endsWith('/index.html') ? new Response(TEMPLATE) : []))
    try {
      const miss = await handler(new Request(`https://site.test/product/${PID}`))
      assert.equal(miss.status, 404)
      assert.ok((await miss.text()).includes('noindex'))
      const before = m.calls.filter((c) => c.url.includes('/rest/v1/')).length
      const bad = await handler(new Request('https://site.test/product/not-a-uuid?x=1'))
      assert.equal(bad.status, 404)
      assert.equal(m.calls.filter((c) => c.url.includes('/rest/v1/')).length, before)
    } finally { m.restore() }
  }))

test('handler: baza ishlamasa ham sayt ochiladi (umumiy HTML, 200)', () =>
  withEnv(ENV, async () => {
    const m = mockFetch((c) => (c.url.endsWith('/index.html') ? new Response(TEMPLATE) : new Response('boom', { status: 500 })))
    try {
      const res = await handler(new Request(`https://site.test/product/${PID}`))
      assert.equal(res.status, 200)
      assert.ok((await res.text()).includes('id="root"'))
    } finally { m.restore() }
  }))
