-- Аудит 164.3.136, UX-002, UX-003: одно слово для одного понятия в ответах и уведомлениях базы.
-- Встреча — «встреча» (не «желание»), «условия встречи»; в торгах — «цена» (не «ставка»). Меняются только тексты:
-- правила, права и данные прежние. Если текст в функции не найден, миграция останавливается и ничего не меняет.
set local lock_timeout = '2s';
do $patch$ declare f text := pg_get_functiondef('public.gimi_meet_v101(text,jsonb)'::regprocedure); begin
  if strpos(f, $t$до 5 желаний$t$) = 0 then raise exception 'public.gimi_meet_v101(text,jsonb): не найден текст %', $t$до 5 желаний$t$; end if;
  f := replace(f, $t$до 5 желаний$t$, $t$до 5 встреч$t$);
  if strpos(f, $t$'Не указано желание'$t$) = 0 then raise exception 'public.gimi_meet_v101(text,jsonb): не найден текст %', $t$'Не указано желание'$t$; end if;
  f := replace(f, $t$'Не указано желание'$t$, $t$'Не указана встреча'$t$);
  if strpos(f, $t$выйти из своего желания — его можно отменить$t$) = 0 then raise exception 'public.gimi_meet_v101(text,jsonb): не найден текст %', $t$выйти из своего желания — его можно отменить$t$; end if;
  f := replace(f, $t$выйти из своего желания — его можно отменить$t$, $t$выйти из своей встречи — её можно отменить$t$);
  if strpos(f, $t$уже есть предложение по этому желанию — измени его или отзови$t$) = 0 then raise exception 'public.gimi_meet_v101(text,jsonb): не найден текст %', $t$уже есть предложение по этому желанию — измени его или отзови$t$; end if;
  f := replace(f, $t$уже есть предложение по этому желанию — измени его или отзови$t$, $t$уже есть условия для этой встречи — измени их или отзови$t$);
  if strpos(f, $t$По этому желанию уже достаточно предложений$t$) = 0 then raise exception 'public.gimi_meet_v101(text,jsonb): не найден текст %', $t$По этому желанию уже достаточно предложений$t$; end if;
  f := replace(f, $t$По этому желанию уже достаточно предложений$t$, $t$Для этой встречи уже достаточно вариантов$t$);
  if strpos(f, $t$'Новое предложение условий'$t$) = 0 then raise exception 'public.gimi_meet_v101(text,jsonb): не найден текст %', $t$'Новое предложение условий'$t$; end if;
  f := replace(f, $t$'Новое предложение условий'$t$, $t$'Предложили условия встречи'$t$);
  if strpos(f, $t$Отменить желание может только автор$t$) = 0 then raise exception 'public.gimi_meet_v101(text,jsonb): не найден текст %', $t$Отменить желание может только автор$t$; end if;
  f := replace(f, $t$Отменить желание может только автор$t$, $t$Отменить встречу может только автор$t$);
  execute f;
