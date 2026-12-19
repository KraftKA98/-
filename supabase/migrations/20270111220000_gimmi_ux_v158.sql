-- ГИММИ 158 (AUDIT-3, партия 3): тексты интерфейса.
--   AUDIT-140  отказ в публикации — на «ты», как весь интерфейс.
--   AUDIT-148  месячное окно бесплатных публикаций — по местному календарю (Екатеринбург).
-- Откат: supabase/rollback/20270111220000_gimmi_ux_v158_rollback.sql.
create or replace function gimmi_v151_safety.reject_text(p_message text, p_section text)
 returns text language sql stable set search_path to '' as $function$
  select 'Публикацию нельзя разместить: ' || p_message ||
    coalesce((select ' Подробнее — правила «Запрещённое», раздел ' || s.num || ' «' || s.title || '».' from gimmi_v151_safety.sections s where s.anchor = p_section), '') ||
    ' Если это ошибка, уточни формулировку или напиши в поддержку.'
$function$;

CREATE OR REPLACE FUNCTION gimi_buyer_private.quota(p_user uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare start_at timestamptz:=(date_trunc('month',clock_timestamp() at time zone 'Asia/Yekaterinburg') at time zone 'Asia/Yekaterinburg');
 -- ГИММИ 158 (AUDIT-148): месяц прибавляется к местной дате, а не к timestamptz в UTC (иначе декабрь кончался 31.12, март — 29.03).
 end_at timestamptz:=((date_trunc('month',clock_timestamp() at time zone 'Asia/Yekaterinburg')+interval '1 month') at time zone 'Asia/Yekaterinburg');ord record;used_count bigint;begin
 select o.id,o.fulfilled_at into ord from hochu_guidance_private.tariff_orders o where o.user_id=p_user and o.status='fulfilled' and o.provider_test is false and o.paid_at is not null and o.fulfilled_at<=clock_timestamp() and o.fulfilled_at+interval '30 days'>clock_timestamp() and o.refunded_minor=0 and exists(select 1 from jsonb_array_elements(o.snapshot->'lines') line where line->>'code'='buyer_month' and line->>'qty'='1' and line->>'unit_minor'='19900') order by ((select count(*) from gimi_buyer_private.publications pu where pu.paid_order_id=o.id)<25) desc,o.fulfilled_at,o.id limit 1;
 if found then select count(*) into used_count from gimi_buyer_private.publications where user_id=p_user and paid_order_id=ord.id;return jsonb_build_object('plan','paid','limit',25,'used',used_count,'remaining',greatest(0,25-used_count),'period_start',ord.fulfilled_at,'period_end',ord.fulfilled_at+interval '30 days','order_id',ord.id);end if;
 select count(*) into used_count from gimi_buyer_private.publications where user_id=p_user and paid_order_id is null and created_at>=start_at and created_at<end_at;return jsonb_build_object('plan','free','limit',30,'used',used_count,'remaining',greatest(0,30-used_count),'period_start',start_at,'period_end',end_at);
end$function$;
