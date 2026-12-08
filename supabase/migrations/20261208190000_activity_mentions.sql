-- Who was @mentioned on a job / lead / client activity note.
-- Tagging someone in Activity should notify them on Home and by email.

alter table public.activities
  add column if not exists author_staff_id text,
  add column if not exists mentioned_staff_ids text[] not null default '{}';

create index if not exists activities_mentions_idx
  on public.activities using gin (mentioned_staff_ids);
