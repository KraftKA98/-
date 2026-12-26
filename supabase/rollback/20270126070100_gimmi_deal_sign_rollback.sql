-- Откат п. 436: знак при встрече. Удаляются только отметки «на месте» и секреты знаков; сделки, даты и уведомления не меняются.
drop function if exists public.gimmi_deal_sign(uuid, boolean);
drop function if exists gimmi_market.sign_word(bytea);
drop table if exists gimmi_market.meets;
