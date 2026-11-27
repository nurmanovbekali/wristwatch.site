-- =====================================================================
--  WristWatch.uz — Supabase sxemasi (v4, "production hardening")
--  Supabase > SQL Editor ga HAMMA matnni nusxalab, "Run" tugmasini bosing.
--  Qayta-qayta ishga tushirish XAVFSIZ (mavjud ma'lumotlar o'chmaydi). v1.3 ustidan ham ishlaydi (migratsiya).
--
--  v4 da NIMA O'ZGARDI (qisqacha):
--   * claim/release_order_notification faqat service_role ga ochiq (anon/authenticated dan olib tashlandi).
--   * Birinchi foydalanuvchini avtomatik admin qilish OLIB TASHLANDI. Admin faqat qo'lda: supabase/add_admin.sql.
--   * Buyurtma FAQAT place_order() RPC orqali yaratiladi (jadvalga to'g'ridan-to'g'ri INSERT yopiq).
--     Narx, nom, vaqt, holat serverda belgilanadi; takroriy savat qatorlari birlashtiriladi.
--   * Kuzatish: UUID prefiksi o'rniga tasodifiy 128-bit token (bazada faqat SHA-256 hash). Eski buyurtmalar
--     eski 8 belgili kod bilan (legacy_tracking) kuzatiladi, lekin qattiq cheklov bilan.
--   * Tezlik chegaralari: bazadagi atomik hisoblagich (rate_limits) — parallel so'rovlarda ham aniq ishlaydi.
--   * Sharhlar: submit_review() RPC; xaridor tokeni bilan "tasdiqlangan xarid" belgisi; review_summary() — to'g'ri reyting.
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

-- ADMIN TAYINLASH: AVTOMATIK EMAS. Hech kim o'zi admin bo'lmaydi (eng birinchi foydalanuvchi ham).
-- Admin faqat QO'LDA, UUID bo'yicha qo'shiladi: supabase/add_admin.sql ga qarang.
-- Mavjud adminlar (v1.3 dan) o'zgarmaydi.


-- ---------- v4: yangi ustunlar ----------
-- Kuzatish tokeni: bazada FAQAT SHA-256 hash (32 bayt). Tokenning o'zi faqat mijozga bir marta qaytariladi.
alter table public.orders add column if not exists tracking_token_hash bytea;
create unique index if not exists orders_tracking_token_hash_idx on public.orders (tracking_token_hash) where tracking_token_hash is not null;

-- legacy_tracking: v1.3 dan oldingi (tokensiz) buyurtmalar. Ustun BIRINCHI marta qo'shilganda mavjud barcha qatorlar
-- legacy=true bo'ladi (eski 8 belgili kod bilan kuzatish davom etadi). Keyin default=false: yangi buyurtmalar legacy EMAS.
-- Qayta ishga tushirishda bu blok hech narsani o'zgartirmaydi (yangi buyurtmalar legacy bo'lib qolmaydi).
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'orders' and column_name = 'legacy_tracking') then
    alter table public.orders add column legacy_tracking boolean not null default true;
    alter table public.orders alter column legacy_tracking set default false;
  end if;
end $$;

-- Buyurtma holati faqat shu qiymatlardan biri bo'lishi mumkin (mavjud qatorlarni tekshirmaydi, yangilanishlarni tekshiradi)
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'orders_status_valid') then
    alter table public.orders add constraint orders_status_valid
      check (status in ('new', 'processing', 'done', 'cancelled')) not valid;
  end if;
end $$;

-- ---------- TEZLIK CHEGARASI (durable, atomik) ----------
-- Oddiy COUNT(*) parallel so'rovlarda kafolat bermaydi (ikkita tranzaksiya bir vaqtda "hali limit yo'q" deb o'qiydi).
-- Bu yerda har bir (bucket, key) uchun BITTA qator bor; INSERT .. ON CONFLICT DO UPDATE qator qulfini oladi,
-- shuning uchun parallel so'rovlar navbat bilan sanaladi. Oyna — qat'iy (fixed window), epoch ga tekislangan.
create table if not exists public.rate_limits (
  bucket text not null,
  key text not null,
  window_start timestamptz not null,
  hits int not null default 0,
  primary key (bucket, key)
);
alter table public.rate_limits enable row level security;   -- siyosat yo'q + huquqlar olib tashlangan: API orqali kirib bo'lmaydi
revoke all on public.rate_limits from public, anon, authenticated;

