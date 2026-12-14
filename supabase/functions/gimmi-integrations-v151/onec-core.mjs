// ГИММИ 151 (CL-069): 1С — стандартный «Обмен с сайтом» по протоколу CommerceML 2 (инициатор — 1С).
// Почему он основной: обмен есть «из коробки» в типовых конфигурациях (УТ, УНФ, Розница, КА, ERP) и настраивается
// пользователем без программиста и без публикации базы на веб-сервере. OData REST требует публикации информационной базы
// и прав администратора, HTTP-сервисы — доработки конфигурации. Поэтому товары/цены/остатки и заказы идут по CommerceML.
// Последовательность (каталог): checkauth → init → file (кусками) → import; (заказы): checkauth → init → query → success.
// Чистые функции: ответы протокола, разбор import.xml / offers.xml, сборка XML заказов. Проверяются тестами.

export const FILE_LIMIT = 4 * 1024 * 1024;

export const reply = {
  checkauth: token => `success\ngimmi1c\n${token}\n`,
  init: () => `zip=no\nfile_limit=${FILE_LIMIT}\n`,
  success: () => 'success\n',
  failure: text => `failure\n${String(text || '').replace(/\s+/g, ' ').slice(0, 200)}\n`,
  progress: text => `progress\n${String(text || '').slice(0, 200)}\n`,
};

