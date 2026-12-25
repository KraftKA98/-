// ГИММИ 151 (CL-069): адаптеры сервисов. Форматы — по официальной документации:
//  МойСклад JSON API 1.2  — https://dev.moysklad.ru/doc/api/remap/1.2/ (Bearer-токен, обязательный Accept-Encoding: gzip,
//                            /entity/assortment, /entity/organization, /entity/counterparty, /entity/customerorder)
//  amoCRM API v4          — https://www.amocrm.ru/developers/ (OAuth 2.0 / долгосрочный токен, /api/v4/account,
//                            /api/v4/leads/pipelines, /api/v4/leads/complex, /api/v4/leads/notes, /oauth2/access_token)
//  Битрикс24 REST         — https://apidocs.bitrix24.ru/ (входящий вебхук https://портал/rest/<id>/<код>/<метод>,
//                            profile, crm.lead.add, crm.lead.list, crm.deal.add, tasks.task.add; QUERY_LIMIT_EXCEEDED)
// Персональные данные покупателя: только имя в ГИММИ и ссылка на желание; телефон — если его дала база (см. payload в миграции).
// Новый аудит, п. 540: запросы, которые создают запись (заказ, сделка, лид, примечание, задача, контрагент), помечены once —
// потерянный ответ не повторяется сразу. Перед повторной попыткой из очереди запись ищется по номеру ГИММИ; если поиск не
// удался, новая запись не создаётся — задача остаётся в очереди.
import { call } from './http-core.mjs';

const money = v => Math.round(Number(v) || 0);
const rub = v => (Number(v) || 0).toLocaleString('ru-RU', { maximumFractionDigits: 2 }).split(String.fromCharCode(160)).join(' ') + ' ₽';
const short = id => String(id || '').replace(/-/g, '').slice(0, 8);
// Неудачный запрос → ответ адаптера: повторять ли позже и не потерян ли ответ на создание.
const failed = (r, more = false) => ({ ok: false, retry: more || r.status === 0 || r.status === 429 || r.status >= 500, error: r.error, retryAfterMs: r.retryAfterMs, lost: !!r.lost });
const unsure = (r, what) => ({ ...failed(r, !!r.temporary), error: `Не удалось узнать, создана ли уже ${what}: ${r.error}` });
export function leadTitle(p) { return `ГИММИ: ${String(p.title || 'Желание').slice(0, 180)} · №${short(p.ref_id)}`; }
export function leadText(p) {
  return [
    p.kind === 'deal' ? 'Покупатель выбрал ваше предложение в ГИММИ.' : 'Вы откликнулись на желание покупателя в ГИММИ.',
    `Желание: ${p.title}`, p.category ? `Категория: ${p.category}` : '', p.city ? `Город: ${p.city}` : '',
    Number(p.budget) > 0 ? `Бюджет покупателя: ${rub(p.budget)}` : '', Number(p.quantity) > 1 ? `Количество: ${p.quantity}` : '',
    `Ваша цена: ${rub(p.offer_price)}`, p.offer_text ? `Ваше предложение: ${String(p.offer_text).slice(0, 600)}` : '',
    `Покупатель: ${p.buyer_name}`, `Переписка: ${p.link}`,
  ].filter(Boolean).join('\n');
}

