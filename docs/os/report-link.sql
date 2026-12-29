-- Pregled linka izveštaja (src/app/crm/[client]/izvestaj/[id]/route.ts).
-- service_role namerno nema pristup tabeli os.docs, pa dobija samo ova četiri polja
-- jednog izveštaja, i to kad se poklope i id i klijent. Samo čita; sadržaj ne vraća.
-- Vraćanje: drop function os.report_link_get(text, text);
create or replace function os.report_link_get(p_client text, p_id text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'title', d.data -> 'title',
    'monthId', d.data -> 'monthId',
    'loom', d.data -> 'loom',
    'chunks', d.data -> 'chunks'
  )
  from os.docs d
  where d.col = 'reports' and d.id = p_id and d.client_id = p_client
$$;

revoke all on function os.report_link_get(text, text) from public, anon, authenticated;
grant execute on function os.report_link_get(text, text) to service_role;