// Вход 1С: Basic (логин/пароль из кабинета) или кука сессии, выданная на checkauth.
export function onecCredentials(headers) {
  const get = k => headers.get(k) || '';
  const cookie = /(?:^|;\s*)gimmi1c=([0-9a-f]{48})/.exec(get('cookie'));
  if (cookie) return { session: cookie[1] };
  const m = /^Basic\s+([A-Za-z0-9+/=]+)$/i.exec(get('authorization'));
  if (!m) return null;
  let raw; try { raw = typeof atob === 'function' ? new TextDecoder().decode(Uint8Array.from(atob(m[1]), c => c.charCodeAt(0))) : ''; } catch { return null; }
  const i = raw.indexOf(':');
  if (i < 1) return null;
  return { login: raw.slice(0, i).trim(), password: raw.slice(i + 1) };
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const text = s => String(s ?? '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ' '; }
  return ENT[e.toLowerCase()] ?? m;
}).replace(/\s+/g, ' ').trim();
const first = (body, tag) => { const m = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`).exec(body); return m ? m[1] : ''; };
const all = (body, tag) => [...body.matchAll(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'g'))].map(m => m[1]);
const num = v => { const n = Number(String(v || '').replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) ? n : null; };

// Кодировка XML из объявления (1С иногда выгружает в windows-1251).
export function decodeXml(bytes) {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 200));
  const enc = (/encoding\s*=\s*["']([\w-]+)["']/i.exec(head)?.[1] || 'utf-8').toLowerCase();
  try { return new TextDecoder(enc).decode(bytes); } catch { return new TextDecoder('utf-8').decode(bytes); }
}

// import.xml: <Каталог><Товары><Товар><Ид>…</Ид><Артикул>…</Артикул><Наименование>…</Наименование>…
export function parseImport(xml) {
  const catalog = first(xml, 'Каталог') || xml;
  const onlyChanges = /СодержитТолькоИзменения\s*=\s*"true"|<СодержитТолькоИзменения>\s*true/i.test(xml);
  const items = [];
  for (const body of all(first(catalog, 'Товары') || '', 'Товар')) {
    if (/<ПометкаУдаления>\s*true/i.test(body) || /Статус="Удален"/.test(body)) continue;
    const id = text(first(body, 'Ид')), name = text(first(body, 'Наименование'));
    if (!id || !name) continue;
    items.push({ ext_id: id.slice(0, 120), name: name.slice(0, 300), article: text(first(body, 'Артикул')).slice(0, 120) });
  }
  return { items, onlyChanges };
}

// offers.xml: <ПакетПредложений><Предложения><Предложение><Ид/><Наименование/><Цены><Цена><ЦенаЗаЕдиницу/>…<Количество/>
// Остаток — <Количество> или сумма <Склад КоличествоНаСкладе="…"/>; цена — первая (тип цены выбирается в 1С при настройке обмена).
export function parseOffers(xml) {
  const items = [];
  for (const body of all(first(xml, 'Предложения') || '', 'Предложение')) {
    const id = text(first(body, 'Ид'));
    if (!id) continue;
    const prices = all(first(body, 'Цены'), 'Цена').map(p => ({ value: num(text(first(p, 'ЦенаЗаЕдиницу'))), currency: text(first(p, 'Валюта')) || 'руб' }));
    const rubPrice = prices.find(p => p.value > 0 && /^(руб|rub|643)$/i.test(p.currency)) || null;
    let qty = num(text(first(body.replace(/<Цены>[\s\S]*?<\/Цены>/, ''), 'Количество')));
    const stores = [...body.matchAll(/<Склад\s[^>]*КоличествоНаСкладе="([^"]*)"/g)].map(m => num(m[1])).filter(v => v !== null);
    if (stores.length) qty = stores.reduce((a, b) => a + b, 0);
    items.push({ ext_id: id.slice(0, 120), name: text(first(body, 'Наименование')).slice(0, 300) || id.slice(0, 120), article: text(first(body, 'Артикул')).slice(0, 120),
      price: rubPrice ? rubPrice.value : null, quantity: qty });
  }
  return { items };
}

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// Заказы для 1С (type=sale&mode=query). Покупатель — общий контрагент «Покупатель ГИММИ» с именем в ГИММИ; телефон — только
// если он есть в данных выгрузки (покупатель открыл номер и продавец включил передачу).
export function ordersXml(orders, now = new Date()) {
  const date = d => new Date(d || now).toISOString().slice(0, 10), time = d => new Date(d || now).toISOString().slice(11, 19);
  const docs = orders.filter(Boolean).map(o => {
    const sum = (Number(o.offer_price) || 0).toFixed(2);
    return `  <Документ>
    <Ид>gimmi-${esc(o.ref_id)}</Ид>
    <Номер>G-${esc(String(o.ref_id).replace(/-/g, '').slice(0, 8))}</Номер>
    <Дата>${date(o.created_at)}</Дата>
    <Время>${time(o.created_at)}</Время>
    <ХозОперация>Заказ товара</ХозОперация>
    <Роль>Продавец</Роль>
    <Валюта>руб</Валюта>
    <Курс>1</Курс>
    <Сумма>${sum}</Сумма>
    <Контрагенты>
      <Контрагент>
        <Ид>gimmi-buyer</Ид>
        <Наименование>Покупатель ГИММИ</Наименование>
        <Роль>Покупатель</Роль>
        <ПолноеНаименование>${esc(o.buyer_name)}</ПолноеНаименование>${o.buyer_phone ? `
        <Контакты><Контакт><Тип>Телефон рабочий</Тип><Значение>${esc(o.buyer_phone)}</Значение></Контакт></Контакты>` : ''}
      </Контрагент>
    </Контрагенты>
    <Комментарий>${esc(`${o.title}. Город: ${o.city || '—'}. Переписка: ${o.link}`)}</Комментарий>
    <Товары>
      <Товар>
        <Ид>gimmi-${esc(o.ref_id)}-1</Ид>
        <Наименование>${esc(String(o.title || 'Товар').slice(0, 250))}</Наименование>
        <БазоваяЕдиница Код="796" НаименованиеПолное="Штука" МеждународноеСокращение="PCE">шт</БазоваяЕдиница>
        <ЦенаЗаЕдиницу>${((Number(o.offer_price) || 0) / Math.max(Number(o.quantity) || 1, 1)).toFixed(2)}</ЦенаЗаЕдиницу>
        <Количество>${Math.max(Number(o.quantity) || 1, 1)}</Количество>
        <Сумма>${sum}</Сумма>
      </Товар>
    </Товары>
  </Документ>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<КоммерческаяИнформация ВерсияСхемы="2.08" ДатаФормирования="${now.toISOString().slice(0, 19)}">
${docs.join('\n')}
</КоммерческаяИнформация>
`;
}
