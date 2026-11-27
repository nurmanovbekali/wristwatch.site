# WristWatch.uz — sayt (v1.4, production hardening)

Katalog, savat, buyurtma (Telegram'ga xabar), buyurtmani kuzatish, sharhlar, admin panel, 3 til (UZ / RU / EN).
**React + Vite + Tailwind** · baza: **Supabase** · hosting: **Netlify**

| Kim uchun | Havola |
|---|---|
| Mijozlar | `https://SAYTINGIZ.netlify.app/` |
| Admin | `https://SAYTINGIZ.netlify.app/admin` |

## 0. Tayyor deploy zip (sudrab tashlash uchun)
`wristwatch-uz-NETLIFY-DEPLOY.zip` allaqachon QURILGAN: ichida `index.html`, `assets/`, `netlify/functions/` va `config.js` bor.
1. `config.js` ni Bloknotda oching, Supabase **Project URL** va **anon public** kalitni yozing (ikkalasi ommaviy; maxfiy kalitni YOZMANG).
2. Supabase SQL Editor: `supabase/schema.sql` → Run, so'ng `supabase/add_admin.sql` (UUID bilan).
3. Papkani yoki zip'ni https://app.netlify.com/drop ga tashlang. Netlify > Environment variables ni to'ldiring (pastdagi jadval) va qayta joylang.
4. Netlify > Functions: `notify-order`, `notify-pending`, `product-meta`, `sitemap`, `telegram-webhook` ko'rinishi kerak.
`notify-pending` har 5 daqiqada bazada turib qolgan (Telegramga ketmagan) buyurtmalarni qayta yuboradi (rejali funksiya).
Havola ulashilganda rasm chiqishi uchun domen `index.html` ichiga qurish paytida yozilgan (`SITE_URL`). Boshqa domen bo'lsa: `SITE_URL=https://domeningiz npm run build`.

## ⚠️ Manba zip'ni (shu loyiha) to'g'ridan-to'g'ri tashlab bo'lmaydi
Sayt Vite bilan **quriladi** (build). Netlify'ga zip yoki shu papkani sudrab tashlasangiz, u hech narsa qurmaydi va sayt ochilmaydi. Quyidagi uch yo'ldan **bittasini** tanlang.

## 1-qadam — Supabase (bir marta; yangilanganda ham qayta Run qiling)
1. **SQL Editor** → `supabase/schema.sql` dagi **hamma matnni** joylashtiring → **Run**. Xato bermasligi kerak. Qayta-qayta ishga tushirish xavfsiz (ma'lumotlar o'chmaydi). v1.3 bazasi ustidan ham ishlaydi (migratsiya: eski buyurtma, sharh va adminlar saqlanadi).
   ⚠️ **Avval Supabase'da zaxira oling** (Database → Backups) — 5-bo'limdagi "Migratsiya va orqaga qaytarish"ga qarang.
2. **Authentication → Users → Add user**: o'zingizning email va parolingiz ("Auto Confirm User" ni yoqing). Foydalanuvchi **UUID** sini (User UID) nusxalang.
3. **Admin avtomatik tayinlanmaydi** (eng birinchi foydalanuvchi ham). `supabase/add_admin.sql` ni oching, `PASTE-USER-UUID-HERE` o'rniga UUID ni qo'ying → **Run**. UUID almashtirilmasa yoki bunday foydalanuvchi bo'lmasa, skript xato bilan to'xtaydi. Mavjud (v1.3 dagi) adminlar o'zgarmaydi.
4. **Authentication → Sign In / Providers** da **"Allow new users to sign up"** ni **o'chiring**.
5. (Ixtiyoriy) namuna soatlar: `supabase/sample_products.sql`.

## 2-qadam — Netlify'ga joylash (3 yo'ldan biri)

### A) GitHub orqali (eng ishonchli, tavsiya etiladi)
1. Zip'ni oching, `wristwatch-uz` papkasi ichidagi **fayllarni** GitHub repozitoriyga yuklang (papkaning o'zini emas, ichini — `package.json` repozitoriy ildizida bo'lsin).
2. Netlify → **Add new site → Import from Git** → repozitoriyni tanlang. Sozlamalar `netlify.toml` dan avtomatik olinadi.
3. **Environment variables** (Project configuration) — to'liq ro'yxat "Netlify o'zgaruvchilari" bo'limida.
4. **Deploys → Trigger deploy → Deploy project without cache**.

### B) Kompyuterda qurib, papkani sudrab tashlash (GitHub'siz)
1. Kompyuteringizga [Node.js 20](https://nodejs.org) o'rnating.
2. `.env.example` dan nusxa oling → nomini `.env` qiling → ikkita Supabase qiymatini yozing.
3. Windows: `BUILD.bat` ni ikki marta bosing. Mac/Linux: `./BUILD.sh`. Natijada `deploy` papkasi hosil bo'ladi.
4. Netlify → **Add new site → Deploy manually** → `deploy` papkasini sudrab tashlang.
5. Netlify'da **Environment variables** ni kiriting (pastdagi ro'yxat) va saytni qayta joylang.
6. **Tekshiring:** `https://SAYTINGIZ.netlify.app/.netlify/functions/notify-order` ochilsa `{"ok":true}` chiqishi kerak. Agar "Not Found" chiqsa — sudrab tashlash usuli funksiyani joylamagan; **A** yoki **C** yo'lidan foydalaning.

### C) Netlify CLI (GitHub'siz, funksiya bilan)
```
npm ci
npx netlify-cli login
npx netlify-cli deploy --build --prod
```

## Netlify o'zgaruvchilari
| O'zgaruvchi | Majburiy | Izoh |
|---|---|---|
| `VITE_SUPABASE_URL` | ha | Supabase loyiha URL (ommaviy) |
| `VITE_SUPABASE_ANON_KEY` | ha | **anon** (ommaviy) kalit. Frontend va product-meta/sitemap funksiyalari shuni ishlatadi |
| `SUPABASE_SERVICE_ROLE_KEY` | ha | **MAXFIY** `service_role` kaliti. `claim/release_order_notification` endi FAQAT shu kalit bilan chaqiriladi. **Hech qachon `VITE_` bilan boshlamang**, GitHub'ga yoki frontendga yozmang |
| `TELEGRAM_BOT_TOKEN` | ha | Bot tokeni (faqat server) |
| `TELEGRAM_CHAT_ID` | ha | Xabar boradigan chat(lar), vergul bilan |
| `TELEGRAM_WEBHOOK_SECRET` | tugmalar uchun | Uzun tasodifiy matn (harf, raqam, `_`, `-`) |
| `TELEGRAM_ALLOWED_USER_IDS` | tugmalar uchun | Holatni o'zgartirishga **ruxsat berilgan Telegram user ID lar** (vergul bilan). Bo'sh bo'lsa tugmalar umuman chiqmaydi va webhook hech kimga ruxsat bermaydi |
| `DIAGNOSTICS_SECRET` | yo'q | Ixtiyoriy, kamida 16 belgi. Faqat `x-diagnostics-secret` **sarlavhasida** qabul qilinadi (URL orqali emas) |
| `VITE_PLAUSIBLE_DOMAIN` | yo'q | Cookie'siz analitika |

Tashqi (build'dan keyingi) o'zgaruvchilarni o'zgartirgach, **qayta joylang** (Trigger deploy).

## 3-qadam — Telegram'ni tekshirish
1. Xabarni qabul qiladigan hisobdan botga (`@wristwatchuz_bot`) kirib **/start** bosing.
2. Oddiy so'rov (`.../.netlify/functions/notify-order`) endi faqat `{"ok":true}` qaytaradi — **hech qanday sozlama, chat yoki bot ma'lumoti ochiq emas**.
   To'liq diagnostika uchun: **Admin panel → chap menyuda "Tizim diagnostikasi"** (admin sessiyasi bilan tekshiriladi) **yoki** serverdan:
   `curl -H "x-diagnostics-secret: <DIAGNOSTICS_SECRET>" "https://SAYTINGIZ/.netlify/functions/notify-order?check=1"`.
   Kutilgan: `database_ready: true`, `service_role_key_set: true`, `chat_reachable: true`. Chat ID lar maskalangan, bot nomi va kalitlar ko'rsatilmaydi.
   `database_ready: false` bo'lsa — `SUPABASE_SERVICE_ROLE_KEY` va 1-qadamdagi SQL ni tekshiring.
3. Saytdan sinov buyurtma bering — Telegram'ga xabar kelishi va `/admin → Buyurtmalar` da ko'rinishi kerak.

Chat ID topish: botga /start yozing, so'ng `https://api.telegram.org/bot<TOKEN>/getUpdates` ni oching, `"chat":{"id": ...}`. Shaxsiy user ID: `"from":{"id": ...}` (yoki @userinfobot).

## Qo'shimcha imkoniyatlar (ixtiyoriy sozlash)

**Savat va bir nechta soat.** Savat mijozning brauzerida (localStorage) saqlanadi, lekin har safar Supabase'dan **joriy** narx va mavjudlik qayta yuklanadi. Narx, nom va jami **bazada** hisoblanadi (brauzerdan faqat mahsulot ID va soni boradi). Takroriy qatorlar birlashtiriladi; bitta mahsulotdan ko'pi bilan 10 ta; sotuvda yo'q soat bilan buyurtma bazada to'xtatiladi. Buyurtma tasdig'idagi jami va qatorlar server javobidan olinadi.

**Buyurtmani kuzatish (`/track`).** Buyurtma berilgach mijozga **32 belgili tasodifiy kuzatish kodi** (128 bit, bazada faqat SHA-256 hash) bir marta ko'rsatiladi; mijoz uni saqlab qo'yishi kerak. Kuzatish: kod + telefon. Faqat holat, sana, jami va soat nomlari ko'rinadi — manzil, izoh, ism **ko'rsatilmaydi**. Urinishlar bazada hisoblanadi (telefon, IP va umumiy chegara). Eski (v1.3) buyurtmalar 8 belgili raqam bilan kuzatiladi, lekin qattiqroq chegara bilan (telefonga soatiga 5). Sahifa qidiruvdan yopilgan (`noindex`, `robots.txt`, sitemap'da yo'q).

**Sharhlar.** Mijoz mahsulot sahifasida sharh yozadi → `Kutilmoqda` → **Admin → Sharhlar** da tasdiqlaysiz → saytda ko'rinadi. **"Tasdiqlangan xarid" belgisi** faqat mijoz kuzatish kodi + telefonni kiritgan, buyurtma **«Bajarildi»** holatida bo'lgan va unda shu soat bo'lgan taqdirda qo'yiladi (bir buyurtmadagi bir soatga bitta sharh). Boshqa sharhlar belgisiz chiqadi va xaridi tekshirilmagani ko'rsatiladi. Reyting va soni **barcha** tasdiqlangan sharhlardan hisoblanadi (ro'yxat oxirgi 50 tani ko'rsatadi, lekin o'rtacha ularga bog'liq emas). Spamga qarshi cheklovlar bazada (mahsulotga 10 daqiqada 5 ta, IP ga 10 ta, butun saytga 20 ta).

**Chegirma.** Admin → Mahsulotlar → "Eski narx" maydoniga hozirgi narxdan katta qiymat yozing: saytda chizilgan eski narx va `-20%` belgisi chiqadi.

**Sitemap.** `https://SAYTINGIZ/sitemap.xml` mahsulotlardan avtomatik yasaladi. [Google Search Console](https://search.google.com/search-console) ga saytingizni qo'shib, shu manzilni yuboring. (Funksiyalar joylanmagan bo'lsa, sitemap ishlamaydi.)

**Telegram tugmalari (Jarayonda / Bajarildi / Bekor).** Buyurtma xabari ostida tugmalar chiqadi, bosganda holat bazada o'zgaradi. Bir martalik sozlash:
1. Netlify env: `TELEGRAM_WEBHOOK_SECRET`, `TELEGRAM_ALLOWED_USER_IDS`, `SUPABASE_SERVICE_ROLE_KEY` (yuqoridagi jadval).
2. Brauzerda bir marta oching (TOKEN va SECRET ni almashtiring):
   `https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://SAYTINGIZ/.netlify/functions/telegram-webhook&secret_token=<SECRET>`
3. Saytni qayta joylang. Tekshiruv: admin diagnostikasida `telegram_buttons_enabled: true`.

Webhook **beshta** narsani tekshiradi: maxfiy sarlavha, chat ID (`TELEGRAM_CHAT_ID`), tugmani bosgan odamning **shaxsiy user ID si** (`TELEGRAM_ALLOWED_USER_IDS`; guruh a'zosi bo'lish yetarli emas, botlar rad etiladi), callback formati va buyurtmaning bazada mavjudligi. Sozlanmasa — hech kimga ruxsat yo'q.

**Analitika (cookie'siz).** [plausible.io](https://plausible.io) da hisob oching va Netlify env ga `VITE_PLAUSIBLE_DOMAIN=saytingiz.uz` yozing. Sozlanmasa, hech narsa yuklanmaydi.

**Onlayn to'lov (Payme / Click) — hali yo'q.** Bu uchun Payme/Click bilan shartnoma va merchant kalitlari kerak. Ularsiz ulab bo'lmaydi va soxta "to'lov" tugmasi qo'yish noto'g'ri bo'lardi. Kalitlar bo'lgach qo'shish mumkin; hozircha to'lovni operator telefon orqali kelishadi.

## Admin panel
- **Statistika** — buyurtmalar, tushum (bajarilganlardan), 14 kunlik grafik, top mahsulotlar, hududlar.
- **Mahsulotlar** — qo'shish/tahrirlash/o'chirish/**nusxa**, **bir nechta rasm yuklash** (birinchisi asosiy; avtomatik kichraytiriladi), "sotuvda yo'q", "bosh sahifada ko'rsatish".
  **Xususiyatlar** (brend, mexanizm, korpus, kamar, suv o'tkazmasligi, o'lcham, kafolat) — har bir soat uchun **o'zingiz haqiqiy ma'lumotni** kiritasiz; bo'sh qoldirilganlar saytda ko'rinmaydi.
- **Sharhlar** — tasdiqlash / rad etish / o'chirish.
- **Buyurtmalar** — mijoz, telefon, viloyat, manzil, izoh; holat: Yangi → Jarayonda → Bajarildi / Bekor; CSV yuklab olish.

Yangi admin qo'shish: foydalanuvchini Authentication → Users orqali yarating, UUID sini nusxalang va `supabase/add_admin.sql` ga qo'yib Run qiling (avtomatik tayinlash yo'q).

## Matnlarni o'zgartirish
Saytdagi barcha matnlar `src/i18n/locales/` ichida (`uz.json`, `ru.json`, `en.json`). Telefon va ijtimoiy tarmoq havolalari `src/lib/config.js` da.
**Diqqat:** saytga faqat tasdiqlangan ma'lumot yozing (masalan, "Swiss made", kafolat muddati, suv o'tkazmasligi) — buni har bir soat uchun admin paneldagi "Xususiyatlar"da kiriting.

## Xavfsizlik
- Bot tokeni va `service_role` kaliti faqat serverda (Netlify funksiyasi) — mijoz brauzeriga chiqmaydi. Frontend faqat ommaviy anon kalitni biladi.
- `claim_order_notification` va `release_order_notification` (SECURITY DEFINER, mijoz ma'lumotini qaytaradi) **faqat `service_role`** ga ochiq; `public`, `anon`, `authenticated` dan olib tashlangan. Sxemaning oxirida barcha funksiyalardan ruxsat olinib, faqat kerakligi qaytariladi (yangi funksiya tasodifan ochiq qolmaydi).
- Mijoz `orders` jadvaliga **umuman yoza olmaydi** (INSERT huquqi yo'q): buyurtma faqat `place_order()` RPC orqali. Trigger vaqt (`now()`), holat (`new`), `notified_at` ni majburlaydi; nom va narx bazadan; mahsulot ID majburiy va mavjud bo'lishi shart; sotuvda yo'q rad etiladi; son 1–10; takroriy qatorlar birlashtiriladi.
- Tezlik chegaralari bazadagi atomik hisoblagich (`rate_limits`, `INSERT … ON CONFLICT DO UPDATE`) bilan: telefon 10 daqiqada 3 ta, IP 20 ta, butun sayt 40 ta buyurtma. Parallel so'rovlarda ham aniq ishlashi testda tekshirilgan (12 ta bir vaqtdagi so'rov → aynan 3 ta qabul).
- Telegram xabari **bir marta**: atomik `claim` (parallel 12 ta chaqiruv → 1 ta xabar). Funksiya faqat o'z saytingizdan kelgan so'rovlarni qabul qiladi.
- Diagnostika (`?check=1`) faqat admin sessiyasi (JWT, `is_admin()` bilan tekshiriladi) yoki `DIAGNOSTICS_SECRET` sarlavhasi bilan; ommaga chat ID, bot, ichki xato qaytmaydi.
- Mahsulot, buyurtma va rasmlarni faqat `admins` jadvalidagi foydalanuvchi o'zgartira oladi. Rasm ombori faqat JPG/PNG/WebP (5 MB gacha). Admin rasmni o'chirganda ombordan fayl **faqat boshqa hech bir mahsulot unga havola qilmasa** o'chiriladi.
- Admin kirishi: 5 ta noto'g'ri urinishdan keyin 5 daqiqa bloklanadi; 30 daqiqa faolsizlikda avtomatik chiqiladi.
- Brauzer himoyasi: `Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`; admin va `/track` qidiruvdan yashirilgan.
- Agar saytda biror narsa (rasm, video, buyurtma) ko'rinmay qolsa, `netlify.toml` dagi `Content-Security-Policy` qatorini vaqtincha o'chirib, sababni aniqlang.

## Ijtimoiy tarmoqda ulashish (Open Graph)
`/product/:id` so'rovi `netlify/functions/product-meta.mjs` ga yo'naltiriladi (`netlify.toml`, `/*` qoidasidan oldin). U `index.html` shablonini oladi va `<head>` ga mahsulotning nomi, tavsifi, birinchi rasmi, narxi va kanonik URL ini qo'shadi — Telegram, WhatsApp va Facebook crawlerlari JavaScript ishlatmasdan shuni o'qiydi. Brauzerda React odatdagidek yuklanadi. Mahsulot topilmasa — 404 + `noindex`; baza ishlamasa — sayt baribir ochiladi. Tekshirish: haqiqiy mahsulot URL ini `curl -A "TelegramBot" https://SAYTINGIZ/product/<ID>` bilan oching va `og:title`/`og:image` ni ko'ring (yoki Facebook Sharing Debugger).

## Testlar
```
npm run test:unit    # Node, tarmoq va paketlarsiz: funksiyalar, savat, tarjimalar, marshrutlar, galereya, ombor, Telegram, kuzatish
npm run test:db      # lokal vaqtinchalik PostgreSQL 14+ da: RPC ruxsatlari, trigger, tezlik chegaralari, parallel, migratsiya, rollback
```
`test:db` **haqiqiy Supabase'ga ulanmaydi**: u o'zining vaqtinchalik PostgreSQL klasterini yaratadi va Supabase'ning minimal taqlidini (`tests/db/stub.sql`: `auth`, `storage`, `anon/authenticated/service_role` rollari) ishlatadi. Haqiqiy Supabase'da bir marta qo'lda sinov buyurtma bering (FINAL_REPORT.md dagi "Joylangandan keyingi tekshiruv" ro'yxati).

## Migratsiya va orqaga qaytarish
1. Supabase → Database → Backups: zaxira oling.
2. Staging loyihada `supabase/schema.sql` ni Run qiling, so'ng ishlab turgan bazada.
3. Netlify o'zgaruvchilarini kiriting va **frontend + funksiyalarni birga** joylang (eski frontend jadvalga INSERT qilmoqchi bo'ladi — bu endi yopiq, shuning uchun sxema va kodni ketma-ket joylang).
4. Orqaga qaytarish: Netlify'da oldingi deploy'ni tiklang, so'ng `supabase/rollback_v1_4.sql` ni Run qiling. ⚠️ U v1.3 zaifliklarini (claim anon'ga ochiladi, 8 belgili kod) qaytaradi — faqat vaqtincha. Ma'lumot o'chirilmaydi; keyin schema.sql ni qayta Run qilib v4 ga qaytiladi (bu ketma-ketlik `test:db` da tekshirilgan).

## v1.4 da nimalar o'zgardi (production hardening; dizayn o'zgarmadi)
- claim/release RPC faqat `service_role`; `notify-order` service kaliti bilan; diagnostika himoyalangan.
- Birinchi foydalanuvchini avtomatik admin qilish olib tashlandi; `supabase/add_admin.sql` (UUID bo'yicha).
- Buyurtma kuzatish: 128 bitli tasodifiy token (hash), telefon + token, bazada tezlik chegarasi, minimal ma'lumot.
- Buyurtma faqat `place_order()` orqali; server narx, nom, vaqt, holatni belgilaydi; atomik tezlik chegaralari.
- Telegram tugmalari: `TELEGRAM_ALLOWED_USER_IDS` ro'yxati.
- Sharhlar: haqiqiy "Tasdiqlangan xarid" belgisi, to'g'ri umumiy reyting, bazada spamga qarshi himoya.
- Galereya: to'liq ko'rinish, to'liq ekran, zoom, alt matn; ombor tozalash xavfsiz.
- Bosh sahifada faqat tanlangan va sotuvdagi soatlar.
- Server tomonidagi Open Graph (`/product/:id`); `/track` indekslanmaydi.
- Testlar va rollback skripti.

## v1.3 da nimalar o'zgardi
- Savat va bir nechta soatli buyurtma (narxlar serverda qayta hisoblanadi).
- Buyurtmani kuzatish sahifasi `/track`.
- Moderatsiyali sharhlar + Google uchun reyting ma'lumoti.
- Chegirma (eski narx, `-%` belgisi).
- Avtomatik `sitemap.xml`.
- Telegram tugmalari orqali buyurtma holatini o'zgartirish (ixtiyoriy).
- Cookie'siz analitika (ixtiyoriy).
- ⚠️ `supabase/schema.sql` ni **albatta qayta Run qiling** (yangi jadval va funksiyalar bor).

## v1.2 da nimalar o'zgardi
- **Sevimlilar:** har bir soat kartasi va sahifasida yurakcha, navbarda sevimlilar soni, katalogda "Sevimlilar" filtri (faqat mijozning brauzerida saqlanadi).
- **Bosh sahifa:** "Qanday buyurtma beriladi" (3 qadam) va "Ko'p so'raladigan savollar" bo'limi (3 tilda). Javoblar faqat saytning haqiqiy jarayonini tasvirlaydi; yetkazib berish narxi, muddati yoki kafolat shartlarini o'zingiz aniqlashtirib `src/i18n/locales/` ga yozishingiz mumkin.
- **Xavfsizlik:** yuqoridagi ro'yxatdagi yangi himoyalar (CSP, HSTS, origin tekshiruvi, admin bloklash va avto-chiqish, bazada qo'shimcha tekshiruvlar).

## v1.1 da nimalar o'zgardi
- **Xavfsizlik:** Telegram xabarini soxtalashtirish yopildi; zaxira spam himoyasi; admin avtomatik tayinlash xatari bartaraf etildi; rasm ombori cheklovlari.
- **Mahsulot sahifasi:** bir nechta rasm (galereya, surish), "Ulashish", telefon uchun pastdagi "Buyurtma berish" paneli, Google uchun mahsulot ma'lumoti (narx, mavjudligi).
- **Katalog:** kategoriyalar 3 tilda, brend bo'yicha filtr.
- **Umumiy:** har sahifaga o'z sarlavhasi va tavsifi, doim ko'rinadigan "Telegramda yozing" tugmasi, qulaylik (aria) tuzatishlari.
- **Tezlik:** kirish videolari yengillashtirildi (6,3 MB → 1,7 MB, sifat deyarli o'zgarmagan).

## Tuzilishi
```
src/pages/           Bosh sahifa, Katalog, Mahsulot, Biz haqimizda, Aloqa, 404
src/pages/admin/     Login, Statistika, Mahsulotlar, Buyurtmalar, Sharhlar
src/components/      Kirish, parda animatsiyasi, jonli soat, scroll-animatsiya, galereya, Telegram tugmasi
src/i18n/locales/    uz.json · ru.json · en.json
netlify/functions/   notify-order.mjs · telegram-webhook.mjs · product-meta.mjs · sitemap.mjs
netlify/lib/         common · telegram-auth · diagnostics-auth · product-meta (server yordamchilari)
supabase/            schema.sql · add_admin.sql · rollback_v1_4.sql · rollback/schema_v1.3.sql · sample_products.sql
tests/               unit/ (Node) · db/ (lokal PostgreSQL)
public/              intro.mp4 / intro-m.mp4 (kirish) · seq/ (scroll-animatsiya kadrlari) · og-image.jpg · logo
```
Lokal: `npm ci` → `cp .env.example .env` → `npm run dev`.
