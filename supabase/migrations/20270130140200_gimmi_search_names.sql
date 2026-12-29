-- Аудит 119, п. 826: «айпад», «макбук», «плейстейшен», «роборок» и другие названия по-русски находят то же, что и латиницей.
-- Словарь один — в gimmi_words_v149: по нему приводятся желания в каталоге, запрос, сохранённые поиски, слежение за группами
-- и подбор. Копия для списка на экране — catalog-v149.js (NAMES_V164), равенство держит search_words_v164_test.mjs.
-- Заменяются только целые слова (с обычным русским окончанием): внутри других слов ничего не меняется.
set local lock_timeout = '2s';
create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  if position(p_to in v_def) > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;

create or replace function public.gimmi_words_v149(t text) returns text
language plpgsql immutable strict set search_path = '' as $function$
declare s text:=replace(lower(pg_catalog.normalize(t,'NFKC')),'ё','е');
 names constant text:='ipad|айпад|айпед;macbook|макбук;airpods|аирподс|эйрподс|эирподс|аирпод|эйрпод;imac|аймак;playstation|плейстейшен|плейстейшн|плейстешен|плейстешн|плэйстейшен|плэйстейшн;xbox|иксбокс|эксбокс;nintendo|нинтендо;roborock|роборок;xiaomi|ксиаоми|ксиоми|шаоми;redmi|редми;galaxy|галакси;huawei|хуавей|хуавэй;honor|хонор;lenovo|леново;asus|асус;acer|эйсер|асер;sony|сони;dyson|дайсон;bosch|бош;philips|филипс;karcher|керхер|кархер|kärcher;makita|макит;gopro|гопро;ikea|икеа|икея|икеи|икею;lego|лего;nike|найк;adidas|адидас;canon|кэнон;nikon|никон;toyota|тойот;hyundai|хендай|хендэ|хундай';
 pair text; name text; word text;
begin
 s:=regexp_replace(regexp_replace(regexp_replace(regexp_replace(s,'айфон(ы|а|ов)?','iphone','g'),'самсун[гк]','samsung','g'),'к?сяоми','xiaomi','g'),'эпп?л','apple','g');
 s:=regexp_replace(regexp_replace(s,'([а-яa-z])([0-9])','\1 \2','g'),'([0-9])([а-яa-z])','\1 \2','g');
 s:=regexp_replace(s,'[^[:alnum:]]+',' ','g');
 -- Одна проверка на весь словарь: в большинстве текстов этих названий нет, и замены не нужны.
 if s ~ ('\m('||replace(names,';','|')||')') then
   foreach pair in array string_to_array(names,';') loop
     name:=split_part(pair,'|',1);
     foreach word in array string_to_array(pair,'|') loop
       if word<>name and strpos(s,word)>0 then s:=regexp_replace(s,'\m'||word||'(а|у|е|ы|и|ом|ой|ов|ами|ах)?\M',name,'g'); end if;
     end loop;
   end loop;
 end if;
 s:=regexp_replace(regexp_replace(regexp_replace(s,'\m(промакс|promax)\M','pro max','g'),'\mпро\M','pro','g'),'\mмакс\M','max','g');
 return trim(regexp_replace(regexp_replace(regexp_replace(s,'\mплюс\M','plus','g'),'\mмини\M','mini','g'),'\mультра\M','ultra','g'));
end $function$;
-- Приведённый текст хранится рядом с желанием и сам не пересчитывается, когда меняется правило: пересоздаём столбец.
alter table public.requests drop column search_words;
alter table public.requests add column search_words text
  generated always as (public.gimmi_words_v149(title || ' ' || description || ' ' || category || ' ' || city)) stored;
comment on column public.requests.search_words is 'П. 784: название, описание, категория и город, приведённые к виду для поиска';
grant select (search_words) on public.requests to anon, authenticated;
-- Слова слежения за группами сохранены по старому правилу — приводим к новому (одинаковые после замены не задваиваем).
delete from gimmi_market.watches w using gimmi_market.watches o
 where w.actor = o.actor and w.id > o.id
   and public.gimmi_words_v149(w.term) = public.gimmi_words_v149(o.term) and public.gimmi_words_v149(w.city) = public.gimmi_words_v149(o.city);
update gimmi_market.watches set term = public.gimmi_words_v149(term), city = public.gimmi_words_v149(city)
 where (term, city) is distinct from (public.gimmi_words_v149(term), public.gimmi_words_v149(city));

-- Запрос приводит и сервер: старая вкладка присылает «айпад» как есть.
select pg_temp.patch('public.gimi_catalog_v138(jsonb,integer)',
  'q text[] := array(select jsonb_array_elements_text(p_filter->''terms''));',
  'q text[] := string_to_array(public.gimmi_words_v149(left(array_to_string(array(select jsonb_array_elements_text(p_filter->''terms'')),'' ''),20000)),'' '');');
-- Сохранённый поиск находит то же, что каталог: сравнение ещё и по приведённым словам.
select pg_temp.patch('hochu_search_private.matches(public.saved_searches,public.requests)',
  'if s.query<>'''' and strpos(full_text,hochu_search_private.words(s.query))=0 then',
  'if s.query<>'''' and strpos(full_text,hochu_search_private.words(s.query))=0 and strpos(r.search_words,public.gimmi_words_v149(s.query))=0 then');
