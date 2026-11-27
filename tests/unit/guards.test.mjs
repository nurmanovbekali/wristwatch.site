// Manba kodi va sxema bo'yicha statik himoya tekshiruvlari (PostgreSQL bo'lmagan muhitda ham ishlaydi).
// Haqiqiy ruxsat/trigger testlari: tests/db/run.sh (lokal PostgreSQL).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = (p) => readFileSync(join(ROOT, p), 'utf8')
function walk(dir, out = []) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f)
    if (statSync(p).isDirectory()) walk(p, out)
    else out.push(p)
  }
  return out
}
const srcFiles = walk(join(ROOT, 'src')).filter((f) => /\.(jsx?|mjs)$/.test(f))
const schema = read('supabase/schema.sql')

test('frontend: service_role kaliti hech qayerda yo\'q (src, index.html, public, .env.example, vite.config)', () => {
  const targets = [...srcFiles, join(ROOT, 'index.html'), join(ROOT, 'vite.config.js'), join(ROOT, '.env.example'), ...walk(join(ROOT, 'public')).filter((f) => /\.(txt|html|js|json)$/.test(f))]
  for (const f of targets) {
    const text = readFileSync(f, 'utf8')
    assert.ok(!/SERVICE_ROLE/i.test(text.replace(/^#.*$/gm, '')), `${f}: SERVICE_ROLE topildi`)
  }
  assert.ok(!/VITE_[A-Z_]*(SERVICE|SECRET|BOT_TOKEN)/.test(read('.env.example')), 'VITE_ o\'zgaruvchisida maxfiy kalit bo\'lmasligi kerak')
})

test('frontend: claim/release RPC larni chaqirmaydi; buyurtma/sharh jadvallariga to\'g\'ridan-to\'g\'ri INSERT yo\'q', () => {
  for (const f of srcFiles) {
    const text = readFileSync(f, 'utf8')
    assert.ok(!/claim_order_notification|release_order_notification/.test(text), `${f}: claim/release`)
    assert.ok(!/from\(\s*['"]orders['"]\s*\)\s*\.insert/.test(text), `${f}: orders.insert`)
    assert.ok(!/from\(\s*['"]reviews['"]\s*\)\s*\.insert/.test(text), `${f}: reviews.insert`)
  }
})

test('frontend: buyurtma place_order RPC orqali, narx/nom/holat/vaqt yuborilmaydi', () => {
  const u = read('src/lib/utils.js')
  assert.ok(u.includes("rpc('place_order'"))
  const payload = u.slice(u.indexOf('export function submitOrder'), u.indexOf('/** Telegram xabarnomasi'))
  assert.ok(!/p_price|product_price|p_status|created_at|notified_at|product_name/.test(payload), 'mijoz narx/nom/holat/vaqt yubormasligi kerak')
})

test('sharhlar: submit_review RPC; "tasdiqlangan" belgisi faqat verified_purchase=true bo\'lganda', () => {
  const r = read('src/components/Reviews.jsx')
  assert.ok(r.includes("rpc('submit_review'") && r.includes("rpc('review_summary'"))
  assert.ok(/r\.verified_purchase\s*&&/.test(r), 'belgi verified_purchase ga bog\'liq bo\'lishi kerak')
  assert.ok(!/\.limit\(50\)[\s\S]{0,200}reduce/.test(r), 'reyting oxirgi 50 tadan hisoblanmasligi kerak')
})

test('sxema: claim/release anon va authenticated dan olib tashlangan, faqat service_role ga berilgan', () => {
  for (const fn of ['claim_order_notification(uuid)', 'release_order_notification(uuid)']) {
    assert.ok(schema.includes(`grant execute on function public.${fn} to service_role;`), fn)
    assert.ok(!new RegExp(`grant execute on function public\\.${fn.replace(/[()]/g, '\\$&')} to [^;]*(anon|authenticated)`).test(schema), `${fn}: anon/authenticated ga berilmagan bo'lishi kerak`)
  }
  assert.ok(/revoke execute on all functions in schema public from public, anon, authenticated;/.test(schema))
})

test('sxema: birinchi foydalanuvchini avtomatik admin qilish YO\'Q', () => {
  assert.ok(!/insert into public\.admins[\s\S]{0,200}from auth\.users\s+order by/i.test(schema))
  assert.ok(!/order by created_at asc limit 1/i.test(schema))
  const aa = read('supabase/add_admin.sql')
  assert.ok(aa.includes('PASTE-USER-UUID-HERE') && /raise exception/.test(aa))
})

test('sxema: buyurtma jadvaliga mijoz INSERT qila olmaydi; trigger vaqt/holat/notified_at ni majburlaydi', () => {
  assert.ok(!/create policy orders_public_insert/.test(schema))
  assert.ok(/new\.created_at := now\(\)/.test(schema) && /new\.status := 'new'/.test(schema) && /new\.notified_at := null/.test(schema))
  assert.ok(!/select count\(\*\) into recent/.test(schema), 'COUNT(*) bilan tezlik chegarasi bo\'lmasligi kerak')
})

test('SEO: /track sitemap da yo\'q, robots.txt da yopilgan, noindex sarlavhasi bor; /product/* serverga yo\'naltirilgan', () => {
  assert.ok(!read('netlify/functions/sitemap.mjs').includes("'/track'"))
  assert.ok(/Disallow:\s*\/track/.test(read('public/robots.txt')))
  const toml = read('netlify.toml')
  assert.ok(/for = "\/track\*"[\s\S]{0,120}noindex/.test(toml))
  assert.ok(toml.indexOf('/.netlify/functions/product-meta') > 0 && toml.indexOf('/.netlify/functions/product-meta') < toml.indexOf('to = "/index.html"'), 'product-meta qoidasi "/*" dan oldin turishi kerak')
  assert.ok(/noindex/.test(read('src/pages/Track.jsx')))
})

test('loyiha: kerakli fayllar mavjud (rollback, add_admin, DB testlar)', () => {
  for (const p of ['supabase/rollback_v1_4.sql', 'supabase/rollback/schema_v1.3.sql', 'supabase/add_admin.sql', 'tests/db/run.sh', 'tests/db/security.test.sql']) assert.ok(existsSync(join(ROOT, p)), p)
})
