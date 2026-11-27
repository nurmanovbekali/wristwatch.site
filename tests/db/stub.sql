-- Supabase muhitining MINIMAL taqlidi (faqat testlar uchun). Bu haqiqiy Supabase EMAS.
-- Maqsad: schema.sql dagi SQL mantiqini (ruxsatlar, triggerlar, RLS, tezlik chegarasi) lokal PostgreSQL da tekshirish.
-- Supabase'ga xos MUHIM xatti-harakat saqlangan: public sxemadagi yangi funksiyalar va jadvallar
-- default holda anon/authenticated/service_role ga OCHILADI (shuning uchun schema.sql ularni aniq yopishi shart).

-- Rollar klaster darajasida: qayta ishga tushganda xato bermasligi uchun
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
do $$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;

create schema extensions;
create extension "uuid-ossp" with schema extensions;
create extension pgcrypto with schema extensions;
-- Supabase da search_path: "$user", public, extensions
do $$ begin execute format('alter database %I set search_path = "$user", public, extensions', current_database()); end $$;
set search_path = "$user", public, extensions;

create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text, created_at timestamptz default now());
create function auth.uid() returns uuid language sql stable
  as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;

grant usage on schema public, extensions to anon, authenticated, service_role;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
grant all on storage.buckets, storage.objects to anon, authenticated, service_role;

-- Supabase default privileges (haqiqiy loyihalarda ham shunday): yangi ob'ektlar uch rolga ochiq
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;

-- Foydalanuvchilar schema.sql DAN OLDIN mavjud (eski kod bu holatda "eng birinchi foydalanuvchi"ni avtomatik admin qilardi)
insert into auth.users (id, email, created_at) values
  ('00000000-0000-4000-8000-0000000000a1', 'admin@test', now() - interval '2 days'),
  ('00000000-0000-4000-8000-0000000000b2', 'user@test',  now() - interval '1 day');
