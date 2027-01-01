-- Откат 20270201100600_gimmi_one_vocabulary: прежние тексты ответов и уведомлений.
set local lock_timeout = '2s';
do $patch$ declare f text := pg_get_functiondef('public.gimi_meet_v101(text,jsonb)'::regprocedure); begin
  if strpos(f, $t$до 5 встреч$t$) = 0 then raise exception 'public.gimi_meet_v101(text,jsonb): не найден текст %', $t$до 5 встреч$t$; end if;
  f := replace(f, $t$до 5 встреч$t$, $t$до 5 желаний$t$);
  if strpos(f, $t$'Не указана встреча'$t$) = 0 then raise exception 'public.gimi_meet_v101(text,jsonb): не найден текст %', $t$'Не указана встреча'$t$; end if;
  f := replace(f, $t$'Не указана встреча'$t$, $t$'Не указано желание'$t$);
  if strpos(f, $t$выйти из своей встречи — её можно отменить$t$) = 0 then raise exception 'public.gimi_meet_v101(text,jsonb): не найден текст %', $t$выйти из своей встречи — её можно отменить$t$; end if;
  f := replace(f, $t$выйти из своей встречи — её можно отменить$t$, $t$выйти из своего желания — его можно отменить$t$);
  if strpos(f, $t$уже есть условия для этой встречи — измени их или отзови$t$) = 0 then raise exception 'public.gimi_meet_v101(text,jsonb): не найден текст %', $t$уже есть условия для этой встречи — измени их или отзови$t$; end if;
  f := replace(f, $t$уже есть условия для этой встречи — измени их или отзови$t$, $t$уже есть предложение по этому желанию — измени его или отзови$t$);
  if strpos(f, $t$Для этой встречи уже достаточно вариантов$t$) = 0 then raise exception 'public.gimi_meet_v101(text,jsonb): не найден текст %', $t$Для этой встречи уже достаточно вариантов$t$; end if;
  f := replace(f, $t$Для этой встречи уже достаточно вариантов$t$, $t$По этому желанию уже достаточно предложений$t$);
  if strpos(f, $t$'Предложили условия встречи'$t$) = 0 then raise exception 'public.gimi_meet_v101(text,jsonb): не найден текст %', $t$'Предложили условия встречи'$t$; end if;
  f := replace(f, $t$'Предложили условия встречи'$t$, $t$'Новое предложение условий'$t$);
  if strpos(f, $t$Отменить встречу может только автор$t$) = 0 then raise exception 'public.gimi_meet_v101(text,jsonb): не найден текст %', $t$Отменить встречу может только автор$t$; end if;
  f := replace(f, $t$Отменить встречу может только автор$t$, $t$Отменить желание может только автор$t$);
  execute f;
