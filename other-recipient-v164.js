/* П. 998. Не загружается до явного включения; сервер проверяет ещё и вступление документов. */
(() => {
  'use strict';
  const C = gimmiCore, me = () => user?.id;
  const rpc = (action, data = {}) => C.rpc('gimmi_other_recipient', { p_action: action, p_data: data });
  const report = e => C.report('other-recipient', 'other-recipient-v164', e);
  const slots = { any: 'Не важно', morning: 'Утром', day: 'Днём', evening: 'Вечером' };
  const enabled = () => window.gimmiV156?.flags?.has('other_recipient') === true;
  async function attach(form, id) {
    if (!enabled() || !me() || !form?.isConnected) return;
    const actor = me(), city = form.elements.city, label = city?.closest('label'), submit = form.querySelector('button[type=submit]');
    if (!label || !submit || form.querySelector('[data-recipient-settings]')) return;
    try {
      if (!(await rpc('status'))?.enabled || actor !== me() || !form.isConnected) return;
      const previous = id ? await rpc('get', { request_id: id }) : null;
      if (actor !== me() || !form.isConnected || submit.disabled) return;
      const host = document.createElement('section'); host.className = 'fieldset'; host.dataset.recipientSettings = '';
      // Нет name у полей: информация о получателе не попадает в общий черновик или обычные поля запроса.
      host.innerHTML = '<label class="fieldset is-block"><span><input type="checkbox" data-recipient-enabled> Получит другой человек</span></label>' +
        '<div data-recipient-options hidden><p class="small muted">В поле «Город» укажи город получения, а не место, где живёшь ты. Имя и телефон здесь не нужны.</p>' +
        '<label class="fieldset is-block"><span class="fieldlabel">Удобное время</span><select class="field" data-recipient-slot>' +
        Object.entries(slots).map(([v,t]) => '<option value="' + v + '">' + t + '</option>').join('') +
        '</select></label><label class="fieldset is-block"><span class="fieldlabel">На вопросы отвечает</span><select class="field" data-recipient-answer><option value="buyer">Я</option><option value="recipient">Получатель (через меня)</option></select></label>' +
        '<p class="small muted">Получатель не получит доступ к твоему аккаунту или чату. Если нужно, ты сам договоришься с выбранным продавцом.</p></div>';
      label.after(host);
      const toggle = host.querySelector('[data-recipient-enabled]');
      toggle.checked = previous?.other === true;
      host.dataset.hadRecipient = toggle.checked ? '1' : '0';
      host.querySelector('[data-recipient-slot]').value = previous?.time_slot || 'any';
      host.querySelector('[data-recipient-answer]').value = previous?.answerer || 'buyer';
      const draw = () => { host.querySelector('[data-recipient-options]').hidden = !toggle.checked; };
      toggle.addEventListener('change', draw); draw();
    } catch (e) { report(e); }
  }
  async function save(form, saved, actor) {
    const host = form.querySelector('[data-recipient-settings]');
    if (!host || actor !== me()) return '';
    const checked = host.querySelector('[data-recipient-enabled]').checked;
    if (!checked && host.dataset.hadRecipient !== '1') return '';
    try {
      await rpc(checked ? 'set' : 'clear', checked ? {
        request_id: saved.id, city: saved.city, time_slot: host.querySelector('[data-recipient-slot]').value,
        answerer: host.querySelector('[data-recipient-answer]').value
      } : { request_id: saved.id });
      return '';
    } catch (e) {
      report(e);
      return 'Желание сохранено, но настройка получения не сохранилась. Открой редактирование и проверь её.';
    }
  }
  async function show(id, host) {
    if (!enabled() || !me() || !host?.isConnected) return;
    const marker = document.createElement('p'), actor = me();
    if (host.querySelector('[data-recipient-mark]')) return;
    marker.className = 'notice small'; marker.dataset.recipientMark = ''; marker.hidden = true;
    const anchor = host.querySelector('.request-lifetime-panel');
    if (!anchor) return;
    anchor.after(marker);
    try {
      const row = await rpc('get', { request_id: id });
      if (actor !== me() || !marker.isConnected || viewCurrentV50?.key !== 'request:' + id) return;
      if (row?.other) {
        marker.textContent = 'Получит другой человек, ' + row.city + (row.time_slot ? ' · ' + slots[row.time_slot] : '') +
          (row.answerer ? ' · ' + (row.answerer === 'buyer' ? 'отвечает покупатель' : 'отвечает получатель, через покупателя') : '');
        marker.hidden = false;
      }
    } catch (e) { report(e); marker.remove(); }
  }
  async function deal(s, host) {
    if (!enabled() || !me() || !s.is_buyer || !host?.isConnected) return;
    const actor = me();
    try {
      const row = await rpc('get', { request_id: s.request_id });
      if (actor !== me() || !host.isConnected || host.dataset.deal !== s.deal_id || !row?.other) return;
      if (!host.querySelector('[data-recipient-reminder]')) {
        const p = document.createElement('p'); p.className = 'notice small'; p.dataset.recipientReminder = '';
        p.textContent = 'Предупреди получателя о дате';
        const anchor = host.querySelector('.g-deal-thing'); anchor?.after(p);
      }
    } catch (e) { report(e); }
  }
  window.gimmiRecipient = { attach, save, show, deal };
})();
