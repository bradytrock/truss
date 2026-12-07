# `timesheet_entries` for mobile (iOS)

The iOS app writes punches directly to Supabase against the shared project. Web Schedule → Timesheets uses the same table.

## Columns mobile must send

| Column | Required | Notes |
| --- | --- | --- |
| `id` | **Yes on clock-in** | Client-generated UUID. Retries `upsert` on `id` so a flaky network does not create a second row. |
| `company_id` | Yes | Must match the signed-in seat’s company (`profiles.company_id` / `current_company_id()`). |
| `staff_id` | Yes | Must be the signed-in seat (`profiles.staff_id` / `current_staff_id()`). Leaders can write for others. |
| `clock_in_at` | Yes on clock-in | ISO timestamptz. |
| `clock_out_at` | Yes on clock-out | ISO timestamptz; must be after `clock_in_at`. Leave **null** while open. |
| `job_id` | Optional | Active job UUID when known. |
| `schedule_event_id` | Optional | Linked calendar / dispatch event when known. |
| `notes` | Optional | Defaults to `''`. |

`created_at` is server-default; do not rely on sending it.

## Clock-in (upsert)

```ts
await supabase.from("timesheet_entries").upsert(
  {
    id, // crypto.randomUUID() once per punch attempt; reuse on retry
    company_id,
    staff_id,
    job_id,
    schedule_event_id,
    clock_in_at,
    clock_out_at: null,
    notes: notes ?? "",
  },
  { onConflict: "id" },
);
```

## Clock-out (update)

```ts
await supabase
  .from("timesheet_entries")
  .update({ clock_out_at })
  .eq("id", id)
  .eq("staff_id", staff_id)
  .is("clock_out_at", null);
```

## Guards (Postgres)

- **One open punch per seat:** unique partial index `timesheet_entries_one_open_per_staff_idx` on `(company_id, staff_id) where clock_out_at is null`.
- **RLS:** company can **select**; **insert/update/delete** only when `staff_id = current_staff_id()` (or `current_is_company_leader()`).
- **Order check:** `clock_out_at` must be null or greater than `clock_in_at`.

Migration: `supabase/migrations/20261207010000_schedule_dispatch.sql`.
