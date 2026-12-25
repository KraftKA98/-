-- Откат 20270122050300_gimmi_push_topics: убрать переключатели видов и приглушение переписок.
-- Выбор людей (выключенные виды, приглушённые переписки) при откате пропадает: уведомления снова идут все.
drop function if exists public.gimmi_push_mute(uuid, text);

CREATE OR REPLACE FUNCTION gimi_private.push_on_notification_v67()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_title text := new.title;
  v_body text := new.body;
  v_price numeric; v_budget numeric; v_wish text;
begin
  begin
    -- 164.3.74: вызов нужен сразу или не нужен вовсе — в тихие часы он не ждёт утра (в колокольчике останется «Пропущенный звонок»).
    if new.title = 'Входящий звонок' and gimmi_push.quiet_now(new.recipient_id) then return new; end if;
    if new.offer_id is not null and new.title = 'Новое предложение по твоему желанию' then
      select o.price, r.budget, r.title into v_price, v_budget, v_wish
      from public.offers o join public.requests r on r.id = o.request_id where o.id = new.offer_id;
      if v_price is not null and v_price > 0 then
        v_title := 'Новое предложение: ' || replace(to_char(round(v_price), 'FM999,999,999,990'), ',', ' ') || ' ₽';
        v_body := left(coalesce(v_wish, ''), 80) || case
          when v_budget is null or v_budget <= 0 then ''
          when v_price < v_budget then ' — на ' || greatest(1, round((1 - v_price / v_budget) * 100))::text || '% ниже бюджета'
          when v_price > v_budget then ' — выше бюджета'
          else ' — в пределах бюджета' end;
      end if;
    end if;
    perform gimmi_push.route(new.recipient_id, v_title, v_body, new.id::text, new.offer_id is not null and new.title = 'Новое сообщение' and exists (select 1 from public.deals d where d.offer_id = new.offer_id and d.status = 'selected'), new.title = 'Подходящая заявка');
  exception when others then
    null; -- доставка на телефон никогда не должна мешать записи уведомления
  end;
  return new;
end $function$;

drop function if exists public.gimmi_push_prefs(text, boolean, boolean, jsonb);
CREATE FUNCTION public.gimmi_push_prefs(p_tz text DEFAULT NULL::text, p_quiet boolean DEFAULT NULL::boolean, p_weekly boolean DEFAULT NULL::boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid := auth.uid(); v_tz text; r gimmi_push.prefs;
begin
  if v_uid is null then raise exception 'Войди в аккаунт' using errcode = '42501'; end if;
  if p_tz is not null and char_length(p_tz) <= 64 then
    select name into v_tz from pg_catalog.pg_timezone_names where name = p_tz;
  end if;
  insert into gimmi_push.prefs (user_id, tz, quiet, weekly) values (v_uid, coalesce(v_tz, 'Europe/Moscow'), coalesce(p_quiet, true), coalesce(p_weekly, true))
  on conflict (user_id) do update set tz = coalesce(v_tz, gimmi_push.prefs.tz), quiet = coalesce(p_quiet, gimmi_push.prefs.quiet),
    weekly = coalesce(p_weekly, gimmi_push.prefs.weekly), updated_at = now()
  returning * into r;
  -- sections: сводка касается только тех, кто выбрал разделы продавца; остальным настройку не показываем.
  return jsonb_build_object('tz', r.tz, 'quiet', r.quiet, 'weekly', r.weekly,
    'sections', exists (select 1 from public.seller_subscriptions s where s.seller_id = v_uid and s.enabled));
end $function$;
revoke all on function public.gimmi_push_prefs(text, boolean, boolean) from public, anon;
grant execute on function public.gimmi_push_prefs(text, boolean, boolean) to authenticated;

drop function if exists gimmi_push.skip(uuid, text, uuid);
drop function if exists gimmi_push.topic(text);
drop table if exists gimmi_push.muted;
alter table gimmi_push.prefs drop constraint if exists prefs_off_known;
alter table gimmi_push.prefs drop column if exists off;