create or replace function public._rl_allow(p_bucket text, p_key text, p_limit int, p_window_s int)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  ws timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_s) * p_window_s);
  h int;
begin
  insert into public.rate_limits as r (bucket, key, window_start, hits)
  values (p_bucket, left(coalesce(p_key, ''), 200), ws, 1)
  on conflict (bucket, key) do update
    set hits = case when r.window_start = excluded.window_start then r.hits + 1 else 1 end,
        window_start = excluded.window_start
  returning hits into h;
  return h <= p_limit;
end;
$$;

-- Mijoz IP si (faqat Cloudflare sarlavhalari: ular mijoz tomonidan o'zgartirib bo'lmaydi). Xom IP SAQLANMAYDI — faqat hash.
create or replace function public._client_ip_hash()
returns text
language plpgsql
stable
set search_path = public
as $$
declare
  h jsonb;
  ip text;
begin
  begin
    h := nullif(current_setting('request.headers', true), '')::jsonb;
  exception when others then
    return null;
  end;
  if h is null then return null; end if;
  ip := nullif(trim(h ->> 'cf-connecting-ip'), '');
  if ip is null then ip := nullif(trim(h ->> 'x-real-ip'), ''); end if;
  if ip is null then return null; end if;
  return encode(sha256(convert_to('ww-ip:' || left(ip, 64), 'UTF8')), 'hex');
end;
$$;

-- Eski qatorlarni vaqti-vaqti bilan tozalash (jadval o'smasligi uchun)
create or replace function public._rl_cleanup()
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.rate_limits where window_start < now() - interval '1 day';
$$;

-- ---------- BUYURTMA: serverda yaxlitlik (har qanday INSERT yo'li uchun) ----------
-- Mijoz yuborgan narx, nom, vaqt, holat, notified_at, legacy_tracking e'tiborga OLINMAYDI.
-- Narx/nom FAQAT products jadvalidan. Takroriy qatorlar birlashtiriladi. Soni: har mahsulotdan 1..10, ko'pi bilan 10 xil mahsulot.
create or replace function public.orders_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  it jsonb;
  n int;
  pid uuid;
  qty int;
  idx int;
  pids uuid[] := '{}';
  qtys int[] := '{}';
  p_name text;
  p_price numeric;
  p_stock boolean;
  new_items jsonb := '[]'::jsonb;
  total numeric := 0;
  names text := '';
  i int;
begin
  -- 1) Qatorlarni yig'ish va tekshirish (savat yoki bitta mahsulot)
  if new.items is not null and jsonb_typeof(new.items) <> 'null' then
    if jsonb_typeof(new.items) <> 'array' or jsonb_array_length(new.items) = 0 or jsonb_array_length(new.items) > 20 then
      raise exception 'invalid_items' using errcode = 'P0001';
    end if;
    for it in select value from jsonb_array_elements(new.items) loop
      if jsonb_typeof(it) <> 'object'
         or jsonb_typeof(it -> 'product_id') is distinct from 'string'
         or (it ->> 'product_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        raise exception 'invalid_items' using errcode = 'P0001';
      end if;
      pid := (it ->> 'product_id')::uuid;
      if it ? 'qty' then
        if jsonb_typeof(it -> 'qty') is distinct from 'number' or (it ->> 'qty') !~ '^[0-9]{1,4}$' then
          raise exception 'invalid_items' using errcode = 'P0001';
        end if;
        qty := (it ->> 'qty')::int;
      else
        qty := 1;
      end if;
      if qty < 1 or qty > 10 then
        raise exception 'invalid_items' using errcode = 'P0001';
      end if;
      idx := array_position(pids, pid);
      if idx is null then
        pids := pids || pid;
        qtys := qtys || qty;
      else
        qtys[idx] := qtys[idx] + qty;          -- takroriy qator: birlashtiriladi
      end if;
    end loop;
  else
    if new.product_id is null then
      raise exception 'invalid_items' using errcode = 'P0001';
    end if;
    pids := array[new.product_id];
    qtys := array[1];
  end if;

  n := coalesce(array_length(pids, 1), 0);
  if n < 1 or n > 10 then
    raise exception 'invalid_items' using errcode = 'P0001';
  end if;

  -- 2) Har bir mahsulot bazadan: nom, narx, mavjudlik. Bitta mahsulot bo'yicha jami son <= 10.
  for i in 1 .. n loop
    if qtys[i] > 10 then
      raise exception 'invalid_items' using errcode = 'P0001';
    end if;
    select name_uz, price, coalesce(in_stock, true) into p_name, p_price, p_stock
      from public.products where id = pids[i];
    if not found then
      raise exception 'invalid_items' using errcode = 'P0001';
    end if;
    if not p_stock then
      raise exception 'out_of_stock' using errcode = 'P0001';
    end if;
    if p_price is null or p_price <= 0 then
      raise exception 'invalid_items' using errcode = 'P0001';
    end if;
    total := total + p_price * qtys[i];
    names := names || case when i > 1 then ', ' else '' end || p_name
                   || case when qtys[i] > 1 then ' ×' || qtys[i] else '' end;
    new_items := new_items || jsonb_build_array(
      jsonb_build_object('product_id', pids[i], 'name', p_name, 'price', p_price, 'qty', qtys[i]));
  end loop;

  if new.items is not null and jsonb_typeof(new.items) <> 'null' then
    new.items := new_items;
    new.product_id := case when n = 1 then pids[1] else null end;
  else
    new.items := null;                                   -- bitta mahsulot: v1.3 bilan bir xil ko'rinish
    new.product_id := pids[1];
  end if;
  new.product_price := total;
  new.product_name := left(names, 300);

  -- 3) Mijoz belgilay olmaydigan maydonlar
  new.created_at := now();
  new.status := 'new';
  new.notified_at := null;
  new.legacy_tracking := false;
  return new;
