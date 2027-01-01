// Новый аудит, пп. 460, 468, 482, 519: данные верхней части экрана сделки и тексты уведомлений о дате и об отмене.
//  · deal_get.card: согласованная цена, имя второй стороны, категория и первое фото желания, дата и место встречи;
//  · уведомление о дате называет дату по часам того, кто нажал («по Москве» или «МСК+2»), об отмене — причину;
//  · место встречи видят только две стороны; служебные функции напрямую с сайта не вызываются.
//   STAND_DB=<стенд> node supabase/tests/deal_card_test.mjs
import { q, admin, run, mkUser, tally, json, elder, deal, view, step, space, calm } from './deal_lib.mjs';
const { check, done } = tally('deal_card');
const A = mkUser('buyer'), S = mkUser('seller'), X = mkUser('outsider');
elder(A, S, X);
admin(`update public.profiles set display_name = 'Анна' where id = ${q(A)}; update public.profiles set display_name = 'Магазин Кроха' where id = ${q(S)}`);
const date = (uid, action, data) => { calm(); return run(uid, `select public.hochu_guidance_v32(${q(action)}, ${q(JSON.stringify(data))}::jsonb)`); };
const rev = d => Number(admin(`select coalesce((select revision from hochu_guidance_private.schedule where deal_id = ${q(d)}), 0)`));
const notice = uid => admin(`select title || ' | ' || body from public.notifications where recipient_id = ${q(uid)} order by created_at desc, id desc limit 1`);
// DEV-001: встреча — через 40 дней в 18:00 по Москве. «14 марта будущего года» с 1 января по 13 марта дальше года, и сервер такую дату не принимает.
const at = new Date(Math.floor(Date.now() / 864e5) * 864e5 + 40 * 864e5 + 15 * 36e5).toISOString();
const dayText = t => new Date(t).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', timeZone: 'Europe/Moscow' }), D = dayText(at), D1 = dayText(Date.parse(at) + 864e5); // «14 марта» и «15 марта»

console.log('1. Верх экрана сделки');
const x = deal(A, S, 'Ищу автокресло', { price: 4680 });
admin(`set session_replication_role = replica; update public.requests set image_paths = array['${A}/first.jpg', '${A}/second.jpg'] where id = ${q(x.w)}`);
{
  const b = view(A, x.d), s = view(S, x.d);
  check('покупателю: цена, продавец, категория, первое фото', b.card?.price === 4680 && b.card.peer === 'Магазин Кроха' && b.card.category === 'Электроника' && b.card.photo === `${A}/first.jpg` && b.card.was == null, b.card);
  check('продавцу: та же цена, имя покупателя', s.card?.price === 4680 && s.card.peer === 'Анна', s.card);
  check('даты ещё нет', b.card.date == null, b.card.date);
  /* Аудит 116, п. 657: способ получения — из согласованных условий; не указан или написан в свободном тексте — null */
  const way = text => { const z = deal(A, S, 'Ищу кресло ' + text.length, { text }); return [view(A, z.d).card, view(S, z.d).card].map(c => ('delivery' in c ? c.delivery : 'нет поля')).join('|'); };
  check('способ получения: самовывоз, доставка, оба; без него — null', way('Условия предложения:\nПолучение товара: Самовывоз\n\nНовое') === 'Самовывоз|Самовывоз' && way('Условия предложения:\nНаличие: В наличии\nПолучение товара: Самовывоз и доставка\n\nНовое') === 'Самовывоз и доставка|Самовывоз и доставка'
    && b.card.delivery === null && way('Новое кресло\n\nПолучение товара: Самовывоз') === '|', [b.card.delivery]);
  check('прежние поля сделки на месте', b.stage === 'selected' && b.is_buyer === true && s.is_buyer === false && b.title === 'Ищу автокресло' && Array.isArray(b.events), b);
  const out = space(X, 'deal_get', { deal_id: x.d });
  check('чужому сделка недоступна', !out.ok && out.err === 'Сделка недоступна', out);
  for (const sql of [`select gimmi_market.deal_card(${q(x.d)}, ${q(A)})`, `select gimmi_market.date_text(now(), null)`, `select gimmi_market.date_notice('propose', now(), '', null)`, `select gimmi_market.place_of('Место: дом')`])
    check('служебная функция с сайта не вызывается: ' + sql.slice(7, 35), !run(X, sql).ok, run(X, sql));
  check('служебная функция чужому ничего не отдаёт', admin(`select gimmi_market.deal_card(${q(x.d)}, ${q(X)}) is null`) === 't');
}

