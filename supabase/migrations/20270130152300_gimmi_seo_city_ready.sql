-- Порог города для сборки публичных страниц. Только да/нет; сведения об авторах не выдаются.
create function gimmi_pure.city_key(p_city text) returns text
language sql immutable security definer set search_path = '' as $$
  select btrim(regexp_replace(regexp_replace(regexp_replace(translate(replace(lower(gimmi_pure.clean_line(p_city)), 'ё', 'е'), '‐‑‒–—−', '------'), '[[:space:]]*-[[:space:]]*', '-', 'g'), '^(г\.[[:space:]]*|г[[:space:]]+|город[[:space:]]+)', ''), '[.,;:]+$', ''))
$$;
revoke all on function gimmi_pure.city_key(text) from public, anon, authenticated;
create function public.gimmi_seo_city_ready(p_city text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when p_city is null or char_length(p_city) not between 2 and 60 then false else
    exists (select 1 from public.requests r join gimmi_v157_private.publicity p on p.user_id=r.buyer_id and p.seo is true
      where r.status='open' and not r.is_hidden and r.expired_at is null and (r.expires_at is null or r.expires_at > statement_timestamp())
      and gimmi_pure.city_key(r.city) = gimmi_pure.city_key(p_city)
      and exists (select 1 from gimmi_v157_private.consents c where c.user_id=r.buyer_id and c.doc='publicity' and c.revoked_at is null and c.details->>'seo_opt_in'='true')
      having count(distinct r.buyer_id) >= 3) end
$$;
revoke all on function public.gimmi_seo_city_ready(text) from public, anon, authenticated;
grant execute on function public.gimmi_seo_city_ready(text) to anon, authenticated;