/* ---------------------------------- МойСклад ---------------------------------- */
export const moysklad = {
  base: 'https://api.moysklad.ru/api/remap/1.2',
  headers: token => ({ Authorization: 'Bearer ' + token, 'Accept-Encoding': 'gzip' }),
  validate(secret) {
    const token = String(secret?.token || '').trim();
    if (!/^[A-Za-z0-9._\-]{20,200}$/.test(token)) return { error: 'Вставь токен МойСклад (Настройки → Токены)' };
    return { secret: { token }, show: token };
  },
  // Проверка: токен работает, есть юрлицо. Для заказов находим (или один раз создаём) общего контрагента «Покупатель ГИММИ».
  async check(ctx) {
    const h = this.headers(ctx.secret.token), b = ctx.base || this.base;
    const org = await call({ url: `${b}/entity/organization?limit=1`, headers: h }, ctx.http);
    if (!org.ok) return { ok: false, error: org.error, status: org.status };
    const first = org.data?.rows?.[0];
    if (!first?.meta?.href) return { ok: false, error: 'В МойСклад нет ни одного юрлица — заказы создать нельзя' };
    const config = { organization: first.meta.href };
    if (ctx.config?.orders) {
      const name = 'Покупатель ГИММИ';
      const found = await call({ url: `${b}/entity/counterparty?limit=1&filter=${encodeURIComponent('name=' + name)}`, headers: h }, ctx.http);
      let agent = found.ok ? found.data?.rows?.[0]?.meta?.href : null;
      if (!agent) {
        if (!found.ok) return { ok: false, error: found.error, status: found.status }; // не знаем, есть ли контрагент, — второго не создаём
        const made = await call({ url: `${b}/entity/counterparty`, method: 'POST', once: true, headers: h, json: { name, description: 'Общий контрагент для заказов из ГИММИ (без персональных данных покупателей)' } }, ctx.http);
        if (!made.ok) return { ok: false, error: 'Не удалось создать контрагента: ' + made.error, status: made.status };
        agent = made.data?.meta?.href;
      }
      config.agent = agent || '';
    }
    return { ok: true, config, message: 'МойСклад: токен работает' };
  },
  // Ассортимент постранично (до 1000 на страницу). Цена — первая цена продажи (в копейках у МойСклад), остаток — stock.
  async *assortment(ctx, { pageSize = 1000, maxPages = 50 } = {}) {
    const h = this.headers(ctx.secret.token), b = ctx.base || this.base;
    for (let page = 0, offset = 0; page < maxPages; page++, offset += pageSize) {
      const r = await call({ url: `${b}/entity/assortment?limit=${pageSize}&offset=${offset}&filter=${encodeURIComponent('archived=false')}`, headers: h, timeoutMs: 30000 }, ctx.http);
      if (!r.ok) throw Object.assign(new Error(r.error), { status: r.status, retryAfterMs: r.retryAfterMs });
      const rows = r.data?.rows || [];
      yield rows.map(row => this.item(row)).filter(Boolean);
      if (rows.length < pageSize || offset + pageSize >= (r.data?.meta?.size ?? 0)) return;
    }
  },
  item(row) {
    if (!row?.id || !row?.name || row.archived) return null;
    if (!['product', 'variant', 'bundle', 'service'].includes(row.meta?.type || 'product')) return null;
    const price = Array.isArray(row.salePrices) && row.salePrices.length ? Number(row.salePrices[0].value) / 100 : null;
    const qty = row.meta?.type === 'service' ? null : Number.isFinite(Number(row.stock)) ? Number(row.stock) : Number.isFinite(Number(row.quantity)) ? Number(row.quantity) : null;
    return { ext_id: row.id, name: String(row.name).slice(0, 300), article: String(row.article || row.code || '').slice(0, 120), price: price > 0 ? price : null, quantity: qty };
  },
  // Выбор покупателя → заказ покупателя. externalCode защищает от дублей при повторе.
  async exportItem(ctx, p) {
    if (p.kind !== 'deal') return { ok: true, skip: true };
    const h = this.headers(ctx.secret.token), b = ctx.base || this.base, code = 'gimmi-' + p.ref_id;
    if (!ctx.config?.organization || !ctx.config?.agent) return { ok: false, retry: false, error: 'Не настроены юрлицо и контрагент — нажми «Проверить подключение»' };
    if (ctx.attempt > 1) {
      const prev = await call({ url: `${b}/entity/customerorder?limit=1&filter=${encodeURIComponent('externalCode=' + code)}`, headers: h }, ctx.http);
      if (!prev.ok) return unsure(prev, 'запись в МойСклад');
      if (prev.data?.rows?.[0]?.id) return { ok: true, ext_id: prev.data.rows[0].id, message: 'Заказ уже был создан в МойСклад' };
    }
    const meta = (href, type) => ({ meta: { href, type, mediaType: 'application/json' } });
    const r = await call({ url: `${b}/entity/customerorder`, method: 'POST', once: true, headers: h, json: {
      externalCode: code, organization: meta(ctx.config.organization, 'organization'), agent: meta(ctx.config.agent, 'counterparty'),
      description: leadText(p).slice(0, 4000),
    } }, ctx.http);
    if (!r.ok) return failed(r);
    return { ok: true, ext_id: r.data?.id || '', message: `МойСклад: создан заказ ${r.data?.name || ''}`.trim() };
  },
};

