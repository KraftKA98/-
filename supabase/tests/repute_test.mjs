// Новый аудит, п. 518: отзывы продавца с другой площадки — заявка, код, ручная проверка модератором, строка на 90 дней.
// Каждый отказ: запрещённое действие, точный текст, в базе ничего не изменилось, то же действие без нарушения проходит.
//   STAND_DB=<стенд> node supabase/tests/repute_test.mjs
import { q, admin, run, mkUser } from './roles_v116_lib.mjs';
let passed = 0, failed = 0; const fails = [];
const check = (name, ok, detail = '') => { if (ok) { passed++; console.log('  ok  ' + name); } else { failed++; fails.push(name); console.log('FAIL  ' + name + ' — ' + JSON.stringify(detail).slice(0, 600)); } };
const refused = (r, text) => !r.ok && (r.err || '').includes(text);
const rp = (uid, act, data = {}) => run(uid, `select public.gimmi_repute(${q(act)}, ${q(JSON.stringify(data))}::jsonb)`);
const json = r => { try { return JSON.parse(r.out); } catch { return null; } };
const snap = () => admin(`select (select count(*) || ':' || coalesce(md5(string_agg(c::text, ',' order by user_id)), '') from gimmi_repute.claims c) || '|' || (select count(*) from public.notifications)`);
const flag = on => admin(`update gimmi_v156_private.flags set enabled = ${on} where key = 'outside_reviews'`);
// Уровень доверия ГИММИ считает gimmi_v151_trust.compute: чужая оценка в него входить не должна.
const trust = uid => admin(`select (c->>'level') || '|' || coalesce(c->>'score', '-') || '|' || (select string_agg((f->>'key') || '=' || (f->>'points'), ',' order by f->>'key') from jsonb_array_elements(c->'factors') f) from (select gimmi_v151_trust.compute(${q(uid)}) c) x`);

const S = mkUser('seller'), B = mkUser('buyer'), M = mkUser('moderator'), S2 = mkUser('seller2');
admin(`insert into public.hochu_admins (user_id) values (${q(M)})`);
const URL = 'https://www.avito.ru/user/abc123/profile';

console.log('0. Переключатель выключен');
{
  const was = snap(), r = rp(S, 'claim', { url: URL });
  check('выключено: заявку подать нельзя, состояние и строки — «выключено»', admin(`select enabled from gimmi_v156_private.flags where key = 'outside_reviews'`) === 'f'
    && refused(r, 'Отзывы с другой площадки пока выключены') && snap() === was && json(rp(S, 'mine'))?.off === true && json(rp(B, 'lines', { ids: [S] }))?.off === true, r);
  flag(true);
}

console.log('1. Заявка продавца');
const before = trust(S);
{
  const rights = admin(`select has_function_privilege('anon', 'public.gimmi_repute(text, jsonb)', 'execute') || ':' || has_table_privilege('authenticated', 'gimmi_repute.claims', 'select')`);
  check('права: функция — только вошедшим, таблица закрыта', rights === 'false:false', rights);
  check('заявки нет — состояние «нет»', json(rp(S, 'mine'))?.status === 'none');
  let was = snap();
  for (const bad of ['http://www.avito.ru/user/abc', 'https://avito.ru.evil.site/user/abc', 'https://example.com/shop', 'avito', 'https://www.avito.ru/user/a b']) {
    const r = rp(S, 'claim', { url: bad });
    check('отказ: ссылка не на страницу площадки из списка — ' + bad, refused(r, 'Нужна ссылка на твою страницу продавца: Авито, Юла, Озон, Wildberries, Яндекс Маркет или ВКонтакте') && snap() === was, r);
  }
  const r = rp(S, 'claim', { url: URL }), c = json(r);
  check('ссылка на Авито принята: площадка определена, выдан код', r.ok && c?.status === 'pending' && c.platform === 'Авито' && /^ГИММИ-\d{6}$/.test(c.code), r);
  check('продавец видит свой код, покупатель строки ещё не видит', json(rp(S, 'mine'))?.code === c.code && JSON.stringify(json(rp(B, 'lines', { ids: [S] }))?.items) === '{}');
}
const code = admin(`select code from gimmi_repute.claims where user_id = ${q(S)}`);

