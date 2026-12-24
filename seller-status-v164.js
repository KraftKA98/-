/* ГИММИ 164.3.89 (аудит, п. 159): статус продавца рядом с его именем и заявка на проверку статуса.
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
    hint.textContent = kind.hint + (kind.ok && info.at ? ' Дата сверки — ' + new Date(info.at + 'T12:00:00').toLocaleDateString('ru-RU') + '. Это не гарантия качества товара.' : '');
    el.after(hint);
  });
  document.addEventListener('gimmi:account', () => { known.clear(); waiting.clear(); schedule(); });
  gimmiCore.dom.on(schedule);
  schedule();
  return { text: id => KINDS[known.get(String(id).toLowerCase())?.s]?.text || '', refresh: schedule };
})();

/* ---------- Заявка на проверку статуса (Гимми 18.2; 164.3.89 — самозанятые) ----------
   Реквизиты читают только заявитель и модераторы; сервер повторяет все проверки формы. */
const VERIFY_TITLE_V164 = 'Проверка статуса продавца';
async function openBusinessVerification() {
  if (!requireAuth()) return;
  modal({ title: VERIFY_TITLE_V164, body: '<div class="empty">Загрузка статуса…</div>' });
  try {
    const { data: s, error } = await db.rpc('hochu_verification_mine_v181');
    if (error) throw error;
    const status = s?.status || 'none', shop = profile?.seller_type === 'business';
    const statuses = { none: 'Не подавали заявку', pending: 'На ручной проверке', verified: 'Проверка пройдена', rejected: 'Отклонено', revoked: 'Проверка отозвана' };
    const existing = s?.legal_name ? gimmiCore.html`<div class="card"><b>${s.legal_name}</b><p class="small muted">Статус: ${statuses[status] || status}</p>${s.review_note ? gimmiCore.html`<p class="small">Комментарий модератора: ${s.review_note}</p>` : ''}</div>` : '';
    const form = ['pending', 'verified'].includes(status)
      ? `<p class="notice">${status === 'verified' ? 'Статус уже подтверждён — покупатели видят его в твоих предложениях.' : 'Заявка рассматривается. Повторная подача пока недоступна.'}</p>`
      : `<form data-action-submit="verify-submit" novalidate>
<label class="fieldlabel" for="verifyKind">Кто ты</label><select class="field" id="verifyKind" name="kind" required data-action-change="verify-kind">
<option value="self" ${shop ? '' : 'selected'}>Самозанятый</option><option value="ip" ${shop ? 'selected' : ''}>Индивидуальный предприниматель (ИП)</option><option value="company">Юридическое лицо</option></select>
<p class="small muted" data-verify-shop>Для ИП и юридического лица в профиле нужен тип «Магазин / компания».</p>
<label class="fieldlabel" for="verifyName">Имя или наименование — как в реестре</label><input class="field" id="verifyName" name="legal_name" required minlength="3" maxlength="200">
<label class="fieldlabel" for="verifyInn">ИНН</label><input class="field" id="verifyInn" name="inn" required inputmode="numeric" maxlength="12">
<div data-verify-ogrn><label class="fieldlabel" for="verifyOgrn">ОГРН / ОГРНИП</label><input class="field" id="verifyOgrn" name="ogrn" inputmode="numeric" maxlength="15"></div>
<p class="small muted">Модератор сверит данные с открытым реестром ФНС. После одобрения покупатели увидят в твоих предложениях отметку «Компания», «ИП» или «Самозанятый» и дату сверки. ИНН и имя у ИП и самозанятых не показываются; у юридического лица наименование, ИНН и ОГРН видны в профиле.</p>
<p class="small muted">Повторно подать заявку можно через 24 часа, не больше трёх раз за 30 дней. Не присылай паспорт, фотографии документов или ключи электронной подписи.</p>
${gimmiCore.pdNote()}<button class="btn block" type="submit">Отправить на проверку</button></form>`;
    modal({ title: VERIFY_TITLE_V164, body: `<div class="notice">Отметка появляется только после сверки модератором. Это не гарантия качества товара.</div>${existing}${form}` });
    const select = $('verifyKind');
    if (select) verifyKindV164(select);
  } catch (e) {
    modal({ title: VERIFY_TITLE_V164, body: gimmiCore.html`<div class="notice">Не удалось получить статус: ${gimmiCore.humanError(e)}. Попробуй ещё раз позже.</div>` });
  }
}
function verifyKindV164(select) {
  const form = select.form, self = select.value === 'self', ip = select.value === 'ip';
  form.querySelector('[data-verify-ogrn]').hidden = self;
  form.querySelector('[data-verify-shop]').hidden = self || profile?.seller_type === 'business';
  form.elements.inn.placeholder = select.value === 'company' ? '10 цифр' : '12 цифр';
  form.elements.ogrn.placeholder = ip ? '15 цифр' : '13 цифр';
  form.elements.legal_name.placeholder = self ? 'Фамилия, имя и отчество' : ip ? 'ИП Фамилия Имя Отчество' : 'ООО «Название»';
}
/* Контрольные цифры — быстрая подсказка до отправки. */
const innOkV164 = x => {
  const a = [...x].map(Number), calc = w => (w.reduce((sum, c, i) => sum + c * a[i], 0) % 11) % 10;
  return a.length === 10 ? calc([2, 4, 10, 3, 5, 9, 4, 6, 8]) === a[9]
    : a.length === 12 && calc([7, 2, 4, 10, 3, 5, 9, 4, 6, 8]) === a[10] && calc([3, 7, 2, 4, 10, 3, 5, 9, 4, 6, 8]) === a[11];
};
const ogrnOkV164 = x => Number((BigInt(x.slice(0, -1)) % (x.length === 13 ? 11n : 13n)) % 10n) === Number(x.slice(-1));
gimmiCore.actions.on('verify-kind', verifyKindV164);
gimmiCore.actions.on('verify-submit', async (form, event) => {
  event.preventDefault();
  if (!requireAuth()) return;
  const f = new FormData(form), get = k => String(f.get(k) || '').trim(), kind = get('kind'), inn = get('inn'), ogrn = kind === 'self' ? '' : get('ogrn');
  const need = { self: [12, 0], ip: [12, 15], company: [10, 13] }[kind];
  const fail = (name, text) => { toast(text); form.elements[name].focus(); };
  if (get('legal_name').length < 3) return fail('legal_name', 'Впиши имя или наименование — как в реестре');
  if (!/^\d+$/.test(inn) || inn.length !== need[0] || !innOkV164(inn)) return fail('inn', `Проверь ИНН: нужно ${need[0]} цифр, контрольная цифра должна сойтись`);
  if (need[1] && (!/^\d+$/.test(ogrn) || ogrn.length !== need[1] || !ogrnOkV164(ogrn))) return fail('ogrn', `Проверь ${kind === 'ip' ? 'ОГРНИП' : 'ОГРН'}: нужно ${need[1]} цифр, контрольная цифра должна сойтись`);
  if (!startAction('verify:submit')) return;
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    const { error } = await db.rpc('hochu_verification_submit_v181', { p_kind: kind, p_legal_name: get('legal_name'), p_inn: inn, p_ogrn: ogrn });
    if (error) throw error;
    toast('Заявка на проверку отправлена');
    await openBusinessVerification();
  } catch (e) {
    toast('Не удалось отправить: ' + gimmiCore.humanError(e));
    button.disabled = false;
  } finally { endAction('verify:submit'); }
});
