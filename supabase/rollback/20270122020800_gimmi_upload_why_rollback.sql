-- Откат 20270122020800_gimmi_upload_why.sql (новый аудит, пп. 584 и 582): функции причины отказа больше нет;
-- сайт при её отсутствии показывает прежнюю общую фразу.
drop function if exists public.gimmi_upload_why(text, text);
