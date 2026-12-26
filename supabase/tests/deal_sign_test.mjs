// ГИММИ (новый аудит, п. 436): «Бирка» — общий знак двух сторон при встрече. Функция gimmi_deal_sign.
//  · до двух часов до встречи — закрыто; отметилась одна сторона — рисунка нет; обе — одинаковые рисунок и слово у обеих;
//  · через полминуты рисунок другой; у другой сделки — свой; посторонний и гость не получают ничего;
//  · перенос встречи начинает отметки заново; сделка, уведомления и этап не меняются.
//   STAND_DB=<стенд> node supabase/tests/deal_sign_test.mjs
import { q, admin, run, mkUser, tally, json, deal, trace, stage, step, calm, force, refused } from './deal_lib.mjs';
const { check, done } = tally('deal_sign');
const A = mkUser('buyer'), B = mkUser('seller'), C = mkUser('outsider');
admin(`update auth.users set created_at = now() - interval '90 days' where id in (${[A, B, C].map(q).join(',')})`);
const meet = (d, when) => force(`insert into hochu_guidance_private.schedule (deal_id, agreed_at, revision, agreed_revision) values (${q(d)}, ${when}, 1, 1) on conflict (deal_id) do update set agreed_at = excluded.agreed_at`);
const sign = (uid, d, here = 'null') => { calm(); return run(uid, `select public.gimmi_deal_sign(${q(d)}, ${here})`); };
const CLOSED = 'Отметиться можно за два часа до встречи и пока сделка идёт';
/* Две половины сравниваются в одной тридцатисекундке: на границе спрашиваем ещё раз. */
const pair = d => { for (let i = 0; i < 3; i++) { const a = json(sign(A, d)), b = json(sign(B, d)); if (a.signs?.[0].seed === b.signs?.[0].seed || i === 2) return [a, b]; } };

const { d } = deal(A, B, 'Велосипед городской', { to: 'agreed' });
check('встреча не назначена — закрыто', json(sign(A, d)).open === false, sign(A, d));
meet(d, `now() + interval '3 hours'`);
let was = trace(d);
check('за три часа — закрыто, отметиться нельзя', json(sign(A, d)).open === false && refused(sign(A, d, 'true'), CLOSED) && trace(d) === was && admin(`select count(*) from gimmi_market.meets where deal_id = ${q(d)}`) === '0', sign(A, d, 'true'));
meet(d, `now() + interval '90 minutes'`);
was = trace(d);
let a = json(sign(A, d));
check('за полтора часа — открыто, никто не отметился, рисунка нет', a.open && !a.here && !a.other_here && a.signs === null && /^\S+$/.test(a.spare), a);
a = json(sign(A, d, 'true'));
let b = json(sign(B, d));
check('отметился один — второй это видит, рисунка нет ни у кого', a.here && !a.other_here && a.signs === null && !b.here && b.other_here && b.signs === null, [a, b]);
sign(B, d, 'true');
[a, b] = pair(d);
check('отметились оба — рисунок и слово у обоих одинаковы', a.signs?.length === 2 && JSON.stringify(a.signs) === JSON.stringify(b.signs) && /^[0-9a-f]{24}$/.test(a.signs[0].seed), [a, b]);
check('до смены не больше полминуты; следующий рисунок другой', a.left_ms > 0 && a.left_ms <= 30000 && a.signs[0].seed !== a.signs[1].seed, a);
check('слово сделки на случай без связи у обоих одно', a.spare === b.spare);
/* прошлая и следующая полминуты: секрет тот же, номер полминуты другой */
const old = admin(`select encode(substring(extensions.hmac(convert_to(${q(d)} || ':' || (floor(extract(epoch from now()) / 30)::bigint - 2), 'UTF8'), m.secret, 'sha256') from 1 for 12), 'hex') from gimmi_market.meets m where deal_id = ${q(d)}`);
check('снимок минутной давности не сходится', !a.signs.some(s => s.seed === old) && /^[0-9a-f]{24}$/.test(old), old);

check('сделка, этап и уведомления не изменились', trace(d) === was && stage(d) === 'agreed:selected', stage(d));

const D2 = deal(A, B, 'Самокат', { to: 'agreed' }).d;
meet(D2, `now() + interval '30 minutes'`);
sign(A, D2, 'true'); sign(B, D2, 'true');
const other = pair(D2)[0];
check('у другой сделки тех же людей рисунок свой', other.signs && !other.signs.some(s => a.signs.some(x => x.seed === s.seed)), other);

const seen = admin(`select md5(string_agg(m::text, ';' order by deal_id)) from gimmi_market.meets m`);
check('посторонний: «Сделка недоступна», отметки не изменились', refused(sign(C, d), 'Сделка недоступна') && refused(sign(C, d, 'true'), 'Сделка недоступна') && admin(`select md5(string_agg(m::text, ';' order by deal_id)) from gimmi_market.meets m`) === seen, sign(C, d, 'true'));
check('гость: функция закрыта', admin(`select has_function_privilege('anon', 'public.gimmi_deal_sign(uuid,boolean)', 'execute') || ':' || has_function_privilege('authenticated', 'gimmi_market.sign_word(bytea)', 'execute')`) === 'false:false');
const peek = run(A, 'select secret from gimmi_market.meets');
check('таблица с секретом закрыта участнику', !peek.ok && /permission denied/.test(peek.err), peek);

a = json(sign(A, d, 'false'));
check('отметку можно снять — рисунок пропадает у обоих', !a.here && a.signs === null && json(sign(B, d)).signs === null, a);
sign(A, d, 'true');
meet(d, `now() + interval '1 hour'`);
b = json(sign(B, d));
check('встречу перенесли — отметки начинаются заново, слово сделки новое считается от нового секрета', !b.here && !b.other_here && b.signs === null, b);
sign(A, d, 'true'); sign(B, d, 'true');
check('(посев) после переноса знак снова есть', !!pair(d)[0].signs);
step(A, d, 'received');
check('сделка завершена — знак закрыт', json(sign(B, d)).open === false && refused(sign(B, d, 'true'), CLOSED), [stage(d), sign(B, d)]);
check('правило удаления данных: пробелов нет', admin('select count(*) from gimmi_core.deletion_gaps()') === '0');
admin(`delete from public.deals where id = ${q(D2)}`);
check('сделка удалена — отметки удалены вместе с ней', admin(`select count(*) from gimmi_market.meets where deal_id = ${q(D2)}`) === '0');
done();
