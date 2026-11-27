-- v1.3 sxemasi ustida "tarixiy" ma'lumotlar (migratsiya testi uchun). v1.3 triggerlari ishlaydi.
\i helpers.sql
insert into public.products (id, name_uz, price, in_stock) values
  ('bbbbbbbb-0000-4000-8000-000000000001', 'Eski Soat', 900000, true),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'Eski Soat 2', 400000, true);

insert into public.orders (id, product_id, customer_name, customer_phone, customer_region, customer_address, comment, status) values
  ('11111111-aaaa-4aaa-8aaa-000000000001', 'bbbbbbbb-0000-4000-8000-000000000001', 'Eski Mijoz', '+998900000001', 'Toshkent', 'Eski manzil', 'eski izoh', 'new');
insert into public.orders (id, items, customer_name, customer_phone, customer_region, customer_address, status) values
  ('22222222-aaaa-4aaa-8aaa-000000000002',
   '[{"product_id":"bbbbbbbb-0000-4000-8000-000000000001","qty":2},{"product_id":"bbbbbbbb-0000-4000-8000-000000000002","qty":1}]'::jsonb,
   'Savat Eski', '+998900000002', 'Buxoro', 'Eski manzil 2', 'new');
update public.orders set created_at = now() - interval '30 days', status = 'done' where id = '11111111-aaaa-4aaa-8aaa-000000000001';
update public.orders set created_at = now() - interval '29 days', status = 'processing' where id = '22222222-aaaa-4aaa-8aaa-000000000002';

insert into public.reviews (product_id, author_name, rating, body) values
  ('bbbbbbbb-0000-4000-8000-000000000001', 'Eski Sharhchi 1', 5, 'eski tasdiqlangan sharh'),
  ('bbbbbbbb-0000-4000-8000-000000000001', 'Eski Sharhchi 2', 2, 'eski rad etilgan sharh'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'Eski Sharhchi 3', 4, 'eski kutilayotgan sharh');
update public.reviews set status = 'approved' where author_name = 'Eski Sharhchi 1';
update public.reviews set status = 'rejected' where author_name = 'Eski Sharhchi 2';

select t.put('snap', jsonb_build_object(
  'orders', (select count(*) from public.orders),
  'products', (select count(*) from public.products),
  'orders_md5', (select md5(string_agg(concat_ws('|', id, product_id, product_name, product_price, customer_name, customer_phone, customer_region, customer_address, comment, status, created_at, items::text), ';' order by id)) from public.orders),
  'reviews_md5', (select md5(string_agg(concat_ws('|', id, product_id, author_name, rating, body, status, created_at), ';' order by id)) from public.reviews)
));
