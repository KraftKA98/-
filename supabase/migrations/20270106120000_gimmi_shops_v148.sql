-- Гимми 148: «Пока продавцы думают — похожее в магазинах». Товары из партнёрских фидов (YML) для автора желания,
-- на которое за сутки не пришло ни одного отклика. Всё закрыто RLS; наружу отдаются только готовые карточки автору желания.
-- Выключатель по умолчанию ВЫКЛЮЧЕН. Фид без рекламодателя и erid не показывается вообще.
create schema if not exists gimi_v148_private;
revoke all on schema gimi_v148_private from public, anon, authenticated;

create table gimi_v148_private.settings (
  id integer primary key default 1 check (id = 1),
  enabled boolean not null default false,
  cap integer not null default 100000 check (cap between 1000 and 1000000),
  min_cards integer not null default 3 check (min_cards between 1 and 6),
  stop_words text[] not null default '{вино,водка,пиво,коньяк,виски,ликер,ликёр,шампанское,алкоголь,сигарета,сигареты,табак,вейп,кальян,никотин,снюс,пистолет,револьвер,ружье,ружьё,винтовка,патрон,арбалет,травмат,кастет,электрошокер,лекарство,таблетки,антибиотик,рецептурный,бад,интим,эротический,секс,казино,ставки,глушилка,шпионский,подслушивающий}',
  updated_at timestamptz not null default now()
);
insert into gimi_v148_private.settings default values;

-- Категории сайта (из categories.js): для сопоставления категорий фида.
create table gimi_v148_private.cats (name text primary key, parent text);

