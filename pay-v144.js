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
