/* ГИММИ 164.3.89 (аудит, п. 159): заявка на проверку статуса продавца — ИП, юридическое лицо, самозанятый. Файл по требованию:
   openBusinessVerification() в seller-status-v164.js. Реквизиты читают только заявитель и модераторы; сервер повторяет все проверки формы. */
const VERIFY_TITLE_V164 = 'Проверка статуса продавца';
async function sellerVerification164() {
  modal({ title: VERIFY_TITLE_V164, body: '<div class="empty">Загрузка статуса…</div>' });
  const same = gimmiCore.same(); // новый аудит, п. 533: ответ опоздал, а человек уже в другом окне — его не трогаем
  try {
    const { data: s, error } = await db.rpc('hochu_verification_mine_v181');
    if (!same()) return;
    if (error) throw error;
    const status = s?.status || 'none', shop = profile?.seller_type === 'business';
    const statuses = { none: 'Не подавали заявку', pending: 'На ручной проверке', verified: 'Проверка пройдена', rejected: 'Отклонено', revoked: 'Проверка отозвана' };
    const existing = s?.legal_name ? gimmiCore.html`<div class="card"><b>${s.legal_name}</b><p class="small muted">Статус: ${s.name_changed_at ? 'Имя изменено, проверяем' : statuses[status] || status}${s.submitted_at ? '. Заявка отправлена ' + new Date(s.submitted_at).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : ''}</p>${s.review_note ? gimmiCore.html`<p class="small">Комментарий модератора: ${s.review_note}</p>` : ''}</div>` : '';
    const form = ['pending', 'verified'].includes(status)
      ? `<p class="notice">${status === 'verified' ? 'Статус уже подтверждён — покупатели видят его в твоих предложениях.' : s.name_changed_at ? gimmiCore.html`Имя в профиле другое: модератор сверял «${s.name_was}». Пока он смотрит новое, значок скрыт. Вернёшь прежнее — значок появится сразу.` : 'Заявка рассматривается. Повторная подача пока недоступна.'}</p>`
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
    if (same()) modal({ title: VERIFY_TITLE_V164, body: gimmiCore.html`<div class="notice">Не удалось получить статус: ${gimmiCore.humanError(e)}. Попробуй ещё раз позже.</div>` });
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
    await sellerVerification164();
  } catch (e) {
    toast('Не удалось отправить: ' + gimmiCore.humanError(e));
    button.disabled = false;
  } finally { endAction('verify:submit'); }
});
