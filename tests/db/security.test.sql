-- =====================================================================
--  WristWatch.uz v4 — baza xavfsizlik testlari (lokal PostgreSQL + Supabase stub)
--  Bu testlar HAQIQIY Supabase loyihasida ishlatilmagan. Ular schema.sql mantiqini lokal PG16 da tekshiradi.
--  run.sh tomonidan chaqiriladi (stub.sql va schema.sql avval yuklangan bo'ladi).
-- =====================================================================
\set ON_ERROR_STOP on
\i helpers.sql
select t.wait_window_safe();

-- ---------- Tayyorgarlik (superuser) ----------
insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-0000000000a1', 'admin@test'),
  ('00000000-0000-4000-8000-0000000000b2', 'user@test')
on conflict do nothing;

-- Admin avtomatik tayinlanmagan bo'lishi kerak (v4: avto-bootstrap yo'q)
select t.eq('admin bootstrap: avtomatik admin YO''Q (users bor, admins bo''sh)', (select count(*)::text from public.admins), '0');
insert into public.admins (user_id) values ('00000000-0000-4000-8000-0000000000a1');

insert into public.products (id, name_uz, price, in_stock, images, image_url) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'Soat A', 1000000, true,  '{}', 'https://x.test/a.jpg'),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'Soat B',  500000, true,  '{}', 'https://x.test/b.jpg'),
  ('aaaaaaaa-0000-4000-8000-000000000003', 'Soat C (tugagan)', 700000, false, '{}', null),
  ('aaaaaaaa-0000-4000-8000-000000000004', 'Soat D (narxsiz)', 0, true, '{}', null);
insert into public.products (name_uz, price, in_stock)
  select 'Filler ' || g, 100000 + g, true from generate_series(1, 12) g;

-- ======================================================================
-- 1) RPC RUXSATLARI
-- ======================================================================
select t.ok('claim: anon EXECUTE huquqi YO''Q',  not has_function_privilege('anon', 'public.claim_order_notification(uuid)', 'execute'));
select t.ok('claim: authenticated EXECUTE huquqi YO''Q', not has_function_privilege('authenticated', 'public.claim_order_notification(uuid)', 'execute'));
select t.ok('claim: service_role EXECUTE huquqi BOR', has_function_privilege('service_role', 'public.claim_order_notification(uuid)', 'execute'));
select t.ok('release: anon EXECUTE huquqi YO''Q',  not has_function_privilege('anon', 'public.release_order_notification(uuid)', 'execute'));
select t.ok('release: authenticated EXECUTE huquqi YO''Q', not has_function_privilege('authenticated', 'public.release_order_notification(uuid)', 'execute'));
select t.ok('release: service_role EXECUTE huquqi BOR', has_function_privilege('service_role', 'public.release_order_notification(uuid)', 'execute'));
select t.ok('claim: PUBLIC ga ochiq emas', not exists (
  select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
  where p.oid = 'public.claim_order_notification(uuid)'::regprocedure and a.grantee = 0));

-- public sxemadagi BARCHA funksiyalar ichidan anon/authenticated chaqira oladiganlar faqat ruxsat etilgan ro'yxatda bo'lishi kerak
select t.ok('anon: faqat ruxsat etilgan RPC lar chaqiriladi (kutilmagan: ' || coalesce(string_agg(proname, ','), '-') || ')',
  count(*) = 0)
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and has_function_privilege('anon', p.oid, 'execute')
  and p.proname not in ('is_admin', 'place_order', 'track_order', 'submit_review', 'review_summary');

select t.ok('authenticated: faqat ruxsat etilgan RPC lar chaqiriladi (kutilmagan: ' || coalesce(string_agg(proname, ','), '-') || ')',
  count(*) = 0)
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and has_function_privilege('authenticated', p.oid, 'execute')
  and p.proname not in ('is_admin', 'place_order', 'track_order', 'submit_review', 'review_summary');