console.log('2. Проверка модератором');
{
  let was = snap();
  let r = rp(B, 'queue');
  check('отказ: очередь — не модератору', refused(r, 'Проверять отзывы с другой площадки может только модератор'), r);
  r = rp(B, 'verify', { user_id: S, code, since_year: 2019, rating: 4.8, reviews: 132 });
  check('отказ: подтверждает не модератор', refused(r, 'Проверять отзывы с другой площадки может только модератор') && snap() === was, r);
  r = rp(S, 'verify', { user_id: S, code, since_year: 2019, rating: 5, reviews: 999 });
  check('отказ: продавец сам себя не подтверждает', refused(r, 'Проверять отзывы с другой площадки может только модератор') && snap() === was, r);
  const queue = json(rp(M, 'queue'))?.items || [];
  check('модератор видит заявку: кто, ссылка, площадка — без кода', queue.length === 1 && queue[0].user_id === S && queue[0].url === URL && queue[0].platform === 'Авито' && !('code' in queue[0]), queue);
  r = rp(M, 'verify', { user_id: S, since_year: 2019, rating: 4.8, reviews: 132 });
  check('отказ: без кода модератор подтвердить не может', refused(r, 'Код не совпадает. Подтвердить можно только код, который виден на странице продавца') && snap() === was, r);
  r = rp(M, 'verify', { user_id: S, code: 'ГИММИ-000000x', since_year: 2019, rating: 4.8, reviews: 132 });
  check('отказ: неверный код', refused(r, 'Код не совпадает. Подтвердить можно только код, который виден на странице продавца') && snap() === was, r);
  r = rp(M, 'verify', { user_id: S2, code, since_year: 2019, rating: 4.8, reviews: 132 });
  check('отказ: у продавца нет заявки', refused(r, 'Заявки на проверку у этого продавца нет') && snap() === was, r);
  r = rp(M, 'verify', { user_id: S, code, since_year: 1990, rating: 4.8, reviews: 132 });
  check('отказ: год', refused(r, 'Год — от 2000 до текущего') && snap() === was, r);
  r = rp(M, 'verify', { user_id: S, code, since_year: 2019, rating: 5.5, reviews: 132 });
  check('отказ: оценка', refused(r, 'Оценка — от 1 до 5') && snap() === was, r);
  r = rp(M, 'verify', { user_id: S, code, since_year: 2019, rating: 4.8, reviews: 0 });
  check('отказ: число отзывов', refused(r, 'Число отзывов — целое больше нуля') && snap() === was, r);
  r = rp(M, 'verify', { user_id: S, code, since_year: 'давно', rating: 4.8, reviews: 132 });
  check('отказ: не числа', refused(r, 'Год, оценка и число отзывов — числа') && snap() === was, r);
  r = rp(M, 'nope');
  check('отказ: неизвестное действие', refused(r, 'Неизвестное действие') && snap() === was, r);
  r = rp(M, 'verify', { user_id: S, code: code.toLowerCase(), since_year: 2019, rating: '4,8', reviews: 132 });
  check('с кодом и числами модератор подтверждает', r.ok && json(r)?.status === 'verified', r);
  check('продавцу — уведомление, очередь пуста', admin(`select count(*) from public.notifications where recipient_id = ${q(S)} and title = 'Отзывы с другой площадки подтверждены'`) === '1' && json(rp(M, 'queue'))?.items.length === 0);
  was = snap();
  r = rp(M, 'verify', { user_id: S, code, since_year: 2019, rating: 4.8, reviews: 132 });
  check('отказ: повторное подтверждение без новой заявки', refused(r, 'Заявки на проверку у этого продавца нет') && snap() === was, r);
}

console.log('3. Что видит покупатель');
{
  const line = json(rp(B, 'lines', { ids: [S, S2] }))?.items || {};
  check('покупатель видит строку: площадка, год, оценка, отзывы, дата проверки — без ссылки и кода', line[S]?.platform === 'Авито' && line[S].since_year === 2019 && Number(line[S].rating) === 4.8 && line[S].reviews === 132 && !!line[S].checked_at && !('url' in line[S]) && !('code' in line[S]) && !(S2 in line), line);
  check('рейтинг и доверие ГИММИ не изменились', trust(S) === before);
  admin(`update gimmi_repute.claims set checked_at = now() - interval '91 days' where user_id = ${q(S)}`);
  check('через 90 дней строка исчезает, продавцу — «срок истёк»', JSON.stringify(json(rp(B, 'lines', { ids: [S] }))?.items) === '{}' && json(rp(S, 'mine'))?.status === 'expired');
  const again = rp(S, 'claim', { url: 'https://www.avito.ru/user/abc123/profile?x=1' });
  check('новая заявка — новый код, прежние цифры стёрты', again.ok && json(again).code !== code && admin(`select status || ':' || coalesce(rating::text, '') from gimmi_repute.claims where user_id = ${q(S)}`) === 'pending:', again);
  const no = rp(M, 'reject', { user_id: S, note: 'Кода на странице нет' });
  check('модератор отклоняет: продавцу — причина', no.ok && json(rp(S, 'mine'))?.status === 'rejected' && admin(`select body from public.notifications where recipient_id = ${q(S)} and title = 'Отзывы с другой площадки не подтверждены'`).startsWith('Кода на странице нет.'), no);
  const drop = rp(S, 'drop');
  check('продавец убирает заявку', drop.ok && admin(`select count(*) from gimmi_repute.claims where user_id = ${q(S)}`) === '0', drop);
  check('пробелов удаления нет, схема в реестре модулей', admin('select count(*) from gimmi_core.deletion_gaps()') === '0' && admin(`select deletion from gimmi_core.modules where schema_name = 'gimmi_repute'`) === 'cascade');
}
flag(false);
console.log(`\nrepute: пройдено ${passed}, не пройдено ${failed}`);
if (fails.length) { console.log('Не прошли: ' + fails.join(' | ')); process.exitCode = 1; }
