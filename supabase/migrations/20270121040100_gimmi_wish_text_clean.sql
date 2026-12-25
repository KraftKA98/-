-- ГИММИ, новый аудит, п. 565: название и город желания чистятся при сохранении.
-- Раньше база принимала в названии служебные знаки (например, U+FFFE), а город — с пробелом на конце и длиной до 100 знаков.
-- На таком желании останавливалась сборка страниц для поиска, а вместе с ней — публикация сайта.
-- Теперь перед сохранением (раньше остальных проверок, чтобы они видели уже чистый текст):
--   * из названия и города убираются недопустимые знаки, все виды пробелов и управляющие знаки становятся одним пробелом;
--   * город длиннее 60 знаков не принимается (самое длинное название в справочнике сайта — 25 знаков, с областью — до 50).
-- Чистится только то, что меняется: новое желание или новое значение названия/города. Старые строки не трогаются —
-- сборка страниц чистит их сама тем же правилом (scripts/wish-pages-v164.mjs; списки знаков сверяет wish_text_v164_test.mjs).
-- Откат: supabase/rollback/20270121040100_gimmi_wish_text_clean_rollback.sql

create or replace function gimmi_pure.clean_line(p_text text)
returns text
language sql
immutable
security definer
set search_path = ''
as $$
  select btrim(regexp_replace(regexp_replace(normalize(coalesce(p_text, ''), NFC),
    -- убираются совсем: мягкий перенос, пробел нулевой ширины, знаки направления письма, метка порядка байтов, U+FFF9–U+FFFC, «не-знаки»
    '[\u00AD\u200B\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF\uFFF9-\uFFFC\uFFFE\uFFFF\uFDD0-\uFDEF\U0001FFFE\U0001FFFF\U0002FFFE\U0002FFFF\U0003FFFE\U0003FFFF\U0004FFFE\U0004FFFF\U0005FFFE\U0005FFFF\U0006FFFE\U0006FFFF\U0007FFFE\U0007FFFF\U0008FFFE\U0008FFFF\U0009FFFE\U0009FFFF\U000AFFFE\U000AFFFF\U000BFFFE\U000BFFFF\U000CFFFE\U000CFFFF\U000DFFFE\U000DFFFF\U000EFFFE\U000EFFFF\U000FFFFE\U000FFFFF\U0010FFFE\U0010FFFF]', '', 'g'),
    -- становятся одним пробелом: управляющие знаки и все виды пробелов
    '[\u0001-\u0020\u007F-\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]+', ' ', 'g'), ' ')
$$;
revoke all on function gimmi_pure.clean_line(text) from public, anon, authenticated;
comment on function gimmi_pure.clean_line(text) is 'п. 565: одна строка без недопустимых знаков и лишних пробелов (название и город желания). Пара в сборке сайта: scripts/wish-pages-v164.mjs, cleanLine';

create or replace function gimmi_market.wish_text_clean()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.title is distinct from old.title then
    new.title := gimmi_pure.clean_line(new.title);
  end if;
  if tg_op = 'INSERT' or new.city is distinct from old.city then
    new.city := gimmi_pure.clean_line(new.city);
    if char_length(new.city) > 60 then
      raise exception using errcode = '23514', message = 'Название города слишком длинное — напиши только город, до 60 знаков';
    end if;
  end if;
  return new;
end
$$;
revoke all on function gimmi_market.wish_text_clean() from public, anon, authenticated;
comment on function gimmi_market.wish_text_clean() is 'п. 565: чистка названия и города желания перед сохранением; город — не длиннее 60 знаков';

-- Имя с «a00_»: срабатывает раньше a0_gimmi_safety_v151 и остальных проверок желания.
drop trigger if exists a00_gimmi_wish_text_clean on public.requests;
create trigger a00_gimmi_wish_text_clean
  before insert or update of title, city on public.requests
  for each row execute function gimmi_market.wish_text_clean();