set role anon;
select t.expect_err('anon claim_order_notification chaqira olmaydi', $$select * from public.claim_order_notification('00000000-0000-0000-0000-000000000000')$$, 'permission denied');
select t.expect_err('anon release_order_notification chaqira olmaydi', $$select public.release_order_notification('00000000-0000-0000-0000-000000000000')$$, 'permission denied');
select t.expect_err('anon _rl_allow chaqira olmaydi', $$select public._rl_allow('x','y',1,60)$$, 'permission denied');
select t.expect_err('anon orders ni o''qiy olmaydi', $$select count(*) from public.orders$$, 'permission denied');
select t.expect_err('anon orders ga to''g''ridan-to''g''ri yoza olmaydi', $$insert into public.orders (customer_name, customer_phone, product_id) values ('Test','+998901112233','aaaaaaaa-0000-4000-8000-000000000001')$$, 'permission denied');
select t.expect_err('anon rate_limits ni o''qiy olmaydi', $$select count(*) from public.rate_limits$$, 'permission denied');
select t.expect_err('anon review_verifications ni o''qiy olmaydi', $$select count(*) from public.review_verifications$$, 'permission denied');
select t.expect_err('anon reviews ga to''g''ridan-to''g''ri yoza olmaydi', $$insert into public.reviews (product_id, author_name, rating, body) values ('aaaaaaaa-0000-4000-8000-000000000001','X Y',5,'yaxshi soat')$$, 'permission denied');
select t.eq('anon products ni o''zgartira olmaydi (RLS: 0 qator)', t.affected($$update public.products set price = 1$$), '0');
select t.ok('anon products ni o''qiy oladi', (select count(*) from public.products) >= 4);
reset role;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b2', false);
select t.expect_err('authenticated (admin emas) claim chaqira olmaydi', $$select * from public.claim_order_notification('00000000-0000-0000-0000-000000000000')$$, 'permission denied');
select t.eq('authenticated (admin emas) products ni o''zgartira olmaydi (0 qator)', t.affected($$update public.products set price = 1$$), '0');
reset role;

set role service_role;
select t.expect_ok('service_role claim chaqira oladi', $$select * from public.claim_order_notification('00000000-0000-0000-0000-000000000000')$$);
reset role;

-- ======================================================================
-- 2) BUYURTMA YARATISH: server tomonidan yaxlitlik
-- ======================================================================
set role anon;
select t.call('o1', $$select public.place_order(
  p_name => 'Aziz Karimov', p_phone => '+998901000001', p_region => 'Toshkent', p_address => 'Chilonzor 5-uy', p_comment => 'kechqurun',
  p_product_id => 'aaaaaaaa-0000-4000-8000-000000000001')$$);
reset role;

select t.ok('place_order: tracking_token 32 hex (128 bit)', t.jget('o1', 'tracking_token') ~ '^[0-9a-f]{32}$');
select t.eq('place_order: jami narx bazadan (1 000 000)', t.jget('o1', 'total'), '1000000');
select t.ok('place_order: bazada token O''ZI saqlanmagan (faqat hash)',
  not exists (select 1 from public.orders o where o::text like '%' || t.jget('o1', 'tracking_token') || '%'));
select t.ok('place_order: hash = sha256(token), 32 bayt',
  (select tracking_token_hash = sha256(convert_to(t.jget('o1','tracking_token'),'UTF8')) and length(tracking_token_hash) = 32
     from public.orders where id = (t.jget('o1','id'))::uuid));
select t.ok('token buyurtma UUID sidan hosil qilinmagan (id ning prefiksi emas)',
  position(left(t.jget('o1','id'), 8) in t.jget('o1','tracking_token')) = 0);
select t.eq('place_order: status = new', (select status from public.orders where id = (t.jget('o1','id'))::uuid), 'new');
select t.eq('place_order: product_name bazadan', (select product_name from public.orders where id = (t.jget('o1','id'))::uuid), 'Soat A');

-- Mijoz yuborgan narx/nom/vaqt/holat/notified_at ni to'g'ridan-to'g'ri INSERT (service_role) bilan ham o'zgartirib bo'lmaydi
set role service_role;
insert into public.orders (id, product_id, product_name, product_price, customer_name, customer_phone, status, created_at, notified_at, legacy_tracking)
values ('cccccccc-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000002', 'SOXTA NOM', 1, 'Spoof Test', '+998901000002', 'done', '2000-01-01', now(), true);
reset role;
select t.ok('trigger: created_at = now() (soxta 2000-01-01 bekor)', (select created_at > now() - interval '1 minute' from public.orders where id = 'cccccccc-0000-4000-8000-000000000001'));
select t.eq('trigger: status majburan new', (select status from public.orders where id = 'cccccccc-0000-4000-8000-000000000001'), 'new');
select t.ok('trigger: notified_at majburan null', (select notified_at is null from public.orders where id = 'cccccccc-0000-4000-8000-000000000001'));
select t.eq('trigger: narx bazadan (500000)', (select product_price::text from public.orders where id = 'cccccccc-0000-4000-8000-000000000001'), '500000');
select t.eq('trigger: nom bazadan', (select product_name from public.orders where id = 'cccccccc-0000-4000-8000-000000000001'), 'Soat B');
select t.ok('trigger: legacy_tracking majburan false', (select not legacy_tracking from public.orders where id = 'cccccccc-0000-4000-8000-000000000001'));

