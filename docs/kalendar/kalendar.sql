-- Skeylo OS · Kalendar (docs/kalendar/README.md, ADR docs/adr/0001-kalendar.md), migracija `os_kalendar`.
--
-- Samo dodaje. Postojeće kolekcije, okidači (docs_tg, days_tg, creatives_tg, docs_cascade) i
-- funkcije rade kao i do sada; os.schema_version() ostaje 1 (MCP i OS ne moraju zajedno na deploy).
--
--   cal           lična obaveza; vidi je samo vlasnik (docs_read + privateTo = owner, okidač to
--                 postavlja sam). Upis samo vlasnik (os.cal_guard).
--   calBusy       ista obaveza bez naslova/opisa/lokacije (osim visibility = team), vidi ceo tim.
--                 Pravi je i briše samo okidač (os.cal_on_doc). private_hidden i otkazane nemaju red.
--   calConflicts  konflikt snimanja i obaveze/sastanka; pravi ih baza (os.cal_sync), vlasnik
--                 potvrđuje kroz os.cal_ack. Tim čita (cockpit).
--   calCfg        team (podrazumevana ekipa, buffer, dan snimanja) i {slug} (lična podešavanja);
--                 calCfg/{slug} menja samo ta osoba.
--
-- Pravilo konflikta je isto kao conflicts() u public/os-app/calcore.js (tests/kalendar to
-- proverava na istim podacima): završen snimajući dan (days.orgDone) × ekipa (days.crew, inače
-- podrazumevana) × instance ličnih obaveza (busy/tentative, nije private_hidden ni otkazana) i
-- sastanaka (tasks kind event, nije done, pozvan i nije odbio) koje seku snimanje ± buffer.
-- busy preko snimanja = hard, tentative ili samo buffer = soft, dodir granica nije preklapanje.
--
-- Obaveštenja: os.cal_tick() (pg_cron svaki minut). Lične Telegram poruke idu samo kad je
-- tg.cfg cal_dm = 'on', osoba ima os.people.tg_user_id i n8n ima granu za segment 'dm'
-- (danas n8n sve što nije 'skeylo' šalje u ILS grupu!). Do tada su obaveštenja samo u OS-u.

-- ---------------------------------------------------------------------------------------------
-- 1. Čitanje: cal je privatan vlasniku (isto pravilo kao privatne stranice General-a)
-- ---------------------------------------------------------------------------------------------

alter policy docs_read on os.docs using (
  ((select os.is_member())
    and ((col <> all (array['notes', 'noteFolders', 'files', 'cal']))
         or ((data ->> 'privateTo') is null)
         or ((data ->> 'privateTo') = (select os.my_slug()))))
  or ((col = any (array['items', 'reports', 'reportChunks', 'scripts', 'comments', 'creatives',
                        'creativeComments', 'schedules', 'vault']))
      and (client_id = (select os.my_client())))
);

-- ---------------------------------------------------------------------------------------------
-- 2. Vreme, datumi, ponavljanja (isto kao calcore.js)
-- ---------------------------------------------------------------------------------------------

-- tekst → datum, null ako nije YYYY-MM-DD
create or replace function os.cal_d(p text) returns date
language plpgsql immutable set search_path to '' as $$
begin
  if p is null or p !~ '^\d{4}-\d{2}-\d{2}' then return null; end if;
  return left(p, 10)::date;
exception when others then
  return null;
end $$;

-- "HH:MM" → minuti, null ako nije vreme
create or replace function os.cal_min(p text) returns int
language sql immutable set search_path to '' as $$
  select case when m is null then null else m[1]::int * 60 + m[2]::int end
  from (select regexp_match(coalesce(p, ''), '^(\d{1,2}):(\d{2})') m) x
$$;

-- broj iz jsonb teksta (kao JS +x || 0)
create or replace function os.cal_num(p text) returns numeric
language sql immutable set search_path to '' as $$
  select case when coalesce(p, '') ~ '^\s*-?\d+(\.\d+)?\s*$' then trim(p)::numeric else 0 end
$$;

-- zidno vreme u zoni → trenutak. Sat koji ne postoji (prelazak na letnje) ide na prvi važeći
-- trenutak posle prelaza (02:30 → 03:00), sat koji postoji dva puta (zimsko) uzima prvi.
create or replace function os.cal_ts(p_local timestamp, p_tz text default 'Europe/Belgrade')
returns timestamptz
language plpgsql stable set search_path to '' as $$
declare
  tz text := coalesce(nullif(p_tz, ''), 'Europe/Belgrade');
  c1 timestamptz;
  c timestamptz;
  best timestamptz;
  lo timestamptz;
  hi timestamptz;
  mid timestamptz;
  off0 interval;
begin
  if p_local is null then return null; end if;
  c1 := p_local at time zone tz;
  foreach c in array array[c1 - interval '2 hours', c1 - interval '1 hour', c1, c1 + interval '1 hour', c1 + interval '2 hours'] loop
    if (c at time zone tz) = p_local and (best is null or c < best) then
      best := c;
    end if;
  end loop;
  if best is not null then return best; end if;
  -- rupa: prvi trenutak na kome se offset promenio
  lo := c1 - interval '2 hours';
  hi := c1 + interval '2 hours';
  off0 := (lo at time zone tz) - (lo at time zone 'UTC');
  while hi - lo > interval '1 minute' loop
    mid := lo + date_trunc('minute', (hi - lo) / 2);
    if (mid at time zone tz) - (mid at time zone 'UTC') = off0 then lo := mid; else hi := mid; end if;
  end loop;
  return hi;
end $$;

