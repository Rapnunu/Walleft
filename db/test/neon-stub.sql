-- Local stand-in for what Neon's Data API provides, used only by the security tests.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'anonymous') then create role anonymous nologin; end if;
end $$;
create schema if not exists auth;
create or replace function auth.user_id() returns text language sql stable as
$$ select nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub' $$;
grant usage on schema auth to authenticated, anonymous;
grant execute on function auth.user_id() to authenticated, anonymous;
