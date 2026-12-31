// Заказы, оплата и цены владельца; набор из отдельных инструментов — только для индивидуальных договоров (аудит, п. 238).
// Подгружается при открытии (business-tools.js): на старте страницы этот код никому не нужен.
let tariffStateV35 = null,
  tariffUndoV36 = null;
gimmiCore.style(
  'tariff-builder-v35',
  `
    .tariff-options-v35{display:grid;gap:10px}
    .tariff-option-v35{padding:14px;border:1px solid var(--line);border-radius:var(--g-radius-md,14px);background:var(--g-surface)}
    .tariff-pick-v35{display:flex;gap:12px;align-items:flex-start;cursor:pointer}
    .tariff-pick-v35 input{width:22px;height:22px;flex:none}
    .tariff-pick-v35 small{display:block;color:var(--muted);margin-top:6px;line-height:1.5}
    .tariff-qty-v35{display:flex;align-items:center;gap:12px;margin-top:12px;font-size:var(--fs-13)}
    .tariff-qty-v35 input{max-width:120px}
    .tariff-total-v35{margin:16px 0;padding:16px;background:var(--g-soft);border-radius:var(--g-radius-md,14px);overflow-wrap:anywhere}
    .tariff-controls-v35{display:grid;grid-template-columns:1fr 1fr;gap:10px}
    .tariff-controls-v35 .btn{white-space:normal}
    .tariff-consent-v35{display:flex;gap:10px;align-items:flex-start;line-height:1.5;margin:14px 0;font-size:var(--fs-13)}
    .tariff-consent-v35 input{flex:none;width:22px;height:22px}
    .tariff-terms-v164{display:grid;grid-template-columns:max-content 1fr;gap:6px 14px;margin:14px 0;line-height:1.5}.tariff-terms-v164 dt{color:var(--g-muted)}:is(.tariff-terms-v164,.tariff-consent-v35) a{color:var(--g-green-2);text-underline-offset:3px}.tariff-terms-v164 dd{margin:0;min-width:0;overflow-wrap:anywhere}
    #tariffOrderV35{overflow-wrap:anywhere}
    #tariffOrderV35>.btn{margin-top:10px}
    @media(max-width:400px){.tariff-controls-v35{grid-template-columns:1fr}}
    .preset-grid-v36{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
    .preset-card-v36{background:var(--g-soft);border:1px solid var(--g-line);border-radius:var(--g-radius-md,14px);text-align:left;padding:14px;min-width:0;color:var(--ink)}
    .preset-card-v36 small,.preset-card-v36 span{display:block;font-size:var(--fs-13);line-height:1.5;margin-top:8px}
    .preset-card-v36 small{color:var(--muted)}
    .preset-card-v36 span{font-weight:600}
    .preset-card-v36:focus-visible{outline:3px solid var(--g-green)}
    .tariff-presets-v36{margin-bottom:18px}
    @media(max-width:500px){.preset-grid-v36{grid-template-columns:1fr}}
    .pay-methods-v144{border:1px solid var(--g-line);border-radius:var(--g-radius-md,14px);padding:10px 12px;margin:10px 0;display:grid;gap:8px}
    .pay-methods-v144 legend{font-weight:750;padding:0 6px}
    .pay-method-v144{display:flex;gap:10px;align-items:flex-start;cursor:pointer}
    .pay-method-v144 input{margin-top:4px}
    .pay-method-v144 small{display:block;color:var(--muted)}
  `
);
const tariffKindsV35 = { month: 'месяц · 30 дней', lead: 'заявка', campaign: 'кампания', report: 'отчёт' };
const tariffStatusesV35 = {
  requested: 'На согласовании',
  approved: 'Готов к оплате',
  payment_pending: 'Ожидается подтверждение оплаты',
  paid: 'Оплачен · ожидает подключения',
  fulfilled: 'Подключение подтверждено',
  rejected: 'Отклонён',
  cancelled: 'Отменён',
  refunded: 'Возвращён',
  partially_refunded: 'Частичный возврат · обратись в поддержку'
};
function resetTariffV35() {
  tariffStateV35 = tariffUndoV36 = null;
}
async function tariffRpcV35(action, data = {}) {
  const { data: result, error } = await db.rpc('hochu_tariff_v35', { p_action: action, p_data: data });
  if (error) throw error;
  return result;
}
async function paymentCallV35(action, id = null, accept = false, method = undefined) {
  if (action === 'create' && !paidSaleV164()) throw Error('Подключение услуг площадки приостановлено');
  const session = await db.auth.getSession();
  if (session.error) throw session.error;
  const token = session.data?.session?.access_token;
  const r = await fetch(window.HOCHU_CONFIG.supabaseUrl + '/functions/v1/hochu-payments-v35', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: window.HOCHU_CONFIG.supabaseKey,
      ...(token ? { authorization: 'Bearer ' + token } : {})
    },
    body: JSON.stringify({ action, id, accept_terms: accept, ...(method ? { method } : {}) })
  });
  const result = await r.json();
  if (!r.ok) throw Error(result.error || 'Сервис оплаты недоступен');
  return result;
}
function tariffRangeV35(min, max, open) {
  return open ? 'от ' + money(min) : min === max ? money(min) : money(min) + '–' + money(max);
}
function tariffSummaryV35(catalog, items) {
  let monthlyMin = 0,
    monthlyMax = 0,
    usageMin = 0,
    usageMax = 0,
    monthlyOpen = false,
    usageOpen = false,
    exact = 0,
    ready = true,
    count = 0;
  for (const c of catalog) {
    const q = Number(items[c.code] || 0);
    if (!q) continue;
    if (!Number.isInteger(q) || q < 1 || q > 10000 || (c.kind === 'month' && q !== 1))
      throw Error('Количество — целое число от 1 до 10 000');
    count++;
    const priced = c.enabled && c.unit_minor != null,
      lo = priced ? Number(c.unit_minor) / 100 : c.price_min,
      hi = priced ? lo : (c.price_max ?? c.price_min),
      open = !priced && c.price_max == null;
    if (c.kind === 'month') {
      monthlyMin += lo * q;
      monthlyMax += hi * q;
      monthlyOpen ||= open;
    } else {
      usageMin += lo * q;
      usageMax += hi * q;
      usageOpen ||= open;
    }
    ready &&= c.enabled && Number.isSafeInteger(Number(c.unit_minor)) && Number(c.unit_minor) > 0;
    exact += Number(c.unit_minor || 0) * q;
  }
  return {
    monthlyMin,
    monthlyMax,
    usageMin,
    usageMax,
    monthlyOpen,
    usageOpen,
    ready: ready && count > 0,
    exact,
    count
  };
}
function tariffLinesV35(snapshot) {
  return (snapshot?.lines || [])
    .map(
      l => `<li>${esc(l.title)}${l.qty > 1 ? ' × ' + Number(l.qty) : ''} · ${esc(tariffKindsV35[l.kind] || '')}</li>`
    )
    .join('');
}
async function openTariffBuilderV35() {
  if (!requireAuth()) return;
  const stamp = accountStampV29();
  modal({
    title: 'Набор для индивидуального договора',
    body: '<section id="tariffPanelV35" data-workspace-private aria-busy="true">Загружаем инструменты…</section>'
  });
  const host = $('tariffPanelV35');
  try {
    const s = await tariffRpcV35('load');
    if (!accountCurrentV29(stamp) || !host.isConnected) return;
    // Продавцу — страница «Тарифы»; набор из отдельных инструментов составляет только владелец площадки.
    if (!s.owner) return openBusinessPlans();
    s.catalog = s.catalog.filter(c => !AUTO_V164.includes(c.code));
    tariffStateV35 = {
      stamp,
      catalog: s.catalog,
      items: { ...(s.draft?.items || {}) },
      note: s.draft?.note || '',
      revision: s.draft?.revision || 0,
      orders: s.orders,
      requestKey: null,
      requestSignature: null
    };
    host.setAttribute('aria-busy', 'false');
    host.innerHTML = `<p class="notice small">Набор из отдельных инструментов — для договора с конкретным магазином; продавцы его не видят. Пока точные цены не утверждены, показана вилка. Сохранение и заявка не являются оплатой и не включают доступ.</p>${tariffPresetsMarkupV36(s.catalog)}<form id="tariffFormV35" data-on-submit="submitTariffV35(event)"><div class="tariff-options-v35">${s.catalog.map(c => `<article class="tariff-option-v35"><label class="tariff-pick-v35"><input type="checkbox" name="pick" value="${esc(c.code)}" ${tariffStateV35.items[c.code] ? 'checked' : ''} data-on-change="readTariffFormV35()"><span><b>${esc(c.title)}</b><small>${c.unit_minor != null && c.enabled ? money(Number(c.unit_minor) / 100) : tariffRangeV35(c.price_min, c.price_max, c.price_max == null)} / ${esc(tariffKindsV35[c.kind])}${c.code === 'ai' ? ' · лимиты согласуются отдельно' : ''}</small></span></label>${c.kind !== 'month' ? `<label class="tariff-qty-v35">Количество<input class="field" type="number" min="1" max="10000" step="1" data-qty="${esc(c.code)}" value="${Number(tariffStateV35.items[c.code] || 1)}" data-on-change="readTariffFormV35()"></label>` : ''}</article>`).join('')}</div><section id="tariffTotalV35" class="tariff-total-v35" aria-live="polite"></section>${growthField('Пожелания к подключению', 'note', 'textarea', 'maxlength="500"')}<p class="small muted">Месячные инструменты — на 30 дней, без автопродления. Заявки, кампании и отчёты считаются отдельно. Условия и сроки подключения согласуются до оплаты. После оплаты выбранные услуги подключит поддержка в согласованный срок.</p>${growthAlert()}<div class="tariff-controls-v35"><button class="btn ghost" type="button" data-on-click="saveTariffV35(this)">Сохранить набор</button><button class="btn" type="submit">Отправить на согласование</button></div><p id="tariffSavedV35" role="status" class="small muted"></p></form><h3>Мои заказы</h3>${s.orders.map(o => `<article class="card"><b>${esc(tariffStatusesV35[o.status] || o.status)}</b>${o.provider_test ? '<span class="chip">Тестовая оплата</span>' : ''}<ul class="small">${tariffLinesV35(o.snapshot)}</ul>${o.amount_minor ? `<p>${money(Number(o.amount_minor) / 100)}</p>` : ''}<button class="btn ghost block" data-on-click="openTariffOrderV35('${o.id}')">Открыть заказ</button></article>`).join('') || '<p class="empty">Заказов пока нет</p>'}${s.owner ? '<button class="btn ghost block" data-on-click="openTariffOwnerV35()">Цены и заказы · владелец</button>' : ''}`;
    host.querySelector('[name=note]').value = tariffStateV35.note;
    host.querySelector('[name=note]').addEventListener('input', () => {
      if (tariffStateV35?.stamp === stamp) tariffStateV35.note = host.querySelector('[name=note]').value;
    });
    renderTariffTotalV35();
  } catch (e) {
    if (accountCurrentV29(stamp) && host.isConnected)
      host.innerHTML = `<p role="alert">${esc(workspaceError(e))}</p><button class="btn ghost block" data-on-click="openTariffBuilderV35()">Повторить</button>`;
  }
}
function readTariffFormV35() {
  const f = $('tariffFormV35');
  if (!f || !tariffStateV35 || !accountCurrentV29(tariffStateV35.stamp)) return;
  const items = {};
  for (const pick of f.querySelectorAll('[name=pick]')) {
    const q = f.querySelector('[data-qty="' + pick.value + '"]');
    if (q) q.disabled = !pick.checked;
    if (pick.checked) items[pick.value] = Number(q ? q.value : 1);
  }
  tariffStateV35.items = items;
  tariffStateV35.note = f.elements.note.value;
  renderTariffTotalV35();
}
function renderTariffTotalV35() {
  const host = $('tariffTotalV35');
  if (!host || !tariffStateV35) return;
  try {
    const q = tariffSummaryV35(tariffStateV35.catalog, tariffStateV35.items);
    host.innerHTML = `<b>Выбрано инструментов: ${q.count}</b>${tariffSelectionV36(tariffStateV35)}<p>Месячная часть: ${tariffRangeV35(q.monthlyMin, q.monthlyMax, q.monthlyOpen)}</p><p>Разовые услуги: ${tariffRangeV35(q.usageMin, q.usageMax, q.usageOpen)}</p>${q.ready ? `<p><b>По утверждённым ценам: ${money(q.exact / 100)}</b></p>` : '<p class="small muted">Это вилка цен. Точная сумма появится после утверждения цен и согласования заказа.</p>'}`;
    $('tariffFormV35').querySelector('[type=submit]').disabled = !q.count;
    for (const input of $('tariffFormV35').querySelectorAll('[data-qty]'))
      input.disabled = !tariffStateV35.items[input.dataset.qty];
  } catch (e) {
    host.innerHTML = `<p role="alert">${esc(e.message)}</p>`;
    $('tariffFormV35').querySelector('[type=submit]').disabled = true;
  }
}
function saveTariffV35(button) {
  readTariffFormV35();
  const state = tariffStateV35;
  if (!state) return;
  return workspaceBusy(button, async () => {
    const items = { ...state.items },
      note = state.note,
      revision = state.revision;
    const s = await tariffRpcV35('save', { items, note, revision });
    if (accountCurrentV29(state.stamp) && tariffStateV35 === state && button.isConnected) {
      state.revision = s.revision;
      $('tariffSavedV35').textContent =
        'Набор сохранён в аккаунте. Изменения после сохранения нужно сохранить ещё раз.';
    }
  });
}
function submitTariffV35(event) {
  return workspaceAction(event, async () => {
    readTariffFormV35();
    const state = tariffStateV35;
    if (!state) return;
    const items = { ...state.items },
      note = state.note,
      signature = JSON.stringify([items, note]);
    if (state.requestSignature !== signature) {
      state.requestSignature = signature;
      state.requestKey = crypto.randomUUID();
    }
    const s = await tariffRpcV35('submit', { id: state.requestKey, items, note });
    if (accountCurrentV29(state.stamp)) await openTariffOrderV35(s.id);
  });
}
/* 164.3.86 (аудит, п. 206 и 220): до оплаты видны исполнитель, срок, порядок подключения и возврата. */
const AUTO_V164 = ['buyer_month', 'seller_pro']; // подключаются сами после оплаты, цена постоянная (п. 220 и 241)
const tariffTermsV164 = o => {
  const lines = o.snapshot?.lines || [],
    month = lines.length > 0 && lines.every(l => AUTO_V164.includes(l.code));
  const row = (name, value) => `<dt>${name}</dt><dd>${value}</dd>`;
  return `<dl class="tariff-terms-v164"><dt>Исполнитель</dt><dd data-tariff-payee-v164>Загружаем сведения…</dd>${row('Срок', month ? '30 дней с момента оплаты. Подписка включится сразу, автопродления нет.' : 'Указан в условиях заказа. Подключает владелец после подтверждения оплаты.')}
    ${row('Возврат', '<a href="./paid.html#refund" target="_blank" rel="noopener">Отказ, возврат и ошибки списания</a>')}</dl>`;
};
/* Сведения об исполнителе берутся из опубликованного Соглашения: в заказе и в документе всегда одно и то же. Нет сведений — нет оплаты. */
const tariffPayeeV164 = async host => {
  const box = host.querySelector('[data-tariff-payee-v164]');
  if (!box) return;
  try {
    const reply = await fetch('./terms.html');
    if (!reply.ok) throw Error('terms_' + reply.status);
    const req = new DOMParser().parseFromString(await reply.text(), 'text/html').querySelector('.req'),
      who = req?.querySelector('p')?.textContent.replace(/^[^:]*:\s*/, '').trim();
    if (!/ИНН \d{10}/.test(who || '')) throw Error('no_payee');
    box.textContent = who;
  } catch (e) {
    gimmiCore.report('tariff-payee', 'tariff-builder-v35', e);
    box.textContent = 'Сведения не загрузились. Обнови заказ — без них оплата недоступна.';
    host.querySelector('[data-tariff-pay-v164]')?.setAttribute('disabled', '');
  }
};
async function openTariffOrderV35(id) {
  if (!requireAuth()) return;
  const stamp = accountStampV29();
  modal({
    title: 'Заказ',
    body: '<section id="tariffOrderV35" data-workspace-private>Загрузка…</section>'
  });
  const host = $('tariffOrderV35');
  try {
    const [s, billing] = await Promise.all([
      tariffRpcV35('get', { id }),
      paidSaleV164() ? paymentCallV35('status').catch(() => ({ enabled: false, message: 'Сервис оплаты пока недоступен' })) : {enabled:false}
    ]);
    if (!accountCurrentV29(stamp) || !host.isConnected) return;
    const o = s.order;
    host.innerHTML = `<h3>${esc(tariffStatusesV35[o.status] || o.status)}</h3><p class="small muted">№ ${esc(o.id)}</p>${o.provider_test ? '<p class="notice">Тестовый платёж. Реальных денег и платного доступа нет.</p>' : ''}<ul>${tariffLinesV35(o.snapshot)}</ul>${o.amount_minor ? `<p class="price">${money(Number(o.amount_minor) / 100)}</p>` : '<p>Точная сумма ещё не согласована.</p>'}${o.terms ? `<h3>Условия подключения</h3><p class="qa-text">${esc(o.terms)}</p>` : ''}${o.expires_at ? `<p class="small muted">Предложение действительно до ${gimmiCore.when(o.expires_at, 1)}.</p>` : ''}${o.status === 'approved' || o.status === 'payment_pending' ? tariffTermsV164(o) : ''}${paidSaleV164() && (o.status === 'approved' || o.status === 'payment_pending') ? `<label class="tariff-consent-v35"><input id="tariffConsentV35" type="checkbox"><span>Принимаю сумму и условия заказа (<a href="./terms.html" target="_blank" rel="noopener">Соглашение, пп. 4.4–4.5</a>)</span></label><p class="small muted tariff-mail-v157">Для оплаты и кассового чека адрес электронной почты аккаунта будет передан ООО НКО «ЮМани» (ЮKassa).</p>${tariffMethodsV144(billing, o)}<button class="btn block" ${billing.enabled ? '' : 'disabled'} data-tariff-pay-v164 data-on-click="payTariffV35('${o.id}',this)">${billing.test ? 'Тестовая оплата' : 'Оплатить'}</button>${!billing.enabled ? `<p class="notice small">${esc(billing.message || 'Оплата пока не подключена')}</p>` : ''}` : ''}${o.provider_id ? `<button class="btn ghost block" data-on-click="checkTariffPaymentV35('${o.id}',this)">Проверить оплату</button>` : ''}${o.status === 'requested' ? `<p class="small muted">Заявка на рассмотрении. Деньги не списывались.</p><button class="btn gray block" data-on-click="tariffDoV35(this,'cancel',{id:'${o.id}'},()=>openTariffOrderV35('${o.id}'))">Отменить заявку</button>` : ''}${o.fulfillment_note ? `<p class="notice qa-text">${esc(o.fulfillment_note)}</p>` : ''}${o.refunded_minor ? `<p>Возвращено: ${money(Number(o.refunded_minor) / 100)}</p>` : ''}<div id="tariffPaymentLinkV35"></div><button class="btn ghost block" data-on-click="openTariffOrderV35('${o.id}')">Обновить заказ</button><button class="btn ghost block" data-on-click="openBusinessPlans()">${paidSaleV164() ? 'К тарифам' : 'К истории услуг'}</button><button class="btn ghost block" data-on-click="openSupportV30()">Поддержка</button>`;
    await tariffPayeeV164(host);
  } catch (e) {
    if (accountCurrentV29(stamp) && host.isConnected)
      host.innerHTML = `<p role="alert">${esc(workspaceError(e))}</p><button class="btn ghost block" data-on-click="openTariffOrderV35('${id}')">Повторить</button>`;
  }
}
function safeTariffUrlV35(value) {
  const u = new URL(value);
  if (
    u.protocol !== 'https:' ||
    u.username ||
    u.password ||
    !['yoomoney.ru', 'yookassa.ru'].some(h => u.hostname === h || u.hostname.endsWith('.' + h))
  )
    throw Error('Неизвестный адрес оплаты');
  return u.href;
}
function payTariffV35(id, button) {
  if (!paidSaleV164()) return toast('Подключение услуг площадки приостановлено');
  const stamp = accountStampV29();
  return workspaceBusy(button, async () => {
    if (!$('tariffConsentV35')?.checked) throw Error('Подтверди сумму и условия заказа');
    const method = tariffMethodV144();
    const s = await paymentCallV35('create', id, true, method);
    if (!accountCurrentV29(stamp) || !button.isConnected) return;
    if (s.status === 'paid' || s.status === 'fulfilled') return openTariffOrderV35(id);
    if (s.confirmation_url) {
      const url = safeTariffUrlV35(s.confirmation_url);
      $('tariffPaymentLinkV35').innerHTML =
        `<p class="notice small">${esc(tariffPayNoticeV144(s, method))}</p><a class="btn block" target="_blank" rel="noopener noreferrer" href="${esc(url)}">Перейти к оплате</a>`;
    } else await openTariffOrderV35(id);
  });
}
function checkTariffPaymentV35(id, button) {
  const stamp = accountStampV29();
  return workspaceBusy(button, async () => {
    await paymentCallV35('check', id);
    if (accountCurrentV29(stamp) && button.isConnected) await openTariffOrderV35(id);
  });
}
function tariffDoV35(button, action, data, after) {
  const stamp = accountStampV29();
  return workspaceBusy(button, async () => {
    await tariffRpcV35(action, data);
    if (accountCurrentV29(stamp) && button.isConnected) await after?.();
  });
}
function tariffSubmitV35(event, action, values, after) {
  return workspaceAction(event, async (actor, form) => {
    const stamp = accountStampV29();
    await tariffRpcV35(action, values(new FormData(form)));
    if (accountCurrentV29(stamp) && form.isConnected) await after?.();
  });
}
function openTariffOwnerV35(offset = 0) {
  return growthView(
    'Тарифы: цены и заказы',
    () => tariffRpcV35('owner', { offset }),
    s =>
      `<p class="notice small">Укажи утверждённую стоимость инструментов, затем согласуй состав и условия заказа. Подключение услуг подтверждай только после фактической настройки. Ключи ЮKassa задаются в секретах сервера, а не здесь.</p><details><summary>Настроить точные цены</summary><form data-on-submit="saveTariffPricesV35(event)">${s.catalog.filter(c => !AUTO_V164.includes(c.code)).map(c => `<label class="fieldset"><b>${esc(c.title)} · ${esc(tariffKindsV35[c.kind])}</b><input class="field" type="number" step="0.01" min="1" max="1000000000" name="price_${esc(c.code)}" ${c.unit_minor != null ? `value="${Number(c.unit_minor) / 100}"` : ''} placeholder="Точная цена, ₽"><span><input type="checkbox" name="enable_${esc(c.code)}" ${c.enabled ? 'checked' : ''}> Утвердить цену для новых заказов</span></label>`).join('')}${growthAlert()}<button class="btn block" type="submit">Сохранить цены</button></form></details>${s.orders.map(o => `<article class="card"><b>${esc(o.display_name || 'Пользователь')}</b><p>${esc(tariffStatusesV35[o.status])}${o.provider_test ? ' · ТЕСТОВЫЙ' : ''}</p>${o.status === 'paid' && o.fulfillment_note ? `<p class="notice qa-text">${esc(o.fulfillment_note)}</p>` : ''}<ul>${tariffLinesV35(o.snapshot)}</ul><p class="qa-text">${esc(o.note)}</p>${o.amount_minor ? `<p>${money(Number(o.amount_minor) / 100)}</p>` : ''}${o.status === 'requested' ? `<form data-on-submit="tariffSubmitV35(event,'review',f=>({id:'${o.id}',approve:f.get('decision')==='approve',terms:f.get('terms')}),()=>openTariffOwnerV35(${offset}))"><select class="field" name="decision"><option value="approve">Согласовать точную сумму и условия</option><option value="reject">Отклонить</option></select>${growthField('Условия: срок подключения, длительность, лимиты и состав услуг либо причина отказа', 'terms', 'textarea', 'minlength="10" maxlength="1000" required')}${growthAlert()}<button class="btn block" type="submit">Подтвердить решение</button></form>` : ''}${o.status === 'paid' && !o.provider_test ? `<button class="btn ghost block" data-on-click="openTariffAccessV35('${o.id}')">Настроить пакет доступа по условиям заказа</button><form data-on-submit="tariffSubmitV35(event,'fulfill',f=>({id:'${o.id}',note:f.get('note')}),()=>openTariffOwnerV35(${offset}))">${growthField('Что фактически подключено и на какой срок', 'note', 'textarea', 'minlength="10" maxlength="500" required')}${growthAlert()}<button class="btn block" type="submit">Подтвердить выполненное подключение</button></form>` : ''}<button class="btn ghost block" data-on-click="openTariffOrderV35('${o.id}')">История заказа</button></article>`).join('') || '<p class="empty">Заказов нет</p>'}<div class="workspace-actions">${offset ? `<button class="btn ghost" data-on-click="openTariffOwnerV35(${Math.max(0, offset - 30)})">Назад</button>` : ''}${s.orders.length === 30 ? `<button class="btn ghost" data-on-click="openTariffOwnerV35(${offset + 30})">Дальше</button>` : ''}</div><button class="btn ghost block" data-on-click="openPlanRequests()">Отдельные запросы доступа PRO / Business</button>`
  );
}
function saveTariffPricesV35(event) {
  return tariffSubmitV35(
    event,
    'prices',
    f => ({
      prices: [
        'demand',
        'integration',
        'ai',
        'leads',
        'recurring',
        'ads',
        'store',
        'monitor',
        'reports',
        'api',
        'team'
      ].map(code => {
        const raw = String(f.get('price_' + code) || '').trim(),
          enabled = f.get('enable_' + code) === 'on';
        if (enabled && !raw) throw Error('Укажи цену включённого инструмента');
        if (raw && !/^\d+(\.\d{1,2})?$/.test(raw)) throw Error('Цена — рубли и не более двух знаков копеек');
        return { code, unit_minor: raw ? Math.round(Number(raw) * 100) : null, enabled };
      })
    }),
    () => openTariffOwnerV35()
  );
}
function paymentReturnV35() {
  const url = new URL(location.href),
    id = url.searchParams.get('payment_order');
  if (!id || !/^[-a-f0-9]{36}$/.test(id)) return;
  url.searchParams.delete('payment_order');
  history.replaceState(history.state, '', url);
  modal({
    title: 'Проверка оплаты',
    body: `<p>Возврат с платёжной страницы ещё не подтверждает оплату. Войди в аккаунт и открой заказ, затем нажми «Проверить оплату».</p><button class="btn block" data-on-click="openTariffOrderV35('${id}')">Открыть заказ</button>`
  });
}
function openTariffAccessV35(id) {
  return growthView(
    'Настройка доступа после оплаты',
    () => tariffRpcV35('get', { id }),
    s => {
      const o = s.order;
      if (o.status !== 'paid' || o.provider_test)
        return '<p class="notice">Настройка доступна после реальной подтверждённой оплаты.</p>';
      return `<p class="notice small">PRO и Business дают полный прежний пакет, а не отдельные модули. Выдавай такой пакет только если это соответствует согласованным условиям. Для услуг без пакета выполни подключение отдельно и затем подтверди результат заказа.</p><form data-on-submit="socialMutate(event,'license_grant',f=>({user_id:'${o.user_id}',plan:f.get('plan'),days:Number(f.get('days')),reason:f.get('reason')}),()=>openTariffOwnerV35())"><select class="field" name="plan"><option value="pro">PRO</option><option value="business">Business</option></select>${growthField('Срок, дней', 'days', 'number', 'min="1" max="365" value="30" required')}${growthField('Основание выдачи по оплаченному заказу', 'reason', 'textarea', 'minlength="10" maxlength="500" required')}${growthAlert()}<button class="btn block" type="submit">Выдать указанный пакет на срок</button></form>`;
    }
  );
}

