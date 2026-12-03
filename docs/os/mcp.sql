-- Skeylo OS MCP (skeylo.com/mcp): verzija šeme, log upisa i poništavanje.
-- Primenjeno kao migracija os_mcp. Server (src/lib/os-mcp) radi samo sa tokenom
-- prijavljene osobe; ove funkcije su security definer kao doc_set i same proveravaju
-- članstvo u timu (os.my_slug()). Klijentski nalozi (CRM) i anon ne mogu ništa.

-- Verzija baze za koju je pisan kod (src/lib/os-schema.ts OS_SCHEMA.version).
-- Svaka migracija koja menja kolekcije, polja ili os.mcp_* podiže oba broja u istom commitu.
create or replace function os.schema_version()
returns int
language sql
immutable
set search_path to ''
as $$ select 1 $$;

revoke execute on function os.schema_version() from public, anon;
grant execute on function os.schema_version() to authenticated;

-- Ko je, kojim alatom, kada i koji dokument menjao preko Claude-a.
create table if not exists os.mcp_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid,
  slug text,
  oauth_client text,
  tool text not null,
  op text not null, -- set | patch | delete | undo
  col text,
  doc_id text,
  undo_token text
);
create index if not exists mcp_log_at on os.mcp_log (at desc);
alter table os.mcp_log enable row level security;
revoke all on os.mcp_log from public, anon, authenticated;
grant select on os.mcp_log to authenticated;
drop policy if exists mcp_log_team_read on os.mcp_log;
create policy mcp_log_team_read on os.mcp_log
  for select to authenticated using ((select os.is_member()));

-- Stanje pre svakog MCP upisa. undo_token važi 24 sata; red ostaje i posle toga, pa se
-- ono što je Claude obrisao uvek može vratiti ručno (ops[].before).
create table if not exists os.mcp_undo (
  token text primary key,
  user_id uuid not null,
  slug text,
  tool text not null,
  at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  ops jsonb not null -- [{col, id, before (null = nije postojao), v (verzija posle upisa, null = obrisan)}]
);
alter table os.mcp_undo enable row level security;
revoke all on os.mcp_undo from public, anon, authenticated;

-- Jedan MCP upis = jedna transakcija: sve operacije ili nijedna.
-- p_ops: [{op: set|patch|delete, col, id, data?, expect?: {field, value}}]
--   set    = ceo dokument (nov ili zamena), kao doc_set
--   patch  = spajanje polja u postojeći dokument, kao doc_update
--   delete = brisanje; deca koju briše docs_cascade (komentari skripte, delovi izveštaja…)
--            se pamte zajedno sa dokumentom, pa ih undo vraća
--   expect = upis samo ako je polje i dalje ta vrednost (kao doc_update_if), inače 'conflict'
-- Vraća {undo_token, v}.
create or replace function os.mcp_write(p_tool text, p_ops jsonb, p_version int)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  me text := os.my_slug();
  uid uuid := auth.uid();
  cli text := nullif(auth.jwt() ->> 'client_id', '');
  tok text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  allowed text[] := array['scripts', 'tasks', 'comments', 'creativeComments', 'creativeNotes', 'reports', 'reportChunks', 'notes'];
  o jsonb;
  c text;
  i text;
  k text;
  d jsonb;
  cur jsonb;
  nv bigint;
  last_v bigint;
  ch record;
  snaps jsonb := '[]'::jsonb;
