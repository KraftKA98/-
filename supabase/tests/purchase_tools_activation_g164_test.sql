-- Итоговое состояние выпуска: только инструменты покупателя включены; юридически зависимые остаются закрыты.
begin;
do $check$
begin
  if (select count(*) from gimmi_v156_private.flags where key in ('decision_day','purchase_plan') and enabled and not needs_edition)<>2 then
    raise exception 'Не включены два проверенных инструмента';
  end if;
  if (select count(*) from gimmi_v156_private.flags where key in ('other_recipient','shop_handoff') and not enabled and needs_edition)<>2 then
    raise exception 'Нарушена юридическая блокировка';
  end if;
  if not gimmi_decision.enabled() or gimmi_recipient.enabled() or gimmi_handoff.enabled() then
    raise exception 'Серверные ограждения расходятся с переключателями';
  end if;
  if exists(select from gimmi_core.deletion_gaps()) then raise exception 'Пропуск в удалении данных'; end if;
end $check$;
rollback;
