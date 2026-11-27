-- =====================================================================
--  WristWatch.uz — Supabase sxemasi (v3)
--  Supabase > SQL Editor ga HAMMA matnni nusxalab, "Run" tugmasini bosing.
--  Qayta-qayta ishga tushirish XAVFSIZ (mavjud ma'lumotlar o'chmaydi).
-- =====================================================================

create extension if not exists "uuid-ossp";

-- ---------- MAHSULOTLAR ----------
create table if not exists public.products (
  id uuid primary key default uuid_generate_v4(),
  name_uz text not null,
  name_ru text,
  name_en text,
  description_uz text,
  description_ru text,
  description_en text,
  price numeric not null default 0,
  category text default 'classic',
  image_url text,
  in_stock boolean default true,
  created_at timestamptz default now()
);
alter table public.products add column if not exists featured boolean default false;
-- Qo'shimcha rasmlar (galereya). Birinchi rasm — asosiy (image_url bilan bir xil).
alter table public.products add column if not exists images text[] default '{}';
-- Chegirma: eski narx (agar narxdan katta bo'lsa, saytda chizilgan holda ko'rsatiladi)
alter table public.products add column if not exists old_price numeric;
-- Xususiyatlar: admin har bir soat uchun O'ZI haqiqiy ma'lumotni kiritadi (ixtiyoriy)
alter table public.products add column if not exists brand text;
alter table public.products add column if not exists movement text;
alter table public.products add column if not exists case_material text;
alter table public.products add column if not exists strap text;
alter table public.products add column if not exists water_resistance text;
alter table public.products add column if not exists case_size text;
alter table public.products add column if not exists warranty text;

-- Narx manfiy bo'lmasligi va rasm havolasi faqat http(s) bo'lishi (xato/zararli kiritishdan himoya)
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'products_price_nonneg') then
    alter table public.products add constraint products_price_nonneg check (price >= 0) not valid;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'products_image_url_http') then
    alter table public.products add constraint products_image_url_http
      check (image_url is null or image_url ~* '^https?://') not valid;
  end if;
end $$;

-- ---------- BUYURTMALAR ----------
create table if not exists public.orders (
  id uuid primary key default uuid_generate_v4(),
  product_id uuid references public.products(id) on delete set null,
  product_name text,
  product_price numeric,
  customer_name text,
  customer_phone text,
  status text default 'new',          -- new | processing | done | cancelled
  created_at timestamptz default now()
);
alter table public.orders add column if not exists customer_region text;
alter table public.orders add column if not exists customer_address text;
alter table public.orders add column if not exists comment text;
-- Telegram xabari yuborilgan vaqt (bitta buyurtma uchun faqat bir marta xabar ketadi)
alter table public.orders add column if not exists notified_at timestamptz;
-- Savatdan buyurtma: [{product_id, name, price, qty}] — narxlar serverda bazadan qayta hisoblanadi
alter table public.orders add column if not exists items jsonb;

create index if not exists orders_created_at_idx on public.orders (created_at desc);
create index if not exists orders_phone_idx on public.orders (customer_phone, created_at desc);
create index if not exists products_category_idx on public.products (category);

-- ---------- ADMINLAR ----------
-- Faqat shu jadvaldagi foydalanuvchilar admin hisoblanadi.
create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz default now()
);
alter table public.admins enable row level security;   -- siyosat yo'q = API orqali hech kim o'qiy/yoza olmaydi

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- Birinchi marta ishga tushirilganda (admins jadvali bo'sh bo'lsa) — eng birinchi yaratilgan
-- foydalanuvchi admin bo'ladi. Keyingi ishga tushirishlarda hech kim avtomatik admin QILINMAYDI.
do $$
begin
  if not exists (select 1 from public.admins) then
    insert into public.admins (user_id)
    select id from auth.users order by created_at asc limit 1;
  end if;
end $$;

-- Yangi admin qo'shish (emailni almashtiring):
--   insert into public.admins (user_id) select id from auth.users where email = 'yangi@admin.com' on conflict do nothing;

-- ---------- BUYURTMA: tekshiruvlar va narx/nomni serverda to'ldirish ----------
create or replace function public.orders_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  p_name text;
  p_price numeric;
  p_stock boolean;
  recent int;
  recent_all int;
  it jsonb;
  pid uuid;
  qty int;
  new_items jsonb := '[]'::jsonb;
  total numeric := 0;
  cnt int := 0;
  first_pid uuid;
  names text := '';
