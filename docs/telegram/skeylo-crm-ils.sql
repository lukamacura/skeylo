-- =====================================================================
-- ILS CRM → Telegram (isti n8n webhook kao Skeylo OS)
--
-- Svaka poruka sada nosi `segment`:
--   'skeylo' = sve što je i do sada stizalo u Skeylo grupu (taskovi, leadovi, pregledi …)
--   'ils'    = novo u CRM-u Infinity Laser-a: kreativa (video, slika, karusel),
--              nova verzija kreative, novi izveštaj
-- U n8n-u: If {{ $json.body.segment }} == 'ils' → Telegram node sa ILS chat ID-jem,
-- inače → postojeći Telegram node.
--
-- Poruke iz CRM-a skuplja tg.scan_crm() u tg.tick (svakih 5 min, posle 2 min mira),
-- jedna poruka po periodu za kreative, jedna po izveštaju.
-- Migracija: tg_crm_ils_segment. Ponovno pokretanje je bezbedno.
-- =====================================================================

alter table tg.out add column if not exists segment text not null default 'skeylo';

-- klijenti čiji CRM javlja u Telegram (segment = id klijenta)
insert into tg.cfg (k, v) values ('crm_clients', 'ils') on conflict (k) do nothing;

-- ---------------------------------------------------------------------
-- push + send sa segmentom (stari pozivi sa ≤ 6 argumenata rade isto)
-- ---------------------------------------------------------------------
drop function if exists tg.push(text, text, text, text, bigint, boolean);
create or replace function tg.push(
  p_key text, p_kind text, p_text text,
  p_task text default null, p_chat bigint default null, p_silent boolean default null,
  p_seg text default 'skeylo'
) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  hr  int := extract(hour from tg.lnow())::int;
  qf  int := coalesce(nullif(tg.c('quiet_from'), '')::int, 22);
  qt  int := coalesce(nullif(tg.c('quiet_to'), '')::int, 8);
  nid bigint;
begin
  if coalesce(p_text, '') = '' then return null; end if;
  insert into tg.out (key, kind, chat_id, text, task_id, silent, segment)
  values (p_key, p_kind, p_chat, tg.fit(p_text), nullif(p_task, ''),
          coalesce(p_silent, hr >= qf or hr < qt), coalesce(nullif(p_seg, ''), 'skeylo'))
  on conflict (key) do nothing
  returning id into nid;
  if nid is not null then perform tg.send(nid); end if;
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

-- ---------------------------------------------------------------------
-- Pomoćne
-- ---------------------------------------------------------------------
-- 1 nova kreativa, 2 nove kreative, 5 novih kreativa
create or replace function tg.pl(n int, one text, few text, many text) returns text
language sql immutable set search_path = '' as $$
  select case
    when n % 10 = 1 and n % 100 <> 11 then one
    when n % 10 between 2 and 4 and n % 100 not between 12 and 14 then few
    else many
  end
$$;

-- verzija kreative (OS diže v kad se otpremi nova verzija)
create or replace function tg.ver(d jsonb) returns int
language sql immutable set search_path = '' as $$
  select greatest(1, coalesce(nullif(regexp_replace(coalesce(d->>'v', ''), '\D', '', 'g'), '')::int, 1))
$$;

create or replace function tg.crm_clients() returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(string_to_array(replace(coalesce(tg.c('crm_clients'), ''), ' ', ''), ','), '{}')
$$;

-- naziv perioda (Novembar, Ciklus 3) ako ga klijent vidi u CRM-u, inače null
create or replace function tg.crm_period(p_mid text, p_cid text) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(btrim(i.data->>'title'), ''), 'Period')
  from os.docs i
  where i.col = 'items' and i.id = p_mid
    and i.data->>'clientId' = p_cid and i.data->>'type' in ('month', 'cycle')
$$;

