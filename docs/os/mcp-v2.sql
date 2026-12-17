-- MCP v2 (docs/os/MCP-v2.md), migracija `os_mcp_v2`.
--
-- Samo dodaje: stari os.mcp_write (koristi ga /mcp v1 dok se ne prebaci) ostaje isti, pa
-- os.schema_version() ostaje 1 i nijedan upis ne staje dok se deploy ne završi. Kod v2 zove
-- os.mcp_write2; ako migracija nije primenjena, upis kroz v2 javlja grešku, a čitanje radi.
--
-- os.mcp_write2 u odnosu na os.mcp_write:
--   * kolekcije: sve koje OS menja iz aplikacije, osim vault, models i people;
--   * expect_v: upis samo ako je zapis i dalje na toj verziji (os.docs.v), inače conflict
--     (MCP ponovo pročita i ponovi), da izmena preko Claude-a ne pregazi izmenu iz OS-a;
--   * privatni zapisi (privateTo) važe i za foldere i fajlove General-a, ne samo za stranice.
-- os.mcp_log dobija ms, chars, entity i is_error: jedan red 'call' po pozivu alata.

alter table os.mcp_log
  add column if not exists ms int,
  add column if not exists chars int,
  add column if not exists entity text,
  add column if not exists is_error boolean;

create or replace function os.mcp_write2(p_tool text, p_ops jsonb, p_version integer)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  me text := os.my_slug();
  uid uuid := auth.uid();
  cli text := nullif(auth.jwt() ->> 'client_id', '');
  tok text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  allowed text[] := array[
    'clients', 'items', 'scripts', 'comments', 'creativeComments', 'creatives', 'creativeNotes',
    'entities', 'dayItems', 'days', 'schedules', 'reports', 'reportChunks', 'tasks', 'notes',
    'noteFolders', 'files', 'ledger', 'angles', 'goals', 'cpages', 'leads'];
  priv text[] := array['notes', 'noteFolders', 'files'];
  o jsonb;
  c text;
  i text;
  k text;
  d jsonb;
  cur jsonb;
  cur_v bigint;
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
    if c = any (priv) and not os.priv_writable(c, i, case when k = 'delete' then null else d ->> 'privateTo' end) then
      raise exception 'not_granted' using errcode = '42501';
    end if;

    cur := null;
    cur_v := null;
    select x.data, x.v into cur, cur_v from os.docs x where x.col = c and x.id = i for update;

    if o ? 'expect_v' and jsonb_typeof(o -> 'expect_v') = 'number'
       and (cur is null or cur_v is distinct from (o ->> 'expect_v')::bigint) then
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
      -- deca koju briše os.docs_cascade idu u isti snimak, da ih undo vrati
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
end $function$;

create or replace function os.mcp_log_call(p_tool text, p_entity text, p_ms integer, p_chars integer, p_error boolean)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  me text := os.my_slug();
  uid uuid := auth.uid();
begin
  if uid is null or me is null then
    return;
  end if;
  insert into os.mcp_log (user_id, slug, oauth_client, tool, op, entity, ms, chars, is_error)
  values (uid, me, nullif(auth.jwt() ->> 'client_id', ''), left(coalesce(p_tool, '?'), 40), 'call',
          left(p_entity, 40), greatest(coalesce(p_ms, 0), 0), greatest(coalesce(p_chars, 0), 0), coalesce(p_error, false));
end $function$;

revoke all on function os.mcp_write2(text, jsonb, integer) from public, anon;
revoke all on function os.mcp_log_call(text, text, integer, integer, boolean) from public, anon;
grant execute on function os.mcp_write2(text, jsonb, integer) to authenticated;
grant execute on function os.mcp_log_call(text, text, integer, integer, boolean) to authenticated;
