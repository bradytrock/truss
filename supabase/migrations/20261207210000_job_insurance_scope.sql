-- Claim scope: carrier estimate line items and claim-linked documents.
-- Supplements and checks stay in jsonb; lines and docs follow the same shape.

alter table public.job_insurance
  add column if not exists line_items jsonb not null default '[]'::jsonb,
  add column if not exists documents jsonb not null default '[]'::jsonb;

comment on column public.job_insurance.line_items is
  'Carrier / contractor scope lines (cat|sel, qty, RCV/ACV). Supplement deltas set supplement_id.';
comment on column public.job_insurance.documents is
  'Pointers to job_files rows used on this claim (scope PDF, letters, check images).';

notify pgrst, 'reload schema';
