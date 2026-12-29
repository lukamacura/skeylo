-- Skeylo OS · Fakture: delimično korišćenje avansa.
-- Veza faktura–predračun dobija iznos (os.faktura_avansi), pa isti predračun može na više faktura.
-- Ostatak se uvek računa iz veza: uplaćeno minus veze faktura koje nisu stornirane (nacrt rezerviše).
-- os.fakture.avansi ostaje snimak za dokument (id, broj, datum uplate, iznos), a os.predracuni.faktura_id
-- se više ne koristi (kolona ostaje zbog vraćanja).
-- Pušta se PRE novog koda u public/os-app. Vraćanje: docs/fakture/avans-iznos-rollback.sql. Uputstvo: README.md.
begin;

-- 1. Rezervna kopija (šema backup nije dostupna aplikaciji)
create schema if not exists backup;
create table backup.fak_avans_fakture as table os.fakture;
create table backup.fak_avans_stavke_fakture as table os.stavke_fakture;
create table backup.fak_avans_predracuni as table os.predracuni;
create table backup.fak_avans_stavke_predracuna as table os.stavke_predracuna;
revoke all on backup.fak_avans_fakture, backup.fak_avans_stavke_fakture,
  backup.fak_avans_predracuni, backup.fak_avans_stavke_predracuna from public, anon, authenticated;

-- 2. Veza sa iznosom
create table os.faktura_avansi (
  faktura_id uuid not null references os.fakture (id) on delete cascade,
  predracun_id uuid not null references os.predracuni (id) on delete restrict,
  iznos numeric(14,2) not null check (iznos > 0),
  created_at timestamptz not null default now(),
  primary key (faktura_id, predracun_id)
);
create index faktura_avansi_predracun on os.faktura_avansi (predracun_id);
alter table os.faktura_avansi enable row level security;
create policy fak_team_read on os.faktura_avansi for select to authenticated using ((select os.is_member()));
revoke all on os.faktura_avansi from public, anon, authenticated;
grant select on os.faktura_avansi to authenticated;

-- 3. Postojeće veze dobijaju iznos koji su odbijale; nejednoznačne prekidaju migraciju i ispisuju se
do $$
declare v text;
begin
  select string_agg(m, E'\n') into v from (
    select 'Faktura ' || f.broj || ': avans bez postojećeg predračuna ili iznosa: ' || x::text as m
      from os.fakture f, jsonb_array_elements(f.avansi) x
     where coalesce((x ->> 'iznos')::numeric, 0) <= 0
        or not exists (select 1 from os.predracuni p where p.id::text = x ->> 'id')
    union all
    select 'Faktura ' || f.broj || ': zbir avansa se ne slaže sa odbijenim iznosom.' from os.fakture f
     where f.avans <> coalesce((select sum((x ->> 'iznos')::numeric) from jsonb_array_elements(f.avansi) x), 0)
    union all
    select 'Predračun ' || p.broj || ' vezan je za fakturu ' || f.broj || ', a ona nema taj avans.'
      from os.predracuni p join os.fakture f on f.id = p.faktura_id
     where not exists (select 1 from jsonb_array_elements(f.avansi) x where x ->> 'id' = p.id::text)
    union all
    select 'Predračun ' || p.broj || ' je na više faktura i njihov zbir prelazi uplatu.'
      from os.predracuni p join os.fakture f on f.status <> 'stornirana'
      join lateral jsonb_array_elements(f.avansi) x on x ->> 'id' = p.id::text
     group by p.id, p.broj, p.iznos_uplate
    having sum((x ->> 'iznos')::numeric) > coalesce(p.iznos_uplate, 0)
  ) q;
  if v is not null then
    raise exception E'Veze koje ne mogu jednoznačno da se prevedu (ništa nije promenjeno):\n%', v;
  end if;
end $$;
insert into os.faktura_avansi (faktura_id, predracun_id, iznos)
select f.id, (x ->> 'id')::uuid, (x ->> 'iznos')::numeric
from os.fakture f, jsonb_array_elements(f.avansi) x;
update os.predracuni set faktura_id = null where faktura_id is not null;

-- 4. Pomoćne funkcije (zovu ih samo RPC funkcije)
create function os.rsd(p numeric) returns text language sql immutable set search_path to '' as $$
  select translate(to_char(p, 'FM999,999,999,990.00'), ',.', '.,') $$;
