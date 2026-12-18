-- MCP v2.1 (os_get u delovima): os.mcp_log beleži i kako se čita dug tekst
-- (part / outline / section / max_chars) u novoj koloni args.
--
-- Kompatibilno sa starijim kodom: stari server zove mcp_log_call sa 5 imenovanih argumenata,
-- a novi p_args ima podrazumevanu vrednost null. Stara funkcija sa 5 argumenata se briše u
-- istoj transakciji, da PostgREST ne bi imao dve funkcije istog imena za isti poziv.
-- Server radi i pre ove migracije (loguje bez args). NIJE još primenjeno (2026-12-18).

begin;

alter table os.mcp_log add column if not exists args jsonb;

drop function if exists os.mcp_log_call(text, text, integer, integer, boolean);

create function os.mcp_log_call(
  p_tool text,
  p_entity text,
  p_ms integer,
  p_chars integer,
  p_error boolean,
  p_args jsonb default null)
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
  insert into os.mcp_log (user_id, slug, oauth_client, tool, op, entity, ms, chars, is_error, args)
  values (uid, me, nullif(auth.jwt() ->> 'client_id', ''), left(coalesce(p_tool, '?'), 40), 'call',
          left(p_entity, 40), greatest(coalesce(p_ms, 0), 0), greatest(coalesce(p_chars, 0), 0), coalesce(p_error, false),
          case when jsonb_typeof(p_args) = 'object' and length(p_args::text) <= 500 then p_args end);
end $function$;

revoke all on function os.mcp_log_call(text, text, integer, integer, boolean, jsonb) from public;
revoke all on function os.mcp_log_call(text, text, integer, integer, boolean, jsonb) from anon;
grant execute on function os.mcp_log_call(text, text, integer, integer, boolean, jsonb) to authenticated;

notify pgrst, 'reload schema';

commit;
