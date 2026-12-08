-- Utišavanje Telegram poruka po segmentu (migracija tg_mute_segments, 2026-12-08)
--
-- tg.cfg mute = lista segmenata sa zarezom ('skeylo', 'ils', 'all').
-- Utišana poruka se i dalje upisuje u tg.out (ključ ostaje zauzet, pa se posle
-- ponovnog uključivanja ništa staro ne šalje), ali sa err = 'utišano' i tries = 5,
-- tako da je ni tg.reconcile ne šalje.
--
--   update tg.cfg set v = 'skeylo'     where k = 'mute';  -- Skeylo grupa ćuti, ILS radi
--   update tg.cfg set v = 'skeylo,ils' where k = 'mute';  -- sve ćuti
--   update tg.cfg set v = ''           where k = 'mute';  -- sve ponovo radi

insert into tg.cfg (k, v) values ('mute', 'skeylo')
on conflict (k) do update set v = excluded.v;

create or replace function tg.muted(p_seg text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(p_seg, ''), 'skeylo') = any (m) or 'all' = any (m)
  from (select string_to_array(replace(coalesce(tg.c('mute'), ''), ' ', ''), ',') m) s
$$;

create or replace function tg.push(p_key text, p_kind text, p_text text, p_task text default null,
                                   p_chat bigint default null, p_silent boolean default null,
                                   p_seg text default 'skeylo') returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  hr  int := extract(hour from tg.lnow())::int;
  qf  int := coalesce(nullif(tg.c('quiet_from'), '')::int, 22);
  qt  int := coalesce(nullif(tg.c('quiet_to'), '')::int, 8);
  seg text := coalesce(nullif(p_seg, ''), 'skeylo');
  mu  boolean := tg.muted(seg);
  nid bigint;
begin
  if coalesce(p_text, '') = '' then return null; end if;
  insert into tg.out (key, kind, chat_id, text, task_id, silent, segment, tries, err)
  values (p_key, p_kind, p_chat, tg.fit(p_text), nullif(p_task, ''),
          coalesce(p_silent, hr >= qf or hr < qt), seg,
          case when mu then 5 else 0 end, case when mu then 'utišano' end)
  on conflict (key) do nothing
  returning id into nid;
  if nid is not null and not mu then perform tg.send(nid); end if;
  return nid;
end $$;

create or replace function tg.send(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r   tg.out;
  url text := tg.c('webhook_url');
  grp text := tg.c('group_chat_id');
  rid bigint;
begin
  if coalesce(url, '') = '' then return; end if;
  select * into r from tg.out where id = p_id and sent_at is null;
  if not found then return; end if;
  if tg.muted(r.segment) then return; end if;
  if r.chat_id is null and coalesce(grp, '') = '' then return; end if;

  rid := net.http_post(
    url := url,
    body := jsonb_build_object(
      'id',      r.id,
      'kind',    r.kind,
      -- 'skeylo' ili 'ils' (n8n If bira chat)
      'segment', r.segment,
      -- za 'ils' i dalje Skeylo grupa: ako If u n8n-u ne postoji, poruka ne propada
      'chat_id', coalesce(r.chat_id, grp::bigint),
      'text',    r.text,
      -- dugmići ✅/⏰ samo kad je tg.cfg buttons = 'on' (treba i n8n workflow "Dugmići")
      'task_id', case when tg.c('buttons') = 'on' then coalesce(r.task_id, '') else '' end,
      'silent',  r.silent
    ),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-skeylo-secret', tg.c('secret')
    ),
    timeout_milliseconds := 20000
  );
  update tg.out set req_id = rid, tries = tries + 1, try_at = now() where id = r.id;
end $$;

revoke all on function tg.muted(text) from public, anon, authenticated;
