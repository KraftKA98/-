#!/bin/bash
# Общее для сверок переезда (MIG-004, MIG-005, MIG-011): что в служебных таблицах входа и файлов важно для ГИММИ, а что живёт
# само. Подключать через source. «Важное» сверяется строго; время входа, коды и сеансы меняются даже в режиме работ.
pick() { # выражение: только перечисленные столбцы строки r; отсутствующий на площадке столбец просто не участвует
  local list; printf -v list "'%s'," "$@"
  echo "(select jsonb_object_agg(k, v) from jsonb_each(to_jsonb(gimmi_row)) e(k, v) where k in (${list%,}))"
}
USER_COLS=(id email phone encrypted_password email_confirmed_at phone_confirmed_at banned_until deleted_at is_anonymous is_sso_user role aud raw_user_meta_data raw_app_meta_data created_at)
IDENTITY_COLS=(id user_id provider provider_id identity_data)
FACTOR_COLS=(id user_id factor_type status secret phone friendly_name)
stable_row() {
  case "$1" in
    auth.users) pick "${USER_COLS[@]}" ;;
    auth.identities) pick "${IDENTITY_COLS[@]}" ;;
    auth.mfa_factors) pick "${FACTOR_COLS[@]}" ;;
    storage.buckets) pick id name public file_size_limit allowed_mime_types ;;
    storage.objects) echo "($(pick bucket_id name owner_id user_metadata) || jsonb_build_object('size', metadata->'size', 'type', metadata->'mimetype'))" ;;
    *) echo 'to_jsonb(gimmi_row)' ;;
  esac
}
# Неподтверждённая попытка подключить приложение с кодами ничего не защищает и на цель не переносится.
stable_where() { [[ "$1" != auth.mfa_factors ]] || echo "where status::text = 'verified'"; }
# Живут своей жизнью: сеансы и коды входа, доставка Realtime. После переезда все входят заново, эти строки на цели удаляются.
LIVE_TABLES="auth.sessions auth.refresh_tokens auth.mfa_amr_claims auth.mfa_challenges auth.one_time_tokens auth.flow_state auth.audit_log_entries auth.saml_relay_states"
is_live() { [[ " $LIVE_TABLES " == *" $1 "* || "$1" == realtime.* ]]; }