create table gimi_v148_private.feeds (
  id uuid primary key default gen_random_uuid(),
  url text not null check (url ~ '^https://' and char_length(url) <= 1000),
  shop text not null check (char_length(btrim(shop)) between 1 and 80),
  advertiser text not null default '' check (char_length(advertiser) <= 300),
  erid text not null default '' check (char_length(erid) <= 100),
  subid_param text not null default 'subid' check (subid_param ~ '^[a-z_][a-z0-9_]{0,30}$'),
  enabled boolean not null default true,
  run_id bigint not null default 0,
  last_import_at timestamptz,
  last_status text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table gimi_v148_private.feed_cats (
  feed_id uuid not null references gimi_v148_private.feeds(id) on delete cascade,
  cat_id text not null,
  parent_id text not null default '',
  name text not null,
  gimi_category text references gimi_v148_private.cats(name) on update cascade on delete set null,
  primary key (feed_id, cat_id)
);

create table gimi_v148_private.items (
  id bigint generated always as identity primary key,
  feed_id uuid not null references gimi_v148_private.feeds(id) on delete cascade,
  offer_key text not null,
  name text not null,
  price numeric(12, 2) not null check (price > 0),
  currency text not null default 'RUB',
  picture text not null default '',
  url text not null check (url ~ '^https?://'),
  gimi_category text not null,
  run_id bigint not null,
  updated_at timestamptz not null default now(),
  tsv tsvector generated always as (to_tsvector('russian', name)) stored,
  unique (feed_id, offer_key)
);
create index items_tsv_v148 on gimi_v148_private.items using gin (tsv);
create index items_cat_price_v148 on gimi_v148_private.items (gimi_category, price);
create index items_feed_run_v148 on gimi_v148_private.items (feed_id, run_id);

create table gimi_v148_private.state (
  request_id uuid primary key references public.requests(id) on delete cascade,
  matched_at timestamptz,
  dismissed boolean not null default false
);
create table gimi_v148_private.picks (
  request_id uuid not null references public.requests(id) on delete cascade,
  item_id bigint not null references gimi_v148_private.items(id) on delete cascade,
  rank smallint not null,
  primary key (request_id, item_id)
);
create index picks_item_v148 on gimi_v148_private.picks (item_id);
-- Статистика без личных данных: показы блока по дням, магазинам и категориям; переходы — номер товара, желание, время.
create table gimi_v148_private.views (
  day date not null,
  feed_id uuid not null references gimi_v148_private.feeds(id) on delete cascade,
  category text not null,
  n integer not null default 0,
  primary key (day, feed_id, category)
);
create index views_feed_v148 on gimi_v148_private.views (feed_id);
create table gimi_v148_private.clicks (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  item_id bigint not null,
  request_id uuid not null,
  feed_id uuid not null references gimi_v148_private.feeds(id) on delete cascade,
  category text not null
);
create index clicks_time_v148 on gimi_v148_private.clicks (created_at);
create index clicks_feed_v148 on gimi_v148_private.clicks (feed_id);

alter table gimi_v148_private.settings enable row level security;
alter table gimi_v148_private.cats enable row level security;
alter table gimi_v148_private.feeds enable row level security;
alter table gimi_v148_private.feed_cats enable row level security;
alter table gimi_v148_private.items enable row level security;
alter table gimi_v148_private.state enable row level security;
alter table gimi_v148_private.picks enable row level security;
alter table gimi_v148_private.views enable row level security;
alter table gimi_v148_private.clicks enable row level security;

insert into gimi_v148_private.cats(name, parent) values
('Электроника', null),
('Телефоны и аксессуары', 'Электроника'),
('Планшеты и электронные книги', 'Электроника'),
('Аудио и видео', 'Электроника'),
('Фотоаппараты и объективы', 'Электроника'),
('Игры и приставки', 'Электроника'),
('Телевизоры и проекторы', 'Электроника'),
('Наушники и колонки', 'Электроника'),
('Умные часы и браслеты', 'Электроника'),
('Умный дом и безопасность', 'Электроника'),
('Квадрокоптеры и экшн-камеры', 'Электроника'),
('Аксессуары и зарядные устройства', 'Электроника'),
('Авто', null),
('Легковые автомобили', 'Авто'),
('Мотоциклы и мототехника', 'Авто'),
('Грузовики и спецтехника', 'Авто'),
('Водный транспорт', 'Авто'),
('Аренда транспорта', 'Авто'),
('Новые автомобили', 'Авто'),
('Автодома и прицепы', 'Авто'),
('Электротранспорт и самокаты', 'Авто'),
('Квадроциклы и снегоходы', 'Авто'),
('Запчасти и аксессуары', null),
('Автозапчасти', 'Запчасти и аксессуары'),
('Шины и диски', 'Запчасти и аксессуары'),
('Автоэлектроника', 'Запчасти и аксессуары'),
('Масла и автохимия', 'Запчасти и аксессуары'),
('Аксессуары для транспорта', 'Запчасти и аксессуары'),
('Мотозапчасти и экипировка', 'Запчасти и аксессуары'),
('Запчасти для спецтехники', 'Запчасти и аксессуары'),
('Инструменты для авто', 'Запчасти и аксессуары'),
('Багажники и фаркопы', 'Запчасти и аксессуары'),
('GPS-навигаторы и видеорегистраторы', 'Запчасти и аксессуары'),
('Тюнинг', 'Запчасти и аксессуары'),
('Недвижимость', null),
('Квартиры', 'Недвижимость'),
('Комнаты', 'Недвижимость'),
('Дома и дачи', 'Недвижимость'),
('Земельные участки', 'Недвижимость'),
('Гаражи и машиноместа', 'Недвижимость'),
('Коммерческая недвижимость', 'Недвижимость'),
('Аренда жилья на длительный срок', 'Недвижимость'),
('Новостройки', 'Недвижимость'),
('Вторичное жильё', 'Недвижимость'),
('Аренда домов и коттеджей', 'Недвижимость'),
('Аренда коммерческой недвижимости', 'Недвижимость'),
('Недвижимость за рубежом', 'Недвижимость'),
('Работа', null),
('Ищу работу', 'Работа'),
('Ищу сотрудника', 'Работа'),
('Подработка', 'Работа'),
('Удалённая работа', 'Работа'),
('Курьеры и водители', 'Работа'),
('Вахта', 'Работа'),
('Стажировки и работа для студентов', 'Работа'),
('Услуги', null),
('Ремонт и отделка', 'Услуги'),
('Строительство домов', 'Услуги'),
('Уборка', 'Услуги'),
('Грузоперевозки и переезды', 'Услуги'),
('Ремонт техники', 'Услуги'),
('Автосервис', 'Услуги'),
('Обучение и репетиторы', 'Услуги'),
('IT и дизайн', 'Услуги'),
('Деловые услуги', 'Услуги'),
('Красота и уход — услуги', 'Услуги'),
('Организация мероприятий', 'Услуги'),
('Бытовая помощь', 'Услуги'),
('Мастер на час', 'Услуги'),
('Сантехника и электрика — услуги', 'Услуги'),
('Установка техники', 'Услуги'),
('Доставка и курьеры', 'Услуги'),
('Пассажирские перевозки', 'Услуги'),
('Аренда спецтехники', 'Услуги'),
('Фото- и видеосъёмка', 'Услуги'),
('Юридические услуги', 'Услуги'),
('Бухгалтерия и финансы', 'Услуги'),
('Реклама и продвижение', 'Услуги'),
('Няни и сиделки', 'Услуги'),
('Услуги для животных', 'Услуги'),
('Ремонт и пошив одежды', 'Услуги'),
('Изготовление на заказ', 'Услуги'),
('Сад и благоустройство — услуги', 'Услуги'),
('Спорт и здоровье — услуги', 'Услуги'),
('Охрана и безопасность', 'Услуги'),
('Одежда', null),
('Женская одежда', 'Одежда'),
('Мужская одежда', 'Одежда'),
('Обувь', 'Одежда'),
('Сумки и аксессуары', 'Одежда'),
('Часы и украшения', 'Одежда'),
('Верхняя одежда', 'Одежда'),
('Спортивная одежда', 'Одежда'),
('Нижнее бельё и купальники', 'Одежда'),
('Головные уборы', 'Одежда'),
('Ювелирные изделия', 'Одежда'),
('Свадебные платья и костюмы', 'Одежда'),
('Одежда для беременных', 'Одежда'),
('Спецодежда', 'Одежда'),
('Детские товары', null),
('Детская одежда и обувь', 'Детские товары'),
('Игрушки', 'Детские товары'),
('Коляски и автокресла', 'Детские товары'),
('Детская мебель', 'Детские товары'),
('Товары для кормления и ухода', 'Детские товары'),
('Товары для школы', 'Детские товары'),
('Товары для новорождённых', 'Детские товары'),
('Подгузники и гигиена', 'Детские товары'),
('Детское питание', 'Детские товары'),
('Детский транспорт', 'Детские товары'),
('Развивающие игры и конструкторы', 'Детские товары'),
('Детские книги', 'Детские товары'),
('Детская площадка и спорт', 'Детские товары'),
('Красота', null),
('Косметика', 'Красота'),
('Парфюмерия', 'Красота'),
('Приборы для ухода', 'Красота'),
('Товары для здоровья', 'Красота'),
('Уход за лицом', 'Красота'),
('Уход за волосами', 'Красота'),
('Уход за телом', 'Красота'),
('Маникюр и педикюр', 'Красота'),
('Мужской уход и бритьё', 'Красота'),
('Средства гигиены', 'Красота'),
('Витамины и БАДы', 'Красота'),
('Медицинские изделия и приборы', 'Красота'),
('Оптика', 'Красота'),
('Мебель', null),
('Диваны и кресла', 'Мебель'),
('Кровати и матрасы', 'Мебель'),
('Шкафы и комоды', 'Мебель'),
('Столы и стулья', 'Мебель'),
('Кухонные гарнитуры', 'Мебель'),
('Декор и интерьер', 'Мебель'),
('Мебель для прихожей', 'Мебель'),
('Мебель для ванной', 'Мебель'),
('Тумбы и стеллажи', 'Мебель'),
('Офисная мебель', 'Мебель'),
('Садовая мебель', 'Мебель'),
('Зеркала', 'Мебель'),
('Ковры', 'Мебель'),
('Мебель на заказ', 'Мебель'),
('Бытовая техника', null),
('Холодильники', 'Бытовая техника'),
('Стиральные машины', 'Бытовая техника'),
('Техника для кухни', 'Бытовая техника'),
('Пылесосы и уборочная техника', 'Бытовая техника'),
('Климатическая техника', 'Бытовая техника'),
('Плиты и духовые шкафы', 'Бытовая техника'),
('Посудомоечные машины', 'Бытовая техника'),
('Микроволновые печи', 'Бытовая техника'),
('Мелкая техника для кухни', 'Бытовая техника'),
('Кофемашины и кофеварки', 'Бытовая техника'),
('Встраиваемая техника', 'Бытовая техника'),
('Утюги и уход за одеждой', 'Бытовая техника'),
('Водонагреватели', 'Бытовая техника'),
('Швейные машины', 'Бытовая техника'),
('Для дома и дачи', null),
('Посуда и кухонные принадлежности', 'Для дома и дачи'),
('Текстиль', 'Для дома и дачи'),
('Освещение', 'Для дома и дачи'),
('Хозяйственные товары', 'Для дома и дачи'),
('Постельное бельё и подушки', 'Для дома и дачи'),
('Шторы и карнизы', 'Для дома и дачи'),
('Товары для ванной', 'Для дома и дачи'),
('Хранение и порядок', 'Для дома и дачи'),
('Бытовая химия', 'Для дома и дачи'),
('Канцтовары и товары для офиса', 'Для дома и дачи'),
('Стройматериалы', null),
('Отделочные материалы', 'Стройматериалы'),
('Пиломатериалы', 'Стройматериалы'),
('Окна и двери', 'Стройматериалы'),
('Сантехника', 'Стройматериалы'),
('Электрика', 'Стройматериалы'),
('Крепёж и строительные смеси', 'Стройматериалы'),
('Лакокрасочные материалы', 'Стройматериалы'),
('Обои', 'Стройматериалы'),
('Напольные покрытия', 'Стройматериалы'),
('Плитка и керамогранит', 'Стройматериалы'),
('Кровля и водосток', 'Стройматериалы'),
('Утеплители и изоляция', 'Стройматериалы'),
('Кирпич, блоки и бетон', 'Стройматериалы'),
('Металлопрокат', 'Стройматериалы'),
('Отопление и вентиляция', 'Стройматериалы'),
('Водоснабжение и канализация', 'Стройматериалы'),
('Лестницы и ограждения', 'Стройматериалы'),
('Готовые строения и срубы', 'Стройматериалы'),
('Инструменты', null),
('Электроинструменты', 'Инструменты'),
('Ручные инструменты', 'Инструменты'),
('Измерительные инструменты', 'Инструменты'),
('Станки и мастерская', 'Инструменты'),
('Аккумуляторный инструмент', 'Инструменты'),
('Сварочное оборудование', 'Инструменты'),
('Пневмоинструмент и компрессоры', 'Инструменты'),
('Генераторы и электростанции', 'Инструменты'),
('Расходные материалы и оснастка', 'Инструменты'),
('Лестницы и стремянки', 'Инструменты'),
('Средства защиты', 'Инструменты'),
('Сад', null),
('Растения и семена', 'Сад'),
('Садовая техника', 'Сад'),
('Садовый инвентарь', 'Сад'),
('Теплицы и парники', 'Сад'),
('Товары для благоустройства', 'Сад'),
('Мангалы и грили', 'Сад'),
('Бассейны и бани', 'Сад'),
('Полив и водоснабжение', 'Сад'),
('Удобрения и защита растений', 'Сад'),
('Садовые постройки', 'Сад'),
('Товары для пчеловодства', 'Сад'),
('Компьютеры', null),
('Ноутбуки', 'Компьютеры'),
('Настольные компьютеры', 'Компьютеры'),
('Комплектующие', 'Компьютеры'),
('Мониторы', 'Компьютеры'),
('Периферия', 'Компьютеры'),
('Оргтехника и расходные материалы', 'Компьютеры'),
('Игровые компьютеры', 'Компьютеры'),
('Моноблоки', 'Компьютеры'),
('Сетевое оборудование', 'Компьютеры'),
('Серверы и хранение данных', 'Компьютеры'),
('Компьютерные аксессуары', 'Компьютеры'),
('Программы и подписки', 'Компьютеры'),
('Спорт', null),
('Велосипеды', 'Спорт'),
('Тренажёры и фитнес', 'Спорт'),
('Спортивная экипировка', 'Спорт'),
('Зимний спорт', 'Спорт'),
('Туризм и походы', 'Спорт'),
('Водный спорт', 'Спорт'),
('Самокаты и гироскутеры', 'Спорт'),
('Ролики и скейтборды', 'Спорт'),
('Бег и лёгкая атлетика', 'Спорт'),
('Плавание', 'Спорт'),
('Йога и пилатес', 'Спорт'),
('Единоборства', 'Спорт'),
('Командные виды спорта', 'Спорт'),
('Теннис и ракеточный спорт', 'Спорт'),
('Спортивное питание', 'Спорт'),
('Детский спорт', 'Спорт'),
('Хобби и отдых', null),
('Книги и журналы', 'Хобби и отдых'),
('Музыкальные инструменты', 'Хобби и отдых'),
('Коллекционирование', 'Хобби и отдых'),
('Рукоделие и творчество', 'Хобби и отдых'),
('Настольные игры', 'Хобби и отдых'),
('Рыболовные принадлежности', 'Хобби и отдых'),
('Билеты и мероприятия', 'Хобби и отдых'),
('Антиквариат и искусство', 'Хобби и отдых'),
('Фильмы и музыка', 'Хобби и отдых'),
('Товары для художников', 'Хобби и отдых'),
('Моделизм и радиоуправление', 'Хобби и отдых'),
('Пазлы и головоломки', 'Хобби и отдых'),
('Животные', null),
('Собаки', 'Животные'),
('Кошки', 'Животные'),
('Птицы', 'Животные'),
('Рыбы и аквариумы', 'Животные'),
('Другие питомцы', 'Животные'),
('Корма и товары для животных', 'Животные'),
('Грызуны и кролики', 'Животные'),
('Рептилии и амфибии', 'Животные'),
('Сельскохозяйственные животные', 'Животные'),
('Лошади', 'Животные'),
('Ветеринарные товары', 'Животные'),
('Амуниция и переноски', 'Животные'),
('Наполнители и гигиена', 'Животные'),
('Бизнес и оборудование', null),
('Готовый бизнес', 'Бизнес и оборудование'),
('Торговое оборудование', 'Бизнес и оборудование'),
('Оборудование для общепита', 'Бизнес и оборудование'),
('Производственное оборудование', 'Бизнес и оборудование'),
('Оборудование для салонов', 'Бизнес и оборудование'),
('Офисное оборудование', 'Бизнес и оборудование'),
('Логистика и склад', 'Бизнес и оборудование'),
('Строительное оборудование', 'Бизнес и оборудование'),
('Сельскохозяйственное оборудование', 'Бизнес и оборудование'),
('Медицинское оборудование', 'Бизнес и оборудование'),
('Оборудование для автосервиса', 'Бизнес и оборудование'),
('Вендинг и автоматы', 'Бизнес и оборудование'),
('Упаковка и расходные материалы', 'Бизнес и оборудование'),
('Оптовые закупки', 'Бизнес и оборудование'),
('Франшизы', 'Бизнес и оборудование'),
('Путешествия', null),
('Жильё посуточно', 'Путешествия'),
('Отели и гостевые дома', 'Путешествия'),
('Экскурсии', 'Путешествия'),
('Туры и поездки', 'Путешествия'),
('Авиа- и ж/д билеты', 'Путешествия'),
('Санатории и базы отдыха', 'Путешествия'),
('Круизы', 'Путешествия'),
('Трансферы', 'Путешествия'),
('Визы и страховки', 'Путешествия'),
('Товары для путешествий', 'Путешествия'),
('Продукты питания', null),
('Фермерские продукты', 'Продукты питания'),
('Овощи и фрукты', 'Продукты питания'),
('Кондитерские изделия', 'Продукты питания'),
('Бакалея', 'Продукты питания'),
('Напитки', 'Продукты питания'),
('Мясо и птица', 'Продукты питания'),
('Рыба и морепродукты', 'Продукты питания'),
('Молочные продукты и сыры', 'Продукты питания'),
('Хлеб и выпечка', 'Продукты питания'),
('Чай и кофе', 'Продукты питания'),
('Мёд и орехи', 'Продукты питания'),
('Заморозка и полуфабрикаты', 'Продукты питания'),
('Готовая еда', 'Продукты питания'),
('Здоровое питание', 'Продукты питания'),
('Цветы и подарки', null),
('Букеты и цветы', 'Цветы и подарки'),
('Комнатные растения', 'Цветы и подарки'),
('Подарки и сувениры', 'Цветы и подарки'),
('Подарочные наборы и сертификаты', 'Цветы и подарки'),
('Товары для праздника', 'Цветы и подарки'),
('Другое', null)
on conflict (name) do nothing;

create function gimi_v148_private.service_only() returns void language plpgsql stable set search_path = '' as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Недоступно' using errcode = '42501'; end if;
end $$;
revoke all on function gimi_v148_private.service_only() from public, anon, authenticated;

-- Фид показывается, только если он включён и у него заполнены рекламодатель и erid (маркировка рекламы).
create function gimi_v148_private.labelled(f gimi_v148_private.feeds) returns boolean language sql immutable set search_path = '' as $$
  select f.enabled and btrim(f.advertiser) <> '' and btrim(f.erid) <> ''
$$;
revoke all on function gimi_v148_private.labelled(gimi_v148_private.feeds) from public, anon, authenticated;

/* ---------- Импорт (только сервисный ключ: задача GitHub Actions) ---------- */
create function public.gimi_shops_feeds_v148() returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform gimi_v148_private.service_only();
  return jsonb_build_object('feeds', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'url', url, 'shop', shop) order by created_at) from gimi_v148_private.feeds where enabled), '[]'::jsonb));
