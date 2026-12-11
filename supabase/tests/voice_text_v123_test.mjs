// Серверные проверки v123 («Показать текст» голосового сообщения) на закрытом стенде: копия структуры рабочей базы
// без данных пользователей. Сервис распознавания не подключён: вместо него — подставной переходник, который
// никуда не обращается. Настоящее аудио и настоящий сервис здесь не проверяются.
// Запуск из рабочей копии: STAND_DB=gimi_v123 node supabase/tests/voice_text_v123_test.mjs
// Роли: гость, участники переписки (покупатель, продавец), посторонний, сотрудник магазина (v120, с задачей «переписка»),
// администратор-не-участник, ограниченный аккаунт; прямые вызовы функций и таблиц.
import { execFile, execFileSync } from 'node:child_process';
import { ADAPTERS, MIMES, cleanText, configuration, handle, sniff, validAdapter } from '../functions/gimi-voice-text-v123/voice-text-core.mjs';
const env = { ...process.env, PGHOST: '127.0.0.1', PGPORT: '54329', PGUSER: 'postgres', PGDATABASE: process.env.STAND_DB || 'gimi_v123' };
const q = text => "'" + String(text).replace(/'/g, "''") + "'";
const args = sql => ['-X', '-At', '-q', '-v', 'ON_ERROR_STOP=1', '-c', sql];
const admin = sql => execFileSync('psql', args(sql), { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const as = uid => uid ? `set role authenticated; select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: uid, role: 'authenticated' }))}, false);` : `set role anon; select set_config('request.jwt.claims', '{"role":"anon"}', false);`;
const SERVICE = `set role service_role; select set_config('request.jwt.claims', '{"role":"service_role"}', false);`;
const fail = e => ({ error: String(e.stderr || e).replace(/^.*?ERROR:\s*/s, '').split('\n')[0] });
const parse = out => { const last = out.split('\n').filter(Boolean).pop(); try { return JSON.parse(last); } catch { return last; } };
const run = (uid, sql) => { try { return parse(admin(`${as(uid)} ${sql};`)); } catch (e) { return fail(e); } };
const J = value => q(JSON.stringify(value)) + '::jsonb';
const workerSql = (action, data = {}) => `select public.gimi_voice_text_worker_v123(${q(action)}, ${J(data)})`;
const worker = (action, data = {}) => { try { return parse(admin(`${SERVICE} ${workerSql(action, data)};`)); } catch (e) { return fail(e); } };
const together = calls => Promise.all(calls.map(([prefix, sql]) => new Promise(resolve => execFile('psql', args(`${prefix} select pg_sleep(0.15); ${sql};`), { env, encoding: 'utf8' }, (error, stdout, stderr) => resolve(error ? fail({ stderr }) : parse(stdout.trim()))))));
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { if (ok) { passed += 1; console.log('  ok  ' + name); } else { failed += 1; console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 700)); } };
const section = name => console.log('\n— ' + name);
const calm = () => admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15'); /* только стенд: посев не должен упираться в ограничение частоты */
const count = (table, where = 'true') => Number(admin(`select count(*) from ${table} where ${where}`));
const uuid = () => crypto.randomUUID();

const stamp = Date.now() + '-' + Math.random().toString(36).slice(2, 7);
const user = name => { const id = admin(`insert into auth.users (email) values (${q('v123v-' + name + '-' + stamp + '@test.local')}) returning id`); admin(`insert into public.profiles (id, display_name, city) values (${q(id)}, ${q('Тест ' + name)}, 'Екатеринбург') on conflict (id) do update set display_name = excluded.display_name`); return id; };
const get = (uid, kind, id) => run(uid, `select public.gimi_voice_text_v123('get', ${J({ kind, message_id: id })})`);
const team = (uid, action, data = {}) => run(uid, `select public.gimi_deal_team_v120(${q(action)}, ${J(data)})`);
const social = (uid, action, data = {}) => run(uid, `select public.hochu_social_v27(${q(action)}, ${J(data)})`);
const TERMS = 'Новый, гарантия год, самовывоз из магазина';
const settings = patch => admin(`update gimi_v123_voice_private.settings set ${Object.entries(patch).map(([k, v]) => `${k} = ${v === null ? 'null' : typeof v === 'number' || typeof v === 'boolean' ? v : q(v)}`).join(', ')}`);
const DEFAULTS = { enabled: false, max_duration_ms: 180000, max_bytes: 10485760, user_hour_limit: 10, user_day_limit: 30, daily_seconds_cap: 3600, max_attempts: 2, lease_seconds: 240, retention_days: null };
const textRow = id => { const row = admin(`select coalesce((select jsonb_build_object('status', status, 'body', body, 'attempts', attempts, 'provider', provider, 'error', error_code, 'by', requested_by)::text from gimi_v123_voice_private.texts where message_id = ${q(id)}), 'null')`); return JSON.parse(row); };
const usage = () => JSON.parse(admin(`select coalesce((select jsonb_build_object('seconds', seconds, 'requests', requests)::text from gimi_v123_voice_private.usage where day = (now() at time zone 'utc')::date), '{"seconds":0,"requests":0}')`));
const used = (uid, kind) => Number(admin(`select coalesce(sum(used), 0) from gimi_launch_private.rate_windows where actor = ${q(uid)} and kind = ${q(kind)}`));

/* Голосовое сообщение на стенде: обычное сообщение переписки + запись о файле. Самого файла нет — его «скачивает» подставная функция. */
const voiceIn = (kind, context, sender, { mime = 'audio/webm', size = 48000, duration = 12000 } = {}) => {
  calm();
  const id = kind === 'offer'
    ? run(sender, `insert into public.messages (offer_id, sender_id, body) values (${q(context)}, ${q(sender)}, '🎤 Голосовое сообщение') returning to_jsonb(id)`)
    : admin(`insert into public.hochu_direct_messages_v237 (chat_id, sender_id, body) values (${q(context)}, ${q(sender)}, '🎤 Голосовое сообщение') returning id`);   /* личные сообщения пользователи пишут только через серверную функцию; для посева — напрямую */
  if (typeof id !== 'string' || id.length !== 36) throw Error('сообщение не создано: ' + JSON.stringify(id));
  const path = `${sender}/${kind}/${context}/${uuid()}.${mime === 'audio/mp4' ? 'm4a' : mime === 'audio/ogg' ? 'ogg' : 'webm'}`;
  admin(`insert into hochu_trade_private.voices (kind, context_id, message_id, owner_id, path, mime, size, duration_ms, fingerprint) values (${q(kind)}, ${q(context)}, ${q(id)}, ${q(sender)}, ${q(path)}, ${q(mime)}, ${size}, ${duration}, md5(${q(id)}))`);
  return { id, kind, path, mime, size, duration };
};

/* Подставной сервис: никуда не обращается, отдаёт заранее заданный ответ. */
const WEBM = n => { const b = new Uint8Array(n); b.set([0x1a, 0x45, 0xdf, 0xa3]); return b; };
const SECRET = 'stand-key-' + stamp, RAW = '  Привет!\u0001 Это  проверка \n\n\n\n расшифровки.  ', CLEAN = 'Привет! Это проверка\n\nрасшифровки.';
const fake = { calls: [], downloads: [], logs: [], rpcs: [], gate: null, answer: () => ({ text: RAW, language: 'ru' }), bytes: v => WEBM(v?.size || 2048) };
const adapter = { title: 'Подставной распознаватель', external: true, where: 'проверочный стенд, запись никуда не уходит', formats: ['audio/webm', 'audio/ogg'], maxBytes: 5000000, maxDurationMs: 120000,
  transcribe: async job => { fake.calls.push({ mime: job.mime, bytes: job.bytes.length, key: job.apiKey, language: job.language, hasSignal: !!job.signal }); if (fake.gate) await fake.gate; return fake.answer(job); } };
const voices = new Map();   // путь → запись, для подставного «скачивания»
const deps = (envVars, adapters) => ({ env: envVars, adapters,
  rpc: async (action, data) => { fake.rpcs.push(action); const r = worker(action, data); if (r && r.error) throw new Error('rpc'); return r; },
  download: async (bucket, path) => { fake.downloads.push(bucket); const b = fake.bytes(voices.get(path)); if (b instanceof Error) throw b; return b; },
  fetcher: () => { throw new Error('проверка не должна обращаться в сеть'); }, log: entry => fake.logs.push(entry) });
const ON = { GIMI_STT_PROVIDER: 'fake', GIMI_STT_API_KEY: SECRET };
const start = (uid, v, envVars = ON, adapters = { fake: adapter }) => handle({ action: 'start', kind: v.kind, messageId: v.id, userId: uid }, deps(envVars, adapters));
const infoOf = (uid, envVars = ON, adapters = { fake: adapter }) => handle({ action: 'info', userId: uid }, deps(envVars, adapters));
const reset = () => { fake.calls.length = 0; fake.downloads.length = 0; fake.logs.length = 0; fake.rpcs.length = 0; fake.gate = null; fake.answer = () => ({ text: RAW, language: 'ru' }); fake.bytes = v => WEBM(v?.size || 2048); };
const voice = (...a) => { const v = voiceIn(...a); voices.set(v.path, v); return v; };

try {
  section('0. Посев');
  const [a, b, c, emp, op, shy] = ['buyer', 'seller', 'stranger', 'employee', 'operator', 'limited'].map(user);
  admin(`insert into public.hochu_admins (user_id) values (${q(op)}) on conflict do nothing`);
  calm();
  const wish = run(a, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(a)}, 'Ноутбук для голосовых', 'Нужен новый', ${q('Техника v123v ' + stamp)}, 'Екатеринбург', 70000) returning to_jsonb(id)`);
  const offer = run(b, `insert into public.offers (request_id, seller_id, price, description) values (${q(wish)}, ${q(b)}, 65000, ${q(TERMS)}) returning to_jsonb(id)`);
  const [low, high] = [a, b].sort();
  const chat = admin(`insert into public.hochu_direct_chats_v237 (user_low, user_high) values (${q(low)}, ${q(high)}) returning id`);
  const v1 = voice('offer', offer, a), d1 = voice('direct', chat, b);
  check('посев: голосовые в переписке по предложению и в личном чате', v1.id.length === 36 && d1.id.length === 36 && count('hochu_trade_private.voices', `message_id in (${q(v1.id)}, ${q(d1.id)})`) === 2);
  /* Сотрудник магазина продавца, назначенный на сделку с задачей «переписка». */
  admin(`insert into hochu_social_private.licenses (user_id, plan, valid_until, reason) values (${q(b)}, 'business', now() + interval '30 days', 'Проверка командных функций на стенде') on conflict (user_id) do update set plan = 'business', valid_until = excluded.valid_until`);
  const shop = admin(`insert into hochu_growth_private.shops (owner_id, name, url, city) values (${q(b)}, 'Магазин голосовых', ${q('https://example.test/v' + stamp)}, 'Екатеринбург') returning id`);
  social(b, 'team_invite', { shop_id: shop, user_id: emp, role: 'manager' }); social(emp, 'team_accept', { shop_id: shop, accept: true });
  run(a, `select to_jsonb(public.gimi_select_offer_v58(${q(offer)}::uuid, 65000, ${q(TERMS)})::text)`);
  const deal = admin(`select id from public.deals where request_id = ${q(wish)}`);
  const assigned = team(b, 'assign', { deal_id: deal, employee_id: emp, tasks: ['chat'], expected: 0 });
  check('посев: сотрудник назначен на сделку с задачей «переписка»', !!deal && !assigned.error && !team(emp, 'chat_list', { deal_id: deal }).error, assigned);
  settings(DEFAULTS); admin('delete from gimi_v123_voice_private.usage'); calm();

  section('1. Сервис не подключён: честное «недоступно»');
  check('в коде функции нет ни одного переходника к сервису распознавания', Object.keys(ADAPTERS).length === 0 && Object.isFrozen(ADAPTERS));
  check('без секретов — «не настроено»; с секретами, но без согласованного переходника — «неизвестный сервис»', configuration({}).reason === 'not_configured' && configuration({ GIMI_STT_PROVIDER: 'fake' }, { fake: adapter }).reason === 'not_configured' && configuration({ GIMI_STT_API_KEY: 'x' }, { fake: adapter }).reason === 'not_configured' && configuration({ GIMI_STT_PROVIDER: 'whatever', GIMI_STT_API_KEY: 'x' }).reason === 'unknown_provider' && configuration({ GIMI_STT_PROVIDER: '__proto__', GIMI_STT_API_KEY: 'x' }).reason === 'unknown_provider' && configuration(ON, { fake: { ...adapter, transcribe: null } }).reason === 'unknown_provider');
  check('переходник, требующий дополнительный секрет, без него не считается настроенным', configuration(ON, { fake: { ...adapter, requiredEnv: ['GIMI_STT_FOLDER'] } }).reason === 'not_configured' && configuration({ ...ON, GIMI_STT_FOLDER: 'x' }, { fake: { ...adapter, requiredEnv: ['GIMI_STT_FOLDER'] } }).ok === true && !validAdapter({ ...adapter, requiredEnv: ['SUPABASE_SERVICE_ROLE_KEY'] }) && !validAdapter({ ...adapter, formats: ['audio/wav'] }));
  reset();
  let r = await start(a, v1, {}, ADAPTERS), i = await infoOf(a, {}, ADAPTERS);
  check('функция без секретов: «недоступно — не настроено», базу и файл не трогает', r.status === 200 && r.body.status === 'unavailable' && r.body.reason === 'not_configured' && r.work === null && i.body.status === 'unavailable' && i.body.reason === 'not_configured' && fake.rpcs.length === 0 && fake.downloads.length === 0 && fake.calls.length === 0, [r.body, i.body, fake.rpcs]);
  r = await start(a, v1, { GIMI_STT_PROVIDER: 'someprovider', GIMI_STT_API_KEY: 'x' }, ADAPTERS);
  check('секреты заданы, но такого сервиса в коде нет: «недоступно», ничего не скачано и не отправлено', r.body.status === 'unavailable' && r.body.reason === 'unknown_provider' && fake.rpcs.length === 0 && fake.downloads.length === 0);
  r = await start(a, v1); i = await infoOf(a);
  check('переходник есть, но обработка не включена владельцем: «недоступно — выключено», запись не создана', r.body.status === 'unavailable' && r.body.reason === 'disabled' && i.body.status === 'unavailable' && i.body.reason === 'disabled' && textRow(v1.id) === null && fake.downloads.length === 0 && fake.calls.length === 0 && usage().requests === 0, [r.body, i.body]);
  check('участник переписки по готовности текста получает «текста нет»', get(a, 'offer', v1.id).status === 'none' && get(b, 'offer', v1.id).status === 'none' && get(a, 'direct', d1.id).status === 'none');
  check('ответ функции без входа — «нужен вход»', (await handle({ action: 'start', kind: 'offer', messageId: v1.id, userId: '' }, deps(ON, { fake: adapter }))).status === 401);
  check('некорректный запрос (вид переписки, идентификатор, действие) отклоняется до обращения к базе', (await start(a, { kind: 'group', id: v1.id })).status === 400 && (await start(a, { kind: 'offer', id: 'https://example.test/audio.webm' })).status === 400 && (await handle({ action: 'drop', userId: a }, deps(ON, { fake: adapter }))).status === 400);

  section('2. Права: до обработки и до выдачи');
  const deniedGet = x => /Запись недоступна/.test(x?.error || '');
  check('посторонний, администратор-не-участник и сотрудник магазина текст не получают', [c, op, emp].every(u => deniedGet(get(u, 'offer', v1.id)) && deniedGet(get(u, 'direct', d1.id))), [get(c, 'offer', v1.id), get(emp, 'offer', v1.id)]);
  check('несуществующее сообщение, чужой вид переписки и мусор вместо идентификатора — тот же отказ', deniedGet(get(a, 'offer', uuid())) && deniedGet(get(a, 'direct', v1.id)) && deniedGet(get(a, 'offer', 'мусор')) && deniedGet(get(a, 'group', v1.id)) && deniedGet(run(a, `select public.gimi_voice_text_v123('get', '{}'::jsonb)`)));
  check('гость не может вызвать функцию', /permission denied/.test(get(null, 'offer', v1.id).error || ''));
  check('неизвестное действие отклоняется', /Неизвестное действие/.test(run(a, `select public.gimi_voice_text_v123('claim', ${J({ kind: 'offer', message_id: v1.id })})`).error || ''));
  check('служебная функция обработки недоступна пользователю и гостю', /permission denied/.test(run(a, workerSql('claim', { user_id: a, kind: 'offer', message_id: v1.id })).error || '') && /permission denied/.test(run(null, workerSql('settings')).error || '') && /permission denied/.test(run(a, workerSql('finish', { kind: 'offer', message_id: v1.id, token: uuid(), ok: true, text: 'подлог' })).error || ''));
  check('и при ошибочной выдаче прав вход пользователя не подойдёт (вторая проверка внутри функции)', /Недоступно/.test((() => { try { return parse(admin(`select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: a, role: 'authenticated' }))}, false); ${workerSql('settings')};`)); } catch (e) { return fail(e); } })().error || ''));
  check('закрытые таблицы и функции недоступны напрямую', ['settings', 'texts', 'usage'].every(t => /permission denied/.test(run(a, `select count(*) from gimi_v123_voice_private.${t}`).error || '')) && /permission denied/.test(run(a, `select gimi_v123_voice_private.readable_as(${q(b)}, 'offer', ${q(offer)})`).error || '') && /permission denied/.test(run(a, `select gimi_v123_voice_private.expire()`).error || ''));
  settings({ enabled: true }); reset();
  const refused = [];
  for (const u of [c, op, emp, uuid()]) refused.push((await start(u, v1)).status, (await start(u, d1)).status);
  check('обработку не могут запустить посторонний, администратор-не-участник, сотрудник магазина и несуществующий пользователь', refused.every(s => s === 403) && textRow(v1.id) === null && textRow(d1.id) === null && fake.downloads.length === 0 && fake.calls.length === 0 && usage().requests === 0, refused);
  admin(`insert into public.hochu_suspensions (user_id, reason) values (${q(a)}, 'Проверка ограниченного аккаунта')`);
  check('ограниченный аккаунт: текст не выдаётся и обработка не запускается', /Аккаунт ограничен/.test(get(a, 'offer', v1.id).error || '') && (await start(a, v1)).status === 403 && fake.calls.length === 0);
  check('пока одна из сторон ограничена, вторая тоже не получает доступ — как и к самой записи', deniedGet(get(b, 'offer', v1.id)) && (await start(b, d1)).status === 403);
  admin(`delete from public.hochu_suspensions where user_id = ${q(a)}`);
  check('подстановка пользователя при проверке не «протекает» за пределы проверки', admin(`${SERVICE} select public.gimi_voice_text_worker_v123('claim', ${J({ user_id: c, kind: 'offer', message_id: v1.id, provider: 'fake', provider_title: 'Подставной', formats: ['audio/webm'] })}) ->> 'result'; select coalesce(auth.uid()::text, 'нет') || '|' || (current_setting('request.jwt.claims', true)::jsonb ->> 'role')`).split('\n').slice(-2).join('/') === 'forbidden/нет|service_role');

  section('3. Обработка подставным сервисом: одна запись на сообщение');
  reset(); calm();
  let release; fake.gate = new Promise(resolve => { release = resolve; });
  const first = await start(a, v1);
  check('первый запрос участника: «готовится», запись занята под обработку', first.status === 202 && first.body.status === 'pending' && first.body.provider.title === 'Подставной распознаватель' && first.body.provider.external === true && !!first.work && textRow(v1.id)?.status === 'pending' && textRow(v1.id).by === a, [first.body, textRow(v1.id)]);
  await new Promise(resolve => setTimeout(resolve, 150));
  const second = await start(b, v1), third = await start(a, v1);
  check('второй и третий запросы во время обработки: «готовится» без второго обращения к сервису и без второй оплаты', second.body.status === 'pending' && second.work === null && third.body.status === 'pending' && third.work === null && fake.calls.length === 1 && fake.downloads.length === 1 && usage().requests === 1 && usage().seconds === 12, [second.body, fake.calls.length, usage()]);
  check('пока текст готовится, участникам отдаётся «готовится», постороннему — отказ', get(a, 'offer', v1.id).status === 'pending' && get(b, 'offer', v1.id).status === 'pending' && deniedGet(get(c, 'offer', v1.id)));
  release(); const outcome = await first.work;
  const ready = get(b, 'offer', v1.id);
  check('после ответа сервиса текст сохранён и виден обоим участникам с пометкой об автоматическом распознавании', outcome === 'ready' && ready.status === 'ready' && ready.text === CLEAN && ready.auto === true && ready.provider_title === 'Подставной распознаватель' && ready.language === 'ru' && get(a, 'offer', v1.id).text === CLEAN, [outcome, ready]);
  check('текст очищен от управляющих символов и лишних пробелов', cleanText(RAW) === CLEAN && !/[\u0000-\u0008]/.test(ready.text) && cleanText('а'.repeat(9000)).length === 8000);
  check('посторонний, сотрудник магазина и администратор готовый текст не получают', [c, emp, op].every(u => deniedGet(get(u, 'offer', v1.id))));
  check('сервис получил ключ из секрета, язык и запись; страница ключ и пути не получает', fake.calls[0].key === SECRET && fake.calls[0].language === 'ru' && fake.calls[0].bytes === 48000 && fake.calls[0].hasSignal && !JSON.stringify([first.body, ready]).includes(SECRET) && !JSON.stringify([first.body, second.body, ready]).includes(v1.path) && !/token|path|bucket/.test(JSON.stringify([first.body, second.body, ready])));
  check('в журнале — только код исхода: без текста, путей, идентификаторов и ключа', fake.logs.length === 1 && JSON.stringify(fake.logs) === '[{"fn":"gimi-voice-text-v123","event":"finish","outcome":"ready"}]');
  reset();
  const again = await start(a, v1), againB = await start(b, v1);
  check('повторный показ готового текста не распознаёт и не оплачивает заново', again.body.status === 'ready' && againB.body.status === 'ready' && again.work === null && fake.calls.length === 0 && fake.downloads.length === 0 && usage().requests === 1 && used(a, 'voice_text_hour') === 1 && used(b, 'voice_text_hour') === 0, [again.body, usage()]);
  const info = await infoOf(a);
  check('сведения для страницы: сервис назван, указано место обработки и предел длительности', info.body.status === 'available' && info.body.provider.title === 'Подставной распознаватель' && /стенд/.test(info.body.provider.where) && info.body.limit_seconds === 120 && !JSON.stringify(info.body).includes(SECRET), info.body);
  const v2 = voice('offer', offer, b);
  const claimData = uid => ({ user_id: uid, kind: 'offer', message_id: v2.id, provider: 'fake', provider_title: 'Подставной распознаватель', formats: ['audio/webm'], max_bytes: 5000000, max_duration_ms: 120000 });
  const race = await together([a, b, a, b, a].map(u => [SERVICE, workerSql('claim', claimData(u))]));
  const winners = race.filter(x => x.result === 'process');
  check('пять одновременных запросов по одному сообщению: обработку получает один, остальные — «готовится»', winners.length === 1 && race.filter(x => x.result === 'pending').length === 4 && count('gimi_v123_voice_private.texts', `message_id = ${q(v2.id)}`) === 1 && usage().requests === 2, race.map(x => x.result || x.error));
  check('чужая или пустая метка результат не записывает', worker('finish', { kind: 'offer', message_id: v2.id, token: uuid(), ok: true, text: 'подлог' }).result === 'stale' && worker('finish', { kind: 'offer', message_id: v2.id, ok: true, text: 'подлог' }).result === 'stale' && textRow(v2.id).status === 'pending');
  const saved = worker('finish', { kind: 'offer', message_id: v2.id, token: winners[0]?.token, ok: true, text: 'Первый результат' }), dup = worker('finish', { kind: 'offer', message_id: v2.id, token: winners[0]?.token, ok: true, text: 'Второй результат' });
  check('результат принимается один раз: повторная запись с той же меткой отклонена', saved.result === 'saved' && dup.result === 'stale' && textRow(v2.id).body === 'Первый результат', [saved, dup]);

  section('4. Неудачи и повторы');
  reset(); calm();
  const v3 = voice('offer', offer, a);
  fake.answer = () => { throw Object.assign(new Error('секретный ответ сервиса с текстом'), { code: 'provider_down' }); };
  let w = await start(a, v3), o = await w.work;
  let g = get(a, 'offer', v3.id);
  check('ошибка сервиса: «не удалось», можно повторить; сообщение об ошибке сервиса в журнал не попало', o === 'failed_provider_down' && g.status === 'failed' && g.can_retry === true && textRow(v3.id).error === 'provider_down' && !JSON.stringify(fake.logs).includes('секретный'), [o, g, fake.logs]);
  w = await start(a, v3); o = await w.work; g = get(a, 'offer', v3.id);
  check('вторая попытка тоже неудачна: попытки исчерпаны, повтор не предлагается', w.status === 202 && o === 'failed_provider_down' && g.status === 'failed' && g.can_retry === false && textRow(v3.id).attempts === 2, [o, g, textRow(v3.id)]);
  const callsBefore = fake.calls.length; w = await start(a, v3);
  check('третий запрос в те же сутки к сервису не идёт', w.body.status === 'failed' && w.body.can_retry === false && w.work === null && fake.calls.length === callsBefore);
  admin(`update gimi_v123_voice_private.texts set finished_at = now() - interval '2 days' where message_id = ${q(v3.id)}`);
  fake.answer = () => ({ text: 'Получилось со следующего дня' });
  g = get(a, 'offer', v3.id); w = await start(a, v3); o = await w.work;
  check('через сутки попытка снова доступна и завершается успехом', g.can_retry === true && o === 'ready' && get(a, 'offer', v3.id).text === 'Получилось со следующего дня' && textRow(v3.id).attempts === 1, [g, o]);
  const v4 = voice('offer', offer, a); reset();
  let hang; fake.gate = new Promise(resolve => { hang = resolve; });
  const stuck = await start(a, v4);
  admin(`update gimi_v123_voice_private.texts set lease_until = now() - interval '1 second' where message_id = ${q(v4.id)}`);
  g = get(a, 'offer', v4.id);
  const retry = worker('claim', { ...claimData(a), message_id: v4.id });
  check('сервис не ответил вовремя: «не удалось» с повтором; повтор получает новую метку', g.status === 'failed' && g.can_retry === true && retry.result === 'process' && textRow(v4.id).attempts === 2, [g, retry.result]);
  hang(); o = await stuck.work;
  check('запоздавший ответ первой попытки не записывается поверх второй', o === 'stale' && textRow(v4.id).status === 'pending' && textRow(v4.id).body === null, o);
  worker('finish', { kind: 'offer', message_id: v4.id, token: retry.token, ok: true, text: 'Ответ второй попытки' });
  const cases = [];
  for (const [name, bytes, answer, expected] of [
    ['содержимое не похоже на заявленный формат', () => new Uint8Array(4096).fill(7), null, 'failed_bad_format'],
    ['файл больше допустимого', () => WEBM(5000001), null, 'failed_too_large'],
    ['файл пустой', () => new Uint8Array(0), null, 'failed_empty_file'],
    ['файл не скачался', () => Object.assign(new Error('download'), { code: 'download' }), null, 'failed_download'],
    ['сервис вернул не текст', null, () => ({ text: 42 }), 'failed_bad_answer'],
    ['сервис прервал запрос по времени', null, () => { throw Object.assign(new Error('aborted'), { name: 'AbortError' }); }, 'failed_timeout'],
    ['ошибка сервиса без кода', null, () => { throw new Error('<html>500 with user text</html>'); }, 'failed_provider_error'],
  ]) {
    const v = voice('offer', offer, b); reset(); calm();
    if (bytes) fake.bytes = bytes; if (answer) fake.answer = answer;
    const res = await start(b, v), out = await res.work;
    cases.push([name, out === expected && textRow(v.id).status === 'failed' && textRow(v.id).body === null && (bytes ? fake.calls.length === 0 : fake.calls.length === 1) && get(b, 'offer', v.id).status === 'failed', out]);
    admin(`delete from gimi_v123_voice_private.texts where message_id = ${q(v.id)}`);
  }
  for (const [name, ok, out] of cases) check('неудача: ' + name + ' — текст не сохранён, сервис ' + (/файл|содержимое/.test(name) ? 'не вызван' : 'вызван один раз'), ok, out);
  check('формат определяется по первым байтам файла', sniff(WEBM(64)) === 'audio/webm' && sniff(Uint8Array.from([0x4f, 0x67, 0x67, 0x53, 0, 0, 0, 0, 0, 0, 0, 0])) === 'audio/ogg' && sniff(Uint8Array.from([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70, 0x4d, 0x34, 0x41, 0x20])) === 'audio/mp4' && sniff(new Uint8Array(64)) === '' && sniff(new Uint8Array(3)) === '' && MIMES.length === 3);

  section('5. Ограничения: формат, длительность, размер, частота, бюджет');
  reset(); calm(); admin('delete from gimi_v123_voice_private.usage');
  const m4a = voice('offer', offer, a, { mime: 'audio/mp4' }), long = voice('offer', offer, a, { duration: 150000 }), big = voice('offer', offer, a, { size: 6000000 });
  const un = [(await start(a, m4a)).body, (await start(a, long)).body, (await start(a, big)).body];
  check('неподдерживаемый формат, слишком длинная и слишком большая запись отклоняются до скачивания и без расхода', un[0].status === 'unsupported' && un[0].reason === 'format' && un[1].reason === 'duration' && un[1].limit_seconds === 120 && un[2].reason === 'size' && fake.downloads.length === 0 && usage().requests === 0 && used(a, 'voice_text_hour') === 0 && [m4a, long, big].every(v => textRow(v.id) === null), un);
  settings({ max_duration_ms: 10000, max_bytes: 40000 });
  const v5 = voice('offer', offer, a);
  const strict = [(await start(a, v5)).body, worker('claim', { ...claimData(a), message_id: v5.id, max_duration_ms: 999999999 }), (() => { settings({ max_duration_ms: 180000 }); return worker('claim', { ...claimData(a), message_id: v5.id, max_bytes: 999999999 }); })()];
  check('настройки владельца строже возможностей сервиса — действуют настройки', strict[0].reason === 'duration' && strict[0].limit_seconds === 10 && strict[1].result === 'unsupported' && strict[1].reason === 'duration' && strict[2].result === 'unsupported' && strict[2].reason === 'size', strict);
  settings({ ...DEFAULTS, enabled: true, user_hour_limit: 2 }); calm(); reset();
  const three = [voice('offer', offer, a), voice('offer', offer, a), voice('offer', offer, a)], limited = [];
  for (const v of three) { const res = await start(a, v); if (res.work) await res.work; limited.push(res.body); }
  check('ограничение пользователя в час: третья новая расшифровка отклонена без обращения к сервису и без расхода бюджета', limited[0].status === 'pending' && limited[1].status === 'pending' && limited[2].status === 'limited' && limited[2].reason === 'user' && fake.calls.length === 2 && usage().requests === 2 && textRow(three[2].id) === null, limited);
  check('ограничение личное: второй участник может запросить текст того же сообщения', (await start(b, three[2])).body.status === 'pending' && fake.calls.length === 3);
  check('готовый текст при исчерпанном ограничении по-прежнему читается', get(a, 'offer', three[0].id).status === 'ready' && (await start(a, three[0])).body.status === 'ready');
  settings({ ...DEFAULTS, enabled: true, daily_seconds_cap: 20 }); calm(); reset(); admin('delete from gimi_v123_voice_private.usage');
  const b1 = voice('offer', offer, a), b2 = voice('offer', offer, a);
  const cap = [(await start(a, b1)), (await start(a, b2))]; if (cap[0].work) await cap[0].work;
  check('общий суточный бюджет: запись, которая в него не помещается, не обрабатывается и не тратит ограничение пользователя', cap[0].body.status === 'pending' && cap[1].body.status === 'limited' && cap[1].body.reason === 'budget' && usage().seconds === 12 && used(a, 'voice_text_hour') === 1 && fake.calls.length === 1 && textRow(b2.id) === null, [cap[0].body, cap[1].body, usage()]);
  settings({ ...DEFAULTS, enabled: true }); calm();
  const flood = run(a, `select count(*) from generate_series(1, 120) n, lateral (select public.gimi_voice_text_v123('get', ${J({ kind: 'offer', message_id: v1.id })}) where n > 0) x`);
  check('частота запросов состояния ограничена: 120 в минуту проходят, 121-й отклоняется', Number(flood) === 120 && /Слишком много действий/.test(get(a, 'offer', v1.id).error || ''), flood);
  calm();
  check('настройки и расход доступны серверной функции', (s => s.enabled === true && s.daily_seconds_cap === 3600 && s.used_seconds_today === 12 && s.requests_today === 1 && s.retention_days === null)(worker('settings')), worker('settings'));

  section('6. Удаление сообщения, срок хранения, личный чат');
  reset();
  const res1 = await start(b, d1); await res1.work;
  check('личный чат: текст готов и виден обоим собеседникам, постороннему — нет', get(a, 'direct', d1.id).text === CLEAN && get(b, 'direct', d1.id).status === 'ready' && deniedGet(get(c, 'direct', d1.id)));
  admin(`delete from public.hochu_direct_messages_v237 where id = ${q(d1.id)}`);
  check('удаление сообщения удаляет запись голосового и вместе с ней текст', count('hochu_trade_private.voices', `message_id = ${q(d1.id)}`) === 0 && textRow(d1.id) === null && deniedGet(get(a, 'direct', d1.id)) && (await start(a, d1)).status === 403);
  const v6 = voice('offer', offer, a); reset();
  let open6; fake.gate = new Promise(resolve => { open6 = resolve; });
  const res6 = await start(a, v6);
  admin(`delete from public.messages where id = ${q(v6.id)}`);
  open6(); const out6 = await res6.work;
  check('сообщение удалено во время обработки: результат отброшен, текст нигде не сохранён', out6 === 'gone' && textRow(v6.id) === null && count('gimi_v123_voice_private.texts', `body like '%Привет%' and message_id = ${q(v6.id)}`) === 0, out6);
  settings({ retention_days: 1 });
  admin(`update gimi_v123_voice_private.texts set finished_at = now() - interval '3 days' where message_id = ${q(v1.id)}`);
  check('срок хранения истёк: текст не выдаётся и удаляется при обращении', get(a, 'offer', v1.id).status === 'none' && textRow(v1.id) === null);
  admin(`update gimi_v123_voice_private.texts set finished_at = now() - interval '3 days' where message_id = ${q(v2.id)}`);
  const purged = worker('purge');
  check('плановая очистка удаляет тексты с истёкшим сроком и не трогает свежие', purged.removed >= 1 && textRow(v2.id) === null && textRow(v3.id)?.status === 'ready', purged);
  settings({ retention_days: null });
  check('без срока хранения старый текст остаётся, пока существует сообщение', (() => { admin(`update gimi_v123_voice_private.texts set finished_at = now() - interval '900 days' where message_id = ${q(v3.id)}`); worker('purge'); return get(a, 'offer', v3.id).status === 'ready'; })());
  admin(`delete from public.offers where id = ${q(offer)}`);
  check('удаление предложения вместе с перепиской удаляет и тексты её голосовых', count('gimi_v123_voice_private.texts t', `exists (select 1 from hochu_trade_private.voices v where v.kind = t.kind and v.message_id = t.message_id and v.context_id = ${q(offer)})`) === 0 && textRow(v3.id) === null && textRow(v4.id) === null);

  section('7. Существующее не затронуто');
  check('на таблицу голосовых не добавлено триггеров и столбцов', count('pg_trigger', `tgrelid = 'hochu_trade_private.voices'::regclass and not tgisinternal`) === 0 && count('information_schema.columns', `table_schema = 'hochu_trade_private' and table_name = 'voices'`) === 9);
  check('права на функции: пользовательская — только вошедшим, служебная — только service_role', admin(`select string_agg(p.proname || ':' || coalesce((select string_agg(r.rolname, ',' order by r.rolname) from aclexplode(p.proacl) x join pg_roles r on r.oid = x.grantee where x.privilege_type = 'EXECUTE' and r.rolname <> 'postgres'), ''), ' ' order by p.proname) from pg_proc p where p.proname in ('gimi_voice_text_v123', 'gimi_voice_text_worker_v123')`) === 'gimi_voice_text_v123:authenticated gimi_voice_text_worker_v123:service_role');
  check('закрытые функции и таблицы не выданы гостю и пользователю', count('pg_proc p', `p.pronamespace = 'gimi_v123_voice_private'::regnamespace and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))`) === 0 && count('pg_class c', `c.relnamespace = 'gimi_v123_voice_private'::regnamespace and c.relkind = 'r' and (has_table_privilege('anon', c.oid, 'select') or has_table_privilege('authenticated', c.oid, 'select') or not c.relrowsecurity)`) === 0 && !admin(`select has_schema_privilege('authenticated', 'gimi_v123_voice_private', 'usage')`).includes('t'));
} catch (error) {
  failed += 1; console.log('FAIL  сценарий прерван — ' + String(error.stack || error).split('\n').slice(0, 4).join(' | '));
} finally {
  try { settings(DEFAULTS); admin('delete from gimi_v123_voice_private.usage'); calm(); } catch { /* стенд недоступен */ }
}
console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
process.exit(failed ? 1 : 0);