/* ----------------------------------- amoCRM ----------------------------------- */
export const amocrm = {
  base: sub => `https://${sub}.amocrm.ru`,
  validate(secret, config) {
    if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(String(config?.subdomain || ''))) return { error: 'Укажи поддомен amoCRM: из адреса «поддомен.amocrm.ru»' };
    if ((config?.auth_mode || 'long_token') === 'oauth') {
      const s = { mode: 'oauth', client_id: String(secret?.client_id || '').trim(), client_secret: String(secret?.client_secret || '').trim(), code: String(secret?.code || '').trim() };
      if (!/^[0-9a-f-]{36}$/i.test(s.client_id) || s.client_secret.length < 20 || s.code.length < 20) return { error: 'Нужны ID интеграции, секретный ключ и код авторизации из amoCRM' };
      return { secret: s, show: s.client_secret, exchange: true };
    }
    const token = String(secret?.token || '').trim();
    if (!/^[A-Za-z0-9._\-]{40,4000}$/.test(token)) return { error: 'Вставь долгосрочный токен из настроек интеграции amoCRM' };
    return { secret: { mode: 'long_token', token }, show: token };
  },
  // OAuth 2.0: обмен кода и обновление. refresh_token одноразовый — новый сохраняется сразу после обмена.
  async token(ctx, grant) {
    const s = ctx.secret, b = ctx.base || this.base(ctx.config.subdomain);
    const body = grant === 'authorization_code'
      ? { client_id: s.client_id, client_secret: s.client_secret, grant_type: 'authorization_code', code: s.code, redirect_uri: ctx.config.redirect_uri || 'https://xn--c1akap.xn--p1ai/' }
      : { client_id: s.client_id, client_secret: s.client_secret, grant_type: 'refresh_token', refresh_token: s.refresh_token, redirect_uri: ctx.config.redirect_uri || 'https://xn--c1akap.xn--p1ai/' };
    const r = await call({ url: `${b}/oauth2/access_token`, method: 'POST', json: body }, { ...ctx.http, maxAttempts: 2 });
    if (!r.ok || !r.data?.access_token || !r.data?.refresh_token) return { ok: false, error: r.error || 'amoCRM не выдала токен', temporary: !!r.temporary, status: r.status };
    const next = { mode: 'oauth', client_id: s.client_id, client_secret: s.client_secret, access_token: r.data.access_token, refresh_token: r.data.refresh_token };
    return { ok: true, secret: next, expires_at: new Date(ctx.now() + (Number(r.data.expires_in) || 86400) * 1000).toISOString() };
  },
  bearer: s => s.mode === 'oauth' ? s.access_token : s.token,
  // Запрос с автоматическим обновлением токена (OAuth) при 401 или скором истечении.
  async api(ctx, spec) {
    const b = ctx.base || this.base(ctx.config.subdomain);
    if (ctx.secret.mode === 'oauth' && (!ctx.secret.access_token || (ctx.expiresAt && Date.parse(ctx.expiresAt) - ctx.now() < 5 * 60000))) {
      const t = await this.token(ctx, 'refresh_token'); if (!t.ok) return { ok: false, status: t.temporary ? t.status : 401, error: t.error, temporary: t.temporary };
      ctx.secret = t.secret; ctx.expiresAt = t.expires_at; await ctx.saveSecret(t.secret, t.expires_at);
    }
    let r = await call({ ...spec, url: b + spec.path, headers: { Authorization: 'Bearer ' + this.bearer(ctx.secret) } }, ctx.http);
    if (r.status === 401 && ctx.secret.mode === 'oauth') {
      const t = await this.token(ctx, 'refresh_token'); if (!t.ok) return { ok: false, status: t.temporary ? t.status : 401, error: t.error, temporary: t.temporary };
      ctx.secret = t.secret; ctx.expiresAt = t.expires_at; await ctx.saveSecret(t.secret, t.expires_at);
      r = await call({ ...spec, url: b + spec.path, headers: { Authorization: 'Bearer ' + this.bearer(ctx.secret) } }, ctx.http);
    }
    return r;
  },
  async check(ctx) {
    const acc = await this.api(ctx, { path: '/api/v4/account' });
    if (!acc.ok) return { ok: false, error: acc.error, status: acc.status };
    const pipes = await this.pipelines(ctx);
    const config = {};
    if (pipes.ok && pipes.items.length && !ctx.config.pipeline_id) {
      const main = pipes.items.find(p => p.is_main) || pipes.items[0];
      config.pipeline_id = main.id; config.status_id = main.statuses.find(s => s.editable !== false && s.type !== 1)?.id || main.statuses[0]?.id || null;
    }
    return { ok: true, config, pipelines: pipes.items || [], message: 'amoCRM: подключение работает' };
  },
  async pipelines(ctx) {
    const r = await this.api(ctx, { path: '/api/v4/leads/pipelines' });
    if (!r.ok) return { ok: false, items: [], error: r.error };
    return { ok: true, items: (r.data?._embedded?.pipelines || []).map(p => ({ id: p.id, name: p.name, is_main: !!p.is_main,
      statuses: (p._embedded?.statuses || []).map(s => ({ id: s.id, name: s.name, type: s.type, editable: s.is_editable })) })) };
  },
  async exportItem(ctx, p) {
    const marker = '№' + short(p.ref_id);
    // Сделка: если по отклику уже есть лид — переводим его в выбранный этап и пишем примечание.
    if (p.kind === 'deal' && p.lead_ext_id) {
      if (ctx.config.won_status_id) {
        const up = await this.api(ctx, { path: `/api/v4/leads/${encodeURIComponent(p.lead_ext_id)}`, method: 'PATCH', json: { status_id: Number(ctx.config.won_status_id), price: money(p.offer_price) } });
        if (!up.ok) return failed(up);
      }
      await this.api(ctx, { path: '/api/v4/leads/notes', method: 'POST', once: true, json: [{ entity_id: Number(p.lead_ext_id), note_type: 'common', params: { text: leadText(p) } }] });
      return { ok: true, ext_id: String(p.lead_ext_id), message: 'amoCRM: покупатель выбрал предложение — сделка обновлена' };
    }
    if (ctx.attempt > 1) {
      const prev = await this.api(ctx, { path: `/api/v4/leads?query=${encodeURIComponent(marker)}&limit=5` });
      if (!prev.ok) return unsure(prev, 'сделка в amoCRM');
      const hit = (prev.data?._embedded?.leads || []).find(l => String(l.name || '').includes(marker));
      if (hit) return { ok: true, ext_id: String(hit.id), message: 'amoCRM: сделка уже была создана' };
    }
    const contact = { first_name: p.buyer_name };
    if (p.buyer_phone) contact.custom_fields_values = [{ field_code: 'PHONE', values: [{ value: p.buyer_phone, enum_code: 'WORK' }] }];
    const lead = { name: leadTitle(p), price: money(p.offer_price), _embedded: { tags: [{ name: 'ГИММИ' }], contacts: [contact] } };
    if (ctx.config.pipeline_id) lead.pipeline_id = Number(ctx.config.pipeline_id);
    const status = p.kind === 'deal' ? ctx.config.won_status_id || ctx.config.status_id : ctx.config.status_id;
    if (status) lead.status_id = Number(status);
    const r = await this.api(ctx, { path: '/api/v4/leads/complex', method: 'POST', once: true, json: [lead] });
    if (!r.ok) return failed(r);
    const id = Array.isArray(r.data) ? r.data[0]?.id : r.data?._embedded?.leads?.[0]?.id;
    if (!id) return { ok: false, retry: false, error: 'amoCRM не вернула номер сделки' };
    await this.api(ctx, { path: '/api/v4/leads/notes', method: 'POST', once: true, json: [{ entity_id: id, note_type: 'common', params: { text: leadText(p) } }] });
    return { ok: true, ext_id: String(id), message: `amoCRM: создана сделка №${id}` };
  },
};

