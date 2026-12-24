-- EventSync: Event Participants / RSVP table for real event invites
-- Run this once in your Supabase SQL Editor (https://supabase.com/dashboard)

create table if not exists public.event_participants (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  constraint event_participants_unique unique (event_id, user_id)
);

create index if not exists idx_event_participants_user_id on public.event_participants (user_id);
create index if not exists idx_event_participants_event_id on public.event_participants (event_id);

alter table public.event_participants enable row level security;

-- Authenticated users can see their own memberships and members of events they host
drop policy if exists "event_participants_select" on public.event_participants;
create policy "event_participants_select"
  on public.event_participants
  for select
  to authenticated
  using (
    auth.uid() = user_id
    or exists (
      select 1 from public.events e
      where e.id = event_participants.event_id
        and e.creator_id = auth.uid()
    )
  );

-- Users can join any existing event as themselves
drop policy if exists "event_participants_insert" on public.event_participants;
create policy "event_participants_insert"
  on public.event_participants
  for insert
  to authenticated
  with check (auth.uid() = user_id);

-- Users can leave events they joined (or hosts can remove participants)
drop policy if exists "event_participants_delete" on public.event_participants;
create policy "event_participants_delete"
  on public.event_participants
  for delete
  to authenticated
  using (
    auth.uid() = user_id
    or exists (
      select 1 from public.events e
      where e.id = event_participants.event_id
        and e.creator_id = auth.uid()
    )
  );

-- Allow authenticated users to view invited event details when opening an invite link
-- (Skip if your events table already allows authenticated SELECT)
drop policy if exists "events_select_authenticated_invites" on public.events;
create policy "events_select_authenticated_invites"
  on public.events
  for select
  to authenticated
  using (true);
