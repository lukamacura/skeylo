-- Daily i Weekly Organisation (org.js + MCP org_task). Primenjuje se jednom; kompatibilno sa kodom
-- koji je trenutno u produkciji (stari OS ne čita orgTasks, pa se ništa ne menja dok ne stigne deploy).
-- Šema tabela se ne menja: taskovi žive u os.docs, col = 'orgTasks', jedan dokument = jedan task
--   { owner, privateTo, scope: day|week, date: YYYY-MM-DD (za week ponedeljak), title, note,
--     status: open|done|missed, order, doneAt, missedAt, movedFrom, carriedTo, createdAt, updatedAt }
--  1. čitanje: orgTasks se dodaje u privatne kolekcije politike docs_read (tuđi privateTo se ne vidi,
--     ni kroz OS ni kroz MCP ni kroz realtime)
--  2. upis: os.org_guard kao os.cal_guard: vlasnik je onaj ko piše, privateTo = vlasnik, tuđ task
--     ne može da se menja ni briše (OS doc_* i MCP mcp_write2 idu kroz isti okidač)
--  3. MCP: orgTasks u listi kolekcija os.mcp_write2 (sve ostalo isto kao u produkciji 19.12.2026.)
--  4. indeks po (owner, scope, date) samo za orgTasks
--  5. flag: calCfg/filip.features.organisation = true (kalendar čuva nepoznate ključeve pri snimanju)
-- Provera pre: select count(*) from os.docs where col = 'orgTasks';  -- 0
-- Povratak: docs_read bez 'orgTasks' (isti izraz), drop trigger docs_org_guard_w/_d on os.docs,
--   drop function os.org_guard(), os.mcp_write2 iz docs/sastanci/sastanci.sql, drop index os.docs_org_idx,
--   update os.docs set data = data #- '{features,organisation}' where col = 'calCfg' and id = 'filip'.

begin;

-- 1. čitanje
alter policy docs_read on os.docs using (
  ((( select os.is_member() as is_member)
    and ((col <> all (array['notes'::text, 'noteFolders'::text, 'files'::text, 'cal'::text, 'orgTasks'::text]))
      or ((data ->> 'privateTo'::text) is null)
      or ((data ->> 'privateTo'::text) = ( select os.my_slug() as my_slug))))
  or ((col = any (array['items'::text, 'reports'::text, 'reportChunks'::text, 'scripts'::text, 'comments'::text,
                        'creatives'::text, 'creativeComments'::text, 'schedules'::text, 'vault'::text]))
      and (client_id = ( select os.my_client() as my_client))))
);

-- 2. upis: samo vlasnik
create or replace function os.org_guard()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  me text;
begin
  if auth.uid() is null or pg_trigger_depth() > 1 then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  me := os.my_slug();
  if me is null then
    raise exception 'not_granted' using errcode = '42501';
  end if;
  if tg_op in ('UPDATE', 'DELETE') and old.data ->> 'owner' is distinct from me then
    raise exception 'not_granted' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  if coalesce(new.data ->> 'owner', '') = '' then
    new.data := new.data || jsonb_build_object('owner', me);
  end if;
  if new.data ->> 'owner' is distinct from me then
    raise exception 'not_granted' using errcode = '42501';
  end if;
  new.data := new.data || jsonb_build_object('privateTo', me);
  return new;
end $function$;

drop trigger if exists docs_org_guard_w on os.docs;
drop trigger if exists docs_org_guard_d on os.docs;
create trigger docs_org_guard_w before insert or update on os.docs
  for each row when (new.col = 'orgTasks') execute function os.org_guard();
create trigger docs_org_guard_d before delete on os.docs
  for each row when (old.col = 'orgTasks') execute function os.org_guard();

-- 3. MCP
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
    'noteFolders', 'files', 'ledger', 'angles', 'goals', 'cpages', 'leads', 'cal',
    'meetings', 'meetingNotes', 'orgTasks'];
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


-- 4. indeks
create index if not exists docs_org_idx on os.docs ((data ->> 'owner'), (data ->> 'scope'), (data ->> 'date'))
  where col = 'orgTasks';

-- 5. flag za Filipa (dokument kalendara se pravi ako ga nema; ostala podešavanja ostaju podrazumevana)
insert into os.docs (col, id, data, v, updated_at)
values ('calCfg', 'filip', jsonb_build_object('order', 0, 'features', jsonb_build_object('organisation', true)),
        nextval('os.docs_v'), now())
on conflict (col, id) do update
  set data = os.docs.data || jsonb_build_object('features',
        coalesce(os.docs.data -> 'features', '{}'::jsonb) || jsonb_build_object('organisation', true)),
      v = nextval('os.docs_v'), updated_at = now();

commit;
