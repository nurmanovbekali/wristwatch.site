#!/usr/bin/env bash
# =====================================================================
#  WristWatch.uz — baza testlari (lokal, vaqtinchalik PostgreSQL klasteri).
#  HAQIQIY Supabase ishlatilmaydi. Supabase'ning minimal taqlidi: tests/db/stub.sql
#  Talab: PostgreSQL 14+ (initdb, pg_ctl, psql) va pgcrypto/uuid-ossp (postgresql-contrib).
#  Ishlatish:  bash tests/db/run.sh        (yoki: npm run test:db)
#  XAVFLI: bu skript hech qachon mavjud/ishlab turgan bazaga ulanmaydi — o'zining vaqtinchalik klasterini yaratadi.
# =====================================================================
set -uo pipefail
cd "$(dirname "$0")"
ROOT="$(cd ../.. && pwd)"
SCHEMA="$ROOT/supabase/schema.sql"
SCHEMA_V13="$ROOT/supabase/rollback/schema_v1.3.sql"
ADD_ADMIN="$ROOT/supabase/add_admin.sql"

PGBIN="${PG_BIN:-}"
if [ -z "$PGBIN" ]; then
  if command -v pg_config >/dev/null 2>&1; then PGBIN="$(pg_config --bindir)"; fi
  [ -x "$PGBIN/initdb" ] || PGBIN="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)"
fi
[ -x "$PGBIN/initdb" ] || { echo "initdb topilmadi. PG_BIN=/yo'l/postgresql/bin ni o'rnating."; exit 2; }

TMP="$(mktemp -d)"
chmod 755 "$TMP"
AS=""
if [ "$(id -u)" = "0" ]; then
  id postgres >/dev/null 2>&1 || { echo "root sifatida ishlatilmoqda, lekin 'postgres' foydalanuvchisi yo'q"; exit 2; }
  chown postgres:postgres "$TMP"
  AS="runuser -u postgres --"
fi
cleanup() { $AS "$PGBIN/pg_ctl" -D "$TMP/data" -m immediate stop >/dev/null 2>&1; rm -rf "$TMP"; }
trap cleanup EXIT

echo "== PostgreSQL: $("$PGBIN/postgres" --version)"
$AS "$PGBIN/initdb" -D "$TMP/data" -U postgres --auth=trust -E UTF8 >/dev/null || exit 2
$AS "$PGBIN/pg_ctl" -D "$TMP/data" -o "-c listen_addresses='' -k $TMP -c fsync=off -c max_connections=100" -w -l "$TMP/pg.log" start >/dev/null || { cat "$TMP/pg.log"; exit 2; }
PSQL=("$PGBIN/psql" -h "$TMP" -U postgres -X -q -v ON_ERROR_STOP=1)
P() { "${PSQL[@]}" "$@"; }

FAIL=0
summary() { # $1 = db, $2 = title
  local total bad
  total=$(P -d "$1" -tA -c "select count(*) from t.results")
  bad=$(P -d "$1" -tA -c "select count(*) from t.results where not ok")
  echo "-- $2: $((total - bad))/$total PASS"
  if [ "$bad" != "0" ]; then
    FAIL=1
    P -d "$1" -tA -F ' | ' -c "select 'FAIL', name, detail from t.results where not ok"
  fi
}

# ------------------------------------------------------------------ A) xavfsizlik testlari
echo; echo "== A) xavfsizlik / yaxlitlik testlari (schema.sql v4)"
P -c "create database sec" || exit 2
P -d sec -f stub.sql >/dev/null || exit 2
P -d sec -f "$SCHEMA" >/dev/null 2>"$TMP/schema1.err" || { cat "$TMP/schema1.err"; echo "schema.sql 1-marta xato berdi"; exit 1; }
P -d sec -f "$SCHEMA" >/dev/null 2>"$TMP/schema2.err" || { cat "$TMP/schema2.err"; echo "schema.sql 2-marta (idempotentlik) xato berdi"; exit 1; }
echo "-- schema.sql ketma-ket 2 marta xatosiz ishga tushdi (idempotent)"
P -d sec -f security.test.sql >/dev/null || { echo "security.test.sql bajarilmadi"; FAIL=1; }

