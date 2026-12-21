-- ГИММИ 164.3.34 (аудит, п. 152): вставка желания и предложения тратила ~30–45 мс на проверку текста
-- (gimmi_v151_safety.scan): 41 шаблон не помещался в кэш регулярок PostgreSQL и компилировался каждый раз.
-- Быстрый отбор для чистого текста; при любом подозрении — прежний полный проход. Результат совпадает со старой
-- функцией (сравнение на корпусе: строки тестов безопасности + 3 000 текстов желаний, обе области).

CREATE OR REPLACE FUNCTION gimmi_v151_safety.scan(p_text text, p_scope text)
 RETURNS TABLE(code text, kind text, severity text, section text, title text, message text, advice text, fragment text)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  t text; s text; r record; m text[]; pos int; v_any text; v_allow text; v_clean boolean := false;
begin
  t := gimmi_v151_safety.norm(p_text);
  if t = '' then return; end if;
  for r in select a.pattern from gimmi_v151_safety.allowlist a where a.scope = p_scope and a.enabled order by a.id loop
    t := pg_catalog.regexp_replace(t, r.pattern, ' ', 'g');
  end loop;
  -- ГИММИ 164.3.34 (аудит, п. 152): быстрый отбор для чистого текста. 41 шаблон по одному не помещался в кэш
  -- регулярок PostgreSQL (32 записи) и компилировался заново при каждой вставке (~30 мс). Теперь сначала две
  -- объединённые регулярки: все шаблоны правил и все исключения правил (allow_pattern). Если в тексте нет ни одного
  -- исключения, текст правила s совпадает с t, и «ни один шаблон не найден в t» точно значит «правил не сработало».
  -- Во всех остальных случаях (найдено, есть исключение, объединённая не собирается) — полный проход, как раньше.
  select pg_catalog.string_agg('(' || x.pattern || ')', '|' order by x.code),
         pg_catalog.string_agg('(' || x.allow_pattern || ')', '|' order by x.code) filter (where coalesce(x.allow_pattern, '') <> '')
    into v_any, v_allow
    from gimmi_v151_safety.rules x where x.scope = p_scope and x.enabled;
  if v_any is null then return; end if;
  begin
    v_clean := (v_allow is null or t !~ v_allow) and t !~ v_any;
  exception when others then v_clean := false;
  end;
  if v_clean then return; end if;
  for r in select x.* from gimmi_v151_safety.rules x where x.scope = p_scope and x.enabled
           order by (x.severity in ('block', 'high')) desc, x.code loop
    s := t;
    if coalesce(r.allow_pattern, '') <> '' then s := pg_catalog.regexp_replace(s, r.allow_pattern, ' ', 'g'); end if;
    m := pg_catalog.regexp_match(s, '(' || r.pattern || ')');
    if m is not null then
      pos := pg_catalog.strpos(s, m[1]);
      code := r.code; kind := r.kind; severity := r.severity; section := r.section;
      title := r.title; message := r.message; advice := r.advice;
      fragment := pg_catalog.left(pg_catalog.btrim(pg_catalog.substr(s, greatest(1, pos - 40), pg_catalog.char_length(m[1]) + 80)), 200);
      return next;
    end if;
  end loop;
end $function$;
