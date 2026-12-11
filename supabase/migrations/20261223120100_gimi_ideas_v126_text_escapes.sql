-- Гими 126 — выравнивание текста двух вспомогательных функций раздела «Идеи для Гими».
-- При применении основной миграции коды невидимых символов в регулярных выражениях могли быть переданы самими
-- символами. По действию это то же самое, но текст функций должен дословно совпадать с файлом миграции
-- (коды, а не невидимые символы — их нельзя случайно потерять при правке). Здесь функции plain и clean_text
-- пересоздаются с кодами; обратная косая черта собирается на сервере, поэтому при передаче текст не меняется.
-- На базе, где основная миграция применена дословно, это ничего не меняет. Права на функции сохраняются.
-- Откат не нужен: отдельных объектов миграция не создаёт (см. откат основной миграции v126).

do $do$
declare
  u text := chr(92) || 'u';
begin
  execute replace($f$create or replace function gimi_v126_private.plain(p_text text)
returns text language sql immutable set search_path = '' as $$
  select regexp_replace(replace(replace(coalesce(p_text, ''), E'\r\n', E'\n'), E'\r', E'\n'),
    '[~0001-~0008~000B~000C~000E-~001F~007F~00AD~200B-~200F~202A-~202E~2060-~2064~FEFF]', '', 'g')
$$$f$, '~', u);
  execute replace($f$create or replace function gimi_v126_private.clean_text(p_text text)
returns text language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(regexp_replace(regexp_replace(gimi_v126_private.plain(p_text), '[ \t~00A0]+', ' ', 'g'), ' ?\n ?', E'\n', 'g'), '\n{3,}', E'\n\n', 'g'), E' \n')
$$$f$, '~', u);
end $do$;