begin
  if uid is null or me is null then
    raise exception 'not_granted' using errcode = '42501';
  end if;
  if p_version is distinct from os.schema_version() then
    raise exception 'schema_mismatch:%', os.schema_version() using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_ops) is distinct from 'array' or jsonb_array_length(p_ops) not between 1 and 300 then
    raise exception 'bad_ops' using errcode = '22023';
  end if;

  for o in select value from jsonb_array_elements(p_ops) loop
    c := o ->> 'col';
    i := o ->> 'id';
    k := o ->> 'op';
    d := o -> 'data';
    if c is null or not (c = any (allowed)) or i is null or char_length(i) not between 1 and 64 then
      raise exception 'not_granted' using errcode = '42501';
    end if;
    if c = 'notes' and not os.priv_writable(c, i, case when k = 'delete' then null else d ->> 'privateTo' end) then
      raise exception 'not_granted' using errcode = '42501';
    end if;

    select data into cur from os.docs where col = c and id = i for update;

    if o ? 'expect' and (
      cur is null
      or coalesce(cur ->> (o -> 'expect' ->> 'field'), '') is distinct from coalesce(o -> 'expect' ->> 'value', '')
    ) then
      raise exception 'conflict:%/%', c, i using errcode = 'P0001';
    end if;

    if k = 'set' then
      if jsonb_typeof(d) is distinct from 'object' then
        raise exception 'bad_ops' using errcode = '22023';
      end if;
      nv := nextval('os.docs_v');
      insert into os.docs (col, id, data, v, updated_at, updated_by)
      values (c, i, d, nv, now(), uid)
      on conflict (col, id) do update
        set data = excluded.data, v = nv, updated_at = now(), updated_by = uid;
      snaps := snaps || jsonb_build_array(jsonb_build_object('col', c, 'id', i, 'before', cur, 'v', nv));
    elsif k = 'patch' then
      if cur is null then
        raise exception 'not_found:%/%', c, i using errcode = 'P0002';
      end if;
      if jsonb_typeof(d) is distinct from 'object' then
        raise exception 'bad_ops' using errcode = '22023';
      end if;
      nv := nextval('os.docs_v');
      update os.docs set data = data || d, v = nv, updated_at = now(), updated_by = uid
      where col = c and id = i;
      snaps := snaps || jsonb_build_array(jsonb_build_object('col', c, 'id', i, 'before', cur, 'v', nv));
    elsif k = 'delete' then
      if cur is null then
        raise exception 'not_found:%/%', c, i using errcode = 'P0002';
      end if;
      for ch in
        select x.col, x.id, x.data from os.docs x
        where (c = 'scripts' and x.col = 'comments' and x.data ->> 'scriptId' = i)
           or (c = 'creatives' and x.col in ('creativeComments', 'creativeNotes') and x.data ->> 'creativeId' = i)
           or (c = 'reports' and x.col = 'reportChunks' and x.data ->> 'reportId' = i)
      loop
        snaps := snaps || jsonb_build_array(jsonb_build_object('col', ch.col, 'id', ch.id, 'before', ch.data, 'v', null));
      end loop;
      delete from os.docs where col = c and id = i;
      nv := nextval('os.docs_v');
      snaps := snaps || jsonb_build_array(jsonb_build_object('col', c, 'id', i, 'before', cur, 'v', null));
    else
      raise exception 'bad_ops' using errcode = '22023';
    end if;

    insert into os.mcp_log (user_id, slug, oauth_client, tool, op, col, doc_id, undo_token)
    values (uid, me, cli, p_tool, k, c, i, tok);
    last_v := nv;
  end loop;

  insert into os.mcp_undo (token, user_id, slug, tool, expires_at, ops)
  values (tok, uid, me, p_tool, now() + interval '24 hours', snaps);

  return jsonb_build_object('undo_token', tok, 'v', last_v);
end $$;

revoke execute on function os.mcp_write(text, jsonb, int) from public, anon;
grant execute on function os.mcp_write(text, jsonb, int) to authenticated;

-- Vraća stanje pre MCP upisa (samo osoba koja je upisala, u roku od 24 sata, jednom).
-- Ako je neko posle toga menjao isti dokument, ništa se ne vraća ('undo_changed').
create or replace function os.mcp_undo(p_token text, p_version int)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  me text := os.my_slug();
  uid uuid := auth.uid();
  cli text := nullif(auth.jwt() ->> 'client_id', '');
  u os.mcp_undo;
  s jsonb;
  cv bigint;
  nv bigint;
  n int := 0;
begin
  if uid is null or me is null then
    raise exception 'not_granted' using errcode = '42501';
  end if;
  if p_version is distinct from os.schema_version() then
    raise exception 'schema_mismatch:%', os.schema_version() using errcode = 'P0001';
  end if;
  select * into u from os.mcp_undo where token = p_token for update;
  if not found or u.user_id is distinct from uid then
    raise exception 'undo_unknown' using errcode = 'P0002';
  end if;
  if u.used_at is not null then
    raise exception 'undo_used' using errcode = 'P0001';
  end if;
  if u.expires_at < now() then
    raise exception 'undo_expired' using errcode = 'P0001';
  end if;

  for s in select value from jsonb_array_elements(u.ops) loop
    if s ->> 'v' is not null then
      select v into cv from os.docs where col = s ->> 'col' and id = s ->> 'id' for update;
      if cv is distinct from (s ->> 'v')::bigint then
        raise exception 'undo_changed:%/%', s ->> 'col', s ->> 'id' using errcode = 'P0001';
      end if;
    end if;
  end loop;

  for s in select e.value from jsonb_array_elements(u.ops) with ordinality e(value, ord) order by e.ord desc loop
    if jsonb_typeof(s -> 'before') is distinct from 'object' then
      delete from os.docs where col = s ->> 'col' and id = s ->> 'id';
    else
      nv := nextval('os.docs_v');
      insert into os.docs (col, id, data, v, updated_at, updated_by)
      values (s ->> 'col', s ->> 'id', s -> 'before', nv, now(), uid)
      on conflict (col, id) do update
        set data = excluded.data, v = nv, updated_at = now(), updated_by = uid;
    end if;
    n := n + 1;
  end loop;

  update os.mcp_undo set used_at = now() where token = p_token;
  insert into os.mcp_log (user_id, slug, oauth_client, tool, op, col, doc_id, undo_token)
  values (uid, me, cli, 'undo', 'undo', u.ops -> -1 ->> 'col', u.ops -> -1 ->> 'id', p_token);

  return jsonb_build_object(
    'restored', n,
    'tool', u.tool,
    'docs', (select jsonb_agg(jsonb_build_object('col', e ->> 'col', 'id', e ->> 'id')) from jsonb_array_elements(u.ops) e)
  );
end $$;

revoke execute on function os.mcp_undo(text, int) from public, anon;
grant execute on function os.mcp_undo(text, int) to authenticated;