-- RRULE → jsonb { freq, interval, byday: [{n, wd}], bymonthday, bymonth, count, until }, null ako
-- nije ispravan (tada je obaveza jedna instanca, kao u JS-u)
create or replace function os.cal_rule(p text) returns jsonb
language plpgsql immutable set search_path to '' as $$
declare
  r jsonb := jsonb_build_object('freq', '', 'interval', 1, 'byday', '[]'::jsonb, 'bymonthday', '[]'::jsonb,
                                'bymonth', '[]'::jsonb, 'count', 0, 'until', null);
  part text;
  k text;
  v text;
  x text;
  m text[];
  n int;
  wds text[] := array['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
begin
  p := regexp_replace(trim(coalesce(p, '')), '^RRULE:', '', 'i');
  if p = '' then return null; end if;
  foreach part in array string_to_array(p, ';') loop
    continue when part = '';
    k := upper(split_part(part, '=', 1));
    v := upper(split_part(part, '=', 2));
    if k = 'FREQ' then
      if v not in ('DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY') then return null; end if;
      r := r || jsonb_build_object('freq', v);
    elsif k = 'INTERVAL' then
      if v !~ '^\d{1,3}$' or v::int < 1 then return null; end if;
      r := r || jsonb_build_object('interval', v::int);
    elsif k = 'BYDAY' then
      foreach x in array string_to_array(v, ',') loop
        m := regexp_match(x, '^([+-]?\d{1,2})?(MO|TU|WE|TH|FR|SA|SU)$');
        if m is null then return null; end if;
        n := coalesce(m[1]::int, 0);
        if n < -5 or n > 5 then return null; end if;
        r := jsonb_set(r, '{byday}', (r -> 'byday') || jsonb_build_array(jsonb_build_object('n', n, 'wd', array_position(wds, m[2]))));
      end loop;
    elsif k = 'BYMONTHDAY' then
      foreach x in array string_to_array(v, ',') loop
        if x !~ '^[+-]?\d{1,2}$' or x::int = 0 or x::int < -31 or x::int > 31 then return null; end if;
        r := jsonb_set(r, '{bymonthday}', (r -> 'bymonthday') || to_jsonb(x::int));
      end loop;
    elsif k = 'BYMONTH' then
      foreach x in array string_to_array(v, ',') loop
        if x !~ '^\d{1,2}$' or x::int < 1 or x::int > 12 then return null; end if;
        r := jsonb_set(r, '{bymonth}', (r -> 'bymonth') || to_jsonb(x::int));
      end loop;
    elsif k = 'COUNT' then
      if v !~ '^\d{1,4}$' or v::int < 1 or v::int > 5000 then return null; end if;
      r := r || jsonb_build_object('count', v::int);
    elsif k = 'UNTIL' then
      m := regexp_match(v, '^(\d{4})-?(\d{2})-?(\d{2})');
      if m is null or os.cal_d(m[1] || '-' || m[2] || '-' || m[3]) is null then return null; end if;
      r := r || jsonb_build_object('until', m[1] || '-' || m[2] || '-' || m[3]);
    elsif k = 'WKST' then
      null;
    else
      return null;
    end if;
  end loop;
  if r ->> 'freq' = '' then return null; end if;
  if (r ->> 'count')::int > 0 and r ->> 'until' is not null then return null; end if;
  return r;
end $$;

-- da li je dan n po danu u mesecu / BYDAY u skladu sa pravilom (s = početak serije)
create or replace function os.cal_daymatch(r jsonb, s date, n date) returns boolean
language plpgsql immutable set search_path to '' as $$
declare
  d int := extract(day from n)::int;
  last int := extract(day from (date_trunc('month', n) + interval '1 month - 1 day'))::int;
  wd int := extract(isodow from n)::int;
  pos int := ceil(d / 7.0)::int;
  neg int := -ceil((last - d + 1) / 7.0)::int;
begin
  if jsonb_array_length(r -> 'bymonthday') > 0 then
    if not exists (select 1 from jsonb_array_elements_text(r -> 'bymonthday') md
                   where (md::int > 0 and d = md::int) or (md::int < 0 and d = last + md::int + 1)) then
      return false;
    end if;
    if jsonb_array_length(r -> 'byday') > 0 then
      return exists (select 1 from jsonb_array_elements(r -> 'byday') b where (b ->> 'wd')::int = wd);
    end if;
    return true;
  end if;
  if jsonb_array_length(r -> 'byday') > 0 then
    return exists (select 1 from jsonb_array_elements(r -> 'byday') b
                   where (b ->> 'wd')::int = wd
                     and ((b ->> 'n')::int = 0 or (b ->> 'n')::int = pos or (b ->> 'n')::int = neg));
  end if;
  return d = extract(day from s)::int;
end $$;

create or replace function os.cal_match(r jsonb, s date, n date) returns boolean
language plpgsql immutable set search_path to '' as $$
declare
  f text := r ->> 'freq';
  iv int := greatest(coalesce((r ->> 'interval')::int, 1), 1);
  wd int := extract(isodow from n)::int;
  sw int := extract(isodow from s)::int;
  mo int := extract(month from n)::int;
  k int;
  has_bm boolean := jsonb_array_length(r -> 'bymonth') > 0;
begin
  if has_bm and not exists (select 1 from jsonb_array_elements_text(r -> 'bymonth') x where x::int = mo) and f <> 'YEARLY' then
    return false;
  end if;
  if f = 'DAILY' then
    if (n - s) % iv <> 0 then return false; end if;
    if jsonb_array_length(r -> 'bymonthday') > 0 then return os.cal_daymatch(r, s, n); end if;
    return jsonb_array_length(r -> 'byday') = 0
        or exists (select 1 from jsonb_array_elements(r -> 'byday') b where (b ->> 'wd')::int = wd);
  elsif f = 'WEEKLY' then
    k := ((n - (wd - 1)) - (s - (sw - 1))) / 7;
    if k % iv <> 0 then return false; end if;
    if jsonb_array_length(r -> 'byday') > 0 then
      return exists (select 1 from jsonb_array_elements(r -> 'byday') b where (b ->> 'wd')::int = wd);
    end if;
    return wd = sw;
  elsif f = 'MONTHLY' then
    k := (extract(year from n)::int * 12 + mo) - (extract(year from s)::int * 12 + extract(month from s)::int);
    if k % iv <> 0 then return false; end if;
    return os.cal_daymatch(r, s, n);
  elsif f = 'YEARLY' then
    if (extract(year from n)::int - extract(year from s)::int) % iv <> 0 then return false; end if;
    if has_bm then
      if not exists (select 1 from jsonb_array_elements_text(r -> 'bymonth') x where x::int = mo) then return false; end if;
    elsif mo <> extract(month from s)::int then
      return false;
    end if;
    return os.cal_daymatch(r, s, n);
  end if;
  return false;
end $$;

-- originalni datumi instanci u [d0, d1] (bez exdate, sa rdate). COUNT se broji od početka.
create or replace function os.cal_dates(ev jsonb, d0 date, d1 date) returns setof date
language plpgsql stable set search_path to '' as $$
declare
  s date := case when coalesce((ev ->> 'allDay')::boolean, false) then os.cal_d(ev ->> 'date') else os.cal_d(ev ->> 'start') end;
  r jsonb := os.cal_rule(ev ->> 'rrule');
  ex date[] := array(select os.cal_d(x) from jsonb_array_elements_text(case when jsonb_typeof(ev -> 'exdate') = 'array' then ev -> 'exdate' else '[]'::jsonb end) x
                     where os.cal_d(x) is not null);
  cnt int := 0;
  lim int;
  n date;
  endd date;
  outs date[] := '{}';
  x date;
begin
  if s is null or d0 is null or d1 is null or d1 < d0 then return; end if;
  if r is null then
    if s between d0 and d1 and not (s = any (ex)) then outs := array[s]; end if;
  else
    lim := coalesce((r ->> 'count')::int, 0);
    endd := least(d1, coalesce(os.cal_d(r ->> 'until'), d1), case when lim > 0 then s + 16000 else d1 end);
    n := case when lim > 0 then s else greatest(s, d0) end;
    while n <= endd loop
      if n = s or os.cal_match(r, s, n) then
        cnt := cnt + 1;
        exit when lim > 0 and cnt > lim;
        if n >= d0 and not (n = any (ex)) then outs := outs || n; end if;
      end if;
      n := n + 1;
    end loop;
  end if;
  for x in select os.cal_d(t) from jsonb_array_elements_text(case when jsonb_typeof(ev -> 'rdate') = 'array' then ev -> 'rdate' else '[]'::jsonb end) t loop
    if x is not null and x between d0 and d1 and x >= s and not (x = any (ex)) and not (x = any (outs)) then
      outs := outs || x;
    end if;
  end loop;
  return query select u from unnest(outs) u order by 1;
end $$;

-- instance koje seku [w0, w1); trajanje u zidnom vremenu (19:00–20:30 ostaje i posle DST-a)
create or replace function os.cal_inst(ev jsonb, w0 timestamptz, w1 timestamptz)
returns table (inst date, s timestamptz, e timestamptz, all_day boolean)
language plpgsql stable set search_path to '' as $$
declare
  tz text := coalesce(nullif(ev ->> 'tz', ''), 'Europe/Belgrade');
  span int;
  st timestamp;
  en timestamp;
  dur numeric;
  back int;
  d date;
  sl timestamp;
begin
  if coalesce((ev ->> 'allDay')::boolean, false) then
    span := coalesce(os.cal_d(ev ->> 'endDate') - os.cal_d(ev ->> 'date'), 0);
    if span <= 0 then span := 1; end if;
    for d in select x from os.cal_dates(ev, (w0 at time zone tz)::date - span - 1, (w1 at time zone tz)::date) x loop
      s := os.cal_ts(d::timestamp, tz);
      e := os.cal_ts((d + span)::timestamp, tz);
      if s < w1 and e > w0 then
        inst := d; all_day := true;
        return next;
      end if;
    end loop;
    return;
  end if;
  if coalesce(ev ->> 'start', '') !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$' then return; end if;
  st := (ev ->> 'start')::timestamp;
  en := case when coalesce(ev ->> 'end', '') ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$' then (ev ->> 'end')::timestamp end;
  dur := case when en is null or en <= st then 60 else round(extract(epoch from en - st) / 60) end;
  back := ceil(dur / 1440.0)::int + 1;
  for d in select x from os.cal_dates(ev, (w0 at time zone tz)::date - back, (w1 at time zone tz)::date) x loop
    sl := d + st::time;
    s := os.cal_ts(sl, tz);
    e := os.cal_ts(sl + make_interval(mins => dur::int), tz);
    if s < w1 and e > w0 then
      inst := d; all_day := false;
      return next;
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------------------------------
-- 3. Podešavanja i snimajući dan
-- ---------------------------------------------------------------------------------------------

create or replace function os.cal_team() returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare
  c jsonb := coalesce((select data from os.docs where col = 'calCfg' and id = 'team'), '{}'::jsonb);
  t jsonb := '{"defaultCrew":["mihajlo","nina"],"bufferMin":30,"dayFrom":"08:00","dayTo":"20:00","organizer":"nina"}'::jsonb;
begin
  if jsonb_typeof(c -> 'defaultCrew') = 'array' and jsonb_array_length(c -> 'defaultCrew') > 0 then
    t := t || jsonb_build_object('defaultCrew', c -> 'defaultCrew');
  end if;
  if c ? 'bufferMin' then
    t := t || jsonb_build_object('bufferMin', greatest(0, least(240, os.cal_num(c ->> 'bufferMin'))));
  end if;
  if os.cal_min(c ->> 'dayFrom') is not null then t := t || jsonb_build_object('dayFrom', c ->> 'dayFrom'); end if;
  if os.cal_min(c ->> 'dayTo') is not null then t := t || jsonb_build_object('dayTo', c ->> 'dayTo'); end if;
  if coalesce(c ->> 'organizer', '') <> '' then t := t || jsonb_build_object('organizer', c ->> 'organizer'); end if;
  return t;
end $$;

-- snimajući dan: { s, e, crew, clients, done, approx } ili null (nema scena tog dana)
create or replace function os.cal_shoot(p_date date) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare
  cfg jsonb := os.cal_team();
  day jsonb := coalesce((select data from os.docs where col = 'days' and id = p_date::text), '{}'::jsonb);
  n int;
  timed boolean;
  a numeric;
  b numeric;
  base timestamp := p_date::timestamp;
  crew jsonb;
begin
  select count(*), bool_or(os.cal_min(data ->> 'start') is not null) into n, timed
  from os.docs where col = 'entities' and data ->> 'date' = p_date::text;
  if n = 0 then return null; end if;
  if timed then
    select min(m), max(m + greatest(0, dur)) into a, b from (
      select os.cal_min(data ->> 'start') m, os.cal_num(data ->> 'duration') dur from os.docs
      where col in ('entities', 'dayItems') and data ->> 'date' = p_date::text
    ) x where m is not null;
    if b <= a then b := a + 60; end if;
  else
    a := coalesce(os.cal_min(day ->> 'start'), os.cal_min(cfg ->> 'dayFrom'));
    b := greatest(a + 60, os.cal_min(cfg ->> 'dayTo'));
  end if;
  crew := case when jsonb_typeof(day -> 'crew') = 'array' and jsonb_array_length(day -> 'crew') > 0
               then day -> 'crew' else cfg -> 'defaultCrew' end;
  return jsonb_build_object(
    's', os.cal_ts(base + make_interval(secs => a * 60), 'Europe/Belgrade'),
    'e', os.cal_ts(base + make_interval(secs => b * 60), 'Europe/Belgrade'),
    'crew', crew,
    'clients', coalesce((select jsonb_agg(distinct data ->> 'clientId') from os.docs
                         where col = 'entities' and data ->> 'date' = p_date::text and coalesce(data ->> 'clientId', '') <> ''), '[]'::jsonb),
    'done', coalesce((day ->> 'orgDone')::boolean, false),
    'approx', not timed,
    'by', day ->> 'orgDoneBy'
  );
end $$;

-- ---------------------------------------------------------------------------------------------
-- 4. Konflikti
-- ---------------------------------------------------------------------------------------------

-- instance svih događaja osobe p (lične obaveze i sastanci) u [w0, w1)
create or replace function os.cal_person_inst(p text, w0 timestamptz, w1 timestamptz)
returns table (event_id text, kind text, show_as text, inst date, s timestamptz, e timestamptz, all_day boolean)
language plpgsql stable security definer set search_path to '' as $$
declare
  r record;
  ev jsonb;
  x record;
begin
  for r in
    select d.id, d.data from os.docs d
    where d.col = 'cal' and d.data ->> 'owner' = p
      and coalesce(d.data ->> 'status', '') <> 'cancelled'
      and coalesce(d.data ->> 'visibility', '') <> 'private_hidden'
      and coalesce(d.data ->> 'showAs', '') <> 'free'
  loop
    ev := r.data;
    -- izuzeci serije (pomereni termini) se ne ponavljaju u seriji
    if exists (select 1 from os.docs z where z.col = 'cal' and z.data ->> 'recurringEventId' = r.id) then
      ev := ev || jsonb_build_object('exdate',
        coalesce(case when jsonb_typeof(ev -> 'exdate') = 'array' then ev -> 'exdate' end, '[]'::jsonb)
        || coalesce((select jsonb_agg(z.data ->> 'originalDate') from os.docs z
                     where z.col = 'cal' and z.data ->> 'recurringEventId' = r.id and coalesce(z.data ->> 'originalDate', '') <> ''), '[]'::jsonb));
    end if;
    for x in select * from os.cal_inst(ev, w0, w1) loop
      event_id := r.id;
      kind := 'personal';
      show_as := case when ev ->> 'showAs' = 'tentative' then 'tentative' else 'busy' end;
      inst := x.inst; s := x.s; e := x.e; all_day := x.all_day;
      return next;
    end loop;
  end loop;
  for r in
    select d.id, d.data from os.docs d
    where d.col = 'tasks' and d.data ->> 'kind' = 'event'
      and coalesce(d.data ->> 'start', '') ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}'
      and coalesce(d.data ->> 'done', '') <> 'true'
      and jsonb_typeof(d.data -> 'assignees') = 'array' and d.data -> 'assignees' ? p
      and coalesce(d.data -> 'rsvp' -> p ->> 'r', d.data -> 'rsvp' ->> p, '') <> 'declined'
  loop
    ev := jsonb_build_object('start', left(r.data ->> 'start', 16), 'tz', 'Europe/Belgrade');
    if coalesce(left(r.data ->> 'end', 16), '') ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$' and left(r.data ->> 'end', 16) > left(r.data ->> 'start', 16) then
      ev := ev || jsonb_build_object('end', left(r.data ->> 'end', 16));
    end if;
    for x in select * from os.cal_inst(ev, w0, w1) loop
      event_id := r.id;
      kind := 'meeting';
      show_as := 'busy';
      inst := x.inst; s := x.s; e := x.e; all_day := x.all_day;
      return next;
    end loop;
  end loop;
