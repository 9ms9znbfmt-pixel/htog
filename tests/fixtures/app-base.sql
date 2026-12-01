-- 기존 comments-setup.sql / members-setup.sql 다음에 실행합니다.
begin;
create table if not exists public.htog_app_series (
 id text primary key check (id ~ '^[a-z0-9][a-z0-9-]{0,59}$'),
 title text not null check (char_length(title) between 1 and 120),
 description_ko text not null default '' check (char_length(description_ko)<=3000),
 description_en text not null default '' check (char_length(description_en)<=3000),
 cover_src text not null default '',
 position integer not null default 0,
 published boolean not null default false,
 created_at timestamptz not null default now()
);
create table if not exists public.htog_app_photos (
 id uuid primary key default gen_random_uuid(),
 series_id text not null references public.htog_app_series(id) on delete cascade,
 src text not null check (char_length(src) between 1 and 2048),
 title text not null default '' check (char_length(title)<=180),
 alt text not null default '' check (char_length(alt)<=300),
 position integer not null default 0,
 published boolean not null default false,
 created_at timestamptz not null default now(),
 unique(series_id,src)
);
create index if not exists htog_app_photo_order on public.htog_app_photos(series_id,published,position,id);
create table if not exists public.htog_app_events (
 id uuid primary key default gen_random_uuid(),
 event_key text not null unique,
 kind text not null check(kind in('question','comment','answer','reply','photos','series')),
 audience text not null check(audience in('public','user','admins')),
 recipient uuid references auth.users(id) on delete cascade,
 entity_id text not null,
 series_id text,
 created_at timestamptz not null default now(),
 check ((audience='user' and recipient is not null) or (audience<>'user' and recipient is null))
);
create index if not exists htog_app_events_date on public.htog_app_events(created_at desc,id desc);
create table if not exists public.htog_app_reads (
 user_id uuid not null references auth.users(id) on delete cascade,
 event_id uuid not null references public.htog_app_events(id) on delete cascade,
 primary key(user_id,event_id)
);
create table if not exists public.htog_app_preferences (
 user_id uuid primary key references auth.users(id) on delete cascade,
 news boolean not null default true,
 answers boolean not null default true,
 moderation boolean not null default true
);
create table if not exists public.htog_app_push (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 endpoint text not null unique check(char_length(endpoint) between 10 and 2048 and endpoint like 'https://%'),
 p256dh text not null check(char_length(p256dh) between 20 and 256),
 auth text not null check(char_length(auth) between 10 and 128),
 language text not null default 'ko' check(language in('ko','en')),
 created_at timestamptz not null default now()
);
create table if not exists public.htog_app_push_deliveries (
 event_id uuid references public.htog_app_events(id) on delete cascade,
 subscription_id uuid references public.htog_app_push(id) on delete cascade,
 status text not null default 'sending' check(status in('sending','sent')),
 created_at timestamptz not null default now(),
 primary key(event_id,subscription_id)
);
grant select on public.htog_comment_admins to service_role;
alter table public.htog_comments add column if not exists user_id uuid references auth.users(id) on delete set null;

alter table public.htog_app_series enable row level security;
alter table public.htog_app_photos enable row level security;
alter table public.htog_app_events enable row level security;
alter table public.htog_app_reads enable row level security;
alter table public.htog_app_preferences enable row level security;
alter table public.htog_app_push enable row level security;
alter table public.htog_app_push_deliveries enable row level security;
revoke all on public.htog_app_series,public.htog_app_photos,public.htog_app_events,public.htog_app_reads,public.htog_app_preferences,public.htog_app_push,public.htog_app_push_deliveries from public,anon,authenticated;
grant select on public.htog_app_series,public.htog_app_photos,public.htog_app_events to anon,authenticated;
grant insert,update,delete on public.htog_app_series,public.htog_app_photos to authenticated;
grant select,insert,delete on public.htog_app_reads to authenticated;
grant select,insert,update on public.htog_app_preferences to authenticated;
grant select,delete on public.htog_app_push to authenticated;
grant all on public.htog_app_series,public.htog_app_photos,public.htog_app_events,public.htog_app_reads,public.htog_app_preferences,public.htog_app_push,public.htog_app_push_deliveries to service_role;

