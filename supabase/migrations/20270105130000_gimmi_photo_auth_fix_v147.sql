-- Гимми 147, правка: Postgres не принимает в регулярном выражении повтор больше 255, поэтому длина подписи проверяется отдельно.
-- Заодно функция проверки сообщает, есть ли у неё ключ Яндекса: без ключа дневной счётчик не расходуется.
alter table gimi_v147_private.prints drop constraint if exists prints_sig_check;
alter table gimi_v147_private.prints add constraint prints_sig_check check (char_length(sig) = 256 and sig ~ '^[0-9a-f]+$');
drop function if exists public.gimi_photo_print_v147(text, text, text, text, text);
create function public.gimi_photo_print_v147(p_bucket text, p_path text, p_hash text, p_sig text, p_source text default 'server', p_web boolean default true) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_owner uuid; v_offer uuid; v_set gimi_v147_private.settings; v_bands integer[]; v_cands jsonb; v_web text := 'off'; v_pages jsonb; v_n integer;
  v_today date := (now() at time zone 'Asia/Yekaterinburg')::date; v_condition text := '';
begin
  perform gimi_v147_private.service_only();
  if p_bucket not in ('hochu-offer-images', 'hochu-request-images') or p_hash !~ '^[0-9a-f]{16}$' or char_length(p_sig) <> 256 or p_sig !~ '^[0-9a-f]+$' then return jsonb_build_object('ok', false, 'reason', 'bad_input'); end if;
  if not exists (select 1 from storage.objects where bucket_id = p_bucket and name = p_path) then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  v_owner := split_part(p_path, '/', 1)::uuid;
  select * into v_set from gimi_v147_private.settings;
  select array_agg(i * 256 + get_byte(decode(p_hash, 'hex'), i)) into v_bands from generate_series(0, 7) i;
  insert into gimi_v147_private.prints(bucket, path, owner_id, hash, bands, sig, source) values (p_bucket, p_path, v_owner, p_hash, v_bands, p_sig, case when p_source = 'client' then 'client' else 'server' end)
    on conflict (bucket, path) do update set hash = excluded.hash, bands = excluded.bands, sig = excluded.sig, source = excluded.source, created_at = now();
  select coalesce(jsonb_agg(jsonb_build_object('bucket', c.bucket, 'path', c.path, 'owner', c.owner_id, 'sig', c.sig, 'distance', c.d) order by c.d, c.created_at), '[]'::jsonb) into v_cands
  from (select p.bucket, p.path, p.owner_id, p.sig, p.created_at, gimi_v147_private.hamming(p.hash, p_hash) d
        from gimi_v147_private.prints p
        where p.bands && v_bands and p.owner_id <> v_owner and not (p.bucket = p_bucket and p.path = p_path)
          and gimi_v147_private.hamming(p.hash, p_hash) <= v_set.max_distance
        order by d, p.created_at limit 20) c;
  if p_bucket = 'hochu-offer-images' then
    begin v_offer := split_part(p_path, '/', 2)::uuid; exception when others then v_offer := null; end;
    select case when o.description ~* 'Состояние:\s*(б\s*/?\s*у|подерж)' or r.description ~* 'Состояние:\s*(б\s*/?\s*у|подерж)' then 'used'
                when o.description ~* 'Состояние:\s*нов' or r.description ~* 'Состояние:\s*нов' then 'new' else '' end
      into v_condition from public.offers o join public.requests r on r.id = o.request_id where o.id = v_offer;
    -- Слой 2: только первое фото отклика, только когда включён, и не чаще дневного лимита. Результат по тому же отпечатку берётся из памяти.
    if v_set.layer2 and p_web and v_offer is not null and not exists (select 1 from gimi_v147_private.marks m where m.offer_id = v_offer and m.path <> p_path and m.level in ('ads', 'web', 'own')) then
      select pages into v_pages from gimi_v147_private.web_cache where hash = p_hash and checked_at > now() - interval '90 days';
      if found then v_web := 'cached';
      else
        insert into gimi_v147_private.usage(day, n) values (v_today, 1) on conflict (day) do update set n = gimi_v147_private.usage.n + 1 where gimi_v147_private.usage.n < v_set.daily_limit returning n into v_n;
        v_web := case when v_n is null or v_n > v_set.daily_limit then 'limit' else 'call' end;
      end if;
    end if;
  end if;
  return jsonb_build_object('ok', true, 'owner', v_owner, 'offer', v_offer, 'candidates', v_cands, 'web', v_web, 'pages', coalesce(v_pages, '[]'::jsonb), 'condition', coalesce(v_condition, ''),
    'min_similarity', v_set.min_similarity, 'ads', to_jsonb(v_set.ads), 'shops', to_jsonb(v_set.shops));
end $$;
revoke all on function public.gimi_photo_print_v147(text, text, text, text, text, boolean), public.gimi_photo_mark_v147(text, text, text, text, jsonb, jsonb, text, boolean), public.gimi_photo_pending_v147(text, integer) from public, anon, authenticated;
grant execute on function public.gimi_photo_print_v147(text, text, text, text, text, boolean), public.gimi_photo_mark_v147(text, text, text, text, jsonb, jsonb, text, boolean), public.gimi_photo_pending_v147(text, integer) to service_role;
