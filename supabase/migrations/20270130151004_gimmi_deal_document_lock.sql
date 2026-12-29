-- 915: закрепить условия заказа и файлы, сохранять запись об удалённом документе.
set local lock_timeout = '2s';
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;
select pg_temp.patch('public.gimi_corp_offer_save_v145(uuid,jsonb)', $old$if not exists(select 1 from gimi_v145_private.corp_requests c where c.request_id = o.request_id)$old$, $new$perform 1 from public.requests r where r.id = o.request_id for update;
  if exists (select 1 from public.deals d where d.request_id = o.request_id and d.status is distinct from 'cancelled') then
    raise exception 'Продавец уже выбран: условия меняются в сделке, с согласия покупателя' using errcode = '55000';
  end if;
  if not exists(select 1 from gimi_v145_private.corp_requests c where c.request_id = o.request_id)$new$);

alter table gimmi_v151_demand.documents add column removed_at timestamptz;
comment on column gimmi_v151_demand.documents.removed_at is 'П. 915: документ удалён загрузившим, остаётся дата без ссылки на файл';
select pg_temp.patch('public.gimmi_demand_doc_delete_v151(uuid)', $old$declare a uuid := auth.uid(); v_path text;$old$, $new$declare a uuid := auth.uid(); v_path text; v_deal uuid;$new$);
select pg_temp.patch('public.gimmi_demand_doc_delete_v151(uuid)', $old$  delete from gimmi_v151_demand.documents where id = p_id and uploader_id = a returning path into v_path;
  if v_path is null then raise exception 'Удалить документ может только тот, кто его загрузил' using errcode = '42501'; end if;$old$, $new$  select deal_id, path into v_deal, v_path from gimmi_v151_demand.documents
    where id = p_id and uploader_id = a and removed_at is null for update;
  if v_path is null then raise exception 'Удалить документ может только тот, кто его загрузил' using errcode = '42501'; end if;
  perform 1 from public.deals d where d.id = v_deal for update;
  if exists (select 1 from hochu_growth_private.cases c where c.deal_id = v_deal and c.status = 'open') then
    raise exception 'Документ нельзя удалить, пока открыт спор' using errcode = '55000';
  end if;
  update gimmi_v151_demand.documents set removed_at = now(), path = 'removed/' || id, title = '', mime = '', size_bytes = 0 where id = p_id;$new$);
select pg_temp.patch('gimmi_v151_demand.docs_json(uuid,uuid)', $old$'path', x.path, 'kind', x.kind$old$, $new$'path', case when x.removed_at is null then x.path end, 'removed_at', x.removed_at, 'kind', x.kind$new$);

create function gimmi_market.guard_linked_document_delete()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null then
    if old.bucket_id = 'gimi-corp-files-v145' and (
      exists(select 1 from gimi_v145_private.corp_requests r cross join lateral jsonb_array_elements(r.files) f where f->>'path' = old.name)
      or exists(select 1 from gimi_v145_private.corp_offers o where o.file->>'path' = old.name)) then
      raise exception 'Сначала убери файл из корпоративного заказа или предложения' using errcode = '55000';
    elsif old.bucket_id = 'gimmi-docs-v151' and exists(
      select 1 from gimmi_v151_demand.documents d where d.path = old.name and d.removed_at is null) then
      raise exception 'Файл связан с документом сделки. Сначала убери документ через сделку' using errcode = '55000';
    end if;
  end if;
  return old;
end $$;
revoke all on function gimmi_market.guard_linked_document_delete() from public, anon, authenticated;
create trigger aa_linked_document_delete_915 before delete on storage.objects for each row execute function gimmi_market.guard_linked_document_delete();
select pg_temp.patch('public.gimmi_demand_doc_add_v151(uuid,text,text,text)',
  $old$x.deal_id = p_deal_id and x.uploader_id = a) >= 10$old$,
  $new$x.deal_id = p_deal_id and x.uploader_id = a and x.removed_at is null) >= 10$new$);
