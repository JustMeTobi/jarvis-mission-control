-- JARVIS tables. Lives in the same Supabase project as QuestFit and does not touch public.saves.
-- Every row belongs to one user; row-level security means each account sees only its own rows.
-- Rows are soft-deleted (deleted_at) so deletions sync to other devices.

create or replace function public.jarvis_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  why text not null default '',
  done_when text not null default '',
  deadline date,
  status text not null default 'active' check (status in ('active', 'paused', 'done', 'dropped')),
  template text,
  focus boolean not null default false,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.milestones (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  project_id uuid not null references public.projects on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  position integer not null default 0,
  done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  project_id uuid references public.projects on delete set null,
  milestone_id uuid references public.milestones on delete set null,
  title text not null check (char_length(title) between 1 and 200),
  size text not null default 'medium' check (size in ('quick', 'medium', 'deep')),
  due date,
  today date,
  done_at timestamptz,
  quest_state text check (quest_state in ('sent', 'done')),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.ideas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  text text not null check (char_length(text) between 1 and 1000),
  tag text not null default 'other' check (tag in ('business', 'content', 'app', 'fitness', 'personal', 'other')),
  status text not null default 'inbox' check (status in ('inbox', 'parked', 'started', 'dropped')),
  park_until date,
  project_id uuid references public.projects on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

-- indexes for sync (user + updated_at) and for the foreign keys
create index projects_user_updated on public.projects (user_id, updated_at);
create index milestones_user_updated on public.milestones (user_id, updated_at);
create index milestones_project on public.milestones (project_id);
create index tasks_user_updated on public.tasks (user_id, updated_at);
create index tasks_project on public.tasks (project_id);
create index tasks_milestone on public.tasks (milestone_id);
create index ideas_user_updated on public.ideas (user_id, updated_at);
create index ideas_project on public.ideas (project_id);

do $$
declare t text;
begin
  foreach t in array array['projects', 'milestones', 'tasks', 'ideas'] loop
    execute format('create trigger %1$s_touch before insert or update on public.%1$s for each row execute function public.jarvis_touch()', t);
    execute format('alter table public.%s enable row level security', t);
    execute format('create policy "own rows" on public.%1$s for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
    execute format('revoke all on public.%s from anon', t);
    execute format('grant select, insert, update, delete on public.%s to authenticated', t);
  end loop;
end $$;
