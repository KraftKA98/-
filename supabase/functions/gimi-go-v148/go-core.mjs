// ГИМИ v148: куда вести по ссылке из блока «Похожее в магазинах». Чистая логика, проверяется тестами.
// result — ответ базы gimi_shops_click_v148: адрес товара берётся ТОЛЬКО из фида, сайт не принимает адрес в ссылке,
// поэтому переадресацию нельзя использовать для перехода на чужие сайты. К адресу добавляется только номер перехода.
// ГИММИ 151 (CL-075): если у фида есть партнёрская программа с шаблоном ссылки — ссылка строится по шаблону
// ({url} — адрес товара, {subid} — случайный номер перехода без данных пользователя, {erid} — токен маркировки);
// subid — номер перехода из базы (по нему постбэк сети связывает покупку с переходом), раньше — номер желания.
const PARAM = /^[a-z_][a-z0-9_]{0,30}$/;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function buildPartnerLink(template, { url, subid = '', erid = '', param = 'subid' } = {}) {
  let target;
  try { target = new URL(url); } catch { return null; }
  if (target.protocol !== 'https:' && target.protocol !== 'http:') return null;
  let out;
  if (template) {
    if (!/^https:\/\//.test(template)) return null;
    out = template.replace(/\{url\}/g, encodeURIComponent(target.href)).replace(/\{subid\}/g, encodeURIComponent(subid)).replace(/\{erid\}/g, encodeURIComponent(erid));
    try { out = new URL(out); } catch { return null; }
    if (out.protocol !== 'https:') return null;
    if (!template.includes('{subid}') && subid && PARAM.test(param)) out.searchParams.set(param, subid);
  } else {
    out = target;
    if (subid && PARAM.test(param)) out.searchParams.set(param, subid);
  }
  // Маркировка: erid добавляется в ссылку, если сеть этого требует (например, реферальная программа Яндекс Маркета).
  if (erid && !(template || '').includes('{erid}')) out.searchParams.set('erid', erid);
  return out.href;
}

export function goTarget(result, wish, site) {
  if (!result || result.ok !== true || typeof result.url !== 'string') return site;
  const param = PARAM.test(result.param || '') ? result.param : 'subid';
  // Не передавать ID желания даже при устаревшем/неполном ответе БД.
  const subid = result.subid;
  if (typeof subid !== 'string' || !ID.test(subid) || subid.toLowerCase() === String(wish || '').toLowerCase()) return site;
  const erid = /^[A-Za-z0-9]{1,100}$/.test(result.erid || '') ? result.erid : '';
  return buildPartnerLink(result.template || '', { url: result.url, subid, erid, param }) || site;
}