-- Savat: takroriy qatorlar birlashtiriladi, narx bazadan, mijoz narxi/nomi e'tiborga olinmaydi
set role anon;
select t.call('o2', $$select public.place_order(
  p_name => 'Savat Mijoz', p_phone => '+998901000003', p_region => 'Samarqand', p_address => 'Registon 1',
  p_items => '[{"product_id":"aaaaaaaa-0000-4000-8000-000000000001","qty":2,"price":1,"name":"HACK"},
               {"product_id":"aaaaaaaa-0000-4000-8000-000000000001","qty":3},
               {"product_id":"aaaaaaaa-0000-4000-8000-000000000002"}]'::jsonb)$$);
reset role;
select t.eq('savat: jami = 5*1 000 000 + 500 000', t.jget('o2','total'), '5500000');
select t.eq('savat: takroriy qatorlar birlashtirilgan (2 ta qator)', (select jsonb_array_length(items)::text from public.orders where id = (t.jget('o2','id'))::uuid), '2');
select t.eq('savat: A soni = 5', (select (items->0->>'qty') from public.orders where id = (t.jget('o2','id'))::uuid), '5');
select t.eq('savat: nom bazadan (HACK emas)', (select items->0->>'name' from public.orders where id = (t.jget('o2','id'))::uuid), 'Soat A');
select t.eq('savat: ko''p mahsulotli buyurtmada product_id null', (select coalesce(product_id::text,'null') from public.orders where id = (t.jget('o2','id'))::uuid), 'null');
select t.ok('savat: product_name ikkala soatni o''z ichiga oladi', (select product_name like '%Soat A%×5%' and product_name like '%Soat B%' from public.orders where id = (t.jget('o2','id'))::uuid));
select t.eq('savat: javobdagi items soni', (select jsonb_array_length(t.get('o2')->'items'))::text, '2');

-- Savatdagi bitta mahsulot -> product_id to'ldiriladi
set role anon;
select t.call('o3', $$select public.place_order(p_name=>'Bitta Qator', p_phone=>'+998901000004',
  p_items=>'[{"product_id":"aaaaaaaa-0000-4000-8000-000000000002","qty":2}]'::jsonb)$$);
reset role;
select t.eq('1 qatorli savat: product_id to''ldirilgan', (select product_id::text from public.orders where id = (t.jget('o3','id'))::uuid), 'aaaaaaaa-0000-4000-8000-000000000002');

-- Rad etilishi kerak bo'lgan holatlar
set role anon;
select t.expect_err('tugagan mahsulot (bitta) rad etiladi', $$select public.place_order(p_name=>'Test Ism', p_phone=>'+998901000010', p_product_id=>'aaaaaaaa-0000-4000-8000-000000000003')$$, 'out_of_stock');
select t.expect_err('tugagan mahsulot savatda rad etiladi (butun buyurtma)', $$select public.place_order(p_name=>'Test Ism', p_phone=>'+998901000010', p_items=>'[{"product_id":"aaaaaaaa-0000-4000-8000-000000000001","qty":1},{"product_id":"aaaaaaaa-0000-4000-8000-000000000003","qty":1}]'::jsonb)$$, 'out_of_stock');
select t.expect_err('product_id yo''q (bitta)', $$select public.place_order(p_name=>'Test Ism', p_phone=>'+998901000010')$$, 'invalid_items');
select t.expect_err('mavjud bo''lmagan product_id', $$select public.place_order(p_name=>'Test Ism', p_phone=>'+998901000010', p_product_id=>'99999999-0000-4000-8000-000000000009')$$, 'invalid_items');
select t.expect_err('savat: mavjud bo''lmagan product_id', $$select public.place_order(p_name=>'Test Ism', p_phone=>'+998901000010', p_items=>'[{"product_id":"99999999-0000-4000-8000-000000000009","qty":1}]'::jsonb)$$, 'invalid_items');
select t.expect_err('savat: product_id UUID emas', $$select public.place_order(p_name=>'Test Ism', p_phone=>'+998901000010', p_items=>'[{"product_id":"abc","qty":1}]'::jsonb)$$, 'invalid_items');
select t.expect_err('savat: product_id raqam', $$select public.place_order(p_name=>'Test Ism', p_phone=>'+998901000010', p_items=>'[{"product_id":5,"qty":1}]'::jsonb)$$, 'invalid_items');
select t.expect_err('savat: bo''sh massiv', $$select public.place_order(p_name=>'Test Ism', p_phone=>'+998901000010', p_items=>'[]'::jsonb)$$, 'invalid_items');
select t.expect_err('savat: massiv emas (obyekt)', $$select public.place_order(p_name=>'Test Ism', p_phone=>'+998901000010', p_items=>'{"a":1}'::jsonb)$$, 'invalid_items');
select t.expect_err('savat: qty = 0', $$select public.place_order(p_name=>'Test Ism', p_phone=>'+998901000010', p_items=>'[{"product_id":"aaaaaaaa-0000-4000-8000-000000000001","qty":0}]'::jsonb)$$, 'invalid_items');
select t.expect_err('savat: qty manfiy', $$select public.place_order(p_name=>'Test Ism', p_phone=>'+998901000010', p_items=>'[{"product_id":"aaaaaaaa-0000-4000-8000-000000000001","qty":-1}]'::jsonb)$$, 'invalid_items');
select t.expect_err('savat: qty kasr (1.5)', $$select public.place_order(p_name=>'Test Ism', p_phone=>'+998901000010', p_items=>'[{"product_id":"aaaaaaaa-0000-4000-8000-000000000001","qty":1.5}]'::jsonb)$$, 'invalid_items');
select t.expect_err('savat: qty satr ("3")', $$select public.place_order(p_name=>'Test Ism', p_phone=>'+998901000010', p_items=>'[{"product_id":"aaaaaaaa-0000-4000-8000-000000000001","qty":"3"}]'::jsonb)$$, 'invalid_items');
select t.expect_err('savat: qty null', $$select public.place_order(p_name=>'Test Ism', p_phone=>'+998901000010', p_items=>'[{"product_id":"aaaaaaaa-0000-4000-8000-000000000001","qty":null}]'::jsonb)$$, 'invalid_items');
select t.expect_err('savat: qty = 11 (chegaradan katta)', $$select public.place_order(p_name=>'Test Ism', p_phone=>'+998901000010', p_items=>'[{"product_id":"aaaaaaaa-0000-4000-8000-000000000001","qty":11}]'::jsonb)$$, 'invalid_items');
select t.expect_err('savat: takrorlar yig''indisi 12 > 10', $$select public.place_order(p_name=>'Test Ism', p_phone=>'+998901000010', p_items=>'[{"product_id":"aaaaaaaa-0000-4000-8000-000000000001","qty":6},{"product_id":"aaaaaaaa-0000-4000-8000-000000000001","qty":6}]'::jsonb)$$, 'invalid_items');
select t.expect_ok('savat: takrorlar yig''indisi aynan 10 — ruxsat', $$select public.place_order(p_name=>'Test Ism', p_phone=>'+998901000011', p_items=>'[{"product_id":"aaaaaaaa-0000-4000-8000-000000000001","qty":5},{"product_id":"aaaaaaaa-0000-4000-8000-000000000001","qty":5}]'::jsonb)$$);
select t.expect_err('savat: narxi 0 bo''lgan mahsulot rad etiladi', $$select public.place_order(p_name=>'Test Ism', p_phone=>'+998901000010', p_product_id=>'aaaaaaaa-0000-4000-8000-000000000004')$$, 'invalid_items');
select t.expect_err('savat: 11 xil mahsulot (>10 qator)', format($f$select public.place_order(p_name=>'Test Ism', p_phone=>'+998901000010', p_items=>%L::jsonb)$f$,
  (select jsonb_agg(jsonb_build_object('product_id', id, 'qty', 1))::text from (select id from public.products where name_uz like 'Filler%' order by id limit 11) s)), 'invalid_items');
select t.expect_ok('savat: 10 xil mahsulot — ruxsat', format($f$select public.place_order(p_name=>'Test Ism', p_phone=>'+998901000012', p_items=>%L::jsonb)$f$,
  (select jsonb_agg(jsonb_build_object('product_id', id, 'qty', 1))::text from (select id from public.products where name_uz like 'Filler%' order by id limit 10) s)));
select t.expect_err('noto''g''ri telefon', $$select public.place_order(p_name=>'Test Ism', p_phone=>'901234567', p_product_id=>'aaaaaaaa-0000-4000-8000-000000000001')$$, 'invalid_customer');
select t.expect_err('juda qisqa ism', $$select public.place_order(p_name=>'A', p_phone=>'+998901000013', p_product_id=>'aaaaaaaa-0000-4000-8000-000000000001')$$, 'invalid_customer');
select t.expect_err('juda uzun izoh', format($f$select public.place_order(p_name=>'Test Ism', p_phone=>'+998901000013', p_comment=>%L, p_product_id=>'aaaaaaaa-0000-4000-8000-000000000001')$f$, repeat('x', 501)), 'invalid_customer');
reset role;
select t.ok('rad etilgan urinishlar buyurtma qoldirmagan (jami: o1,o2,o3,cccc,qty10,10-xil = 6)', (select count(*) = 6 from public.orders));

-- Mahsulot narxi oshgandan keyingi buyurtma yangi narxda hisoblanadi (eski narx saqlanib qolmaydi)
update public.products set price = 1200000 where id = 'aaaaaaaa-0000-4000-8000-000000000001';
set role anon;
select t.call('o4', $$select public.place_order(p_name=>'Narx Test', p_phone=>'+998901000014', p_product_id=>'aaaaaaaa-0000-4000-8000-000000000001')$$);
reset role;
select t.eq('narx yangilangandan keyin: yangi narx (1 200 000)', t.jget('o4','total'), '1200000');
update public.products set price = 1000000 where id = 'aaaaaaaa-0000-4000-8000-000000000001';

-- ======================================================================
-- 3) TEZLIK CHEGARASI (durable)
-- ======================================================================
delete from public.rate_limits;
set role anon;
select t.expect_ok('limit: 1-buyurtma (bir telefon)', $$select public.place_order(p_name=>'Limit Test', p_phone=>'+998909990001', p_product_id=>'aaaaaaaa-0000-4000-8000-000000000002')$$);
select t.expect_ok('limit: 2-buyurtma', $$select public.place_order(p_name=>'Limit Test', p_phone=>'+998909990001', p_product_id=>'aaaaaaaa-0000-4000-8000-000000000002')$$);
select t.expect_ok('limit: 3-buyurtma', $$select public.place_order(p_name=>'Limit Test', p_phone=>'+998909990001', p_product_id=>'aaaaaaaa-0000-4000-8000-000000000002')$$);
select t.expect_err('limit: 4-buyurtma rad etiladi (3/10 daq)', $$select public.place_order(p_name=>'Limit Test', p_phone=>'+998909990001', p_product_id=>'aaaaaaaa-0000-4000-8000-000000000002')$$, 'too_many_orders');
select t.expect_ok('limit: boshqa telefon ruxsat', $$select public.place_order(p_name=>'Limit Test', p_phone=>'+998909990002', p_product_id=>'aaaaaaaa-0000-4000-8000-000000000002')$$);
reset role;
select t.eq('limit: hisoblagich bazada saqlangan (durable), telefon uchun 3', (select hits::text from public.rate_limits where bucket = 'order_phone' and key = '+998909990001'), '3');
select t.eq('limit: rad etilgan 4-urinish buyurtma yaratmagan', (select count(*)::text from public.orders where customer_phone = '+998909990001'), '3');

