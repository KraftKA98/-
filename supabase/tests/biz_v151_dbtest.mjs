// ГИММИ 151 (поток biz): проверки базы на ЛОКАЛЬНОМ стенде (на рабочей базе не запускать).
//   PGHOST=127.0.0.1 PGPORT=54329 PGUSER=postgres node supabase/tests/biz_v151_dbtest.mjs
// Создаёт отдельную базу (make-stand.sh: снимок структуры + все новые миграции), проверяет права и сценарии, применяет откат.
// CL-069: продавец видит только свои интеграции, токен не читается клиентом (Vault и запасной pgcrypto), очередь идемпотентна,
//         в выгрузку уходит минимум данных (телефон — только открытый покупателем и при включённой передаче).
// CL-075: партнёрские данные — только админ/владелец, постбэк идемпотентен и проверяет секрет, ожидание из настроек,
//         бюджет +10%, город, маркировка, свежесть фида, учёт переходов по программам.
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), root = join(here, '../..');
const env = { ...process.env, PGHOST: process.env.PGHOST || '127.0.0.1', PGPORT: process.env.PGPORT || '54329', PGUSER: process.env.PGUSER || 'postgres' };
const DB = 'gimi_biz_sqltest';
execFileSync(join(root, 'supabase/tests/ci/make-stand.sh'), [DB], { env, cwd: root, stdio: "ignore" });
const psql = sql => execFileSync('psql', ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-d', DB, '-c', sql], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const file = f => execFileSync('psql', ['-X', '-q', '-v', 'ON_ERROR_STOP=1', '-d', DB, '-f', f], { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) { pass++; console.log('  ok  ' + name); } else { fail++; console.log('НЕ ПРОЙДЕНО: ' + name + (extra ? ' — ' + extra : '')); } };
const as = (who, role = 'authenticated') => who === 'anon' ? `set role anon; select set_config('request.jwt.claims', '{"role":"anon"}', false);`
  : who === 'svc' ? `set role service_role; select set_config('request.jwt.claims', '{"role":"service_role"}', false);`
  : `set role ${role}; select set_config('request.jwt.claims', '${JSON.stringify({ sub: who, role })}', false);`;
const q = (who, sql) => psql(`${who ? as(who) : ''} ${sql}`).split('\n').filter(Boolean).pop() || '';
const by = (who, sql) => psql(`select set_config('request.jwt.claims', '${JSON.stringify({ sub: who, role: 'authenticated' })}', false); ${sql}`).split('\n').filter(Boolean).pop() || '';
const J = (who, sql) => JSON.parse(q(who, sql));
const err = (who, sql) => { try { q(who, sql); return ''; } catch (e) { return String(e.stderr || e.message); } };
const L = v => "'" + JSON.stringify(v).replace(/'/g, "''") + "'::jsonb";
const svc = (action, data) => J('svc', `select public.gimmi_biz_svc_v151('${action}', ${L(data)})`);

const user = name => psql(`insert into auth.users(email) values ('${name}-${Date.now()}@test.local') returning id;`).split('\n').pop();
const S = user('seller'), O = user('other'), B = user('buyer'), A = user('admin'), W = user('owner'), T = user('team');
psql(`insert into public.profiles(id, display_name, city) values ('${S}', 'Продавец', 'Екатеринбург'), ('${O}', 'Другой', 'Екатеринбург'), ('${B}', 'Анна', 'Екатеринбург'), ('${A}', 'Админ', ''), ('${W}', 'Владелец', ''), ('${T}', 'Сотрудник', '');
  insert into public.hochu_admins(user_id) values ('${A}'), ('${W}'); insert into public.hochu_owners(user_id) values ('${W}');`);
const KEY = 'k'.repeat(40);

/* ======================= CL-069: права и хранение токенов ======================= */
ok('гость не вызывает список интеграций', /permission denied/.test(err('anon', `select public.gimmi_biz_integrations_v151()`)));
ok('пользователь не читает таблицы интеграций напрямую', /permission denied/.test(err(S, `select count(*) from gimmi_v151_biz.integrations`)));
ok('пользователь не вызывает служебную функцию (только сервисный ключ)', /permission denied/.test(err(S, `select public.gimmi_biz_svc_v151('secret_get', '{}')`)));
const list0 = J(S, `select public.gimmi_biz_integrations_v151()`);
ok('по умолчанию все сервисы выключены («Скоро»)', list0.providers.length === 4 && list0.providers.every(p => p.enabled === false) && list0.items.length === 0);
ok('подключение выключенного сервиса отклоняется', /пока недоступно/.test(err('svc', `select public.gimmi_biz_svc_v151('prepare', ${L({ user: S, provider: 'moysklad' })})`)));
psql(`update gimmi_v151_biz.providers set enabled = true`);
const prep = svc('prepare', { user: S, provider: 'moysklad', config: { import: true, orders: true, evil: 'x' } });
ok('подключение создано; неизвестные ключи настроек отброшены', !!prep.id && prep.config.import === true && !('evil' in prep.config));
ok('без Vault и без ключа функции токен не сохраняется', /не настроено/.test(err('svc', `select public.gimmi_biz_svc_v151('secret_put', ${L({ id: prep.id, secret: '{"token":"ms-secret-token-123456"}', key: 'short', mask: '••••3456' })})`)));
ok('без Vault — pgcrypto ключом функции', svc('secret_put', { id: prep.id, secret: '{"token":"ms-secret-token-123456"}', key: KEY, mask: '••••3456' }).mode === 'pgcrypto');
ok('в таблице токен зашифрован (открытого текста нет)', q(null, `select position('ms-secret-token' in encode(secret_enc, 'escape')) = 0 and secret_ref is null from gimmi_v151_biz.integrations where id = '${prep.id}'`) === 't');
ok('сервис читает токен своим ключом; чужим ключом — ошибка', JSON.parse(svc('secret_get', { id: prep.id, key: KEY }).secret).token === 'ms-secret-token-123456' && /Wrong key|corrupt/i.test(err('svc', `select public.gimmi_biz_svc_v151('secret_get', ${L({ id: prep.id, key: 'z'.repeat(40) })})`)));
const mine = J(S, `select public.gimmi_biz_integrations_v151()`), mineText = JSON.stringify(mine);
ok('продавец видит своё подключение: маска, без токена и без шифротекста', mine.items.length === 1 && mine.items[0].has_secret && mine.items[0].secret_mask === '••••3456' && !mineText.includes('ms-secret-token') && !/secret_enc|secret_ref/.test(mineText));
ok('другой продавец не видит чужое подключение', J(O, `select public.gimmi_biz_integrations_v151()`).items.length === 0);
ok('другой продавец не меняет и не удаляет чужое', /не найдено/.test(err(O, `select public.gimmi_biz_integration_v151('delete', '{"provider":"moysklad"}')`)) && /не найдено/.test(err(O, `select public.gimmi_biz_integration_v151('config', '{"provider":"moysklad","config":{"export":true}}')`)));
ok('сотрудник команды продавца (другой аккаунт) тоже не видит интеграции владельца', J(T, `select public.gimmi_biz_integrations_v151()`).items.length === 0);
ok('журнал — только свой', J(S, `select public.gimmi_biz_integration_v151('events', '{"provider":"moysklad"}')`).events.length >= 0 && J(O, `select public.gimmi_biz_integration_v151('events', '{"provider":"moysklad"}')`).events.length === 0);
// Vault: заглушка с теми же функциями, что у supabase_vault 0.3 (vault.create_secret / update_secret / decrypted_secrets).
psql(`create table vault.secrets(id uuid primary key default gen_random_uuid(), name text unique, description text, secret text, key_id uuid, created_at timestamptz default now());
  create function vault.create_secret(new_secret text, new_name text default null, new_description text default '', new_key_id uuid default null) returns uuid language sql as $$ insert into vault.secrets(secret, name, description) values ('enc:' || encode(convert_to(new_secret, 'utf8'), 'base64'), new_name, new_description) returning id $$;
  create function vault.update_secret(secret_id uuid, new_secret text default null, new_name text default null, new_description text default null, new_key_id uuid default null) returns void language sql as $$ update vault.secrets set secret = 'enc:' || encode(convert_to(new_secret, 'utf8'), 'base64') where id = secret_id $$;
  drop view vault.decrypted_secrets; create view vault.decrypted_secrets as select id, name, convert_from(decode(substr(secret, 5), 'base64'), 'utf8') as decrypted_secret from vault.secrets;
  revoke all on vault.secrets, vault.decrypted_secrets from public, anon, authenticated;`);
const amo = svc('prepare', { user: S, provider: 'amocrm', config: { subdomain: 'test', export: true } });
ok('с Vault токен уходит в Vault (ключ функции не нужен)', svc('secret_put', { id: amo.id, secret: '{"mode":"long_token","token":"amo-secret-abc"}', key: '', mask: '••••-abc' }).mode === 'vault' && q(null, `select count(*) from vault.secrets where name = 'gimmi_biz_v151_${amo.id}'`) === '1');
ok('в таблице интеграций — только ссылка на секрет', q(null, `select secret_ref is not null and secret_enc is null from gimmi_v151_biz.integrations where id = '${amo.id}'`) === 't');
svc('secret_put', { id: amo.id, secret: '{"mode":"long_token","token":"amo-secret-NEW"}', key: '', mask: '••••-NEW' });
ok('повторное сохранение обновляет тот же секрет Vault', q(null, `select count(*) from vault.secrets`) === '1' && JSON.parse(svc('secret_get', { id: amo.id }).secret).token === 'amo-secret-NEW');
ok('пользователь не читает Vault', /permission denied/.test(err(S, `select decrypted_secret from vault.decrypted_secrets`)));
const forgot = J(S, `select public.gimmi_biz_integration_v151('forget', '{"provider":"amocrm"}')`);
ok('«Удалить токен»: секрет удалён из Vault, статус «отключено», маска пустая', forgot.item.has_secret === false && forgot.item.status === 'off' && forgot.item.secret_mask === '' && q(null, `select count(*) from vault.secrets`) === '0');
ok('настройки: неверный поддомен amoCRM отклоняется', /Поддомен/.test(err(S, `select public.gimmi_biz_integration_v151('config', '{"provider":"amocrm","config":{"subdomain":"evil.com/x"}}')`)));

/* ======================= CL-069: очередь выгрузки ======================= */
psql(`update gimmi_v151_biz.integrations set status = 'ok' where id = '${prep.id}';`);
const b24 = svc('prepare', { user: S, provider: 'bitrix24', config: { export: true, entity: 'lead' } });
svc('secret_put', { id: b24.id, secret: '{"webhook":"https://p.bitrix24.ru/rest/1/abcdefgh12/"}', key: '', mask: 'p.bitrix24.ru/rest/1/••••12/' });
svc('state', { id: b24.id, status: 'ok' });
const REQ = by(B, `insert into public.requests(buyer_id, title, category, city, budget) values ('${B}', 'Куплю iPhone 13 128', 'Телефоны и аксессуары', 'Екатеринбург', 55000) returning id`);
const OFF = by(S, `insert into public.offers(request_id, seller_id, price, description) values ('${REQ}', '${S}', 54990, 'Новый, в коробке') returning id`);
psql(`select gimmi_outbox.drain()`); // ГИММИ 159.1 (AUDIT-076): выгрузка ставится заданием диспетчера
ok('отклик продавца → одна запись в очереди Битрикс24 (МойСклад отклики не принимает)', q(null, `select string_agg(i.provider || ':' || o.kind, ',') from gimmi_v151_biz.outbox o join gimmi_v151_biz.integrations i on i.id = o.integration_id`) === 'bitrix24:offer');
ok('повтор того же события не создаёт вторую запись (уникальность)', /duplicate key/.test(err(null, `insert into gimmi_v151_biz.outbox(integration_id, kind, ref_id) values ('${b24.id}', 'offer', '${OFF}')`)));
const OFF2 = by(O, `insert into public.offers(request_id, seller_id, price, description) values ('${REQ}', '${O}', 53000, 'Другой продавец') returning id`);
psql(`select gimmi_outbox.drain()`); // ГИММИ 159.1 (AUDIT-076): выгрузка ставится заданием диспетчера
ok('отклик другого продавца в очередь этого продавца не попадает', q(null, `select count(*) from gimmi_v151_biz.outbox where ref_id = '${OFF2}'`) === '0');
const onecPrep = svc('prepare', { user: S, provider: 'onec', config: { import: true, orders: true } }); svc('state', { id: onecPrep.id, status: 'ok' });
const DEAL = by(B, `insert into public.deals(request_id, offer_id, buyer_id, seller_id, offer_price, offer_description) values ('${REQ}', '${OFF}', '${B}', '${S}', 54990, 'Новый, в коробке') returning id`);
psql(`select gimmi_outbox.drain()`); // ГИММИ 159.1 (AUDIT-076): выгрузка ставится заданием диспетчера
ok('выбор покупателя → сделка в Битрикс24, заказ в МойСклад и в 1С', q(null, `select string_agg(i.provider || ':' || o.kind, ',' order by i.provider) from gimmi_v151_biz.outbox o join gimmi_v151_biz.integrations i on i.id = o.integration_id where o.kind = 'deal'`) === 'bitrix24:deal,moysklad:deal,onec:deal');
const oid = q(null, `select id from gimmi_v151_biz.outbox where kind = 'offer'`);
const t1 = svc('outbox_take', { outbox: Number(oid) });
ok('выгрузка: имя в ГИММИ, ссылка на желание, цена; телефона нет (передача выключена)', t1.ok && t1.payload.buyer_name === 'Анна' && /\?wish=/.test(t1.payload.link) && Number(t1.payload.offer_price) === 54990 && t1.payload.buyer_phone === '');
ok('в выгрузке нет почты и id покупателя', !JSON.stringify(t1.payload).includes(B) && !/@test\.local/.test(JSON.stringify(t1.payload)));
ok('взятая запись не берётся повторно параллельным запуском', svc('outbox_take', { outbox: Number(oid) }).ok === false);
psql(`insert into hochu_calls_private.phone_contacts(user_id, phone, hidden) values ('${B}', '+79991234567', true)`);
J(S, `select public.gimmi_biz_integration_v151('config', '{"provider":"bitrix24","config":{"send_phone":true}}')`);
psql(`update gimmi_v151_biz.outbox set next_at = now() where id = ${oid}`);
ok('телефон скрыт покупателем — не передаётся, даже если продавец включил передачу', svc('outbox_take', { outbox: Number(oid) }).payload.buyer_phone === '');
psql(`update hochu_calls_private.phone_contacts set hidden = false where user_id = '${B}'; update gimmi_v151_biz.outbox set next_at = now() where id = ${oid}`);
ok('покупатель открыл номер и передача включена — телефон передаётся', svc('outbox_take', { outbox: Number(oid) }).payload.buyer_phone === '+79991234567');
const f1 = svc('outbox_fail', { outbox: Number(oid), retry: true, error: 'Сервис ограничил частоту запросов', retry_after_ms: '2000', message: 'Отклик не отправлен' });
ok('временная ошибка: запись остаётся в очереди, следующая попытка — с экспоненциальной задержкой', f1.state === 'pending' && q(null, `select next_at > now() + interval '15 minutes' from gimmi_v151_biz.outbox where id = ${oid}`) === 't');
psql(`update gimmi_v151_biz.outbox set attempts = 6 where id = ${oid}`);
ok('после 6 попыток — «не отправлено», в журнале ошибка', svc('outbox_fail', { outbox: Number(oid), retry: true, error: 'x' }).state === 'failed' && q(null, `select level from gimmi_v151_biz.events where integration_id = '${b24.id}' order by id desc limit 1`) === 'error');
J(S, `select public.gimmi_biz_integration_v151('retry', '{"provider":"bitrix24"}')`);
// Новый аудит, п. 540: запись, которую уже пробовали отправить, возвращается со счётчиком 1, а не 0 — следующая попытка будет «второй»,
// и перед созданием функция поищет запись в CRM по номеру ГИММИ (ответ на прошлую попытку мог потеряться).
ok('«Повторить»: продавец возвращает неотправленное в очередь (перед созданием будет поиск)', q(null, `select state || attempts from gimmi_v151_biz.outbox where id = ${oid}`) === 'pending1');
svc('outbox_take', { outbox: Number(oid) }); svc('outbox_done', { outbox: Number(oid), ext_id: '3000', message: 'Битрикс24: создан лид №3000' });
const dOut = q(null, `select o.id from gimmi_v151_biz.outbox o where o.kind = 'deal' and o.integration_id = '${b24.id}'`);
ok('сделка знает номер лида из CRM (для связи)', svc('outbox_take', { outbox: Number(dOut) }).payload.lead_ext_id === '3000');
J(S, `select public.gimmi_biz_integration_v151('pause', '{"provider":"bitrix24"}')`);
const REQP = by(B, `insert into public.requests(buyer_id, title, category, city, budget) values ('${B}', 'Нужен чайник', 'Техника для кухни', 'Екатеринбург', 3000) returning id`);
by(S, `insert into public.offers(request_id, seller_id, price, description) values ('${REQP}', '${S}', 1000, 'Есть в наличии, новый') returning id`);
psql(`select gimmi_outbox.drain()`); // ГИММИ 159.1 (AUDIT-076): выгрузка ставится заданием диспетчера
ok('на паузе новые отклики в очередь не попадают', q(null, `select count(*) from gimmi_v151_biz.outbox where kind = 'offer'`) === '1');
ok('фоновая задача: due не берёт выключенное и приостановленное', !svc('due', {}).outbox.includes(Number(dOut)));

/* ======================= CL-069: остатки и подсказка ======================= */
const run = svc('stock_begin', { id: prep.id }).run;
svc('stock_upsert', { id: prep.id, run, items: [{ ext_id: 'm1', name: 'Смартфон Apple iPhone 13 128 ГБ', article: 'IP13', price: 54990, quantity: 3 }, { ext_id: 'm2', name: 'Чехол для iPhone 13', price: 990, quantity: 0 }, { ext_id: 'm3', name: 'Чайник', price: 1000, quantity: 5 }] });
svc('stock_finish', { id: prep.id, run, ok: true, full: true, message: 'Импорт: 3' });
const REQ2 = by(B, `insert into public.requests(buyer_id, title, category, city, budget) values ('${B}', 'Нужен iPhone 13', 'Телефоны и аксессуары', 'Екатеринбург', 60000) returning id`);
const hint = J(S, `select public.gimmi_biz_stock_hint_v151('${REQ2}')`);
ok('подсказка продавцу: подходящий товар со склада (цена, остаток, источник); нулевой остаток не предлагается', hint.items.length === 1 && hint.items[0].name.includes('iPhone 13') && Number(hint.items[0].quantity) === 3 && hint.items[0].source === 'МойСклад');
ok('другому продавцу чужой склад не подсказывается', J(O, `select public.gimmi_biz_stock_hint_v151('${REQ2}')`).items.length === 0);
ok('гость не вызывает подсказку', /permission denied/.test(err('anon', `select public.gimmi_biz_stock_hint_v151('${REQ2}')`)));
const run2 = svc('stock_begin', { id: prep.id }).run;
svc('stock_upsert', { id: prep.id, run: run2, items: [{ ext_id: 'm1', name: 'Смартфон Apple iPhone 13 128 ГБ', price: 52990, quantity: 2 }] });
svc('stock_finish', { id: prep.id, run: run2, ok: true, full: true, message: 'Импорт: 1' });
ok('новый полный импорт: цена обновлена, исчезнувшие позиции удалены', q(null, `select string_agg(ext_id || '=' || price, ',') from gimmi_v151_biz.stock where integration_id = '${prep.id}'`) === 'm1=52990.00');
const run3 = svc('stock_begin', { id: prep.id }).run;
svc('stock_finish', { id: prep.id, run: run3, ok: false, message: 'Импорт не завершён' });
ok('сбой импорта: прежние остатки не удаляются', q(null, `select count(*) from gimmi_v151_biz.stock where integration_id = '${prep.id}'`) === '1');
psql(`update gimmi_v151_biz.providers set enabled = false where provider = 'moysklad'`);
ok('сервис выключен на площадке — подсказки не показываются', J(S, `select public.gimmi_biz_stock_hint_v151('${REQ2}')`).items.length === 0);
psql(`update gimmi_v151_biz.providers set enabled = true where provider = 'moysklad'`);

/* ======================= CL-069: 1С ======================= */
const cred = J(S, `select public.gimmi_biz_integration_v151('onec_credentials', '{"provider":"onec"}')`);
ok('1С: логин и пароль выдаются один раз; в базе — только хеш', /^g[0-9a-f]{10}$/.test(cred.login) && cred.password.length >= 12 && q(null, `select onec_hash like '$2%' and position('${cred.password}' in onec_hash) = 0 from gimmi_v151_biz.integrations where onec_login = '${cred.login}'`) === 't');
ok('1С: в списке пароль не возвращается', !JSON.stringify(J(S, `select public.gimmi_biz_integrations_v151()`)).includes(cred.password));
const au = svc('onec_auth', { login: cred.login, password: cred.password });
ok('1С: вход по паролю, сессия обмена; неверный пароль — отказ', au.ok && /^[0-9a-f]{48}$/.test(au.session) && svc('onec_auth', { login: cred.login, password: 'wrong' }).ok === false && svc('onec_auth', { session: au.session }).ok === true);
const ord = svc('onec_orders', { id: au.id });
ok('1С: заказ (выбор покупателя) отдаётся; до подтверждения повторно не отдаётся', ord.orders.length === 1 && ord.orders[0].kind === 'deal' && svc('onec_orders', { id: au.id }).orders.length === 0);
svc('onec_orders_done', { id: au.id });
ok('1С: после success заказ отмечен выгруженным', q(null, `select state from gimmi_v151_biz.outbox o join gimmi_v151_biz.integrations i on i.id = o.integration_id where i.provider = 'onec'`) === 'done');
ok('1С: файл больше 16 МБ не принимается', (() => { psql(`insert into gimmi_v151_biz.onec_files(integration_id, filename, part, data) values ('${au.id}', 'big.xml', 0, decode(repeat('00', 17 * 1024 * 1024), 'hex'))`); return /16 МБ/.test(err('svc', `select public.gimmi_biz_svc_v151('onec_file', ${L({ id: au.id, filename: 'big.xml', b64: 'AA==' })})`)); })());
J(S, `select public.gimmi_biz_integration_v151('forget', '{"provider":"onec"}')`);
ok('1С: «Удалить токен» — пароль обмена больше не работает', svc('onec_auth', { login: cred.login, password: cred.password }).ok === false);
ok('удаление подключения: всё удалено (очередь, склад)', J(S, `select public.gimmi_biz_integration_v151('delete', '{"provider":"moysklad"}')`).deleted === true && q(null, `select count(*) from gimmi_v151_biz.stock`) === '0');
ok('фоновый токен: верный — да, чужой — нет', svc('tick_auth', { token: q(null, `select tick_token from gimmi_v151_biz.settings`) }).ok === true && svc('tick_auth', { token: 'x' }).ok === false);

/* ======================= CL-075: партнёры ======================= */
ok('админ (не владелец) не создаёт программу', /владелец/.test(err(A, `select public.gimmi_partners_admin_v151('program_save', '{"title":"X","network":"admitad"}')`)));
ok('обычный пользователь не видит партнёрскую админку', /Нет доступа/.test(err(S, `select public.gimmi_partners_admin_v151('overview', '{}')`)));
ok('гость не вызывает партнёрскую админку', /permission denied/.test(err('anon', `select public.gimmi_partners_admin_v151('overview', '{}')`)));
const ov = J(A, `select public.gimmi_partners_admin_v151('overview', '{}')`);
ok('админ видит обзор: ожидание 24 ч по умолчанию, блок выключен, сети-справочник', ov.wait_hours === 24 && ov.enabled === false && ov.networks.some(n => n.code === 'admitad') && ov.can_save === false);
ok('шаблон ссылки без {url}/{subid} или не https — отклоняется', /Шаблон/.test(err(W, `select public.gimmi_partners_admin_v151('program_save', '{"title":"X","network":"admitad","link_template":"http://x/{url}"}')`)));
const prog = J(W, `select public.gimmi_partners_admin_v151('program_save', '{"title":"Admitad: Тестовый магазин","network":"admitad","link_template":"https://ad.admitad.com/g/abc/?ulp={url}&subid={subid}","rate_note":"до 5% (по договору)","enabled":true}')`).id;
const sec = J(W, `select public.gimmi_partners_admin_v151('program_secret', '{"id":"${prog}"}')`).secret;
ok('секрет постбэка показан один раз, в базе — только sha256', /^[0-9a-f]{48}$/.test(sec) && q(null, `select postback_hash = encode(extensions.digest('${sec}', 'sha256'), 'hex') from gimmi_v151_biz.programs where id = '${prog}'`) === 't' && !JSON.stringify(J(W, `select public.gimmi_partners_admin_v151('overview', '{}')`)).includes(sec));
// Фид, товары (через те же функции, что импорт).
J(W, `select public.gimi_shops_admin_v148('save', '{"enabled":true,"min_cards":1}')`);
const feed = J(W, `select public.gimi_shops_admin_v148('feed_save', '{"url":"https://shop.example.com/feed.xml","shop":"Тестовый магазин","advertiser":"ООО «Тест», ИНН 7700000000","erid":"2VtzqvTEST"}')`).id;
J(W, `select public.gimmi_partners_admin_v151('feed_extra', '{"id":"${feed}","program_id":"${prog}","format":"yml"}')`);
const imp = items => psql(`${as('svc')} do $$ declare r bigint; begin r := (public.gimi_shops_begin_v148('${feed}')->>'run')::bigint;
    perform public.gimi_shops_cats_v148('${feed}', '[{"id":"1","name":"Телефоны и аксессуары"}]'::jsonb);
    perform public.gimi_shops_upsert_v148('${feed}', r, ${L(items)}); perform public.gimi_shops_finish_v148('${feed}', r, true, 'тест'); end $$;`);
imp([
  { id: 'p1', name: 'Смартфон Apple iPhone 13 128 ГБ', price: 54000, url: 'https://shop.example.com/p1', category: '1', stock: 3 },
  { id: 'p2', name: 'Смартфон Apple iPhone 13 256 ГБ', price: 66500, url: 'https://shop.example.com/p2', category: '1' },
  { id: 'p3', name: 'Смартфон Apple iPhone 13 mini', price: 61000, url: 'https://shop.example.com/p3', category: '1' },
  { id: 'p4', name: 'Смартфон Apple iPhone 13 нет в наличии', price: 50000, url: 'https://shop.example.com/p4', category: '1', available: 'false' },
  { id: 'p5', name: 'Смартфон Apple iPhone 13 остаток ноль', price: 50000, url: 'https://shop.example.com/p5', category: '1', stock: '0' },
]);
ok('нет в наличии (available=false, остаток 0) — не сохраняются', q(null, `select string_agg(offer_key, ',' order by offer_key) from gimi_v148_private.items`) === 'p1,p2,p3');
psql('delete from gimi_launch_private.rate_windows');
const W1 = by(B, `insert into public.requests(buyer_id, title, category, city, budget, created_at) values ('${B}', 'Куплю iPhone 13', 'Телефоны и аксессуары', 'Екатеринбург', 60000, now() - interval '30 hours') returning id`);
const W2 = by(B, `insert into public.requests(buyer_id, title, category, city, budget, created_at) values ('${B}', 'Куплю iPhone 13', 'Телефоны и аксессуары', 'Екатеринбург', 60000, now() - interval '50 hours') returning id`);
J(W, `select public.gimmi_partners_admin_v151('wait', '{"wait_hours":48}')`);
q(null, `select gimi_v148_private.match(300)`);
const picks = id => q(null, `select coalesce(string_agg(i.offer_key, ',' order by i.offer_key), '') from gimi_v148_private.picks p join gimi_v148_private.items i on i.id = p.item_id where p.request_id = '${id}'`);
ok('ожидание 48 ч из настроек: желание 30 ч — без подбора, 50 ч — с подбором', picks(W1) === '' && picks(W2) !== '');
ok('бюджет +10%: 61 000 при бюджете 60 000 — да, 66 500 — нет (раньше было +15%)', picks(W2) === 'p1,p3', picks(W2));
J(W, `select public.gimmi_partners_admin_v151('feed_extra', '{"id":"${feed}","cities":["Москва"]}')`);
psql(`delete from gimi_v148_private.state; delete from gimi_v148_private.picks;`); q(null, `select gimi_v148_private.match(300)`);
ok('город: фид только для Москвы — желанию из Екатеринбурга не подбирается', picks(W2) === '');
J(W, `select public.gimmi_partners_admin_v151('feed_extra', '{"id":"${feed}","cities":[]}')`);
psql(`delete from gimi_v148_private.state; delete from gimi_v148_private.picks;`); q(null, `select gimi_v148_private.match(300)`);
const view = J(B, `select public.gimi_shops_for_v148('${W2}', true)`);
ok('автор видит карточки с рекламодателем и erid, признак партнёрской ссылки', view.show && view.items.length === 2 && view.items.every(i => i.erid === '2VtzqvTEST' && i.partner === true));
ok('другой пользователь блок не видит', J(O, `select public.gimi_shops_for_v148('${W2}', true)`).show === false);
psql(`update gimi_v148_private.feeds set erid = ''`);
ok('без erid — не показывается', J(B, `select public.gimi_shops_for_v148('${W2}', false)`).show === false);
psql(`update gimi_v148_private.feeds set erid = '2VtzqvTEST'; update gimmi_v151_biz.programs set enabled = false`);
ok('программа выключена — товары её фидов не показываются', J(B, `select public.gimi_shops_for_v148('${W2}', false)`).show === false);
psql(`update gimmi_v151_biz.programs set enabled = true; update gimi_v148_private.feeds set last_ok_at = now() - interval '5 days', last_import_at = now() - interval '5 days'`);
ok('фид не обновлялся дольше 3 дней — цены могли устареть, не показывается', J(B, `select public.gimi_shops_for_v148('${W2}', false)`).show === false);
psql(`update gimi_v148_private.feeds set last_ok_at = now()`);
const p1 = q(null, `select id from gimi_v148_private.items where offer_key = 'p1'`);
const click = J('svc', `select public.gimi_shops_click_v148(${p1}, '${W2}')`);
ok('переход: шаблон программы и случайный номер перехода (не номер желания и не пользователь)', click.ok && click.template.includes('{url}') && /^[0-9a-f-]{36}$/.test(click.subid) && click.subid !== W2);
ok('переход учтён по программе, без данных пользователя', q(null, `select count(*) || ':' || bool_and(program_id = '${prog}') from gimi_v148_private.clicks`) === '1:true' && !q(null, `select string_agg(column_name, ',') from information_schema.columns where table_schema = 'gimi_v148_private' and table_name = 'clicks'`).match(/user|buyer|ip|email/));
// N06: старые ссылки после отключения рекламы/потери доступности не дают переходов.
const blockedClick = () => J('svc', `select public.gimi_shops_click_v148(${p1}, '${W2}')`).ok === false &&
  q(null, 'select count(*) from gimi_v148_private.clicks') === '1';
psql('update gimi_v148_private.settings set enabled=false');
ok('общий выключатель рекламы запрещает переход даже по сохранённой ссылке', blockedClick());
psql('update gimi_v148_private.settings set enabled=true');
psql(`update gimi_v148_private.feeds set last_ok_at=now()-interval '10 days', last_import_at=now()-interval '10 days'`);
ok('устаревший фид не учитывает переход', blockedClick());
psql('update gimi_v148_private.feeds set last_ok_at=now()');
psql(`update gimmi_v151_biz.programs set enabled=false where id='${prog}'`);
ok('выключенная программа не учитывает переход', blockedClick());
psql(`update gimmi_v151_biz.programs set enabled=true where id='${prog}'; update gimi_v148_private.items set stock=0 where id=${p1}`);
ok('отсутствующий на складе товар не учитывает переход', blockedClick());
psql(`update gimi_v148_private.items set stock=3 where id=${p1}; update gimi_v148_private.state set dismissed=true where request_id='${W2}'`);
ok('скрытый пользователем блок не учитывает переход', blockedClick());
psql(`update gimi_v148_private.state set dismissed=false where request_id='${W2}'`);
ok('гость и пользователь не могут напрямую вызвать учёт перехода', /permission denied/.test(err('anon', `select public.gimi_shops_click_v148(${p1}, '${W2}')`)) && /permission denied/.test(err(B, `select public.gimi_shops_click_v148(${p1}, '${W2}')`)));
// Самостоятельная обратимость N06 до исторического отката всей v151.
psql('update gimi_v148_private.settings set enabled=false');
file(join(root, 'supabase/rollback/20270130161700_gimmi_shops_click_guard_rollback.sql'));
ok('откат N06 возвращает прежнее тело, но не включает рекламу и не удаляет переходы',
  q(null, "select position('v_on' in pg_get_functiondef('public.gimi_shops_click_v148(bigint,uuid)'::regprocedure))=0") === 't' &&
  q(null, 'select enabled::text from gimi_v148_private.settings') === 'false' &&
  q(null, 'select count(*) from gimi_v148_private.clicks') === '1');
file(join(root, 'supabase/migrations/20270130161700_gimmi_shops_click_guard.sql'));
ok('повтор N06 сохраняет состояние выключателя и вновь запрещает переход', blockedClick());
psql('update gimi_v148_private.settings set enabled=true');
// Постбэки
const pb = (key, data) => J('svc', `select public.gimmi_partners_postback_v151('${prog}', '${key}', ${L(data)})`);
ok('постбэк с неверным секретом — отказ', pb('wrong', { external_id: 'a1', status: 'pending' }).code === 'forbidden');
ok('пользователь не вызывает постбэк в обход функции', /permission denied/.test(err(S, `select public.gimmi_partners_postback_v151('${prog}', '${sec}', '{}')`)));
const c1 = pb(sec, { external_id: 'a1', status: 'pending', order_sum: '54000', commission: '1620', currency: 'RUB', subid: click.subid });
ok('постбэк: покупка «в ожидании» связана с переходом и фидом', c1.ok && c1.created && c1.click === true);
ok('тот же постбэк повторно — ничего не меняет (идемпотентно)', pb(sec, { external_id: 'a1', status: 'pending', order_sum: '54000', commission: '1620', currency: 'RUB', subid: click.subid }).duplicate === true && q(null, `select count(*) from gimmi_v151_biz.conversions`) === '1');
ok('подтверждение: pending → approved', pb(sec, { external_id: 'a1', status: 'approved', order_sum: '54000', commission: '1620', currency: 'RUB', subid: click.subid }).status === 'approved');
ok('запоздавший «pending» после подтверждения не откатывает статус', pb(sec, { external_id: 'a1', status: 'pending', order_sum: '54000', commission: '1500', currency: 'RUB', subid: click.subid }).status === 'approved');
ok('отмена после подтверждения = возврат (returned)', pb(sec, { external_id: 'a1', status: 'declined', order_sum: '54000', commission: '0', currency: 'RUB', subid: click.subid }).status === 'returned');
pb(sec, { external_id: 'a2', status: 'declined', order_sum: '1000', commission: '30', currency: 'RUB', subid: '' });
ok('конверсии без персональных данных', q(null, `select string_agg(column_name, ',' order by ordinal_position) from information_schema.columns where table_schema = 'gimmi_v151_biz' and table_name = 'conversions'`) === 'id,program_id,external_id,click_id,feed_id,status,order_sum,commission,currency,created_at,updated_at');
const st = J(A, `select public.gimmi_partners_admin_v151('stats', '{"days":30}')`);
const row = st.programs.find(p => p.id === prog);
ok('статистика: переходы и конверсии по программе и статусам, переходы по дням', row.clicks === 1 && row.conversions.returned.n === 1 && row.conversions.declined.n === 1 && st.days_rows[0].clicks === 1 && st.totals.n === 2);
ok('пользователь не читает партнёрские таблицы', /permission denied/.test(err(S, `select count(*) from gimmi_v151_biz.conversions`)));
by(S, `insert into public.offers(request_id, seller_id, price, description) values ('${W2}', '${S}', 59000, 'Есть в наличии')`);
ok('появилось предложение продавца — блок показывается свёрнутым (has_offers)', J(B, `select public.gimi_shops_for_v148('${W2}', false)`).has_offers === true);
psql(`delete from gimi_v148_private.state; delete from gimi_v148_private.picks;`); q(null, `select gimi_v148_private.match(300)`);
ok('желание с предложением продавца в новый подбор не попадает', picks(W2) === '');
ok('выключатель площадки по-прежнему управляет показом (по умолчанию false)', q(null, `select column_default from information_schema.columns where table_schema = 'gimi_v148_private' and table_name = 'settings' and column_name = 'enabled'`) === 'false');

/* ======================= Откат ======================= */
psql(`select 1`);
file(join(root, 'supabase/rollback/20270107128000_gimmi_biz_v151_rollback.sql'));
ok('откат: схема, функции, триггеры и новые колонки v148 удалены, секреты Vault подчищены', q(null, `select count(*) from pg_namespace where nspname = 'gimmi_v151_biz'`) === '0'
  && q(null, `select count(*) from pg_proc where proname like 'gimmi_biz_%' or proname like 'gimmi_partners_%'`) === '0'
  && q(null, `select count(*) from pg_trigger where tgname like 'gimmi_biz_%'`) === '0'
  && q(null, `select count(*) from information_schema.columns where table_schema = 'gimi_v148_private' and column_name in ('wait_hours','program_id','csv_map','token','stock')`) === '0');
ok('откат: функции v148 работают как раньше (подбор, показ)', q(null, `select gimi_v148_private.match(10) >= 0`) === 't' && J(B, `select public.gimi_shops_for_v148('${W2}', false)`).show === false);
file(join(root, 'supabase/migrations/20270107128000_gimmi_biz_v151.sql'));
ok('миграция применяется повторно после отката', q(null, `select count(*) from gimmi_v151_biz.providers`) === '4');
execFileSync('psql', ['-X', '-q', '-d', 'postgres', '-c', `drop database ${DB}`], { env });
console.log(`\nИтого: ${pass} пройдено, ${fail} не пройдено`);
process.exit(fail ? 1 : 0);
