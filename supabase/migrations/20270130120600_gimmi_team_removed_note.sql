-- Аудит 164.3.118, п. 833: владелец убрал сотрудника из команды — сотрудник узнаёт об этом одной строкой.
-- Раньше сообщали владельцу («Сделка вернулась к тебе») и покупателю, а сам менеджер видел только «Назначение снято или сделка недоступна».
-- Приглашение, отозванное до ответа, уносит с собой и уведомление о нём. Кто вышел сам (gimmi_team → leave), тому не пишем.
set local lock_timeout = '2s';

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  if position(p_to in v_def) > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %: %', p_fn, v_n, left(p_from, 60); end if;
  execute replace(v_def, p_from, p_to);
end $function$;
select pg_temp.patch('hochu_social_private.business(text,jsonb)',
  E'   update hochu_social_private.team set status=''removed'' where shop_id=v_shop and user_id=(p_data->>''user_id'')::uuid;return ''{}''::jsonb;',
  E'   v_user:=(p_data->>''user_id'')::uuid;
   select t.status into v_body from hochu_social_private.team t where t.shop_id=v_shop and t.user_id=v_user for update;
   update hochu_social_private.team set status=''removed'' where shop_id=v_shop and user_id=v_user;
   -- п. 833
   if v_body=''active'' then
    perform gimmi_outbox.tell(v_user,null,null,''Ты больше не в команде магазина''||coalesce('' «''||left(s.name,80)||''»'',''''),''Сделки ведёт владелец. Переписка по ним осталась у него.'') from hochu_growth_private.shops s where s.id=v_shop;
   elsif v_body=''pending'' then
    delete from gimmi_ops_v151.jobs j where j.kind=''outbox:notice'' and j.status in (''pending'',''failed'') and j.payload->>''user''=v_user::text and j.payload#>>''{link,kind}''=''invite'' and j.payload#>>''{link,ref}''=v_shop::text;
    delete from public.notifications n where n.recipient_id=v_user and n.kind=''invite'' and n.ref=v_shop and n.title=''Приглашение в команду'';
   end if;
   return ''{}''::jsonb;');
