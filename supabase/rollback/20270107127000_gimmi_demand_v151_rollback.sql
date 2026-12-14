-- Откат ГИММИ 151 (CL-018) «Мой спрос»: функции, политики корзины, задача диспетчера, приватная схема.
-- Файлы в корзине gimmi-docs-v151 не удаляются SQL-ом (их удаляет Storage API); пустая корзина удаляется.
do $$ begin
  if to_regclass('gimmi_ops_v151.tasks') is not null then delete from gimmi_ops_v151.tasks where name = 'demand_warranty_reminders_v151'; end if;
end $$;
drop policy if exists gimmi_docs_read_v151 on storage.objects;
drop policy if exists gimmi_docs_insert_v151 on storage.objects;
drop policy if exists gimmi_docs_delete_v151 on storage.objects;
drop function if exists public.gimmi_demand_overview_v151();
drop function if exists public.gimmi_demand_warranty_set_v151(uuid, date);
drop function if exists public.gimmi_demand_deal_docs_v151(uuid);
drop function if exists public.gimmi_demand_doc_delete_v151(uuid);
drop function if exists public.gimmi_demand_doc_add_v151(uuid, text, text, text);
drop function if exists public.gimmi_demand_doc_access_v151(text, boolean);
drop schema if exists gimmi_v151_demand cascade;
delete from storage.buckets b where b.id = 'gimmi-docs-v151' and not exists (select 1 from storage.objects o where o.bucket_id = b.id);
