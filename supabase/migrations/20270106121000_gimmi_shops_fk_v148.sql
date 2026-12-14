-- Гимми 148: индекс для внешнего ключа сопоставления категорий фида (замечание советника производительности).
create index if not exists feed_cats_gimi_category_v148 on gimi_v148_private.feed_cats(gimi_category);
