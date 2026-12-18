-- Откат 20270111171000_gimmi_control_v157: убирает CONTROL 157 и журнал консьержа.
-- Внимание: журнал консьержа (gimmi_ctl157_private.concierge_log) удаляется вместе со схемой — перед откатом на проде выгрузить его.
drop function if exists public.gimmi_control_v157(text, jsonb);
drop schema if exists gimmi_ctl157_private cascade;
