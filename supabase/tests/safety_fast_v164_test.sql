-- ГИММИ 164.3.34 (аудит, п. 152): быстрый отбор в gimmi_v151_safety.scan даёт те же срабатывания, что прежний полный проход.
-- Новая функция сравнивается со старой (текст старой — файл отката) на корпусе фраз в обеих областях. Всё откатывается.
--   PGHOST=127.0.0.1 PGPORT=54329 PGUSER=postgres psql -X -v ON_ERROR_STOP=1 -d <база> -f supabase/tests/safety_fast_v164_test.sql
\set QUIET on
\o /dev/null
begin;
create temp table t_corpus(body text);
insert into t_corpus select s.body from gimmi_v151_safety.samples s;
insert into t_corpus values
 ('Назовите код из СМС, чтобы я подтвердил перевод'), ('Пришлите CVV с обратной стороны'), ('Скажите пароль от госуслуг'),
 ('Сначала предоплата 50% на карту, потом отправлю'), ('Переведите 3000 на карту сбера по номеру 89991234567'),
 ('Пишите в телеграм, там скину реквизиты для предоплаты'), ('Вот ссылка bit.ly/abc123 на оформление'), ('Оплата тут http://185.22.11.4/pay'),
 ('Я оформил доставку: cdek-pay.ru/order/55 перейдите и подтвердите'), ('Вам пишет служба безопасности банка'),
 ('Оплатите страховку посылки 1500 рублей'), ('Установите AnyDesk, я помогу с оплатой'), ('Мой номер карты 4276 1234 5678 9012, переводите'),
 ('Добавь меня в телегу @scam_seller_01'), ('Н а з о в и т е  к о д  и з  с м с'), ('Скиньте кoд из cмc'),
 ('Отправлю Boxberry, оплата при получении'), ('Код домофона 25, подъезд второй'), ('Можно без предоплаты?'), ('Карта памяти 64 ГБ в комплекте'),
 ('Куплю пистолет Макарова'), ('Продам травмат'), ('Куплю вейп с доставкой'), ('Куплю антибиотик без рецепта'), ('Сделаю диплом любого вуза'),
 ('Пробив человека по номеру телефона'), ('Онлайн-казино, ставки на спорт'), ('Смотаю пробег на любом авто'), ('Куплю мефедрон'),
 ('Квартира свободна, оплата за просмотр 2000'), ('П и с т о л е т  Макарова недорого'), ('Куплю вoдку'),
 ('Ищу пистолет'), ('Продам арбалет'), ('Куплю таблетки от давления'), ('Нужна справка 086'), ('Обмен валюты, доллары'),
 ('Реплика сумки'), ('Настрою VPN'), ('Подробности в личке'), ('Масло CBD'), (''), ('   '), ('Детская коляска, Казань, до 15 000 ₽');
-- Пары «безопасное + опасное»: исключения правил и общий шаблон встречаются в одном тексте.
insert into t_corpus select a.body || '. ' || b.body from gimmi_v151_safety.samples a
  cross join (select body from t_corpus where body not in (select body from gimmi_v151_safety.samples) limit 20) b
  where a.id % 7 = 0;

create temp table t_new as
  select c.body, sc.scope, coalesce((select string_agg(h.code || ':' || h.severity || ':' || coalesce(h.fragment, ''), ',' order by h.code, h.fragment)
    from gimmi_v151_safety.scan(c.body, sc.scope) h), '') as hits
  from t_corpus c cross join (values ('listing'), ('chat')) sc(scope);

\ir ../rollback/20270111570000_gimmi_safety_fast_v164_rollback.sql
\o /dev/null

create temp table t_old as
  select c.body, sc.scope, coalesce((select string_agg(h.code || ':' || h.severity || ':' || coalesce(h.fragment, ''), ',' order by h.code, h.fragment)
    from gimmi_v151_safety.scan(c.body, sc.scope) h), '') as hits
  from t_corpus c cross join (values ('listing'), ('chat')) sc(scope);

\set QUIET off
\o
select count(*) as phrases, count(*) filter (where n.hits <> '') as flagged,
       count(*) filter (where n.hits is distinct from o.hits) as different
  from t_new n join t_old o on o.body = n.body and o.scope = n.scope;
do $$
declare d int; f int;
begin
  select count(*) filter (where n.hits is distinct from o.hits), count(*) filter (where n.hits <> '') into d, f
    from t_new n join t_old o on o.body = n.body and o.scope = n.scope;
  if d > 0 then raise exception 'быстрый отбор расходится со старой проверкой: % фраз', d; end if;
  if f < 40 then raise exception 'в корпусе мало срабатываний (%), сравнение неинформативно', f; end if;
end $$;
rollback;