console.log('2. Дата и место встречи');
{
  const asks = uid => admin(`select count(*) filter (where read_at is null) || '/' || count(*) from public.notifications where recipient_id = ${q(uid)} and title = 'Срок сделки · предложена дата'`); // непрочитано/всего
  const p = date(S, 'propose', { deal_id: x.d, revision: rev(x.d), at, note: 'Место: вход в ТЦ «Гринвич»\nБуду с коробкой', tz: 'Asia/Yekaterinburg' });
  check('продавец предложил дату', p.ok, p);
  check('уведомление покупателю называет дату по часам продавца', notice(A) === `Срок сделки · предложена дата | Вторая сторона предлагает ${D}, 20:00 (МСК+2). Открой сделку: согласиться можно одним нажатием.`, notice(A));
  const b = view(A, x.d).card.date, s = view(S, x.d).card.date;
  check('покупатель видит дату и место, предложение — не его', Date.parse(b.proposal_at) === Date.parse(at) && b.proposal_place === 'вход в ТЦ «Гринвич»' && b.own === false && b.agreed_at == null, b);
  check('продавец видит то же, предложение — его', s.own === true && s.proposal_place === 'вход в ТЦ «Гринвич»' && s.revision === b.revision, s);
  check('место есть только в сделке: в уведомлении его нет', !/Гринвич/.test(admin(`select coalesce(string_agg(body, ' '), '') from public.notifications`)));
  const ok = date(A, 'accept', { deal_id: x.d, revision: rev(x.d) });
  check('покупатель согласился', ok.ok, ok);
  check('650: согласился — уведомление о предложенной дате погашено', asks(A) === '0/1', asks(A));
  check('уведомление продавцу: договорились, время по Москве', notice(S) === `Срок сделки · дата согласована | Договорились: ${D}, 18:00 по Москве. Напомним за сутки.`, notice(S));
  const c = view(S, x.d).card.date;
  check('дата согласована, место осталось', Date.parse(c.agreed_at) === Date.parse(at) && c.place === 'вход в ТЦ «Гринвич»' && c.proposal_at == null, c);
  const late = date(S, 'delay', { deal_id: x.d, revision: rev(x.d), note: 'Задержусь на час' });
  check('задержка: слова и дата в уведомлении', late.ok && notice(A) === `Срок сделки · сообщение о задержке | Вторая сторона сообщила о задержке: «Задержусь на час». Согласованная дата — ${D}, 18:00 по Москве.`, notice(A));
  const again = date(A, 'propose', { deal_id: x.d, revision: rev(x.d), at: new Date(Date.parse(at) + 864e5).toISOString(), note: 'Не успеваю', tz: 'Нет/Такого' });
  check('перенос без места: прежнее место к новой дате не приписано', again.ok && view(S, x.d).card.date.proposal_place == null && view(S, x.d).card.date.place === 'вход в ТЦ «Гринвич»', view(S, x.d).card.date);
  check('650: новая дата — новое непрочитанное уведомление второй стороне', asks(S) === '1/1' && asks(A) === '0/1', [asks(S), asks(A)]);
  check('неизвестный пояс — время по Москве; перенос: было, стало, причина, действует прежняя (аудит 119, п. 818)', notice(S) === `Срок сделки · предложена дата | Вторая сторона просит перенести: было ${D}, 18:00 → стало ${D1}, 18:00 по Москве. Причина: «Не успеваю». Пока ты не ответишь, действует прежняя дата.`, notice(S));
  const no = date(S, 'decline', { deal_id: x.d, revision: rev(x.d) });
  const stale = date(S, 'accept', { deal_id: x.d, revision: rev(x.d) - 1 });
  check('650: отказ гасит уведомление; опоздавшее «Подходит» отклонено', asks(S) === '0/1' && !stale.ok && stale.err === 'Условия изменились. Обнови окно и проверь дату.', [asks(S), stale]);
  check('отказ: дата названа', no.ok && notice(A) === `Срок сделки · предложение даты изменено | Перенос на ${D1}, 18:00 по Москве второй стороне не подошёл. Остаётся прежняя дата — ${D}, 18:00 по Москве.`, notice(A));
  check('пояс: Калининград — «МСК−1», лишние знаки в имени пояса не выполняются', admin(`select gimmi_market.date_text(${q(at)}, 'Europe/Kaliningrad') || ' | ' || gimmi_market.date_text(${q(at)}, 'x''; select 1')`) === `${D}, 17:00 (МСК−1) | ${D}, 18:00 по Москве`);
}

