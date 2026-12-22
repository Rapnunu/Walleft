-- Walleft sync storage.
-- Every row belongs to one signed-in user. Row-level security makes the database
-- itself refuse to show or change anyone else's rows, whatever the app asks for.

-- auth.user_id() reads the signed-in user's id from their sign-in token (Neon Data API).
do $$
begin
  if not exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'auth' and p.proname = 'user_id'
  ) then
    create extension if not exists pg_session_jwt;
  end if;
end $$;

create table if not exists public.records (
  user_id text not null default (auth.user_id()),
  kind text not null check (kind in ('accounts', 'categories', 'txns', 'planned', 'settings')),
  id text not null check (char_length(id) between 1 and 64),
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 16384),
  updated_at bigint not null check (updated_at > 0),
  deleted boolean not null default false,
  server_updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, kind, id)
);

create index if not exists records_pull_idx on public.records (user_id, server_updated_at);

alter table public.records enable row level security;
alter table public.records force row level security;

drop policy if exists records_owner on public.records;
create policy records_owner on public.records
  for all
  to authenticated
  using (user_id = (select auth.user_id()))
  with check (user_id = (select auth.user_id()));

-- Newest edit wins, and the server stamps when it last changed so devices can pull changes.
create or replace function public.records_newest_wins() returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'UPDATE' then
    if new.user_id <> old.user_id or new.kind <> old.kind or new.id <> old.id then
      raise exception 'records keys cannot change';
    end if;
    if new.updated_at < old.updated_at then
      return old;
    end if;
  end if;
  new.server_updated_at := clock_timestamp();
  return new;
end $$;

drop trigger if exists records_newest_wins on public.records;
create trigger records_newest_wins
  before insert or update on public.records
  for each row execute function public.records_newest_wins();

-- Only signed-in users can touch the table, and only through the policy above.
revoke all on public.records from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anonymous') then
    execute 'revoke all on public.records from anonymous';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'grant select, insert, update, delete on public.records to authenticated';
    execute 'grant usage on schema public to authenticated';
  end if;
end $$;
