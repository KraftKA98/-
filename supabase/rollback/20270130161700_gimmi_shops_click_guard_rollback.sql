-- Откат только тела RPC до версии 151; данные и переключатель не меняются.
set local lock_timeout = '2s';
create or replace function public.gimi_shops_click_v148(p_item bigint, p_request uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_url text; v_param text; v_feed uuid; v_cat text; v_prog gimmi_v151_biz.programs; v_erid text; v_token uuid;
begin
  perform gimi_v148_private.service_only();
  select i.url, f.subid_param, f.id, i.gimi_category, f.erid into v_url, v_param, v_feed, v_cat, v_erid
  from gimi_v148_private.picks p join gimi_v148_private.items i on i.id = p.item_id join gimi_v148_private.feeds f on f.id = i.feed_id
  where p.item_id = p_item and p.request_id = p_request and gimi_v148_private.labelled(f) and i.url ~ '^https?://';
  if v_url is null then return jsonb_build_object('ok', false); end if;
  select pr.* into v_prog from gimi_v148_private.feeds f join gimmi_v151_biz.programs pr on pr.id = f.program_id where f.id = v_feed;
  insert into gimi_v148_private.clicks(item_id, request_id, feed_id, category, program_id) values (p_item, p_request, v_feed, v_cat, v_prog.id) returning token into v_token;
  return jsonb_build_object('ok', true, 'url', v_url, 'param', coalesce(v_prog.subid_param, v_param), 'subid', v_token,
    'template', coalesce(v_prog.link_template, ''), 'erid', case when coalesce(v_prog.erid_in_link, false) then v_erid else '' end);
end $$;

revoke all on function public.gimi_shops_click_v148(bigint, uuid) from public, anon, authenticated;
grant execute on function public.gimi_shops_click_v148(bigint, uuid) to service_role;
