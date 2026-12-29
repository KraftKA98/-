-- Аудит 119, п. 814: удалили желание или аккаунт — «Новое сообщение · ждёт твоего ответа» больше не ждёт.
-- Ссылка уведомления на желание и предложение при удалении обнуляется (on delete set null): строка остаётся непрочитанной
-- навсегда, а открыть по ней нечего. Теперь перед удалением такие строки отмечаются прочитанными. Сами уведомления не
-- удаляются и не переписываются; «Желание удалено» и прочие известия, которые ответа не ждут, остаются непрочитанными.
-- Триггер — BEFORE DELETE: после удаления связь уже стёрта, и очередь gimmi_outbox не узнала бы, чьи это строки.
set local lock_timeout = '2s';

-- Тот же список, что на сайте (clarity-v36.js, noticeNeedsReplyV36), и «Новое сообщение по сделке» сотруднику магазина.
create or replace function gimmi_outbox.notice_waits(n public.notifications)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select n.read_at is null and (coalesce(n.qa_event, '') = 'question_asked' or n.request_event is not null
    or coalesce(n.auction_event, '') in ('auction_ended_buyer', 'auction_choice_reminder')
    or n.title ~ '^(Новое сообщение|Новое предложение($| по твоему желанию)|Срок сделки · предложена дата$|Покупатель снова выбирает$)')
$$;
revoke all on function gimmi_outbox.notice_waits(public.notifications) from public, anon, authenticated;

create or replace function gimmi_outbox.notice_gone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  -- Ссылки обнуляем сразу: сам каскад сделал бы то же следом, но вторая правка строки в этой транзакции заставила бы базу
  -- проверить ссылку на уже удалённое предложение — и удаление упало бы.
  if tg_table_name = 'offers' then
    update public.notifications n set read_at = now(), offer_id = null where n.offer_id = old.id and gimmi_outbox.notice_waits(n);
  else
    update public.notifications n set read_at = now(), offer_id = null, request_id = null
     where (n.request_id = old.id or n.offer_id in (select o.id from public.offers o where o.request_id = old.id)) and gimmi_outbox.notice_waits(n);
  end if;
  return old;
end $function$;
revoke all on function gimmi_outbox.notice_gone() from public, anon, authenticated;

drop trigger if exists b_notice_gone on public.requests;
create trigger b_notice_gone before delete on public.requests for each row execute function gimmi_outbox.notice_gone();
drop trigger if exists b_notice_gone on public.offers;
create trigger b_notice_gone before delete on public.offers for each row execute function gimmi_outbox.notice_gone();

-- Прежние такие строки — один раз: ни желания, ни предложения, ни вопроса у них уже нет.
update public.notifications n set read_at = now()
 where n.read_at is null and n.request_id is null and n.offer_id is null and n.question_id is null and n.kind is null and n.ref is null
   and gimmi_outbox.notice_waits(n);
