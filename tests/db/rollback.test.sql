-- ROLLBACK testi: v4 -> rollback_v1_4.sql. run.sh avval v4 ni, so'ng rollback ni yuklaydi, keyin shu fayl.
\set ON_ERROR_STOP on
\i helpers.sql

select t.ok('rollback: place_order olib tashlangan', to_regprocedure('public.place_order(text,text,text,text,text,uuid,jsonb)') is null);
select t.ok('rollback: submit_review olib tashlangan', to_regprocedure('public.submit_review(uuid,text,int,text,text,text)') is null);
select t.ok('rollback: v1.3 track_order (8 belgi) qaytgan', to_regprocedure('public.track_order(text,text)') is not null
  and (select pg_get_function_result(to_regprocedure('public.track_order(text,text)'))) like 'TABLE(code text%');
select t.ok('rollback: orders_before_insert trigger mavjud', exists (select 1 from pg_trigger where tgname = 'orders_before_insert' and not tgisinternal));
select t.ok('rollback: ma''lumot saqlangan (tracking_token_hash ustuni o''chirilmagan)',
  exists (select 1 from information_schema.columns where table_name = 'orders' and column_name = 'tracking_token_hash'));
select t.ok('rollback: admins jadvali o''zgarmagan (avtomatik admin yo''q)', (select count(*) from public.admins) = (select (v->>'admins')::int from t.kv where k = 'rb_snap'));

-- v1.3 xulq-atvori: anon to'g'ridan-to'g'ri buyurtma yoza oladi va trigger narx/nomni bazadan to'ldiradi
set role anon;
insert into public.orders (id, product_id, customer_name, customer_phone, product_price, product_name)
values ('bbbbbbbb-0000-4000-8000-00000000000a', 'bbbbbbbb-0000-4000-8000-000000000001', 'Rollback Test', '+998905550000', 1, 'soxta');
reset role;
select t.ok('rollback: v1.3 trigger narx/nomni bazadan majburlaydi',
  (select product_price <> 1 and product_name <> 'soxta' from public.orders where id = 'bbbbbbbb-0000-4000-8000-00000000000a'));
