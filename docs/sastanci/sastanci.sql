-- Utorak sastanci (meetings + meetingNotes u os.docs). Primenjuje se jednom, posle deploya koda.
-- Šema tabela se ne menja: nove kolekcije žive u os.docs kao i sve ostalo.
--  * čitanje: docs_read već pušta člana tima na sve kolekcije osim tuđih privatnih; klijent vidi
--    samo svoje items/reports/... iz liste, pa sastanke i note-ove nikad ne vidi (bez izmene)
--  * OS upis ide kroz os.doc_set/doc_update (bez liste kolekcija, bez izmene)
--  * MCP upis (os.mcp_write2) ima listu kolekcija: dodaju se meetings i meetingNotes
--  * Telegram: note-ovi ne idu na Telegram (tg.on_doc gleda samo tasks i leads); jedan podsetnik
--    dan pre sastanka u 20h: "Sutra sastanak sa ILS u 18:00 · N note-ova" (tg.meet_reminder)
-- Povratak: ponovo pokrenuti os.mcp_write2 i tg.tick iz docs/kalendar/kalendar.sql i
-- docs/telegram/skeylo-telegram.sql (pre ove izmene), drop function tg.meet_reminder(date, int).

begin;

-- 1. MCP: meetings i meetingNotes u listi kolekcija (sve ostalo isto kao u produkciji 18.12.2026.)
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
    'meetings', 'meetingNotes'];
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

-- 2. Telegram: podsetnik dan pre sastanka (sat: tg.cfg meet_hour, podrazumevano 20).
--    Ključ meet:{sastanak}:{datum} znači jedan podsetnik po sastanku, i kad se datum pomeri.
create or replace function tg.meet_reminder(p_dt date, p_hr int)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  mh int := coalesce(nullif(tg.c('meet_hour'), '')::int, 20);
  m record;
  n int;
  who text;
begin
  if p_hr < mh then return; end if;
  for m in
    select d.id, d.data
    from os.docs d
    where d.col = 'meetings'
      and coalesce(d.data->>'status', 'open') <> 'closed'
      and d.data->>'date' = to_char(p_dt + 1, 'YYYY-MM-DD')
  loop
    if exists (select 1 from tg.out where key = 'meet:' || m.id || ':' || (m.data->>'date')) then
      continue;
    end if;
    select count(*) into n from os.docs x where x.col = 'meetingNotes' and x.data->>'meetingId' = m.id;
    select coalesce(c.data->>'short', case when c.id = 'ils' then 'ILS' end, c.data->>'name', 'klijentom')
      into who from os.docs c where c.col = 'clients' and c.id = m.data->>'clientId';
    perform tg.push(
      'meet:' || m.id || ':' || (m.data->>'date'),
      'meet',
      '🗓️ <b>Sutra sastanak sa ' || tg.h(coalesce(who, 'klijentom')) || '</b> u '
        || tg.h(coalesce(nullif(m.data->>'time', ''), '18:00'))
        || ' · ' || n || ' ' || tg.pl(n, 'note', 'note-a', 'note-ova'),
      null, null, false);
  end loop;
end $function$;

-- 3. tg.tick: isto kao u produkciji 18.12.2026. + podsetnik za sastanke
create or replace function tg.tick()
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  ln  timestamp := tg.lnow();
  dt  date := ln::date;
  hr  int := extract(hour from ln)::int;
  dow int := extract(isodow from ln)::int;
  bh  int := coalesce(nullif(tg.c('brief_hour'), '')::int, 8);
  wh  int := coalesce(nullif(tg.c('week_hour'), '')::int, 9);
  wd  int := coalesce(nullif(tg.c('week_dow'), '')::int, 1);
begin
  begin perform tg.reconcile();     exception when others then raise warning 'tg.reconcile: %', sqlerrm; end;
  begin perform tg.scan_events();   exception when others then raise warning 'tg.scan_events: %', sqlerrm; end;
  begin perform tg.scan_comments(); exception when others then raise warning 'tg.scan_comments: %', sqlerrm; end;
  begin perform tg.scan_crm();      exception when others then raise warning 'tg.scan_crm: %', sqlerrm; end;
  begin perform tg.meet_reminder(dt, hr); exception when others then raise warning 'tg.meet_reminder: %', sqlerrm; end;

  begin
    if hr >= bh and hr < bh + 4
       and dow::text = any (string_to_array(replace(coalesce(tg.c('brief_days'), '1,2,3,4,5'), ' ', ''), ','))
       and not exists (select 1 from tg.out where key = 'brief:' || dt) then
      perform tg.push('brief:' || dt, 'brief', tg.brief(dt), null, null, false);
    end if;
    if dow = wd and hr >= wh and hr < wh + 4
       and not exists (select 1 from tg.out where key = 'week:' || to_char(dt, 'IYYY-IW')) then
      perform tg.push('week:' || to_char(dt, 'IYYY-IW'), 'week', tg.week(dt), null, null, false);
    end if;
  exception when others then
    raise warning 'tg.tick pregled: %', sqlerrm;
  end;

  begin
    delete from tg.out where created_at < now() - interval '90 days';
    delete from tg.seen where at < now() - interval '90 days' and key not like 'crm:%';
    delete from cron.job_run_details
    where jobid in (select jobid from cron.job where jobname = 'tg-tick') and end_time < now() - interval '3 days';
  exception when others then
    raise warning 'tg.tick čišćenje: %', sqlerrm;
  end;
end $function$;

commit;
