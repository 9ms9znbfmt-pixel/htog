-- Supabase SQL Editor에서 실행하세요. 기존 사진 키워드 앱의 테이블은 변경하지 않습니다.
begin;

create table if not exists public.htog_comment_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
create table if not exists public.htog_comments (
  id uuid primary key default gen_random_uuid(),
  series text not null check (series in ('classic-cars', 'japan')),
  name text not null check (char_length(btrim(name)) between 1 and 30),
  body text not null check (char_length(btrim(body)) between 2 and 1000),
  reply text check (reply is null or char_length(reply) <= 2000),
  approved boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists htog_comments_series_date on public.htog_comments (series, approved, created_at desc, id desc);
create index if not exists htog_comments_name_date on public.htog_comments (series, name, created_at desc);

alter table public.htog_comment_admins enable row level security;
alter table public.htog_comments enable row level security;

revoke all on public.htog_comment_admins from public, anon, authenticated;
revoke all on public.htog_comments from public, anon, authenticated;
grant select on public.htog_comment_admins to authenticated;
grant select on public.htog_comments to anon, authenticated;
grant update (approved, reply) on public.htog_comments to authenticated;
grant delete on public.htog_comments to authenticated;

drop policy if exists htog_admin_self on public.htog_comment_admins;
create policy htog_admin_self on public.htog_comment_admins
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists htog_public_read on public.htog_comments;
create policy htog_public_read on public.htog_comments
  for select to anon, authenticated using (approved = true);

drop policy if exists htog_admin_read on public.htog_comments;
create policy htog_admin_read on public.htog_comments
  for select to authenticated using (
    exists (select 1 from public.htog_comment_admins where user_id = (select auth.uid()))
  );
drop policy if exists htog_admin_update on public.htog_comments;
create policy htog_admin_update on public.htog_comments
  for update to authenticated using (
    exists (select 1 from public.htog_comment_admins where user_id = (select auth.uid()))
  ) with check (
    exists (select 1 from public.htog_comment_admins where user_id = (select auth.uid()))
  );
drop policy if exists htog_admin_delete on public.htog_comments;
create policy htog_admin_delete on public.htog_comments
  for delete to authenticated using (
    exists (select 1 from public.htog_comment_admins where user_id = (select auth.uid()))
  );

create or replace function public.htog_submit_comment(p_series text, p_name text, p_body text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_name text := btrim(p_name);
  clean_body text := btrim(p_body);
begin
  if p_series is null or p_series not in ('classic-cars', 'japan')
     or clean_name is null or char_length(clean_name) not between 1 and 30
     or clean_body is null or char_length(clean_body) not between 2 and 1000 then
    raise exception 'HTOG_INVALID';
  end if;
  -- 같은 시리즈/별명의 동시 제출도 하나씩 처리합니다.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_series || ':' || clean_name, 0));
  if exists (
    select 1 from public.htog_comments
    where series = p_series and name = clean_name and body = clean_body
      and created_at > now() - interval '24 hours'
  ) then
    raise exception 'HTOG_DUPLICATE';
  end if;
  if exists (
    select 1 from public.htog_comments
    where series = p_series and name = clean_name
      and created_at > now() - interval '1 minute'
  ) then
    raise exception 'HTOG_WAIT';
  end if;
  insert into public.htog_comments (series, name, body, approved, reply)
    values (p_series, clean_name, clean_body, false, null);
end;
$$;
revoke all on function public.htog_submit_comment(text, text, text) from public, anon, authenticated;
grant execute on function public.htog_submit_comment(text, text, text) to anon, authenticated;

commit;

-- 관리자 등록은 아래 주석을 참고해 별도로 실행하세요.
-- Supabase Authentication > Users에서 본인 계정을 만들고 UUID를 복사하세요.
-- insert into public.htog_comment_admins (user_id)
-- values ('본인 계정 UUID') on conflict do nothing;