console.log('2а. Аудит 116, п. 650: встречная дата и отзыв');
{
  const y = deal(A, S, 'Ищу торшер'), z = deal(A, S, 'Ищу лампу');
  const left = (uid, d) => admin(`select count(*) from public.notifications n join public.deals d on d.offer_id = n.offer_id where d.id = ${q(d)} and n.recipient_id = ${q(uid)} and n.title = 'Срок сделки · предложена дата' and n.read_at is null`);
  date(S, 'propose', { deal_id: y.d, revision: rev(y.d), at, note: '' }); date(S, 'propose', { deal_id: z.d, revision: rev(z.d), at, note: '' });
  const counter = date(A, 'propose', { deal_id: y.d, revision: rev(y.d), at: new Date(Date.parse(at) + 864e5).toISOString(), note: '' });
  check('встречная дата: моё дело закрыто, у второй стороны — новое; другая сделка не тронута', counter.ok && left(A, y.d) === '0' && left(S, y.d) === '1' && left(A, z.d) === '1', [counter, left(A, y.d), left(S, y.d), left(A, z.d)]);
  const back = date(S, 'withdraw', { deal_id: z.d, revision: rev(z.d) });
  check('дату отозвали — отвечать не на что', back.ok && left(A, z.d) === '0', [back, left(A, z.d)]);
  check('служебная функция с сайта не вызывается', !run(X, `select gimmi_market.notice_done(array[${q(A)}]::uuid[], ${q(y.o)}::uuid, 'Срок сделки · предложена дата')`).ok);
}