end $$;

-- šta bi trebalo da postoji za dan (bez upisa): isto što vraća conflicts() u calcore.js
create or replace function os.cal_want(p_date date, p_person text default null) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare
  sh jsonb := os.cal_shoot(p_date);
  buf interval;
  ss timestamptz;
  se timestamptz;
  p text;
  x record;
  sev text;
  o1 timestamptz;
  o2 timestamptz;
  out jsonb := '[]'::jsonb;
begin
  if sh is null or not (sh ->> 'done')::boolean then return out; end if;
  buf := make_interval(mins => (os.cal_team() ->> 'bufferMin')::numeric::int);
  ss := (sh ->> 's')::timestamptz;
  se := (sh ->> 'e')::timestamptz;
  for p in select jsonb_array_elements_text(sh -> 'crew') loop
    continue when p_person is not null and p <> p_person;
    for x in select * from os.cal_person_inst(p, ss - buf, se + buf) loop
      if x.s < se and x.e > ss then
        sev := case when x.show_as = 'tentative' then 'soft' else 'hard' end;
        o1 := greatest(x.s, ss);
        o2 := least(x.e, se);
      else
        sev := 'soft';
        o1 := greatest(x.s, ss - buf);
        o2 := least(x.e, se + buf);
      end if;
      out := out || jsonb_build_array(jsonb_build_object(
        'id', left(p || '.' || p_date || '.' || x.event_id || '.' || x.inst, 64),
        'person', p, 'date', p_date, 'eventId', x.event_id, 'eventKind', x.kind, 'inst', x.inst,
        'severity', sev,
        'os', (extract(epoch from o1) * 1000)::bigint, 'oe', (extract(epoch from o2) * 1000)::bigint,
        'shootStart', (extract(epoch from ss) * 1000)::bigint, 'shootEnd', (extract(epoch from se) * 1000)::bigint,
        'clients', sh -> 'clients', 'by', sh -> 'by'));
    end loop;
  end loop;
  return out;
