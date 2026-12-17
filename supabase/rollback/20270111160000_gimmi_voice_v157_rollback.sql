-- Откат 157.7 · CL2-UX-13: снимает триггер голоса уведомлений; данные не меняются.
drop trigger if exists notice_voice_v157 on public.notifications;
drop function if exists hochu_guidance_private.notice_voice_trg_v157();
drop function if exists hochu_guidance_private.notice_voice_v157(text);
