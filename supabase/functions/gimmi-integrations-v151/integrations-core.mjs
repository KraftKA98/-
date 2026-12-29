// ГИММИ 151 (CL-069): Edge Function gimmi-integrations-v151 — вся логика без Deno-зависимостей (index.ts только подставляет fetch,
// сервисные вызовы базы и проверку сессии). Тесты: supabase/tests/biz_v151_test.mjs (макеты API), biz_v151_browser.cjs (стенд).
//
//  POST {action:'save'|'check'|'sync'|'pipelines', provider, config?, secret?}  — из кабинета продавца (сессия пользователя)
//  POST x-gimmi-tick: <токен из базы>                                            — фоновая выгрузка очереди и импорт (диспетчер ops)
//  GET/POST ?type=catalog|sale&mode=checkauth|init|file|import|query|success     — обмен с 1С по CommerceML 2
//
// Токен сервиса принимается только здесь, сразу уходит в Vault (или pgcrypto) и обратно клиенту не возвращается — только маска.
import { ADAPTERS } from './adapters.mjs';
import { NEED_CODE, STEP_BUSY } from '../_shared/second-step.mjs';
import { createLimiter, LIMITS, mask, scrub } from './http-core.mjs';
import { reply as onec, onecCredentials, decodeXml, parseImport, parseOffers, ordersXml, FILE_LIMIT } from './onec-core.mjs';

const PROVIDERS = new Set(['moysklad', 'amocrm', 'bitrix24', 'onec']);

export function b64encode(bytes) { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); }
export function b64decode(str) { const bin = atob(str || ''); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }

