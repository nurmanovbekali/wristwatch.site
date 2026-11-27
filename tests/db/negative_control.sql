-- NEGATIVE CONTROL: v1.3 sxemasida bu tekshiruvlar MUVAFFAQIYATSIZ bo'lishi kerak (testlar zaiflikni haqiqatan topishini isbotlaydi).
\i helpers.sql
select t.ok('claim: anon EXECUTE yo''q', not has_function_privilege('anon', 'public.claim_order_notification(uuid)', 'execute'));
select t.ok('release: anon EXECUTE yo''q', not has_function_privilege('anon', 'public.release_order_notification(uuid)', 'execute'));
select t.ok('claim: authenticated EXECUTE yo''q', not has_function_privilege('authenticated', 'public.claim_order_notification(uuid)', 'execute'));