end $$;

-- preračun konflikata za dan (idempotentno). p_cause: 'shoot' (snimanje/ekipa/podešavanja) ili
-- 'event' (lična obaveza ili sastanak): od toga zavisi kako se zatvara konflikt koji je nestao i
-- da li je obaveza upisana preko već zakazanog snimanja (after).
create or replace function os.cal_sync(p_date date, p_person text default null, p_cause text default 'shoot')
returns int
language plpgsql security definer set search_path to '' as $$
declare
  want jsonb := os.cal_want(p_date, p_person);
  w jsonb;
  cur record;
  d jsonb;
  st text;
  now_ms bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint;
  ev jsonb;
  n int := 0;
  ids text[] := '{}';
  prev text := current_setting('os.cal_sys', true);
begin
  perform set_config('os.cal_sys', '1', true);
  for w in select value from jsonb_array_elements(want) loop
    ids := ids || (w ->> 'id');
    select data, v into cur from os.docs where col = 'calConflicts' and id = w ->> 'id' for update;
    if not found then
      insert into os.docs (col, id, data, v, updated_at)
      values ('calConflicts', w ->> 'id',
              (w - 'id') || jsonb_build_object('status', 'open', 'firstAt', now_ms, 'changedAt', now_ms,
                                               'after', p_cause = 'event', 'order', 0),
              nextval('os.docs_v'), now());
      n := n + 1;
    else
      d := cur.data;
      st := d ->> 'status';
      if st like 'resolved%' then
        st := 'open';
        d := d - 'notifiedAt' - 'notifiedVia' - 'resolvedAt' - 'resolvedNotifiedAt' - 'ackAt' - 'ackBy';
      elsif st in ('acknowledged', 'dismissed') and d ->> 'severity' = 'soft' and w ->> 'severity' = 'hard' then
        st := 'open';
        d := d - 'notifiedAt' - 'notifiedVia';
      end if;
      if st is distinct from d ->> 'status'
         or d ->> 'severity' is distinct from w ->> 'severity'
         or d ->> 'os' is distinct from w ->> 'os' or d ->> 'oe' is distinct from w ->> 'oe'
         or d ->> 'shootStart' is distinct from w ->> 'shootStart' or d ->> 'shootEnd' is distinct from w ->> 'shootEnd'
         or d -> 'clients' is distinct from w -> 'clients' then
        update os.docs set data = d || (w - 'id') || jsonb_build_object('status', st, 'changedAt', now_ms),
                           v = nextval('os.docs_v'), updated_at = now()
        where col = 'calConflicts' and id = w ->> 'id';
        n := n + 1;
      end if;
    end if;
  end loop;
  -- nestali konflikti
  for cur in
    select id, data from os.docs
    where col = 'calConflicts' and data ->> 'date' = p_date::text
      and data ->> 'status' in ('open', 'acknowledged', 'dismissed')
      and (p_person is null or data ->> 'person' = p_person)
      and not (id = any (ids))
    for update
  loop
    if p_cause = 'event' then
      select data into ev from os.docs
      where col = case when cur.data ->> 'eventKind' = 'meeting' then 'tasks' else 'cal' end and id = cur.data ->> 'eventId';
      st := case when ev is null or ev ->> 'status' = 'cancelled' or ev ->> 'done' = 'true'
                 then 'resolved_cancelled' else 'resolved_moved' end;
    else
      st := 'resolved_shoot_changed';
    end if;
    update os.docs set data = data || jsonb_build_object('status', st, 'resolvedAt', now_ms, 'changedAt', now_ms),
                       v = nextval('os.docs_v'), updated_at = now()
    where col = 'calConflicts' and id = cur.id;
    n := n + 1;
  end loop;
  perform set_config('os.cal_sys', coalesce(prev, ''), true);
  return n;
