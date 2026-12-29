-- Otkazane skripte: klijent ih ne dobija iz baze (ni skriptu, ni njene komentare, ni upis komentara).
-- Status "canceled" je običan podatak u os.docs, pa tabela ostaje ista. Kad se skripta vrati,
-- klijent je ponovo vidi zajedno sa starim komentarima (ništa se ne briše).
-- Pokreće se u jednoj transakciji; test: tests/otkazane/sql.test.mjs.

create or replace function os.script_canceled(p_id text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from os.docs
    where col = 'scripts' and id = p_id and data->>'status' = 'canceled')
$$;
revoke all on function os.script_canceled(text) from public, anon;
grant execute on function os.script_canceled(text) to authenticated;

-- tim: isto kao do sada; klijent: bez otkazanih
alter policy docs_read on os.docs using (
  ((select os.is_member()) and (
    col <> all (array['notes', 'noteFolders', 'files', 'cal', 'orgTasks'])
    or (data->>'privateTo') is null
    or (data->>'privateTo') = (select os.my_slug())))
  or (
    col = any (array['items', 'reports', 'reportChunks', 'scripts', 'comments', 'creatives', 'creativeComments', 'schedules', 'vault'])
    and client_id = (select os.my_client())
    and (col <> 'scripts' or (data->>'status') is distinct from 'canceled')
    and (col <> 'comments' or not os.script_canceled(data->>'scriptId')))
);

-- klijent ne može da komentariše otkazanu skriptu ni direktnim pozivom
do $do$
declare
  s text := pg_get_functiondef('os.crm_doc(text, text, jsonb)'::regprocedure);
  a text := $x$s.col = 'scripts' and s.id = d->>'scriptId' and s.client_id = cid$x$;
begin
  if s like '%canceled%' then return; end if;
  if position(a in s) = 0 then raise exception 'crm_doc: drugačija verzija funkcije'; end if;
  execute replace(s, a, a || $x$ and s.data->>'status' is distinct from 'canceled'$x$);
end $do$;

-- "Pošalji poruku timu": broj skripti u poruci bez otkazanih
do $do$
declare
  s text := pg_get_functiondef('os.tg_scripts_done(text)'::regprocedure);
  a text := $x$where s.col = 'scripts' and s.data->>'monthId' = p_month$x$;
begin
  if s like '%canceled%' then return; end if;
  if position(a in s) = 0 then raise exception 'tg_scripts_done: drugačija verzija funkcije'; end if;
  execute replace(s, a, a || $x$ and s.data->>'status' is distinct from 'canceled'$x$);
end $do$;
