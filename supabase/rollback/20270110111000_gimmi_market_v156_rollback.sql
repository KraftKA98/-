-- Откат ГИММИ 156 (функции маркетплейса: время ответа, напоминание без предложений, оценка ГИММИ, отпечатки фото,
-- причина выбора, признаки покупателя, источники трафика).
-- Удаляются функции, политика хранилища и задача диспетчера. Данные (таблицы gimmi_v156_private) не удаляются:
-- они уходят в архив вместе со схемой при откате 20270110110000. Желания, предложения, уведомления не затрагиваются.
drop policy if exists gimmi_photo_flag_read_v156 on storage.objects;
do $$ begin
  if to_regclass('gimmi_ops_v151.tasks') is not null then delete from gimmi_ops_v151.tasks where name = 'gimmi-no-offer-nudge-v156'; end if;
end $$;
drop function if exists public.gimmi_response_time_v156(uuid[]);
drop function if exists public.gimmi_no_offer_v156(text, jsonb);
drop function if exists public.gimmi_nps_v156(text, jsonb);
drop function if exists public.gimmi_photo_hash_v156(text, text);
drop function if exists public.gimmi_photo_flagged_v156(text, text);
drop function if exists public.gimmi_choice_reason_v156(text, jsonb);
drop function if exists public.gimmi_buyer_badges_v156(uuid);
drop function if exists public.gimmi_visit_v156(text, text, text, text);
drop function if exists public.gimmi_utm_attach_v156(text, text, text, text, timestamptz);
drop function if exists public.gimmi_utm_attach_v156(text, text, text, text, timestamptz, date, timestamptz); -- вид с 20270128110600 (аудит 116, п. 729)
drop function if exists gimmi_v156_private.response_compute(uuid);
drop function if exists gimmi_v156_private.no_offer_tick();
drop function if exists gimmi_v156_private.nudge_title();
drop function if exists gimmi_v156_private.matching_sellers(uuid);
drop function if exists gimmi_v156_private.nps_deal(uuid);
drop function if exists gimmi_v156_private.hamming(bigint, bigint);
drop function if exists gimmi_v156_private.source_of(text, text, text, text);
drop function if exists gimmi_v156_private.tag(text);
drop function if exists gimmi_v156_private.domain(text);