begin
  if new.items is not null and jsonb_typeof(new.items) = 'array' and jsonb_array_length(new.items) > 0 then
    -- Savat: har bir qator bazadagi mahsulot bilan tekshiriladi, narx bazadan olinadi
    if jsonb_array_length(new.items) > 10 then
      raise exception 'invalid_items' using errcode = 'P0001';
    end if;
    for it in select value from jsonb_array_elements(new.items) loop
      begin
        pid := (it->>'product_id')::uuid;
        qty := coalesce((it->>'qty')::int, 1);
      exception when others then
        raise exception 'invalid_items' using errcode = 'P0001';
      end;
      if qty < 1 or qty > 10 then
        raise exception 'invalid_items' using errcode = 'P0001';
      end if;
      select name_uz, price, coalesce(in_stock, true) into p_name, p_price, p_stock
      from public.products where id = pid;
      if not found then
        raise exception 'invalid_items' using errcode = 'P0001';
      end if;
      if not p_stock then
        raise exception 'out_of_stock' using errcode = 'P0001';
      end if;
      cnt := cnt + 1;
      if cnt = 1 then first_pid := pid; end if;
      total := total + p_price * qty;
      names := names || case when cnt > 1 then ', ' else '' end || p_name
                     || case when qty > 1 then ' ×' || qty else '' end;
      new_items := new_items || jsonb_build_array(
        jsonb_build_object('product_id', pid, 'name', p_name, 'price', p_price, 'qty', qty));
    end loop;
    new.items := new_items;
    new.product_price := total;
    new.product_name := left(names, 300);
    new.product_id := case when cnt = 1 then first_pid else null end;
  else
    -- Bitta soat: mahsulot nomi va narxi bazadan olinadi (mijoz yuborgan narxga ishonilmaydi)
    new.items := null;
    if new.product_id is null then
      raise exception 'invalid_items' using errcode = 'P0001';
    end if;
    select name_uz, price, coalesce(in_stock, true) into p_name, p_price, p_stock
    from public.products where id = new.product_id;
    if not found then
      raise exception 'invalid_items' using errcode = 'P0001';
    end if;
    if not p_stock then
      raise exception 'out_of_stock' using errcode = 'P0001';
    end if;
    new.product_name := p_name;
    new.product_price := p_price;
  end if;

  -- Spamdan himoya: bitta telefon raqamidan 10 daqiqada 3 tadan ko'p buyurtma qabul qilinmaydi
  select count(*) into recent
  from public.orders
  where customer_phone = new.customer_phone
    and created_at > now() - interval '10 minutes';
  if recent >= 3 then
    raise exception 'too_many_orders' using errcode = 'P0001';
  end if;

  -- Ommaviy hujumdan himoya: butun saytga 10 daqiqada 40 tadan ko'p buyurtma qabul qilinmaydi
  select count(*) into recent_all
  from public.orders
  where created_at > now() - interval '10 minutes';
  if recent_all >= 40 then
    raise exception 'too_many_orders' using errcode = 'P0001';
  end if;

  new.status := 'new';
  new.notified_at := null;
  return new;
end;
$$;

drop trigger if exists orders_before_insert on public.orders;
create trigger orders_before_insert
  before insert on public.orders
  for each row execute function public.orders_before_insert();

-- ---------- TELEGRAM XABARI: faqat haqiqiy buyurtma uchun, bir martalik ----------
-- Netlify funksiyasi buyurtma ma'lumotini mijozdan EMAS, shu yerdan oladi.
-- Buyurtma ID sini faqat uni yaratgan mijoz biladi (tasodifiy UUID), 15 daqiqa ichida, bir marta.
drop function if exists public.claim_order_notification(uuid);
create or replace function public.claim_order_notification(p_order_id uuid)
returns table (
  id uuid, product_id uuid, product_name text, product_price numeric,
  customer_name text, customer_phone text, customer_region text,
  customer_address text, comment text, items jsonb
)
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  with upd as (
    update public.orders o
       set notified_at = now()
     where o.id = p_order_id
       and o.notified_at is null
       and o.created_at > now() - interval '15 minutes'
    returning o.id, o.product_id, o.product_name, o.product_price,
              o.customer_name, o.customer_phone, o.customer_region,
              o.customer_address, o.comment, o.items
  )
  select upd.id, upd.product_id, upd.product_name, upd.product_price,
         upd.customer_name, upd.customer_phone, upd.customer_region,
         upd.customer_address, upd.comment, upd.items
  from upd;
end;
$$;
revoke all on function public.claim_order_notification(uuid) from public;
grant execute on function public.claim_order_notification(uuid) to anon, authenticated;

