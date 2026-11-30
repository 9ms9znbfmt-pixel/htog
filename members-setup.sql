-- 기존 comments-setup.sql 실행 후 Supabase SQL Editor에서 실행하세요.
begin;

create table if not exists public.htog_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 30)
);
create table if not exists public.htog_questions (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 30),
  title text not null check (char_length(btrim(title)) between 1 and 100),
  body text not null check (char_length(btrim(body)) between 5 and 3000),
  is_private boolean not null default true,
  approved boolean not null default false,
  answer text check (answer is null or char_length(answer) <= 5000),
  created_at timestamptz not null default now(),
  answered_at timestamptz
);
create index if not exists htog_questions_public_date on public.htog_questions (is_private, approved, created_at desc, id desc);
create index if not exists htog_questions_author_date on public.htog_questions (author_id, created_at desc, id desc);
alter table public.htog_profiles enable row level security;
alter table public.htog_questions enable row level security;
revoke all on public.htog_profiles from public, anon, authenticated;
revoke all on public.htog_questions from public, anon, authenticated;
grant select, insert on public.htog_profiles to authenticated;
grant update (display_name) on public.htog_profiles to authenticated;
grant select (id, display_name, title, body, is_private, approved, answer, created_at, answered_at) on public.htog_questions to anon;
grant select on public.htog_questions to authenticated;

drop policy if exists htog_profile_self_read on public.htog_profiles;
create policy htog_profile_self_read on public.htog_profiles for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists htog_profile_self_insert on public.htog_profiles;
create policy htog_profile_self_insert on public.htog_profiles for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists htog_profile_self_update on public.htog_profiles;
create policy htog_profile_self_update on public.htog_profiles for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
drop policy if exists htog_question_public on public.htog_questions;
create policy htog_question_public on public.htog_questions for select to anon, authenticated using (not is_private and approved);
drop policy if exists htog_question_owner on public.htog_questions;
create policy htog_question_owner on public.htog_questions for select to authenticated using (author_id = (select auth.uid()));
drop policy if exists htog_question_admin on public.htog_questions;
create policy htog_question_admin on public.htog_questions for select to authenticated using (
  exists (select 1 from public.htog_comment_admins where user_id = (select auth.uid()))
);

create or replace function public.htog_ask_question(p_title text, p_body text, p_private boolean default true)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  viewer uuid := auth.uid();
  nickname text;
  question_id uuid;
begin
  if viewer is null or not exists (select 1 from auth.users where id = viewer) then raise exception 'HTOG_LOGIN'; end if;
  select display_name into nickname from public.htog_profiles where user_id = viewer;
  if nickname is null then raise exception 'HTOG_PROFILE'; end if;
  if p_title is null or char_length(btrim(p_title)) not between 1 and 100
     or p_body is null or char_length(btrim(p_body)) not between 5 and 3000
     or p_private is null then raise exception 'HTOG_INVALID'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(viewer::text, 0));
  if exists (select 1 from public.htog_questions where author_id = viewer and created_at > now() - interval '1 minute') then raise exception 'HTOG_WAIT'; end if;
  insert into public.htog_questions (author_id, display_name, title, body, is_private, approved)
    values (viewer, nickname, btrim(p_title), btrim(p_body), p_private, false)
    returning id into question_id;
  return question_id;
end;
$$;
create or replace function public.htog_set_question_private(p_id uuid, p_private boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'HTOG_LOGIN'; end if;
  if p_private is null then raise exception 'HTOG_INVALID'; end if;
  update public.htog_questions set is_private = p_private, approved = false
    where id = p_id and author_id = auth.uid();
  if not found then raise exception 'HTOG_NOT_FOUND'; end if;
end;
$$;
create or replace function public.htog_answer_question(p_id uuid, p_answer text, p_approved boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.htog_comment_admins where user_id = auth.uid()) then raise exception 'HTOG_FORBIDDEN'; end if;
  if p_approved is null or char_length(coalesce(p_answer, '')) > 5000 then raise exception 'HTOG_INVALID'; end if;
  update public.htog_questions
    set answer = nullif(btrim(p_answer), ''), approved = p_approved,
        answered_at = case when nullif(btrim(p_answer), '') is null then null else now() end
    where id = p_id;
  if not found then raise exception 'HTOG_NOT_FOUND'; end if;
end;
$$;
create or replace function public.htog_delete_question(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'HTOG_LOGIN'; end if;
  delete from public.htog_questions where id = p_id and (
    author_id = auth.uid() or exists (select 1 from public.htog_comment_admins where user_id = auth.uid())
  );
  if not found then raise exception 'HTOG_NOT_FOUND'; end if;
end;
$$;
create or replace function public.htog_delete_my_account()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'HTOG_LOGIN'; end if;
  if exists (select 1 from public.htog_comment_admins where user_id = auth.uid()) then raise exception 'HTOG_ADMIN_ACCOUNT'; end if;
  delete from auth.users where id = auth.uid();
  if not found then raise exception 'HTOG_NOT_FOUND'; end if;
end;
$$;
revoke all on function public.htog_ask_question(text, text, boolean) from public, anon, authenticated;
revoke all on function public.htog_set_question_private(uuid, boolean) from public, anon, authenticated;
revoke all on function public.htog_answer_question(uuid, text, boolean) from public, anon, authenticated;
revoke all on function public.htog_delete_question(uuid) from public, anon, authenticated;
revoke all on function public.htog_delete_my_account() from public, anon, authenticated;
grant execute on function public.htog_ask_question(text, text, boolean) to authenticated;
grant execute on function public.htog_set_question_private(uuid, boolean) to authenticated;
grant execute on function public.htog_answer_question(uuid, text, boolean) to authenticated;
grant execute on function public.htog_delete_question(uuid) to authenticated;
grant execute on function public.htog_delete_my_account() to authenticated;
commit;