/* ---------------------------------- Битрикс24 ---------------------------------- */
const BITRIX_CLOUD = /^[a-z0-9][a-z0-9-]{0,62}\.bitrix24\.(ru|by|kz|ua|com|de|eu|es|fr|it|pl|uk|in|cn|vn|id|jp|tr|site|com\.br|com\.tr)$/i;
export const bitrix24 = {
  // Входящий вебхук: https://<портал>/rest/<id пользователя>/<код>/ . Только https и доменное имя (не IP, не localhost).
  parseWebhook(raw) {
    let u; try { u = new URL(String(raw || '').trim()); } catch { return null; }
    const m = u.pathname.match(/^\/rest\/(\d{1,10})\/([A-Za-z0-9]{8,64})\/?/);
    if (u.protocol !== 'https:' || !m || u.username || u.password || u.port) return null;
    if (!/^[a-z0-9][a-z0-9.-]*\.[a-z]{2,24}$/i.test(u.hostname) || /^(localhost|.*\.local|.*\.internal)$/i.test(u.hostname)) return null;
    // ГИММИ 157 (CL2-SEC-10): только облачные порталы Битрикс24 — свой домен мог бы указывать во внутреннюю сеть.
    // Коробочный Битрикс24 на своём домене подключается после ручной проверки (через поддержку).
    if (!BITRIX_CLOUD.test(u.hostname)) return null;
    return { url: `https://${u.hostname.toLowerCase()}/rest/${m[1]}/${m[2]}/`, portal: u.hostname.toLowerCase(), user: Number(m[1]) };
  },
  validate(secret) {
    const w = this.parseWebhook(secret?.webhook);
    if (!w) return { error: 'Вставь адрес входящего вебхука вида https://портал.bitrix24.ru/rest/1/код/ (облачный Битрикс24). Коробочный портал на своём домене подключаем через поддержку.' };
    return { secret: { webhook: w.url }, show: w.url, config: { portal: w.portal } };
  },
  url(ctx, method) { return ctx.secret.webhook + method + '.json'; },
  async rest(ctx, method, params, once = false) { return call({ url: this.url(ctx, method), method: 'POST', json: params || {}, once }, ctx.http); },
  async check(ctx) {
    const r = await this.rest(ctx, 'profile');
    if (!r.ok) return { ok: false, error: r.error, status: r.status };
    return { ok: true, config: {}, message: 'Битрикс24: вебхук работает' };
  },
  async exportItem(ctx, p) {
    const fail = r => failed(r, r.data?.error === 'QUERY_LIMIT_EXCEEDED');
    const origin = { ORIGINATOR_ID: 'gimmi', ORIGIN_ID: String(p.ref_id) };
    const entity = p.kind === 'deal' ? 'deal' : 'lead';
    if (ctx.attempt > 1) {
      const prev = await this.rest(ctx, `crm.${entity}.list`, { filter: origin, select: ['ID'] });
      if (!prev.ok) return unsure(prev, 'запись в Битрикс24');
      if (prev.data?.result?.[0]?.ID) return { ok: true, ext_id: String(prev.data.result[0].ID), message: 'Битрикс24: запись уже была создана' };
    }
    const fields = { TITLE: leadTitle(p), OPPORTUNITY: Number(p.offer_price) || 0, CURRENCY_ID: 'RUB', COMMENTS: leadText(p).replace(/\n/g, '<br>'), ...origin };
    if (entity === 'lead') {
      Object.assign(fields, { NAME: p.buyer_name, SOURCE_ID: 'WEB', SOURCE_DESCRIPTION: 'ГИММИ' });
      if (p.buyer_phone) fields.PHONE = [{ VALUE: p.buyer_phone, VALUE_TYPE: 'WORK' }];
    } else if (p.lead_ext_id) fields.LEAD_ID = Number(p.lead_ext_id);
    const r = await this.rest(ctx, `crm.${entity}.add`, { fields, params: { REGISTER_SONET_EVENT: 'Y' } }, true);
    if (!r.ok) return fail(r);
    const id = r.data?.result;
    if (!id) return { ok: false, retry: false, error: 'Битрикс24 не вернул номер записи' };
    let note = entity === 'lead' ? `Битрикс24: создан лид №${id}` : `Битрикс24: создана сделка №${id}`;
    if (entity === 'deal' && ctx.config.tasks && ctx.config.responsible_id) {
      const t = await this.rest(ctx, 'tasks.task.add', { fields: { TITLE: `Связаться с покупателем ГИММИ: ${String(p.title).slice(0, 120)}`, RESPONSIBLE_ID: Number(ctx.config.responsible_id),
        DESCRIPTION: leadText(p), DEADLINE: new Date(ctx.now() + 86400000).toISOString(), UF_CRM_TASK: ['D_' + id] } }, true);
      note += t.ok ? ', задача менеджеру поставлена' : ', задачу поставить не удалось: ' + t.error;
    }
    return { ok: true, ext_id: String(id), message: note };
  },
};

export const ADAPTERS = { moysklad, amocrm, bitrix24 };