end $$;

-- završeni snimajući dani u opsegu
create or replace function os.cal_shoot_dates(d0 date, d1 date) returns setof date
language sql stable security definer set search_path to '' as $$
  select distinct os.cal_d(e.data ->> 'date')
  from os.docs e
  join os.docs d on d.col = 'days' and d.id = e.data ->> 'date' and coalesce(d.data ->> 'orgDone', '') = 'true'
  where e.col = 'entities' and os.cal_d(e.data ->> 'date') between d0 and d1
$$;

-- ceo horizont ponovo (posle migracije, jednom dnevno, i na zahtev iz OS-a)
create or replace function os.cal_resync() returns int
language plpgsql security definer set search_path to '' as $$
declare
  t date := (now() at time zone 'Europe/Belgrade')::date;
  d date;
  n int := 0;
begin
  if auth.uid() is not null and not os.is_member() then
    raise exception 'not_granted' using errcode = '42501';
  end if;
  for d in
    select x from os.cal_shoot_dates(t - 1, t + 400) x
    union
    select os.cal_d(data ->> 'date') from os.docs
    where col = 'calConflicts' and data ->> 'status' in ('open', 'acknowledged', 'dismissed')
      and os.cal_d(data ->> 'date') >= t - 1
  loop
    n := n + os.cal_sync(d, null, 'shoot');
  end loop;
  return n;
end $$;

-- ---------------------------------------------------------------------------------------------
-- 5. Okidači
-- ---------------------------------------------------------------------------------------------

-- calBusy: šta od obaveze vidi tim (isto kao projection() u calcore.js)
create or replace function os.cal_proj(d jsonb) returns jsonb
language sql immutable set search_path to '' as $$
  select case
    when coalesce(d ->> 'visibility', '') = 'private_hidden' or d ->> 'status' = 'cancelled' then null
    else coalesce((select jsonb_object_agg(k, d -> k) from unnest(array['owner', 'allDay', 'start', 'end', 'date', 'endDate', 'tz',
             'visibility', 'showAs', 'rrule', 'exdate', 'rdate', 'recurringEventId', 'originalDate', 'status']) k where d ? k), '{}'::jsonb)
      || case when d ->> 'visibility' = 'team'
              then coalesce((select jsonb_object_agg(k, d -> k) from unnest(array['title', 'location', 'description']) k where d ? k), '{}'::jsonb)
              else '{"masked": true}'::jsonb end
      || '{"order": 0}'::jsonb
  end
$$;

-- čuvar upisa: cal menja samo vlasnik (i uvek je privatan vlasniku), calBusy i calConflicts samo
-- baza, calCfg/{slug} samo ta osoba. Server (bez korisnika) i okidači prolaze.
create or replace function os.cal_guard() returns trigger
language plpgsql security definer set search_path to '' as $$
declare
  me text;
  c text := case when tg_op = 'DELETE' then old.col else new.col end;
begin
  if auth.uid() is null or pg_trigger_depth() > 1 or coalesce(current_setting('os.cal_sys', true), '') = '1' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  me := os.my_slug();
  if me is null or c in ('calBusy', 'calConflicts') then
    raise exception 'not_granted' using errcode = '42501';
  end if;
  if c = 'calCfg' then
    if (case when tg_op = 'DELETE' then old.id else new.id end) not in ('team', me) then
      raise exception 'not_granted' using errcode = '42501';
    end if;
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  -- cal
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
end $$;

