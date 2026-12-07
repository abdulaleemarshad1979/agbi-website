-- AGBI database. Run once in Supabase → SQL Editor.

-- Only users listed here are admins. Signing in is not enough on its own.
create table public.admins (
  user_id uuid primary key references auth.users on delete cascade
);

create table public.programs (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (length(trim(title)) between 1 and 200),
  description text not null default '' check (length(description) <= 5000),
  starts_on   date,
  closes_on   date,
  venue       text not null default '' check (length(venue) <= 200),
  cover_url   text,
  fields      jsonb not null default '[]' check (jsonb_typeof(fields) = 'array'),
  published   boolean not null default false,
  created_at  timestamptz not null default now()
);

create table public.registrations (
  id         uuid primary key default gen_random_uuid(),
  -- restrict: deleting a program must never silently wipe student registrations
  program_id uuid not null references public.programs on delete restrict,
  name       text not null check (length(trim(name)) between 1 and 120),
  email      text not null check (email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' and length(email) <= 200),
  phone      text not null check (phone ~ '^[0-9+() -]{7,20}$'),
  answers    jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create unique index registrations_once on public.registrations (program_id, lower(email));

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()))
$$;

-- The browser sends answers as {questionId: value}. Check them against the program's
-- questions, then store [{label, value}] so later edits to the form keep old answers readable.
create function public.check_registration() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  p public.programs;
  f jsonb;
  v jsonb;
  kept jsonb := '[]';
begin
  select * into p from public.programs where id = new.program_id;
  if not found or not p.published
     or coalesce(p.closes_on, p.starts_on) < (now() at time zone 'Asia/Kolkata')::date then
    raise exception 'Registration is closed for this program';
  end if;

  for f in select * from jsonb_array_elements(p.fields) loop
    continue when f->>'type' in ('text', 'image');
    v := new.answers -> (f->>'id');
    if v is null or v in ('null', '""', '[]') then
      if (f->>'required')::boolean then
        raise exception 'Please answer: %', f->>'label';
      end if;
      continue;
    end if;
    if f->>'type' = 'checkboxes' then
      if jsonb_typeof(v) <> 'array' or not (f->'options') @> v or pg_column_size(v) > 4000 then
        raise exception 'Invalid answer: %', f->>'label';
      end if;
    elsif jsonb_typeof(v) <> 'string' or length(v #>> '{}') > 2000
       or (f->>'type' in ('choice', 'dropdown') and not (f->'options') ? (v #>> '{}')) then
      raise exception 'Invalid answer: %', f->>'label';
    end if;
    kept := kept || jsonb_build_object('label', f->>'label', 'value', v);
  end loop;

  new.answers := kept;
  new.name := trim(new.name);
  new.email := lower(trim(new.email));
  return new;
end $$;

create trigger check_registration before insert on public.registrations
  for each row execute function public.check_registration();

alter table public.admins        enable row level security; -- no policies: unreachable from the browser
alter table public.programs      enable row level security;
alter table public.registrations enable row level security;

create policy "read published programs" on public.programs for select using (published or public.is_admin());
create policy "admin adds programs"     on public.programs for insert to authenticated with check (public.is_admin());
create policy "admin edits programs"    on public.programs for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "admin deletes programs"  on public.programs for delete to authenticated using (public.is_admin());

create policy "anyone registers"        on public.registrations for insert with check (true); -- trigger validates
create policy "admin reads registrations" on public.registrations for select to authenticated using (public.is_admin());

revoke all on public.admins, public.programs, public.registrations from anon, authenticated;
grant select on public.programs to anon, authenticated;
grant insert, update, delete on public.programs to authenticated;
grant insert (program_id, name, email, phone, answers) on public.registrations to anon, authenticated;
grant select on public.registrations to authenticated;
grant execute on function public.is_admin() to anon, authenticated;

-- Poster images: anyone can view by link, only admins can upload.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('posters', 'posters', true, 3145728, array['image/jpeg', 'image/png', 'image/webp']);

create policy "admin uploads posters" on storage.objects for insert to authenticated
  with check (bucket_id = 'posters' and public.is_admin());
