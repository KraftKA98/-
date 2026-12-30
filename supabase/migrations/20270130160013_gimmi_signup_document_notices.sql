-- 993: уведомление о трёх документах при регистрации только для формы, показавшей ссылки
set local lock_timeout = '2s';
create or replace function pg_temp.patch(p_fn regprocedure,p_from text,p_to text)
returns void language plpgsql as $$
declare v_def text:=pg_get_functiondef(p_fn); n integer;
begin
  n:=(length(v_def)-length(replace(v_def,p_from,'')))/length(p_from);
  if n<>1 then raise exception '%: ожидалось одно совпадение, найдено %',p_fn,n;end if;
  execute replace(v_def,p_from,p_to);
end $$;
select pg_temp.patch('gimmi_v157_private.signup_consent()', $old$      perform gimmi_v157_private.record_consents(new.id, pg_catalog.array_remove(v_docs, 'publicity') || array['rules', 'privacy'], v ->> 'source', null);$old$, $new$      perform gimmi_v157_private.record_consents(new.id, array(select d from pg_catalog.unnest(v_docs) d where d in ('terms','rules','consent','privacy')) || array['rules', 'privacy'], v ->> 'source', null);
      -- Версия старого клиента не присылает этот объект; новую редакцию тоже нельзя считать показанной по старой форме.
      if v ->> 'source' = 'email' and pg_catalog.jsonb_typeof(v -> 'notices') = 'object' then
        perform gimmi_v157_private.record_consents(new.id, array(
          select r.doc from gimmi_v157_private.doc_revisions r
          where r.doc in ('posting-rules','prohibited','recommendations') and r.required
            and v -> 'notices' ->> r.doc = r.revision::text
        ), 'email', null, 'notified');
      end if;$new$);