-- IP bo'yicha limit (cf-connecting-ip sarlavhasi): 20 / 10 daqiqa
delete from public.rate_limits;
do $$
declare i int; ok_count int := 0; failed boolean := false;
begin
  perform set_config('request.headers', '{"cf-connecting-ip":"203.0.113.9"}', false);
  set local role anon;
  for i in 1..20 loop
    perform public.place_order(p_name=>'Ip Test', p_phone=>'+99890888' || lpad(i::text, 4, '0'), p_product_id=>'aaaaaaaa-0000-4000-8000-000000000002');
    ok_count := ok_count + 1;
  end loop;
  begin
    perform public.place_order(p_name=>'Ip Test', p_phone=>'+998908889999', p_product_id=>'aaaaaaaa-0000-4000-8000-000000000002');
  exception when others then
    failed := sqlerrm like '%too_many_orders%';
  end;
  reset role;
  perform set_config('request.headers', '', false);
  perform t.ok('IP limit: 20 ta ruxsat, 21-chi rad etiladi', ok_count = 20 and failed);
end $$;
select t.ok('IP limit: xom IP bazada saqlanmagan (faqat hash)', not exists (select 1 from public.rate_limits where key like '%203.0.113.9%'));

-- Umumiy sayt chegarasi: _rl_allow semantikasi
delete from public.rate_limits;
select t.ok('_rl_allow: 40 ta ruxsat, 41-chi rad', (select bool_and(public._rl_allow('order_all','*',40,600)) from generate_series(1,40))
  and not public._rl_allow('order_all','*',40,600));
