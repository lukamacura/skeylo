-- Lokalni Postgres (PGlite) za testove kalendara: najmanji deo produkcione šeme koji migracija
-- docs/kalendar/kalendar.sql dodiruje. Ništa od ovoga ne ide u bazu.
create role authenticated nologin;
create role anon nologin;
create schema auth;
create schema os;
create schema tg;
create schema cron;
create table cron.job (jobid serial primary key, jobname text unique, schedule text, command text);
create table cron.job_run_details (jobid int, end_time timestamptz);
create function cron.schedule(n text, s text, c text) returns int language sql as $$
  insert into cron.job (jobname, schedule, command) values (n, s, c)
  on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid $$;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
create table os.people (id uuid default gen_random_uuid(), user_id uuid, slug text, name text, role text, tg_user_id bigint);
create table os.client_users (user_id uuid, client_id text);
create sequence os.docs_v;
create table os.docs (
  col text not null, id text not null, data jsonb not null default '{}'::jsonb,
  v bigint default nextval('os.docs_v'), updated_at timestamptz default now(), updated_by uuid,
  client_id text generated always as (data ->> 'clientId') stored,
  primary key (col, id));
alter table os.docs enable row level security;
grant usage on schema os to authenticated;
grant select on os.docs to authenticated;
create function os.is_member() returns boolean language sql stable security definer as $$
  select exists (select 1 from os.people where user_id = auth.uid()) $$;
create function os.my_slug() returns text language sql stable security definer as $$
  select slug from os.people where user_id = auth.uid() $$;
create function os.my_client() returns text language sql stable security definer as $$
  select client_id from os.client_users where user_id = auth.uid() $$;
create function os.schema_version() returns int language sql immutable as $$ select 1 $$;
create function os.priv_writable(p_col text, p_id text, p_to text) returns boolean language sql stable security definer as $$
  select (p_to is null or p_to = os.my_slug()) and not exists (
    select 1 from os.docs where col = p_col and id = p_id and data->>'privateTo' is not null and data->>'privateTo' is distinct from os.my_slug()) $$;
create table os.mcp_log (user_id uuid, slug text, oauth_client text, tool text, op text, col text, doc_id text, undo_token text,
  ms int, chars int, entity text, is_error boolean);
create table os.mcp_undo (token text primary key, user_id uuid, slug text, tool text, expires_at timestamptz, ops jsonb, used_at timestamptz);
-- produkciona politika pre migracije
create policy docs_read on os.docs for select using (
  ((select os.is_member()) and ((col <> all (array['notes', 'noteFolders', 'files'])) or ((data ->> 'privateTo') is null)
    or ((data ->> 'privateTo') = (select os.my_slug()))))
  or ((col = any (array['items', 'reports', 'reportChunks', 'scripts', 'comments', 'creatives', 'creativeComments', 'schedules', 'vault']))
    and (client_id = (select os.my_client()))));
-- doc_set / doc_update / doc_delete kao u produkciji (bez CRM grane)
create function os.doc_set(p_col text, p_id text, p_data jsonb) returns bigint language plpgsql security definer as $$
declare nv bigint;
begin
  if not os.is_member() then raise exception 'not_granted' using errcode = '42501'; end if;
  nv := nextval('os.docs_v');
  insert into os.docs (col, id, data, v, updated_at, updated_by) values (p_col, p_id, coalesce(p_data, '{}'), nv, now(), auth.uid())
  on conflict (col, id) do update set data = excluded.data, v = nv, updated_at = now(), updated_by = auth.uid();
  return nv;
end $$;
create function os.doc_update(p_col text, p_id text, p_patch jsonb) returns bigint language plpgsql security definer as $$
declare nv bigint;
begin
  if not os.is_member() then raise exception 'not_granted' using errcode = '42501'; end if;
  nv := nextval('os.docs_v');
  update os.docs set data = data || coalesce(p_patch, '{}'), v = nv, updated_at = now(), updated_by = auth.uid() where col = p_col and id = p_id;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  return nv;
end $$;
create function os.doc_delete(p_col text, p_id text) returns bigint language plpgsql security definer as $$
begin
  if not os.is_member() then raise exception 'not_granted' using errcode = '42501'; end if;
  delete from os.docs where col = p_col and id = p_id;
  return nextval('os.docs_v');
end $$;
grant execute on all functions in schema os to authenticated;
-- tg
create table tg.cfg (k text primary key, v text);
create table tg.seen (key text primary key, at timestamptz not null default now());
create table tg.out (id bigserial primary key, key text unique, kind text, chat_id bigint, text text, task_id text, silent boolean, segment text);
create function tg.c(p_k text) returns text language sql stable as $$ select v from tg.cfg where k = p_k $$;
create function tg.h(t text) returns text language sql immutable as $$
  select replace(replace(replace(coalesce(t, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;') $$;
create function tg.name(p_slug text) returns text language sql stable as $$
  select coalesce((select p.name from os.people p where p.slug = p_slug), p_slug) $$;
create function tg.d(p date) returns text language sql immutable as $$
  select (array['ned','pon','uto','sre','čet','pet','sub'])[extract(dow from p)::int + 1] || ' ' || extract(day from p)::int || '.' || extract(month from p)::int || '.' $$;
create function tg.push(p_key text, p_kind text, p_text text, p_task text, p_chat bigint, p_silent boolean, p_seg text) returns bigint
language plpgsql as $$ declare nid bigint; begin
  insert into tg.out (key, kind, chat_id, text, task_id, silent, segment) values (p_key, p_kind, p_chat, p_text, p_task, p_silent, p_seg)
  on conflict (key) do nothing returning id into nid; return nid; end $$;
insert into tg.cfg values ('os_url', 'https://www.skeylo.com/os');
insert into os.people (user_id, slug, name, role) values
  ('00000000-0000-0000-0000-00000000000f', 'filip', 'Filip', 'Skripte i Meta'),
  ('00000000-0000-0000-0000-00000000000a', 'mihajlo', 'Mihajlo', 'Snimanje i montaža'),
  ('00000000-0000-0000-0000-00000000000b', 'luka', 'Luka', 'Sajtovi i Google Ads'),
  ('00000000-0000-0000-0000-00000000000c', 'nina', 'Nina', 'Organizacija');