end $$;

create function public.gimi_shops_begin_v148(p_feed uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_run bigint;
begin
  perform gimi_v148_private.service_only();
  update gimi_v148_private.feeds set run_id = run_id + 1, last_status = 'импорт идёт', updated_at = now() where id = p_feed returning run_id into v_run;
  if v_run is null then raise exception 'Фид не найден' using errcode = 'P0002'; end if;
  return jsonb_build_object('run', v_run);
end $$;

-- Категории фида. Совпадающее по названию с категорией сайта сопоставляется само; остальное — в админке.
create function public.gimi_shops_cats_v148(p_feed uuid, p_cats jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  perform gimi_v148_private.service_only();
  insert into gimi_v148_private.feed_cats(feed_id, cat_id, parent_id, name, gimi_category)
  select p_feed, left(c->>'id', 64), left(coalesce(c->>'parent', ''), 64), left(c->>'name', 200),
         (select k.name from gimi_v148_private.cats k where lower(k.name) = lower(btrim(c->>'name')))
  from jsonb_array_elements(p_cats) c
  where coalesce(c->>'id', '') <> '' and coalesce(c->>'name', '') <> ''
  on conflict (feed_id, cat_id) do update set parent_id = excluded.parent_id, name = excluded.name,
    gimi_category = coalesce(gimi_v148_private.feed_cats.gimi_category, excluded.gimi_category);
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', true, 'n', v_n);
end $$;

-- Сопоставление с учётом вложенности: подкатегория фида наследует категорию сайта от ближайшего сопоставленного родителя.
create function gimi_v148_private.cat_map(p_feed uuid) returns table (cat_id text, gimi_category text) language sql stable set search_path = '' as $$
  with recursive walk as (
    select c.cat_id, c.parent_id, c.gimi_category, 0 as depth from gimi_v148_private.feed_cats c where c.feed_id = p_feed
    union all
    select w.cat_id, p.parent_id, p.gimi_category, w.depth + 1
    from walk w join gimi_v148_private.feed_cats p on p.feed_id = p_feed and p.cat_id = w.parent_id
    where w.gimi_category is null and w.depth < 12
  )
  select distinct on (w.cat_id) w.cat_id, w.gimi_category from walk w where w.gimi_category is not null order by w.cat_id, w.depth
$$;
revoke all on function gimi_v148_private.cat_map(uuid) from public, anon, authenticated;

-- Пачка товаров: только в наличии (отбор в разборщике), только из сопоставленных категорий, в рублях. Предел общего числа товаров.
create function public.gimi_shops_upsert_v148(p_feed uuid, p_run bigint, p_items jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_set gimi_v148_private.settings; v_left integer; v_new integer := 0; v_upd integer := 0; v_total integer; v_mapped integer;
begin
  perform gimi_v148_private.service_only();
  select * into v_set from gimi_v148_private.settings;
  create temp table if not exists shops_src_v148 (offer_key text, name text, price numeric, picture text, url text, gimi_category text) on commit drop;
  truncate shops_src_v148;
  insert into shops_src_v148
  select distinct on (left(i->>'id', 120)) left(i->>'id', 120), left(btrim(i->>'name'), 300), round((i->>'price')::numeric, 2),
         case when coalesce(i->>'picture', '') ~ '^https?://' then left(i->>'picture', 2000) else '' end, left(i->>'url', 2000), m.gimi_category
  from jsonb_array_elements(p_items) i
  join gimi_v148_private.cat_map(p_feed) m on m.cat_id = i->>'category'
  where coalesce(i->>'id', '') <> '' and char_length(btrim(coalesce(i->>'name', ''))) between 2 and 300
    and coalesce(i->>'url', '') ~ '^https?://' and (i->>'price') ~ '^[0-9]+(\.[0-9]+)?$' and (i->>'price')::numeric between 0.01 and 999999999
    and upper(coalesce(i->>'currency', 'RUB')) in ('RUB', 'RUR');
  get diagnostics v_mapped = row_count;
  update gimi_v148_private.items t set name = s.name, price = s.price, picture = s.picture, url = s.url, gimi_category = s.gimi_category, run_id = p_run, updated_at = now()
  from shops_src_v148 s where t.feed_id = p_feed and t.offer_key = s.offer_key;
  get diagnostics v_upd = row_count;
  select count(*) into v_total from gimi_v148_private.items;
  v_left := greatest(v_set.cap - v_total, 0);
  insert into gimi_v148_private.items(feed_id, offer_key, name, price, picture, url, gimi_category, run_id)
  select p_feed, s.offer_key, s.name, s.price, s.picture, s.url, s.gimi_category, p_run from shops_src_v148 s
  where not exists (select 1 from gimi_v148_private.items t where t.feed_id = p_feed and t.offer_key = s.offer_key)
  limit v_left;
  get diagnostics v_new = row_count;
  return jsonb_build_object('stored', v_new + v_upd, 'skipped', jsonb_array_length(p_items) - v_mapped,
    'capped', greatest((select count(*) from shops_src_v148) - v_upd - v_new, 0));
end $$;

create function public.gimi_shops_finish_v148(p_feed uuid, p_run bigint, p_ok boolean, p_status text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_deleted integer := 0;
begin
  perform gimi_v148_private.service_only();
  if p_ok then
    -- Товары, которых нет в свежем фиде (или категория которых больше не сопоставлена), удаляются.
    delete from gimi_v148_private.items where feed_id = p_feed and run_id <> p_run;
    get diagnostics v_deleted = row_count;
  end if;
  update gimi_v148_private.feeds set last_import_at = now(), last_status = left(coalesce(p_status, ''), 500) || case when v_deleted > 0 then ', удалено устаревших ' || v_deleted else '' end, updated_at = now()
  where id = p_feed and run_id = p_run;
  return jsonb_build_object('ok', true, 'deleted', v_deleted);
end $$;

/* ---------- Подбор (pg_cron раз в час) ---------- */
create function gimi_v148_private.words(p_title text) returns text language sql immutable set search_path = '' as $$
  select coalesce(string_agg(w, ' & '), '') from (
    select distinct w from regexp_split_to_table(lower(coalesce(p_title, '')), '[^а-яёa-z0-9]+') w
    where (char_length(w) >= 3 or w ~ '^[0-9]{2,}$')
      and w not in ('куплю', 'купить', 'нужен', 'нужна', 'нужно', 'нужны', 'хочу', 'ищу', 'новый', 'новая', 'новое', 'новые', 'недорого', 'срочно', 'для', 'или', 'как', 'под', 'без', 'шт')
    limit 8) x
$$;
revoke all on function gimi_v148_private.words(text) from public, anon, authenticated;

create function gimi_v148_private.match(p_limit integer default 300) returns integer language plpgsql security definer set search_path = '' as $$
declare v_set gimi_v148_private.settings; r record; v_cats text[]; v_words text; v_and tsquery; v_or tsquery; v_stop tsquery; v_n integer; v_done integer := 0;
begin
  select * into v_set from gimi_v148_private.settings;
  delete from gimi_v148_private.clicks where created_at < now() - interval '400 days';
  delete from gimi_v148_private.views where day < current_date - 400;
  if not v_set.enabled then return 0; end if;
  select to_tsquery('russian', string_agg(w, ' | ')) into v_stop
  from (select regexp_replace(lower(s), '[^а-яёa-z0-9]+', '', 'g') w from unnest(v_set.stop_words) s) x where char_length(w) >= 2;
  for r in
    select q.id, q.title, q.category, q.budget from public.requests q
    left join gimi_v148_private.state s on s.request_id = q.id
    where q.status = 'open' and not coalesce(q.is_hidden, false)
      and q.created_at <= now() - interval '24 hours' and q.created_at > now() - interval '60 days'
      and (q.expires_at is null or q.expires_at > now())
      and not exists (select 1 from public.offers o where o.request_id = q.id)
      and not coalesce(s.dismissed, false)
      and (s.matched_at is null or s.matched_at < now() - interval '1 day')
    order by s.matched_at nulls first, q.created_at desc
    limit p_limit
  loop
    v_done := v_done + 1;
    delete from gimi_v148_private.picks where request_id = r.id;
    v_words := gimi_v148_private.words(r.title);
    v_cats := array(select k.name from gimi_v148_private.cats k where k.name = r.category or k.parent = r.category
                    or k.name = (select p.parent from gimi_v148_private.cats p where p.name = r.category));
    if v_words <> '' and cardinality(v_cats) > 0 then
      v_and := to_tsquery('russian', v_words);
      v_or := to_tsquery('russian', replace(v_words, ' & ', ' | '));
      if numnode(v_or) > 0 then
        insert into gimi_v148_private.picks(request_id, item_id, rank)
        select r.id, x.id, row_number() over (order by x.ord) from (
          select i.id, row_number() over (order by (i.tsv @@ v_and) desc, ts_rank_cd(i.tsv, v_or) desc,
                 case when coalesce(r.budget, 0) > 0 then abs(i.price - r.budget) else 0 end, i.id) ord
          from gimi_v148_private.items i join gimi_v148_private.feeds f on f.id = i.feed_id
          where gimi_v148_private.labelled(f) and i.gimi_category = any (v_cats)
            and (coalesce(r.budget, 0) <= 0 or i.price <= r.budget * 1.15)
            and i.tsv @@ v_or and (v_stop is null or not i.tsv @@ v_stop)
          order by 2 limit 6) x;
        get diagnostics v_n = row_count;
        if v_n < v_set.min_cards then delete from gimi_v148_private.picks where request_id = r.id; end if;
      end if;
    end if;
    insert into gimi_v148_private.state(request_id, matched_at) values (r.id, now())
      on conflict (request_id) do update set matched_at = now();
  end loop;
  return v_done;
end $$;
revoke all on function gimi_v148_private.match(integer) from public, anon, authenticated;

/* ---------- Сайт: карточки автору желания ---------- */
create function public.gimi_shops_for_v148(p_request uuid, p_view boolean default false) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_req public.requests; v_set gimi_v148_private.settings; v_items jsonb; v_n integer;
begin
  if v_uid is null then return jsonb_build_object('show', false); end if;
  select * into v_req from public.requests where id = p_request;
  if v_req.id is null or v_req.buyer_id <> v_uid or v_req.status <> 'open' then return jsonb_build_object('show', false); end if;
  select * into v_set from gimi_v148_private.settings;
  if not v_set.enabled then return jsonb_build_object('show', false); end if;
  if exists (select 1 from gimi_v148_private.state where request_id = p_request and dismissed) then return jsonb_build_object('show', false, 'dismissed', true); end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name, 'price', i.price, 'currency', i.currency, 'picture', i.picture,
           'shop', f.shop, 'advertiser', f.advertiser, 'erid', f.erid) order by p.rank), '[]'::jsonb), count(*)
    into v_items, v_n
  from gimi_v148_private.picks p join gimi_v148_private.items i on i.id = p.item_id join gimi_v148_private.feeds f on f.id = i.feed_id
  where p.request_id = p_request and gimi_v148_private.labelled(f);
  if v_n < v_set.min_cards then return jsonb_build_object('show', false); end if;
  if p_view then
    insert into gimi_v148_private.views(day, feed_id, category, n)
    select current_date, i.feed_id, i.gimi_category, 1 from gimi_v148_private.picks p join gimi_v148_private.items i on i.id = p.item_id
    where p.request_id = p_request group by i.feed_id, i.gimi_category
    on conflict (day, feed_id, category) do update set n = gimi_v148_private.views.n + 1;
  end if;
  return jsonb_build_object('show', true, 'items', v_items, 'has_offers', exists (select 1 from public.offers o where o.request_id = p_request));
end $$;

create function public.gimi_shops_hide_v148(p_request uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.requests where id = p_request and buyer_id = (select auth.uid())) then return jsonb_build_object('ok', false); end if;
  insert into gimi_v148_private.state(request_id, dismissed) values (p_request, true) on conflict (request_id) do update set dismissed = true;
  delete from gimi_v148_private.picks where request_id = p_request;
  return jsonb_build_object('ok', true);
end $$;

-- Переход: только на адрес товара из фида и только для карточки, которая была подобрана к этому желанию.
create function public.gimi_shops_click_v148(p_item bigint, p_request uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_url text; v_param text; v_feed uuid; v_cat text;
begin
  perform gimi_v148_private.service_only();
  select i.url, f.subid_param, f.id, i.gimi_category into v_url, v_param, v_feed, v_cat
  from gimi_v148_private.picks p join gimi_v148_private.items i on i.id = p.item_id join gimi_v148_private.feeds f on f.id = i.feed_id
  where p.item_id = p_item and p.request_id = p_request and gimi_v148_private.labelled(f) and i.url ~ '^https?://';
  if v_url is null then return jsonb_build_object('ok', false); end if;
  insert into gimi_v148_private.clicks(item_id, request_id, feed_id, category) values (p_item, p_request, v_feed, v_cat);
  return jsonb_build_object('ok', true, 'url', v_url, 'param', v_param);
end $$;

/* ---------- Админка ---------- */
create function public.gimi_shops_admin_v148(p_action text, p_data jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_set gimi_v148_private.settings; v_days integer; v_id uuid; v_owner boolean := public.hochu_is_owner_v11(); v_words text[];
begin
  if (select auth.uid()) is null or not (public.hochu_is_admin() or v_owner) then raise exception 'Нет доступа' using errcode = '42501'; end if;
  if p_action in ('save', 'feed_save', 'feed_delete', 'map') and not v_owner then raise exception 'Настройки меняет владелец площадки' using errcode = '42501'; end if;
  if p_action = 'save' then
    if p_data ? 'stop_words' then
      select coalesce(array_agg(distinct lower(btrim(w))), '{}') into v_words from jsonb_array_elements_text(p_data->'stop_words') w where char_length(btrim(w)) between 2 and 40;
    end if;
    update gimi_v148_private.settings set
      enabled = coalesce((p_data->>'enabled')::boolean, enabled),
      cap = coalesce(least(greatest((p_data->>'cap')::integer, 1000), 1000000), cap),
      min_cards = coalesce(least(greatest((p_data->>'min_cards')::integer, 1), 6), min_cards),
      stop_words = coalesce(v_words[1:500], stop_words), updated_at = now();
  elsif p_action = 'feed_save' then
    v_id := nullif(p_data->>'id', '')::uuid;
    if coalesce(p_data->>'url', '') !~ '^https://' then raise exception 'Адрес фида должен начинаться с https://' using errcode = '22023'; end if;
    if v_id is null then
      insert into gimi_v148_private.feeds(url, shop, advertiser, erid, subid_param, enabled)
      values (left(btrim(p_data->>'url'), 1000), left(btrim(p_data->>'shop'), 80), left(btrim(coalesce(p_data->>'advertiser', '')), 300), left(btrim(coalesce(p_data->>'erid', '')), 100),
              coalesce(nullif(lower(btrim(p_data->>'subid_param')), ''), 'subid'), coalesce((p_data->>'enabled')::boolean, true)) returning id into v_id;
    else
      update gimi_v148_private.feeds set url = left(btrim(p_data->>'url'), 1000), shop = left(btrim(p_data->>'shop'), 80),
        advertiser = left(btrim(coalesce(p_data->>'advertiser', '')), 300), erid = left(btrim(coalesce(p_data->>'erid', '')), 100),
        subid_param = coalesce(nullif(lower(btrim(p_data->>'subid_param')), ''), 'subid'), enabled = coalesce((p_data->>'enabled')::boolean, enabled), updated_at = now()
      where id = v_id;
    end if;
    return jsonb_build_object('ok', true, 'id', v_id);
  elsif p_action = 'feed_delete' then
    delete from gimi_v148_private.feeds where id = (p_data->>'id')::uuid;
    return jsonb_build_object('ok', found);
  elsif p_action = 'cats' then
    return jsonb_build_object('cats', coalesce((select jsonb_agg(jsonb_build_object('id', c.cat_id, 'parent', c.parent_id, 'name', c.name, 'gimi', c.gimi_category,
        'effective', m.gimi_category) order by c.name) from gimi_v148_private.feed_cats c left join gimi_v148_private.cat_map((p_data->>'feed')::uuid) m on m.cat_id = c.cat_id
        where c.feed_id = (p_data->>'feed')::uuid), '[]'::jsonb),
      'site', (select jsonb_agg(name order by coalesce(parent, name), parent nulls first, name) from gimi_v148_private.cats));
  elsif p_action = 'map' then
    if nullif(p_data->>'gimi', '') is not null and not exists (select 1 from gimi_v148_private.cats where name = p_data->>'gimi') then raise exception 'Нет такой категории сайта' using errcode = '22023'; end if;
    update gimi_v148_private.feed_cats set gimi_category = nullif(p_data->>'gimi', '') where feed_id = (p_data->>'feed')::uuid and cat_id = p_data->>'cat';
    return jsonb_build_object('ok', found);
  elsif p_action = 'stats' then
    v_days := case when (p_data->>'days') = '30' then 30 else 7 end;
    return jsonb_build_object('days', v_days,
      'shops', coalesce((select jsonb_agg(x order by x.clicks desc, x.views desc) from (
          select f.shop, coalesce((select sum(n) from gimi_v148_private.views v where v.feed_id = f.id and v.day > current_date - v_days), 0) views,
                 (select count(*) from gimi_v148_private.clicks c where c.feed_id = f.id and c.created_at > now() - make_interval(days => v_days)) clicks
          from gimi_v148_private.feeds f) x), '[]'::jsonb),
      'categories', coalesce((select jsonb_agg(x order by x.clicks desc, x.views desc) from (
          select k.category, sum(k.views) views, sum(k.clicks) clicks from (
            select category, n views, 0 clicks from gimi_v148_private.views where day > current_date - v_days
            union all select category, 0, 1 from gimi_v148_private.clicks where created_at > now() - make_interval(days => v_days)) k
          group by k.category) x), '[]'::jsonb));
  elsif p_action <> 'settings' then raise exception 'Неизвестное действие' using errcode = '22023';
  end if;
  select * into v_set from gimi_v148_private.settings;
  return jsonb_build_object('enabled', v_set.enabled, 'cap', v_set.cap, 'min_cards', v_set.min_cards, 'stop_words', to_jsonb(v_set.stop_words), 'can_save', v_owner,
    'items', (select count(*) from gimi_v148_private.items),
    'items_size', pg_size_pretty(pg_total_relation_size('gimi_v148_private.items')),
    'db_size', pg_size_pretty(pg_database_size(current_database())),
    'feeds', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'url', f.url, 'shop', f.shop, 'advertiser', f.advertiser, 'erid', f.erid, 'subid_param', f.subid_param,
        'enabled', f.enabled, 'needs_marking', not (btrim(f.advertiser) <> '' and btrim(f.erid) <> ''), 'last_import_at', f.last_import_at, 'last_status', f.last_status,
        'items', (select count(*) from gimi_v148_private.items i where i.feed_id = f.id),
        'cats', (select count(*) from gimi_v148_private.feed_cats c where c.feed_id = f.id),
        'mapped', (select count(*) from gimi_v148_private.feed_cats c where c.feed_id = f.id and c.gimi_category is not null)) order by f.created_at)
      from gimi_v148_private.feeds f), '[]'::jsonb));
