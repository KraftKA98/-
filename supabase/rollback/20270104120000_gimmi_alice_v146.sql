-- Откат ГИМИ v146 (навык Алисы). Привязки и коды удаляются.
drop function if exists public.gimi_alice_touch_v146(text, text);
drop function if exists public.gimi_alice_code_v146(text, text);
drop function if exists public.gimi_alice_unlink_voice_v146(text, text);
drop function if exists public.gimi_alice_publish_v146(text, text, text, text, text, text, numeric);
drop function if exists public.gimi_alice_wishes_v146(text, text);
drop function if exists public.gimi_alice_confirm_v146(text);
drop function if exists public.gimi_alice_links_v146();
drop function if exists public.gimi_alice_unlink_v146(uuid);
drop function if exists public.gimi_alice_gate_v146(text);
drop schema if exists gimi_v146_private cascade;
