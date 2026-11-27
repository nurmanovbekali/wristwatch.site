import test from 'node:test'
import assert from 'node:assert/strict'
import { aggregateLines, buildCart, MAX_QTY } from '../../src/lib/cartMath.js'

const A = 'aaaaaaaa-0000-4000-8000-000000000001'
const B = 'aaaaaaaa-0000-4000-8000-000000000002'
const C = 'aaaaaaaa-0000-4000-8000-000000000003'
const products = {
  [A]: { id: A, price: 1000000, in_stock: true },
  [B]: { id: B, price: 500000, in_stock: true },
  [C]: { id: C, price: 700000, in_stock: false },
}

test('savat: takroriy qatorlar birlashtiriladi', () => {
  assert.deepEqual(aggregateLines([{ id: A, qty: 2 }, { id: B, qty: 1 }, { id: A, qty: 3 }]), [{ id: A, qty: 5 }, { id: B, qty: 1 }])
})

test('savat: son 1..10 oralig\'ida', () => {
  assert.equal(aggregateLines([{ id: A, qty: 99 }])[0].qty, MAX_QTY)
  assert.equal(aggregateLines([{ id: A, qty: -3 }])[0].qty, 1)
  assert.equal(aggregateLines([{ id: A, qty: 'abc' }])[0].qty, 1)
  assert.equal(aggregateLines([{ id: A, qty: 6 }, { id: A, qty: 6 }])[0].qty, MAX_QTY)
})

test('savat: jami joriy narxlardan hisoblanadi', () => {
  const c = buildCart([{ id: A, qty: 2 }, { id: B, qty: 1 }], products)
  assert.equal(c.total, 2500000)
  assert.equal(c.orderable, true)
})

test('savat: narx o\'zgarsa jami ham o\'zgaradi (localStorage dagi eski narxga ishonilmaydi)', () => {
  const lines = [{ id: A, qty: 1, price: 1 }]
  assert.equal(buildCart(lines, products).total, 1000000)
  assert.equal(buildCart(lines, { ...products, [A]: { ...products[A], price: 1200000 } }).total, 1200000)
})

test('savat: sotuvda yo\'q mahsulot bilan buyurtma berib bo\'lmaydi', () => {
  const c = buildCart([{ id: A, qty: 1 }, { id: C, qty: 1 }], products)
  assert.equal(c.orderable, false)
  assert.equal(c.unavailable.length, 1)
  assert.equal(c.unavailable[0].product.id, C)
})

test('savat: narxi 0 mahsulot mavjud emas deb hisoblanadi', () => {
  assert.equal(buildCart([{ id: A, qty: 1 }], { [A]: { id: A, price: 0, in_stock: true } }).orderable, false)
})

test('savat: katalogdan o\'chirilgan mahsulot missingIds ga tushadi, bo\'sh savat buyurtma berilmaydi', () => {
  const c = buildCart([{ id: 'zzzzzzzz-0000-4000-8000-000000000009', qty: 1 }], products)
  assert.deepEqual(c.missingIds, ['zzzzzzzz-0000-4000-8000-000000000009'])
  assert.equal(c.orderable, false)
})

test('savat: nosoz kirish xato bermaydi', () => {
  assert.deepEqual(aggregateLines(null), [])
  assert.deepEqual(aggregateLines([null, {}, { id: 5 }]), [])
})
