-- Откат 164.3.34 (п. 152): прежняя функция проверки текста без быстрого отбора.

CREATE OR REPLACE FUNCTION gimmi_v151_safety.scan(p_text text, p_scope text)
 RETURNS TABLE(code text, kind text, severity text, section text, title text, message text, advice text, fragment text)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  t text; s text; r record; m text[]; pos int;
begin
  t := gimmi_v151_safety.norm(p_text);
  if t = '' then return; end if;
  for r in select a.pattern from gimmi_v151_safety.allowlist a where a.scope = p_scope and a.enabled order by a.id loop
    t := pg_catalog.regexp_replace(t, r.pattern, ' ', 'g');
  end loop;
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
end $function$