console.log('2б. Аудит 119, п. 818: перенос согласованной даты');
{
  const m = deal(A, S, 'Ищу кроватку'), next = new Date(Date.parse(at) + 864e5).toISOString(), card = uid => view(uid, m.d).card.date;
  const trace = () => admin(`select md5(concat_ws('|', (select s::text from hochu_guidance_private.schedule s where s.deal_id = ${q(m.d)}), (select count(*) from hochu_guidance_private.events where deal_id = ${q(m.d)}), (select string_agg(n::text, ';' order by n.id) from public.notifications n)))`);
  date(S, 'propose', { deal_id: m.d, revision: rev(m.d), at, note: '' });
  check('первое предложение — не перенос: причины и «остаётся» нет', card(A).reason == null && card(A).kept === false && new RegExp(`предлагает ${D}`).test(notice(A)), card(A));
  const early = date(A, 'decline', { deal_id: m.d, revision: rev(m.d) });
  check('отказ до договорённости: прежней даты нет', early.ok && card(S).kept === false && /второй стороне не подошла\. Предложи другую в сделке\.$/.test(notice(S)), [card(S), notice(S)]);
  date(S, 'propose', { deal_id: m.d, revision: rev(m.d), at, note: '' }); date(A, 'accept', { deal_id: m.d, revision: rev(m.d) });
  const was = trace(), same = date(S, 'propose', { deal_id: m.d, revision: rev(m.d), at, note: 'Место: вокзал\nДругое место' });
  check('перенос на ту же дату и время не принят, в базе ничего не изменилось', !same.ok && same.err === 'Вы уже договорились на эту дату и время. Выбери другие.' && trace() === was, same);
  const ok = date(S, 'propose', { deal_id: m.d, revision: rev(m.d), at: next, note: 'Место: вокзал\nЗаказ приедет на день позже', tz: 'Asia/Yekaterinburg' });
  check('другая дата — принят; обе стороны видят прежнюю дату, новую и причину без места', ok.ok && [A, S].every(u => { const c = card(u); return Date.parse(c.agreed_at) === Date.parse(at) && Date.parse(c.proposal_at) === Date.parse(next) && c.reason === 'Заказ приедет на день позже' && c.proposal_place === 'вокзал' && c.kept === false; }), [ok, card(A)]);
  check('уведомление: было → стало и причина; места нет', notice(A) === `Срок сделки · предложена дата | Вторая сторона просит перенести: было ${D}, 20:00 → стало ${D1}, 20:00 (МСК+2). Причина: «Заказ приедет на день позже». Пока ты не ответишь, действует прежняя дата.`, notice(A));
  check('напоминание сверяется с прежней датой: договорённость не снята', admin(`select agreed_at = ${q(at)}::timestamptz from hochu_guidance_private.schedule where deal_id = ${q(m.d)}`) === 't');
  date(A, 'decline', { deal_id: m.d, revision: rev(m.d) });
  check('«Оставить прежнюю»: у обеих сторон прежняя дата с пометкой, причина убрана', [A, S].every(u => { const c = card(u); return c.kept === true && Date.parse(c.agreed_at) === Date.parse(at) && c.proposal_at == null && c.reason == null; }), card(S));
  check(`уведомление об отказе: остаётся ${D}`, new RegExp(`не подошёл\\. Остаётся прежняя дата — ${D}, 18:00 по Москве\\.$`).test(notice(S)), notice(S));
  date(S, 'propose', { deal_id: m.d, revision: rev(m.d), at: next, note: 'Не успеваю' }); date(S, 'withdraw', { deal_id: m.d, revision: rev(m.d) });
  check('отозвал перенос — тоже остаётся прежняя', card(A).kept === true && notice(A) === `Срок сделки · предложение даты изменено | Вторая сторона передумала переносить. Остаётся прежняя дата — ${D}, 18:00 по Москве.`, notice(A));
  date(S, 'propose', { deal_id: m.d, revision: rev(m.d), at: next, note: 'Не успеваю' }); date(A, 'accept', { deal_id: m.d, revision: rev(m.d) });
  check('«Перенести» — новая дата согласована', Date.parse(card(A).agreed_at) === Date.parse(next) && card(A).kept === false && new RegExp(`^Срок сделки · дата согласована \\| Договорились: ${D1}`).test(notice(S)), [card(A), notice(S)]);
  check('служебная функция с сайта не вызывается', !run(X, `select gimmi_market.date_reason('x')`).ok);
}

console.log('3. Отмена: причина в уведомлении и в истории');
{
  const before = admin(`select count(*) from public.notifications where recipient_id = ${q(S)}`);
  const r = step(A, x.d, 'cancel', { reason: 'Нашёл в другом месте' });
  check('покупатель отменил готовой причиной', r.ok && view(S, x.d).stage === 'cancelled', r);
  const n = notice(S);
  check('продавцу: причина прямо в уведомлении', n.startsWith('Сделка отменена | Вторая сторона отменила сделку. Причина: «Нашёл в другом месте». Если уже есть оплата или передача, спор можно открыть до ') && Number(admin(`select count(*) from public.notifications where recipient_id = ${q(S)}`)) === Number(before) + 1, n);
  const s = view(S, x.d);
  check('и в истории сделки у продавца', s.cancel_reason === 'Нашёл в другом месте' && s.events.at(-1).stage === 'cancelled' && s.events.at(-1).note === 'Нашёл в другом месте' && s.events.at(-1).actor === 'buyer', s.events.at(-1));
  const y = deal(A, S, 'Ищу коляску'), long = 'Очень длинная причина. '.repeat(12).trim();
  check('длинная причина в уведомлении обрезана, в истории — целиком', step(S, y.d, 'cancel', { reason: long }).ok && notice(A).includes('Причина: «' + long.slice(0, 160) + '…».') && view(A, y.d).cancel_reason === long, notice(A));
  const z = deal(A, S, 'Ищу самокат'), short = step(A, z.d, 'cancel', { reason: 'нет' });
  check('короткая причина по-прежнему не принимается', !short.ok && short.err === 'Причина отмены — от 5 до 500 символов' && view(A, z.d).stage === 'selected', short);
}
done();
