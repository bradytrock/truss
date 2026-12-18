# Inspection stage

Inspection is a real pipeline stage between Lead and Proposal sent.

| Surface | Value |
| --- | --- |
| `opportunities.stage` | `inspection` |
| Jobs board column | `inspection` (label **Inspection**) |
| `jobs.status` while the card is in Inspection | `precon` |

The iOS app writes this directly, the same way the web board does when a card is dropped on Inspection:

- `opportunities.stage = 'inspection'`
- `jobs.status = 'precon'`

An in-progress, punch, complete, on-hold, awarded, lost, unqualified, or deleted job still uses that column. Inspection does not override those.

Existing jobs and opportunities stay where they are. These migrations do not backfill or update rows.

Apply them by hand in the Supabase SQL editor, in this order, before the mobile app writes `inspection`:

1. `supabase/migrations/20261215180000_pipeline_inspection_stage.sql` — adds the enum value. It must commit before anything uses it.
2. `supabase/migrations/20261215180100_inspection_stage_behavior.sql` — teaches Cassio and automations to read and write the column.

Win probability for the stage is 30, between Lead (15) and Proposal sent (45). Close rate is unchanged: Inspection is not a win and not a loss.
