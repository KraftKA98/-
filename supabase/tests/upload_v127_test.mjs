// Серверные проверки v127 на закрытом стенде. Новой серверной части у v127 нет: проверяются действующие гарантии,
// на которые опирается страница (политики хранилища, привязка файла к сообщению, защита от дублей, очистка).
// Все обращения — напрямую, в обход интерфейса, от имени роли, как это делает PostgREST и хранилище.
// Запуск: STAND_DB=gimi_v127 node supabase/tests/upload_v127_test.mjs
// Роли: отправитель, собеседник, посторонний, гость, ограниченный собеседник, заблокированная пара.
import { execFile, execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
const env = { ...process.env, PGHOST: '127.0.0.1', PGPORT: '54329', PGUSER: 'postgres', PGDATABASE: process.env.STAND_DB || 'gimi_v127' };
const q = text => "'" + String(text).replace(/'/g, "''") + "'";
const args = sql => ['-X', '-At', '-q', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose', '-c', sql];
const admin = sql => execFileSync('psql', args(sql), { env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const as = uid => uid ? `set role authenticated; select set_config('request.jwt.claims', ${q(JSON.stringify({ sub: uid, role: 'authenticated' }))}, false);` : `set role anon; select set_config('request.jwt.claims', '{"role":"anon"}', false);`;
const fail = e => { const m = String(e.stderr || e).match(/ERROR:\s+([0-9A-Z]{5}):\s*([^\n]*)/); return { error: m ? m[2] : String(e.stderr || e).slice(0, 300), code: m ? m[1] : 'XX000' }; };
const parse = out => { const last = out.split('\n').filter(Boolean).pop(); try { return JSON.parse(last); } catch { return last; } };
const run = (uid, sql) => { try { return parse(admin(`${as(uid)} ${sql};`)); } catch (e) { return fail(e); } };
const together = calls => Promise.all(calls.map(([uid, sql]) => new Promise(resolve => execFile('psql', args(`${as(uid)} select pg_sleep(0.15); ${sql};`), { env, encoding: 'utf8' }, (error, stdout, stderr) => resolve(error ? fail({ stderr }) : parse(stdout.trim()))))));
const J = value => q(JSON.stringify(value)) + '::jsonb';
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { if (ok) { passed += 1; console.log('  ok  ' + name); } else { failed += 1; console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 900)); } };
const section = name => console.log('\n— ' + name);
const calm = () => admin('truncate gimi_launch_private.rate_windows; delete from public.hochu_rate_events_v15'); /* только стенд */
const num = sql => Number(admin(sql));
const stamp = Date.now() + '-' + Math.random().toString(36).slice(2, 7);
const user = name => { const id = admin(`insert into auth.users (email) values (${q('v127-' + name + '-' + stamp + '@test.local')}) returning id`); admin(`insert into public.profiles (id, display_name, city) values (${q(id)}, ${q('Тест ' + name)}, 'Екатеринбург') on conflict (id) do nothing`); return id; };
const FILES = 'hochu-chat-files-v30', VOICE = 'hochu-voice-v55';
const MIME = { pdf: 'application/pdf', png: 'image/png', webm: 'audio/webm' };
/* Запись объекта так, как её делает хранилище: от имени пользователя, под политиками доступа. */
const upload = (uid, bucket, name, { size = 2048, mime } = {}) => run(uid, `insert into storage.objects (bucket_id, name, owner, metadata) values (${q(bucket)}, ${q(name)}, ${uid ? q(uid) : 'null'}, ${J({ size, mimetype: mime || MIME[name.split('.').pop()] || 'application/octet-stream' })})`);
const uploaded = r => !r?.code;
const sees = (uid, bucket, name) => Number(run(uid, `select count(*) from storage.objects where bucket_id = ${q(bucket)} and name = ${q(name)}`));
const removes = (uid, bucket, name) => Number(run(uid, `with d as (delete from storage.objects where bucket_id = ${q(bucket)} and name = ${q(name)} returning 1) select count(*) from d`));
const exists = (bucket, name) => num(`select count(*) from storage.objects where bucket_id = ${q(bucket)} and name = ${q(name)}`);
const comfortSql = data => `select public.hochu_comfort_v54('send', ${J(data)})`;
const comfort = (uid, data) => run(uid, comfortSql(data));
const serviceSql = (action, data) => `select public.hochu_service_v30(${q(action)}, ${J(data)})`;
const service = (uid, action, data = {}) => run(uid, serviceSql(action, data));
const tradeSql = data => `select public.hochu_trade_v55('voice_send', ${J(data)})`;
const trade = (uid, data) => run(uid, tradeSql(data));
const msgs = chat => num(`select count(*) from public.hochu_direct_messages_v237 where chat_id = ${q(chat)}`);
const links = chat => num(`select count(*) from hochu_service_private.chat_files where chat_id = ${q(chat)}`);
const denied = r => r?.code === '42501';

calm();
const A = user('sender'), B = user('peer'), C = user('outsider'), D = user('other');
const chat = run(A, `select public.hochu_direct_chat_open_v237(${q(B)})`), chatCD = run(C, `select public.hochu_direct_chat_open_v237(${q(D)})`);
const file = (owner, c, ext = 'pdf') => `${owner}/${c}/${randomUUID()}.${ext}`;

section('Загрузка файла в хранилище: кто и куда может писать');
const p1 = file(A, chat);
check('участник чата загружает файл в свою папку этого чата', uploaded(upload(A, FILES, p1)) && exists(FILES, p1) === 1);
check('посторонний не может загрузить файл в чужой чат (своя папка, чужой чат)', denied(upload(C, FILES, file(C, chat))));
check('посторонний не может загрузить файл в папку другого пользователя', denied(upload(C, FILES, file(A, chat))));
check('собеседник не может загрузить файл в папку отправителя', denied(upload(B, FILES, file(A, chat))));
check('гость не может загрузить файл', denied(upload(null, FILES, file(A, chat))));
check('путь с неподдерживаемым расширением отклоняется политикой', denied(upload(A, FILES, file(A, chat, 'exe'))));
check('путь вне схемы «пользователь/чат/файл» отклоняется', denied(upload(A, FILES, `${A}/${randomUUID()}.pdf`)));

section('Чтение и удаление напрямую: чужие файлы закрыты');
check('отправитель видит свой ещё не отправленный файл', sees(A, FILES, p1) === 1);
check('собеседник НЕ видит файл, пока он не привязан к сообщению', sees(B, FILES, p1) === 0);
check('посторонний и гость не видят файл', sees(C, FILES, p1) === 0 && sees(null, FILES, p1) === 0);
check('собеседник и посторонний не могут удалить чужой неотправленный файл', removes(B, FILES, p1) === 0 && removes(C, FILES, p1) === 0 && exists(FILES, p1) === 1);
check('список неотправленных файлов — только свои', JSON.stringify(service(A, 'file_orphans')) === JSON.stringify([p1]) && JSON.stringify(service(B, 'file_orphans')) === '[]' && JSON.stringify(service(C, 'file_orphans')) === '[]', [service(A, 'file_orphans'), service(C, 'file_orphans')]);

section('Привязка файла к сообщению: права и защита от дублей');
check('посторонний не может привязать чужой файл к сообщению', denied(comfort(C, { kind: 'direct', context_id: chat, body: 'чужое', reply_id: null, token: randomUUID(), path: p1, name: 'Договор.pdf' })) && msgs(chat) === 0);
check('собеседник не может отправить файл отправителя от своего имени', denied(comfort(B, { kind: 'direct', context_id: chat, body: 'не моё', reply_id: null, token: randomUUID(), path: p1, name: 'Договор.pdf' })) && msgs(chat) === 0);
check('файл нельзя привязать к другому чату', denied(comfort(A, { kind: 'direct', context_id: chatCD, body: 'не туда', reply_id: null, token: randomUUID(), path: p1, name: 'Договор.pdf' })));
check('в переписке по предложению файлы по-прежнему не принимаются сервером', /Вложения отправляются через личный чат|недоступ/i.test(comfort(A, { kind: 'offer', context_id: randomUUID(), body: 'файл', reply_id: null, token: randomUUID(), path: p1, name: 'Договор.pdf' }).error || ''));
const ghost = comfort(A, { kind: 'direct', context_id: chat, body: 'нет файла', reply_id: null, token: randomUUID(), path: file(A, chat), name: 'Нет.pdf' });
check('сообщение с незагруженным файлом не сохраняется', /Файл отсутствует/.test(ghost.error || '') && msgs(chat) === 0, ghost);
const token = randomUUID(), payload = { kind: 'direct', context_id: chat, body: 'Договор во вложении', reply_id: null, token, path: p1, name: 'Договор.pdf' };
const first = comfort(A, payload);
check('отправитель сохраняет сообщение с файлом', !!first?.id && msgs(chat) === 1 && links(chat) === 1, first);
const again = comfort(A, payload);
check('повтор того же запроса (потерянный ответ) возвращает то же сообщение без дублей', again?.id === first.id && msgs(chat) === 1 && links(chat) === 1, again);
const other = comfort(A, { ...payload, token: randomUUID() });
check('повтор с новым ключом запроса для того же файла не создаёт второе сообщение и вторую связь', other?.id === first.id && msgs(chat) === 1 && links(chat) === 1, other);
check('тот же ключ запроса с другим содержимым отклоняется', /уже отправлен с другим содержимым/.test(comfort(A, { ...payload, body: 'Другой текст' }).error || ''));
calm();
const p2 = file(A, chat, 'png'); upload(A, FILES, p2);
const t2 = randomUUID(), racePayload = { kind: 'direct', context_id: chat, body: 'Фото', reply_id: null, token: t2, path: p2, name: 'Фото.png' };
const race = await together([[A, comfortSql(racePayload)], [A, comfortSql(racePayload)], [A, comfortSql({ ...racePayload, token: randomUUID() })]]);
check('одновременные отправки одного файла (двойное нажатие, две вкладки) дают одно сообщение и одну связь', msgs(chat) === 2 && links(chat) === 2 && new Set(race.filter(r => r?.id).map(r => r.id)).size === 1, race);
check('повторная загрузка по пути уже отправленного файла отклоняется', denied(upload(A, FILES, p1)));

section('После сохранения сообщения: доступ собеседника и защита связанного файла');
check('собеседник видит файл сохранённого сообщения', sees(B, FILES, p1) === 1);
check('посторонний и гость по-прежнему не видят файл', sees(C, FILES, p1) === 0 && sees(null, FILES, p1) === 0);
check('посторонний не получает список файлов чужого чата', denied(service(C, 'chat_files', { chat_id: chat, message_ids: [first.id] })));
check('участник получает сведения о файле сообщения', service(B, 'chat_files', { chat_id: chat, message_ids: [first.id] })?.[0]?.path === p1);
check('файл сохранённого сообщения не может удалить никто: ни отправитель, ни собеседник, ни посторонний', removes(A, FILES, p1) === 0 && removes(B, FILES, p1) === 0 && removes(C, FILES, p1) === 0 && exists(FILES, p1) === 1);
check('связанный файл не числится неотправленным', JSON.stringify(service(A, 'file_orphans')) === '[]', service(A, 'file_orphans'));
const p3 = file(A, chat); calm(); upload(A, FILES, p3);
check('неотправленный файл удаляет только владелец; связанные при этом не затронуты', removes(A, FILES, p3) === 1 && exists(FILES, p3) === 0 && exists(FILES, p1) === 1 && exists(FILES, p2) === 1 && links(chat) === 2);

section('Размер, тип и частота');
calm();
const big = file(A, chat); upload(A, FILES, big, { size: 10485761 });
check('файл больше 10 МБ не привязывается к сообщению', /слишком большой|неподдерживаемый/.test(comfort(A, { kind: 'direct', context_id: chat, body: 'большой', reply_id: null, token: randomUUID(), path: big, name: 'Большой.pdf' }).error || '') && msgs(chat) === 2);
const fake = file(A, chat); upload(A, FILES, fake, { mime: 'text/html' });
check('файл с типом, не совпадающим с расширением, не привязывается к сообщению', /неподдерживаемый тип/.test(comfort(A, { kind: 'direct', context_id: chat, body: 'подмена', reply_id: null, token: randomUUID(), path: fake, name: 'Страница.pdf' }).error || '') && msgs(chat) === 2);
const named = file(A, chat); upload(A, FILES, named);
check('имя файла с косой чертой отклоняется', /Некорректное имя файла/.test(comfort(A, { kind: 'direct', context_id: chat, body: 'имя', reply_id: null, token: randomUUID(), path: named, name: '../secret.pdf' }).error || '') && msgs(chat) === 2);
removes(A, FILES, big); removes(A, FILES, fake); removes(A, FILES, named);
check('настройки хранилища: закрытое, до 10 МБ, только разрешённые типы', admin(`select public::text || '|' || file_size_limit || '|' || array_length(allowed_mime_types, 1) from storage.buckets where id = ${q(FILES)}`) === 'false|10485760|7');
calm();
// Новый аудит, п. 583: частота считается по уже сохранённым файлам человека за последнюю минуту (30) и час (200),
// а не по счётчику пробной вставки, которую хранилище отменяет. Прежние файлы теста отодвигаем на 10 минут назад.
admin(`update storage.objects set created_at = now() - interval '10 minutes' where owner = ${q(A)}`);
let accepted = 0, refused = null;
for (let i = 0; i < 32; i++) { const r = upload(A, FILES, file(A, chat)); if (uploaded(r)) accepted++; else { refused = r; break; } }
check('ограничение частоты: не больше 30 загрузок в минуту, тридцать первая отклоняется', accepted === 30 && /Слишком много файлов подряд/.test(refused?.error || ''), [accepted, refused]);
admin(`update storage.objects set created_at = now() - interval '10 minutes' where owner = ${q(A)}`);
check('через минуту загрузка снова принимается', uploaded(upload(A, FILES, file(A, chat))));
admin(`update storage.objects set created_at = now() - interval '2 days' where owner = ${q(A)}`); /* дальше тест не должен упираться в предел на сутки (п. 584) */
calm();
for (const name of service(A, 'file_orphans')) removes(A, FILES, name);
check('очистка неотправленных файлов не тронула отправленные', exists(FILES, p1) === 1 && exists(FILES, p2) === 1 && links(chat) === 2 && JSON.stringify(service(A, 'file_orphans')) === '[]');

section('Потеря доступа: ограничение собеседника, блокировка пары, удаляемый аккаунт');
calm();
admin(`insert into public.hochu_suspensions (user_id, reason) values (${q(B)}, 'стенд v127: ограничение')`);
const p4 = file(A, chat);
check('если собеседник ограничен, файл в чат не загружается', denied(upload(A, FILES, p4)));
admin(`delete from public.hochu_suspensions where user_id = ${q(B)}`);
admin(`insert into hochu_workspace_private.blocks (owner_id, other_id) values (${q(B)}, ${q(A)})`);
check('если собеседник заблокировал отправителя, файл не загружается', denied(upload(A, FILES, p4)));
check('и ранее загруженный файл не привязывается к сообщению', (() => { admin(`delete from hochu_workspace_private.blocks where owner_id = ${q(B)}`); upload(A, FILES, p4); admin(`insert into hochu_workspace_private.blocks (owner_id, other_id) values (${q(B)}, ${q(A)})`); return denied(comfort(A, { kind: 'direct', context_id: chat, body: 'после блокировки', reply_id: null, token: randomUUID(), path: p4, name: 'После.pdf' })) && msgs(chat) === 2; })());
/* Действующее поведение сервера (не меняется в v127): пока пара заблокирована, файл этого чата закрыт для всех, включая владельца. */
check('пока действует блокировка, неиспользованный файл закрыт для всех: не читается и не удаляется, чужие не затронуты', sees(A, FILES, p4) === 0 && sees(B, FILES, p4) === 0 && removes(A, FILES, p4) === 0 && exists(FILES, p4) === 1 && exists(FILES, p1) === 1);
admin(`delete from hochu_workspace_private.blocks where owner_id = ${q(B)}`);
check('после снятия блокировки владелец убирает свой неиспользованный файл', removes(A, FILES, p4) === 1 && exists(FILES, p4) === 0);
admin(`insert into public.hochu_suspensions (user_id, reason) values (${q(A)}, 'стенд v127: ограничение отправителя')`);
check('ограниченный отправитель не загружает и не отправляет', denied(upload(A, FILES, file(A, chat))) && !!comfort(A, { kind: 'direct', context_id: chat, body: 'текст', reply_id: null, token: randomUUID() }).error);
admin(`delete from public.hochu_suspensions where user_id = ${q(A)}`);

section('Голосовые сообщения: личный чат и переписка по предложению');
calm();
const wish = run(A, `insert into public.requests (buyer_id, title, description, category, city, budget) values (${q(A)}, ${q('Велосипед ' + stamp)}, 'Нужен новый', 'Электроника', 'Екатеринбург', 70000) returning id`);
calm();
const offer = run(B, `insert into public.offers (request_id, seller_id, price, description) values (${q(wish)}, ${q(B)}, 65000, 'Новый, гарантия год') returning id`);
calm();
const v1 = `${A}/offer/${offer}/${randomUUID()}.webm`;
check('покупатель загружает запись в переписку по своему предложению', uploaded(upload(A, VOICE, v1)), upload);
check('посторонний не может загрузить запись в чужую переписку', denied(upload(C, VOICE, `${C}/offer/${offer}/${randomUUID()}.webm`)) && denied(upload(C, VOICE, `${A}/offer/${offer}/${randomUUID()}.webm`)));
check('до отправки запись видит только владелец', sees(A, VOICE, v1) === 1 && sees(B, VOICE, v1) === 0 && sees(C, VOICE, v1) === 0 && sees(null, VOICE, v1) === 0);
const vt = randomUUID(), voicePayload = { kind: 'offer', context_id: offer, path: v1, duration_ms: 4000, token: vt, reply_id: null, body: '' };
check('посторонний не может отправить чужую запись', denied(trade(C, voicePayload)) && denied(trade(B, voicePayload)));
const offerMsgs = () => num(`select count(*) from public.messages where offer_id = ${q(offer)}`), voices = () => num(`select count(*) from hochu_trade_private.voices where kind = 'offer' and context_id = ${q(offer)}`);
const sentVoice = trade(A, voicePayload), sentAgain = trade(A, voicePayload);
check('голосовое сохраняется; повтор запроса (потерянный ответ) не создаёт дубль', !!sentVoice?.id && sentAgain?.id === sentVoice.id && offerMsgs() === 1 && voices() === 1, [sentVoice, sentAgain]);
calm();
const v2 = `${A}/offer/${offer}/${randomUUID()}.webm`; upload(A, VOICE, v2);
const vp2 = { kind: 'offer', context_id: offer, path: v2, duration_ms: 3000, token: randomUUID(), reply_id: null, body: '' };
await together([[A, tradeSql(vp2)], [A, tradeSql(vp2)]]);
check('одновременная отправка одной записи даёт одно голосовое сообщение', offerMsgs() === 2 && voices() === 2, [offerMsgs(), voices()]);
check('после отправки запись слышит вторая сторона, посторонний и гость — нет', sees(B, VOICE, v1) === 1 && sees(C, VOICE, v1) === 0 && sees(null, VOICE, v1) === 0);
check('отправленную запись не может удалить никто', removes(A, VOICE, v1) === 0 && removes(B, VOICE, v1) === 0 && removes(C, VOICE, v1) === 0 && exists(VOICE, v1) === 1);
const v3 = `${A}/direct/${chat}/${randomUUID()}.webm`; calm(); upload(A, VOICE, v3);
check('неотправленную запись удаляет только владелец', removes(B, VOICE, v3) === 0 && removes(C, VOICE, v3) === 0 && removes(A, VOICE, v3) === 1);
check('запись длиннее трёх минут не принимается', (() => { const v4 = `${A}/direct/${chat}/${randomUUID()}.webm`; upload(A, VOICE, v4); const r = trade(A, { kind: 'direct', context_id: chat, path: v4, duration_ms: 190000, token: randomUUID(), reply_id: null, body: '' }); removes(A, VOICE, v4); return /до трёх минут/.test(r.error || ''); })());

section('Зависимости v127 в каталоге (те же значения ожидаются на рабочей базе)');
const DEPS = `select string_agg(k || '=' || v, '; ' order by k) from (
 select 'fn:' || n.nspname || '.' || p.proname as k, md5(p.prosrc) as v from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where (n.nspname, p.proname) in (('hochu_service_private','file_access'),('hochu_service_private','api'),('hochu_service_private','chat_access'),('hochu_comfort_private','api'),('hochu_trade_private','voice_access'),('hochu_trade_private','api'),('gimi_launch_private','guard_insert'),('gimi_launch_private','consume'),('public','hochu_direct_send_v237'))
 union all select 'policy:' || policyname, md5(cmd || '|' || coalesce(qual, '') || '|' || coalesce(with_check, '')) from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname in ('service_chat_file_insert','service_chat_file_read','service_chat_file_delete','trade_voice_insert_v55','trade_voice_read_v55','trade_voice_delete_v55','hochu_offer_files_insert','hochu_offer_files_read','hochu_offer_files_delete')
 union all select 'bucket:' || id, public::text || '/' || coalesce(file_size_limit::text, '-') || '/' || coalesce(array_to_string(allowed_mime_types, ','), '-') from storage.buckets where id in ('hochu-chat-files-v30','hochu-voice-v55','hochu-offer-images')
 union all select 'trigger:' || tgname, md5(pg_get_triggerdef(oid)) from pg_trigger where tgrelid = 'storage.objects'::regclass and tgname = 'launch_upload_v62'
 union all select 'unique:' || conname, pg_get_constraintdef(oid) from pg_constraint where conrelid in ('hochu_service_private.chat_files'::regclass, 'hochu_trade_private.voices'::regclass, 'hochu_comfort_private.sends'::regclass) and contype in ('u','p')
) t`;
const deps = admin(DEPS);
check('все зависимости на месте (9 функций, 9 политик, 3 хранилища, триггер частоты, 6 ограничений уникальности)', (deps.match(/fn:/g) || []).length === 9 && (deps.match(/policy:/g) || []).length === 9 && (deps.match(/bucket:/g) || []).length === 3 && (deps.match(/trigger:/g) || []).length === 1 && (deps.match(/unique:/g) || []).length === 6, deps);
console.log('    подпись зависимостей (md5): ' + admin(`select md5(${q(deps)})`));
if (process.env.DEPS) console.log(deps.split('; ').map(line => '      ' + line).join('\n'));

console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
process.exit(failed ? 1 : 0);
