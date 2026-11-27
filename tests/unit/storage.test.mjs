// Ombor tozalash xavfsizligi: boshqa mahsulot ishlatayotgan rasm HECH QACHON o'chirilmaydi.
import test from 'node:test'
import assert from 'node:assert/strict'
import { removedUrls, safeToDelete, storagePathFromUrl } from '../../src/lib/storageCleanup.js'

const SB = 'https://proj.supabase.co'
const u = (name) => `${SB}/storage/v1/object/public/products/${name}`

test('storagePathFromUrl: faqat bizning products bucket va oddiy fayl nomi', () => {
  assert.equal(storagePathFromUrl(u('a.jpg'), SB), 'a.jpg')
  assert.equal(storagePathFromUrl(u('a.jpg?v=2'), SB), 'a.jpg')
  assert.equal(storagePathFromUrl('https://other.co/storage/v1/object/public/products/a.jpg', SB), null, 'boshqa loyiha')
  assert.equal(storagePathFromUrl('https://cdn.test/a.jpg', SB), null, 'tashqi havola')
  assert.equal(storagePathFromUrl(u('../secret.jpg'), SB), null)
  assert.equal(storagePathFromUrl(u('folder/a.jpg'), SB), null)
  assert.equal(storagePathFromUrl(null, SB), null)
})

test('removedUrls: yangilanishda olib tashlanganlar', () => {
  assert.deepEqual(removedUrls(['a', 'b', 'c'], ['b']), ['a', 'c'])
  assert.deepEqual(removedUrls(undefined, undefined), [])
})

test('safeToDelete: boshqa mahsulot ishlatayotgan rasm O\'CHIRILMAYDI', () => {
  const shared = u('shared.jpg')
  const mine = u('mine.jpg')
  const res = safeToDelete([shared, mine], [[u('x.jpg'), shared], [u('y.jpg')]], SB)
  assert.deepEqual(res, [mine])
})

test('safeToDelete: bo\'sh/tashqi/begona URL lar hech qachon o\'chirilmaydi', () => {
  assert.deepEqual(safeToDelete(['https://cdn.test/a.jpg', '', null, u('../x.jpg')], [], SB), [])
})

test('safeToDelete: boshqa mahsulot yo\'q bo\'lsa o\'zining rasmlari o\'chiriladi', () => {
  assert.deepEqual(safeToDelete([u('a.jpg')], [], SB), [u('a.jpg')])
})