drop policy if exists htog_app_series_read on public.htog_app_series;
create policy htog_app_series_read on public.htog_app_series for select to anon,authenticated using(published);
drop policy if exists htog_app_series_admin on public.htog_app_series;
create policy htog_app_series_admin on public.htog_app_series for all to authenticated using(exists(select 1 from public.htog_comment_admins where user_id=auth.uid())) with check(exists(select 1 from public.htog_comment_admins where user_id=auth.uid()));
drop policy if exists htog_app_photos_read on public.htog_app_photos;
create policy htog_app_photos_read on public.htog_app_photos for select to anon,authenticated using(published and exists(select 1 from public.htog_app_series s where s.id=series_id and s.published));
drop policy if exists htog_app_photos_admin on public.htog_app_photos;
create policy htog_app_photos_admin on public.htog_app_photos for all to authenticated using(exists(select 1 from public.htog_comment_admins where user_id=auth.uid())) with check(exists(select 1 from public.htog_comment_admins where user_id=auth.uid()));
drop policy if exists htog_app_event_read on public.htog_app_events;
drop policy if exists htog_app_event_public on public.htog_app_events;
create policy htog_app_event_public on public.htog_app_events for select to anon using(audience='public');
create policy htog_app_event_read on public.htog_app_events for select to authenticated using(
 audience='public' or (audience='user' and recipient=auth.uid()) or (audience='admins' and exists(select 1 from public.htog_comment_admins where user_id=auth.uid()))
);
drop policy if exists htog_app_reads_self on public.htog_app_reads;
create policy htog_app_reads_self on public.htog_app_reads for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid() and exists(select 1 from public.htog_app_events e where e.id=event_id));
drop policy if exists htog_app_preferences_self on public.htog_app_preferences;
create policy htog_app_preferences_self on public.htog_app_preferences for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
drop policy if exists htog_app_push_self on public.htog_app_push;
create policy htog_app_push_self on public.htog_app_push for select to authenticated using(user_id=auth.uid());
drop policy if exists htog_app_push_delete on public.htog_app_push;
create policy htog_app_push_delete on public.htog_app_push for delete to authenticated using(user_id=auth.uid());

create or replace function public.htog_app_subscribe(p_endpoint text,p_p256dh text,p_auth text,p_language text default 'ko')
returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists(select 1 from auth.users where id=auth.uid()) then raise exception 'HTOG_LOGIN'; end if;
 if char_length(coalesce(p_endpoint,'')) not between 10 and 2048 or p_endpoint not like 'https://%' or char_length(coalesce(p_p256dh,'')) not between 20 and 256 or char_length(coalesce(p_auth,'')) not between 10 and 128 or p_language not in('ko','en') then raise exception 'HTOG_INVALID'; end if;
 if p_endpoint !~ '^https://(fcm[.]googleapis[.]com|([a-zA-Z0-9-]+[.])+push[.]apple[.]com|([a-zA-Z0-9-]+[.])*push[.]services[.]mozilla[.]com|([a-zA-Z0-9-]+[.])+notify[.]windows[.]com)/' or p_p256dh !~ '^[A-Za-z0-9_-]{87}=?$' or p_auth !~ '^[A-Za-z0-9_-]{22}(==)?$' then raise exception 'HTOG_INVALID'; end if;
 if (select count(*) from public.htog_app_push where user_id=auth.uid())>=20 and not exists(select 1 from public.htog_app_push where endpoint=p_endpoint and user_id=auth.uid()) then raise exception 'HTOG_DEVICE_LIMIT'; end if;
 -- The current device's endpoint is reassigned when a different account signs in.
 insert into public.htog_app_push(user_id,endpoint,p256dh,auth,language) values(auth.uid(),p_endpoint,p_p256dh,p_auth,p_language)
 on conflict(endpoint) do update set user_id=excluded.user_id,p256dh=excluded.p256dh,auth=excluded.auth,language=excluded.language;
end; $$;
revoke all on function public.htog_app_subscribe(text,text,text,text) from public,anon,authenticated;
grant execute on function public.htog_app_subscribe(text,text,text,text) to authenticated;

create or replace function public.htog_app_publish_series(p_id text,p_notify boolean default true)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.htog_comment_admins where user_id=auth.uid()) then raise exception 'HTOG_FORBIDDEN'; end if;
 update public.htog_app_series set published=true where id=p_id and not published;
 if found and coalesce(p_notify,false) then
  insert into public.htog_app_events(event_key,kind,audience,entity_id,series_id) values('series:'||p_id,'series','public',p_id,p_id) on conflict(event_key) do nothing;
 end if;
end; $$;
create or replace function public.htog_app_publish_photos(p_series text,p_ids uuid[],p_notify boolean default true)
returns integer language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 if not exists(select 1 from public.htog_comment_admins where user_id=auth.uid()) then raise exception 'HTOG_FORBIDDEN'; end if;
 if not exists(select 1 from public.htog_app_series where id=p_series and published) then raise exception 'HTOG_SERIES_DRAFT'; end if;
 update public.htog_app_photos set published=true where series_id=p_series and id=any(p_ids) and not published;
 get diagnostics n=row_count;
 if n>0 and coalesce(p_notify,false) then
  insert into public.htog_app_events(event_key,kind,audience,entity_id,series_id) values('photos:'||gen_random_uuid()::text,'photos','public',p_series,p_series);
 end if;
 return n;
