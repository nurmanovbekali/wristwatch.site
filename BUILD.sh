#!/bin/bash
set -e
echo "=== WristWatch.uz: tayyorlash ==="
if [ ! -f .env ]; then
  echo "XATO: .env yo'q. 'cp .env.example .env' qiling va Supabase qiymatlarini yozing."; exit 1
fi
if grep -q "xxxxxxxx\|sizning-anon" .env; then
  echo "XATO: .env ichida hali namuna qiymatlar turibdi. Haqiqiy Supabase URL va ANON KEY ni yozing."; exit 1
fi
npm ci
npm run build
rm -rf deploy && mkdir deploy
cp -r dist/. deploy/
cp netlify.toml deploy/
cp -r netlify deploy/netlify
echo "TAYYOR! 'deploy' papkasini Netlify'ga sudrab tashlang."
