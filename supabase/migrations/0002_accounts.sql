-- PieBook M2: accounts, reporter verification, admin review.

-- Create a profile automatically for every new auth user.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
             split_part(new.email, '@', 1))
  );
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Role check usable inside RLS policies without recursion.
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin');
$$;

-- Users may only change their own display name. Role and verification
-- change only through the admin functions below.
drop policy if exists "own profile update" on profiles;
revoke update on profiles from authenticated, anon;
grant update (display_name) on profiles to authenticated;
create policy "own profile update" on profiles for update
  using (auth.uid() = id) with check (auth.uid() = id);

-- Reporter applications
create type application_status as enum ('pending', 'approved', 'rejected');

create table reporter_applications (
  id bigint generated always as identity primary key,
  user_id uuid not null references profiles(id) on delete cascade,
  full_name text not null check (length(full_name) between 2 and 120),
  organization text,
  portfolio_url text,
  statement text not null check (length(statement) between 20 and 2000),
  status application_status not null default 'pending',
  review_note text,
  reviewed_by uuid references profiles(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
-- At most one open application per user
create unique index one_pending_application
  on reporter_applications (user_id) where status = 'pending';

alter table reporter_applications enable row level security;

create policy "see own or admin" on reporter_applications for select
  using (user_id = auth.uid() or public.is_admin());
create policy "apply for self" on reporter_applications for insert
  with check (user_id = auth.uid() and status = 'pending' and reviewed_by is null);

-- Admin: approve or reject an application.
create or replace function public.review_reporter_application(
  application_id bigint, approve boolean, note text default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  applicant uuid;
begin
  if not public.is_admin() then
    raise exception 'Only admins can review applications';
  end if;

  update reporter_applications
     set status = case when approve then 'approved'::application_status
                       else 'rejected'::application_status end,
         review_note = note, reviewed_by = auth.uid(), reviewed_at = now()
   where id = application_id and status = 'pending'
  returning user_id into applicant;

  if applicant is null then
    raise exception 'Application not found or already reviewed';
  end if;

  if approve then
    update profiles
       set role = case when role = 'reader' then 'reporter'::user_role else role end,
           reporter_verified = true
     where id = applicant;
  end if;
end $$;

-- Admin: change any user's role (e.g. revoke a reporter).
create or replace function public.set_user_role(target uuid, new_role user_role)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'Only admins can change roles';
  end if;
  if target = auth.uid() and new_role <> 'admin' then
    raise exception 'Admins cannot demote themselves';
  end if;
  update profiles
     set role = new_role,
         reporter_verified = new_role in ('reporter', 'ai_reporter', 'admin')
   where id = target;
end $$;

revoke execute on function public.review_reporter_application(bigint, boolean, text) from anon;
revoke execute on function public.set_user_role(uuid, user_role) from anon;

-- Admins can see and moderate every story.
create policy "admins read all stories" on stories for select using (public.is_admin());
create policy "admins moderate stories" on stories for update
  using (public.is_admin()) with check (public.is_admin());