-- folder kreative ako još postoji (CRM inače prikazuje kreativu u korenu)
create or replace function tg.crm_folder(p_mid text, p_fid text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select f
  from os.docs i, jsonb_array_elements(tg.arr(i.data->'fcFolders')) f
  where i.col = 'items' and i.id = p_mid and coalesce(p_fid, '') <> '' and f->>'id' = p_fid
  limit 1
$$;

-- ---------------------------------------------------------------------
-- Tekst poruka
-- ---------------------------------------------------------------------
create or replace function tg.crm_creatives_text(p_ids text[]) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  base  text := tg.c('site_url') || '/crm#creatives.';
  r     record;
  n     int := 0;
  vids  int := 0;
  mid   text;
  cid   text;
  fids  text[] := '{}';
  fname text;
  lines text := '';
  one   record;
  kw    text;
  hdr   text;
  link  text;
begin
  for r in
    select d.id, d.data, coalesce(d.data->>'kind', 'image') as kind, tg.ver(d.data) as v,
           tg.crm_folder(d.data->>'monthId', d.data->>'folderId') as fold
    from unnest(p_ids) with ordinality u(id, o)
    join os.docs d on d.col = 'creatives' and d.id = u.id
    order by u.o
  loop
    n := n + 1;
    if r.kind = 'video' then vids := vids + 1; end if;
    mid := r.data->>'monthId';
    cid := r.data->>'clientId';
    fids := fids || coalesce(r.fold->>'id', '');
    if n = 1 then one := r; end if;
    kw := case r.kind when 'video' then 'video' when 'carousel' then 'karusel' else 'slika' end;
    if n <= 8 then
      lines := lines || E'\n• ' || tg.h(tg.cut(coalesce(nullif(btrim(r.data->>'title'), ''), 'Bez naziva'), 120))
        || ' <i>— ' || kw || case when r.v > 1 then ', nova verzija' else '' end || '</i>';
    end if;
  end loop;
  if n = 0 then return null; end if;

  if n = 1 then
    kw := case one.kind when 'video' then 'video' when 'carousel' then 'karusel' else 'slika' end;
    hdr := case one.kind when 'video' then '🎬 ' else '🖼️ ' end || '<b>'
      || case
           when one.v > 1 then 'Nova verzija · ' || kw
           when one.kind = 'video' then 'Novi video'
           when one.kind = 'carousel' then 'Novi karusel'
           else 'Nova slika'
         end || ' u CRM-u</b>';
    link := base || mid || coalesce('.~' || (one.fold->>'id'), '') || '.' || one.id;
    return hdr
      || E'\n' || tg.h(tg.cut(coalesce(nullif(btrim(one.data->>'title'), ''), 'Bez naziva'), 200))
      || E'\n<i>' || tg.h(coalesce(tg.crm_period(mid, cid), 'CRM'))
      || coalesce(' · ' || tg.hn(one.fold->>'name'), '') || '</i>'
      || E'\n<a href="' || tg.h(link) || '">Pogledaj u CRM-u</a>';
  end if;

  -- više odjednom: jedna poruka, link na folder (ako su svi u istom) ili na period
  hdr := case when vids = n
    then '🎬 <b>' || n || ' ' || tg.pl(n, 'novi video', 'nova videa', 'novih videa') || ' u CRM-u</b>'
    else case when vids > 0 then '🎬' else '🖼️' end
      || ' <b>' || n || ' ' || tg.pl(n, 'nova kreativa', 'nove kreative', 'novih kreativa') || ' u CRM-u</b>'
  end;
  if n > 8 then lines := lines || E'\n<i>+ još ' || (n - 8) || '</i>'; end if;
  if (select count(distinct x) from unnest(fids) x) = 1 and fids[1] <> '' then
    fname := tg.crm_folder(mid, fids[1])->>'name';
    link := base || mid || '.~' || fids[1];
  else
    link := base || mid;
  end if;
  return hdr || lines
    || E'\n<i>' || tg.h(coalesce(tg.crm_period(mid, cid), 'CRM')) || coalesce(' · ' || tg.hn(fname), '') || '</i>'
    || E'\n<a href="' || tg.h(link) || '">Pogledaj u CRM-u</a>';
end $$;

create or replace function tg.crm_report_text(p_id text) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  d    jsonb;
  lo   boolean;
  doc  boolean;
  link text;
begin
  select x.data into d from os.docs x where x.col = 'reports' and x.id = p_id;
  if d is null then return null; end if;
  lo  := coalesce(d->>'loom', '') ~* '^https?://';
  doc := coalesce(nullif(regexp_replace(coalesce(d->>'chunks', ''), '\D', '', 'g'), '')::int, 0) > 0;
  if not lo and not doc then return null; end if;   -- CRM ga ne prikazuje
  link := tg.c('site_url') || '/crm#reporting.' || (d->>'monthId')
    || case when lo then '.loom.' else '.pisani.' end || p_id;
  return '📊 <b>Novi izveštaj u CRM-u</b>'
    || E'\n' || tg.h(tg.cut(coalesce(nullif(btrim(d->>'title'), ''), 'Izveštaj'), 200))
    || E'\n<i>' || tg.h(coalesce(tg.crm_period(d->>'monthId', d->>'clientId'), 'CRM')) || ' · '
    || case when lo and doc then 'Loom video i pisani izveštaj' when lo then 'Loom video' else 'pisani izveštaj' end
    || '</i>'
    || E'\n<a href="' || tg.h(link) || '">Otvori izveštaj</a>';
end $$;

-- ---------------------------------------------------------------------
-- Svakih 5 min (iz tg.tick): novo u CRM-u, posle 2 min mira
-- ---------------------------------------------------------------------
create or replace function tg.scan_crm() returns void
language plpgsql security definer set search_path = '' as $$
declare
  g record;
begin
  -- kreative: jedna poruka po klijentu i periodu
  for g in
    select d.data->>'clientId' as cid,
           d.data->>'monthId' as mid,
           array_agg(d.id order by d.updated_at, d.id) as ids,
           array_agg('crm:cr:' || d.id || ':v' || tg.ver(d.data)) as keys
    from os.docs d
    where d.col = 'creatives'
      and d.data->>'clientId' = any (tg.crm_clients())
      and tg.crm_period(d.data->>'monthId', d.data->>'clientId') is not null
      and exists (select 1 from jsonb_array_elements(tg.arr(d.data->'files')) f
                  where coalesce(f->>'url', '') <> '' or coalesce(f->>'asset', '') <> '')
      and case when tg.ver(d.data) > 1
            then coalesce(tg.ms(d.data->>'updatedAt'), d.updated_at) > now() - interval '2 days'
            else coalesce(tg.ms(d.data->>'createdAt'), d.updated_at) > now() - interval '2 days'
          end
      and not exists (select 1 from tg.seen s where s.key = 'crm:cr:' || d.id || ':v' || tg.ver(d.data))
    group by 1, 2
    having max(d.updated_at) < now() - interval '2 minutes'
  loop
    insert into tg.seen (key) select unnest(g.keys) on conflict do nothing;
    perform tg.push('crm:' || md5(array_to_string(g.keys, ',')), 'crm_creative',
                    tg.crm_creatives_text(g.ids), null, null, null, g.cid);
  end loop;

  -- izveštaji: jedna poruka po izveštaju
  for g in
    select d.id, d.data->>'clientId' as cid
    from os.docs d
    where d.col = 'reports'
      and d.data->>'clientId' = any (tg.crm_clients())
      and tg.crm_period(d.data->>'monthId', d.data->>'clientId') is not null
      and coalesce(tg.ms(d.data->>'createdAt'), d.updated_at) > now() - interval '2 days'
      and d.updated_at < now() - interval '2 minutes'
      and not exists (select 1 from tg.seen s where s.key = 'crm:rp:' || d.id)
    order by d.updated_at
  loop
    insert into tg.seen (key) values ('crm:rp:' || g.id) on conflict do nothing;
    perform tg.push('crm:rp:' || g.id, 'crm_report', tg.crm_report_text(g.id), null, null, null, g.cid);
  end loop;
end $$;

-- tick: + scan_crm; crm:* oznake se ne brišu (preimenovanje stare kreative ne sme da je javi ponovo)
create or replace function tg.tick() returns void
language plpgsql security definer set search_path = '' as $$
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
end $$;

revoke all on all functions in schema tg from public, anon, authenticated;

-- ono što je već u CRM-u se ne javlja (samo novo od danas)
insert into tg.seen (key)
select case when d.col = 'creatives' then 'crm:cr:' || d.id || ':v' || tg.ver(d.data) else 'crm:rp:' || d.id end
from os.docs d
where d.col in ('creatives', 'reports') and d.data->>'clientId' = any (tg.crm_clients())
on conflict do nothing;

-- ---------------------------------------------------------------------
-- Dugme "Pošalji poruku timu" u Content Manageru (OS) → ILS grupa
-- Migracija: tg_scripts_done. Poziva ga samo član tima (os.my_slug()).
-- ---------------------------------------------------------------------
insert into tg.cfg (k, v) values ('scripts_by', 'Filip') on conflict (k) do nothing;

create or replace function os.tg_scripts_done(p_month text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me  text := os.my_slug();
  it  jsonb;
  cid text;
  n   int;
  nid bigint;
  who text := coalesce(nullif(btrim(tg.c('scripts_by')), ''), 'Filip');
begin
  if me is null then raise exception 'forbidden' using errcode = '42501'; end if;
  select d.data into it from os.docs d where d.col = 'items' and d.id = p_month;
  cid := it->>'clientId';
  if it is null or not coalesce(cid = any (tg.crm_clients()), false) then
    return jsonb_build_object('ok', false, 'err', 'no_chat');
  end if;
  -- dupli klik: za isti period najviše jedna poruka u minuti
  if exists (select 1 from tg.out o
             where o.kind = 'crm_scripts' and o.key like ('scripts:' || p_month || ':%')
               and o.created_at > now() - interval '1 minute') then
    return jsonb_build_object('ok', true, 'dup', true);
  end if;
  -- skripte koje klijent vidi u CRM-u (imaju naslov ili tekst)
  select count(*) into n from os.docs s
  where s.col = 'scripts' and s.data->>'monthId' = p_month
    and (btrim(coalesce(s.data->>'title', '')) <> ''
         or btrim(regexp_replace(coalesce(s.data->>'body', ''), '<[^>]*>|&nbsp;', '', 'g')) <> '');

  nid := tg.push(
    'scripts:' || p_month || ':' || (extract(epoch from clock_timestamp()) * 1000)::bigint,
    'crm_scripts',
    E'🚨📣 <b>PAŽNJA, ILS TIM!</b> 📣🚨\n\n'
      || '👋 Pozdrav ljudi, <b>' || tg.h(who) || E'</b> je završio pisanje skripti! ✍️✅\n\n'
      || '📝 <b>' || tg.h(coalesce(tg.crm_period(p_month, cid), it->>'title', 'Skripte')) || '</b>'
      || case when n > 0 then ' · ' || n || ' ' || tg.pl(n, 'skripta', 'skripte', 'skripti') else '' end
      || E'\n👉 <a href="' || tg.h(tg.c('site_url') || '/crm#creative.' || p_month) || '">Otvori skripte u CRM-u</a>',
    null, null, null, cid);
  return jsonb_build_object('ok', nid is not null, 'id', nid);
end $$;

revoke all on function os.tg_scripts_done(text) from public, anon;
grant execute on function os.tg_scripts_done(text) to authenticated;

-- ---------------------------------------------------------------------
-- "Završi organizaciju" (Cockpit, days/{YYYY-MM-DD}.orgDone) → ILS grupa
-- Migracije: tg_shoot_day, tg_shoot_day_future. Samo prelaz orgDone ne-true → true ("Završi izmene" ne šalje),
-- jedna poruka po klijentu iz crm_clients koji tog dana ima scene.
-- ---------------------------------------------------------------------
insert into tg.cfg (k, v) values ('female', 'nina') on conflict (k) do nothing;  -- "zakazala" umesto "zakazao"

create or replace function tg.on_day() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  d    date;
  by_  text;
  verb text;
  r    record;
  sid  text;
  lnk  text;
begin
  begin
    if coalesce(new.data->>'orgDone', '') <> 'true' then return null; end if;
    if tg_op = 'UPDATE' and coalesce(old.data->>'orgDone', '') = 'true' then return null; end if;
    d := tg.todate(new.id);
    if d is null or d < tg.today() then return null; end if;   -- prošli dan nije "novi snimajući dan"
    by_ := coalesce(nullif(new.data->>'orgDoneBy', ''), os.my_slug());
    verb := case when by_ = any (string_to_array(replace(coalesce(tg.c('female'), ''), ' ', ''), ','))
                 then 'zakazala' else 'zakazao' end;
    for r in
      select e.data->>'clientId' as cid,
             count(*)::int as n,
             min(case when e.data->>'start' ~ '^\d{1,2}:\d{2}$' then (e.data->>'start')::time end) as a,
             max(case when e.data->>'start' ~ '^\d{1,2}:\d{2}$'
                      then (e.data->>'start')::time
                           + make_interval(mins => coalesce(nullif(regexp_replace(coalesce(e.data->>'duration', ''), '[^0-9]', '', 'g'), '')::int, 0))
                 end) as b
      from os.docs e
      where e.col = 'entities' and e.data->>'date' = new.id
        and e.data->>'clientId' = any (tg.crm_clients())
      group by 1
    loop
      select s.id into sid from os.docs s
      where s.col = 'schedules' and s.data->>'clientId' = r.cid and s.data->>'date' = new.id
      order by coalesce(tg.ms(s.data->>'createdAt'), s.updated_at)
      limit 1;
      lnk := tg.c('site_url') || '/crm#organisation' || coalesce('.' || sid, '');
      perform tg.push(
        'shoot:' || r.cid || ':' || new.id || ':' || coalesce(new.data->>'orgDoneAt', (extract(epoch from now()) * 1000)::bigint::text),
        'crm_shoot',
        E'🚨🎬 <b>NOVI SNIMAJUĆI DAN!</b> 🎬🚨\n\n'
          || '👋 Pozdrav ljudi, <b>' || tg.h(coalesce(tg.name(by_), 'Nina')) || '</b> je ' || verb || E' novi snimajući dan.\n\n'
          || '📅 Datum: <b>' || to_char(d, 'FMDD.FMMM.YYYY') || E'.</b>\n'
          || case when r.a is not null
               then '🕐 ' || to_char(r.a, 'HH24:MI') || case when r.b > r.a then '–' || to_char(r.b, 'HH24:MI') else '' end || ' · '
               else '🎥 ' end
          || r.n || ' ' || tg.pl(r.n, 'scena', 'scene', 'scena') || E'\n'
          || '🔗 Link: <a href="' || tg.h(lnk) || '">Otvori raspored u CRM-u</a>',
        null, null, null, r.cid);
    end loop;
  exception when others then
    raise warning 'tg.on_day %: %', new.id, sqlerrm;   -- OS upis nikad ne pada zbog Telegrama
  end;
  return null;
end $$;

drop trigger if exists days_tg on os.docs;
create trigger days_tg
  after insert or update on os.docs
  for each row
  when (new.col = 'days')
  execute function tg.on_day();

revoke all on function tg.on_day() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Final Creatives: poruka ODMAH posle uploada (migracija tg_creative_now)
-- Prva kreativa ide odmah; ako je za istog klijenta poruka o kreativama otišla
-- u poslednja 3 min (više fajlova zaredom), ostale čeka tg.scan_crm i šalje
-- ih zajedno posle 2 min mira. Nova verzija kreative (v raste) isto ide odmah.
-- ---------------------------------------------------------------------
create or replace function tg.on_creative() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  cid text := new.data->>'clientId';
  k   text := 'crm:cr:' || new.id || ':v' || tg.ver(new.data);
begin
  begin
    if not coalesce(cid = any (tg.crm_clients()), false) then return null; end if;
    if tg_op = 'UPDATE' and tg.ver(new.data) <= tg.ver(old.data) then return null; end if;
    if tg.crm_period(new.data->>'monthId', cid) is null then return null; end if;
    if not exists (select 1 from jsonb_array_elements(tg.arr(new.data->'files')) f
                   where coalesce(f->>'url', '') <> '' or coalesce(f->>'asset', '') <> '') then
      return null;
    end if;
    if exists (select 1 from tg.seen s where s.key = k) then return null; end if;   -- npr. Poništi brisanja
    if exists (select 1 from tg.out o where o.kind = 'crm_creative' and o.segment = cid
               and o.created_at > now() - interval '3 minutes') then
      return null;                                                                    -- serija: skuplja scan_crm
    end if;
    insert into tg.seen (key) values (k) on conflict do nothing;
    perform tg.push('crm:' || md5(k), 'crm_creative', tg.crm_creatives_text(array[new.id]), null, null, null, cid);
  exception when others then
    raise warning 'tg.on_creative %: %', new.id, sqlerrm;
  end;
  return null;
end $$;

drop trigger if exists creatives_tg on os.docs;
create trigger creatives_tg
  after insert or update on os.docs
  for each row
  when (new.col = 'creatives')
  execute function tg.on_creative();

revoke all on function tg.on_creative() from public, anon, authenticated;
