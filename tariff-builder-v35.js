let tariffStateV35 = null;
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
  tariffStateV35 = null;
}
async function tariffRpcV35(action, data = {}) {
  const { data: result, error } = await db.rpc('hochu_tariff_v35', { p_action: action, p_data: data });
  if (error) throw error;
  return result;
}
async function paymentCallV35(action, id = null, accept = false, method = undefined) {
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
function openBusinessPlans() {
  return openTariffBuilderV35();
}
async function openTariffBuilderV35() {
  if (!requireAuth()) return;
  const stamp = accountStampV29();
  modal({
    title: '🧩 Собрать свой тариф',
    body: '<section id="tariffPanelV35" data-workspace-private aria-busy="true">Загружаем инструменты…</section>'
  });
  const host = $('tariffPanelV35');
  try {
    const s = await tariffRpcV35('load');
    if (!accountCurrentV29(stamp) || !host.isConnected) return;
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
    host.innerHTML = `<p class="notice small">Выбери только нужные инструменты. Пока точные цены не утверждены, показываем ориентир. Сохранение и заявка не являются оплатой и не включают доступ.</p>${typeof tariffPresetsMarkupV36 === 'function' ? tariffPresetsMarkupV36(s.catalog) : ''}<form id="tariffFormV35" onsubmit="submitTariffV35(event)"><div class="tariff-options-v35">${s.catalog.map(c => `<article class="tariff-option-v35"><label class="tariff-pick-v35"><input type="checkbox" name="pick" value="${esc(c.code)}" ${tariffStateV35.items[c.code] ? 'checked' : ''} onchange="readTariffFormV35()"><span><b>${esc(c.title)}</b><small>${c.unit_minor != null && c.enabled ? money(Number(c.unit_minor) / 100) : tariffRangeV35(c.price_min, c.price_max, c.price_max == null)} / ${esc(tariffKindsV35[c.kind])}${c.code === 'ai' ? ' · лимиты согласуются отдельно' : ''}</small></span></label>${c.kind !== 'month' ? `<label class="tariff-qty-v35">Количество<input class="field" type="number" min="1" max="10000" step="1" data-qty="${esc(c.code)}" value="${Number(tariffStateV35.items[c.code] || 1)}" onchange="readTariffFormV35()"></label>` : ''}</article>`).join('')}</div><section id="tariffTotalV35" class="tariff-total-v35" aria-live="polite"></section>${growthField('Пожелания к подключению', 'note', 'textarea', 'maxlength="500"')}<p class="small muted">Месячные инструменты — на 30 дней, без автопродления. Заявки, кампании и отчёты считаются отдельно. Условия и сроки подключения согласуются до оплаты. После оплаты выбранные услуги подключит поддержка в согласованный срок.</p>${growthAlert()}<div class="tariff-controls-v35"><button class="btn ghost" type="button" onclick="saveTariffV35(this)">Сохранить набор</button><button class="btn" type="submit">Отправить на согласование</button></div><p id="tariffSavedV35" role="status" class="small muted"></p></form><button class="btn ghost block" onclick="openLegacyBusinessPlansV35()">Сравнить с Free / PRO / Business</button><h3>Мои заказы</h3>${s.orders.map(o => `<article class="card"><b>${esc(tariffStatusesV35[o.status] || o.status)}</b>${o.provider_test ? '<span class="chip">Тестовая оплата</span>' : ''}<ul class="small">${tariffLinesV35(o.snapshot)}</ul>${o.amount_minor ? `<p>${money(Number(o.amount_minor) / 100)}</p>` : ''}<button class="btn ghost block" onclick="openTariffOrderV35('${o.id}')">Открыть заказ</button></article>`).join('') || '<p class="empty">Заказов пока нет</p>'}${s.owner ? '<button class="btn ghost block" onclick="openTariffOwnerV35()">Цены и заказы · владелец</button>' : ''}`;
    host.querySelector('[name=note]').value = tariffStateV35.note;
    host.querySelector('[name=note]').addEventListener('input', () => {
      if (tariffStateV35?.stamp === stamp) tariffStateV35.note = host.querySelector('[name=note]').value;
    });
    renderTariffTotalV35();
  } catch (e) {
    if (accountCurrentV29(stamp) && host.isConnected)
      host.innerHTML = `<p role="alert">${esc(workspaceError(e))}</p><button class="btn ghost block" onclick="openTariffBuilderV35()">Повторить</button>`;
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
    host.innerHTML = `<b>Выбрано инструментов: ${q.count}</b>${typeof tariffSelectionV36 === 'function' ? tariffSelectionV36(tariffStateV35) : ''}<p>Месячная часть: ${tariffRangeV35(q.monthlyMin, q.monthlyMax, q.monthlyOpen)}</p><p>Разовые услуги: ${tariffRangeV35(q.usageMin, q.usageMax, q.usageOpen)}</p>${q.ready ? `<p><b>По утверждённым ценам: ${money(q.exact / 100)}</b></p>` : '<p class="small muted">Это ориентиры из прежнего списка. Точная сумма появится после утверждения цен и согласования заказа.</p>'}`;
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
async function openTariffOrderV35(id) {
  if (!requireAuth()) return;
  const stamp = accountStampV29();
  modal({
    title: 'Заказ инструментов',
    body: '<section id="tariffOrderV35" data-workspace-private>Загрузка…</section>'
  });
  const host = $('tariffOrderV35');
  try {
    const [s, billing] = await Promise.all([
      tariffRpcV35('get', { id }),
      paymentCallV35('status').catch(() => ({ enabled: false, message: 'Сервис оплаты пока недоступен' }))
    ]);
    if (!accountCurrentV29(stamp) || !host.isConnected) return;
    const o = s.order;
    host.innerHTML = `<h3>${esc(tariffStatusesV35[o.status] || o.status)}</h3><p class="small muted">№ ${esc(o.id)}</p>${o.provider_test ? '<p class="notice">Тестовый платёж. Реальных денег и платного доступа нет.</p>' : ''}<ul>${tariffLinesV35(o.snapshot)}</ul>${o.amount_minor ? `<p class="price">${money(Number(o.amount_minor) / 100)}</p>` : '<p>Точная сумма ещё не согласована.</p>'}${o.terms ? `<h3>Условия подключения</h3><p class="qa-text">${esc(o.terms)}</p>` : ''}${o.expires_at ? `<p class="small muted">Предложение действительно до ${esc(new Date(o.expires_at).toLocaleString('ru-RU'))}.</p>` : ''}${o.status === 'approved' || o.status === 'payment_pending' ? `<p class="small muted">Подключение выбранного набора выполняется владельцем после подтверждения оплаты. Срок и состав подключения указаны в условиях заказа.</p><label class="tariff-consent-v35"><input id="tariffConsentV35" type="checkbox"> Принимаю сумму и условия заказа (<a href="./terms.html" target="_blank" rel="noopener">Соглашение, пп. 4.4–4.5</a>)</label><p class="small muted tariff-mail-v157">Для оплаты и кассового чека адрес электронной почты аккаунта будет передан ООО НКО «ЮМани» (ЮKassa).</p>${typeof tariffMethodsV144 === 'function' ? tariffMethodsV144(billing, o) : ''}<button class="btn block" ${billing.enabled ? '' : 'disabled'} onclick="payTariffV35('${o.id}',this)">${billing.test ? 'Тестовая оплата' : 'Оплатить'}</button>${!billing.enabled ? `<p class="notice small">${esc(billing.message || 'Оплата пока не подключена')}</p>` : ''}` : ''}${o.provider_id ? `<button class="btn ghost block" onclick="checkTariffPaymentV35('${o.id}',this)">Проверить оплату</button>` : ''}${o.status === 'requested' ? `<p class="small muted">Набор отправлен на согласование. Деньги не списывались.</p><button class="btn gray block" onclick="tariffDoV35(this,'cancel',{id:'${o.id}'},()=>openTariffOrderV35('${o.id}'))">Отменить заявку</button>` : ''}${o.fulfillment_note ? `<p class="notice qa-text">${esc(o.fulfillment_note)}</p>` : ''}${o.refunded_minor ? `<p>Возвращено: ${money(Number(o.refunded_minor) / 100)}</p>` : ''}<div id="tariffPaymentLinkV35"></div><button class="btn ghost block" onclick="openTariffOrderV35('${o.id}')">Обновить заказ</button><button class="btn ghost block" onclick="openTariffBuilderV35()">К конструктору</button><button class="btn ghost block" onclick="openSupportV30()">Поддержка</button>`;
  } catch (e) {
    if (accountCurrentV29(stamp) && host.isConnected)
      host.innerHTML = `<p role="alert">${esc(workspaceError(e))}</p><button class="btn ghost block" onclick="openTariffOrderV35('${id}')">Повторить</button>`;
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
  const stamp = accountStampV29();
  return workspaceBusy(button, async () => {
    if (!$('tariffConsentV35')?.checked) throw Error('Подтверди сумму и условия заказа');
    const method = typeof tariffMethodV144 === 'function' ? tariffMethodV144() : null;
    const s = await paymentCallV35('create', id, true, method);
    if (!accountCurrentV29(stamp) || !button.isConnected) return;
    if (s.status === 'paid' || s.status === 'fulfilled') return openTariffOrderV35(id);
    if (s.confirmation_url) {
      const url = safeTariffUrlV35(s.confirmation_url);
      $('tariffPaymentLinkV35').innerHTML =
        `<p class="notice small">${typeof tariffPayNoticeV144 === 'function' ? esc(tariffPayNoticeV144(s, method)) : s.test ? 'Это тестовая оплата без реальных денег.' : 'Оплата откроется на защищённой странице ЮKassa.'}</p><a class="btn block" target="_blank" rel="noopener noreferrer" href="${esc(url)}">Перейти к оплате</a>`;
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
      `<p class="notice small">Укажи утверждённую стоимость инструментов, затем согласуй состав и условия заказа. Подключение услуг подтверждай только после фактической настройки. Ключи ЮKassa задаются в секретах сервера, а не здесь.</p><details><summary>Настроить точные цены</summary><form onsubmit="saveTariffPricesV35(event)">${s.catalog.map(c => `<label class="fieldset"><b>${esc(c.title)} · ${esc(tariffKindsV35[c.kind])}</b><input class="field" type="number" step="0.01" min="1" max="1000000000" name="price_${esc(c.code)}" ${c.unit_minor != null ? `value="${Number(c.unit_minor) / 100}"` : ''} placeholder="Точная цена, ₽"><span><input type="checkbox" name="enable_${esc(c.code)}" ${c.enabled ? 'checked' : ''}> Утвердить цену для новых заказов</span></label>`).join('')}${growthAlert()}<button class="btn block" type="submit">Сохранить цены</button></form></details>${s.orders.map(o => `<article class="card"><b>${esc(o.display_name || 'Пользователь')}</b><p>${esc(tariffStatusesV35[o.status])}${o.provider_test ? ' · ТЕСТОВЫЙ' : ''}</p><ul>${tariffLinesV35(o.snapshot)}</ul><p class="qa-text">${esc(o.note)}</p>${o.amount_minor ? `<p>${money(Number(o.amount_minor) / 100)}</p>` : ''}${o.status === 'requested' ? `<form onsubmit="tariffSubmitV35(event,'review',f=>({id:'${o.id}',approve:f.get('decision')==='approve',terms:f.get('terms')}),()=>openTariffOwnerV35(${offset}))"><select class="field" name="decision"><option value="approve">Согласовать точную сумму и условия</option><option value="reject">Отклонить</option></select>${growthField('Условия: срок подключения, длительность, лимиты и состав услуг либо причина отказа', 'terms', 'textarea', 'minlength="10" maxlength="1000" required')}${growthAlert()}<button class="btn block" type="submit">Подтвердить решение</button></form>` : ''}${o.status === 'paid' && !o.provider_test ? `<button class="btn ghost block" onclick="openTariffAccessV35('${o.id}')">Настроить пакет доступа по условиям заказа</button><form onsubmit="tariffSubmitV35(event,'fulfill',f=>({id:'${o.id}',note:f.get('note')}),()=>openTariffOwnerV35(${offset}))">${growthField('Что фактически подключено и на какой срок', 'note', 'textarea', 'minlength="10" maxlength="500" required')}${growthAlert()}<button class="btn block" type="submit">Подтвердить выполненное подключение</button></form>` : ''}<button class="btn ghost block" onclick="openTariffOrderV35('${o.id}')">История заказа</button></article>`).join('') || '<p class="empty">Заказов нет</p>'}<div class="workspace-actions">${offset ? `<button class="btn ghost" onclick="openTariffOwnerV35(${Math.max(0, offset - 30)})">Назад</button>` : ''}${s.orders.length === 30 ? `<button class="btn ghost" onclick="openTariffOwnerV35(${offset + 30})">Дальше</button>` : ''}</div><button class="btn ghost block" onclick="openPlanRequests()">Отдельные запросы доступа PRO / Business</button>`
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
  history.replaceState(null, '', url);
  modal({
    title: 'Проверка оплаты',
    body: `<p>Возврат с платёжной страницы ещё не подтверждает оплату. Войди в аккаунт и открой заказ, затем нажми «Проверить оплату».</p><button class="btn block" onclick="openTariffOrderV35('${id}')">Открыть заказ</button>`
  });
}
document.addEventListener('DOMContentLoaded', () => setTimeout(paymentReturnV35, 0));

function openTariffAccessV35(id) {
  return growthView(
    'Настройка доступа после оплаты',
    () => tariffRpcV35('get', { id }),
    s => {
      const o = s.order;
      if (o.status !== 'paid' || o.provider_test)
        return '<p class="notice">Настройка доступна после реальной подтверждённой оплаты.</p>';
      return `<p class="notice small">PRO и Business дают полный прежний пакет, а не отдельные модули. Выдавай такой пакет только если это соответствует согласованным условиям. Для услуг без пакета выполни подключение отдельно и затем подтверди результат заказа.</p><form onsubmit="socialMutate(event,'license_grant',f=>({user_id:'${o.user_id}',plan:f.get('plan'),days:Number(f.get('days')),reason:f.get('reason')}),()=>openTariffOwnerV35())"><select class="field" name="plan"><option value="pro">PRO</option><option value="business">Business</option></select>${growthField('Срок, дней', 'days', 'number', 'min="1" max="365" value="30" required')}${growthField('Основание выдачи по оплаченному заказу', 'reason', 'textarea', 'minlength="10" maxlength="500" required')}${growthAlert()}<button class="btn block" type="submit">Выдать указанный пакет на срок</button></form>`;
    }
  );
}
