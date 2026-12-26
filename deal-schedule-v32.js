/* Новый аудит, п. 468: дата словами — «Завтра, 27 декабря, 18:00», «сб, 26 декабря, 12:00» (год — только если не текущий). */
function scheduleDateV32(at) {
  if (!at) return 'Ещё не согласована';
  const d = new Date(at),
    now = new Date(),
    days = Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 864e5),
    name = days === 0 ? 'Сегодня' : days === 1 ? 'Завтра' : d.toLocaleDateString('ru-RU', { weekday: 'short' });
  return `${name}, ${d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', ...(d.getFullYear() !== now.getFullYear() && { year: 'numeric' }) })}, ${d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`;
}
/* Окно «Дата передачи» — файл по требованию (deal-date-v164.js): день и время кнопками, место встречи, календарь. */
function openDealScheduleV32(id) {
  return gimmiCore.lazy('deal-date-v164.js', () => window.gimmiDealDate).then(
    m => m.open(id),
    e => {
      gimmiCore.report('deal_date', 'deal-schedule', e);
      toast('Окно даты не загрузилось. Проверь интернет и попробуй ещё раз.');
    }
  );
}
