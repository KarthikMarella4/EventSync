-- EventSync: Allow custom gallery folders not tied to an event
-- Run this once in your Supabase SQL Editor (https://supabase.com/dashboard)

alter table public.event_photos
  alter column event_id drop not null;

alter table public.event_photos
  add column if not exists folder_name text;
