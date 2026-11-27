-- =====================================================================
--  v1.3 -> v4 MIGRATSIYA testi. run.sh avval stub.sql + supabase/rollback/schema_v1.3.sql ni yuklaydi,
--  seed_v13 bo'limi (pastda, 1-qism) eski ma'lumotni yozadi, so'ng schema.sql (v4) ikki marta ishga tushiriladi.
--  Bu fayl 2-qism: v4 dan keyingi tekshiruvlar.
-- =====================================================================
\set ON_ERROR_STOP on
\i helpers.sql

-- v4 dan keyin mavjud adminlar saqlangan bo'lishi kerak
select t.eq('migratsiya: mavjud admin saqlangan', (select count(*)::text from public.admins where user_id = '00000000-0000-4000-8000-0000000000a1'), '1');
select t.eq('migratsiya: boshqa foydalanuvchi avtomatik admin QILINMAGAN', (select count(*)::text from public.admins), '1');

-- Tarixiy buyurtmalar o'zgarmagan
select t.eq('migratsiya: buyurtmalar soni o''zgarmagan', (select count(*)::text from public.orders), (select v->>'orders' from t.kv where k = 'snap'));
select t.eq('migratsiya: tarixiy buyurtmalar ustunlari (md5) o''zgarmagan',
  (select md5(string_agg(concat_ws('|', id, product_id, product_name, product_price, customer_name, customer_phone, customer_region, customer_address, comment, status, created_at, items::text), ';' order by id)) from public.orders),
  (select v->>'orders_md5' from t.kv where k = 'snap'));
select t.eq('migratsiya: sharhlar soni va holati o''zgarmagan',
  (select md5(string_agg(concat_ws('|', id, product_id, author_name, rating, body, status, created_at), ';' order by id)) from public.reviews),
  (select v->>'reviews_md5' from t.kv where k = 'snap'));
select t.ok('migratsiya: eski sharhlar "tasdiqlangan xaridor" EMAS', (select bool_and(not verified_purchase) from public.reviews));
select t.eq('migratsiya: mahsulotlar soni o''zgarmagan', (select count(*)::text from public.products), (select v->>'products' from t.kv where k = 'snap'));
select t.ok('migratsiya: tarixiy buyurtmalarga legacy_tracking=true qo''yilgan', (select bool_and(legacy_tracking) from public.orders));
select t.ok('migratsiya: tarixiy buyurtmalarda token hash yo''q', (select bool_and(tracking_token_hash is null) from public.orders));

-- Eski 8 belgili kod + telefon bilan eski buyurtmani kuzatish ishlaydi
select t.call('legacy_ok', format($$select public.track_order(%L, '+998900000001')$$, upper(left('11111111-aaaa-4aaa-8aaa-000000000001', 8))));
select t.eq('legacy: eski kod + telefon -> ok', t.jget('legacy_ok','ok'), 'true');
select t.eq('legacy: status saqlangan', t.jget('legacy_ok','status'), 'done');
select t.ok('legacy: javobda PII yo''q', t.get('legacy_ok')::text !~* '(Eski Mijoz|Eski manzil|eski izoh|998900000001)');
select t.eq('legacy: noto''g''ri telefon -> not_found', (select public.track_order('11111111', '+998900000999')->>'error'), 'not_found');
select t.eq('legacy: savatli eski buyurtma (items) ham ishlaydi', (select public.track_order('22222222', '+998900000002')->>'ok'), 'true');

-- Legacy brute-force: telefon bo'yicha soatiga 5 urinish
delete from public.rate_limits;
do $$
declare i int; r jsonb;
begin
  for i in 1..5 loop r := public.track_order('ffffffff', '+998900000001'); end loop;
  r := public.track_order('11111111', '+998900000001');
  perform t.ok('legacy: 6-urinish (hatto to''g''ri kod bilan) rate_limited', r->>'error' = 'rate_limited');
end $$;
delete from public.rate_limits;

-- Yangi buyurtma legacy emas
set role anon;
select t.call('nw', $$select public.place_order(p_name=>'Yangi Mijoz', p_phone=>'+998900000003', p_product_id=>'bbbbbbbb-0000-4000-8000-000000000001')$$);
reset role;
select t.ok('yangi buyurtma: legacy_tracking=false', (select not legacy_tracking from public.orders where id = (t.jget('nw','id'))::uuid));
select t.eq('yangi buyurtma: 8 belgili UUID prefiksi bilan kuzatib bo''lmaydi', (select public.track_order(left(t.jget('nw','id'),8), '+998900000003')->>'error'), 'not_found');

-- Idempotentlik: schema.sql qayta ishga tushganda legacy bayroqlar o'zgarmaydi (yangi admin-yaratilgan buyurtma legacy bo'lib qolmaydi)
select t.ok('idempotent: yangi buyurtma schema qayta ishlagandan keyin ham legacy=false', (select not legacy_tracking from public.orders where id = (t.jget('nw','id'))::uuid));

-- Admin avtomatik tayinlash qaytib kelmagan: admins bo'shatilib schema qayta ishga tushsa ham bo'sh qoladi
select t.eq('bootstrap: admins bo''sh holatda schema qayta ishga tushsa ham admin QO''SHILMAGAN', (select v->>'admins_after_empty_rerun' from t.kv where k = 'snap2'), '0');
