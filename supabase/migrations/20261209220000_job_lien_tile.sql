-- County clerk and homestead notes on the lien tile.
-- Homestead is the office's flag, not a title search.

alter table public.job_liens
  add column if not exists county_recorder text not null default '',
  add column if not exists homestead text not null default 'unknown';

alter table public.job_liens drop constraint if exists job_liens_homestead_check;

alter table public.job_liens
  add constraint job_liens_homestead_check check (
    homestead in ('unknown', 'confirmed', 'not_homestead')
  );
