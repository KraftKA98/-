-- Аудит 164.3.117, п. 784: поиск по словам, готовый к тысячам желаний.
-- Было: на каждый поиск база заново приводила к одному виду (ё/е, айфон/iphone, знаки) текст каждого открытого желания и
-- перебирала все его слова в поисках опечатки. Стало: приведённый текст хранится рядом с желанием (search_words, база
-- пересчитывает его сама), а перебор слов с опечаткой идёт только там, где совпала хотя бы половина искомого слова: одна
-- правка не может испортить обе половины сразу. Правила совпадения и список найденного — прежние.
set local lock_timeout = '2s';

alter table public.requests add column search_words text
  generated always as (public.gimmi_words_v149(title || ' ' || description || ' ' || category || ' ' || city)) stored;
comment on column public.requests.search_words is 'П. 784: название, описание, категория и город, приведённые к виду для поиска';
-- Каталог работает с правами посетителя. Столбец собран только из тех, что ему и так открыты.
grant select (search_words) on public.requests to anon, authenticated;

-- То же правило, что gimmi_match_v149, но текст уже приведён.
create function public.gimmi_match_ready(p_words text, q text[])
returns boolean language plpgsql immutable strict set search_path = '' as $function$
declare term text; w text; pos int; half int; ok boolean; ws text[];
begin
 if cardinality(q)=0 then return true; end if;
 if cardinality(q)>256 then return false;end if;
 if strpos(replace(p_words,' ',''),array_to_string(q,''))>0 then return true; end if;
 foreach term in array q loop
   if strpos(p_words,term)>0 then continue; end if;
   half:=length(term)/2;
   -- Слово с одной правкой сохраняет начало или конец искомого: нет ни того ни другого — перебирать слова незачем.
   if strpos(' '||p_words,' '||left(term,half))=0 and strpos(p_words||' ',substr(term,half+1)||' ')=0 then return false; end if;
   if term!~'^[a-zа-я]{5,40}$' then return false; end if;
   ok:=false; ws:=coalesce(ws,string_to_array(p_words,' '));
   foreach w in array ws loop
     if abs(length(w)-length(term))>1 or w!~'^[a-zа-я]{4,41}$' then continue; end if;
     pos:=1;
     while pos<=least(length(w),length(term)) and substr(term,pos,1)=substr(w,pos,1) loop pos:=pos+1; end loop;
     if substr(term,pos+(length(term)>=length(w))::int)=substr(w,pos+(length(w)>=length(term))::int) then ok:=true;exit;end if;
   end loop;
   if not ok then return false; end if;
 end loop;
 return true;
end $function$;
revoke all on function public.gimmi_match_ready(text, text[]) from public;
grant execute on function public.gimmi_match_ready(text, text[]) to anon, authenticated;

create or replace function pg_temp.patch(p_fn regprocedure, p_from text, p_to text)
returns void language plpgsql as $function$
declare v_def text := replace(pg_get_functiondef(p_fn), E'\r', ''); v_n integer;
begin
  if position(p_to in v_def) > 0 then return; end if;
  v_n := (length(v_def) - length(replace(v_def, p_from, ''))) / length(p_from);
  if v_n <> 1 then raise exception '%: ожидалось одно совпадение, найдено %', p_fn, v_n; end if;
  execute replace(v_def, p_from, p_to);
end $function$;
select pg_temp.patch('public.gimi_catalog_v138(jsonb,integer)',
  'public.gimmi_match_v149(concat_ws('' '',r.title,r.description,r.category,r.city),q)', 'public.gimmi_match_ready(r.search_words,q)');