delete from public.rate_limits;

-- ======================================================================
-- 4) BUYURTMANI KUZATISH
-- ======================================================================
delete from public.rate_limits;
select t.eq('track: to''g''ri token+telefon -> ok', (select public.track_order(t.jget('o1','tracking_token'), '+998901000001')->>'ok'), 'true');
select t.ok('track: faqat minimal kalitlar (ok, ref, status, created_at, total, items)',
  (select array(select jsonb_object_keys(public.track_order(t.jget('o1','tracking_token'), '+998901000001')) order by 1))
  = array['created_at','items','ok','ref','status','total']);
select t.ok('track: items elementlarida faqat name/qty/price',
  (select bool_and(array(select jsonb_object_keys(e) order by 1) = array['name','price','qty'])
     from jsonb_array_elements(public.track_order(t.jget('o2','tracking_token'), '+998901000003')->'items') e));
select t.ok('track: javobda manzil/izoh/ism/telefon YO''Q',
  public.track_order(t.jget('o1','tracking_token'), '+998901000001')::text !~* '(Chilonzor|kechqurun|Aziz|Karimov|998901000001|Toshkent)');
select t.eq('track: formatlangan token (tire/bosh harf/bo''shliq) ham ishlaydi',
  (select public.track_order(upper(regexp_replace(t.jget('o1','tracking_token'), '(.{4})', '\1-', 'g')), '+998901000001')->>'ok'), 'true');
