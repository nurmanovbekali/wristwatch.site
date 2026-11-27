import test from 'node:test'
import assert from 'node:assert/strict'
import { formatToken, normalizeToken, tokenFromHash } from '../../src/lib/tracking.js'

const T = '0123456789abcdef0123456789abcdef'

test('token: 32 hex qabul qilinadi, kichik harfga keltiriladi', () => {
  assert.equal(normalizeToken(T.toUpperCase()), T)
  assert.equal(normalizeToken(` ${T} `), T)
})
test('token: tire/bo\'shliq bilan formatlangan kirish ishlaydi', () => {
  assert.equal(normalizeToken(formatToken(T)), T)
  assert.equal(formatToken(T), '0123-4567-89AB-CDEF-0123-4567-89AB-CDEF')
})
test("token: noto'g'ri uzunlik/belgilar rad etiladi (8 belgili eski kod ham token EMAS)", () => {
  for (const bad of ['', null, undefined, 'abc', T.slice(1), T + 'a', 'g'.repeat(32), '11111111']) assert.equal(normalizeToken(bad), null)
})
test('token: URL fragmentidan olinadi (query dan emas)', () => {
  assert.equal(tokenFromHash(`#code=${T}`), T)
  assert.equal(tokenFromHash('#code=bad'), null)
  assert.equal(tokenFromHash(''), null)
  assert.equal(tokenFromHash(`?code=${T}`), null)
})
test('token: tasodifiy 128 bit — crypto.randomBytes(16) hex 32 belgi (server shu formatni yaratadi)', async () => {
  const { randomBytes } = await import('node:crypto')
  const a = randomBytes(16).toString('hex')
  assert.ok(normalizeToken(a))
})
