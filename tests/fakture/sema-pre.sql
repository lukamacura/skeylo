-- Skeylo OS · Fakture (preduzetnik paušalac, van PDV-a)
-- izdavalac (1 red), klijenti (kupci), fakture, stavke_fakture, view kpo.
-- Svi upisi u fakture/stavke idu kroz RPC fak_*; tim (os.is_member) sve vidi.

create table os.izdavalac (
  id smallint primary key default 1 check (id = 1),
  naziv text not null default '',
  adresa text not null default '',
  pib text not null default '',
  mb text not null default '',
  tekuci_racun text not null default '',
  banka text not null default '',
  email text not null default '',
  telefon text not null default '',
  logo_path text,
  mesto_izdavanja text not null default '',
  sifra_delatnosti text not null default '',
  limit_pausal numeric(14,2) not null default 6000000 check (limit_pausal > 0),
  limit_pdv numeric(14,2) not null default 8000000 check (limit_pdv > 0),
  upozorenje_1 smallint not null default 80 check (upozorenje_1 between 1 and 100),
  upozorenje_2 smallint not null default 95 check (upozorenje_2 between 1 and 100)
);

create table os.klijenti (
  id uuid primary key default gen_random_uuid(),
  naziv text not null check (btrim(naziv) <> ''),
  adresa text not null default '',
  mesto text not null default '',
  pib text not null default '',
  mb text not null default '',
  email text not null default '',
  opis_usluge text not null default '',
  jedinica_mere text not null default 'usluga',
  rok_placanja smallint not null default 8 check (rok_placanja between 0 and 365),
  arhiviran boolean not null default false,
  created_at timestamptz not null default now()
);

create table os.fakture (
  id uuid primary key default gen_random_uuid(),
  redni_broj int not null check (redni_broj between 1 and 99999),
  godina smallint not null check (godina between 2000 and 2100),
  broj text generated always as (
    (case when redni_broj < 10 then '0' else '' end) || redni_broj::text || '/' || godina::text
  ) stored,
  klijent_id uuid not null references os.klijenti (id) on delete restrict,
  datum_izdavanja date not null,
  mesto_izdavanja text not null default '',
  datum_prometa_od date,
  datum_prometa_do date,
  rok_placanja date,
  poziv_na_broj text not null default '',
  status text not null default 'nacrt'
    check (status in ('nacrt', 'izdata', 'placena', 'stornirana')),
  datum_placanja date,
  ukupno numeric(14,2) not null default 0,
  napomene text not null default '',
  pdf_url text,
  storno_za_fakturu_id uuid references os.fakture (id) on delete restrict,
  izdavalac_snapshot jsonb,
  kupac_snapshot jsonb,
  sef_status text,
  izdata_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fakture_broj_godina unique (godina, redni_broj),
  constraint fakture_godina check (godina = extract(year from datum_izdavanja)),
  constraint fakture_snapshot check (
    status = 'nacrt' or (izdavalac_snapshot is not null and kupac_snapshot is not null)
  ),
  constraint fakture_placena check (status <> 'placena' or datum_placanja is not null),
  constraint fakture_promet check (
    datum_prometa_od is null or datum_prometa_do is null or datum_prometa_od <= datum_prometa_do
  )
);
create index fakture_klijent_idx on os.fakture (klijent_id);
create index fakture_storno_idx on os.fakture (storno_za_fakturu_id);

create table os.stavke_fakture (
  id uuid primary key default gen_random_uuid(),
  faktura_id uuid not null references os.fakture (id) on delete cascade,
  redni_broj smallint not null check (redni_broj > 0),
  opis text not null default '',
  jedinica_mere text not null default '',
  kolicina numeric(12,3) not null default 1,
  cena numeric(14,2) not null default 0,
  iznos numeric(14,2) generated always as (round(kolicina * cena, 2)) stored,
  vrsta text not null default 'usluga' check (vrsta in ('usluga', 'proizvod')),
  constraint stavke_rb unique (faktura_id, redni_broj)
);

-- Izdata faktura je zaključana: menja se samo status (plaćena / stornirana),
-- datum plaćanja, pdf i sef_status. Briše se samo nacrt.
create function os.fakture_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'nacrt' then
      raise exception 'Izdata faktura se ne briše, može samo da se stornira.' using errcode = 'P0001';
    end if;
    return old;
  end if;
  if old.status <> 'nacrt' then
    if (new.redni_broj, new.godina, new.klijent_id, new.datum_izdavanja, new.mesto_izdavanja,
        new.datum_prometa_od, new.datum_prometa_do, new.rok_placanja, new.poziv_na_broj,
        new.ukupno, new.napomene, new.storno_za_fakturu_id, new.izdavalac_snapshot,
        new.kupac_snapshot, new.izdata_at, new.created_by)
       is distinct from
       (old.redni_broj, old.godina, old.klijent_id, old.datum_izdavanja, old.mesto_izdavanja,
        old.datum_prometa_od, old.datum_prometa_do, old.rok_placanja, old.poziv_na_broj,
        old.ukupno, old.napomene, old.storno_za_fakturu_id, old.izdavalac_snapshot,
        old.kupac_snapshot, old.izdata_at, old.created_by) then
      raise exception 'Izdata faktura je zaključana.' using errcode = 'P0001';
    end if;
    if new.status is distinct from old.status and not (
         (old.status = 'izdata' and new.status in ('placena', 'stornirana'))
      or (old.status = 'placena' and new.status in ('izdata', 'stornirana'))) then
      raise exception 'Nedozvoljena promena statusa.' using errcode = 'P0001';
    end if;
  elsif new.status not in ('nacrt', 'izdata') then
    raise exception 'Nacrt se prvo izdaje.' using errcode = 'P0001';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger fakture_guard before update or delete on os.fakture
  for each row execute function os.fakture_guard();

