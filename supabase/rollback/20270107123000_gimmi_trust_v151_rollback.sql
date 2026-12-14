-- Откат ГИММИ 151 (CL-004, единая система доверия). Удаляются только объекты этой миграции; данные сделок, отзывов и жалоб не трогаются.
do $$ begin
  if to_regclass('gimmi_ops_v151.tasks') is not null then delete from gimmi_ops_v151.tasks where name = 'trust_refresh_v151'; end if;
end $$;
drop trigger if exists zz_trust_dirty_v151 on public.deals;
drop trigger if exists zz_trust_dirty_v151 on public.seller_reviews;
drop trigger if exists zz_trust_dirty_v151 on public.hochu_reports;
drop trigger if exists zz_trust_dirty_v151 on public.hochu_suspensions;
drop trigger if exists zz_trust_dirty_v151 on public.hochu_business_verifications_v181;
drop function if exists public.gimmi_trust_v151(uuid);
drop function if exists public.gimmi_trust_many_v151(uuid[]);
drop index if exists public.hochu_reports_target_v151;
drop schema if exists gimmi_v151_trust cascade;
