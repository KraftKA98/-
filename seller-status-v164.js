/* ГИММИ 164.3.89 (аудит, п. 159): статус продавца рядом с его именем (заявка — seller-verification-v164.js).
   В карточке предложения отметка есть у каждого продавца: «Проверенная компания», «Проверенный ИП», «Проверенный самозанятый» —
   после сверки модератором; «Магазин, не проверен» и «Частное лицо» — со слов продавца. Нажатие раскрывает пояснение.
   В остальных местах (сравнение, список сохранённых) отметка — только у проверенных, как раньше у значка «Проверенная компания».
   Сведения — одна функция gimmi_seller_status (статус и дата сверки, без ИНН и имени). Модуль — в коде кабинета: предложения видит только вошедший. */
const sellerStatus164 = (() => {
  'use strict';
  const UUID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/i, CALL = /^showSeller\('([0-9a-f-]{36})'\)/i;
  const RETURN = 'О возврате и гарантии договорись в чате до оплаты.';
  const KINDS = {
    company: { text: 'Проверенная компания', ok: true, hint: 'Юридическое лицо: модератор сверил ИНН и ОГРН с реестром. Наименование и реквизиты — в профиле продавца.' },
    ip: { text: 'Проверенный ИП', ok: true, hint: 'Индивидуальный предприниматель: модератор сверил ИНН и ОГРНИП с реестром.' },
    self: { text: 'Проверенный самозанятый', ok: true, hint: 'Платит налог на профессиональный доход: модератор сверил статус по ИНН. ' + RETURN },
    business: { text: 'Магазин, не проверен', hint: 'Продавец указал, что он магазин или компания, но реквизиты ГИММИ ещё не сверил. Попроси их до оплаты.' },
    individual: { text: 'Частное лицо', hint: 'Так указал продавец. Частное лицо — не магазин: правила возврата и гарантии для магазинов, как правило, не действуют. Условия обсуди в чате.' }
  };
  const known = new Map(), waiting = new Set();
  let timer = 0, busy = false;

  function badge(id, info) {
    const kind = KINDS[info.s], node = document.createElement('button');
    node.type = 'button';
    node.className = 'seller-status-v164' + (kind.ok ? ' is-ok' : '');
    node.dataset.action = 'seller-status';
    node.dataset.statusV164 = id;
    node.setAttribute('aria-expanded', 'false');
    node.setAttribute('aria-label', 'Статус продавца: ' + kind.text + '. Показать пояснение');
    node.innerHTML = (kind.ok ? '<svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><path d="M3.2 8.4l3 3 6.6-7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>' : '') + '<span>' + kind.text + '</span>';
    return node;
  }
  /* before — отметка стоит перед узлом (строка рейтинга в карточке предложения), иначе — после кнопки с именем. */
  function place(node, id, before, all) {
    const near = before ? node.previousElementSibling : node.nextElementSibling, has = near?.dataset?.statusV164 === id || (before && node.parentElement.querySelector(`[data-status-v164="${id}"]`));
    if (!known.has(id)) return void waiting.add(id);
    if (has) return;
    const info = known.get(id);
    if (info && KINDS[info.s] && (all || KINDS[info.s].ok)) node[before ? 'before' : 'after'](badge(id, info));
  }
  function paint() {
    for (const node of document.querySelectorAll('[data-offer-rating]')) {
      const id = (String(node.dataset.offerRating).match(UUID) || [])[0]?.toLowerCase();
      if (id) place(node, id, true, true);
    }
    for (const node of document.querySelectorAll('[data-on-click^="showSeller(\'"]')) {
      const id = (node.getAttribute('data-on-click').match(CALL) || [])[1]?.toLowerCase();
      if (!id || node.closest('.actions153') || node.closest('[data-offer-id],article')?.querySelector('[data-offer-rating]')) continue;
      place(node, id, false, !!node.closest('.comparison-overview-v53,.comparison-mobile-v33'));
    }
    if (waiting.size && !busy) void ask();
  }
  async function ask() {
    if (typeof db === 'undefined' || !db || !user) return;
    busy = true;
    const stamp = accountStampV29(), ids = [...waiting].slice(0, 200);
    ids.forEach(id => waiting.delete(id));
    try {
      const { data, error } = await db.rpc('gimmi_seller_status', { p_ids: ids });
      if (error) throw error;
      if (accountCurrentV29(stamp)) for (const id of ids) known.set(id, data?.[id] || null);
    } catch (e) {
      gimmiCore.report('seller-status', 'seller-status-v164', e);
      for (const id of ids) known.set(id, null);
      setTimeout(() => ids.forEach(id => known.delete(id)), 60000);
    }
    // Пока шёл запрос, страница могла снова поставить тех же продавцов в очередь — второй раз не спрашиваем.
    for (const id of ids) waiting.delete(id);
    busy = false;
    schedule();
  }
  function schedule() {
    timer ||= setTimeout(() => { timer = 0; paint(); }, 180);
  }
  gimmiCore.actions.on('seller-status', el => {
    const open = el.getAttribute('aria-expanded') === 'true', next = el.nextElementSibling;
    el.setAttribute('aria-expanded', String(!open));
    if (open) return void (next?.matches('.seller-status-hint-v164') && next.remove());
    const info = known.get(el.dataset.statusV164), kind = KINDS[info?.s]; if (!kind) return;
    const hint = document.createElement('p');
    hint.className = 'seller-status-hint-v164 small';
    hint.setAttribute('role', 'note');
    hint.textContent = (info.n ? kind.hint.replace('модератор сверил ', 'модератор сверил имя, ') : kind.hint) + (kind.ok && info.at ? ' Дата сверки — ' + new Date(info.at + 'T12:00:00').toLocaleDateString('ru-RU') + '. Это не гарантия качества товара.' : '');
    el.after(hint);
  });
  document.addEventListener('gimmi:account', () => { known.clear(); waiting.clear(); schedule(); });
  gimmiCore.dom.on(schedule, { match: '[data-offer-rating],[data-on-click^="showSeller("]' });
  schedule();
  /* Новый аудит, п. 573: до сохранения профиля — предупредить, что с другим именем значок скроется. true — можно сохранять. */
  async function nameOk(name) {
    if (!name || name === profile?.display_name) return true;
    try {
      const { data, error } = await db.rpc('gimmi_names', { p_action: 'check', p_data: { name } });
      if (error) throw error;
      return !data?.badge || !!data.refusal || await gimmiCore.ask({ title: 'Значок проверки скроется', input: false, ok: 'Сменить имя',
        text: 'Модератор сверял другое имя. Новое он посмотрит заново, а до его решения покупатели не увидят значок. Вернёшь прежнее имя — значок появится сразу.' });
    } catch (e) { gimmiCore.report('name-check', 'seller-status-v164', e); return true; } // решает сервер
  }
  return { nameOk, text: id => KINDS[known.get(String(id).toLowerCase())?.s]?.text || '', refresh: schedule };
})();

/* Заявка на проверку статуса — редкое окно: файл seller-verification-v164.js загружается по нажатию. */
async function openBusinessVerification() {
  if (!requireAuth()) return;
  try {
    await gimmiCore.lazy('seller-verification-v164.js', () => window.sellerVerification164);
    await sellerVerification164();
  } catch (e) {
    gimmiCore.report('seller-verification', 'seller-status-v164', e);
    toast('Форма не загрузилась — проверь связь и попробуй ещё раз');
  }
}