# add_admin.sql: shablon holida to'xtashi, noto'g'ri UUID da to'xtashi, to'g'ri UUID da admin qo'shishi kerak
if P -d sec -f "$ADD_ADMIN" >/dev/null 2>&1; then R=false; else R=true; fi
P -d sec -c "select t.ok('add_admin.sql: UUID almashtirilmasa (shablon) xato bilan to''xtaydi', $R)" >/dev/null
sed "s/PASTE-USER-UUID-HERE/99999999-9999-4999-8999-999999999999/" "$ADD_ADMIN" > "$TMP/add_admin_missing.sql"
if P -d sec -f "$TMP/add_admin_missing.sql" >/dev/null 2>&1; then R=false; else R=true; fi
P -d sec -c "select t.ok('add_admin.sql: mavjud bo''lmagan foydalanuvchi uchun xato', $R)" >/dev/null
sed "s/PASTE-USER-UUID-HERE/00000000-0000-4000-8000-0000000000b2/" "$ADD_ADMIN" > "$TMP/add_admin_ok.sql"
P -d sec -f "$TMP/add_admin_ok.sql" >/dev/null 2>&1; P -d sec -f "$TMP/add_admin_ok.sql" >/dev/null 2>&1
P -d sec -c "select t.eq('add_admin.sql: UUID bo''yicha admin qo''shildi (qayta ishga tushirish xavfsiz)', (select count(*)::text from public.admins where user_id = '00000000-0000-4000-8000-0000000000b2'), '1')" >/dev/null

# ---- Parallel (concurrency) testlar: alohida jarayonlar, bir vaqtda
gate_run() { # $1=nomi $2=jarayonlar soni $3=sql (stdin ga). Natijalar $TMP/par_$1_N.out
  local name="$1" n="$2" sql="$3" i
  rm -f "$TMP"/par_"$name"_*.out
  ( "${PSQL[@]}" -d sec -c "select pg_advisory_lock(777); select pg_sleep(3);" >/dev/null 2>&1 ) &
  sleep 0.8
  for i in $(seq 1 "$n"); do
    ( printf 'select pg_advisory_lock_shared(777);\n%s\n' "${sql//__I__/$i}" | "$PGBIN/psql" -h "$TMP" -U postgres -X -q -tA -d sec > "$TMP/par_${name}_$i.out" 2>&1 ) &
  done
  wait
}
P -d sec -c "select t.wait_window_safe(); delete from public.rate_limits" >/dev/null

gate_run orders 12 "set role anon;
select 'OK:' || ((public.place_order(p_name=>'Parallel Test', p_phone=>'+998907770001', p_product_id=>'aaaaaaaa-0000-4000-8000-000000000002'))->>'ref');"
OKN=$(grep -l '^OK:' "$TMP"/par_orders_*.out 2>/dev/null | wc -l)
LIM=$(grep -l 'too_many_orders' "$TMP"/par_orders_*.out 2>/dev/null | wc -l)
ROWS=$(P -d sec -tA -c "select count(*) from public.orders where customer_phone = '+998907770001'")
P -d sec -c "select t.ok('parallel: 12 ta bir vaqtdagi buyurtma (bir telefon) -> aynan 3 ta qabul ($OKN), $LIM ta rad, bazada $ROWS qator', $OKN = 3 and $LIM = 9 and $ROWS = 3)" >/dev/null

P -d sec -c "delete from public.rate_limits" >/dev/null
OID=$(P -d sec -tA -c "set role anon; select (public.place_order(p_name=>'Claim Test', p_phone=>'+998907770002', p_product_id=>'aaaaaaaa-0000-4000-8000-000000000002'))->>'id'" | tail -1)
gate_run claims 12 "set role service_role;
select 'CLAIMED:' || count(*) from public.claim_order_notification('$OID');"
CLAIMED=$(cat "$TMP"/par_claims_*.out | grep -o 'CLAIMED:1' | wc -l)
ZERO=$(cat "$TMP"/par_claims_*.out | grep -o 'CLAIMED:0' | wc -l)
P -d sec -c "select t.ok('parallel: 12 ta bir vaqtdagi claim -> aynan 1 ta xabar ($CLAIMED), $ZERO ta bo''sh (takroriy xabar yo''q)', $CLAIMED = 1 and $ZERO = 11)" >/dev/null

P -d sec -c "delete from public.rate_limits" >/dev/null
gate_run reviews 12 "set role anon;
select 'RV:' || ((public.submit_review('aaaaaaaa-0000-4000-8000-000000000004','Parallel __I__',4,'parallel sharh matni __I__'))->>'ok');"
RVOK=$(cat "$TMP"/par_reviews_*.out | grep -o 'RV:true' | wc -l)
RVLIM=$(grep -l 'too_many_reviews' "$TMP"/par_reviews_*.out 2>/dev/null | wc -l)
RVROWS=$(P -d sec -tA -c "select count(*) from public.reviews where product_id = 'aaaaaaaa-0000-4000-8000-000000000004'")
P -d sec -c "select t.ok('parallel: 12 ta bir vaqtdagi sharh (bir mahsulot) -> aynan 5 ta qabul ($RVOK), $RVLIM ta rad, bazada $RVROWS', $RVOK = 5 and $RVLIM = 7 and $RVROWS = 5)" >/dev/null
if [ "$OKN" != "3" ]; then echo "--- debug par_orders_1:"; head -5 "$TMP/par_orders_1.out"; fi
summary sec "A) xavfsizlik/yaxlitlik/parallel"

