-- Inspection sits between Lead (pursuing) and Proposal sent (bid_submitted).
-- Existing rows keep their current stage. This file does not update data.
-- The new enum value is committed here. The next migration is the one that uses it.
-- The mobile app writes opportunities.stage = 'inspection' and leaves jobs.status = 'precon'.

alter type public.pipeline_stage add value if not exists 'inspection' before 'bid_submitted';
