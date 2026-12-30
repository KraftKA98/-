-- 962: доступ к сделке одной строкой в журнале, с причиной и участниками
set local lock_timeout = '2s';
create or replace function pg_temp.patch(p_fn regprocedure,p_from text,p_to text)
returns void language plpgsql as $$
declare v_def text:=pg_get_functiondef(p_fn); n integer;
begin
  n:=(length(v_def)-length(replace(v_def,p_from,'')))/length(p_from);
  if n<>1 then raise exception '%: ожидалось одно совпадение, найдено %',p_fn,n;end if;
  execute replace(v_def,p_from,p_to);
end $$;
select pg_temp.patch('public.gimmi_admin_users_v156(text,jsonb)', $old$where c0.target_id = u.id and c0.deal_id is null order by c0.at desc limit 10$old$, $new$where c0.target_id = u.id order by c0.at desc limit 10$new$);
select pg_temp.patch('public.gimmi_admin_users_v156(text,jsonb)', $old$    -- Две строки доступа к сделке остаются для выгрузки каждого участника; журнал объединяет их по одному событию.
    return coalesce((with recent as materialized (
        select * from gimmi_v156_private.card_views order by at desc, id desc limit 200
      ), legacy as materialized (
        -- Старый журнал записывал участников подряд в одной транзакции. Сначала берём новейшую пару ID.
        select c.*, (row_number() over (partition by at,admin_id,deal_id,reason order by id desc)-1)/2 pair_no
        from recent c where c.deal_id is not null and c.access_id is null
      ), pairs as (
        select at,admin_id,deal_id,reason,pair_no,
          count(*)=2 and count(distinct target_id)=2 pair_ok
        from legacy group by at,admin_id,deal_id,reason,pair_no
      ), legacy_groups as (
        select l.at,l.admin_id,l.deal_id,l.reason,
          count(distinct l.target_id)=2 and bool_and(p.pair_ok) pairs_ok
        from legacy l join pairs p on p.at=l.at and p.admin_id=l.admin_id and p.deal_id=l.deal_id
          and p.reason is not distinct from l.reason and p.pair_no=l.pair_no
        group by l.at,l.admin_id,l.deal_id,l.reason
      ), classified as (
        select c.*, case when c.deal_id is null then 'card'
          when c.access_id is not null or g.pairs_ok then 'deal' else 'legacy' end kind,
          case when g.pairs_ok then l.pair_no end legacy_pair,
          case when c.deal_id is null or (c.access_id is null and not coalesce(g.pairs_ok,false)) then c.id end single_id
        from recent c left join legacy l on l.id=c.id left join legacy_groups g
          on g.at=l.at and g.admin_id=l.admin_id and g.deal_id=l.deal_id and g.reason is not distinct from l.reason
      ), grouped as (
        select c.at, c.admin_id, c.deal_id, c.reason, c.kind, max(c.id) seq,
          (array_agg(c.target_id order by c.id))[1] target_id,
          array_agg(distinct c.target_id) target_ids,
          string_agg(coalesce(tp.display_name, c.target_id::text), ' · ' order by c.id) target_name
        from classified c left join public.profiles tp on tp.id = c.target_id
        group by c.at,c.admin_id,c.deal_id,c.reason,c.access_id,c.legacy_pair,c.single_id,c.kind
        order by c.at desc, max(c.id) desc limit 100
      ) select jsonb_agg(jsonb_build_object('at', c.at, 'admin_id', c.admin_id, 'admin_name', ap.display_name,
        'target_id', c.target_id, 'target_ids', c.target_ids, 'target_name', c.target_name,
        'deal_id', c.deal_id, 'reason', c.reason, 'kind', c.kind) order by c.at desc,c.seq desc)
      from grouped c left join public.profiles ap on ap.id = c.admin_id), '[]'::jsonb);$old$, $new$    return coalesce((select jsonb_agg(jsonb_build_object('at', c.at, 'admin_id', c.admin_id, 'admin_name', ap.display_name,
        'target_id', c.target_id, 'target_name', tp.display_name) order by c.at desc)
      from (select * from gimmi_v156_private.card_views order by at desc limit 100) c
      left join public.profiles ap on ap.id = c.admin_id left join public.profiles tp on tp.id = c.target_id), '[]'::jsonb);$new$);
select pg_temp.patch('hochu_growth_private.log_deal_view(uuid,text)', $old$insert into gimmi_v156_private.card_views(admin_id,target_id,deal_id,reason,access_id)
    select a, x, p_deal, why, access_id$old$, $new$insert into gimmi_v156_private.card_views(admin_id,target_id,deal_id,reason)
    select a, x, p_deal, why$new$);
select pg_temp.patch('hochu_growth_private.log_deal_view(uuid,text)', $old$declare a uuid := auth.uid(); d public.deals; why text; access_id uuid := gen_random_uuid();$old$, $new$declare a uuid := auth.uid(); d public.deals; why text;$new$);
-- access_id оставляем: это сведения об уже состоявшихся просмотрах, не стираем историю при откате.