# ------------------------------------------------------------------ B) migratsiya
echo; echo "== B) v1.3 -> v4 migratsiya (tarixiy ma'lumot saqlanishi)"
P -c "create database mig" || exit 2
P -d mig -f stub.sql >/dev/null || exit 2
P -d mig -f "$SCHEMA_V13" >/dev/null 2>"$TMP/v13.err" || { cat "$TMP/v13.err"; echo "v1.3 sxemasi yuklanmadi"; exit 1; }
P -d mig -f seed_v13.sql >/dev/null || { echo "seed_v13.sql xato"; exit 1; }
P -d mig -f "$SCHEMA" >/dev/null 2>"$TMP/m1.err" || { cat "$TMP/m1.err"; echo "v4 sxemasi (v1.3 ustida) xato berdi"; exit 1; }
P -d mig -f "$SCHEMA" >/dev/null 2>"$TMP/m2.err" || { cat "$TMP/m2.err"; echo "v4 sxemasi 2-marta xato berdi"; exit 1; }
# admins bo'shatilib qayta ishga tushirilsa ham avtomatik admin qo'shilmasligi kerak
P -d mig -c "delete from public.admins" >/dev/null
P -d mig -f "$SCHEMA" >/dev/null 2>&1
P -d mig -c "select t.put('snap2', jsonb_build_object('admins_after_empty_rerun', (select count(*) from public.admins)))" >/dev/null
P -d mig -c "insert into public.admins (user_id) values ('00000000-0000-4000-8000-0000000000a1')" >/dev/null
P -d mig -f migration.test.sql >/dev/null || { echo "migration.test.sql bajarilmadi"; FAIL=1; }
summary mig "B) migratsiya"

# ------------------------------------------------------------------ C) negative control
echo; echo "== C) negative control: v1.3 sxemasida RPC ruxsat tekshiruvlari muvaffaqiyatsiz bo'lishi KERAK"
P -c "create database neg" || exit 2
P -d neg -f stub.sql >/dev/null; P -d neg -f "$SCHEMA_V13" >/dev/null 2>&1
P -d neg -f negative_control.sql >/dev/null
NEGBAD=$(P -d neg -tA -c "select count(*) from t.results where not ok")
if [ "$NEGBAD" = "3" ]; then echo "-- negative control OK: v1.3 da 3/3 tekshiruv FAIL (zaiflik testlar tomonidan aniqlanadi)"; else echo "-- negative control XATO: kutilgan 3 ta FAIL, olingan $NEGBAD"; FAIL=1; fi

# ------------------------------------------------------------------ D) rollback (v4 -> v1.3) va qayta v4 ga o'tish
echo; echo "== D) rollback_v1_4.sql: v4 -> v1.3 -> yana v4"
ROLLBACK_SQL="$ROOT/supabase/rollback_v1_4.sql"
P -c "create database rb" || exit 2
P -d rb -f stub.sql >/dev/null || exit 2
P -d rb -f "$SCHEMA" >/dev/null 2>"$TMP/rb1.err" || { cat "$TMP/rb1.err"; echo "rollback testi: v4 yuklanmadi"; exit 1; }
P -d rb -f seed_v13.sql >/dev/null 2>&1
P -d rb -c "insert into public.admins (user_id) values ('00000000-0000-4000-8000-0000000000a1') on conflict do nothing" >/dev/null
P -d rb -f helpers.sql >/dev/null
P -d rb -c "select t.put('rb_snap', jsonb_build_object('admins', (select count(*) from public.admins)))" >/dev/null
P -d rb -f "$ROLLBACK_SQL" >/dev/null 2>"$TMP/rb2.err" || { cat "$TMP/rb2.err"; echo "rollback_v1_4.sql xato berdi"; FAIL=1; }
P -d rb -f rollback.test.sql >/dev/null || { echo "rollback.test.sql bajarilmadi"; FAIL=1; }
P -d rb -f "$SCHEMA" >/dev/null 2>"$TMP/rb3.err" || { cat "$TMP/rb3.err"; echo "rollback'dan keyin v4 ga qaytib bo'lmadi"; FAIL=1; }
P -d rb -c "select t.ok('rollback dan keyin v4 qayta o''rnatiladi: claim yana faqat service_role', not has_function_privilege('anon','public.claim_order_notification(uuid)','execute') and has_function_privilege('service_role','public.claim_order_notification(uuid)','execute'))" >/dev/null
summary rb "D) rollback"

echo
if [ "$FAIL" = "0" ]; then echo "DB TESTS: HAMMASI O'TDI (lokal PG, Supabase stub; haqiqiy Supabase'da ishlatilmagan)"; exit 0; else echo "DB TESTS: XATOLAR BOR"; exit 1; fi