-- Telegram yuborilmay qolsa — keyinroq qayta urinish uchun belgini qaytarish
create or replace function public.release_order_notification(p_order_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.orders
     set notified_at = null
   where id = p_order_id
     and notified_at > now() - interval '2 minutes';
$$;
revoke all on function public.release_order_notification(uuid) from public;
grant execute on function public.release_order_notification(uuid) to anon, authenticated;

-- ---------- XAVFSIZLIK SIYOSATLARI (RLS) ----------
alter table public.products enable row level security;
alter table public.orders enable row level security;

drop policy if exists "Public can read products" on public.products;
drop policy if exists "Authenticated can insert products" on public.products;
drop policy if exists "Authenticated can update products" on public.products;
drop policy if exists "Authenticated can delete products" on public.products;
drop policy if exists "Public can insert orders" on public.orders;
drop policy if exists "Authenticated can insert orders" on public.orders;
drop policy if exists "Authenticated can read orders" on public.orders;
drop policy if exists "Authenticated can update orders" on public.orders;
drop policy if exists "Authenticated can delete orders" on public.orders;
drop policy if exists products_read_all on public.products;
drop policy if exists products_admin_insert on public.products;
drop policy if exists products_admin_update on public.products;
drop policy if exists products_admin_delete on public.products;
drop policy if exists orders_public_insert on public.orders;
drop policy if exists orders_admin_select on public.orders;
drop policy if exists orders_admin_update on public.orders;
drop policy if exists orders_admin_delete on public.orders;

-- Mahsulotlar: hamma ko'ra oladi, faqat admin o'zgartiradi
create policy products_read_all on public.products
  for select using (true);
create policy products_admin_insert on public.products
  for insert to authenticated with check (public.is_admin());
create policy products_admin_update on public.products
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy products_admin_delete on public.products
  for delete to authenticated using (public.is_admin());

-- Buyurtmalar: mijoz faqat YARATA oladi (o'qiy olmaydi), faqat admin ko'radi va boshqaradi
create policy orders_public_insert on public.orders
  for insert to anon, authenticated
  with check (
    customer_name is not null and char_length(customer_name) between 2 and 100
    and customer_phone is not null and customer_phone ~ '^\+998[0-9]{9}$'
    and (customer_region is null or char_length(customer_region) <= 100)
    and (customer_address is null or char_length(customer_address) <= 300)
    and (comment is null or char_length(comment) <= 500)
  );
create policy orders_admin_select on public.orders
  for select to authenticated using (public.is_admin());
create policy orders_admin_update on public.orders
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy orders_admin_delete on public.orders
  for delete to authenticated using (public.is_admin());

-- ---------- BUYURTMA HOLATINI KUZATISH (mijoz uchun) ----------
-- Mijoz buyurtma raqami (8 belgi) VA telefon raqamini kiritsa, faqat holatni ko'radi.
create or replace function public.track_order(p_code text, p_phone text)
returns table (code text, status text, product_name text, product_price numeric, created_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select upper(substr(o.id::text, 1, 8)), o.status, o.product_name, o.product_price, o.created_at
  from public.orders o
  where length(p_code) = 8
    and lower(substr(o.id::text, 1, 8)) = lower(p_code)
    and o.customer_phone = p_phone
  limit 1;
$$;
revoke all on function public.track_order(text, text) from public;
grant execute on function public.track_order(text, text) to anon, authenticated;

-- ---------- SHARHLAR (moderatsiya bilan) ----------
-- Mijoz sharh yozadi → "pending" holatda saqlanadi → admin tasdiqlagandan keyingina saytda ko'rinadi.
create table if not exists public.reviews (
  id uuid primary key default uuid_generate_v4(),
  product_id uuid references public.products(id) on delete cascade,
  author_name text not null,
  rating int not null check (rating between 1 and 5),
  body text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz default now()
);
create index if not exists reviews_product_idx on public.reviews (product_id, status, created_at desc);
alter table public.reviews enable row level security;

create or replace function public.reviews_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  recent_product int;
  recent_all int;
begin
  select count(*) into recent_product from public.reviews
   where product_id = new.product_id and created_at > now() - interval '10 minutes';
  select count(*) into recent_all from public.reviews
   where created_at > now() - interval '10 minutes';
  if recent_product >= 5 or recent_all >= 20 then
    raise exception 'too_many_reviews' using errcode = 'P0001';
  end if;
  new.status := 'pending';
  return new;
end;
$$;
drop trigger if exists reviews_before_insert on public.reviews;
create trigger reviews_before_insert
  before insert on public.reviews
  for each row execute function public.reviews_before_insert();

drop policy if exists reviews_read on public.reviews;
drop policy if exists reviews_public_insert on public.reviews;
drop policy if exists reviews_admin_update on public.reviews;
drop policy if exists reviews_admin_delete on public.reviews;

create policy reviews_read on public.reviews
  for select using (status = 'approved' or public.is_admin());
create policy reviews_public_insert on public.reviews
  for insert to anon, authenticated
  with check (
    product_id is not null
    and char_length(author_name) between 2 and 60
    and rating between 1 and 5
    and char_length(body) between 5 and 1000
  );
create policy reviews_admin_update on public.reviews
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy reviews_admin_delete on public.reviews
  for delete to authenticated using (public.is_admin());

-- Chegirma narxi manfiy bo'lmasligi kerak
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'products_old_price_nonneg') then
    alter table public.products add constraint products_old_price_nonneg
      check (old_price is null or old_price >= 0) not valid;
  end if;
end $$;

-- ---------- RASMLAR UCHUN OMBOR (Storage) ----------
-- Faqat rasm fayllari, har biri 5 MB dan oshmasligi kerak.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('products', 'products', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = true,
      file_size_limit = 5242880,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists products_bucket_admin_insert on storage.objects;
drop policy if exists products_bucket_admin_update on storage.objects;
drop policy if exists products_bucket_admin_delete on storage.objects;

create policy products_bucket_admin_insert on storage.objects
  for insert to authenticated with check (bucket_id = 'products' and public.is_admin());
create policy products_bucket_admin_update on storage.objects
  for update to authenticated using (bucket_id = 'products' and public.is_admin());
create policy products_bucket_admin_delete on storage.objects
  for delete to authenticated using (bucket_id = 'products' and public.is_admin());
