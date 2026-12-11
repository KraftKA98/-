-- Откат Гими 119 (наличие в предложении). Порядок: сначала вернуть прежнюю сборку сайта, затем выполнить этот файл.
-- Сайт версии 119 без этих функций продолжает работать: предложения отправляются обычной вставкой,
-- блок наличия показывает «Наличие уточняется». Предложения, сделки и переписка не затрагиваются;
-- удаляются только данные о наличии, ответы «Готов ждать / Нужен раньше» и их история.
drop trigger if exists zz_availability_snapshot_v119 on public.deals;
drop function if exists public.gimi_offer_send_v119(jsonb, jsonb);
drop function if exists public.gimi_offer_availability_v119(text, jsonb);
drop schema if exists gimi_v119_private cascade;
delete from gimi_launch_private.rate_windows where kind in ('avail_v119', 'avail_answer_v119');
