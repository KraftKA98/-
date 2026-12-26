// Новый аудит, п. 529: чеки и фото спора в «Скачать мои данные».
// База стенда решает, чьи файлы попадают в выгрузку (только загруженное самим человеком); список «Мои файлы» собирает
// настоящий код функции (export-core.mjs), хранилище подставное. Возврат попытки — gimmi_export_again, только для службы.
//   STAND_DB=<стенд> node supabase/tests/export_files_v164_test.mjs
import { q, admin, run, mkUser } from './roles_v116_lib.mjs';
import { ownFiles, linkFiles, about, T, WHY, MAX_FILES } from '../functions/gimi-data-export-v144/export-core.mjs';
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 700)); } };
const force = sql => admin(`set session_replication_role = replica; ${sql}`);
const service = sql => { try { return { ok: true, out: admin(`set role service_role; ${sql}`) }; } catch (e) { return { ok: false, err: String(e.stderr || e).replace(/^.*?ERROR:\s*/s, '').split('\n')[0] }; } };
const put = (bucket, name, owner, size = 1000) => force(`insert into storage.objects (bucket_id, name, owner, owner_id, metadata) values (${q(bucket)}, ${q(name)}, ${q(owner)}, ${q(owner)}, ${q(JSON.stringify({ size }))})`);
const exportAs = uid => run(uid, 'select public.gimi_data_export_v144()');
const log = uid => admin(`select coalesce((select extract(epoch from now() - last_at)::int || '|' || total from gimi_v144_private.export_log where user_id = ${q(uid)}), 'нет')`);
const BASE = 'https://stand.invalid';
const okSign = async (bucket, paths) => paths.map(path => ({ path, signedURL: '/object/sign/' + bucket + '/' + path + '?token=t', error: null }));

const me = mkUser('exp-me'), other = mkUser('exp-other'), deal = crypto.randomUUID(), chat = crypto.randomUUID();
console.log('— чей файл, решает база');
put('gimmi-docs-v151', `${deal}/chek-moy.pdf`, me);                       // чек в папке сделки
put('hochu-deal-evidence-v26', `${deal}/${me}/spor-moy.jpg`, me);          // фото спора в папке сделки
put('hochu-chat-files-v30', `${me}/${chat}/chat-moy.jpg`, me);             // фото из чата в личной папке
put('gimmi-docs-v151', `${deal}/chek-chuzhoy.pdf`, other);                 // чек второй стороны той же сделки
put('hochu-deal-evidence-v26', `${deal}/${other}/spor-chuzhoy.jpg`, other);
let r = exportAs(me);
const data = r.ok ? JSON.parse(r.out) : {}, raw = data._files || [];
check('база отдала три файла человека: чек, фото спора и фото из чата', r.ok && raw.length === 3 && ['chek-moy.pdf', 'spor-moy.jpg', 'chat-moy.jpg'].every(n => raw.some(f => f.path.endsWith('/' + n))), r.ok ? raw : r.err);
check('файлов второй стороны сделки в списке нет', !JSON.stringify(raw).includes('chuzhoy') && !JSON.stringify(data).includes(other), raw);
const { files, more } = ownFiles(raw);
let out = await linkFiles(files, okSign, BASE);
check('в «Моих файлах» три рабочие ссылки — и на файлы из папки сделки тоже', out.made === 3 && out.links.length === 3 && !out.down && out.links.every(l => l['ссылка']?.startsWith(BASE + '/storage/v1/object/sign/') && !('почему нет ссылки' in l)) && !more, out);
check('в строке файла — корзина, имя, дата и размер; чужих номеров нет', out.links.every(l => Object.keys(l).join() === 'хранилище,файл,загружен,размер, байт,ссылка' && !l['файл'].includes('/') && l['размер, байт'] === 1000) && !JSON.stringify(out.links).includes(other), out.links);

console.log('— хранилище отвечает не на всё');
const calls = [], logs = [];
const partSign = async (bucket, paths) => { calls.push(bucket); if (bucket === 'gimmi-docs-v151') throw new Error('storage_503'); return okSign(bucket, paths); };
out = await linkFiles(files, partSign, BASE, (bucket, count, why) => logs.push([bucket, count, why].join(' ')));
const receipt = out.links.find(l => l['файл'] === 'chek-moy.pdf');
check('одна корзина не ответила: у её файла написана причина, остальные ссылки на месте', out.made === 2 && !out.down && receipt['ссылка'] === null && receipt['почему нет ссылки'] === WHY.store && WHY.store === 'Хранилище не ответило, ссылку сделать не удалось. Запроси выгрузку ещё раз позже.', out.links);
check('перед отказом была вторая попытка; в журнале — корзина, число файлов и код, без имён файлов', calls.filter(b => b === 'gimmi-docs-v151').length === 2 && logs.join() === 'gimmi-docs-v151 1 storage_503', [calls, logs]);
let n = 0;
out = await linkFiles(files, async (bucket, paths) => { if (n++ === 0) throw new Error('storage_502'); return okSign(bucket, paths); }, BASE);
check('первая попытка сорвалась, вторая прошла — все ссылки есть', out.made === 3 && !out.down, out);
out = await linkFiles(files, async (bucket, paths) => paths.map(path => path.includes('spor') ? { path, signedURL: null, error: 'Object not found' } : { path, signedURL: '/object/sign/x?token=t' }), BASE);
check('хранилище не нашло один файл: причина «Файл не найден в хранилище.»', out.made === 2 && out.links.find(l => l['файл'] === 'spor-moy.jpg')['почему нет ссылки'] === 'Файл не найден в хранилище.', out.links);
out = await linkFiles(files, async () => { throw new Error('storage_503'); }, BASE);
check('хранилище не ответило совсем: ни одной ссылки, признак «повторить»', out.made === 0 && out.down === true && out.links.length === 3 && out.links.every(l => l['почему нет ссылки'] === WHY.store), out);
out = await linkFiles([], okSign, BASE);
check('файлов нет: пустой список — это не сбой', out.links.length === 0 && out.down === false);

