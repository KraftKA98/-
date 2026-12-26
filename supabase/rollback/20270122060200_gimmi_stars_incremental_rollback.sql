-- Откат 20270122060200_gimmi_stars_incremental.sql (новый аудит, п. 551): «Вместе дешевле» снова сверяет весь раздел
-- после каждой публикации и все разделы раз в 20 минут. Хранимые признаки и ход сверки удаляются — они вычисляемые.
update gimmi_ops_v151.tasks set description = null
 where name = 'stars_detect_v151'
   and description = 'Вместе дешевле: обслуживание групп и полная сверка разделов (ночью, по одному разделу, не дольше 10 секунд за проход)';

CREATE OR REPLACE FUNCTION gimmi_outbox.request_stars(n requests, p_ctx jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if n.status <> 'open' or n.is_hidden or coalesce((p_ctx->>'skip_stars')::boolean, false) then return; end if;
  perform gimmi_v151_stars.detect(n.category, true);
end $function$
;

CREATE OR REPLACE FUNCTION gimmi_v151_stars.tick()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  return gimmi_v151_stars.maintain() || gimmi_v151_stars.detect(null, false);
end $function$
;

revoke all on function gimmi_outbox.request_stars(public.requests, jsonb) from public, anon, authenticated;
revoke all on function gimmi_v151_stars.tick() from public, anon, authenticated;

drop function if exists gimmi_v151_stars.sweep(interval, boolean);
drop function if exists gimmi_v151_stars.detect_one(uuid, interval);
drop function if exists gimmi_v151_stars.detect_core(text, uuid, timestamptz, integer, timestamptz, uuid);
drop function if exists gimmi_v151_stars.pool(text, uuid);
drop function if exists gimmi_v151_stars.night(timestamptz);
drop function if exists gimmi_v151_stars.feat_src(public.requests);
drop table if exists gimmi_v151_stars.sweeps;
drop table if exists gimmi_v151_stars.features;
