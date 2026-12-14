// ГИМИ v148: куда вести по ссылке из блока «Похожее в магазинах». Чистая логика, проверяется тестами.
// result — ответ базы gimi_shops_click_v148: адрес товара берётся ТОЛЬКО из фида, сайт не принимает адрес в ссылке,
// поэтому переадресацию нельзя использовать для перехода на чужие сайты. К адресу добавляется только номер желания.
export function goTarget(result, wish, site) {
  if (!result || result.ok !== true || typeof result.url !== 'string') return site;
  let u;
  try { u = new URL(result.url); } catch { return site; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return site;
  const param = /^[a-z_][a-z0-9_]{0,30}$/.test(result.param || '') ? result.param : 'subid';
  if (/^[0-9a-f-]{36}$/i.test(wish || '')) u.searchParams.set(param, wish);
  return u.href;
}