select t.eq('track: noto''g''ri telefon -> not_found', (select public.track_order(t.jget('o1','tracking_token'), '+998901999999')->>'error'), 'not_found');
select t.eq('track: noto''g''ri token -> not_found', (select public.track_order(repeat('a',32), '+998901000001')->>'error'), 'not_found');
select t.eq('track: boshqa buyurtma tokeni + bu telefon -> not_found', (select public.track_order(t.jget('o2','tracking_token'), '+998901000001')->>'error'), 'not_found');
select t.eq('track: UUID prefiksi (eski 8 belgili kod) YANGI buyurtma uchun ishlamaydi',
  (select public.track_order(left(t.jget('o1','id'), 8), '+998901000001')->>'error'), 'not_found');
select t.eq('track: bo''sh token -> not_found', (select public.track_order('', '+998901000001')->>'error'), 'not_found');
select t.eq('track: NULL kirish -> not_found (xato emas)', (select public.track_order(null, null)->>'error'), 'not_found');

-- Durable rate limit: bitta telefon uchun 15 daqiqada 10 urinish (xato urinishlar ham sanaladi)
delete from public.rate_limits;
do $$
declare i int; last jsonb;
begin
  for i in 1..10 loop
    last := public.track_order(repeat('b', 32), '+998901000001');
  end loop;
  perform t.ok('track limit: 10 ta xato urinish not_found qaytaradi', last->>'error' = 'not_found');
  last := public.track_order(t.jget('o1','tracking_token'), '+998901000001');
  perform t.ok('track limit: 11-urinish (hatto to''g''ri token bilan) rate_limited', last->>'error' = 'rate_limited');
end $$;
select t.ok('track limit: xato urinishlar hisoblagichda SAQLANGAN (rollback bo''lmagan)',
  (select hits >= 10 from public.rate_limits where bucket = 'track_phone' and key = '+998901000001'));
delete from public.rate_limits;
-- Anon roli bilan ham ishlaydi
set role anon;
select t.eq('track: anon rolida ishlaydi', (select public.track_order(t.jget('o1','tracking_token'), '+998901000001')->>'ok'), 'true');
reset role;
delete from public.rate_limits;

-- ======================================================================
-- 5) TELEGRAM XABARNOMASI: bir martalik, faqat service_role
-- ======================================================================
set role service_role;
select t.eq('claim: birinchi chaqiruv buyurtmani qaytaradi', (select count(*)::text from public.claim_order_notification((t.jget('o1','id'))::uuid)), '1');
select t.eq('claim: IKKINCHI chaqiruv bo''sh (takroriy xabar yo''q)', (select count(*)::text from public.claim_order_notification((t.jget('o1','id'))::uuid)), '0');
select public.release_order_notification((t.jget('o1','id'))::uuid);
select t.eq('release: tezda qaytarilsa qayta claim mumkin', (select count(*)::text from public.claim_order_notification((t.jget('o1','id'))::uuid)), '1');
select t.eq('claim: mavjud bo''lmagan buyurtma -> 0', (select count(*)::text from public.claim_order_notification('11111111-1111-4111-8111-111111111111')), '0');
reset role;
-- 15 daqiqadan eski buyurtma claim qilinmaydi
insert into public.orders (id, product_id, customer_name, customer_phone) values ('dddddddd-0000-4000-8000-000000000001','aaaaaaaa-0000-4000-8000-000000000002','Eski Buyurtma','+998901000020');
update public.orders set created_at = now() - interval '20 minutes' where id = 'dddddddd-0000-4000-8000-000000000001';
set role service_role;
select t.eq('claim: 15 daqiqadan eski buyurtma -> 0', (select count(*)::text from public.claim_order_notification('dddddddd-0000-4000-8000-000000000001')), '0');
reset role;

-- ======================================================================
-- 6) RLS: admin / oddiy foydalanuvchi
-- ======================================================================
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000b2', false);
select t.eq('RLS: oddiy authenticated buyurtmalarni ko''rmaydi', (select count(*)::text from public.orders), '0');
select t.eq('RLS: oddiy authenticated holatni o''zgartira olmaydi', t.affected($$update public.orders set status = 'done'$$), '0');
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000a1', false);
select t.ok('RLS: admin buyurtmalarni ko''radi', (select count(*) from public.orders) >= 5);
select t.eq('RLS: admin holatni o''zgartira oladi', t.affected(format($f$update public.orders set status = 'done' where id = %L$f$, t.jget('o2','id'))), '1');
select t.expect_err('RLS: noto''g''ri status qiymati rad etiladi (CHECK)', format($f$update public.orders set status = 'hacked' where id = %L$f$, t.jget('o2','id')), 'orders_status_valid');
reset role;
select set_config('request.jwt.claim.sub', '', false);

