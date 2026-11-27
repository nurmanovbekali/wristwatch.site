-- Test yordamchilari. Natijalar t.results jadvalida.
create schema if not exists t;
grant usage on schema t to public;
create table if not exists t.results (name text, ok boolean, detail text);
create table if not exists t.kv (k text primary key, v jsonb);
grant all on all tables in schema t to public;

create or replace function t.ok(p_name text, p_cond boolean, p_detail text default null) returns void
  language plpgsql security definer as $$
begin
  insert into t.results values (p_name, coalesce(p_cond, false), case when coalesce(p_cond,false) then null else p_detail end);
end $$;

create or replace function t.put(p_k text, p_v jsonb) returns void language sql security definer as
$$ insert into t.kv values (p_k, p_v) on conflict (k) do update set v = excluded.v $$;
create or replace function t.get(p_k text) returns jsonb language sql security definer as
$$ select v from t.kv where k = p_k $$;
create or replace function t.jget(p_k text, p_field text) returns text language sql security definer as
$$ select v->>p_field from t.kv where k = p_k $$;

-- SQL ni joriy rol bilan bajarib, jsonb natijani saqlaydi
create or replace function t.call(p_key text, p_sql text) returns void language plpgsql as $$
declare r jsonb;
begin
  execute p_sql into r;
  perform t.put(p_key, r);
end $$;

-- Skalyar natija (joriy rol bilan)
create or replace function t.scalar(p_sql text) returns text language plpgsql as $$
declare r text;
begin
  execute p_sql into r;
  return r;
end $$;

create or replace function t.eq(p_name text, p_actual text, p_expected text) returns void language plpgsql as $$
begin
  perform t.ok(p_name, p_actual is not distinct from p_expected, format('expected %L got %L', p_expected, p_actual));
end $$;

create or replace function t.expect_err(p_name text, p_sql text, p_pattern text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
    perform t.ok(p_name, false, 'xato kutilgan edi, lekin chiqmadi');
  exception when others then
    perform t.ok(p_name, sqlerrm ilike '%' || p_pattern || '%', 'kutilgan: ' || p_pattern || ' | olingan: ' || sqlerrm);
  end;
end $$;

create or replace function t.expect_ok(p_name text, p_sql text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
    perform t.ok(p_name, true);
  exception when others then
    perform t.ok(p_name, false, 'kutilmagan xato: ' || sqlerrm);
  end;
end $$;

-- Qat'iy oynalar (600/900/3600 s) chegarasiga yaqin bo'lsa kutadi — testlar tasodifan yangi oynaga tushib qolmasin
create or replace function t.wait_window_safe() returns void language plpgsql as $$
declare w int; left_s numeric; worst numeric := 999999;
begin
  foreach w in array array[600, 900, 3600] loop
    left_s := w - mod(extract(epoch from now())::numeric, w);
    if left_s < worst then worst := left_s; end if;
  end loop;
  if worst < 60 then perform pg_sleep(worst + 1); end if;
end $$;

-- DML bajarib, ta'sirlangan qatorlar sonini qaytaradi (joriy rol va RLS bilan)
create or replace function t.affected(p_sql text) returns text language plpgsql as $$
declare n bigint;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return n::text;
end $$;