-- posle upisa: projekcija u calBusy i preračun konflikata za pogođene dane. Nikad ne obara upis.
create or replace function os.cal_on_doc() returns trigger
language plpgsql security definer set search_path to '' as $$
declare
  c text := case when tg_op = 'DELETE' then old.col else new.col end;
  i text := case when tg_op = 'DELETE' then old.id else new.id end;
  nd jsonb := case when tg_op = 'DELETE' then null else new.data end;
  od jsonb := case when tg_op = 'INSERT' then null else old.data end;
  t date := (now() at time zone 'Europe/Belgrade')::date;
  pj jsonb;
  p text;
  d date;
  a date;
  b date;
begin
  begin
    if c = 'cal' then
      pj := case when nd is null then null else os.cal_proj(nd) end;
      if pj is null then
        delete from os.docs where col = 'calBusy' and id = i;
      else
        insert into os.docs (col, id, data, v, updated_at, updated_by)
        values ('calBusy', i, pj, nextval('os.docs_v'), now(), new.updated_by)
        on conflict (col, id) do update set data = excluded.data, v = excluded.v, updated_at = now(),
                                            updated_by = excluded.updated_by
        where os.docs.data is distinct from excluded.data;
      end if;
      if nd is not null and od is not null
         and (nd - 'title' - 'description' - 'location' - 'reminders' - 'updatedAt' - 'updatedBy' - 'via' - 'agent')
             = (od - 'title' - 'description' - 'location' - 'reminders' - 'updatedAt' - 'updatedBy' - 'via' - 'agent') then
        return null; -- vreme i zauzetost se nisu promenili
      end if;
      p := coalesce(nd ->> 'owner', od ->> 'owner');
      for d in
        select x from os.cal_shoot_dates(t - 1, t + 400) x
        union
        select os.cal_d(data ->> 'date') from os.docs
        where col = 'calConflicts' and data ->> 'person' = p and data ->> 'status' in ('open', 'acknowledged', 'dismissed')
          and os.cal_d(data ->> 'date') >= t - 1
      loop
        perform os.cal_sync(d, p, 'event');
      end loop;
    elsif c in ('entities', 'dayItems') then
      if nd is not null and od is not null
         and nd ->> 'date' is not distinct from od ->> 'date' and nd ->> 'start' is not distinct from od ->> 'start'
         and nd ->> 'duration' is not distinct from od ->> 'duration' and nd ->> 'clientId' is not distinct from od ->> 'clientId' then
        return null;
      end if;
      for d in select distinct x from unnest(array[os.cal_d(nd ->> 'date'), os.cal_d(od ->> 'date')]) x where x >= t - 1 loop
        perform os.cal_sync(d, null, 'shoot');
      end loop;
    elsif c = 'days' then
      if nd is not null and od is not null
         and nd ->> 'orgDone' is not distinct from od ->> 'orgDone' and nd -> 'crew' is not distinct from od -> 'crew'
         and nd ->> 'start' is not distinct from od ->> 'start' then
        return null;
      end if;
      d := os.cal_d(i);
      if d is not null and d >= t - 1 then perform os.cal_sync(d, null, 'shoot'); end if;
    elsif c = 'tasks' then
      if coalesce(nd ->> 'kind', '') <> 'event' and coalesce(od ->> 'kind', '') <> 'event' then return null; end if;
      if nd is not null and od is not null
         and nd ->> 'kind' is not distinct from od ->> 'kind' and nd ->> 'start' is not distinct from od ->> 'start'
         and nd ->> 'end' is not distinct from od ->> 'end' and nd -> 'assignees' is not distinct from od -> 'assignees'
         and nd ->> 'done' is not distinct from od ->> 'done' and nd -> 'rsvp' is not distinct from od -> 'rsvp' then
        return null;
      end if;
      a := least(os.cal_d(nd ->> 'start'), os.cal_d(od ->> 'start')) - 1;
      b := greatest(os.cal_d(nd ->> 'end'), os.cal_d(od ->> 'end'), os.cal_d(nd ->> 'start'), os.cal_d(od ->> 'start'));
      if a is not null then
        for d in select x from os.cal_shoot_dates(greatest(a, t - 1), b) x
                 union
                 select os.cal_d(data ->> 'date') from os.docs
                 where col = 'calConflicts' and data ->> 'eventId' = i and data ->> 'status' in ('open', 'acknowledged', 'dismissed')
        loop
          perform os.cal_sync(d, null, 'event');
        end loop;
      end if;
    elsif c = 'calCfg' and i = 'team' then
      perform os.cal_resync();
    end if;
  exception when others then
    raise warning 'os.cal_on_doc %/%: %', c, i, sqlerrm;
  end;
  return null;
end $$;

drop trigger if exists docs_cal_guard_w on os.docs;
create trigger docs_cal_guard_w before insert or update on os.docs
  for each row when (new.col = any (array['cal', 'calBusy', 'calConflicts', 'calCfg']))
  execute function os.cal_guard();
drop trigger if exists docs_cal_guard_d on os.docs;
create trigger docs_cal_guard_d before delete on os.docs
  for each row when (old.col = any (array['cal', 'calBusy', 'calConflicts', 'calCfg']))
  execute function os.cal_guard();
drop trigger if exists docs_cal on os.docs;
create trigger docs_cal after insert or update on os.docs
  for each row when (new.col = any (array['cal', 'entities', 'dayItems', 'days', 'tasks', 'calCfg']))
  execute function os.cal_on_doc();
drop trigger if exists docs_cal_del on os.docs;
create trigger docs_cal_del after delete on os.docs
  for each row when (old.col = any (array['cal', 'entities', 'dayItems', 'days', 'tasks', 'calCfg']))
  execute function os.cal_on_doc();

-- ---------------------------------------------------------------------------------------------
-- 6. "Video sam" / "Svestan sam" (vlasnik konflikta)
-- ---------------------------------------------------------------------------------------------

create or replace function os.cal_ack(p_id text, p_action text default 'acknowledge', p_via text default 'web')
returns jsonb
language plpgsql security definer set search_path to '' as $$
declare
  me text := os.my_slug();
  d jsonb;
  st text := case p_action when 'acknowledge' then 'acknowledged' when 'dismiss' then 'dismissed' end;
  now_ms bigint := (extract(epoch from now()) * 1000)::bigint;