const tariffPresetsV36 = {
  start: { title: 'Начинаю продавать', codes: ['demand', 'monitor'] },
  shop: { title: 'У меня магазин', codes: ['integration', 'store', 'monitor'] },
  team: { title: 'Работаем командой', codes: ['integration', 'store', 'team', 'api'] }
};
function tariffPresetsMarkupV36(catalog) {
  return `<section class="tariff-presets-v36"><h3>Начни с готового набора</h3><p class="small muted">Кнопка заменит текущий выбор инструментов. Состав можно изменить; заявка и оплата не отправляются автоматически.</p><div class="preset-grid-v36">${Object.entries(
    tariffPresetsV36
  )
    .map(([key, p]) => {
      const q = tariffSummaryV35(catalog, Object.fromEntries(p.codes.map(c => [c, 1])));
      return `<button type="button" class="preset-card-v36" data-on-click="applyTariffPresetV36('${key}')"><b>${esc(p.title)}</b><small>${p.codes.map(code => esc(catalog.find(c => c.code === code)?.title || code)).join(' · ')}</small><span>${q.ready ? money(q.exact / 100) : tariffRangeV35(q.monthlyMin, q.monthlyMax, q.monthlyOpen)} / 30 дней${q.ready ? '' : ' · вилка цен'}</span></button>`;
    })
    .join('')}</div><div id="tariffPresetUndoV36"></div></section>`;
}
function applyTariffPresetV36(key) {
  const p = tariffPresetsV36[key],
    form = $('tariffFormV35');
  if (!p || !form || !tariffStateV35 || !accountCurrentV29(tariffStateV35.stamp)) return;
  readTariffFormV35();
  tariffUndoV36 = { stamp: tariffStateV35.stamp, items: { ...tariffStateV35.items } };
  for (const pick of form.querySelectorAll('[name=pick]')) pick.checked = p.codes.includes(pick.value);
  readTariffFormV35();
  $('tariffPresetUndoV36').innerHTML =
    '<button type="button" class="mini-link" data-on-click="undoTariffPresetV36()">Вернуть предыдущий выбор</button>';
}
function undoTariffPresetV36() {
  if (!tariffUndoV36 || !tariffStateV35 || tariffUndoV36.stamp !== tariffStateV35.stamp) return;
  const form = $('tariffFormV35');
  if (!form) return;
  for (const pick of form.querySelectorAll('[name=pick]')) {
    pick.checked = !!tariffUndoV36.items[pick.value];
    const qty = form.querySelector('[data-qty="' + pick.value + '"]');
    if (qty && pick.checked) qty.value = tariffUndoV36.items[pick.value];
  }
  readTariffFormV35();
  tariffUndoV36 = null;
  $('tariffPresetUndoV36').innerHTML = '';
}
function tariffSelectionV36(state) {
  return `<ul class="small">${state.catalog
    .filter(c => state.items[c.code])
    .map(c => `<li>${esc(c.title)}${Number(state.items[c.code]) > 1 ? ' × ' + Number(state.items[c.code]) : ''}</li>`)
    .join('')}</ul>`;
}