create function os.stavke_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (
    select 1 from os.fakture
    where id in (
      case when tg_op = 'DELETE' then old.faktura_id else new.faktura_id end,
      case when tg_op = 'UPDATE' then old.faktura_id end)
      and status <> 'nacrt') then
    raise exception 'Stavke izdate fakture su zaključane.' using errcode = 'P0001';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger stavke_guard before insert or update or delete on os.stavke_fakture
  for each row execute function os.stavke_guard();

-- KPO: knjiga prihoda paušalca. Redni broj kreće od 1 svake godine (po datumu izdavanja).
create view os.kpo with (security_invoker = true) as
select
  extract(year from f.datum_izdavanja)::int as godina,
  row_number() over (
    partition by extract(year from f.datum_izdavanja)
    order by f.datum_izdavanja, f.godina, f.redni_broj)::int as redni_broj,
  f.id as faktura_id,
  f.datum_izdavanja as datum,
  f.broj,
  f.status,
  f.storno_za_fakturu_id is not null as storno,
  o.broj as storno_za_broj,
  coalesce(f.kupac_snapshot ->> 'naziv', '') as kupac,
  coalesce(s.proizvodi, 0)::numeric(14,2) as proizvodi,
  coalesce(s.usluge, 0)::numeric(14,2) as usluge,
  (coalesce(s.proizvodi, 0) + coalesce(s.usluge, 0))::numeric(14,2) as ukupno
from os.fakture f
left join os.fakture o on o.id = f.storno_za_fakturu_id
left join lateral (
  select sum(iznos) filter (where vrsta = 'proizvod') as proizvodi,
         sum(iznos) filter (where vrsta = 'usluga') as usluge
  from os.stavke_fakture where faktura_id = f.id
) s on true
where f.status <> 'nacrt';