begin
  if me is null then raise exception 'not_granted' using errcode = '42501'; end if;
  if st is null then raise exception 'invalid_input:action' using errcode = '22023'; end if;
  select data into d from os.docs where col = 'calConflicts' and id = p_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if d ->> 'person' is distinct from me then raise exception 'not_granted' using errcode = '42501'; end if;
  if d ->> 'status' like 'resolved%' then return d; end if;
  perform set_config('os.cal_sys', '1', true);
  d := d || jsonb_build_object('status', st, 'ackAt', now_ms, 'ackBy', me, 'ackVia', left(coalesce(p_via, 'web'), 20));
  update os.docs set data = d, v = nextval('os.docs_v'), updated_at = now(), updated_by = auth.uid()
  where col = 'calConflicts' and id = p_id;
  perform set_config('os.cal_sys', '', true);
  return d;
end $$;

-- ---------------------------------------------------------------------------------------------
-- 7. Obaveštenja (pg_cron svaki minut)
-- ---------------------------------------------------------------------------------------------

-- da li je osoba sada u tihim satima (calCfg/{slug} quietFrom/quietTo, podrazumevano 22–08)
create or replace function os.cal_quiet(p text) returns boolean
language plpgsql stable security definer set search_path to '' as $$
declare
  c jsonb := coalesce((select data from os.docs where col = 'calCfg' and id = p), '{}'::jsonb);
  f int := coalesce(os.cal_min(c ->> 'quietFrom'), 22 * 60);
  t int := coalesce(os.cal_min(c ->> 'quietTo'), 8 * 60);
  m int := (extract(hour from now() at time zone 'Europe/Belgrade') * 60 + extract(minute from now() at time zone 'Europe/Belgrade'))::int;
begin
  if f = t then return false; end if;
  return case when f < t then m >= f and m < t else m >= f or m < t end;
end $$;

create or replace function os.cal_hm(ms bigint) returns text
language sql stable set search_path to '' as $$
  select to_char(to_timestamp(ms / 1000.0) at time zone 'Europe/Belgrade', 'HH24:MI')
$$;

create or replace function os.cal_tick() returns void
language plpgsql security definer set search_path to '' as $$
declare
  dm boolean := coalesce(tg.c('cal_dm'), '') = 'on';
  now_ms bigint := (extract(epoch from now()) * 1000)::bigint;
  r record;
  x record;
  chat bigint;
  txt text;
  sent boolean;
  org text := os.cal_team() ->> 'organizer';
  ln timestamp := now() at time zone 'Europe/Belgrade';
begin
  perform set_config('os.cal_sys', '1', true);

  -- 1) novo snimanje preko obaveze (hard): jedna poruka po osobi, 2 min posle poslednje izmene
  for r in
    select c.data ->> 'person' p, c.data ->> 'date' dd, array_agg(c.id order by (c.data ->> 'os')::bigint) ids,
           min((c.data ->> 'shootStart')::bigint) first_shoot,
           max((c.data ->> 'changedAt')::bigint) last_change
    from os.docs c
    where c.col = 'calConflicts' and c.data ->> 'status' = 'open' and c.data ->> 'severity' = 'hard'
      and coalesce(c.data ->> 'after', 'false') <> 'true' and c.data ->> 'notifiedAt' is null
      and os.cal_d(c.data ->> 'date') >= (now() at time zone 'Europe/Belgrade')::date
    group by 1, 2
    having max((c.data ->> 'changedAt')::bigint) <= now_ms - 120000
  loop
    continue when os.cal_quiet(r.p) and r.first_shoot > now_ms + 12 * 3600000;
    chat := (select tg_user_id from os.people where slug = r.p);
    sent := false;
    if dm and chat is not null then
      txt := '';
      for x in
        select c.data, coalesce(ev.data ->> 'title', 'Obaveza') title
        from os.docs c
        left join os.docs ev on ev.id = c.data ->> 'eventId' and ev.col = case when c.data ->> 'eventKind' = 'meeting' then 'tasks' else 'cal' end
        where c.col = 'calConflicts' and c.id = any (r.ids)
        order by (c.data ->> 'os')::bigint
      loop
        txt := txt || case when txt = '' then
                 E'🎬 <b>' || tg.h(coalesce(tg.name(x.data ->> 'by'), 'Nina')) || '</b> je zakazala snimanje <b>'
                 || tg.h(coalesce((select string_agg(coalesce(k.data ->> 'name', k.id), ', ') from os.docs k
                                   where k.col = 'clients' and k.id in (select jsonb_array_elements_text(x.data -> 'clients'))), 'Skeylo'))
                 || '</b> u <b>' || tg.d(os.cal_d(x.data ->> 'date')) || ' ' || os.cal_hm((x.data ->> 'shootStart')::bigint)
                 || '–' || os.cal_hm((x.data ->> 'shootEnd')::bigint) || E'</b>.\n'
               else '' end
               || 'Preklapa se sa tvojom obavezom <b>‘' || tg.h(x.title) || '’ ' || os.cal_hm((x.data ->> 'os')::bigint)
               || '–' || os.cal_hm((x.data ->> 'oe')::bigint) || E'</b>.\n';
      end loop;
      -- poruka pogođenima (Nina je upiše u planeru dana, days.crewMsg)
      txt := txt || coalesce(E'💬 „' || tg.h(nullif(btrim((select k.data ->> 'crewMsg' from os.docs k where k.col = 'days' and k.id = r.dd)), '')) || E'“\n', '');
      txt := txt || 'Snimanje ima prednost. Pomeri ili otkaži obavezu u OS-u: ' || tg.c('os_url') || '#cal';
      perform tg.push('cal:cf:' || r.p || ':' || md5(array_to_string(r.ids, ',')) || ':' || now_ms / 60000,
                      'cal_conflict', txt, null, chat, false, 'dm');
      sent := true;
    end if;
    update os.docs set data = data || jsonb_build_object('notifiedAt', now_ms, 'notifiedVia', case when sent then 'telegram' else 'inapp' end),
                       v = nextval('os.docs_v'), updated_at = now()
    where col = 'calConflicts' and id = any (r.ids);
  end loop;

  -- 2) meki konflikti i obaveze upisane preko snimanja: Nina u OS-u, Telegram samo hard < 48 h
  for r in
    select c.id, c.data from os.docs c
    where c.col = 'calConflicts' and c.data ->> 'status' = 'open' and c.data ->> 'notifiedAt' is null
      and (c.data ->> 'severity' = 'soft' or coalesce(c.data ->> 'after', 'false') = 'true')
      and (c.data ->> 'changedAt')::bigint <= now_ms - 120000
  loop
    sent := false;
    if dm and r.data ->> 'after' = 'true' and r.data ->> 'severity' = 'hard'
       and (r.data ->> 'shootStart')::bigint < now_ms + 48 * 3600000 and (r.data ->> 'shootStart')::bigint > now_ms then
      chat := (select tg_user_id from os.people where slug = org);
      if chat is not null and org is distinct from r.data ->> 'person' then
        perform tg.push('cal:after:' || r.id, 'cal_after',
          '🗓️ <b>' || tg.h(tg.name(r.data ->> 'person')) || '</b> je upisao obavezu tokom snimanja '
          || tg.d(os.cal_d(r.data ->> 'date')) || ' (' || os.cal_hm((r.data ->> 'os')::bigint) || '–' || os.cal_hm((r.data ->> 'oe')::bigint) || ').',
          null, chat, false, 'dm');
        sent := true;
      end if;
    end if;
    update os.docs set data = data || jsonb_build_object('notifiedAt', now_ms, 'notifiedVia', case when sent then 'telegram' else 'inapp' end),
                       v = nextval('os.docs_v'), updated_at = now()
    where col = 'calConflicts' and id = r.id;
  end loop;

  -- 3) konflikt rešen pomeranjem snimanja (samo ko je dobio Telegram)
  for r in
    select c.id, c.data from os.docs c
    where c.col = 'calConflicts' and c.data ->> 'status' = 'resolved_shoot_changed'
      and c.data ->> 'notifiedVia' = 'telegram' and c.data ->> 'resolvedNotifiedAt' is null
      and (c.data ->> 'changedAt')::bigint <= now_ms - 120000
  loop
    chat := (select tg_user_id from os.people where slug = r.data ->> 'person');
    if dm and chat is not null then
      perform tg.push('cal:ok:' || r.id || ':' || (r.data ->> 'resolvedAt'), 'cal_resolved',
        '✅ Konflikt rešen: snimanje ' || tg.d(os.cal_d(r.data ->> 'date')) || ' je pomereno ili otkazano.', null, chat, false, 'dm');
    end if;
    update os.docs set data = data || jsonb_build_object('resolvedNotifiedAt', now_ms), v = nextval('os.docs_v'), updated_at = now()
    where col = 'calConflicts' and id = r.id;
  end loop;

  -- 4) podsetnici (method telegram), prozor 10 min, ključ sprečava duplo slanje
  if dm then
    for r in
      select d.id, d.data, (rem ->> 'minutes')::int mins, p.tg_user_id tgid
      from os.docs d
      cross join lateral jsonb_array_elements(case when jsonb_typeof(d.data -> 'reminders') = 'array' then d.data -> 'reminders' else '[]'::jsonb end) rem
      join os.people p on p.slug = d.data ->> 'owner' and p.tg_user_id is not null
      where d.col = 'cal' and rem ->> 'method' = 'telegram' and coalesce(d.data ->> 'status', '') <> 'cancelled'
    loop
      for x in select * from os.cal_inst(r.data, now() + make_interval(mins => r.mins) - interval '10 minutes', now() + make_interval(mins => r.mins) + interval '1 minute') loop
        continue when x.s - make_interval(mins => r.mins) > now();
        perform tg.push('cal:rem:' || r.id || ':' || x.inst || ':' || r.mins, 'cal_reminder',
          '⏰ ' || tg.h(coalesce(r.data ->> 'title', 'Obaveza')) || ' · '
          || case when x.all_day then tg.d(x.inst) else to_char(x.s at time zone 'Europe/Belgrade', 'HH24:MI') end,
          null, r.tgid, false, 'dm');
      end loop;
    end loop;
  end if;

  -- 5) jednom dnevno (03:xx): ceo horizont ponovo + čišćenje istorije cron-a
  if extract(hour from ln) = 3 and not exists (select 1 from tg.seen where key = 'cal:resync:' || ln::date) then
    insert into tg.seen (key) values ('cal:resync:' || ln::date) on conflict do nothing;
    perform os.cal_resync();
    delete from cron.job_run_details
    where jobid in (select jobid from cron.job where jobname = 'cal-tick') and end_time < now() - interval '2 days';
  end if;

  perform set_config('os.cal_sys', '', true);