end; $$;
revoke all on function public.htog_app_publish_series(text,boolean) from public,anon,authenticated;
revoke all on function public.htog_app_publish_photos(text,uuid[],boolean) from public,anon,authenticated;
grant execute on function public.htog_app_publish_series(text,boolean) to authenticated;
grant execute on function public.htog_app_publish_photos(text,uuid[],boolean) to authenticated;

create or replace function public.htog_app_question_event()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if TG_OP='INSERT' then
  insert into public.htog_app_events(event_key,kind,audience,entity_id) values('question:'||new.id::text,'question','admins',new.id::text) on conflict(event_key) do nothing;
 elsif new.answer is not null and new.answer is distinct from old.answer then
  insert into public.htog_app_events(event_key,kind,audience,recipient,entity_id) values('answer:'||new.id::text||':'||md5(new.answer),'answer','user',new.author_id,new.id::text) on conflict(event_key) do nothing;
 end if;
 return new;
end; $$;
create or replace function public.htog_app_comment_event()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if TG_OP='INSERT' then
  insert into public.htog_app_events(event_key,kind,audience,entity_id,series_id) values('comment:'||new.id::text,'comment','admins',new.id::text,new.series) on conflict(event_key) do nothing;
 elsif new.user_id is not null and new.reply is not null and new.reply is distinct from old.reply then
  insert into public.htog_app_events(event_key,kind,audience,recipient,entity_id,series_id) values('reply:'||new.id::text||':'||md5(new.reply),'reply','user',new.user_id,new.id::text,new.series) on conflict(event_key) do nothing;
 end if;
 return new;
end; $$;
revoke all on function public.htog_app_question_event(),public.htog_app_comment_event() from public,anon,authenticated;
drop trigger if exists htog_app_question_events on public.htog_questions;
create trigger htog_app_question_events after insert or update of answer on public.htog_questions for each row execute function public.htog_app_question_event();
drop trigger if exists htog_app_comment_events on public.htog_comments;
create trigger htog_app_comment_events after insert or update of reply on public.htog_comments for each row execute function public.htog_app_comment_event();

-- Existing anonymous comments remain valid; signed-in submissions gain an owner.
create or replace function public.htog_submit_comment(p_series text,p_name text,p_body text)
returns void language plpgsql security definer set search_path='' as $$
declare clean_name text:=btrim(p_name); clean_body text:=btrim(p_body); owner uuid:=auth.uid();
begin
 if p_series is null or not exists(select 1 from public.htog_app_series where id=p_series and published) or clean_name is null or char_length(clean_name) not between 1 and 30 or clean_body is null or char_length(clean_body) not between 2 and 1000 then raise exception 'HTOG_INVALID'; end if;
 if owner is not null and not exists(select 1 from auth.users where id=owner) then raise exception 'HTOG_LOGIN'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_series||':'||clean_name,0));
 if exists(select 1 from public.htog_comments where series=p_series and name=clean_name and body=clean_body and created_at>now()-interval '24 hours') then raise exception 'HTOG_DUPLICATE'; end if;
 if exists(select 1 from public.htog_comments where series=p_series and name=clean_name and created_at>now()-interval '1 minute') then raise exception 'HTOG_WAIT'; end if;
 insert into public.htog_comments(series,name,body,approved,reply,user_id) values(p_series,clean_name,clean_body,false,null,owner);
end; $$;
-- Support comments on newly created series as well as the original two.
alter table public.htog_comments drop constraint if exists htog_comments_series_check;
alter table public.htog_comments add constraint htog_comments_series_check check(series ~ '^[a-z0-9][a-z0-9-]{0,59}$');
drop policy if exists htog_comment_owner_read on public.htog_comments;
create policy htog_comment_owner_read on public.htog_comments for select to authenticated using(user_id=auth.uid());
commit;

-- 시리즈와 사진을 한 트랜잭션으로 공개하고 새 시리즈 알림 한 건만 만듭니다.
create or replace function public.htog_app_publish_collection(p_id text,p_ids uuid[])
returns void language plpgsql security definer set search_path='' as $$
declare was_published boolean;
begin
 if not exists(select 1 from public.htog_comment_admins where user_id=auth.uid()) then raise exception 'HTOG_FORBIDDEN'; end if;
 select published into was_published from public.htog_app_series where id=p_id for update;
 if not found then raise exception 'HTOG_NOT_FOUND'; end if;
 if not exists(select 1 from public.htog_app_photos where series_id=p_id and (published or id=any(p_ids))) then raise exception 'HTOG_INVALID'; end if;
 update public.htog_app_series set published=true where id=p_id;
 perform public.htog_app_publish_photos(p_id,p_ids,false);
 if not was_published then
  insert into public.htog_app_events(event_key,kind,audience,entity_id,series_id) values('series:'||p_id,'series','public',p_id,p_id) on conflict(event_key) do nothing;
 end if;
end; $$;
revoke all on function public.htog_app_publish_collection(text,uuid[]) from public,anon,authenticated;
grant execute on function public.htog_app_publish_collection(text,uuid[]) to authenticated;