end;
$$;

drop trigger if exists orders_before_insert on public.orders;
create trigger orders_before_insert
  before insert on public.orders
  for each row execute function public.orders_before_insert();

-- Buyurtma qatorlarini {name, qty, price} ko'rinishida beradi (tracking uchun; hech qanday PII yo'q)
create or replace function public._order_items_json(o public.orders)
returns jsonb
language sql
stable
set search_path = public
as $$
  select case
    when o.items is not null and jsonb_typeof(o.items) = 'array' and jsonb_array_length(o.items) > 0 then
      (select coalesce(jsonb_agg(jsonb_build_object('name', e ->> 'name', 'qty', coalesce((e ->> 'qty')::int, 1), 'price', coalesce((e ->> 'price')::numeric, 0))), '[]'::jsonb)
         from jsonb_array_elements(o.items) e)
    else jsonb_build_array(jsonb_build_object('name', o.product_name, 'qty', 1, 'price', o.product_price))
  end;
$$;

-- ---------- BUYURTMA YARATISH (yagona yo'l) ----------
-- Mijoz brauzeri jadvalga INSERT qila olmaydi — faqat shu funksiya orqali. Tekshiruv, tezlik chegarasi, token yaratish serverda.
create or replace function public.place_order(
  p_name text,
  p_phone text,
  p_region text default null,
  p_address text default null,
  p_comment text default null,
  p_product_id uuid default null,
  p_items jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_phone text := btrim(coalesce(p_phone, ''));
  v_token text;
  v_ip text := public._client_ip_hash();
  o public.orders;
begin
  if char_length(v_name) < 2 or char_length(v_name) > 100
     or v_phone !~ '^\+998[0-9]{9}$'
     or char_length(coalesce(p_region, '')) > 100
     or char_length(coalesce(p_address, '')) > 300
     or char_length(coalesce(p_comment, '')) > 500 then
    raise exception 'invalid_customer' using errcode = 'P0001';
  end if;

  -- Durable, atomik chegaralar (xato bilan tugasa tranzaksiya bekor bo'ladi va hisoblagich ham qaytadi)
  if not public._rl_allow('order_phone', v_phone, 3, 600) then
    raise exception 'too_many_orders' using errcode = 'P0001';
  end if;
  if v_ip is not null and not public._rl_allow('order_ip', v_ip, 20, 600) then
    raise exception 'too_many_orders' using errcode = 'P0001';
  end if;
  if not public._rl_allow('order_all', '*', 40, 600) then
    raise exception 'too_many_orders' using errcode = 'P0001';
  end if;

  -- 128 bit kriptografik tasodifiy token (buyurtma UUID sidan hosil qilinmaydi). Bazada faqat hash.
  v_token := encode(gen_random_bytes(16), 'hex');

  insert into public.orders (product_id, items, customer_name, customer_phone, customer_region, customer_address, comment, tracking_token_hash)
  values (p_product_id, p_items, v_name, v_phone, nullif(btrim(coalesce(p_region, '')), ''),
          nullif(btrim(coalesce(p_address, '')), ''), nullif(btrim(coalesce(p_comment, '')), ''),
          sha256(convert_to(v_token, 'UTF8')))
  returning * into o;

  if random() < 0.02 then perform public._rl_cleanup(); end if;

  return jsonb_build_object(
    'ok', true,
    'id', o.id,
    'ref', upper(left(o.id::text, 8)),
    'tracking_token', v_token,
    'total', o.product_price,
    'items', public._order_items_json(o),
    'created_at', o.created_at
  );
end;
$$;

-- ---------- TELEGRAM XABARI: faqat service_role (Netlify serveri) ----------
-- Buyurtma ID sini faqat uni yaratgan mijoz biladi (tasodifiy UUID), 15 daqiqa ichida, bir marta.
-- MUHIM: bu funksiyalar SECURITY DEFINER va mijoz ma'lumotini (PII) qaytaradi — anon/authenticated ga HECH QACHON ochilmaydi.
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

-- ---------- BUYURTMANI KUZATISH (mijoz uchun) ----------
-- Token (128 bit) + telefon. Faqat minimal ma'lumot: ref, holat, sana, jami, qatorlar (nom/son/narx).
-- Manzil, izoh, ism, telefon QAYTARILMAYDI. Urinishlar (xato ham) bazada sanaladi: funksiya xato ko'tarmaydi, shuning uchun hisoblagich saqlanadi.
-- Eski (v1.3) buyurtmalar: 8 belgili kod + telefon, lekin qattiqroq chegara bilan (soatiga 5).
-- v1.3 da qaytish turi "table(...)" edi; v4 da jsonb. PostgreSQL turi o'zgargan funksiyani "create or replace" bilan almashtirmaydi.
drop function if exists public.track_order(text, text);
create or replace function public.track_order(p_code text, p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phone text := btrim(coalesce(p_phone, ''));
  v_code text := lower(regexp_replace(coalesce(p_code, ''), '[^0-9a-zA-Z]', '', 'g'));
  v_ip text := public._client_ip_hash();
  o public.orders;
  found_row boolean := false;
begin
  if not public._rl_allow('track_phone', v_phone, 10, 900)
     or (v_ip is not null and not public._rl_allow('track_ip', v_ip, 60, 900))
     or not public._rl_allow('track_all', '*', 600, 900) then
    return jsonb_build_object('ok', false, 'error', 'rate_limited');
  end if;

  if v_phone !~ '^\+998[0-9]{9}$' then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;

  if v_code ~ '^[0-9a-f]{32}$' then
    select * into o from public.orders
     where tracking_token_hash = sha256(convert_to(v_code, 'UTF8'))
       and customer_phone = v_phone
     limit 1;
    found_row := found;
  elsif v_code ~ '^[0-9a-f]{8}$' then
    if not public._rl_allow('track_legacy_phone', v_phone, 5, 3600)
       or (v_ip is not null and not public._rl_allow('track_legacy_ip', v_ip, 20, 3600)) then
      return jsonb_build_object('ok', false, 'error', 'rate_limited');
    end if;
    select * into o from public.orders
     where legacy_tracking
       and lower(left(id::text, 8)) = v_code
       and customer_phone = v_phone
     limit 1;
    found_row := found;
  end if;

  if not found_row then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  return jsonb_build_object(
    'ok', true,
    'ref', upper(left(o.id::text, 8)),
    'status', o.status,
    'created_at', o.created_at,
    'total', o.product_price,
    'items', public._order_items_json(o)
  );
end;
$$;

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

create policy products_read_all on public.products
  for select using (true);
create policy products_admin_insert on public.products
  for insert to authenticated with check (public.is_admin());
create policy products_admin_update on public.products
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy products_admin_delete on public.products
  for delete to authenticated using (public.is_admin());

-- Buyurtmalar: mijoz jadvalga UMUMAN kira olmaydi (INSERT siyosati yo'q va huquq olib tashlangan) — faqat place_order() RPC.
create policy orders_admin_select on public.orders
  for select to authenticated using (public.is_admin());
create policy orders_admin_update on public.orders
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy orders_admin_delete on public.orders
  for delete to authenticated using (public.is_admin());

revoke all on public.orders from public, anon, authenticated;
grant select, update, delete on public.orders to authenticated;

-- ---------- SHARHLAR (moderatsiya + xarid tasdig'i) ----------
create table if not exists public.reviews (
  id uuid primary key default uuid_generate_v4(),
  product_id uuid references public.products(id) on delete cascade,
  author_name text not null,
  rating int not null check (rating between 1 and 5),
  body text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz default now()
);
-- verified_purchase: FAQAT submit_review() haqiqiy buyurtma tokeni + telefon + "done" holatni tekshirgandan keyin true qiladi.
-- Eski sharhlar (v1.3) tekshirilmagan: false.
alter table public.reviews add column if not exists verified_purchase boolean not null default false;
create index if not exists reviews_product_idx on public.reviews (product_id, status, created_at desc);
alter table public.reviews enable row level security;

-- Sharh <-> buyurtma bog'lanishi MAXFIY jadvalda (reviews ga order_id qo'shilmaydi — u ommaga ko'rinadi).
-- Bir buyurtmadagi bir mahsulotga bitta sharh.
create table if not exists public.review_verifications (
  review_id uuid primary key references public.reviews(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (order_id, product_id)
);
alter table public.review_verifications enable row level security;
revoke all on public.review_verifications from public, anon, authenticated;

-- Har qanday INSERT yo'lida holat majburan "pending" (moderatsiyani aylanib o'tib bo'lmaydi)
create or replace function public.reviews_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.status := 'pending';
  new.verified_purchase := false;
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
create policy reviews_admin_update on public.reviews
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy reviews_admin_delete on public.reviews
  for delete to authenticated using (public.is_admin());

revoke insert on public.reviews from public, anon, authenticated;   -- faqat submit_review() RPC

create or replace function public.submit_review(
  p_product_id uuid,
  p_author_name text,
  p_rating int,
  p_body text,
  p_token text default null,
  p_phone text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := btrim(coalesce(p_author_name, ''));
  v_body text := btrim(coalesce(p_body, ''));
  v_code text := lower(regexp_replace(coalesce(p_token, ''), '[^0-9a-zA-Z]', '', 'g'));
  v_phone text := btrim(coalesce(p_phone, ''));
  v_ip text := public._client_ip_hash();
  v_verified boolean := false;
  v_order public.orders;
  v_review_id uuid;
  v_has boolean;
begin
  if p_product_id is null or p_rating is null or p_rating < 1 or p_rating > 5
     or char_length(v_name) < 2 or char_length(v_name) > 60
     or char_length(v_body) < 5 or char_length(v_body) > 1000
     or not exists (select 1 from public.products where id = p_product_id) then
    raise exception 'invalid_review' using errcode = 'P0001';
  end if;

  -- Xaridni tasdiqlash (ixtiyoriy). Xatolar xato ko'tarmaydi (urinishlar hisoblagichda saqlanadi), {ok:false,error} qaytaradi.
  if char_length(btrim(coalesce(p_token, ''))) > 0 or v_phone <> '' then
    if not public._rl_allow('track_phone', v_phone, 10, 900)
       or (v_ip is not null and not public._rl_allow('track_ip', v_ip, 60, 900)) then
      return jsonb_build_object('ok', false, 'error', 'rate_limited');
    end if;
    if v_code !~ '^[0-9a-f]{32}$' or v_phone !~ '^\+998[0-9]{9}$' then
      return jsonb_build_object('ok', false, 'error', 'purchase_not_verified');
    end if;
    select * into v_order from public.orders
     where tracking_token_hash = sha256(convert_to(v_code, 'UTF8')) and customer_phone = v_phone
     limit 1;
    if not found then
      return jsonb_build_object('ok', false, 'error', 'purchase_not_verified');
    end if;
    if v_order.status is distinct from 'done' then
      return jsonb_build_object('ok', false, 'error', 'order_not_completed');
    end if;
    v_has := v_order.product_id = p_product_id
             or (v_order.items is not null and jsonb_typeof(v_order.items) = 'array'
                 and exists (select 1 from jsonb_array_elements(v_order.items) e where e ->> 'product_id' = p_product_id::text));
    if not coalesce(v_has, false) then
      return jsonb_build_object('ok', false, 'error', 'purchase_not_verified');
    end if;
    if exists (select 1 from public.review_verifications where order_id = v_order.id and product_id = p_product_id) then
      return jsonb_build_object('ok', false, 'error', 'already_reviewed');
    end if;
    v_verified := true;
  end if;

  -- Sharh spamidan durable himoya (haqiqiy sharh yaratilishidan oldin)
  if not public._rl_allow('review_product', p_product_id::text, 5, 600)
     or (v_ip is not null and not public._rl_allow('review_ip', v_ip, 10, 600))
     or not public._rl_allow('review_all', '*', 20, 600) then
    raise exception 'too_many_reviews' using errcode = 'P0001';
  end if;

  begin
    insert into public.reviews (product_id, author_name, rating, body)
    values (p_product_id, v_name, p_rating, v_body)
    returning id into v_review_id;

    if v_verified then
      insert into public.review_verifications (review_id, order_id, product_id)
      values (v_review_id, v_order.id, p_product_id);
      update public.reviews set verified_purchase = true where id = v_review_id;
    end if;
  exception when unique_violation then
    -- parallel takroriy urinish: blok ichidagi sharh ham bekor qilinadi (subtranzaksiya)
    return jsonb_build_object('ok', false, 'error', 'already_reviewed');
  end;

  return jsonb_build_object('ok', true, 'verified', v_verified, 'status', 'pending');
end;
$$;

-- To'g'ri reyting: BARCHA tasdiqlangan (approved) sharhlardan, oxirgi 50 tadan emas.
create or replace function public.review_summary(p_product_id uuid)
returns table (review_count int, average_rating numeric, verified_count int)
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::int,
         round(avg(rating)::numeric, 2),
         (count(*) filter (where verified_purchase))::int
    from public.reviews
   where product_id = p_product_id and status = 'approved';
$$;

-- Chegirma narxi manfiy bo'lmasligi kerak
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'products_old_price_nonneg') then
    alter table public.products add constraint products_old_price_nonneg
      check (old_price is null or old_price >= 0) not valid;
  end if;
end $$;

-- ---------- FUNKSIYA RUXSATLARI (oxirida, yagona joyda) ----------
-- Supabase da yangi funksiyalar default holda anon/authenticated ga OCHIQ (PUBLIC dan tashqari!). Shuning uchun
-- "revoke ... from public" YETARLI EMAS — anon va authenticated dan aniq olib tashlanadi, keyin faqat kerakligi beriladi.
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

-- Frontend (anon kalit) chaqira oladigan yagona RPC lar:
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.place_order(text, text, text, text, text, uuid, jsonb) to anon, authenticated;
grant execute on function public.track_order(text, text) to anon, authenticated;
grant execute on function public.submit_review(uuid, text, int, text, text, text) to anon, authenticated;
grant execute on function public.review_summary(uuid) to anon, authenticated;

-- Faqat server (Netlify, SUPABASE_SERVICE_ROLE_KEY) chaqira oladi:
grant execute on function public.claim_order_notification(uuid) to service_role;
grant execute on function public.release_order_notification(uuid) to service_role;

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