end $patch$;
do $patch$ declare f text := pg_get_functiondef('gimi_meet_private.close_due()'::regprocedure); begin
  if strpos(f, $t$'На встречу «' || r.title || '» не хватило$t$) = 0 then raise exception 'gimi_meet_private.close_due(): не найден текст %', $t$'На встречу «' || r.title || '» не хватило$t$; end if;
  f := replace(f, $t$'На встречу «' || r.title || '» не хватило$t$, $t$'По желанию «' || r.title || '» не хватило$t$);
  execute f;
end $patch$;
do $patch$ declare f text := pg_get_functiondef('hochu_auction_private.guard_deal()'::regprocedure); begin
  if strpos(f, $t$Продавец отозвал эту цену$t$) = 0 then raise exception 'hochu_auction_private.guard_deal(): не найден текст %', $t$Продавец отозвал эту цену$t$; end if;
  f := replace(f, $t$Продавец отозвал эту цену$t$, $t$Продавец отозвал эту ставку$t$);
  execute f;
end $patch$;
do $patch$ declare f text := pg_get_functiondef('hochu_growth_private.quote_api(text,jsonb)'::regprocedure); begin
  if strpos(f, $t$доступны вне торгов. В торгах предлагай обычную цену$t$) = 0 then raise exception 'hochu_growth_private.quote_api(text,jsonb): не найден текст %', $t$доступны вне торгов. В торгах предлагай обычную цену$t$; end if;
  f := replace(f, $t$доступны вне торгов. В торгах предлагай обычную цену$t$, $t$доступны вне аукционов. В торгах используй обычную ставку$t$);
  execute f;
end $patch$;
do $patch$ declare f text := pg_get_functiondef('public.gimmi_auction_withdraw(uuid)'::regprocedure); begin
  if strpos(f, $t$Торги уже не идут: цену не отозвать$t$) = 0 then raise exception 'public.gimmi_auction_withdraw(uuid): не найден текст %', $t$Торги уже не идут: цену не отозвать$t$; end if;
  f := replace(f, $t$Торги уже не идут: цену не отозвать$t$, $t$Торги уже не идут: ставку не отозвать$t$);
  if strpos(f, $t$Отозвать цену в этих торгах$t$) = 0 then raise exception 'public.gimmi_auction_withdraw(uuid): не найден текст %', $t$Отозвать цену в этих торгах$t$; end if;
  f := replace(f, $t$Отозвать цену в этих торгах$t$, $t$Отозвать ставку в этих торгах$t$);
  if strpos(f, $t$Отозвать цену можно$t$) = 0 then raise exception 'public.gimmi_auction_withdraw(uuid): не найден текст %', $t$Отозвать цену можно$t$; end if;
  f := replace(f, $t$Отозвать цену можно$t$, $t$Отозвать ставку можно$t$);
  if strpos(f, $t$10 минут: цену уже не отозвать$t$) = 0 then raise exception 'public.gimmi_auction_withdraw(uuid): не найден текст %', $t$10 минут: цену уже не отозвать$t$; end if;
  f := replace(f, $t$10 минут: цену уже не отозвать$t$, $t$10 минут: ставку уже не отозвать$t$);
  if strpos(f, $t$'Продавец отозвал цену'$t$) = 0 then raise exception 'public.gimmi_auction_withdraw(uuid): не найден текст %', $t$'Продавец отозвал цену'$t$; end if;
  f := replace(f, $t$'Продавец отозвал цену'$t$, $t$'Продавец отозвал ставку'$t$);
  if strpos(f, $t$отозвана цена $t$) = 0 then raise exception 'public.gimmi_auction_withdraw(uuid): не найден текст %', $t$отозвана цена $t$; end if;
  f := replace(f, $t$отозвана цена $t$, $t$отозвана ставка $t$);
  execute f;
end $patch$;
do $patch$ declare f text := pg_get_functiondef('hochu_auction_private.record_bid()'::regprocedure); begin
  if strpos(f, $t$Можно снизить свою цену$t$) = 0 then raise exception 'hochu_auction_private.record_bid(): не найден текст %', $t$Можно снизить свою цену$t$; end if;
  f := replace(f, $t$Можно снизить свою цену$t$, $t$Можно снизить свою ставку$t$);
  execute f;
end $patch$;
do $patch$ declare f text := pg_get_functiondef('public.gimmi_offer_edit(uuid,jsonb)'::regprocedure); begin
  if strpos(f, $t$Идут торги: снизить цену можно в панели торгов$t$) = 0 then raise exception 'public.gimmi_offer_edit(uuid,jsonb): не найден текст %', $t$Идут торги: снизить цену можно в панели торгов$t$; end if;
  f := replace(f, $t$Идут торги: снизить цену можно в панели торгов$t$, $t$В торгах цену меняет ставка: снизь её в торгах$t$);
  execute f;
end $patch$;
do $patch$ declare f text := pg_get_functiondef('hochu_auction_private.guard_offer()'::regprocedure); begin
  if strpos(f, $t$Новые цены не принимаются$t$) = 0 then raise exception 'hochu_auction_private.guard_offer(): не найден текст %', $t$Новые цены не принимаются$t$; end if;
  f := replace(f, $t$Новые цены не принимаются$t$, $t$Новые ставки не принимаются$t$);
  execute f;
end $patch$;
do $patch$ declare f text := pg_get_functiondef('public.gimmi_offer_withdraw(uuid,text)'::regprocedure); begin
  if strpos(f, $t$Идут торги: цену можно отозвать$t$) = 0 then raise exception 'public.gimmi_offer_withdraw(uuid,text): не найден текст %', $t$Идут торги: цену можно отозвать$t$; end if;
  f := replace(f, $t$Идут торги: цену можно отозвать$t$, $t$Идут торги: ставку можно отозвать$t$);
  execute f;
end $patch$;
