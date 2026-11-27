-- =====================================================================
--  WristWatch.uz — v4 -> v1.3 ORQAGA QAYTARISH (rollback)
--
--  ⚠️ OGOHLANTIRISH: bu skript v1.3 ning XAVFSIZLIK KAMCHILIKLARINI qaytaradi
--  (claim/release anon ga ochiladi, 8 belgili kuzatish kodi, to'g'ridan-to'g'ri INSERT).
--  Faqat v4 da jiddiy nosozlik chiqqanda va vaqtinchalik ishlating, so'ng v4 ga qayting.
--
--  Nima QILINADI: v4 funksiyalari/siyosatlari o'chirilib, v1.3 ning funksiyalari va RLS siyosatlari tiklanadi.
--  Nima QILINMAYDI: ma'lumot O'CHIRILMAYDI. Yangi ustunlar/jadvallar (tracking_token_hash, legacy_tracking,
--  verified_purchase, rate_limits, review_verifications) qoladi — ular v1.3 kodiga xalaqit bermaydi.
--  Admin avtomatik tayinlash TIKLANMAYDI (bu ataylab).
--  Frontendni ham v1.3 ga qaytaring (git revert / eski deploy), aks holda place_order/track_order chaqiruvlari xato beradi.
-- =====================================================================

-- v4 ob'ektlarini olib tashlash
drop function if exists public.place_order(text, text, text, text, text, uuid, jsonb);
drop function if exists public.submit_review(uuid, text, int, text, text, text);
drop function if exists public.review_summary(uuid);
drop function if exists public.track_order(text, text);

-- v1.3 uchun jadval darajasidagi ruxsatlarni tiklash (RLS baribir ishlaydi)
grant select, insert, update, delete on public.orders to anon, authenticated;
grant insert on public.reviews to anon, authenticated;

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

-- v4 yordamchi funksiyalari (endi ishlatilmaydi)
drop function if exists public._order_items_json(public.orders);
drop function if exists public._rl_allow(text, text, int, int);
drop function if exists public._client_ip_hash();
