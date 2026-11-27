import test from 'node:test'
import assert from 'node:assert/strict'
import { altFor, galleryOf } from '../../src/lib/gallery.js'
import { removedUrls, safeToDelete, storagePathFromUrl } from '../../src/lib/storageCleanup.js'

const BASE = 'https://proj.supabase.co'
const u = (n) => `${BASE}/storage/v1/object/public/products/${n}.jpg`

test('galereya: asosiy rasm birinchi, takrorlanmaydi, bo\'shlar tashlanadi', () => {
  assert.deepEqual(galleryOf({ image_url: u('a'), images: [u('b'), u('a'), '', null, u('c')] }), [u('a'), u('b'), u('c')])
  assert.deepEqual(galleryOf({ image_url: null, images: [u('b')] }), [u('b')])
  assert.deepEqual(galleryOf({}), [])
  assert.deepEqual(galleryOf(null), [])
})
test('galereya: ko\'p rasmli mahsulotda tartib saqlanadi (bir nechta rasm yo\'qolmaydi)', () => {
  const imgs = [1, 2, 3, 4, 5].map((n) => u(`i${n}`))
  assert.deepEqual(galleryOf({ image_url: imgs[0], images: imgs }), imgs)
})
test('alt matn: raqam bilan, bitta rasmda faqat nom', () => {
  assert.equal(altFor('Casio', 1, 3), 'Casio — 2 / 3')
  assert.equal(altFor('Casio', 0, 1), 'Casio')
})

test('ombor: URL dan yo\'l olinadi, begona/xavfli URL lar rad etiladi', () => {
  assert.equal(storagePathFromUrl(u('abc'), BASE), 'abc.jpg')
  assert.equal(storagePathFromUrl('https://evil.test/storage/v1/object/public/products/abc.jpg', BASE), null)
  assert.equal(storagePathFromUrl('https://cdn.example/photo.jpg', BASE), null)
  assert.equal(storagePathFromUrl(`${BASE}/storage/v1/object/public/products/../secret.jpg`, BASE), null)
  assert.equal(storagePathFromUrl(`${BASE}/storage/v1/object/public/products/dir/abc.jpg`, BASE), null)
  assert.equal(storagePathFromUrl(`${BASE}/storage/v1/object/public/other/abc.jpg`, BASE), null)
})
test('ombor: olib tashlangan rasmlar aniqlanadi', () => {
  assert.deepEqual(removedUrls([u('a'), u('b'), u('c')], [u('a')]), [u('b'), u('c')])
})
test('ombor: BOSHQA mahsulot ishlatayotgan rasm HECH QACHON o\'chirilmaydi', () => {
  const candidates = [u('shared'), u('mine')]
  const others = [[u('shared'), u('x')], [u('y')]]
  assert.deepEqual(safeToDelete(candidates, others, BASE), [u('mine')])
})
test("ombor: boshqa mahsulotning ASOSIY (image_url) rasmi ham himoyalangan", () => {
  const others = [galleryOf({ image_url: u('shared'), images: [] })]
  assert.deepEqual(safeToDelete([u('shared')], others, BASE), [])
})
test("ombor: bizning bucket'imizda bo'lmagan (tashqi) URL lar o'chirilmaydi", () => {
  assert.deepEqual(safeToDelete(['https://cdn.example/a.jpg'], [], BASE), [])
})