export function createService(deps) {
  const now = deps.now || (() => Date.now());
  const sleep = deps.sleep || (ms => new Promise(r => setTimeout(r, ms)));
  const limiters = {};
  const http = provider => ({ fetch: deps.fetch, sleep, slot: limiters[provider] ||= createLimiter(LIMITS[provider] || LIMITS.default, { now, sleep }) });
  const svc = deps.svc, key = deps.key || '';

  async function context(integ, attempt = 1) {
    const raw = (await svc('secret_get', { id: integ.id, key }))?.secret;
    if (!raw) return null;
    let secret; try { secret = JSON.parse(raw); } catch { return null; }
    const ctx = { id: integ.id, secret, config: integ.config || {}, attempt, now, http: http(integ.provider), base: deps.bases?.[integ.provider], expiresAt: integ.token_expires_at,
      secrets: () => Object.values(ctx.secret || {}) };
    ctx.saveSecret = async (s, expires) => {
      await svc('secret_put', { id: integ.id, secret: JSON.stringify(s), key, mask: mask(s.access_token || s.token || s.webhook || '') });
      if (expires) await svc('state', { id: integ.id, token_expires_at: expires });
    };
    return ctx;
  }

  // Новый аудит, п. 540: сервис временно не отвечает (сеть, 429, 5xx) — это не ошибка подключения. Состояние не меняется,
  // выгрузка не останавливается; продавец видит «Сервис сейчас не отвечает». После удаления токена («Нужен доступ») новый
  // сохранённый токен переводит подключение в «Не проверено», чтобы осталась кнопка «Проверить».
  const away = r => !r.ok && (r.temporary ?? (r.status === 0 || r.status === 429 || r.status >= 500));
  const AWAY = 'Сервис сейчас не отвечает';

  async function check(integ, ctx, was) {
    const adapter = ADAPTERS[integ.provider];
    const r = await adapter.check(ctx).catch(e => ({ ok: false, error: e?.message || 'ошибка проверки' }));
    if (away(r)) {
      const st = await svc('state', { id: integ.id, ...(was === 'off' ? { status: 'new' } : {}), level: 'warn', log: 'Проверка не прошла: сервис сейчас не отвечает. Подключение не изменено' });
      return { ok: false, temporary: true, error: AWAY, item: st?.item };
    }
    const error = r.ok ? '' : scrub(r.error, ctx.secrets());
    const st = await svc('state', { id: integ.id, status: r.ok ? 'ok' : 'error', checked: true, error, config: r.config || {},
      level: r.ok ? 'info' : 'error', log: r.ok ? (r.message || 'Подключение проверено') : 'Проверка не прошла: ' + error });
    return { ok: !!r.ok, error, item: st?.item, pipelines: r.pipelines };
  }

  async function runImport(integ, ctx) {
    const adapter = ADAPTERS[integ.provider];
    if (!adapter.assortment) return { ok: false, error: 'Импорт для этого сервиса не нужен' };
    const { run } = await svc('stock_begin', { id: integ.id });
    let total = 0, stored = 0, pages = 0;
    try {
      for await (const batch of adapter.assortment(ctx)) {
        pages++; total += batch.length;
        for (let i = 0; i < batch.length; i += 1000) stored += (await svc('stock_upsert', { id: integ.id, run, items: batch.slice(i, i + 1000) }))?.stored || 0;
      }
      const message = `Импорт: получено позиций ${total}, сохранено ${stored}`;
      await svc('stock_finish', { id: integ.id, run, ok: true, full: true, stats: { total, stored, pages }, message });
      return { ok: true, total, stored };
    } catch (e) {
      // Сбой посреди импорта: прежние остатки не удаляются.
      const message = 'Импорт не завершён: ' + scrub(e?.message, ctx.secrets());
      await svc('stock_finish', { id: integ.id, run, ok: false, stats: { total, stored, pages }, message });
      return { ok: false, error: message };
    }
  }

  // Одна запись очереди: забрать (с блокировкой), отправить, отметить. Ошибка — повтор с экспоненциальной задержкой (в базе).
  async function exportOne(outboxId) {
    const t = await svc('outbox_take', { outbox: outboxId });
    if (!t?.ok) return { skipped: true };
    const ctx = await context(t, t.attempt);
    if (!ctx) { await svc('outbox_fail', { outbox: outboxId, retry: false, error: 'нет токена', message: 'Не отправлено: токен удалён' }); return { ok: false }; }
    const r = await ADAPTERS[t.provider].exportItem(ctx, t.payload).catch(e => ({ ok: false, retry: true, error: e?.message || 'сбой' }));
    if (r.ok) { await svc('outbox_done', { outbox: outboxId, ext_id: r.ext_id || '', message: r.skip ? 'Пропущено: не требуется для этого сервиса' : r.message }); return { ok: true }; }
    const error = scrub(r.error, ctx.secrets()), what = t.payload.kind === 'deal' ? 'Выбор покупателя' : 'Отклик';
    // Токен не принят: подключение уходит в «Ошибку», а сама запись остаётся в очереди (hold) и уйдёт после починки (п. 540).
    const stopped = /Токен не принят/.test(error);
    await svc('outbox_fail', { outbox: outboxId, retry: stopped || r.retry !== false, hold: stopped || undefined, error, retry_after_ms: r.retryAfterMs ? String(Math.round(r.retryAfterMs)) : undefined,
      message: r.lost ? `${what}: сервис не подтвердил запись (${error}). Перед повтором проверим, нет ли её уже` : `${what} не отправлен: ${error}` });
    if (stopped) await svc('state', { id: t.id, status: 'error', error, level: 'error', log: 'Сервис не принимает токен — обнови его в настройках. Отклики и сделки копятся в очереди и уйдут после починки' });
    return { ok: false, error };
  }

  async function tick({ budgetMs = 20000 } = {}) {
    const started = now(), due = await svc('due', { limit: 30 });
    let sent = 0, failed = 0, imported = 0;
    for (const id of due?.outbox || []) {
      if (now() - started > budgetMs) break;
      const r = await exportOne(id); if (r.ok) sent++; else if (!r.skipped) failed++;
    }
    for (const it of due?.imports || []) {
      if (now() - started > budgetMs) break;
      const g = await svc('get', { user: it.user, provider: it.provider });
      const ctx = g?.ok ? await context(g) : null;
      if (ctx) { const r = await runImport(g, ctx); if (r.ok) imported++; }
    }
    return { ok: true, sent, failed, imported };
  }

  // Действия продавца из кабинета.
  async function userAction(user, body) {
    const provider = String(body?.provider || '');
    if (!PROVIDERS.has(provider)) return [400, { error: 'Неизвестный сервис' }];
    const adapter = ADAPTERS[provider];
    if (body.action === 'save') {
      let v = { secret: null, config: {} };
      if (provider !== 'onec') {
        v = adapter.validate(body.secret || {}, body.config || {});
        if (v.error) return [400, { error: v.error }];
      }
      let prep;
      try { prep = await svc('prepare', { user, provider, config: { ...(body.config || {}), ...(v.config || {}) } }); }
      catch (e) { return [/недоступно/i.test(e.message) ? 403 : 400, { error: e.message }]; }
      if (provider === 'onec') return [200, { ok: true }];
      let secret = v.secret, expires = null;
      if (v.exchange) {
        const t = await adapter.token({ secret, config: prep.config, now, http: http(provider), base: deps.bases?.[provider] }, 'authorization_code');
        if (!t.ok && t.temporary) return [503, { error: 'amoCRM сейчас не отвечает. Попробуй ещё раз через минуту; если не получится — получи новый код авторизации.' }];
        if (!t.ok) {
          await svc('state', { id: prep.id, status: 'error', checked: true, error: scrub(t.error, Object.values(secret)), level: 'error', log: 'amoCRM не приняла код авторизации' });
          return [400, { error: 'amoCRM не приняла код авторизации: ' + scrub(t.error, Object.values(secret)) + '. Код действует 20 минут — получи новый.' }];
        }
        secret = t.secret; expires = t.expires_at;
      }
      try { await svc('secret_put', { id: prep.id, secret: JSON.stringify(secret), key, mask: mask(v.show) }); }
      catch (e) { return [503, { error: 'Не удалось сохранить токен: ' + e.message }]; }
      const saved = await svc('state', { id: prep.id, token_expires_at: expires || '', level: 'info', log: 'Токен сохранён на сервере' });
      const ctx = await context({ id: prep.id, provider, config: prep.config, token_expires_at: expires });
      return [200, await check({ id: prep.id, provider }, ctx, saved?.item?.status)];
    }
    const g = await svc('get', { user, provider });
    if (!g?.ok) return [404, { error: 'Сначала подключи сервис' }];
    if (!g.enabled) return [403, { error: 'Подключение этого сервиса пока недоступно' }];
    if (provider === 'onec') return [400, { error: '1С подключается сама: укажи в 1С адрес, логин и пароль обмена' }];
    const ctx = await context(g);
    if (!ctx) return [409, { error: 'Токен не сохранён — вставь его заново' }];
    if (body.action === 'check') return [200, await check(g, ctx)];
    if (body.action === 'pipelines' && provider === 'amocrm') { const p = await adapter.pipelines(ctx); return [p.ok ? 200 : 502, p.ok ? { ok: true, items: p.items } : { error: scrub(p.error, ctx.secrets()) }]; }
    if (body.action === 'sync') {
      if (provider !== 'moysklad') return [400, { error: 'Импорт есть только у МойСклад и 1С' }];
      if (g.status !== 'ok') return [409, { error: 'Сначала проверь подключение' }];
      const claim = await svc('sync_claim', { user, provider });
      if (!claim?.ok) return [429, { error: 'Синхронизация уже была недавно — повтори через 10 минут' }];
      return [200, await runImport(g, ctx)];
    }
    return [400, { error: 'Неизвестное действие' }];
  }

  // Обмен с 1С (CommerceML 2). Ответы — простым текстом, как ожидает 1С.
  async function onecExchange(request, url) {
    const type = url.searchParams.get('type'), mode = url.searchParams.get('mode'), filename = url.searchParams.get('filename') || '';
    const creds = onecCredentials(request.headers);
    if (!creds) return [401, onec.failure('Нужны логин и пароль обмена из кабинета ГИММИ'), { 'WWW-Authenticate': 'Basic realm="GIMMI 1C"' }];
    const auth = await svc('onec_auth', creds);
    if (!auth?.ok) return [401, onec.failure('Неверный логин или пароль, или обмен выключен'), { 'WWW-Authenticate': 'Basic realm="GIMMI 1C"' }];
    if (!['catalog', 'sale'].includes(type)) return [400, onec.failure('Неизвестный тип обмена')];
    if (mode === 'checkauth') return [200, onec.checkauth(auth.session || creds.session || '')];
    if (mode === 'init') return [200, onec.init()];
    const safeName = /^[A-Za-z0-9_./-]{1,120}$/.test(filename) && !filename.includes('..') ? filename : '';
    if (type === 'catalog' && mode === 'file') {
      if (!safeName) return [400, onec.failure('Недопустимое имя файла')];
      const bytes = new Uint8Array(await request.arrayBuffer());
      if (bytes.length > FILE_LIMIT + 4096) return [413, onec.failure('Кусок файла больше лимита')];
      if (!/\.xml$/i.test(safeName)) return [200, onec.success()]; // картинки товаров не храним
      try { await svc('onec_file', { id: auth.id, filename: safeName, b64: b64encode(bytes) }); } catch (e) { return [200, onec.failure(e.message)]; }
      return [200, onec.success()];
    }
    if (type === 'catalog' && mode === 'import') {
      if (!safeName) return [400, onec.failure('Недопустимое имя файла')];
      const { b64 } = await svc('onec_take', { id: auth.id, filename: safeName });
      if (!b64) return [200, onec.success()];
      if (auth.config?.import === false) { await svc('log', { id: auth.id, message: `1С прислала ${safeName}, импорт выключен в настройках` }); return [200, onec.success()]; }
      const xml = decodeXml(b64decode(b64));
      const parsed = /offers/i.test(safeName) ? parseOffers(xml) : parseImport(xml);
      const { run } = await svc('stock_begin', { id: auth.id });
      let stored = 0;
      for (let i = 0; i < parsed.items.length; i += 1000) stored += (await svc('stock_upsert', { id: auth.id, run, items: parsed.items.slice(i, i + 1000) }))?.stored || 0;
      await svc('stock_finish', { id: auth.id, run, ok: true, full: false, stats: { total: parsed.items.length, stored, file: safeName },
        message: `1С: ${/offers/i.test(safeName) ? 'цены и остатки' : 'товары'} — получено ${parsed.items.length}, сохранено ${stored}` });
      return [200, onec.success()];
    }
    if (type === 'sale' && mode === 'query') {
      if (auth.config?.orders !== true) return [200, ordersXml([]), { 'Content-Type': 'application/xml; charset=utf-8' }];
      const { orders } = await svc('onec_orders', { id: auth.id });
      return [200, ordersXml(orders || [], new Date(now())), { 'Content-Type': 'application/xml; charset=utf-8' }];
    }
    if (type === 'sale' && mode === 'success') { await svc('onec_orders_done', { id: auth.id }); return [200, onec.success()]; }
    if (type === 'sale' && mode === 'file') return [200, onec.success()]; // статусы из 1С пока не принимаем
    return [400, onec.failure('Неизвестный режим обмена')];
  }

  async function handle(request) {
    const url = new URL(request.url), origin = request.headers.get('origin') || '';
    const allowed = deps.origins; // 164.3.88 (аудит, п. 095): список адресов сайта — из ../_shared/cors.ts
    const cors = { 'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : allowed[0], 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
      'Access-Control-Allow-Methods': 'POST, GET, OPTIONS', Vary: 'Origin' };
    const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    try {
      if (url.searchParams.has('mode')) {
        const [status, text, extra = {}] = await onecExchange(request, url);
        return new Response(text, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...extra } });
      }
      if (request.method !== 'POST') return json(405, { error: 'Метод не поддерживается' });
      const tickToken = request.headers.get('x-gimmi-tick');
      if (tickToken) {
        const a = await svc('tick_auth', { token: tickToken });
        if (!a?.ok) return json(404, { ok: false });
        return json(200, await tick());
      }
      const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
      const user = token ? await deps.userFromToken(token) : null;
      if (!user?.id) return json(401, { error: 'Войди в аккаунт заново' });
      const step = await deps.secondStep(token);   // п. 858: до любых действий и запросов наружу
      if (step !== 'ok') return step === 'need' ? json(403, { error: NEED_CODE, mfa_required: true }) : json(503, { error: STEP_BUSY });
      let body; try { body = await request.json(); } catch { return json(400, { error: 'Неверный запрос' }); }
      const [status, out] = await userAction(user.id, body);
      return json(status, out);
    } catch (e) {
      console.error('gimmi-integrations-v151:', e?.message || e);
      return json(500, { error: 'Сервис интеграций временно недоступен' });
    }
  }

  return { handle, tick, exportOne, runImport, check };
}