end $$;

revoke all on function public.gimi_shops_feeds_v148(), public.gimi_shops_begin_v148(uuid), public.gimi_shops_cats_v148(uuid, jsonb),
  public.gimi_shops_upsert_v148(uuid, bigint, jsonb), public.gimi_shops_finish_v148(uuid, bigint, boolean, text), public.gimi_shops_click_v148(bigint, uuid) from public, anon, authenticated;
grant execute on function public.gimi_shops_feeds_v148(), public.gimi_shops_begin_v148(uuid), public.gimi_shops_cats_v148(uuid, jsonb),
  public.gimi_shops_upsert_v148(uuid, bigint, jsonb), public.gimi_shops_finish_v148(uuid, bigint, boolean, text), public.gimi_shops_click_v148(bigint, uuid) to service_role;
revoke all on function public.gimi_shops_for_v148(uuid, boolean), public.gimi_shops_hide_v148(uuid), public.gimi_shops_admin_v148(text, jsonb) from public, anon;
grant execute on function public.gimi_shops_for_v148(uuid, boolean), public.gimi_shops_hide_v148(uuid), public.gimi_shops_admin_v148(text, jsonb) to authenticated;

select cron.schedule('gimi-shops-match-v148', '23 * * * *', 'select gimi_v148_private.match(300)');
