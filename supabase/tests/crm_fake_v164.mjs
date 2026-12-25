// Новый аудит, п. 540: поддельные МойСклад, amoCRM и Битрикс24 для тестов обмена. Ведут себя как настоящие в главном:
// запись создаётся ровно тогда, когда запрос дошёл; найти её можно по номеру ГИММИ; ответ можно «потерять» уже после
// создания (тайм-аут, обрыв сети, 5xx) или не принять запрос вовсе (ограничение частоты, сервис лежит).
// Используют crm_exchange_v164_test.mjs (без базы) и crm_queue_v164_test.mjs (со стендом).
const J = (body, status = 200, headers = {}) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });

// Сбой: { how, made }. how — 'timeout' | 'net' | число (код ответа) | 'limit'; made — успел ли сервис выполнить запрос.
function answer(how, sys) {
  if (how === 'timeout') { const e = new Error('The operation was aborted due to timeout'); e.name = 'TimeoutError'; throw e; }
  if (how === 'net') throw new TypeError('fetch failed');
  if (how === 'limit') {
    if (sys === 'bitrix24') return J({ error: 'QUERY_LIMIT_EXCEEDED', error_description: 'Too many requests' }, 503);
    if (sys === 'moysklad') return J({ errors: [{ code: 1049, error: 'Превышено ограничение на количество запросов' }] }, 429, { 'X-Lognex-Retry-After': '20' });
    return J({ title: 'Too Many Requests' }, 429, { 'Retry-After': '0' });
  }
  return new Response(`<html>${how}</html>`, { status: how });
}

export function fakeCrm() {
  const w = { records: [], notes: [], tasks: [], agents: [], calls: [], auth: true, revoked: new Set(), down: null, faults: { create: [], search: [], extra: [], check: [] } };
  let seq = 0;
  const denied = sys => sys === 'moysklad' ? J({ errors: [{ code: 1056, error: 'Ошибка аутентификации' }] }, 401) : sys === 'bitrix24' ? J({ error: 'INVALID_CREDENTIALS' }, 401) : J({ title: 'Unauthorized' }, 401);
  const add = (sys, type, key, body) => { const rec = { sys, type, key, id: String(++seq + 1000), body }; w.records.push(rec); return rec; };
  w.of = key => w.records.filter(r => r.key === key);
  w.count = kind => w.calls.filter(c => c.kind === kind).length;
  w.fetch = async (url, init = {}) => {
    const u = new URL(url), method = init.method || 'GET', body = init.body ? JSON.parse(init.body) : null, path = u.pathname;
    const sys = /moysklad/.test(u.hostname) ? 'moysklad' : /amocrm/.test(u.hostname) ? 'amocrm' : 'bitrix24';
    const b24 = sys === 'bitrix24' ? path.replace(/^\/rest\/\d+\/[^/]+\//, '').replace(/\.json$/, '') : '';
    let kind = 'check', run = () => J({});
    if (sys === 'moysklad') {
      if (method === 'POST' && path.endsWith('/entity/customerorder')) { kind = 'create'; run = () => { const r = add(sys, 'order', body.externalCode.replace(/^gimmi-/, ''), body); return { id: r.id, name: '0000' + r.id }; }; }
      else if (path.endsWith('/entity/customerorder')) { kind = 'search'; const code = (u.searchParams.get('filter') || '').replace(/^externalCode=gimmi-/, ''); run = () => ({ rows: w.of(code).map(r => ({ id: r.id })) }); }
      else if (path.endsWith('/entity/organization')) run = () => ({ rows: [{ meta: { href: 'https://api.moysklad.ru/api/remap/1.2/entity/organization/o1' } }] });
      else if (method === 'POST' && path.endsWith('/entity/counterparty')) { kind = 'extra'; run = () => { w.agents.push(body); return { meta: { href: 'https://api.moysklad.ru/api/remap/1.2/entity/counterparty/a' + w.agents.length } }; }; }
      else if (path.endsWith('/entity/counterparty')) run = () => ({ rows: w.agents.map((a, i) => ({ meta: { href: 'https://api.moysklad.ru/api/remap/1.2/entity/counterparty/a' + (i + 1) } })) });
    } else if (sys === 'amocrm') {
      if (method === 'POST' && path === '/api/v4/leads/complex') { kind = 'create'; run = () => { const r = add(sys, 'lead', (body[0].name.match(/№([0-9a-f]{8})/) || [])[1], body[0]); return [{ id: Number(r.id) }]; }; }
      else if (method === 'GET' && path === '/api/v4/leads') { kind = 'search'; const mark = (u.searchParams.get('query') || '').replace(/^№/, ''); run = () => { const hit = w.of(mark); return hit.length ? { _embedded: { leads: hit.map(r => ({ id: Number(r.id), name: r.body.name })) } } : null; }; }
      else if (method === 'POST' && path === '/api/v4/leads/notes') { kind = 'extra'; run = () => { w.notes.push(body[0]); return { _embedded: { notes: [{ id: w.notes.length }] } }; }; }
      else if (method === 'PATCH') { kind = 'patch'; run = () => ({ id: Number(path.split('/').pop()) }); }
      else if (path === '/api/v4/leads/pipelines') run = () => ({ _embedded: { pipelines: [{ id: 1, name: 'Воронка', is_main: true, _embedded: { statuses: [{ id: 11, name: 'Новая', type: 0, is_editable: true }] } }] } });
      else if (path === '/oauth2/access_token') { kind = 'token'; run = () => ({ access_token: 'a'.repeat(60), refresh_token: 'r'.repeat(60), expires_in: 86400 }); }
    } else {
      const m = b24.match(/^crm\.(lead|deal)\.(add|list)$/);
      if (m && m[2] === 'add') { kind = 'create'; run = () => ({ result: Number(add(sys, m[1], body.fields.ORIGIN_ID, body.fields).id) }); }
      else if (m) { kind = 'search'; run = () => ({ result: w.records.filter(r => r.sys === sys && r.type === m[1] && r.key === body.filter.ORIGIN_ID).map(r => ({ ID: r.id })) }); }
      else if (b24 === 'tasks.task.add') { kind = 'extra'; run = () => { w.tasks.push(body.fields); return { result: { task: { id: w.tasks.length } } }; }; }
      else if (b24 === 'profile') run = () => ({ result: { ID: '1' } });
    }
    w.calls.push({ sys, kind, method, path: sys === 'bitrix24' ? b24 : path });
    if (w.down) return answer(w.down, sys);                      // сервис целиком недоступен
    if ((!w.auth || w.revoked.has(sys)) && kind !== 'token') return denied(sys); // токен отозван (у всех или у одной системы)
    const fault = (w.faults[kind] || []).shift();
    if (fault && !fault.made) return answer(fault.how, sys);     // запрос не выполнен
    const out = run();
    if (fault) return answer(fault.how, sys);                    // выполнен, но ответ потерян
    return out === null ? new Response(null, { status: 204 }) : J(out);
  };
  return w;
}

export const SECRETS = {
  moysklad: { token: 'ms-' + 'x'.repeat(40) },
  amocrm: { mode: 'long_token', token: 'amo-' + 'y'.repeat(60) },
  bitrix24: { webhook: 'https://demo.bitrix24.ru/rest/1/abcdefgh12345678/' },
};
export const CONFIGS = {
  moysklad: { organization: 'https://api.moysklad.ru/api/remap/1.2/entity/organization/o1', agent: 'https://api.moysklad.ru/api/remap/1.2/entity/counterparty/a1', orders: true },
  amocrm: { subdomain: 'demo', export: true },
  bitrix24: { export: true },
};
