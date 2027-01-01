-- ГИММИ 164.3.9 (аудит, п. 142): список серверных функций, доступных гостю, зафиксирован.
-- Новая функция для гостя добавляется сюда осознанно, вместе с объяснением в миграции.
-- 164.3.71 (п. 091): gimmi_wish_attributes — разбор переданного текста, из базы не читает; нужна гостевому каталогу.
-- 164.3.31 (п. 137): gimmi_request_owner (гостю всегда null) и gimmi_request_file_readable (правило фото желаний).
-- 164.3.80 (п. 194): gimmi_avatar_readable — правило чтения фото профиля: гостю — только с разрешения человека.
-- 164.3.79 (п. 256): gimmi_invite_open — отметка по коду ссылки «приглашение открыли», ничего не возвращает.
-- 164.3.86 (п. 258): gimmi_point_name — название магазина по коду с его таблички.
-- Режим обслуживания: гостю только общий статус и время окончания, без доступа к настройке.
-- Назначение каждой функции — docs/guest-functions.md.
-- 164.3.89 (п. 159): gimmi_seller_status — статус продавца (компания, ИП, самозанятый) и дата сверки, без ИНН.
-- 164.3.76 (п. 272): gimmi_step — плюс один к суммам шагов за день, без пользователя и адреса.
-- Новый аудит, п. 417: gimmi_search_fix — похожее слово из названий и категорий открытых желаний, когда поиск каталога ничего не нашёл.
-- Новый аудит, пп. 522, 530: gimmi_push_device — по адресу и ключу подписки устройства снять привязку уведомлений (страница после выхода)
--   или сменить адрес (служебный сценарий, когда браузер обновил подписку). Чужую запись без ключа подписки не тронуть.
-- Новый аудит, п. 520: gimmi_standing_marks — номера открытых желаний с меткой «Берёт постоянно» и число покупок по ним.
-- Новый аудит, п. 409: gimmi_star_preview — группа «Вместе дешевле» по точной ссылке: товар, город, число людей от трёх; без цен,
--   бюджетов, имён и списка групп. Закрытая группа — пусто.
-- Аудит 164.3.136, PERF-002, PERF-003: gimmi_wish_search — номера открытых желаний по словам поиска; gimmi_wish_total — их общее число.
do $$
declare allowed constant text[] := array[
    'gimi_account_v149', 'gimi_budget_hint_v143', 'gimi_catalog_v138', 'gimi_corp_list_v145', 'gimmi_corp_catalog_mark', 'gimi_corp_settings_v145', 'gimi_crowd_delivery_v117',
    'gimi_ideas_v126', 'gimi_launch_v62', 'gimi_meet_cities_v101', 'gimi_meet_feed_v101', 'gimi_meet_get_v101', 'gimi_product_match_v138',
    'gimi_same_counts_v108', 'gimi_trust_stats_v142', 'gimi_verified_sellers_v140', 'gimi_wish_view_v143', 'gimmi_avatar_readable', 'gimmi_catalog_v152', 'gimmi_due_v149', 'gimmi_similar_wishes', 'gimmi_standing_marks',
    'gimmi_flags_v156', 'gimmi_heartbeat_v158', 'gimmi_home_bootstrap_v156', 'gimmi_invite_open', 'gimmi_mail_v157', 'gimmi_match_ready', 'gimmi_match_v149', 'gimmi_maintenance_status', 'gimmi_offer_counts_v158', 'gimmi_point_name',
    'gimmi_priority_v153', 'gimmi_public_profile_v157', 'gimmi_push_device', 'gimmi_request_file_readable', 'gimmi_request_owner', 'gimmi_search_fix', 'gimmi_seller_status', 'gimmi_seo_hidden_v157', 'gimmi_seo_allowed', 'gimmi_star_preview', 'gimmi_session', 'gimmi_step', 'gimmi_tradein_v157', 'gimmi_trust_many_v151',
    'gimmi_trust_v151', 'gimmi_visit_v156', 'gimmi_vitals', 'gimmi_wish_attributes', 'gimmi_wish_search', 'gimmi_wish_total', 'gimmi_words_v149', 'hochu_auction_feed_v245', 'hochu_crowd_v43', 'hochu_delete_status_v31',
    'hochu_guidance_v32', 'hochu_is_admin', 'hochu_questions_v249', 'hochu_request_clock_v248', 'hochu_seller_reputation_v18', 'hochu_shop_v26',
    'hochu_social_v27', 'hochu_workspace_v25'
  ];
  extra text;
begin
  select string_agg(distinct p.proname, ', ') into extra
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute') and p.proname <> all (allowed);
  if extra is not null then raise exception 'FAIL гостю доступны функции вне согласованного списка: %', extra; end if;
  if has_table_privilege('authenticated', 'gimi_v144_private.export_log', 'select') or has_table_privilege('anon', 'gimi_v144_private.export_log', 'select') then
    raise exception 'FAIL журнал выгрузок читается напрямую'; end if;
  raise notice 'ok anon_rights_v164';
end $$;