exception when others then
  raise warning 'os.cal_tick: %', sqlerrm;
end $$;

insert into tg.cfg (k, v) values ('cal_dm', 'off') on conflict (k) do nothing;

select cron.schedule('cal-tick', '* * * * *', 'select os.cal_tick()');

-- ---------------------------------------------------------------------------------------------
-- 8. MCP: lične obaveze kroz os.mcp_write2 (undo i log kao za sve ostalo)
-- ---------------------------------------------------------------------------------------------

-- isto kao docs/os/mcp-v2.sql, samo je dodata kolekcija cal (os.cal_guard proverava vlasnika)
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
    'noteFolders', 'files', 'ledger', 'angles', 'goals', 'cpages', 'leads', 'cal'];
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

-- ---------------------------------------------------------------------------------------------
-- 9. Prava
-- ---------------------------------------------------------------------------------------------

revoke all on function os.cal_ack(text, text, text) from public, anon;
grant execute on function os.cal_ack(text, text, text) to authenticated;
revoke all on function os.cal_resync() from public, anon;
grant execute on function os.cal_resync() to authenticated;
revoke all on function os.cal_tick() from public, anon, authenticated;
revoke all on function os.cal_sync(date, text, text) from public, anon, authenticated;
revoke all on function os.cal_want(date, text) from public, anon, authenticated;
revoke all on function os.cal_person_inst(text, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function os.cal_shoot(date) from public, anon, authenticated;
revoke all on function os.cal_shoot_dates(date, date) from public, anon, authenticated;
revoke all on function os.cal_team() from public, anon, authenticated;
revoke all on function os.cal_quiet(text) from public, anon, authenticated;

-- calCfg/team postoji tek posle ove migracije: OS po njemu zna da sme da upisuje lične obaveze
-- (bez nje bi cal zapis bio vidljiv celom timu, jer stari docs_read ne štiti kolekciju cal)
insert into os.docs (col, id, data, v, updated_at)
values ('calCfg', 'team', jsonb_build_object('defaultCrew', jsonb_build_array('mihajlo', 'nina'), 'bufferMin', 30,
        'dayFrom', '08:00', 'dayTo', '20:00', 'shootDays', jsonb_build_array(1, 2, 3, 4, 5, 6), 'organizer', 'nina', 'order', 0),
        nextval('os.docs_v'), now())
on conflict (col, id) do nothing;

-- posle migracije: konflikti za postojeće sastanke na završenim snimajućim danima
select os.cal_resync();