-- ======================================================================
-- 7) SHARHLAR
-- ======================================================================
delete from public.rate_limits;
set role anon;
select t.call('r1', $$select public.submit_review(p_product_id=>'aaaaaaaa-0000-4000-8000-000000000001', p_author_name=>'Anonim', p_rating=>4, p_body=>'Yaxshi soat ekan')$$);
reset role;
select t.eq('sharh (tokensiz): ok va verified=false', t.jget('r1','ok') || '/' || t.jget('r1','verified'), 'true/false');
select t.eq('sharh: pending holatda saqlandi', (select status from public.reviews where author_name = 'Anonim'), 'pending');
select t.eq('sharh: tasdiqlanmagan sharhda verified_purchase = false', (select verified_purchase::text from public.reviews where author_name = 'Anonim'), 'false');
set role anon;
select t.eq('sharh: anon pending sharhni ko''rmaydi', (select count(*)::text from public.reviews where author_name = 'Anonim'), '0');
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000a1', false);
select t.eq('sharh: admin pending sharhni ko''radi', (select count(*)::text from public.reviews where author_name = 'Anonim'), '1');
reset role;
select set_config('request.jwt.claim.sub', '', false);

-- service_role approved holatda yozsa ham trigger pending qiladi
set role service_role;
insert into public.reviews (product_id, author_name, rating, body, status) values ('aaaaaaaa-0000-4000-8000-000000000002', 'Majburiy', 5, 'status approved yuborildi', 'approved');
reset role;
select t.eq('sharh trigger: status majburan pending', (select status from public.reviews where author_name = 'Majburiy'), 'pending');

select t.expect_err('sharh: juda qisqa matn', $$select public.submit_review('aaaaaaaa-0000-4000-8000-000000000001','Ali',5,'ha')$$, 'invalid_review');
select t.expect_err('sharh: reyting 6', $$select public.submit_review('aaaaaaaa-0000-4000-8000-000000000001','Ali',6,'yaxshi soat ekan')$$, 'invalid_review');
select t.expect_err('sharh: mavjud bo''lmagan mahsulot', $$select public.submit_review('99999999-0000-4000-8000-000000000009','Ali',5,'yaxshi soat ekan')$$, 'invalid_review');

-- Tasdiqlangan xaridor: buyurtma "done" bo'lishi shart
set role anon;
select t.eq('xarid tasdiqi: buyurtma hali "done" emas -> order_not_completed', (select public.submit_review('aaaaaaaa-0000-4000-8000-000000000002','Aziz',5,'Zo''r soat, tavsiya qilaman', t.jget('o3','tracking_token'), '+998901000004')->>'error'), 'order_not_completed');
reset role;
update public.orders set status = 'done' where id in ((t.jget('o3','id'))::uuid, (t.jget('o2','id'))::uuid);
delete from public.rate_limits;
set role anon;
select t.eq('xarid tasdiqi: noto''g''ri telefon -> purchase_not_verified', (select public.submit_review('aaaaaaaa-0000-4000-8000-000000000002','Aziz',5,'Zo''r soat, tavsiya qilaman', t.jget('o3','tracking_token'), '+998909999999')->>'error'), 'purchase_not_verified');
select t.eq('xarid tasdiqi: soat bu buyurtmada yo''q -> purchase_not_verified', (select public.submit_review('aaaaaaaa-0000-4000-8000-000000000001','Aziz',5,'Zo''r soat, tavsiya qilaman', t.jget('o3','tracking_token'), '+998901000004')->>'error'), 'purchase_not_verified');
select t.eq('xarid tasdiqi: noto''g''ri token -> purchase_not_verified', (select public.submit_review('aaaaaaaa-0000-4000-8000-000000000002','Aziz',5,'Zo''r soat, tavsiya qilaman', repeat('c',32), '+998901000004')->>'error'), 'purchase_not_verified');
select t.call('r2', $$select public.submit_review('aaaaaaaa-0000-4000-8000-000000000002','Aziz',5,'Zo''r soat, tavsiya qilaman', t.jget('o3','tracking_token'), '+998901000004')$$);
select t.eq('xarid tasdiqi: to''g''ri token+telefon+done -> verified=true', t.jget('r2','verified'), 'true');
select t.eq('xarid tasdiqi: takroriy sharh -> already_reviewed', (select public.submit_review('aaaaaaaa-0000-4000-8000-000000000002','Aziz',5,'Yana bir sharh yozaman', t.jget('o3','tracking_token'), '+998901000004')->>'error'), 'already_reviewed');
reset role;
select t.eq('xarid tasdiqi: takroriy urinish qo''shimcha sharh yaratmagan', (select count(*)::text from public.reviews where author_name = 'Aziz'), '1');
select t.eq('xarid tasdiqi: verified_purchase = true saqlangan', (select verified_purchase::text from public.reviews where author_name = 'Aziz'), 'true');
select t.eq('xarid tasdiqi: aloqa maxfiy jadvalda (review_verifications)', (select count(*)::text from public.review_verifications), '1');
select t.ok('reviews jadvalida order_id ustuni YO''Q (ommaga chiqmaydi)', not exists (select 1 from information_schema.columns where table_schema='public' and table_name='reviews' and column_name = 'order_id'));
-- Savatli buyurtma ichidagi soat uchun ham tasdiqlanadi
set role anon;
select t.eq('xarid tasdiqi: savatli buyurtma ichidagi soat (B) uchun', (select public.submit_review('aaaaaaaa-0000-4000-8000-000000000002','Savat Mijoz',4,'Yaxshi, lekin qadoq oddiy', t.jget('o2','tracking_token'), '+998901000003')->>'verified'), 'true');
reset role;