end $patch$;
do $patch$ declare f text := pg_get_functiondef('gimi_meet_private.close_due()'::regprocedure); begin
  if strpos(f, $t$'По желанию «' || r.title || '» не хватило$t$) = 0 then raise exception 'gimi_meet_private.close_due(): не найден текст %', $t$'По желанию «' || r.title || '» не хватило$t$; end if;
  f := replace(f, $t$'По желанию «' || r.title || '» не хватило$t$, $t$'На встречу «' || r.title || '» не хватило$t$);
  execute f;
end $patch$;
do $patch$ declare f text := pg_get_functiondef('hochu_auction_private.guard_deal()'::regprocedure); begin
  if strpos(f, $t$Продавец отозвал эту ставку$t$) = 0 then raise exception 'hochu_auction_private.guard_deal(): не найден текст %', $t$Продавец отозвал эту ставку$t$; end if;
  f := replace(f, $t$Продавец отозвал эту ставку$t$, $t$Продавец отозвал эту цену$t$);
  execute f;
end $patch$;
do $patch$ declare f text := pg_get_functiondef('hochu_growth_private.quote_api(text,jsonb)'::regprocedure); begin
  if strpos(f, $t$доступны вне аукционов. В торгах используй обычную ставку$t$) = 0 then raise exception 'hochu_growth_private.quote_api(text,jsonb): не найден текст %', $t$доступны вне аукционов. В торгах используй обычную ставку$t$; end if;
  f := replace(f, $t$доступны вне аукционов. В торгах используй обычную ставку$t$, $t$доступны вне торгов. В торгах предлагай обычную цену$t$);
  execute f;
end $patch$;
do $patch$ declare f text := pg_get_functiondef('public.gimmi_auction_withdraw(uuid)'::regprocedure); begin
  if strpos(f, $t$Торги уже не идут: ставку не отозвать$t$) = 0 then raise exception 'public.gimmi_auction_withdraw(uuid): не найден текст %', $t$Торги уже не идут: ставку не отозвать$t$; end if;
  f := replace(f, $t$Торги уже не идут: ставку не отозвать$t$, $t$Торги уже не идут: цену не отозвать$t$);
  if strpos(f, $t$Отозвать ставку в этих торгах$t$) = 0 then raise exception 'public.gimmi_auction_withdraw(uuid): не найден текст %', $t$Отозвать ставку в этих торгах$t$; end if;
  f := replace(f, $t$Отозвать ставку в этих торгах$t$, $t$Отозвать цену в этих торгах$t$);
  if strpos(f, $t$Отозвать ставку можно$t$) = 0 then raise exception 'public.gimmi_auction_withdraw(uuid): не найден текст %', $t$Отозвать ставку можно$t$; end if;
  f := replace(f, $t$Отозвать ставку можно$t$, $t$Отозвать цену можно$t$);
  if strpos(f, $t$10 минут: ставку уже не отозвать$t$) = 0 then raise exception 'public.gimmi_auction_withdraw(uuid): не найден текст %', $t$10 минут: ставку уже не отозвать$t$; end if;
  f := replace(f, $t$10 минут: ставку уже не отозвать$t$, $t$10 минут: цену уже не отозвать$t$);
  if strpos(f, $t$'Продавец отозвал ставку'$t$) = 0 then raise exception 'public.gimmi_auction_withdraw(uuid): не найден текст %', $t$'Продавец отозвал ставку'$t$; end if;
  f := replace(f, $t$'Продавец отозвал ставку'$t$, $t$'Продавец отозвал цену'$t$);
  if strpos(f, $t$отозвана ставка $t$) = 0 then raise exception 'public.gimmi_auction_withdraw(uuid): не найден текст %', $t$отозвана ставка $t$; end if;
  f := replace(f, $t$отозвана ставка $t$, $t$отозвана цена $t$);
  execute f;
end $patch$;
do $patch$ declare f text := pg_get_functiondef('hochu_auction_private.record_bid()'::regprocedure); begin
  if strpos(f, $t$Можно снизить свою ставку$t$) = 0 then raise exception 'hochu_auction_private.record_bid(): не найден текст %', $t$Можно снизить свою ставку$t$; end if;
  f := replace(f, $t$Можно снизить свою ставку$t$, $t$Можно снизить свою цену$t$);
  execute f;
end $patch$;
do $patch$ declare f text := pg_get_functiondef('public.gimmi_offer_edit(uuid,jsonb)'::regprocedure); begin
  if strpos(f, $t$В торгах цену меняет ставка: снизь её в торгах$t$) = 0 then raise exception 'public.gimmi_offer_edit(uuid,jsonb): не найден текст %', $t$В торгах цену меняет ставка: снизь её в торгах$t$; end if;
  f := replace(f, $t$В торгах цену меняет ставка: снизь её в торгах$t$, $t$Идут торги: снизить цену можно в панели торгов$t$);
  execute f;
end $patch$;
do $patch$ declare f text := pg_get_functiondef('hochu_auction_private.guard_offer()'::regprocedure); begin
  if strpos(f, $t$Новые ставки не принимаются$t$) = 0 then raise exception 'hochu_auction_private.guard_offer(): не найден текст %', $t$Новые ставки не принимаются$t$; end if;
  f := replace(f, $t$Новые ставки не принимаются$t$, $t$Новые цены не принимаются$t$);
  execute f;
end $patch$;
do $patch$ declare f text := pg_get_functiondef('public.gimmi_offer_withdraw(uuid,text)'::regprocedure); begin
  if strpos(f, $t$Идут торги: ставку можно отозвать$t$) = 0 then raise exception 'public.gimmi_offer_withdraw(uuid,text): не найден текст %', $t$Идут торги: ставку можно отозвать$t$; end if;
  f := replace(f, $t$Идут торги: ставку можно отозвать$t$, $t$Идут торги: цену можно отозвать$t$);
  execute f;
end $patch$;