console.log('— возврат попытки');
r = exportAs(me);
check('вторая выгрузка раньше 10 минут — отказ, как и раньше', !r.ok && r.err === 'Выгрузку можно запрашивать не чаще одного раза в 10 минут. Попробуй чуть позже.', r);
const before = log(me);
for (const [who, uid] of [['человек', me], ['гость', null]]) {
  r = run(uid, `select public.gimmi_export_again(${q(me)})`);
  check(`${who} вернуть себе попытку не может: нет права на функцию, журнал не изменился`, !r.ok && /permission denied for function gimmi_export_again/.test(r.err) && log(me).split('|')[1] === before.split('|')[1] && Number(log(me).split('|')[0]) < 60, [r, log(me)]);
}
r = service(`select public.gimmi_export_again(${q(other)})`);
check('служба: у того, кто выгрузку не запрашивал, возвращать нечего', r.ok && r.out === 'f' && log(other) === 'нет', r);
r = service(`select public.gimmi_export_again(${q(me)})`);
check('служба вернула попытку: счётчик выгрузок уменьшен, ждать 10 минут не нужно', r.ok && r.out === 't' && log(me).split('|')[1] === String(Number(before.split('|')[1]) - 1) && Number(log(me).split('|')[0]) >= 600, [r, before, log(me)]);
r = exportAs(me);
check('после возврата выгрузка проходит сразу', r.ok && JSON.parse(r.out)._files.length === 3, r.ok ? '' : r.err);
admin(`update gimi_v144_private.export_log set last_at = now() - interval '3 minutes' where user_id = ${q(me)}`);
r = service(`select public.gimmi_export_again(${q(me)})`);
check('попытка старше двух минут не возвращается', r.ok && r.out === 'f' && Number(log(me).split('|')[0]) < 600, [r, log(me)]);

console.log('— больше 500 файлов');
force(`insert into storage.objects (bucket_id, name, owner, owner_id, created_at) select 'hochu-request-images', ${q(me)} || '/many-' || g || '.jpg', ${q(me)}::uuid, ${q(me)}, now() - g * interval '1 minute' from generate_series(1, 510) g`);
admin(`update gimi_v144_private.export_log set last_at = now() - interval '11 minutes' where user_id = ${q(me)}`);
r = exportAs(me);
const many = r.ok ? JSON.parse(r.out)._files : [], cut = ownFiles(many);
check('база отдаёт на один файл больше предела, функция берёт 500 последних и знает, что их больше', many.length === 501 && cut.files.length === MAX_FILES && cut.more === true && cut.files.some(f => f.path.endsWith('chek-moy.pdf')), [many.length, cut.files.length, cut.more]);
const note = about(new Date('2027-01-26T10:00:00Z'), true), plain = about(new Date(), false);
check('в «чего здесь нет» сказано про 500 файлов и про файлы второй стороны', /У тебя больше 500 файлов: в разделе «Мои файлы» — последние 500\. Остальные можно получить по запросу в поддержку\./.test(note['чего здесь нет']) && /файлов, которые загрузил не ты/.test(plain['чего здесь нет']) && !/больше 500/.test(plain['чего здесь нет']), note['чего здесь нет']);
check('ровно 500 файлов — без приписки', ownFiles(many.slice(0, 500)).more === false);
check('строки не того вида отброшены: без корзины, с «..» в пути, не строки', ownFiles([{ bucket: 'ok-bucket', path: 'a/b.jpg' }, { bucket: 'ok-bucket', path: 'a/../b.jpg' }, { path: 'x' }, { bucket: 'BAD BUCKET', path: 'x' }, null, 'x']).files.length === 1);
const texts = JSON.stringify([note, T, WHY]);
check('тексты функции — на «ты»', !/\b[Вв]ы\b|[Вв]аш|йте\b|[Вв]ам\b|[Вв]ас\b/.test(texts) && T.expired === 'Сессия истекла. Войди заново.' && /ждать 10 минут не нужно/.test(T.filesRetry), texts.match(/\b[Вв]ы\b|[Вв]аш\S*|\S+йте\b/g));

console.log(`\nИтого: ${passed} пройдено, ${failed} не пройдено`);
process.exit(failed ? 1 : 0);