create function os.pred_iskorisceno(p_id uuid, p_osim uuid default null) returns numeric
language sql volatile security definer set search_path to '' as $$
  select coalesce(sum(a.iznos), 0) from os.faktura_avansi a join os.fakture f on f.id = a.faktura_id
  where a.predracun_id = p_id and f.status <> 'stornirana' and f.id is distinct from p_osim $$;
create function os.pred_fakture(p_id uuid, p_sve boolean) returns text
language sql volatile security definer set search_path to '' as $$
  select string_agg(case f.status when 'nacrt' then 'nacrt ' when 'stornirana' then 'stornirana ' else '' end
    || f.broj || ' (' || os.rsd(a.iznos) || ' RSD)', ', ' order by f.godina, f.redni_broj)
  from os.faktura_avansi a join os.fakture f on f.id = a.faktura_id
  where a.predracun_id = p_id and (p_sve or f.status <> 'stornirana') $$;

-- Provera i upis avansa jedne fakture. Predračuni se zaključavaju (redom po id), pa dve fakture sačuvane
-- istovremeno ne mogu da potroše isti ostatak. Avans je {id, iznos}; sam id (stara verzija forme u
-- otvorenom tabu) znači ceo uplaćen iznos, kao ranije.
drop function os.fak_avansi(uuid, jsonb, uuid, boolean);
create function os.fak_avansi(p_klijent uuid, p_avansi jsonb, p_faktura uuid, p_ukupno numeric) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare
  v_out jsonb := '[]'::jsonb;
  v_sum numeric := 0;
  v_ost numeric;
  v_iz numeric;
  x record;
  r os.predracuni;
