async function journeyRpcV59(action, data = {}) {
  const r = await db.rpc('gimi_journey_v59', { p_action: action, p_data: data });
  if (r.error) throw r.error;
  return r.data;
}
const buyerBaseV59 = buyerRpcV58;
buyerRpcV58 = function (action = 'quota') {
  return action === 'quota' ? journeyRpcV59('quota') : buyerBaseV59(action);
};
quotaMarkupV58 = function (s, short = false) {
  // 164.3.77 (аудит, п. 007): в профиле, пока ничего не опубликовано, — одна строка вместо таблицы из нулей.
  if (short && Number(s.used) === 0 && s.plan !== 'paid')
    return `<p><strong>${gimmiCore.plural(Number(s.limit), 'публикация', 'публикации', 'публикаций')} в месяц — бесплатно</strong></p>`;
  const b = s.by_kind,
    valid =
      b &&
      ['wish', 'crowd'].every(k => Number.isSafeInteger(Number(b[k])) && Number(b[k]) >= 0) &&
      Number(b.wish) + Number(b.crowd) === Number(s.used),
    date = new Date(s.period_end).toLocaleString('ru-RU', {
      timeZone: 'Asia/Yekaterinburg',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  return `<strong>Использовано ${Number(s.used)} из ${Number(s.limit)}</strong><p>Осталось ${Number(s.remaining)} · ${s.plan === 'paid' ? 'подписка' : 'бесплатно'}</p>${valid ? `<dl class="quota-breakdown-v59"><div><dt>Желания</dt><dd>${Number(b.wish)}</dd></div><div><dt>Совместные покупки</dt><dd>${Number(b.crowd)}</dd></div></dl>` : '<p class="small muted">Подробная разбивка пока недоступна.</p>'}${s.remaining > 0 && s.remaining <= 2 ? `<p class="quota-warning-v59" role="status">Осталось ${Number(s.remaining)} ${Number(s.remaining) === 1 ? 'место' : 'места'}. Можно сохранить черновик и опубликовать позже.</p>` : s.remaining === 0 ? '<p class="quota-warning-v59">Свободных мест нет. Черновики и работа с уже опубликованными записями доступны.</p>' : ''}<details class="small muted"><summary>Подробнее</summary><p>${s.plan === 'paid' ? 'Пакет действует до' : 'Бесплатный лимит обновится'} ${esc(date)} · Екатеринбург</p><p>Желания и совместные покупки используют общий лимит. Закрытие и удаление не возвращают место, редактирование его не расходует.</p></details>`;
};
async function loadReminderPreferencesV59(host) {
  const stamp = accountStampV29();
  try {
    const s = await profileReadV138('preferences', () => journeyRpcV59('preferences'));
    if (typeof s?.enabled !== 'boolean') throw Error('Настройка недоступна');
    if (!accountCurrentV29(stamp) || !host.isConnected) return;
    host.innerHTML = `<label><input type="checkbox" ${s.enabled ? 'checked' : ''}> Напоминать о незавершённой сделке</label><details class="small muted"><summary>Когда напомним</summary><p>В колокольчике сайта — одно уведомление на сделку после трёх суток без смены этапа. Напоминания о согласованной дате остаются отдельными.</p></details><p role="status"></p>`;
    const input = host.querySelector('input');
    input.onchange = async () => {
      input.disabled = true;
      try {
        await journeyRpcV59('preferences_set', { enabled: input.checked });
        if (accountCurrentV29(stamp) && host.isConnected)
          host.querySelector('[role=status]').textContent = 'Настройка сохранена';
      } catch (e) {
        if (accountCurrentV29(stamp) && host.isConnected) {
          input.checked = !input.checked;
          host.querySelector('[role=status]').textContent = gimmiCore.humanError(e.message || 'Не удалось сохранить');
        }
      } finally {
        if (input.isConnected) input.disabled = false;
      }
    };
  } catch {
    if (accountCurrentV29(stamp) && host.isConnected) {
      host.textContent = 'Не удалось получить настройку напоминаний. ';
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'mini-link';
      b.textContent = 'Повторить';
      b.onclick = () => loadReminderPreferencesV59(host);
      host.append(b);
    }
  }
}
gimmiCore.hooks.on('profile:drawn', () => {
  if (user && configured && mode === 'profile' && (!requestsReadyV138 || ownDeals164())) {
    const host = document.createElement('section');
    host.className = 'reminder-preferences-v59';
    host.setAttribute('aria-label', 'Напоминания о сделках');
    host.textContent = 'Получаем настройку напоминаний…';
    $('profileContent').append(host);
    void loadReminderPreferencesV59(host);
  }
}, { module: 'journey-v59' });
const needsReplyBaseV59 = noticeNeedsReplyV36;
noticeNeedsReplyV36 = n => (!n.read_at && ['Сделка ждёт следующего шага', 'Получилось?'].includes(n.title)) || needsReplyBaseV59(n);
