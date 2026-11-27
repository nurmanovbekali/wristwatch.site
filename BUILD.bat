@echo off
chcp 65001 >nul
echo === WristWatch.uz: tayyorlash ===
if not exist .env (
  echo.
  echo XATO: .env fayli yo'q. .env.example dan nusxa oling, nomini .env qiling,
  echo ichiga Supabase URL va ANON KEY ni yozing, keyin BUILD.bat ni qayta ishga tushiring.
  pause & exit /b 1
)
findstr /c:"xxxxxxxx" /c:"sizning-anon" .env >nul && (
  echo.
  echo XATO: .env ichida hali namuna qiymatlar turibdi. Haqiqiy Supabase URL va ANON KEY ni yozing.
  pause & exit /b 1
)
call npm ci || (echo npm install xato & pause & exit /b 1)
call npm run build || (echo build xato & pause & exit /b 1)
if exist deploy rmdir /s /q deploy
mkdir deploy
xcopy /e /i /y dist deploy >nul
copy netlify.toml deploy\ >nul
xcopy /e /i /y netlify deploy\netlify >nul
echo.
echo TAYYOR! "deploy" papkasini Netlify'ga sudrab tashlang.
pause