-- ---------- RPC ----------
create function os.fak_json(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  if not os.is_member() then raise exception 'not_granted' using errcode = '42501'; end if;
  select to_jsonb(f) || jsonb_build_object('stavke', coalesce((
           select jsonb_agg(to_jsonb(s) order by s.redni_broj)
           from os.stavke_fakture s where s.faktura_id = f.id), '[]'::jsonb))
    into r from os.fakture f where f.id = p_id;
  if r is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  return r;
end $$;

create function os.fak_sledeci_broj(p_godina int) returns int
language plpgsql stable security definer set search_path = '' as $$
begin
  if not os.is_member() then raise exception 'not_granted' using errcode = '42501'; end if;
  return coalesce((select max(redni_broj) from os.fakture where godina = p_godina), 0) + 1;
end $$;

-- Nacrt: upis ili izmena zajedno sa stavkama (stavke se zamenjuju celim spiskom).
create function os.fak_sacuvaj(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_dat date := nullif(p ->> 'datum_izdavanja', '')::date;
  v_st text;
  s jsonb;
  i int := 0;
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
  return os.fak_json(v_id);
end $$;

-- Izdavanje: zaključava fakturu i kopira podatke izdavaoca i kupca (snapshot).
create function os.fak_izdaj(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  f os.fakture;
  iz os.izdavalac;
  k os.klijenti;
  n int;
  v_uk numeric;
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
  select * into iz from os.izdavalac where id = 1;
  if not found or btrim(iz.naziv) = '' then
    raise exception 'Prvo popuni podatke izdavaoca u podešavanjima.' using errcode = 'P0001';
  end if;
  select * into k from os.klijenti where id = f.klijent_id;
  update os.fakture set
    status = 'izdata',
    izdata_at = now(),
    ukupno = v_uk,
    izdavalac_snapshot = jsonb_build_object('naziv', iz.naziv, 'adresa', iz.adresa, 'pib', iz.pib,
      'mb', iz.mb, 'tekuci_racun', iz.tekuci_racun, 'banka', iz.banka, 'email', iz.email,
      'telefon', iz.telefon, 'logo_path', iz.logo_path),
    kupac_snapshot = jsonb_build_object('naziv', k.naziv, 'adresa', k.adresa, 'mesto', k.mesto,
      'pib', k.pib, 'mb', k.mb, 'email', k.email)
  where id = p_id;
  return os.fak_json(p_id);
end $$;

-- Plaćeno (p_datum) ili vraćanje na neplaćeno (p_datum = null).
create function os.fak_placena(p_id uuid, p_datum date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare f os.fakture;
begin
  if not os.is_member() then raise exception 'not_granted' using errcode = '42501'; end if;
  select * into f from os.fakture where id = p_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if f.storno_za_fakturu_id is not null then
    raise exception 'Storno dokument se ne označava kao plaćen.' using errcode = 'P0001';
  end if;
  if p_datum is null then
    if f.status <> 'placena' then raise exception 'Faktura nije označena kao plaćena.' using errcode = 'P0001'; end if;
    update os.fakture set status = 'izdata', datum_placanja = null where id = p_id;
  else
    if f.status not in ('izdata', 'placena') then
      raise exception 'Samo izdata faktura može biti plaćena.' using errcode = 'P0001';
    end if;
    update os.fakture set status = 'placena', datum_placanja = p_datum where id = p_id;
  end if;
  return os.fak_json(p_id);
end $$;

-- Storno: novi dokument sa sledećim brojem i negativnim stavkama; original postaje "stornirana".
create function os.fak_storniraj(p_id uuid, p_datum date default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  f os.fakture;
  iz os.izdavalac;
  v_dat date := coalesce(p_datum, current_date);
  v_god int := extract(year from coalesce(p_datum, current_date))::int;
  v_rb int;
  v_new uuid;
  v_broj text;
begin
  if not os.is_member() then raise exception 'not_granted' using errcode = '42501'; end if;
  select * into f from os.fakture where id = p_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if f.storno_za_fakturu_id is not null then
    raise exception 'Storno dokument se ne stornira.' using errcode = 'P0001';
  end if;
  if f.status not in ('izdata', 'placena') then
    raise exception 'Stornira se samo izdata faktura.' using errcode = 'P0001';
  end if;
  if v_dat < f.datum_izdavanja then
    raise exception 'Storno ne može biti pre datuma fakture.' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtext('os.fakture.broj'), v_god);
  select coalesce(max(redni_broj), 0) + 1 into v_rb from os.fakture where godina = v_god;
  select * into iz from os.izdavalac where id = 1;
  insert into os.fakture (redni_broj, godina, klijent_id, datum_izdavanja, mesto_izdavanja,
    datum_prometa_od, datum_prometa_do, napomene, storno_za_fakturu_id)
  values (v_rb, v_god, f.klijent_id, v_dat, coalesce(nullif(iz.mesto_izdavanja, ''), f.mesto_izdavanja),
    f.datum_prometa_od, f.datum_prometa_do,
    'Storno fakture br. ' || f.broj || ' od ' || to_char(f.datum_izdavanja, 'DD.MM.YYYY') || '.', p_id)
  returning id, broj into v_new, v_broj;
  insert into os.stavke_fakture (faktura_id, redni_broj, opis, jedinica_mere, kolicina, cena, vrsta)
  select v_new, redni_broj, opis, jedinica_mere, -kolicina, cena, vrsta
  from os.stavke_fakture where faktura_id = p_id;
  update os.fakture set
    status = 'izdata',
    izdata_at = now(),
    poziv_na_broj = v_broj,
    ukupno = coalesce((select sum(iznos) from os.stavke_fakture where faktura_id = v_new), 0),
    izdavalac_snapshot = jsonb_build_object('naziv', iz.naziv, 'adresa', iz.adresa, 'pib', iz.pib,
      'mb', iz.mb, 'tekuci_racun', iz.tekuci_racun, 'banka', iz.banka, 'email', iz.email,
      'telefon', iz.telefon, 'logo_path', iz.logo_path),
    kupac_snapshot = f.kupac_snapshot
  where id = v_new;
  update os.fakture set status = 'stornirana' where id = p_id;
  return os.fak_json(v_new);
end $$;

create function os.fak_obrisi(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not os.is_member() then raise exception 'not_granted' using errcode = '42501'; end if;
  delete from os.fakture where id = p_id and status = 'nacrt';
  if not found then raise exception 'Briše se samo nacrt.' using errcode = 'P0001'; end if;
end $$;

create function os.fak_pdf(p_id uuid, p_path text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not os.is_member() then raise exception 'not_granted' using errcode = '42501'; end if;
  update os.fakture set pdf_url = p_path where id = p_id and status <> 'nacrt';
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
end $$;

-- ---------- pristup: ceo tim ----------
alter table os.izdavalac enable row level security;
alter table os.klijenti enable row level security;
alter table os.fakture enable row level security;
alter table os.stavke_fakture enable row level security;

create policy fak_team on os.izdavalac for all to authenticated
  using ((select os.is_member())) with check ((select os.is_member()));
create policy fak_team on os.klijenti for all to authenticated
  using ((select os.is_member())) with check ((select os.is_member()));
create policy fak_team_read on os.fakture for select to authenticated
  using ((select os.is_member()));
create policy fak_team_read on os.stavke_fakture for select to authenticated
  using ((select os.is_member()));

revoke all on os.izdavalac, os.klijenti, os.fakture, os.stavke_fakture, os.kpo from anon, public;
grant select, insert, update on os.izdavalac to authenticated;
grant select, insert, update, delete on os.klijenti to authenticated;
grant select on os.fakture, os.stavke_fakture, os.kpo to authenticated;

revoke execute on function
  os.fakture_guard(), os.stavke_guard(), os.fak_json(uuid), os.fak_sledeci_broj(int),
  os.fak_sacuvaj(jsonb), os.fak_izdaj(uuid), os.fak_placena(uuid, date),
  os.fak_storniraj(uuid, date), os.fak_obrisi(uuid), os.fak_pdf(uuid, text)
from public, anon;
grant execute on function
  os.fak_json(uuid), os.fak_sledeci_broj(int), os.fak_sacuvaj(jsonb), os.fak_izdaj(uuid),
  os.fak_placena(uuid, date), os.fak_storniraj(uuid, date), os.fak_obrisi(uuid),
  os.fak_pdf(uuid, text)
to authenticated;

-- ---------- Storage: privatni bucket za PDF-ove i logo ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fakture', 'fakture', false, 10485760, array['application/pdf', 'image/png', 'image/jpeg'])
on conflict (id) do nothing;

create policy fakture_team_select on storage.objects for select to authenticated
  using (bucket_id = 'fakture' and (select os.is_member()));
create policy fakture_team_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'fakture' and (select os.is_member()));
create policy fakture_team_update on storage.objects for update to authenticated
  using (bucket_id = 'fakture' and (select os.is_member()))
  with check (bucket_id = 'fakture' and (select os.is_member()));
create policy fakture_team_delete on storage.objects for delete to authenticated
  using (bucket_id = 'fakture' and (select os.is_member()));

-- Brisanje izdate fakture: samo kroz fak_obrisi, samo poslednja izdata u godini, nije na SEF-u.
-- fak_obrisi postavlja transakcioni flag os.fak_brisanje = id; guard-ovi propuštaju samo taj red.

create or replace function os.fakture_guard()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
declare
  v_del text := coalesce(current_setting('os.fak_brisanje', true), '');
begin
  if tg_op = 'DELETE' then
    if old.status <> 'nacrt' and v_del <> old.id::text then
      raise exception 'Izdata faktura se ne briše, može samo da se stornira.' using errcode = 'P0001';
    end if;
    return old;
  end if;
  if old.status <> 'nacrt' then
    if (new.redni_broj, new.godina, new.klijent_id, new.datum_izdavanja, new.mesto_izdavanja,
        new.datum_prometa_od, new.datum_prometa_do, new.rok_placanja, new.poziv_na_broj,
        new.ukupno, new.napomene, new.storno_za_fakturu_id, new.izdavalac_snapshot,
        new.kupac_snapshot, new.izdata_at, new.created_by)
       is distinct from
       (old.redni_broj, old.godina, old.klijent_id, old.datum_izdavanja, old.mesto_izdavanja,
        old.datum_prometa_od, old.datum_prometa_do, old.rok_placanja, old.poziv_na_broj,
        old.ukupno, old.napomene, old.storno_za_fakturu_id, old.izdavalac_snapshot,
        old.kupac_snapshot, old.izdata_at, old.created_by) then
      raise exception 'Izdata faktura je zaključana.' using errcode = 'P0001';
    end if;
    if new.status is distinct from old.status and not (
         (old.status = 'izdata' and new.status in ('placena', 'stornirana'))
      or (old.status = 'placena' and new.status in ('izdata', 'stornirana'))
      -- brisanje storno dokumenta vraća originalu status pre storna
      or (old.status = 'stornirana' and new.status in ('izdata', 'placena') and v_del <> ''
          and exists (select 1 from os.fakture s
                      where s.id::text = v_del and s.storno_za_fakturu_id = old.id))) then
      raise exception 'Nedozvoljena promena statusa.' using errcode = 'P0001';
    end if;
  elsif new.status not in ('nacrt', 'izdata') then
    raise exception 'Nacrt se prvo izdaje.' using errcode = 'P0001';
  end if;
  new.updated_at := now();
  return new;
end $function$;

create or replace function os.stavke_guard()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
begin
  if tg_op = 'DELETE'
     and old.faktura_id::text = coalesce(current_setting('os.fak_brisanje', true), '') then
    return old;
  end if;
  if exists (
    select 1 from os.fakture
    where id in (
      case when tg_op = 'DELETE' then old.faktura_id else new.faktura_id end,
      case when tg_op = 'UPDATE' then old.faktura_id end)
      and status <> 'nacrt') then
    raise exception 'Stavke izdate fakture su zaključane.' using errcode = 'P0001';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $function$;

create or replace function os.fak_obrisi(p_id uuid)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  f os.fakture;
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
    update os.fakture
       set status = case when datum_placanja is null then 'izdata' else 'placena' end
     where id = f.storno_za_fakturu_id and status = 'stornirana';
  end if;
  delete from os.fakture where id = p_id;
  perform set_config('os.fak_brisanje', '', true);
end $function$;
-- Predračuni za avansno plaćanje + avans na konačnoj fakturi.
-- Predračun nije faktura: ne ulazi u KPO (view os.kpo čita samo os.fakture) ni u limite.
-- Konačna faktura nosi pun iznos usluge (KPO), a primljeni avansi se odbijaju samo od iznosa za uplatu.

create table os.predracuni (
  id uuid primary key default gen_random_uuid(),
  redni_broj integer not null check (redni_broj between 1 and 99999),
  godina smallint not null check (godina between 2000 and 2100),
  broj text generated always as (
    'PR-' || case when redni_broj < 10 then '0' else '' end || redni_broj::text || '/' || godina::text
  ) stored,
  klijent_id uuid not null references os.klijenti(id) on delete restrict,
  datum_izdavanja date not null,
  mesto_izdavanja text not null default '',
  vazi_do date,
  period_od date,
  period_do date,
  poziv_na_broj text not null default '',
  napomene text not null default '',
  status text not null default 'nacrt' check (status in ('nacrt', 'izdat', 'placen', 'ponisten')),
  datum_uplate date,
  iznos_uplate numeric(14,2),
  ukupno numeric(14,2) not null default 0,
  faktura_id uuid references os.fakture(id) on delete set null,
  pdf_url text,
  izdavalac_snapshot jsonb,
  kupac_snapshot jsonb,
  izdat_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint predracuni_broj_godina unique (godina, redni_broj),
  constraint predracuni_godina check (godina::numeric = extract(year from datum_izdavanja)),
  constraint predracuni_period check (period_od is null or period_do is null or period_od <= period_do),
  constraint predracuni_placen check (status <> 'placen' or (datum_uplate is not null and iznos_uplate > 0)),
  constraint predracuni_snapshot check (status = 'nacrt' or (izdavalac_snapshot is not null and kupac_snapshot is not null)),
  constraint predracuni_faktura check (faktura_id is null or status = 'placen')
);
create index predracuni_klijent on os.predracuni (klijent_id);
create index predracuni_faktura_idx on os.predracuni (faktura_id) where faktura_id is not null;

create table os.stavke_predracuna (
  id uuid primary key default gen_random_uuid(),
  predracun_id uuid not null references os.predracuni(id) on delete cascade,
  redni_broj smallint not null check (redni_broj > 0),
  opis text not null default '',
  jedinica_mere text not null default '',
  kolicina numeric(12,3) not null default 1,
  cena numeric(14,2) not null default 0,
  iznos numeric(14,2) generated always as (round(kolicina * cena, 2)) stored,
  vrsta text not null default 'usluga' check (vrsta in ('usluga', 'proizvod')),
  constraint stavke_predracuna_rb unique (predracun_id, redni_broj)
);

alter table os.fakture
  add column avans numeric(14,2) not null default 0,
  add column avansi jsonb not null default '[]'::jsonb;
alter table os.fakture
  add constraint fakture_avans check (avans >= 0 and jsonb_typeof(avansi) = 'array');

create or replace function os.predracuni_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_del text := coalesce(current_setting('os.pr_brisanje', true), '');
begin
  if tg_op = 'DELETE' then
    if old.status <> 'nacrt' and v_del <> old.id::text then
      raise exception 'Izdat predračun se ne briše, može samo da se poništi.' using errcode = 'P0001';
    end if;
    return old;
  end if;
  if old.status <> 'nacrt' then
    if (new.redni_broj, new.godina, new.klijent_id, new.datum_izdavanja, new.mesto_izdavanja,
        new.vazi_do, new.period_od, new.period_do, new.poziv_na_broj, new.ukupno, new.napomene,
        new.izdavalac_snapshot, new.kupac_snapshot, new.izdat_at, new.created_by)
       is distinct from
       (old.redni_broj, old.godina, old.klijent_id, old.datum_izdavanja, old.mesto_izdavanja,
        old.vazi_do, old.period_od, old.period_do, old.poziv_na_broj, old.ukupno, old.napomene,
        old.izdavalac_snapshot, old.kupac_snapshot, old.izdat_at, old.created_by) then
      raise exception 'Izdat predračun je zaključan.' using errcode = 'P0001';
    end if;
    if new.status is distinct from old.status and not (
         (old.status = 'izdat' and new.status in ('placen', 'ponisten'))
      or (old.status = 'placen' and new.status = 'izdat')) then
      raise exception 'Nedozvoljena promena statusa predračuna.' using errcode = 'P0001';
    end if;
  elsif new.status not in ('nacrt', 'izdat') then
    raise exception 'Nacrt se prvo izdaje.' using errcode = 'P0001';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger predracuni_guard before update or delete on os.predracuni
  for each row execute function os.predracuni_guard();

create or replace function os.stavke_predracuna_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE'
     and old.predracun_id::text = coalesce(current_setting('os.pr_brisanje', true), '') then
    return old;
  end if;
  if exists (
    select 1 from os.predracuni
    where id in (
      case when tg_op = 'DELETE' then old.predracun_id else new.predracun_id end,
      case when tg_op = 'UPDATE' then old.predracun_id end)
      and status <> 'nacrt') then
    raise exception 'Stavke izdatog predračuna su zaključane.' using errcode = 'P0001';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger stavke_predracuna_guard before insert or update or delete on os.stavke_predracuna
  for each row execute function os.stavke_predracuna_guard();

-- izdata faktura: zaključan je i avans
create or replace function os.fakture_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_del text := coalesce(current_setting('os.fak_brisanje', true), '');
begin
  if tg_op = 'DELETE' then
    if old.status <> 'nacrt' and v_del <> old.id::text then
      raise exception 'Izdata faktura se ne briše, može samo da se stornira.' using errcode = 'P0001';
    end if;
    return old;
  end if;
  if old.status <> 'nacrt' then
    if (new.redni_broj, new.godina, new.klijent_id, new.datum_izdavanja, new.mesto_izdavanja,
        new.datum_prometa_od, new.datum_prometa_do, new.rok_placanja, new.poziv_na_broj,
        new.ukupno, new.napomene, new.storno_za_fakturu_id, new.izdavalac_snapshot,
        new.kupac_snapshot, new.izdata_at, new.created_by, new.avans, new.avansi)
       is distinct from
       (old.redni_broj, old.godina, old.klijent_id, old.datum_izdavanja, old.mesto_izdavanja,
        old.datum_prometa_od, old.datum_prometa_do, old.rok_placanja, old.poziv_na_broj,
        old.ukupno, old.napomene, old.storno_za_fakturu_id, old.izdavalac_snapshot,
        old.kupac_snapshot, old.izdata_at, old.created_by, old.avans, old.avansi) then
      raise exception 'Izdata faktura je zaključana.' using errcode = 'P0001';
    end if;
    if new.status is distinct from old.status and not (
         (old.status = 'izdata' and new.status in ('placena', 'stornirana'))
      or (old.status = 'placena' and new.status in ('izdata', 'stornirana'))
      -- brisanje storno dokumenta vraća originalu status pre storna
      or (old.status = 'stornirana' and new.status in ('izdata', 'placena') and v_del <> ''
          and exists (select 1 from os.fakture s
                      where s.id::text = v_del and s.storno_za_fakturu_id = old.id))) then
      raise exception 'Nedozvoljena promena statusa.' using errcode = 'P0001';
    end if;
  elsif new.status not in ('nacrt', 'izdata') then
    raise exception 'Nacrt se prvo izdaje.' using errcode = 'P0001';
  end if;
  new.updated_at := now();
  return new;
end $$;

alter table os.predracuni enable row level security;
alter table os.stavke_predracuna enable row level security;
create policy pr_team_read on os.predracuni for select to authenticated
  using ((select os.is_member()));
create policy pr_team_read on os.stavke_predracuna for select to authenticated
  using ((select os.is_member()));
revoke all on os.predracuni, os.stavke_predracuna from public, anon, authenticated;
grant select on os.predracuni, os.stavke_predracuna to authenticated;

create or replace function os.pred_json(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  if not os.is_member() then raise exception 'not_granted' using errcode = '42501'; end if;
  select to_jsonb(p) || jsonb_build_object('stavke', coalesce((
           select jsonb_agg(to_jsonb(s) order by s.redni_broj)
           from os.stavke_predracuna s where s.predracun_id = p.id), '[]'::jsonb))
    into r from os.predracuni p where p.id = p_id;
  if r is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  return r;
end $$;

create or replace function os.pred_sacuvaj(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_dat date := nullif(p ->> 'datum_izdavanja', '')::date;
  v_st text;
  s jsonb;
  i int := 0;
begin
  if not os.is_member() then raise exception 'not_granted' using errcode = '42501'; end if;
  if v_dat is null then raise exception 'Upiši datum izdavanja.' using errcode = 'P0001'; end if;
  if v_id is not null then
    select status into v_st from os.predracuni where id = v_id for update;
    if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
    if v_st <> 'nacrt' then raise exception 'Izdat predračun je zaključan.' using errcode = 'P0001'; end if;
    update os.predracuni set
      redni_broj = (p ->> 'redni_broj')::int,
      godina = extract(year from v_dat)::int,
      klijent_id = (p ->> 'klijent_id')::uuid,
      datum_izdavanja = v_dat,
      mesto_izdavanja = coalesce(p ->> 'mesto_izdavanja', ''),
      vazi_do = nullif(p ->> 'vazi_do', '')::date,
      period_od = nullif(p ->> 'period_od', '')::date,
      period_do = nullif(p ->> 'period_do', '')::date,
      poziv_na_broj = coalesce(p ->> 'poziv_na_broj', ''),
      napomene = coalesce(p ->> 'napomene', '')
    where id = v_id;
  else
    insert into os.predracuni (redni_broj, godina, klijent_id, datum_izdavanja, mesto_izdavanja,
      vazi_do, period_od, period_do, poziv_na_broj, napomene)
    values ((p ->> 'redni_broj')::int, extract(year from v_dat)::int, (p ->> 'klijent_id')::uuid,
      v_dat, coalesce(p ->> 'mesto_izdavanja', ''),
      nullif(p ->> 'vazi_do', '')::date, nullif(p ->> 'period_od', '')::date,
      nullif(p ->> 'period_do', '')::date, coalesce(p ->> 'poziv_na_broj', ''),
      coalesce(p ->> 'napomene', ''))
    returning id into v_id;
  end if;
  delete from os.stavke_predracuna where predracun_id = v_id;
  for s in select value from jsonb_array_elements(coalesce(p -> 'stavke', '[]'::jsonb)) loop
    i := i + 1;
    insert into os.stavke_predracuna (predracun_id, redni_broj, opis, jedinica_mere, kolicina, cena, vrsta)
    values (v_id, i, coalesce(s ->> 'opis', ''), coalesce(s ->> 'jedinica_mere', ''),
      coalesce(nullif(s ->> 'kolicina', '')::numeric, 1), coalesce(nullif(s ->> 'cena', '')::numeric, 0),
      coalesce(nullif(s ->> 'vrsta', ''), 'usluga'));
  end loop;
  update os.predracuni set ukupno = coalesce(
    (select sum(iznos) from os.stavke_predracuna where predracun_id = v_id), 0)
  where id = v_id;
  return os.pred_json(v_id);
end $$;

create or replace function os.pred_izdaj(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r os.predracuni;
  iz os.izdavalac;
  k os.klijenti;
  n int;
  v_uk numeric;
begin
  if not os.is_member() then raise exception 'not_granted' using errcode = '42501'; end if;
  select * into r from os.predracuni where id = p_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if r.status <> 'nacrt' then raise exception 'Predračun je već izdat.' using errcode = 'P0001'; end if;
  select count(*), coalesce(sum(iznos), 0) into n, v_uk from os.stavke_predracuna where predracun_id = p_id;
  if n = 0 then raise exception 'Predračun nema nijednu stavku.' using errcode = 'P0001'; end if;
  if exists (select 1 from os.stavke_predracuna where predracun_id = p_id and btrim(opis) = '') then
    raise exception 'Svaka stavka mora da ima opis.' using errcode = 'P0001';
  end if;
  if v_uk <= 0 then raise exception 'Iznos za uplatu mora biti veći od nule.' using errcode = 'P0001'; end if;
  if r.vazi_do is not null and r.vazi_do < r.datum_izdavanja then
    raise exception 'Rok za uplatu je pre datuma izdavanja.' using errcode = 'P0001';
  end if;
  select * into iz from os.izdavalac where id = 1;
  if not found or btrim(iz.naziv) = '' then
    raise exception 'Prvo popuni podatke izdavaoca u podešavanjima.' using errcode = 'P0001';
  end if;
  select * into k from os.klijenti where id = r.klijent_id;
  update os.predracuni set
    status = 'izdat',
    izdat_at = now(),
    ukupno = v_uk,
    izdavalac_snapshot = jsonb_build_object('naziv', iz.naziv, 'adresa', iz.adresa, 'pib', iz.pib,
      'mb', iz.mb, 'tekuci_racun', iz.tekuci_racun, 'banka', iz.banka, 'email', iz.email,
      'telefon', iz.telefon, 'logo_path', iz.logo_path),
    kupac_snapshot = jsonb_build_object('naziv', k.naziv, 'adresa', k.adresa, 'mesto', k.mesto,
      'pib', k.pib, 'mb', k.mb, 'email', k.email)
  where id = p_id;
  return os.pred_json(p_id);
end $$;

/* p_datum null = vrati na neplaćen; p_iznos null = ceo iznos predračuna */
create or replace function os.pred_placen(p_id uuid, p_datum date, p_iznos numeric default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r os.predracuni;
  v_iz numeric;
begin
  if not os.is_member() then raise exception 'not_granted' using errcode = '42501'; end if;
  select * into r from os.predracuni where id = p_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if r.faktura_id is not null then
    raise exception 'Avans je uračunat u fakturu %. Prvo storniraj tu fakturu.',
      (select broj from os.fakture where id = r.faktura_id) using errcode = 'P0001';
  end if;
  if p_datum is null then
    if r.status <> 'placen' then raise exception 'Predračun nije označen kao plaćen.' using errcode = 'P0001'; end if;
    update os.predracuni set status = 'izdat', datum_uplate = null, iznos_uplate = null where id = p_id;
  else
    if r.status not in ('izdat', 'placen') then
      raise exception 'Samo izdat predračun može biti plaćen.' using errcode = 'P0001';
    end if;
    v_iz := round(coalesce(p_iznos, r.ukupno), 2);
    if v_iz <= 0 then raise exception 'Iznos uplate mora biti veći od nule.' using errcode = 'P0001'; end if;
    update os.predracuni set status = 'placen', datum_uplate = p_datum, iznos_uplate = v_iz where id = p_id;
  end if;
  return os.pred_json(p_id);
end $$;

create or replace function os.pred_ponisti(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r os.predracuni;
begin
  if not os.is_member() then raise exception 'not_granted' using errcode = '42501'; end if;
  select * into r from os.predracuni where id = p_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if r.status = 'placen' then
    raise exception 'Plaćen predračun se ne poništava. Prvo vrati uplatu.' using errcode = 'P0001';
  end if;
  if r.status <> 'izdat' then raise exception 'Poništava se samo izdat predračun.' using errcode = 'P0001'; end if;
  update os.predracuni set status = 'ponisten' where id = p_id;
  return os.pred_json(p_id);
end $$;

create or replace function os.pred_obrisi(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r os.predracuni;
begin
  if not os.is_member() then raise exception 'not_granted' using errcode = '42501'; end if;
  select * into r from os.predracuni where id = p_id for update;
  if not found then raise exception 'Predračun ne postoji.' using errcode = 'P0001'; end if;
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
end $$;

create or replace function os.pred_pdf(p_id uuid, p_path text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not os.is_member() then raise exception 'not_granted' using errcode = '42501'; end if;
  update os.predracuni set pdf_url = p_path where id = p_id and status <> 'nacrt';
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
end $$;

/* Proveri izabrane predračune i vrati snimak [{id, broj, datum_uplate, iznos}].
   Avans mora biti plaćen predračun istog klijenta koji nije uračunat u drugu fakturu. */
create or replace function os.fak_avansi(p_klijent uuid, p_ids jsonb, p_faktura uuid, p_lock boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_out jsonb := '[]'::jsonb;
  v_id uuid;
  r os.predracuni;
begin
  if p_ids is null or jsonb_typeof(p_ids) <> 'array' then return '[]'::jsonb; end if;
  for v_id in
    select distinct (case when jsonb_typeof(x) = 'object' then x ->> 'id' else x #>> '{}' end)::uuid
    from jsonb_array_elements(p_ids) x
  loop
    if p_lock then
      select * into r from os.predracuni where id = v_id for update;
    else
      select * into r from os.predracuni where id = v_id;
    end if;
    if not found then raise exception 'Predračun za avans ne postoji.' using errcode = 'P0001'; end if;
    if r.klijent_id is distinct from p_klijent then
      raise exception 'Avans % je od drugog klijenta.', r.broj using errcode = 'P0001';
    end if;
    if r.status <> 'placen' then
      raise exception 'Predračun % nije plaćen, pa nema avansa.', r.broj using errcode = 'P0001';
    end if;
    if r.faktura_id is not null and r.faktura_id is distinct from p_faktura then
      raise exception 'Avans % je već uračunat u fakturu %.', r.broj,
        (select broj from os.fakture where id = r.faktura_id) using errcode = 'P0001';
    end if;
    v_out := v_out || jsonb_build_array(jsonb_build_object('id', r.id, 'broj', r.broj,
      'datum_uplate', r.datum_uplate, 'iznos', r.iznos_uplate));
  end loop;
  select coalesce(jsonb_agg(x order by x ->> 'datum_uplate', x ->> 'broj'), '[]'::jsonb)
    into v_out from jsonb_array_elements(v_out) x;
  return v_out;
end $$;

create or replace function os.fak_sacuvaj(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_dat date := nullif(p ->> 'datum_izdavanja', '')::date;
  v_st text;
  s jsonb;
  i int := 0;
  v_av jsonb;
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
  -- avansi: ključ šalje samo novi klijent; stari nacrti ostaju bez avansa
  if p ? 'avansi' then
    v_av := os.fak_avansi((p ->> 'klijent_id')::uuid, p -> 'avansi', v_id, false);
    update os.fakture set
      avansi = v_av,
      avans = coalesce((select sum((x ->> 'iznos')::numeric) from jsonb_array_elements(v_av) x), 0)
    where id = v_id;
  end if;
  return os.fak_json(v_id);
end $$;

create or replace function os.fak_izdaj(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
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
  v_av := os.fak_avansi(f.klijent_id, f.avansi, p_id, true);
  select coalesce(sum((x ->> 'iznos')::numeric), 0), max((x ->> 'datum_uplate')::date)
    into v_avs, v_avd from jsonb_array_elements(v_av) x;
  if v_avs > v_uk then
    raise exception 'Avans je veći od iznosa fakture.' using errcode = 'P0001';
  end if;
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
    update os.predracuni set faktura_id = p_id
     where id in (select (x ->> 'id')::uuid from jsonb_array_elements(v_av) x);
    -- ceo iznos pokriven avansom: faktura je plaćena danom (poslednje) avansne uplate
    if v_avs = v_uk then
      update os.fakture set status = 'placena', datum_placanja = v_avd where id = p_id;
    end if;
  end if;
  return os.fak_json(p_id);
end $$;

create or replace function os.fak_placena(p_id uuid, p_datum date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare f os.fakture;
begin
  if not os.is_member() then raise exception 'not_granted' using errcode = '42501'; end if;
  select * into f from os.fakture where id = p_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if f.storno_za_fakturu_id is not null then
    raise exception 'Storno dokument se ne označava kao plaćen.' using errcode = 'P0001';
  end if;
  if p_datum is null then
    if f.status <> 'placena' then raise exception 'Faktura nije označena kao plaćena.' using errcode = 'P0001'; end if;
    if f.avans > 0 and f.avans >= f.ukupno then
      raise exception 'Faktura je plaćena avansom.' using errcode = 'P0001';
    end if;
    update os.fakture set status = 'izdata', datum_placanja = null where id = p_id;
  else
    if f.status not in ('izdata', 'placena') then
      raise exception 'Samo izdata faktura može biti plaćena.' using errcode = 'P0001';
    end if;
    update os.fakture set status = 'placena', datum_placanja = p_datum where id = p_id;
  end if;
  return os.fak_json(p_id);
end $$;

create or replace function os.fak_storniraj(p_id uuid, p_datum date default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  f os.fakture;
  iz os.izdavalac;
  v_dat date := coalesce(p_datum, current_date);
  v_god int := extract(year from coalesce(p_datum, current_date))::int;
  v_rb int;
  v_new uuid;
  v_broj text;
begin
  if not os.is_member() then raise exception 'not_granted' using errcode = '42501'; end if;
  select * into f from os.fakture where id = p_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if f.storno_za_fakturu_id is not null then
    raise exception 'Storno dokument se ne stornira.' using errcode = 'P0001';
  end if;
  if f.status not in ('izdata', 'placena') then
    raise exception 'Stornira se samo izdata faktura.' using errcode = 'P0001';
  end if;
  if v_dat < f.datum_izdavanja then
    raise exception 'Storno ne može biti pre datuma fakture.' using errcode = 'P0001';
  end if;
  perform pg_advisory_xact_lock(hashtext('os.fakture.broj'), v_god);
  select coalesce(max(redni_broj), 0) + 1 into v_rb from os.fakture where godina = v_god;
  select * into iz from os.izdavalac where id = 1;
  insert into os.fakture (redni_broj, godina, klijent_id, datum_izdavanja, mesto_izdavanja,
    datum_prometa_od, datum_prometa_do, napomene, storno_za_fakturu_id)
  values (v_rb, v_god, f.klijent_id, v_dat, coalesce(nullif(iz.mesto_izdavanja, ''), f.mesto_izdavanja),
    f.datum_prometa_od, f.datum_prometa_do,
    'Storno fakture br. ' || f.broj || ' od ' || to_char(f.datum_izdavanja, 'DD.MM.YYYY') || '.', p_id)
  returning id, broj into v_new, v_broj;
  insert into os.stavke_fakture (faktura_id, redni_broj, opis, jedinica_mere, kolicina, cena, vrsta)
  select v_new, redni_broj, opis, jedinica_mere, -kolicina, cena, vrsta
  from os.stavke_fakture where faktura_id = p_id;
  update os.fakture set
    status = 'izdata',
    izdata_at = now(),
    poziv_na_broj = v_broj,
    ukupno = coalesce((select sum(iznos) from os.stavke_fakture where faktura_id = v_new), 0),
    izdavalac_snapshot = jsonb_build_object('naziv', iz.naziv, 'adresa', iz.adresa, 'pib', iz.pib,
      'mb', iz.mb, 'tekuci_racun', iz.tekuci_racun, 'banka', iz.banka, 'email', iz.email,
      'telefon', iz.telefon, 'logo_path', iz.logo_path),
    kupac_snapshot = f.kupac_snapshot
  where id = v_new;
  update os.fakture set status = 'stornirana' where id = p_id;
  -- avansi stornirane fakture ponovo su slobodni za ispravljenu fakturu
  update os.predracuni set faktura_id = null where faktura_id = p_id;
  return os.fak_json(v_new);
end $$;

create or replace function os.fak_obrisi(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  f os.fakture;
  o os.fakture;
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
    if found and jsonb_array_length(o.avansi) > 0 then
      if exists (select 1 from os.predracuni pr
                 where pr.id in (select (x ->> 'id')::uuid from jsonb_array_elements(o.avansi) x)
                   and (pr.status <> 'placen' or (pr.faktura_id is not null and pr.faktura_id <> o.id))) then
        raise exception 'Avans iz fakture % je u međuvremenu iskorišćen ili vraćen. Prvo to poništi.', o.broj
          using errcode = 'P0001';
      end if;
      update os.predracuni set faktura_id = o.id
       where id in (select (x ->> 'id')::uuid from jsonb_array_elements(o.avansi) x);
    end if;
    update os.fakture
       set status = case when datum_placanja is null then 'izdata' else 'placena' end
     where id = f.storno_za_fakturu_id and status = 'stornirana';
  end if;
  -- brisanje izdate fakture oslobađa njene avanse (faktura_id on delete set null)
  delete from os.fakture where id = p_id;
  perform set_config('os.fak_brisanje', '', true);
end $$;

revoke all on function os.pred_json(uuid), os.pred_sacuvaj(jsonb), os.pred_izdaj(uuid),
  os.pred_placen(uuid, date, numeric), os.pred_ponisti(uuid), os.pred_obrisi(uuid),
  os.pred_pdf(uuid, text), os.fak_avansi(uuid, jsonb, uuid, boolean),
  os.predracuni_guard(), os.stavke_predracuna_guard() from public, anon, authenticated;
grant execute on function os.pred_json(uuid), os.pred_sacuvaj(jsonb), os.pred_izdaj(uuid),
  os.pred_placen(uuid, date, numeric), os.pred_ponisti(uuid), os.pred_obrisi(uuid),
  os.pred_pdf(uuid, text) to authenticated;

notify pgrst, 'reload schema';
