-- 기존 앱 setup/01~03 실행 후 추가로 실행합니다.
begin;
alter table public.htog_app_preferences add column if not exists reply_email boolean not null default false;
alter table public.htog_app_preferences add column if not exists email_enabled_at timestamptz;
alter table public.htog_app_preferences alter column news set default false;

create or replace function public.htog_set_notification_preferences(p_news boolean,p_reply_email boolean,p_moderation boolean default false)
returns void language plpgsql security definer set search_path='' as $$
declare owner uuid:=auth.uid(); can_moderate boolean;
begin
 if owner is null or not exists(select 1 from auth.users where id=owner) then raise exception 'HTOG_LOGIN'; end if;
 select exists(select 1 from public.htog_comment_admins where user_id=owner) into can_moderate;
 insert into public.htog_app_preferences(user_id,news,answers,moderation,reply_email,email_enabled_at)
 values(owner,coalesce(p_news,false),false,can_moderate and coalesce(p_moderation,false),coalesce(p_reply_email,false),case when p_reply_email then now() end)
 on conflict(user_id) do update set
 news=excluded.news, answers=false, moderation=excluded.moderation, reply_email=excluded.reply_email,
 email_enabled_at=case when not excluded.reply_email then null
                       when public.htog_app_preferences.reply_email then coalesce(public.htog_app_preferences.email_enabled_at,now())
                       else now() end;
end; $$;
revoke all on function public.htog_set_notification_preferences(boolean,boolean,boolean) from public,anon,authenticated;
grant execute on function public.htog_set_notification_preferences(boolean,boolean,boolean) to authenticated;

create table if not exists public.htog_reply_email_jobs (
 event_id uuid primary key references public.htog_app_events(id) on delete cascade,
 recipient uuid not null references auth.users(id) on delete cascade,
 status text not null default 'pending' check(status in('pending','sending','sent','failed','cancelled','uncertain')),
 attempts integer not null default 0,
 first_attempt_at timestamptz,
 lease_until timestamptz,
 claim_token uuid,
 payload jsonb,
 provider_id text,
 last_error text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
alter table public.htog_reply_email_jobs enable row level security;
revoke all on public.htog_reply_email_jobs from public,anon,authenticated;
grant all on public.htog_reply_email_jobs to service_role;

create or replace function public.htog_queue_reply_email()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.audience='user' and new.kind in('answer','reply') and exists(
  select 1 from public.htog_app_preferences p where p.user_id=new.recipient and p.reply_email
   and p.email_enabled_at is not null and p.email_enabled_at<=new.created_at
 ) then
  insert into public.htog_reply_email_jobs(event_id,recipient) values(new.id,new.recipient) on conflict(event_id) do nothing;
 end if;
 return new;
end; $$;
revoke all on function public.htog_queue_reply_email() from public,anon,authenticated;
drop trigger if exists htog_queue_reply_email on public.htog_app_events;
create trigger htog_queue_reply_email after insert on public.htog_app_events for each row execute function public.htog_queue_reply_email();

create or replace function public.htog_claim_reply_email(p_event uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare job public.htog_reply_email_jobs%rowtype; event public.htog_app_events%rowtype; valid_reply boolean:=false; token uuid;
begin
 select * into job from public.htog_reply_email_jobs where event_id=p_event for update;
 if not found then return jsonb_build_object('skip','not_queued'); end if;
 if job.status in('sent','cancelled','uncertain') then return jsonb_build_object('skip',job.status); end if;
 if job.status='sending' and job.lease_until>now() then return jsonb_build_object('skip','busy'); end if;
 -- Resend retains idempotency keys for 24h. Ambiguous old attempts need review.
 if job.first_attempt_at is not null and job.first_attempt_at<now()-interval '23 hours' then
  update public.htog_reply_email_jobs set status='uncertain',last_error='REVIEW_PROVIDER_LOG',updated_at=now() where event_id=p_event;
  return jsonb_build_object('skip','uncertain');
 end if;
 select * into event from public.htog_app_events where id=p_event;
 if not exists(select 1 from public.htog_app_preferences p where p.user_id=job.recipient and p.reply_email and p.email_enabled_at<=event.created_at) then
  update public.htog_reply_email_jobs set status='cancelled',last_error='OPTED_OUT',updated_at=now() where event_id=p_event;
  return jsonb_build_object('skip','opted_out');
 end if;
 if event.audience='user' and event.recipient=job.recipient then
  if event.kind='answer' then
   select exists(select 1 from public.htog_questions q where q.id::text=event.entity_id and q.author_id=job.recipient and nullif(btrim(q.answer),'') is not null and event.event_key='answer:'||q.id::text||':'||md5(q.answer)) into valid_reply;
  elsif event.kind='reply' then
   select exists(select 1 from public.htog_comments c where c.id::text=event.entity_id and c.user_id=job.recipient and nullif(btrim(c.reply),'') is not null and event.event_key='reply:'||c.id::text||':'||md5(c.reply)) into valid_reply;
  end if;
 end if;
 if not valid_reply then
  update public.htog_reply_email_jobs set status='cancelled',last_error='REPLY_REMOVED_OR_CHANGED',updated_at=now() where event_id=p_event;
  return jsonb_build_object('skip','reply_changed');
 end if;
 token:=gen_random_uuid();
 update public.htog_reply_email_jobs set status='sending',attempts=attempts+1,claim_token=token,
 first_attempt_at=coalesce(first_attempt_at,now()),lease_until=now()+interval '5 minutes',updated_at=now() where event_id=p_event;
 return jsonb_build_object('recipient',job.recipient,'claim_token',token,'payload',job.payload);
end; $$;
revoke all on function public.htog_claim_reply_email(uuid) from public,anon,authenticated;
grant execute on function public.htog_claim_reply_email(uuid) to service_role;

-- Persist the exact payload before the provider call so retries use the same key/body.
create or replace function public.htog_save_reply_email_payload(p_event uuid,p_claim uuid,p_payload jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 update public.htog_reply_email_jobs set payload=p_payload,updated_at=now()
 where event_id=p_event and claim_token=p_claim and status='sending' and payload is null;
 return found;
end; $$;
create or replace function public.htog_finish_reply_email(p_event uuid,p_claim uuid,p_status text,p_provider_id text default null,p_error text default null)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_status not in('sent','failed','cancelled') then raise exception 'HTOG_INVALID'; end if;
 update public.htog_reply_email_jobs set status=p_status,provider_id=p_provider_id,last_error=left(p_error,80),lease_until=null,updated_at=now()
 where event_id=p_event and claim_token=p_claim and status='sending';
 return found;
end; $$;
revoke all on function public.htog_save_reply_email_payload(uuid,uuid,jsonb),public.htog_finish_reply_email(uuid,uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.htog_save_reply_email_payload(uuid,uuid,jsonb),public.htog_finish_reply_email(uuid,uuid,text,text,text) to service_role;
commit;
