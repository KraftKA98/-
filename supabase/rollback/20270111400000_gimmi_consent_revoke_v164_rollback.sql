-- Откат 164.3.1 (п. 199): убрать функцию отзыва согласия. Уже поставленные отметки отзыва в журнале остаются.
drop function if exists public.gimmi_consent_revoke();
