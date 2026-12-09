-- Text-to-pay links for invoices. Staff create a Stripe Checkout session for the
-- outstanding balance and text it themselves. Nothing here sends a message.
-- When the existing Stripe webhook inserts the card payment, the trigger marks
-- the matching link paid. Checkout metadata (invoice id, company id) is unchanged.

create table if not exists public.invoice_text_pay_links (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  invoice_id uuid not null references public.invoices (id) on delete cascade,
  job_id uuid references public.jobs (id) on delete set null,
  amount numeric(14, 2) not null check (amount > 0),
  checkout_session_id text not null default '',
  url text not null default '',
  expires_at timestamptz,
  paid_at timestamptz,
  payment_id uuid references public.payments (id) on delete set null,
  created_by text not null default '',
  created_by_staff_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.invoice_text_pay_sends (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  link_id uuid not null references public.invoice_text_pay_links (id) on delete cascade,
  invoice_id uuid not null references public.invoices (id) on delete cascade,
  phone text not null check (phone <> ''),
  contact_id uuid,
  recipient_name text not null default '',
  sent_at timestamptz not null default now(),
  sent_by text not null default '',
  sent_by_staff_id uuid,
  message_handle text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists invoice_text_pay_links_invoice_idx
  on public.invoice_text_pay_links (company_id, invoice_id, created_at desc);

create unique index if not exists invoice_text_pay_links_session_idx
  on public.invoice_text_pay_links (checkout_session_id)
  where checkout_session_id <> '';

create index if not exists invoice_text_pay_sends_link_idx
  on public.invoice_text_pay_sends (link_id, sent_at);

alter table public.invoice_text_pay_links enable row level security;
alter table public.invoice_text_pay_sends enable row level security;

drop policy if exists "company isolation" on public.invoice_text_pay_links;
create policy "company isolation" on public.invoice_text_pay_links
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

drop policy if exists "company isolation" on public.invoice_text_pay_sends;
create policy "company isolation" on public.invoice_text_pay_sends
  for all to authenticated
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());

grant select, insert, update, delete on table public.invoice_text_pay_links to authenticated;
grant select, insert, update, delete on table public.invoice_text_pay_sends to authenticated;

create or replace function public.mark_invoice_text_pay_link_paid()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(new.stripe_checkout_session_id, '') = '' then
    return new;
  end if;
  if new.posting_status = 'rejected' then
    return new;
  end if;
  update public.invoice_text_pay_links
  set
    paid_at = coalesce(paid_at, new.paid_at, now()),
    payment_id = coalesce(payment_id, new.id),
    updated_at = now()
  where company_id = new.company_id
    and checkout_session_id = new.stripe_checkout_session_id
    and paid_at is null;
  return new;
end;
$$;

drop trigger if exists invoice_text_pay_link_paid on public.payments;
create trigger invoice_text_pay_link_paid
  after insert on public.payments
  for each row
  execute function public.mark_invoice_text_pay_link_paid();

revoke all on function public.mark_invoice_text_pay_link_paid() from public;

notify pgrst, 'reload schema';
