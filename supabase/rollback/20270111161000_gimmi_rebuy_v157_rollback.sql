-- Откат 157.7 · CL2-UX-12: убирает функцию «Купить снова»; уведомления не трогает.
drop function if exists public.gimmi_rebuy_v157(uuid, uuid);
