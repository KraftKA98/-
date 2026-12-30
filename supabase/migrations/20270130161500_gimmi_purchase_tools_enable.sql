-- Пп. 997 и 1000: отдельно включаем два проверенных инструмента покупателя.
-- Выполняется после зелёного CI кандидата; 998/999 ждут согласованной редакции и отдельного решения.
set local lock_timeout = '2s';
do $activation$
declare changed integer;
begin
  if (select count(*) from gimmi_v156_private.flags where key in ('decision_day','purchase_plan') and not needs_edition and not enabled)<>2
  or (select count(*) from gimmi_v156_private.flags where key in ('other_recipient','shop_handoff') and needs_edition and not enabled)<>2 then
    raise exception 'Неожиданное состояние переключателей новых функций; остановить выпуск';
  end if;
  update gimmi_v156_private.flags set enabled=true,updated_at=now()
    where key in ('decision_day','purchase_plan') and not needs_edition and not enabled;
  get diagnostics changed=row_count;
  if changed<>2 then raise exception 'Не удалось включить два инструмента покупателя'; end if;
end $activation$;