-- Reyting: barcha tasdiqlangan sharhlardan (50 talik oynadan emas)
alter table public.reviews disable trigger reviews_before_insert;
insert into public.reviews (product_id, author_name, rating, body, status, created_at, verified_purchase)
  select 'aaaaaaaa-0000-4000-8000-000000000001', 'Eski' || g, 1, 'eski sharh matni', 'approved', now() - interval '60 days' - g * interval '1 hour', (g % 4 = 0)
  from generate_series(1, 60) g;
insert into public.reviews (product_id, author_name, rating, body, status, created_at)
  select 'aaaaaaaa-0000-4000-8000-000000000001', 'Yangi' || g, 5, 'yangi sharh matni', 'approved', now() - g * interval '1 minute'
  from generate_series(1, 60) g;
insert into public.reviews (product_id, author_name, rating, body, status) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'Rad', 1, 'rad etilgan sharh', 'rejected'),
  ('aaaaaaaa-0000-4000-8000-000000000001', 'Kutilmoqda', 1, 'kutilayotgan sharh', 'pending');
alter table public.reviews enable trigger reviews_before_insert;
set role anon;
select t.eq('review_summary: soni = 120 (50 emas)', (select review_count::text from public.review_summary('aaaaaaaa-0000-4000-8000-000000000001')), '120');
select t.eq('review_summary: o''rtacha = 3.00 (oxirgi 50 ta bo''lsa 5.00 chiqardi)', (select average_rating::text from public.review_summary('aaaaaaaa-0000-4000-8000-000000000001')), '3.00');
select t.eq('review_summary: tasdiqlangan xaridorlar soni = 15', (select verified_count::text from public.review_summary('aaaaaaaa-0000-4000-8000-000000000001')), '15');
select t.eq('review_summary: sharhsiz mahsulot -> 0', (select review_count::text from public.review_summary('aaaaaaaa-0000-4000-8000-000000000003')), '0');
select t.eq('anon faqat tasdiqlangan sharhlarni ko''radi', (select count(*)::text from public.reviews where product_id = 'aaaaaaaa-0000-4000-8000-000000000001'), '120');
reset role;

-- Sharh spam limiti (durable): bitta soat uchun 5 / 10 daqiqa
delete from public.rate_limits;
set role anon;
select t.expect_ok('sharh limit: 1', $$select public.submit_review('aaaaaaaa-0000-4000-8000-000000000003','Spam Bir',3,'birinchi spam sharh')$$);
select t.expect_ok('sharh limit: 2', $$select public.submit_review('aaaaaaaa-0000-4000-8000-000000000003','Spam Ikki',3,'ikkinchi spam sharh')$$);
select t.expect_ok('sharh limit: 3', $$select public.submit_review('aaaaaaaa-0000-4000-8000-000000000003','Spam Uch',3,'uchinchi spam sharh')$$);
select t.expect_ok('sharh limit: 4', $$select public.submit_review('aaaaaaaa-0000-4000-8000-000000000003','Spam Tort',3,'to''rtinchi spam sharh')$$);
select t.expect_ok('sharh limit: 5', $$select public.submit_review('aaaaaaaa-0000-4000-8000-000000000003','Spam Besh',3,'beshinchi spam sharh')$$);
select t.expect_err('sharh limit: 6-chi rad etiladi', $$select public.submit_review('aaaaaaaa-0000-4000-8000-000000000003','Spam Olti',3,'oltinchi spam sharh')$$, 'too_many_reviews');
reset role;
delete from public.rate_limits;

-- ======================================================================
-- 8) ADMIN SOZLASH (qo'lda, UUID bo'yicha)
-- ======================================================================
select t.eq('admins: faqat qo''lda qo''shilgan admin bor (1)', (select count(*)::text from public.admins), '1');
