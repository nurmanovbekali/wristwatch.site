import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const load = (l) => JSON.parse(readFileSync(join(ROOT, 'src/i18n/locales', `${l}.json`), 'utf8'))
const LANGS = ['uz', 'ru', 'en']
const data = Object.fromEntries(LANGS.map((l) => [l, load(l)]))

function flatten(obj, prefix = '') {
  const out = {}
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k
    if (v && typeof v === 'object') Object.assign(out, flatten(v, key))
    else out[key] = v
  }
  return out
}
const flat = Object.fromEntries(LANGS.map((l) => [l, flatten(data[l])]))

test('tarjimalar: uz/ru/en kalitlari bir xil', () => {
  const base = Object.keys(flat.uz).sort()
  for (const l of ['ru', 'en']) {
    const keys = Object.keys(flat[l]).sort()
    assert.deepEqual(base.filter((k) => !keys.includes(k)), [], `${l} da yetishmayotgan kalitlar`)
    assert.deepEqual(keys.filter((k) => !base.includes(k)), [], `${l} da ortiqcha kalitlar`)
  }
})

test("tarjimalar: bo'sh qiymat yo'q", () => {
  for (const l of LANGS) {
    const empty = Object.entries(flat[l]).filter(([, v]) => typeof v !== 'string' || v.trim() === '')
    assert.deepEqual(empty, [], `${l}: bo'sh qiymatlar`)
  }
})

test("tarjimalar: {placeholder} lar uch tilda bir xil", () => {
  const ph = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join(',')
  for (const key of Object.keys(flat.uz)) {
    assert.equal(ph(flat.ru[key]), ph(flat.uz[key]), `ru: ${key}`)
    assert.equal(ph(flat.en[key]), ph(flat.uz[key]), `en: ${key}`)
  }
})

function walk(dir, out = []) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (/\.(jsx?|mjs)$/.test(f)) out.push(p)
  }
  return out
}

test("kodda ishlatilgan har bir t('kalit') uch tilda mavjud", () => {
  const files = walk(join(ROOT, 'src'))
  const used = new Map()
  for (const f of files) {
    const src = readFileSync(f, 'utf8')
    for (const m of src.matchAll(/\bt\(\s*'([a-z0-9_]+(?:\.[a-z0-9_]+)+)'/gi)) {
      if (!used.has(m[1])) used.set(m[1], f)
    }
  }
  assert.ok(used.size > 50, 'kalitlar topilmadi (regex buzilgan?)')
  const missing = []
  for (const [key, file] of used) for (const l of LANGS) if (!(key in flat[l]) && !Object.keys(flat[l]).some((k) => k.startsWith(key + '.'))) missing.push(`${l}:${key} (${file.replace(ROOT, '')})`)
  assert.deepEqual(missing, [])
})

test("dinamik kalitlar: track.status_*, reviews.err_* uch tilda bor", () => {
  const need = [
    ...['new', 'processing', 'done', 'cancelled'].map((s) => `track.status_${s}`),
    ...['order_not_completed', 'purchase_not_verified', 'already_reviewed', 'rate_limited', 'verify'].map((s) => `reviews.err_${s}`),
  ]
  for (const l of LANGS) for (const k of need) assert.ok(k in flat[l], `${l}:${k}`)
})
