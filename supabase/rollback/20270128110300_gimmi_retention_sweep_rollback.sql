-- Откат 20270128110300_gimmi_retention_sweep.sql: одна порция в сутки, без срока для непрочитанных и журналов. Удалённое не вернётся.
set lock_timeout = '5s';
CREATE OR REPLACE FUNCTION gimmi_ops_v151.task_gimmi_retention_v157()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r gimmi_ops_v151.retention_rules; v_n bigint; v_del bigint; v_warned integer; v_out jsonb := '{}'::jsonb;
begin
  for r in select * from gimmi_ops_v151.retention_rules order by key loop
    v_del := 0; v_warned := 0;
    if r.key = 'notifications_read' then
      if r.enabled and r.deletes then
        with d as (select n.id from public.notifications n where n.read_at is not null and n.read_at < now() - r.keep limit 5000)
        delete from public.notifications n using d where n.id = d.id;
        get diagnostics v_del = row_count;
      end if;
      select count(*) into v_n from public.notifications n where n.read_at is not null and n.read_at < now() - r.keep;
    elsif r.key = 'wish_views' then
      if r.enabled and r.deletes then
        with d as (select w.request_id, w.viewer from gimi_v143_private.wish_views w where w.seen_at < now() - r.keep limit 5000)
        delete from gimi_v143_private.wish_views w using d where w.request_id = d.request_id and w.viewer = d.viewer;
        get diagnostics v_del = row_count;
      end if;
      select count(*) into v_n from gimi_v143_private.wish_views w where w.seen_at < now() - r.keep;
    elsif r.key in ('requests_closed', 'deal_messages', 'direct_messages') then
      if r.enabled and r.deletes and not r.needs_edition then
        v_del := gimmi_ops_v151.retention_purge(r.key);
        v_warned := gimmi_ops_v151.retention_warn(r.key);
      end if;
      select count(*) into v_n from gimmi_ops_v151.retention_due(r.key);
    else
      v_n := null;
    end if;
    update gimmi_ops_v151.retention_rules set candidates = v_n, counted_at = now(), deleted_total = deleted_total + v_del where key = r.key;
    v_out := v_out || jsonb_build_object(r.key, jsonb_build_object('candidates', v_n, 'deleted', v_del, 'warned', v_warned));
  end loop;
  return v_out;
end $function$

;
drop function if exists gimmi_ops_v151.gimmi_retention_batch(text, interval, integer);
drop function if exists gimmi_ops_v151.gimmi_notices_stale(interval, integer);
delete from gimmi_ops_v151.retention_rules where key = 'notifications_unread';
