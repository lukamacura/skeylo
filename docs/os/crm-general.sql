-- CRM klijenta: General (folderi + fajlovi) iz perioda klijenta, od decembra 2026.
-- Migracija na Supabase-u: os_crm_general (12. 12. 2026).
--
-- General dokumenti (noteFolders, files) nemaju clientId, pa ih pravilo docs_read ne daje
-- klijentu. Ova funkcija vraća samo:
--   - dokumente perioda (items, type = month) klijenta koji je prijavljen (os.my_client()),
--   - od decembra 2026 (year * 100 + month >= 202612; novembar i ranije se ne vide),
--   - bez ličnih ("Samo za tebe", privateTo) i bez javnog linka foldera (share).
-- Stranice (notes) se ne vraćaju: CRM pokazuje foldere i fajlove, kao javni link foldera.
-- Ništa ne upisuje; član tima (my_client() = null) dobija prazan niz.

create or replace function os.crm_general()
returns jsonb
language sql
stable
security definer
set search_path to ''
as $$
  with sp as (
    select i.id
    from os.docs i
    where i.col = 'items'
      and i.client_id = os.my_client()
      and i.data->>'type' = 'month'
      and coalesce(i.data->>'year', '') ~ '^\d{4}$'
      and coalesce(i.data->>'month', '') ~ '^\d{1,2}$'
      and (i.data->>'year')::int * 100 + (i.data->>'month')::int >= 202612
  )
  select coalesce(
    jsonb_agg(jsonb_build_object('col', d.col, 'id', d.id, 'v', d.v, 'data', d.data - 'share')),
    '[]'::jsonb
  )
  from os.docs d
  where d.col in ('noteFolders', 'files')
    and d.data->>'privateTo' is null
    and d.data->>'spaceId' in (select id from sp);
$$;

revoke all on function os.crm_general() from public, anon;
grant execute on function os.crm_general() to authenticated;
