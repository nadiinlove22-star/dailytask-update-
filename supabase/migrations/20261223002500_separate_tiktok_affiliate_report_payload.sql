-- Keep large TikTok order exports out of the frequently updated user_data.progress_data JSONB.
create table if not exists public.tiktok_affiliate_reports (
  user_id uuid primary key references auth.users(id) on delete cascade,
  report jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Backfill existing reports without deleting the legacy copy; old app builds remain compatible.
insert into public.tiktok_affiliate_reports (user_id, report)
select user_id, progress_data -> '__tiktokAffiliateReportV1'
from public.user_data
where jsonb_typeof(progress_data -> '__tiktokAffiliateReportV1') = 'object'
on conflict (user_id) do nothing;

alter table public.tiktok_affiliate_reports enable row level security;
drop policy if exists "Users can read their own TikTok affiliate report" on public.tiktok_affiliate_reports;
drop policy if exists "Users can insert their own TikTok affiliate report" on public.tiktok_affiliate_reports;
drop policy if exists "Users can update their own TikTok affiliate report" on public.tiktok_affiliate_reports;
drop policy if exists "Users can delete their own TikTok affiliate report" on public.tiktok_affiliate_reports;
create policy "Users can read their own TikTok affiliate report"
  on public.tiktok_affiliate_reports for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Users can insert their own TikTok affiliate report"
  on public.tiktok_affiliate_reports for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "Users can update their own TikTok affiliate report"
  on public.tiktok_affiliate_reports for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "Users can delete their own TikTok affiliate report"
  on public.tiktok_affiliate_reports for delete to authenticated
  using ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.tiktok_affiliate_reports to authenticated;
