-- ГИММИ 164 (новый аудит, п. 420): владелец аккаунта видит своё ограничение на самом сайте, а не только в уведомлении.
-- gimmi_account_state() отдаёт вошедшему только его собственное состояние: ограничен ли аккаунт, пояснение и пункт правил
-- (те же, что уже пришли ему в уведомлении), дату ограничения и день, когда решение вернётся на пересмотр (90 дней, п. 170).
-- Кто пожаловался и кто из модераторов решил — не отдаётся. Данные не меняются; прежний сайт функцию не вызывает.
create or replace function public.gimmi_account_state()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when (select auth.uid()) is null then null
    else coalesce((
      select jsonb_build_object(
               'restricted', true,
               'reason', s.reason,
               'rule', r.title,
               'rule_url', r.url,
               'since', s.created_at,
               'review_at', coalesce(s.reviewed_at, s.created_at) + interval '90 days')
        from public.hochu_suspensions s
        left join gimmi_moderation.rules r on r.code = s.rule
       where s.user_id = (select auth.uid())),
      jsonb_build_object('restricted', false))
  end
$$;
revoke all on function public.gimmi_account_state() from public, anon;
grant execute on function public.gimmi_account_state() to authenticated;
comment on function public.gimmi_account_state() is 'Новый аудит, п. 420: состояние своего аккаунта для полосы «Публиковать и писать пока нельзя».';
