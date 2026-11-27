import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const app = readFileSync(join(ROOT, 'src/App.jsx'), 'utf8')
const toml = readFileSync(join(ROOT, 'netlify.toml'), 'utf8')

test("barcha marshrutlar App.jsx da e'lon qilingan", () => {
  const paths = [...app.matchAll(/<Route\s+path="([^"]+)"/g)].map((m) => m[1])
  for (const p of ['/', '/catalog', '/product/:id', '/about', '/contact', '/cart', '/track', '*', '/admin', '/admin/dashboard', '/admin/products', '/admin/orders', '/admin/reviews']) {
    assert.ok(paths.includes(p), `marshrut yo'q: ${p}`)
  }
})

test("har bir marshrut komponenti fayli mavjud", () => {
  const imports = [...app.matchAll(/(?:import\s+\w+\s+from|import\()\s*'(\.\/pages\/[^']+)'/g)].map((m) => m[1])
  assert.ok(imports.length >= 12)
  for (const i of imports) assert.ok(existsSync(join(ROOT, 'src', i)), `fayl yo'q: ${i}`)
})

test("netlify.toml: /product/:id server metadata funksiyasiga, SPA fallback'dan OLDIN", () => {
  const iProduct = toml.indexOf('from = "/product/:id"')
  const iCatchAll = toml.indexOf('from = "/*"')
  assert.ok(iProduct > 0 && iCatchAll > 0 && iProduct < iCatchAll)
  assert.match(toml, /to = "\/\.netlify\/functions\/product-meta\?id=:id"/)
})

test("/track indekslanmaydi: X-Robots-Tag sarlavhasi bor, sitemap'da yo'q, sahifa noindex so'raydi", () => {
  assert.match(toml, /for = "\/track\*"[\s\S]*?X-Robots-Tag = "noindex, nofollow"/)
  const sitemap = readFileSync(join(ROOT, 'netlify/functions/sitemap.mjs'), 'utf8')
  assert.ok(!/'\/track'/.test(sitemap), "sitemap /track ni o'z ichiga oladi")
  assert.match(readFileSync(join(ROOT, 'src/pages/Track.jsx'), 'utf8'), /noindex:\s*true/)
})

test('admin sahifalari noindex sarlavhasi bilan', () => {
  assert.match(toml, /for = "\/admin\*"[\s\S]*?X-Robots-Tag = "noindex, nofollow"/)
})