/* Гимми 144: выбор способа оплаты тарифа — СБП (по умолчанию) или банковская карта.
   СБП показывается, только если ЮKassa подтвердила, что способ включён в магазине. */
const payNamesV144 = { sbp: 'СБП', bank_card: 'Банковская карта' };
function tariffMethodsV144(billing, order) {
  if (!billing?.enabled) return '';
  const locked = payNamesV144[order?.pay_method_v144] ? order.pay_method_v144 : '';
  const list = locked ? [locked] : Array.isArray(billing.methods) ? billing.methods.filter(m => payNamesV144[m]) : [];
  if (!list.length) return '';
  const chosen = list.includes('sbp') ? 'sbp' : list[0];
  const hints = {
    sbp: 'по QR-коду или в приложении твоего банка, без ввода номера карты',
    bank_card: 'ввод данных карты на защищённой странице ЮKassa'
  };
  return `<fieldset class="pay-methods-v144"><legend>Способ оплаты</legend>${list.map(m => `<label class="pay-method-v144"><input type="radio" name="payMethodV144" value="${m}" ${m === chosen ? 'checked' : ''}><span><b>${payNamesV144[m]}</b><small>${hints[m]}</small></span></label>`).join('')}${locked ? '<p class="small muted">Способ выбран при первой попытке оплаты этого заказа.</p>' : ''}</fieldset>`;
}
function tariffMethodV144() {
  return document.querySelector('input[name=payMethodV144]:checked')?.value || null;
}
function tariffPayNoticeV144(result, wanted) {
  const used = result?.method || null;
  if (result?.test) return 'Это тестовая оплата без реальных денег.';
  if (used === 'sbp')
    return (
      'Откроется страница ЮKassa с оплатой через СБП: отсканируй QR-код приложением банка или выбери банк на телефоне.' +
      (wanted && wanted !== used ? ' Способ закреплён за заказом при первой попытке.' : '')
    );
  if (used === 'bank_card')
    return (
      'Оплата картой откроется на защищённой странице ЮKassa.' +
      (wanted && wanted !== used ? ' Способ закреплён за заказом при первой попытке.' : '')
    );
  return 'Оплата откроется на защищённой странице ЮKassa.';
}
