-- =====================================================================
--  WristWatch.uz — YANGI ADMIN QO'SHISH (qo'lda, UUID bo'yicha)
--
--  1) Supabase > Authentication > Users: foydalanuvchini yarating ("Auto Confirm User" yoqilgan bo'lsin).
--  2) O'sha foydalanuvchining UUID sini (User UID) nusxalang.
--  3) Pastdagi  PASTE-USER-UUID-HERE  o'rniga UUID ni qo'ying va Run bosing.
--
--  Hech kim avtomatik admin bo'lmaydi. UUID almashtirilmasa, so'rov xato bilan to'xtaydi (xavfsiz).
--  Mavjud adminlar o'zgarmaydi. Qayta ishga tushirish xavfsiz.
-- =====================================================================
do $$
declare
  target uuid := 'PASTE-USER-UUID-HERE'::uuid;   -- <-- shu yerni almashtiring
begin
  if not exists (select 1 from auth.users where id = target) then
    raise exception 'Bunday UUID li foydalanuvchi auth.users da topilmadi: %', target;
  end if;
  insert into public.admins (user_id) values (target) on conflict (user_id) do nothing;
  raise notice 'Admin tayyor: %', target;
end $$;

-- Hozirgi adminlarni ko'rish:
--   select a.user_id, u.email, a.created_at from public.admins a join auth.users u on u.id = a.user_id;
-- Adminni olib tashlash:
--   delete from public.admins where user_id = 'UUID-HERE';