begin
  delete from os.faktura_avansi where faktura_id = p_faktura;
  if p_avansi is null or jsonb_typeof(p_avansi) <> 'array' then return v_out; end if;
  if (select count(*) <> count(distinct coalesce(e ->> 'id', e #>> '{}')) from jsonb_array_elements(p_avansi) e) then
    raise exception 'Isti predračun je naveden dvaput.' using errcode = 'P0001';
  end if;
  for x in
    select (case when jsonb_typeof(e) = 'object' then e ->> 'id' else e #>> '{}' end)::uuid as id,
           jsonb_typeof(e) = 'object' as sa_iznosom, nullif(e ->> 'iznos', '')::numeric as iznos
    from jsonb_array_elements(p_avansi) e order by 1
  loop
    select * into r from os.predracuni where id = x.id for update;
    if not found then raise exception 'Predračun za avans ne postoji.' using errcode = 'P0001'; end if;
    if r.klijent_id is distinct from p_klijent then
      raise exception 'Avans % je od drugog klijenta.', r.broj using errcode = 'P0001';
    end if;
    if r.status <> 'placen' then
      raise exception 'Predračun % nije plaćen, pa nema avansa.', r.broj using errcode = 'P0001';
    end if;
    v_iz := case when x.sa_iznosom then x.iznos else r.iznos_uplate end;
    if v_iz is null or v_iz <= 0 or v_iz <> round(v_iz, 2) then
      raise exception 'Avans %: iznos mora biti veći od nule.', r.broj using errcode = 'P0001';
    end if;
    v_ost := r.iznos_uplate - os.pred_iskorisceno(r.id, p_faktura);
    if v_iz > v_ost then
      raise exception 'Avans %: traženo % RSD, a preostalo je % RSD.', r.broj, os.rsd(v_iz), os.rsd(v_ost)
        using errcode = 'P0001';
    end if;
    v_sum := v_sum + v_iz;
    insert into os.faktura_avansi (faktura_id, predracun_id, iznos) values (p_faktura, r.id, v_iz);
    v_out := v_out || jsonb_build_array(jsonb_build_object('id', r.id, 'broj', r.broj,
      'datum_uplate', r.datum_uplate, 'iznos', v_iz));
  end loop;
  if v_sum > p_ukupno then
    raise exception 'Avans (% RSD) je veći od vrednosti fakture (% RSD).', os.rsd(v_sum), os.rsd(p_ukupno)
      using errcode = 'P0001';
  end if;
  select coalesce(jsonb_agg(e order by e ->> 'datum_uplate', e ->> 'broj'), '[]'::jsonb)
    into v_out from jsonb_array_elements(v_out) e;
  return v_out;
end $$;
revoke all on function os.rsd(numeric), os.pred_iskorisceno(uuid, uuid), os.pred_fakture(uuid, boolean),
  os.fak_avansi(uuid, jsonb, uuid, numeric) from public, anon, authenticated;

-- 5. RPC funkcije (prava pristupa ostaju ista)
CREATE OR REPLACE FUNCTION os.fak_sacuvaj(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_dat date := nullif(p ->> 'datum_izdavanja', '')::date;
  v_st text;
  s jsonb;
  i int := 0;
  v_av jsonb;
  v_uk numeric;
begin
  if not os.is_member() then raise exception 'not_granted' using errcode = '42501'; end if;
  if v_dat is null then raise exception 'Upiši datum izdavanja.' using errcode = 'P0001'; end if;
  if v_id is not null then
    select status into v_st from os.fakture where id = v_id for update;
    if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
    if v_st <> 'nacrt' then raise exception 'Izdata faktura je zaključana.' using errcode = 'P0001'; end if;
    update os.fakture set
      redni_broj = (p ->> 'redni_broj')::int,
      godina = extract(year from v_dat)::int,
      klijent_id = (p ->> 'klijent_id')::uuid,
      datum_izdavanja = v_dat,
      mesto_izdavanja = coalesce(p ->> 'mesto_izdavanja', ''),
      datum_prometa_od = nullif(p ->> 'datum_prometa_od', '')::date,
      datum_prometa_do = nullif(p ->> 'datum_prometa_do', '')::date,
      rok_placanja = nullif(p ->> 'rok_placanja', '')::date,
      poziv_na_broj = coalesce(p ->> 'poziv_na_broj', ''),
      napomene = coalesce(p ->> 'napomene', '')
    where id = v_id;
  else
    insert into os.fakture (redni_broj, godina, klijent_id, datum_izdavanja, mesto_izdavanja,
      datum_prometa_od, datum_prometa_do, rok_placanja, poziv_na_broj, napomene)
    values ((p ->> 'redni_broj')::int, extract(year from v_dat)::int, (p ->> 'klijent_id')::uuid,
      v_dat, coalesce(p ->> 'mesto_izdavanja', ''),
      nullif(p ->> 'datum_prometa_od', '')::date, nullif(p ->> 'datum_prometa_do', '')::date,
      nullif(p ->> 'rok_placanja', '')::date, coalesce(p ->> 'poziv_na_broj', ''),
      coalesce(p ->> 'napomene', ''))
    returning id into v_id;
  end if;
  delete from os.stavke_fakture where faktura_id = v_id;
  for s in select value from jsonb_array_elements(coalesce(p -> 'stavke', '[]'::jsonb)) loop
    i := i + 1;
    insert into os.stavke_fakture (faktura_id, redni_broj, opis, jedinica_mere, kolicina, cena, vrsta)
    values (v_id, i, coalesce(s ->> 'opis', ''), coalesce(s ->> 'jedinica_mere', ''),
      coalesce(nullif(s ->> 'kolicina', '')::numeric, 1), coalesce(nullif(s ->> 'cena', '')::numeric, 0),
      coalesce(nullif(s ->> 'vrsta', ''), 'usluga'));
  end loop;
  update os.fakture set ukupno = coalesce(
    (select sum(iznos) from os.stavke_fakture where faktura_id = v_id), 0)
  where id = v_id;
  -- avansi: [{id, iznos}]; bez ključa ostaju već sačuvani, ali se proveravaju prema novom kupcu i iznosu
  select f.ukupno, case when p ? 'avansi' then p -> 'avansi' else f.avansi end
    into v_uk, v_av from os.fakture f where f.id = v_id;
  v_av := os.fak_avansi((p ->> 'klijent_id')::uuid, v_av, v_id, v_uk);
  update os.fakture set
    avansi = v_av,
    avans = coalesce((select sum((x ->> 'iznos')::numeric) from jsonb_array_elements(v_av) x), 0)
  where id = v_id;
  return os.fak_json(v_id);
end $function$;

CREATE OR REPLACE FUNCTION os.fak_izdaj(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  f os.fakture;
  iz os.izdavalac;
  k os.klijenti;
  n int;
  v_uk numeric;
  v_av jsonb;
  v_avs numeric;
  v_avd date;
begin
  if not os.is_member() then raise exception 'not_granted' using errcode = '42501'; end if;
  select * into f from os.fakture where id = p_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if f.status <> 'nacrt' then raise exception 'Faktura je već izdata.' using errcode = 'P0001'; end if;
  select count(*), coalesce(sum(iznos), 0) into n, v_uk from os.stavke_fakture where faktura_id = p_id;
  if n = 0 then raise exception 'Faktura nema nijednu stavku.' using errcode = 'P0001'; end if;
  if exists (select 1 from os.stavke_fakture where faktura_id = p_id and btrim(opis) = '') then
    raise exception 'Svaka stavka mora da ima opis.' using errcode = 'P0001';
  end if;
  if v_uk <= 0 then raise exception 'Iznos za uplatu mora biti veći od nule.' using errcode = 'P0001'; end if;
  -- avansi se proveravaju ponovo, sa zaključavanjem predračuna (dve fakture ne mogu uzeti isti avans)
  v_av := os.fak_avansi(f.klijent_id, f.avansi, p_id, v_uk);
  select coalesce(sum((x ->> 'iznos')::numeric), 0), max((x ->> 'datum_uplate')::date)
    into v_avs, v_avd from jsonb_array_elements(v_av) x;
  select * into iz from os.izdavalac where id = 1;
  if not found or btrim(iz.naziv) = '' then
    raise exception 'Prvo popuni podatke izdavaoca u podešavanjima.' using errcode = 'P0001';
  end if;
  select * into k from os.klijenti where id = f.klijent_id;
  update os.fakture set
    status = 'izdata',
    izdata_at = now(),
    ukupno = v_uk,
    avans = v_avs,
    avansi = v_av,
    izdavalac_snapshot = jsonb_build_object('naziv', iz.naziv, 'adresa', iz.adresa, 'pib', iz.pib,
      'mb', iz.mb, 'tekuci_racun', iz.tekuci_racun, 'banka', iz.banka, 'email', iz.email,
      'telefon', iz.telefon, 'logo_path', iz.logo_path),
    kupac_snapshot = jsonb_build_object('naziv', k.naziv, 'adresa', k.adresa, 'mesto', k.mesto,
      'pib', k.pib, 'mb', k.mb, 'email', k.email)
  where id = p_id;
  if jsonb_array_length(v_av) > 0 then
    -- ceo iznos pokriven avansom: faktura je plaćena danom (poslednje) avansne uplate
    if v_avs = v_uk then
      update os.fakture set status = 'placena', datum_placanja = v_avd where id = p_id;
    end if;
  end if;
  return os.fak_json(p_id);
end $function$;

CREATE OR REPLACE FUNCTION os.fak_obrisi(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  f os.fakture;
  o os.fakture;
  a record;
  r os.predracuni;
begin
  if not os.is_member() then raise exception 'not_granted' using errcode = '42501'; end if;
  select * into f from os.fakture where id = p_id for update;
  if not found then raise exception 'Faktura ne postoji.' using errcode = 'P0001'; end if;
  if f.status = 'nacrt' then
    delete from os.fakture where id = p_id;
    return;
  end if;
  if f.status = 'stornirana' then
    raise exception 'Stornirana faktura se ne briše. Prvo obriši njen storno.' using errcode = 'P0001';
  end if;
  if f.sef_status is not null then
    raise exception 'Faktura je poslata na SEF, zato se ne briše. Storniraj je.' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtext('os.fakture.broj'), f.godina);
  if exists (select 1 from os.fakture
             where godina = f.godina and redni_broj > f.redni_broj and status <> 'nacrt') then
    raise exception 'Briše se samo poslednja izdata faktura u godini, da ne ostane rupa u brojevima. Ovu storniraj.'
      using errcode = 'P0001';
  end if;
  perform set_config('os.fak_brisanje', p_id::text, true);
  if f.storno_za_fakturu_id is not null then
    -- original se vraća, a sa njim i njegovi avansi
    select * into o from os.fakture where id = f.storno_za_fakturu_id for update;
    if found then
      for a in select * from os.faktura_avansi where faktura_id = o.id order by predracun_id loop
        select * into r from os.predracuni where id = a.predracun_id for update;
        if r.status <> 'placen' or os.pred_iskorisceno(r.id, o.id) + a.iznos > r.iznos_uplate then
          raise exception 'Avans % iz fakture % je u međuvremenu iskorišćen ili vraćen. Prvo to poništi.', r.broj, o.broj
            using errcode = 'P0001';
        end if;
      end loop;
    end if;
    update os.fakture
       set status = case when datum_placanja is null then 'izdata' else 'placena' end
     where id = f.storno_za_fakturu_id and status = 'stornirana';
  end if;
  -- brisanje izdate fakture oslobađa njene avanse (os.faktura_avansi, on delete cascade)
  delete from os.fakture where id = p_id;
  perform set_config('os.fak_brisanje', '', true);
end $function$;

CREATE OR REPLACE FUNCTION os.pred_placen(p_id uuid, p_datum date, p_iznos numeric DEFAULT NULL::numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r os.predracuni;
  v_iz numeric;
  v_isk numeric;
begin
  if not os.is_member() then raise exception 'not_granted' using errcode = '42501'; end if;
  select * into r from os.predracuni where id = p_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  v_isk := os.pred_iskorisceno(p_id);
  if p_datum is null then
    if r.status <> 'placen' then raise exception 'Predračun nije označen kao plaćen.' using errcode = 'P0001'; end if;
    if v_isk > 0 then
      raise exception 'Avans % je iskorišćen, pa uplata ne može da se vrati. Fakture: %.', r.broj, os.pred_fakture(p_id, false)
        using errcode = 'P0001';
    end if;
    update os.predracuni set status = 'izdat', datum_uplate = null, iznos_uplate = null where id = p_id;
  else
    if r.status not in ('izdat', 'placen') then
      raise exception 'Samo izdat predračun može biti plaćen.' using errcode = 'P0001';
    end if;
    v_iz := round(coalesce(p_iznos, r.ukupno), 2);
    if v_iz <= 0 then raise exception 'Iznos uplate mora biti veći od nule.' using errcode = 'P0001'; end if;
    if v_iz < v_isk then
      raise exception 'Uplata ne može biti manja od iskorišćenog avansa (% RSD). Fakture: %.', os.rsd(v_isk), os.pred_fakture(p_id, false)
        using errcode = 'P0001';
    end if;
    update os.predracuni set status = 'placen', datum_uplate = p_datum, iznos_uplate = v_iz where id = p_id;
  end if;
  return os.pred_json(p_id);
end $function$;

CREATE OR REPLACE FUNCTION os.pred_obrisi(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r os.predracuni;
begin
  if not os.is_member() then raise exception 'not_granted' using errcode = '42501'; end if;
  select * into r from os.predracuni where id = p_id for update;
  if not found then raise exception 'Predračun ne postoji.' using errcode = 'P0001'; end if;
  if exists (select 1 from os.faktura_avansi where predracun_id = p_id) then
    raise exception 'Predračun % se ne briše, vezan je za fakture: %.', r.broj, os.pred_fakture(p_id, true)
      using errcode = 'P0001';
  end if;
  if r.status = 'nacrt' then
    delete from os.predracuni where id = p_id;
    return;
  end if;
  if r.status = 'placen' then raise exception 'Plaćen predračun se ne briše.' using errcode = 'P0001'; end if;
  perform pg_advisory_xact_lock(hashtext('os.predracuni.broj'), r.godina);
  if exists (select 1 from os.predracuni
             where godina = r.godina and redni_broj > r.redni_broj and status <> 'nacrt') then
    raise exception 'Briše se samo poslednji izdat predračun u godini, da se broj ne ponovi. Ovaj poništi.'
      using errcode = 'P0001';
  end if;
  perform set_config('os.pr_brisanje', p_id::text, true);
  delete from os.predracuni where id = p_id;
  perform set_config('os.pr_brisanje', '', true);
end $function$;

-- 6. Telegram pregled: naplaćeno i neplaćeno bez avansa na fakturama, avans se broji jednom, kad je uplaćen
CREATE OR REPLACE FUNCTION tg.week(p date)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  a  timestamptz := (p - 7)::timestamp at time zone 'Europe/Belgrade';
  b  timestamptz := p::timestamp at time zone 'Europe/Belgrade';
  m0 date := date_trunc('month', p)::date;
  done_n int; done_by text; open_n int; late_n int; due_n int; ev_n int;
  l_new int; l_open int; l_won int; web_n int;
  u_n int; u_sum numeric; ul_n int; ul_sum numeric; inv_sum numeric; paid_sum numeric;
  res text;
begin
  select count(*) into done_n from os.docs d
  where d.col = 'tasks' and tg.isdone(d.data) and tg.ms(d.data->>'doneAt') >= a and tg.ms(d.data->>'doneAt') < b;

  select string_agg(tg.h(tg.name(s)) || ' ' || c, ' · ' order by c desc) into done_by
  from (select d.data->>'doneBy' as s, count(*) as c from os.docs d
        where d.col = 'tasks' and tg.isdone(d.data) and tg.ms(d.data->>'doneAt') >= a and tg.ms(d.data->>'doneAt') < b
          and coalesce(d.data->>'doneBy', '') <> ''
        group by 1) x;

  select count(*), count(*) filter (where tg.todate(d.data->>'due') < p),
         count(*) filter (where tg.todate(d.data->>'due') between p and p + 6)
  into open_n, late_n, due_n
  from os.docs d
  where d.col = 'tasks' and not tg.isdone(d.data) and coalesce(d.data->>'kind', 'none') <> 'event';

  select count(*) into ev_n from os.docs d
  where d.col = 'tasks' and d.data->>'kind' = 'event' and not tg.isdone(d.data)
    and tg.tots(d.data->>'start')::date between p and p + 6;

  select count(*) filter (where tg.ms(d.data->>'createdAt') >= a and tg.ms(d.data->>'createdAt') < b),
         count(*) filter (where coalesce(d.data->>'stage', 'new') not in ('closed', 'rejected')),
         count(*) filter (where d.data->>'stage' = 'closed' and tg.ms(d.data->>'stageAt') >= a and tg.ms(d.data->>'stageAt') < b)
  into l_new, l_open, l_won
  from os.docs d where d.col = 'leads';

  select count(*) into web_n from public.skeylo_leads w where w.created_at >= a and w.created_at < b;

  select count(*), coalesce(sum(ukupno - avans), 0),
         count(*) filter (where rok_placanja < p), coalesce(sum(ukupno - avans) filter (where rok_placanja < p), 0)
  into u_n, u_sum, ul_n, ul_sum
  from os.fakture where status = 'izdata' and storno_za_fakturu_id is null;

  select coalesce(sum(ukupno) filter (where datum_izdavanja >= m0), 0),
         coalesce(sum(ukupno - avans) filter (where status = 'placena' and datum_placanja >= m0), 0)
         -- avans je naplaćen kad stigne po predračunu, a ne kad se iskoristi na fakturi
         + (select coalesce(sum(iznos_uplate), 0) from os.predracuni where status = 'placen' and datum_uplate >= m0)
  into inv_sum, paid_sum
  from os.fakture where status in ('izdata', 'placena') and storno_za_fakturu_id is null;

  res := '📊 <b>Nedeljni pregled</b> · ' || tg.d(p - 7) || ' – ' || tg.d(p - 1)
    || E'\n\n✅ Završeno: <b>' || done_n || '</b>' || coalesce(' (' || done_by || ')', '')
    || E'\n📌 Otvoreno: <b>' || open_n || '</b>' || case when late_n > 0 then ' · 🔴 kasni ' || late_n else '' end
    || E'\n🗓 Narednih 7 dana: ' || due_n || ' rokova · ' || ev_n || ' eventa'
    || E'\n🧲 Leadovi: ' || l_new || ' novih · ' || l_open || ' u toku'
       || case when l_won > 0 then ' · 🎉 ' || l_won || ' zatvoreno' else '' end
       || case when web_n > 0 then ' · 🌐 ' || web_n || ' sa sajta' else '' end
    || E'\n💸 Neplaćeno: ' || u_n || ' fakt. · ' || tg.rsd(u_sum)
       || case when ul_n > 0 then ' (van roka ' || ul_n || ' · ' || tg.rsd(ul_sum) || ')' else '' end
    || E'\n🧾 U ' || tg.mesec(p) || ': fakturisano ' || tg.rsd(inv_sum) || ' · naplaćeno ' || tg.rsd(paid_sum);
  return res;
end $function$;

CREATE OR REPLACE FUNCTION tg.brief(p date)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  per  record;
  t    record;
  res  text := case when extract(hour from tg.lnow()) < 12 then '☀️ <b>Dobro jutro, tim!</b> ' else '📋 <b>Danas</b> · ' end
               || tg.dlong(p);
  sec  text;
  n    int;
  any_ boolean := false;
begin
  for per in select slug from os.people order by created_at loop
    sec := '';
    n := 0;
    for t in
      select d.data, tg.todate(d.data->>'due') as due
      from os.docs d
      where d.col = 'tasks' and not tg.isdone(d.data) and coalesce(d.data->>'kind', 'none') <> 'event'
        and tg.arr(d.data->'assignees') ? per.slug
        and tg.todate(d.data->>'due') <= p
      order by 2, d.data->>'title'
    loop
      n := n + 1;
      if n <= 12 then
        sec := sec || E'\n' || case when t.due < p then '🔴 ' else '📌 ' end
          || tg.h(tg.cut(t.data->>'title', 120))
          || coalesce(' · ' || tg.hn(tg.client(t.data->>'clientId')), '')
          || case when t.due < p then ' — <i>kasni ' || (p - t.due) || ' d</i>' else '' end;
      end if;
    end loop;
    if n > 12 then sec := sec || E'\n<i>+ još ' || (n - 12) || '</i>'; end if;

    for t in
      select d.data, tg.tots(d.data->>'start') as st, tg.tots(d.data->>'end') as en
      from os.docs d
      where d.col = 'tasks' and d.data->>'kind' = 'event' and not tg.isdone(d.data)
        and tg.arr(d.data->'assignees') ? per.slug
        and tg.tots(d.data->>'start')::date = p
      order by 2
    loop
      sec := sec || E'\n📅 ' || to_char(t.st, 'HH24:MI')
        || case when t.en > t.st then '–' || to_char(t.en, 'HH24:MI') else '' end
        || ' ' || tg.h(tg.cut(t.data->>'title', 120))
        || coalesce(' · ' || tg.hn(tg.client(t.data->>'clientId')), '');
    end loop;

    if sec <> '' then
      res := res || E'\n\n' || tg.who(per.slug) || sec;
      any_ := true;
    end if;
  end loop;

  if not any_ then res := res || E'\n\n✨ Danas nema rokova ni eventa.'; end if;

  sec := '';
  for t in
    select d.data, tg.todate(d.data->>'nextDate') as nd
    from os.docs d
    where d.col = 'leads' and coalesce(d.data->>'stage', 'new') not in ('closed', 'rejected')
      and tg.todate(d.data->>'nextDate') <= p
    order by 2 limit 10
  loop
    sec := sec || E'\n• ' || tg.h(tg.cut(t.data->>'name', 60))
      || coalesce(': ' || tg.hn(tg.cut(t.data->>'nextStep', 100)), '')
      || case when t.nd < p then ' — <i>kasni ' || (p - t.nd) || ' d</i>' else '' end;
  end loop;
  if sec <> '' then res := res || E'\n\n🧲 <b>Follow-up leadova</b>' || sec; end if;

  sec := '';
  for t in
    select f.broj, f.ukupno - f.avans as ukupno, f.rok_placanja, coalesce(f.kupac_snapshot->>'naziv', k.naziv) as kupac
    from os.fakture f left join os.klijenti k on k.id = f.klijent_id
    where f.status = 'izdata' and f.storno_za_fakturu_id is null and f.rok_placanja < p
    order by f.rok_placanja limit 10
  loop
    sec := sec || E'\n• ' || tg.h(t.broj) || ' · ' || tg.h(tg.cut(t.kupac, 60)) || ' · ' || tg.rsd(t.ukupno)
      || ' — <i>kasni ' || (p - t.rok_placanja) || ' d</i>';
  end loop;
  if sec <> '' then res := res || E'\n\n💸 <b>Fakture van roka</b>' || sec; end if;

  return res || E'\n\n<a href="' || tg.h(tg.c('os_url') || '#tasks') || '">Otvori taskove u OS-u</a>';
end $function$;

commit;
