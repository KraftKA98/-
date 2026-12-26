// Новый аудит, п. 477: блокировка посреди сделки — причина названа, отмена работает, после снятия блокировки сделка продолжается.
//   STAND_DB=<стенд> node supabase/tests/deal_contact_test.mjs
import { q, admin, run, mkUser, tally, refused, json, elder, space, view, step, stage, trace, deal, calm } from './deal_lib.mjs';
const { check, done } = tally('deal_contact');
const A = mkUser('buyer'), B = mkUser('seller'), X = mkUser('outsider');
elder(A, B, X);
const block = (uid, other, on = true) => space(uid, 'block_set', { user_id: other, blocked: on });
const chat = (uid, o) => run(uid, `select public.gimmi_chat_closed(${q(o)})`);
const say = (uid, o, body = 'Когда сможешь отправить?') => { calm(); return run(uid, `insert into public.messages (offer_id, sender_id, body) values (${q(o)}, ${q(uid)}, ${q(body)}) returning id`); };
const dates = (uid, d, action = 'get', more = {}) => { calm(); return run(uid, `select public.hochu_guidance_v32(${q(action)}, ${q(JSON.stringify({ deal_id: d, ...more }))}::jsonb)`); };
const NO = 'Взаимодействие с этим пользователем ограничено';

console.log('1. Блокировка на каждом этапе');
const STAGES = [['selected', []], ['agreed', [[A, 'agree'], [B, 'agree']]], ['ready', [[A, 'agree'], [B, 'agree'], [B, 'ready']]], ['shipped', [[A, 'agree'], [B, 'agree'], [B, 'shipped']]]];
for (const [name, steps] of STAGES) {
  const x = deal(A, B, 'Ищу плед ' + name); for (const [who, s] of steps) step(who, x.d, s);
  say(A, x.o); block(B, A);
  const a = view(A, x.d), b = view(B, x.d);
  check(`${name}: сделка открывается обеим сторонам, причина названа`, a.contact === 'other' && b.contact === 'me' && a.stage === name, [a.contact, b.contact, a.stage]);
  check(`${name}: в чате — то же, свои сообщения читаются`, chat(A, x.o).out === 'other' && chat(B, x.o).out === 'me' && run(A, `select count(*) from public.messages where offer_id = ${q(x.o)}`).out === '1');
  check(`${name}: дату не предлагаем`, json(dates(A, x.d)).active === false);
  let before = trace(x.d), r = say(A, x.o);
  check(`${name}: написать нельзя, ничего не записано`, refused(r, NO) && trace(x.d) === before, r);
  r = dates(A, x.d, 'propose', { at: new Date(Date.now() + 864e5).toISOString(), revision: 0, note: '' });
  check(`${name}: согласовать дату нельзя`, refused(r, 'Согласование недоступно') && trace(x.d) === before, r);
  block(B, A, false);
  check(`${name}: блокировку сняли — общение и дата снова есть`, view(A, x.d).contact === null && chat(A, x.o).out === '' && json(dates(A, x.d)).active === true && say(A, x.o).ok);
  if (name === 'shipped') check('после снятия сделка продолжается и завершается', step(A, x.d, 'received').ok && stage(x.d) === 'completed:completed');
  else {
    block(B, A);
    r = step(A, x.d, 'cancel', { reason: 'Продавец закрыл общение' });
    check(`${name}: отмена при закрытом общении работает`, r.ok && stage(x.d) === 'cancelled:cancelled' && json(r).contact === 'other', r);
    block(B, A, false);
  }
}

console.log('2. Кто закрыл');
const two = deal(A, B, 'Ищу вазу', { to: 'shipped' });
block(A, B); block(B, A);
check('закрыли оба — каждому сначала своё: его можно снять', view(A, two.d).contact === 'me' && view(B, two.d).contact === 'me');
block(A, B, false);
check('своё снято — остаётся чужое', view(A, two.d).contact === 'other');
check('«Получил» при закрытом общении работает', step(A, two.d, 'received').ok && stage(two.d) === 'completed:completed');
block(B, A, false);
const three = deal(A, B, 'Ищу торшер', { to: 'agreed' });
admin(`insert into hochu_deletion_private.markers (user_id) values (${q(B)})`);
check('вторая сторона удаляет аккаунт — сказано отдельно', view(A, three.d).contact === 'gone' && chat(A, three.o).out === 'gone', view(A, three.d).contact);
admin(`delete from hochu_deletion_private.markers where user_id = ${q(B)}`);

console.log('3. Ранние сообщения и права');
const id = say(A, three.o, 'Первое сообщение').out.split('\n')[0]; block(B, A);
const older = (uid, kind, x) => { calm(); return run(uid, `select public.hochu_chat_tools_v37('older', ${q(JSON.stringify({ kind, id: x, before_id: id }))}::jsonb)`); };
check('ранние сообщения своей переписки читаются', json(older(A, 'offer', three.o)).more === false, older(A, 'offer', three.o));
const metas = (uid, fn, action, ids) => { calm(); return run(uid, `select public.${fn}(${q(action)}, ${q(JSON.stringify({ kind: 'offer', context_id: three.o, ids }))}::jsonb)`); };
for (const [fn, action] of [['hochu_comfort_v54', 'chat_meta'], ['hochu_trade_v55', 'voice_meta']]) {
  check(`${action}: своя переписка — без ошибки, чужая закрыта`, metas(A, fn, action, [id]).ok && refused(metas(X, fn, action, [id]), 'Переписка недоступна'), metas(A, fn, action, [id]));
}
check('закрепить сообщение при закрытом общении по-прежнему нельзя', refused(run(A, `select public.hochu_comfort_v54('pin', ${q(JSON.stringify({ kind: 'offer', context_id: three.o, message_id: id }))}::jsonb)`), 'Переписка недоступна'));
let r = older(X, 'offer', three.o); check('посторонний — нет', refused(r, 'Переписка недоступна'), r);
r = chat(X, three.o); check('состояние чужой переписки не узнать', refused(r, 'Переписка недоступна'), r);
check('гостю функция закрыта, вошедшему открыта', admin(`select has_function_privilege('anon', 'public.gimmi_chat_closed(uuid)', 'execute') || ':' || has_function_privilege('authenticated', 'public.gimmi_chat_closed(uuid)', 'execute')`) === 'false:true');
check('внутренняя функция закрыта всем', ['anon', 'authenticated'].every(x => admin(`select has_function_privilege('${x}', 'gimmi_market.contact_closed(uuid, uuid)', 'execute')`) === 'f'));
done();
