-- 955: предложение продавца без согласия не участвует в цене и автозапуске
set local lock_timeout = '2s';
create or replace function pg_temp.patch(p_fn regprocedure,p_from text,p_to text)
returns void language plpgsql as $$
declare v_def text:=pg_get_functiondef(p_fn); n integer;
begin
  n:=(length(v_def)-length(replace(v_def,p_from,'')))/length(p_from);
  if n<>1 then raise exception '%: ожидалось одно совпадение, найдено %',p_fn,n;end if;
  execute replace(v_def,p_from,p_to);
end $$;
select pg_temp.patch('gimmi_crowd.bid_state(public.hochu_crowd_bids_v200,public.hochu_crowd_campaigns_v200)', $old$or exists (select 1 from hochu_deletion_private.markers m where m.user_id = b.seller_id) then 'gone'$old$, $new$or exists (select 1 from hochu_deletion_private.markers m where m.user_id = b.seller_id)
      or gimmi_v157_private.gimmi_consent_off(b.seller_id) then 'gone'$new$);
select pg_temp.patch('public.hochu_crowd_member_auto_trigger_v212()', $old$  IF public.hochu_crowd_auto_open_internal_v212(NEW.campaign_id) IS NULL THEN
    PERFORM gimmi_crowd.ready(NEW.campaign_id);
  END IF;$old$, $new$  BEGIN
    IF public.hochu_crowd_auto_open_internal_v212(NEW.campaign_id) IS NULL THEN
      PERFORM gimmi_crowd.ready(NEW.campaign_id);
    END IF;
  EXCEPTION WHEN insufficient_privilege THEN
    -- Согласие может быть отозвано одновременно с автозапуском. Вступление уже состоялось;
    -- только известный отказ продавца не должен откатывать его. Остальные ошибки не скрываем.
    IF SQLERRM <> 'Продавец сейчас недоступен. Выбери другое предложение.' THEN RAISE; END IF;
    -- Подтверждение сделки не появилось: попробуем следующую действующую цену.
    BEGIN
      IF public.hochu_crowd_auto_open_internal_v212(NEW.campaign_id) IS NULL THEN
        PERFORM gimmi_crowd.ready(NEW.campaign_id);
      END IF;
    EXCEPTION WHEN insufficient_privilege THEN
      IF SQLERRM <> 'Продавец сейчас недоступен. Выбери другое предложение.' THEN RAISE; END IF;
    END;
  END;$new$);
