-- Skeylo OS · Fakture: vraćanje migracije avans-iznos.sql na staro (ceo avans na jednu fakturu).
-- Prvo vrati stari kod u public/os-app, pa pusti ovo. Uputstvo: README.md.
-- Ako je neki avans već podeljen, staro stanje ne može da ga prikaže: skripta staje, ispiše ga i ništa ne menja.
-- tg.week i tg.brief ostaju nove (rade i sa starom šemom), a rezervna kopija u šemi backup se ne briše.
begin;
lock table os.fakture, os.predracuni, os.faktura_avansi in share row exclusive mode;
do $$
declare v text;
begin
  select string_agg(p.broj || ': ' || q.fakture, E'\n') into v
  from os.predracuni p join lateral (
    select count(*) n, min(a.iznos) iznos, string_agg(f.broj || ' (' || a.iznos || ')', ', ' order by f.broj) fakture
    from os.faktura_avansi a join os.fakture f on f.id = a.faktura_id
    where a.predracun_id = p.id and f.status <> 'stornirana') q on q.n > 0
  where q.n > 1 or q.iznos <> p.iznos_uplate;
  if v is not null then
    raise exception E'Avans je podeljen, vraćanje nije moguće (ništa nije promenjeno):\n%', v;
  end if;
end $$;
update os.predracuni p set faktura_id = a.faktura_id
from os.faktura_avansi a join os.fakture f on f.id = a.faktura_id
where a.predracun_id = p.id and f.status in ('izdata', 'placena');

drop function os.fak_avansi(uuid, jsonb, uuid, numeric);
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

revoke all on function os.fak_avansi(uuid, jsonb, uuid, boolean) from public, anon, authenticated;
drop function os.pred_fakture(uuid, boolean);
drop function os.pred_iskorisceno(uuid, uuid);
drop function os.rsd(numeric);
drop table os.faktura_avansi;
commit;
