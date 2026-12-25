-- Aman dijalankan ulang. Ganti teks GANTI_PROJECT_ID di dalam fungsi app_user_id (2 tempat).
begin;
create table if not exists public.identity_links (
  firebase_uid text primary key,
  user_id uuid not null unique references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.identity_links enable row level security;
revoke all on public.identity_links from anon, authenticated;
grant select, insert on public.identity_links to service_role;
create or replace function public.app_user_id()
returns uuid language sql stable security definer set search_path to ''
as $$
  select case
    when auth.jwt()->>'iss' = 'https://securetoken.google.com/GANTI_PROJECT_ID'
     and auth.jwt()->>'aud' = 'GANTI_PROJECT_ID'
      then (select user_id from public.identity_links where firebase_uid = auth.jwt()->>'sub')
    when auth.jwt()->>'iss' like 'https://securetoken.google.com/%' then null
    else auth.uid()
  end
$$;
do $$ begin
  if position('GANTI' || '_PROJECT_ID' in pg_get_functiondef('public.app_user_id()'::regprocedure)) > 0 then
    raise exception 'ID proyek Firebase belum diganti';
  end if;
end $$;
revoke all on function public.app_user_id() from public, anon;
grant execute on function public.app_user_id() to authenticated, service_role;
create or replace function public.is_vexoril_admin()
returns boolean language sql stable security definer set search_path to 'public'
as $$ select exists(select 1 from public.profiles where id=public.app_user_id() and role='admin'); $$;
alter policy "Profile owner or admin reads profile" on public.profiles
  using ((select public.app_user_id()) = id or public.is_vexoril_admin());
alter policy "Users manage own conversations" on public.conversations
  using ((select public.app_user_id()) = user_id) with check ((select public.app_user_id()) = user_id);
alter policy "Users manage own messages" on public.messages
  using ((select public.app_user_id()) = user_id or public.is_vexoril_admin())
  with check (((select public.app_user_id()) = user_id and exists (select 1 from public.conversations c
    where c.id = messages.conversation_id and c.user_id = (select public.app_user_id()))) or public.is_vexoril_admin());
alter policy "Users read own payments or admin reads all" on public.payments
  using ((select public.app_user_id()) = user_id or public.is_vexoril_admin());
alter policy "Users submit own pending payments" on public.payments
  with check ((select public.app_user_id()) = user_id and status = 'pending');
alter policy "Users upload own payment proof" on storage.objects
  with check (bucket_id = 'payment-proofs' and (storage.foldername(name))[1] = (select public.app_user_id())::text);
alter policy "Users or admins read payment proofs" on storage.objects
  using (bucket_id = 'payment-proofs' and ((storage.foldername(name))[1] = (select public.app_user_id())::text or public.is_vexoril_admin()));
drop policy if exists "Hanya identitas dikenal" on public.profiles;
create policy "Hanya identitas dikenal" on public.profiles as restrictive for all to authenticated
  using ((select public.app_user_id()) is not null);
drop policy if exists "Hanya identitas dikenal" on public.conversations;
create policy "Hanya identitas dikenal" on public.conversations as restrictive for all to authenticated
  using ((select public.app_user_id()) is not null);
drop policy if exists "Hanya identitas dikenal" on public.messages;
create policy "Hanya identitas dikenal" on public.messages as restrictive for all to authenticated
  using ((select public.app_user_id()) is not null);
drop policy if exists "Hanya identitas dikenal" on public.payments;
create policy "Hanya identitas dikenal" on public.payments as restrictive for all to authenticated
  using ((select public.app_user_id()) is not null);
drop policy if exists "Hanya identitas dikenal" on public.app_settings;
create policy "Hanya identitas dikenal" on public.app_settings as restrictive for all to authenticated
  using ((select public.app_user_id()) is not null);
drop policy if exists "Hanya identitas dikenal" on storage.objects;
create policy "Hanya identitas dikenal" on storage.objects as restrictive for all to authenticated
  using ((select public.app_user_id()) is not null);
create or replace function public.find_auth_user_by_email(p_email text)
returns table (id uuid, confirmed boolean)
language sql stable security definer set search_path to ''
as $$
  select u.id, u.email_confirmed_at is not null
  from auth.users u
  where lower(u.email) = lower(p_email)
    and u.is_sso_user = false
    and u.deleted_at is null
  limit 1
$$;
revoke all on function public.find_auth_user_by_email(text) from public, anon, authenticated;
grant execute on function public.find_auth_user_by_email(text) to service_role;

-- Paket, nama, dan harga harus cocok (mencegah bayar mingguan tapi dapat tahunan).
alter policy "Users submit own pending payments" on public.payments with check (
  (select public.app_user_id()) = user_id and status = 'pending' and reviewed_at is null
  and (plan_id, plan_name, amount) in (('weekly','Mingguan',15000),('monthly','Bulanan',35000),('yearly','Tahunan',299000))
  and split_part(proof_path,'/',1) = (select public.app_user_id())::text
);
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('chat-images','chat-images',false,10485760,array['image/png','image/jpeg','image/webp'])
on conflict(id) do nothing;
drop policy if exists "Chat images read own" on storage.objects;
create policy "Chat images read own" on storage.objects for select to authenticated
  using (bucket_id='chat-images' and (storage.foldername(name))[1] = (select public.app_user_id())::text);
drop policy if exists "Chat images upload own" on storage.objects;
create policy "Chat images upload own" on storage.objects for insert to authenticated
  with check (bucket_id='chat-images' and (storage.foldername(name))[1] = (select public.app_user_id())::text);
commit;
