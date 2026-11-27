import test from 'node:test'
import assert from 'node:assert/strict'
import { selectFeatured } from '../../src/lib/featured.js'

const P = (id, o = {}) => ({ id, price: 100, in_stock: true, featured: false, created_at: `2026-01-0${id}`, ...o })

test('tanlangan va sotuvdagi soatlar ko\'rsatiladi; fallback ishlamaydi', () => {
  const r = selectFeatured([P(1), P(2, { featured: true }), P(3, { featured: true })])
  assert.deepEqual(r.items.map((p) => p.id), [3, 2])
  assert.equal(r.isFallback, false)
})

test('tugagan tanlangan soat HECH QACHON ko\'rsatilmaydi (in_stock=false)', () => {
  const r = selectFeatured([P(1, { featured: true, in_stock: false }), P(2, { featured: true })])
  assert.deepEqual(r.items.map((p) => p.id), [2])
})

test('in_stock = null (eski qator) sotuvda deb hisoblanadi; narxi 0 emas', () => {
  assert.equal(selectFeatured([P(1, { featured: true, in_stock: null })]).items.length, 1)
  assert.equal(selectFeatured([P(1, { featured: true, price: 0 })]).items.filter((p) => p.featured).length, 0)
})

test('hech bir to\'g\'ri tanlangan soat yo\'q -> zaxira: faqat sotuvdagi eng yangilar', () => {
  const r = selectFeatured([P(1, { featured: true, in_stock: false }), P(2, { in_stock: false }), P(3), P(4)])
  assert.equal(r.isFallback, true)
  assert.deepEqual(r.items.map((p) => p.id), [4, 3])
})

test('hammasi tugagan -> bo\'sh (bo\'lim ko\'rsatilmaydi), tasodifiy tugagan soat emas', () => {
  assert.deepEqual(selectFeatured([P(1, { in_stock: false }), P(2, { featured: true, in_stock: false })]).items, [])
  assert.deepEqual(selectFeatured(null).items, [])
})

test('limit 4', () => {
  const rows = [1, 2, 3, 4, 5, 6].map((i) => P(i, { featured: true }))
  assert.equal(selectFeatured(rows, 4).items.length, 4)
})
