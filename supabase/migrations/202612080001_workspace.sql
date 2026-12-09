begin;

create table public.workbench_workspaces (
  user_id uuid primary key references auth.users(id) on delete cascade,
  version bigint not null default 0 check (version >= 0),
  state jsonb not null default '{"revision":0,"generation":1,"projects":[],"tasks":[],"timeline":[],"events":[],"creates":{}}'::jsonb,
  constraint workspace_shape check (
    (jsonb_typeof(state) = 'object'
    and jsonb_typeof(state->'revision') = 'number'
    and (state->>'revision') ~ '^(0|[1-9][0-9]*)$'
    and jsonb_typeof(state->'generation') = 'number'
    and (state->>'generation') ~ '^[1-9][0-9]*$'
    and jsonb_typeof(state->'projects') = 'array'
    and jsonb_typeof(state->'tasks') = 'array'
    and jsonb_typeof(state->'timeline') = 'array'
    and jsonb_typeof(state->'events') = 'array'
    and jsonb_typeof(state->'creates') = 'object') is true
  )
);

alter table public.workbench_workspaces enable row level security;
create policy workbench_owner_read on public.workbench_workspaces
  for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.workbench_workspaces from public, anon, authenticated;
grant select on public.workbench_workspaces to authenticated;

-- Only these fixed-owner entry points can write. Empty search_path and fully
-- qualified relations prevent caller-controlled objects from shadowing names.
create function public.workbench_read_workspace()
returns table(version bigint, state jsonb)
language plpgsql security definer set search_path = ''
as $$
declare owner_id uuid := auth.uid();
begin
  if owner_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  insert into public.workbench_workspaces(user_id) values (owner_id)
    on conflict (user_id) do nothing;
  return query select w.version, w.state
    from public.workbench_workspaces w where w.user_id = owner_id;
end;
$$;

create function public.workbench_save_workspace(expected_version bigint, payload jsonb)
returns table(version bigint, state jsonb)
language plpgsql security definer set search_path = ''
as $$
declare owner_id uuid := auth.uid();
begin
  if owner_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  -- Callers read first; a missing row or an out-of-date version is a conflict.
  -- UPDATE locks and rechecks its predicate, so concurrent saves cannot both win.
  return query update public.workbench_workspaces w
    set state = payload, version = w.version + 1
    where w.user_id = owner_id and w.version = expected_version
    returning w.version, w.state;
  if not found then
    raise exception 'Workspace changed; read again before saving'
      using errcode = '40001';
  end if;
end;
$$;

revoke all on function public.workbench_read_workspace() from public, anon, authenticated;
revoke all on function public.workbench_save_workspace(bigint, jsonb) from public, anon, authenticated;
grant execute on function public.workbench_read_workspace() to authenticated;
grant execute on function public.workbench_save_workspace(bigint, jsonb) to authenticated;

commit;
